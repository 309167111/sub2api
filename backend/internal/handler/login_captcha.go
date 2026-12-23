package handler

import (
	"context"
	"crypto/rand"
	"errors"
	"strings"
	"time"

	infraerrors "github.com/Wei-Shaw/sub2api/internal/pkg/errors"
	"github.com/Wei-Shaw/sub2api/internal/pkg/response"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/redis/go-redis/v9"
)

const (
	loginCaptchaPrefix = "auth:login:captcha:"
	loginCaptchaTTL    = 2 * time.Minute
)

var errInvalidLoginCaptcha = infraerrors.BadRequest("LOGIN_CAPTCHA_INVALID", "Image code is incorrect or expired. Please try again.")

// PasswordLogin keeps the Redis-backed challenge scoped to password sign-in.
type PasswordLogin struct {
	*AuthHandler
	redis *redis.Client
}

func NewPasswordLogin(auth *AuthHandler, client *redis.Client) *PasswordLogin {
	return &PasswordLogin{AuthHandler: auth, redis: client}
}

func (h *PasswordLogin) Captcha(c *gin.Context) {
	c.Header("Cache-Control", "no-store")
	ctx := c.Request.Context()
	providers, err := h.settingSvc.GetCaptchaProviderConfig(ctx)
	if err != nil {
		response.ErrorFrom(c, service.ErrServiceUnavailable)
		return
	}
	if providers.TurnstileEnabled || providers.Tencent.Enabled || providers.Aliyun.Enabled {
		response.Success(c, gin.H{"required": false})
		return
	}

	id := rand.Text()
	code, err := newLoginCode()
	if err != nil {
		response.ErrorFrom(c, service.ErrServiceUnavailable)
		return
	}
	image, err := renderLoginCode(code)
	if err != nil || h.redis.Set(ctx, loginCaptchaPrefix+id, code, loginCaptchaTTL).Err() != nil {
		response.ErrorFrom(c, service.ErrServiceUnavailable)
		return
	}
	response.Success(c, gin.H{
		"required": true, "id": id, "image": image, "expires_in": int(loginCaptchaTTL.Seconds()),
	})
}

func (h *PasswordLogin) verifyLocalCaptcha(ctx context.Context, id, code string) error {
	if id == "" || len(id) > 64 {
		return errInvalidLoginCaptcha
	}
	// Consume even on a wrong answer. Concurrent requests cannot reuse a challenge.
	want, err := h.redis.GetDel(ctx, loginCaptchaPrefix+id).Result()
	if errors.Is(err, redis.Nil) {
		return errInvalidLoginCaptcha
	}
	if err != nil {
		return service.ErrServiceUnavailable
	}
	if len(want) != 5 || len(code) != len(want) || !strings.EqualFold(code, want) {
		return errInvalidLoginCaptcha
	}
	return nil
}
