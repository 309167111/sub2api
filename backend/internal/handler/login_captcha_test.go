//go:build unit

package handler

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"image/png"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/alicebob/miniredis/v2"
	"github.com/gin-gonic/gin"
	"github.com/redis/go-redis/v9"
	"github.com/stretchr/testify/require"
)

type loginCaptchaUsers struct {
	service.UserRepository
	lookups int
}

func (u *loginCaptchaUsers) GetByEmail(context.Context, string) (*service.User, error) {
	u.lookups++
	return nil, service.ErrUserNotFound
}

func setupPasswordLogin(t *testing.T, values map[string]string) (*PasswordLogin, *miniredis.Miniredis, *loginCaptchaUsers) {
	t.Helper()
	db := miniredis.RunT(t)
	client := redis.NewClient(&redis.Options{Addr: db.Addr(), MaxRetries: -1})
	t.Cleanup(func() { _ = client.Close() })
	cfg := &config.Config{}
	settings := service.NewSettingService(&oauthCaptchaSettingRepo{values: values}, cfg)
	users := &loginCaptchaUsers{}
	auth := service.NewAuthService(nil, users, nil, nil, cfg, settings, nil, nil, nil, nil, nil, nil, nil)
	return NewPasswordLogin(&AuthHandler{cfg: cfg, settingSvc: settings, authService: auth}, client), db, users
}

func getLoginImage(t *testing.T, h *PasswordLogin) map[string]any {
	t.Helper()
	w := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(w)
	c.Request = httptest.NewRequest(http.MethodGet, "/api/v1/auth/login/captcha", nil)
	h.Captcha(c)
	require.Equal(t, http.StatusOK, w.Code)
	require.Equal(t, "no-store", w.Header().Get("Cache-Control"))
	var result struct{ Data map[string]any }
	require.NoError(t, json.Unmarshal(w.Body.Bytes(), &result))
	return result.Data
}

func submitLoginCode(t *testing.T, h *PasswordLogin, id, code string) *httptest.ResponseRecorder {
	t.Helper()
	body, err := json.Marshal(LoginRequest{Email: "user@example.com", Password: "password", LoginCaptchaID: id, LoginCaptchaCode: code})
	require.NoError(t, err)
	w := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(w)
	c.Request = httptest.NewRequest(http.MethodPost, "/api/v1/auth/login", bytes.NewReader(body))
	h.Login(c)
	return w
}

func TestLoginCaptchaBeforePassword(t *testing.T) {
	h, db, users := setupPasswordLogin(t, nil)
	require.Contains(t, submitLoginCode(t, h, "", "").Body.String(), "LOGIN_CAPTCHA_INVALID")
	data := getLoginImage(t, h)
	require.Len(t, data, 4)
	require.Equal(t, true, data["required"])
	require.Equal(t, float64(120), data["expires_in"])
	raw, err := base64.StdEncoding.DecodeString(strings.TrimPrefix(data["image"].(string), "data:image/png;base64,"))
	require.NoError(t, err)
	_, err = png.Decode(bytes.NewReader(raw))
	require.NoError(t, err)

	id := data["id"].(string)
	code, err := db.Get(loginCaptchaPrefix + id)
	require.NoError(t, err)
	require.Len(t, code, 5)
	require.Equal(t, 2*time.Minute, db.TTL(loginCaptchaPrefix+id))
	require.Contains(t, submitLoginCode(t, h, id, "00000").Body.String(), "LOGIN_CAPTCHA_INVALID")
	require.Contains(t, submitLoginCode(t, h, id, code).Body.String(), "LOGIN_CAPTCHA_INVALID")

	id = getLoginImage(t, h)["id"].(string)
	code, err = db.Get(loginCaptchaPrefix + id)
	require.NoError(t, err)
	db.FastForward(2 * time.Minute)
	require.Contains(t, submitLoginCode(t, h, id, code).Body.String(), "LOGIN_CAPTCHA_INVALID")
	require.Zero(t, users.lookups)

	id = getLoginImage(t, h)["id"].(string)
	code, err = db.Get(loginCaptchaPrefix + id)
	require.NoError(t, err)
	require.Contains(t, submitLoginCode(t, h, id, strings.ToLower(code)).Body.String(), "INVALID_CREDENTIALS")
	require.Contains(t, submitLoginCode(t, h, id, code).Body.String(), "LOGIN_CAPTCHA_INVALID")
	require.Equal(t, 1, users.lookups)
}

func TestLoginCaptchaAtomicConsumption(t *testing.T) {
	h, db, _ := setupPasswordLogin(t, nil)
	id := getLoginImage(t, h)["id"].(string)
	code, err := db.Get(loginCaptchaPrefix + id)
	require.NoError(t, err)
	results := make(chan error, 12)
	for range cap(results) {
		go func() { results <- h.verifyLocalCaptcha(t.Context(), id, code) }()
	}
	passed := 0
	for range cap(results) {
		if err := <-results; err == nil {
			passed++
		} else {
			require.ErrorIs(t, err, errInvalidLoginCaptcha)
		}
	}
	require.Equal(t, 1, passed)
}

func TestLoginCaptchaNoProviderDowngrade(t *testing.T) {
	for _, key := range []string{service.SettingKeyTurnstileEnabled, service.SettingKeyTencentCaptchaEnabled, service.SettingKeyAliyunCaptchaEnabled} {
		t.Run(key, func(t *testing.T) {
			h, db, users := setupPasswordLogin(t, map[string]string{key: "true"})
			require.Equal(t, map[string]any{"required": false}, getLoginImage(t, h))
			require.Empty(t, db.Keys())
			require.NoError(t, db.Set(loginCaptchaPrefix+"id", "ABCDE"))
			// An enabled but unconfigured provider must reject even a valid image code.
			require.Equal(t, http.StatusServiceUnavailable, submitLoginCode(t, h, "id", "ABCDE").Code)
			require.True(t, db.Exists(loginCaptchaPrefix+"id"))
			require.Zero(t, users.lookups)
		})
	}
}

func TestLoginCaptchaRedisFailure(t *testing.T) {
	h, db, users := setupPasswordLogin(t, nil)
	db.SetError("ERR unavailable")
	require.Equal(t, http.StatusServiceUnavailable, submitLoginCode(t, h, "id", "ABCDE").Code)
	require.Zero(t, users.lookups)
}
