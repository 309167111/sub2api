<template>
  <div>
    <div class="mb-1.5 flex items-center justify-between gap-2">
      <label for="login-image-code" class="input-label mb-0">{{ t('auth.loginImageCode') }}</label>
      <button
        v-if="challenge"
        type="button"
        class="text-sm font-medium text-primary-600 hover:underline dark:text-primary-400"
        :disabled="disabled"
        @click="refresh"
      >
        {{ t('auth.loginImageRefresh') }}
      </button>
    </div>
    <div v-if="challenge" class="flex items-center gap-3">
      <input
        id="login-image-code"
        v-model.trim="code"
        class="input min-w-0 flex-1"
        required
        maxlength="5"
        autocomplete="off"
        autocapitalize="characters"
        :spellcheck="false"
        :disabled="disabled"
        aria-describedby="login-code-hint"
      />
      <button
        type="button"
        class="w-[44%] max-w-[152px] overflow-hidden rounded-lg focus-visible:ring-2 focus-visible:ring-primary-500"
        :aria-label="t('auth.loginImageRefresh')"
        :disabled="disabled"
        @click="refresh"
      >
        <img :src="challenge.image" width="152" height="52" alt="" />
      </button>
    </div>
    <p v-if="challenge" id="login-code-hint" class="mt-1 text-xs text-gray-500 dark:text-dark-400">
      {{ t('auth.loginImageHint') }}
    </p>
    <button
      v-else
      type="button"
      aria-live="polite"
      class="input text-sm text-primary-600 dark:text-primary-400"
      :disabled="loading || disabled"
      @click="retry"
    >
      {{ t(status) }}
    </button>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { apiClient } from '@/api/client'

interface Challenge {
  required: boolean
  id: string
  image: string
  expires_in: number
}

defineProps<{ disabled: boolean }>()
const { t } = useI18n()
const challenge = ref<Challenge>()
const code = ref('')
const loading = ref(false)
const status = ref('auth.captchaLoading')
let expiry: ReturnType<typeof setTimeout> | undefined
const controller = new AbortController()

const proof = computed(() => {
  if (!challenge.value || !/^[a-z0-9]{5}$/i.test(code.value)) return undefined
  return { login_captcha_id: challenge.value.id, login_captcha_code: code.value }
})

async function refresh() {
  if (loading.value) return
  clearTimeout(expiry)
  challenge.value = undefined
  code.value = ''
  loading.value = true
  status.value = 'auth.captchaLoading'
  try {
    const { data } = await apiClient.get<Challenge>('/auth/login/captcha', { signal: controller.signal })
    if (controller.signal.aborted) return
    if (data.required === false) {
      status.value = 'auth.loginCaptchaChanged'
      return
    }
    if (!data.id || !data.image || !data.expires_in) {
      status.value = 'auth.loginImageFailed'
      return
    }
    challenge.value = data
    expiry = setTimeout(() => {
      challenge.value = undefined
      code.value = ''
      status.value = 'auth.loginImageExpired'
    }, data.expires_in * 1000)
  } catch {
    status.value = 'auth.loginImageFailed'
  } finally {
    loading.value = false
  }
}

function retry() {
  if (status.value === 'auth.loginCaptchaChanged') window.location.reload()
  else void refresh()
}

onMounted(refresh)
onUnmounted(() => {
  controller.abort()
  clearTimeout(expiry)
})
defineExpose({ proof, refresh })
</script>
