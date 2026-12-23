package handler

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
	"github.com/tidwall/gjson"
)

func TestSVGVideoAsyncLifecycle(t *testing.T) {
	for _, ok := range []bool{true, false} {
		store := &asyncImageMemoryStore{tasks: make(map[string]*service.ImageTaskRecord)}
		h := NewAsyncSVGVideoHandler(store)
		r := gin.New()
		r.Use(func(c *gin.Context) {
			key := &service.APIKey{ID: 2, UserID: 1}
			if c.GetHeader("Other-Key") != "" {
				key.ID = 3
			}
			c.Set(string(middleware.ContextKeyAPIKey), key)
		})
		release := make(chan struct{})
		r.POST("/chat/completions/async", PrepareSVGVideoGeneration, h.Submit(func(c *gin.Context) {
			<-release
			if c.Request.Context().Err() != nil {
				c.Status(499)
				return
			}
			if !ok {
				c.JSON(503, gin.H{"error": gin.H{"message": "model unavailable"}})
				return
			}
			c.JSON(200, gin.H{"choices": []gin.H{{"message": gin.H{"content": "storyboard"}}}})
		}))
		r.GET("/v1/svg-video/tasks/:task_id", h.Get)
		submit, cancel := context.WithCancel(context.Background())
		req := httptest.NewRequest("POST", "/chat/completions/async", strings.NewReader(`{"prompt":"orbit","seconds":6,"model":"text"}`)).WithContext(submit)
		w := httptest.NewRecorder()
		r.ServeHTTP(w, req)
		cancel()
		require.Equal(t, http.StatusAccepted, w.Code)
		poll := func(other bool) *httptest.ResponseRecorder {
			read := httptest.NewRequest("GET", w.Header().Get("Location"), nil)
			if other {
				read.Header.Set("Other-Key", "yes")
			}
			got := httptest.NewRecorder()
			r.ServeHTTP(got, read)
			return got
		}
		require.Equal(t, "processing", gjson.Get(poll(false).Body.String(), "status").String())
		require.Equal(t, 404, poll(true).Code)
		close(release)
		require.Eventually(t, func() bool {
			result := poll(false).Body.String()
			if ok {
				return gjson.Get(result, "status").String() == "completed" && gjson.Get(result, "content").String() == "storyboard"
			}
			return gjson.Get(result, "http_status").Int() == 503 && gjson.Get(result, "error.message").String() == "model unavailable"
		}, 2*time.Second, 10*time.Millisecond)
	}
}
