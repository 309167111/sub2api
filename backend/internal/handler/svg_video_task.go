package handler

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/pkg/httputil"
	"github.com/Wei-Shaw/sub2api/internal/pkg/logger"
	"github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/tidwall/gjson"
	"go.uber.org/zap"
)

const (
	svgTaskTimeout = 30 * time.Minute
	svgTaskTTL     = time.Hour
	svgTaskPrefix  = "svgtask_"
)

// SVG tasks store the storyboard in Redis. MP4 rendering and soundtrack mixing run in the browser.
type AsyncSVGVideoHandler struct {
	store service.ImageTaskStore
}

func NewAsyncSVGVideoHandler(store service.ImageTaskStore) *AsyncSVGVideoHandler {
	return &AsyncSVGVideoHandler{store: store}
}

func (h *AsyncSVGVideoHandler) Submit(chat gin.HandlerFunc) gin.HandlerFunc {
	return func(c *gin.Context) {
		key, ok := middleware.GetAPIKeyFromContext(c)
		if !ok || key == nil || key.ID <= 0 || key.UserID <= 0 {
			imageTaskJSONError(c, http.StatusUnauthorized, "authentication_error", "API key required")
			return
		}
		if h == nil || h.store == nil {
			imageTaskJSONError(c, http.StatusServiceUnavailable, "api_error", "SVG task storage unavailable")
			return
		}
		body, err := httputil.ReadRequestBodyWithPrealloc(c.Request)
		if err != nil {
			if !middleware.RejectRequestBodyReadError(c, "svg_video_task", err) {
				middleware.AbortWithRequestBodyReadFailure(c, "svg_video_task", err)
			}
			return
		}
		worker, recorder, cancel, err := newAsyncGatewayContext(c, body, svgTaskTimeout)
		if err != nil {
			if !middleware.RejectRequestBodyMemoryOverload(c, err) {
				imageTaskJSONError(c, http.StatusServiceUnavailable, "api_error", "SVG task could not be started")
			}
			return
		}
		task := service.ImageTaskRecord{ID: svgTaskPrefix + uuid.NewString(), UserID: key.UserID, APIKeyID: key.ID,
			Status: service.ImageTaskStatusProcessing, CreatedAt: time.Now().Unix()}
		if err := h.store.Save(c.Request.Context(), &task, svgTaskTTL); err != nil {
			cancel()
			imageTaskJSONError(c, http.StatusServiceUnavailable, "api_error", "SVG task storage unavailable")
			return
		}
		c.Header("Cache-Control", "no-store")
		c.Header("Location", "/v1/svg-video/tasks/"+task.ID)
		c.JSON(http.StatusAccepted, gin.H{"id": task.ID, "status": task.Status})
		go h.run(task, worker, recorder, cancel, chat)
	}
}

func (h *AsyncSVGVideoHandler) run(task service.ImageTaskRecord, worker *gin.Context, recorder *httptest.ResponseRecorder, cancel context.CancelFunc, chat gin.HandlerFunc) {
	defer cancel()
	task.Status = service.ImageTaskStatusFailed
	defer func() {
		if r := recover(); r != nil {
			logger.L().Error("svg_video_task.panic", zap.String("task_id", task.ID), zap.Any("panic", r))
			task.HTTPStatus = http.StatusInternalServerError
			task.Error = imageTaskErrorPayload("api_error", "SVG generation failed")
		}
		// The worker deadline can already have elapsed; use a separate deadline for persisting the outcome.
		ctx, done := context.WithTimeout(context.Background(), 5*time.Second)
		defer done()
		if err := h.store.Save(ctx, &task, svgTaskTTL); err != nil {
			logger.L().Error("svg_video_task.save_failed", zap.String("task_id", task.ID), zap.Error(err))
		}
	}()
	chat(worker)
	task.HTTPStatus = recorder.Code
	raw := recorder.Body.Bytes()
	if worker.Request.Context().Err() != nil {
		task.HTTPStatus = http.StatusGatewayTimeout
		task.Error = imageTaskErrorPayload("timeout_error", "SVG generation timed out")
		return
	}
	if recorder.Code < 200 || recorder.Code >= 300 {
		detail := gjson.GetBytes(raw, "error.message").String()
		if detail == "" || len(detail) > 4096 {
			detail = http.StatusText(recorder.Code)
		}
		task.Error = imageTaskErrorPayload("gateway_error", detail)
		return
	}
	content := gjson.GetBytes(raw, "choices.0.message.content")
	if content.Type != gjson.String || content.Str == "" || len(content.Str) > 640000 {
		task.HTTPStatus = http.StatusBadGateway
		task.Error = imageTaskErrorPayload("invalid_response", "Model returned an empty or oversized SVG storyboard")
		return
	}
	task.Result, _ = json.Marshal(content.Str)
	task.Status = service.ImageTaskStatusCompleted
}

func (h *AsyncSVGVideoHandler) Get(c *gin.Context) {
	id := c.Param("task_id")
	key, ok := middleware.GetAPIKeyFromContext(c)
	if !ok || key == nil || !strings.HasPrefix(id, svgTaskPrefix) {
		imageTaskJSONError(c, http.StatusNotFound, "not_found_error", "SVG task not found")
		return
	}
	if h == nil || h.store == nil {
		imageTaskJSONError(c, http.StatusServiceUnavailable, "api_error", "SVG task storage unavailable")
		return
	}
	task, err := h.store.Get(c.Request.Context(), id)
	if err != nil && !errors.Is(err, service.ErrImageTaskNotFound) {
		imageTaskJSONError(c, http.StatusServiceUnavailable, "api_error", "SVG task storage unavailable")
		return
	}
	if task == nil || task.UserID != key.UserID || task.APIKeyID != key.ID {
		imageTaskJSONError(c, http.StatusNotFound, "not_found_error", "SVG task not found or expired")
		return
	}
	c.Header("Cache-Control", "no-store")
	// A process restart can interrupt a worker after it accepted the task.
	if task.Status == service.ImageTaskStatusProcessing && time.Since(time.Unix(task.CreatedAt, 0)) > svgTaskTimeout+time.Minute {
		c.JSON(http.StatusOK, gin.H{"status": service.ImageTaskStatusFailed, "http_status": http.StatusGatewayTimeout,
			"error": gin.H{"message": "SVG task expired before a result was saved"}})
		return
	}
	c.JSON(http.StatusOK, gin.H{"status": task.Status, "content": task.Result, "http_status": task.HTTPStatus, "error": task.Error})
}
