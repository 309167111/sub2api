# 自定义分支的密码登录验证码

前后端需要一起更新。使用项目现有的 Redis，无需新增密钥、数据库迁移或第三方服务。部署后打开无痕窗口访问登录页，确认能看到验证码，输入错误后会自动换图。

- 未启用官方人机验证时，邮箱密码登录默认要求输入图片中的 5 个字符，不区分大小写。图片可以点击刷新，2 分钟后过期。
- 在管理后台启用 Cloudflare Turnstile、腾讯天御或阿里云验证后，密码登录使用相应服务。关闭后恢复本地图片。官方服务报错、密钥缺失或多个服务冲突时，不会切换到图片放行。原有生产配置 `turnstile.required` 仍生效。
- 注册、第三方登录、通行密钥和二步验证沿用上游流程。仅提交邮箱和密码的旧客户端需要更新。

## 接口

1. 调用 `GET /api/v1/auth/login/captcha`。本地模式下，响应的 `data` 含 `required: true`、`id`、`image`（PNG data URL）和 `expires_in`（秒）。官方验证已启用时返回 `required: false`，客户端应按最新公开设置使用官方验证。
2. 调用 `POST /api/v1/auth/login` 时，在原 JSON 中加入 `login_captcha_id` 和 `login_captcha_code`。服务端在查询用户前用 Redis 的 `GETDEL` 原子取出并删除验证码。答案错误、过期或重复提交返回 HTTP 400 和 `LOGIN_CAPTCHA_INVALID`。即使只是密码错误，下次尝试也需要新图片。
3. 图片接口与登录接口分别限流，每个来源每分钟各 20 次。图片接口按 IPv6 /64 网段计数。反向代理和 CDN 应保留真实客户端地址，并禁止缓存验证码接口。

## 合并上游后检查

保留 `PasswordLogin` 的两个路由、后台模式的验证码路径和登录页的 `LoginImageCaptcha` 组件。若上游新增验证服务商，同步检查前端的 `captchaEnabled`、图片签发条件和服务端 `VerifyCaptchaWithFallback` 的优先级。回归测试见 `backend/internal/handler/login_captcha_test.go` 和 `frontend/src/views/auth/__tests__/LoginView.spec.ts`。
