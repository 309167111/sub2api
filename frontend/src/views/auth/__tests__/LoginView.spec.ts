import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import LoginView from '@/views/auth/LoginView.vue'

const { getPublicSettingsMock, pushMock, getImage, login } = vi.hoisted(() => ({
  getImage: vi.fn(),
  login: vi.fn(),
  getPublicSettingsMock: vi.fn(),
  pushMock: vi.fn()
}))

const publicSettings = {
  registration_enabled: true,
  turnstile_enabled: false,
  turnstile_site_key: '',
  tencent_captcha_enabled: false,
  tencent_captcha_app_id: '',
  aliyun_captcha_enabled: false,
  aliyun_captcha_scene_id: '',
  aliyun_captcha_prefix: '',
  linuxdo_oauth_enabled: false,
  dingtalk_oauth_enabled: false,
  wechat_oauth_enabled: false,
  backend_mode_enabled: false,
  oidc_oauth_enabled: false,
  oidc_oauth_provider_name: 'OIDC',
  github_oauth_enabled: false,
  google_oauth_enabled: false,
  password_reset_enabled: false,
  passkey_enabled: false,
  login_agreement_enabled: false,
  login_agreement_documents: []
}

vi.mock('vue-router', () => ({
  useRouter: () => ({
    push: pushMock,
    currentRoute: { value: { query: {} } }
  })
}))

vi.mock('vue-i18n', () => ({
  createI18n: () => ({
    global: {
      t: (key: string) => key
    }
  }),
  useI18n: () => ({
    t: (key: string) => key
  })
}))

vi.mock('@/stores', () => ({
  useAuthStore: () => ({
    login,
    loginWithPasskey: vi.fn(),
    login2FA: vi.fn()
  }),
  useAppStore: () => ({
    showError: vi.fn(),
    showSuccess: vi.fn(),
    showWarning: vi.fn()
  })
}))

vi.mock('@/api/client', () => ({ apiClient: { get: getImage } }))

vi.mock('@/api/auth', () => ({
  buildOAuthLoginStartURL: vi.fn(),
  getPublicSettings: (...args: unknown[]) => getPublicSettingsMock(...args),
  isTotp2FARequired: vi.fn(() => false),
  isWeChatWebOAuthEnabled: vi.fn(() => false),
  startOAuthLogin: vi.fn()
}))

function mountLogin() {
  return mount(LoginView, {
    global: {
      stubs: {
        AuthLayout: { template: '<div><slot /><slot name="footer" /></div>' },
        DingTalkOAuthSection: true,
        EmailOAuthButtons: true,
        Icon: true,
        LinuxDoOAuthSection: true,
        LoginAgreementPrompt: true,
        OidcOAuthSection: true,
        RouterLink: { template: '<a><slot /></a>' },
        TotpLoginModal: true,
        TurnstileWidget: true,
        WechatOAuthSection: true,
        transition: false
      }
    }
  })
}

const image = { required: true, id: 'first', image: 'data:image/png;base64,AAAA', expires_in: 120 }

beforeEach(() => {
  vi.resetAllMocks()
  getPublicSettingsMock.mockResolvedValue(publicSettings)
  getImage.mockResolvedValue({ data: image })
})

describe('LoginView registration entry', () => {
  it('shows the registration entry when registration is enabled', async () => {
    const wrapper = mountLogin()
    await flushPromises()

    expect(wrapper.text()).toContain('auth.signUp')
  })

  it('hides the registration entry when registration is disabled', async () => {
    getPublicSettingsMock.mockResolvedValueOnce({
      ...publicSettings,
      registration_enabled: false
    })

    const wrapper = mountLogin()
    await flushPromises()

    expect(wrapper.text()).not.toContain('auth.signUp')
  })
})

describe('Password login image challenge', () => {
  afterEach(() => vi.useRealTimers())

  it('blocks empty codes, sends the current proof and replaces it after a failure', async () => {
    const wrapper = mountLogin()
    await flushPromises()
    expect(getImage).toHaveBeenCalledWith('/auth/login/captcha', expect.anything())
    await wrapper.get('#email').setValue('user@example.com')
    await wrapper.get('#password').setValue('password')
    await wrapper.get('form').trigger('submit')
    expect(login).not.toHaveBeenCalled()
    await wrapper.get('#login-image-code').setValue('abC34')
    login.mockRejectedValueOnce({ reason: 'LOGIN_CAPTCHA_INVALID' })
    getImage.mockResolvedValueOnce({ data: { ...image, id: 'second' } })
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(login).toHaveBeenCalledWith(expect.objectContaining({
      login_captcha_id: 'first', login_captcha_code: 'abC34'
    }))
    expect(getImage).toHaveBeenCalledTimes(2)
    expect((wrapper.get('#login-image-code').element as HTMLInputElement).value).toBe('')
    expect(wrapper.get('button[type=submit]').attributes('disabled')).toBeDefined()
    await wrapper.get('#login-image-code').setValue('X9WY3')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(login).toHaveBeenLastCalledWith(expect.objectContaining({ login_captcha_id: 'second' }))
    wrapper.unmount()
  })

  it('allows retry, manual replacement and refresh after expiry', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    getImage.mockRejectedValueOnce(new Error('offline'))
    const wrapper = mountLogin()
    await flushPromises()
    expect(wrapper.text()).toContain('auth.loginImageFailed')
    await wrapper.get('button[aria-live]').trigger('click')
    await flushPromises()
    await wrapper.get('#login-image-code').setValue('ABCD3')
    await wrapper.get('button[aria-label="auth.loginImageRefresh"]').trigger('click')
    await flushPromises()
    expect((wrapper.get('#login-image-code').element as HTMLInputElement).value).toBe('')
    await vi.advanceTimersByTimeAsync(120000)
    expect(wrapper.text()).toContain('auth.loginImageExpired')
    expect(wrapper.find('#login-image-code').exists()).toBe(false)
    await wrapper.get('button[aria-live]').trigger('click')
    await flushPromises()
    expect(wrapper.find('#login-image-code').exists()).toBe(true)
    wrapper.unmount()
  })

  it.each([
    { turnstile_enabled: true, turnstile_site_key: 'site' },
    { tencent_captcha_enabled: true, tencent_captcha_app_id: 'app' },
    { aliyun_captcha_enabled: true, aliyun_captcha_scene_id: 'scene', aliyun_captcha_prefix: 'prefix' }
  ])('leaves verification to the configured provider %o', async (settings) => {
    getPublicSettingsMock.mockResolvedValueOnce({ ...publicSettings, ...settings })
    const wrapper = mountLogin()
    await flushPromises()
    expect(getImage).not.toHaveBeenCalled()
    expect(wrapper.find('#login-image-code').exists()).toBe(false)
    wrapper.unmount()
  })
})
