<template>
  <AppLayout>
    <div class="mx-auto max-w-7xl">
      <header class="mb-4 lg:hidden">
        <h1 class="text-2xl font-semibold">{{ t('svgVideo.title') }}</h1>
        <p class="mt-1 text-sm text-gray-500 dark:text-gray-400">{{ t('svgVideo.description') }}</p>
      </header>
      <div class="grid items-start gap-5 xl:grid-cols-[minmax(0,420px)_minmax(0,1fr)]">
        <form class="card space-y-4 p-5" @submit.prevent="generate">
          <fieldset :disabled="busy" class="space-y-4">
            <div class="grid grid-cols-2 gap-1 rounded-xl bg-gray-100 p-1 dark:bg-dark-700">
              <button v-for="choice in modes" :key="choice" type="button" :aria-pressed="mode === choice"
                class="rounded-lg px-2 py-2 text-sm font-medium focus-visible:outline-primary-500"
                :class="mode === choice ? 'bg-white text-primary-700 shadow-sm dark:bg-dark-900 dark:text-primary-300' : 'text-gray-600 dark:text-gray-400'"
                @click="mode = choice">
                {{ t(choice === 'text' ? 'svgVideo.textMode' : 'svgVideo.referenceMode') }}
              </button>
            </div>
            <div v-if="mode === 'reference'" class="space-y-3">
              <MediaUpload :title="t('svgVideo.referenceImage')" :select-label="t('svgVideo.chooseImage')"
                accept="image/png,image/jpeg,image/webp" detail="PNG · JPEG · WebP" :filename="imageName"
                :thumbnail="referenceImage?.dataUrl" @select="selectReference" @remove="clearReference" />
              <p id="reference-hint" class="text-xs text-gray-500 dark:text-gray-400">{{ t('svgVideo.referenceHint') }}</p>
              <p v-if="readingImage" role="status" class="text-sm">{{ t('common.loading') }}</p>
              <p v-if="imageError" role="alert" class="text-sm text-red-600 dark:text-red-400">{{ imageError }}</p>
              <label class="block">
                <span class="input-label">{{ t('svgVideo.imageUse') }}</span>
                <select v-model="imageUse" class="input">
                  <option value="guide">{{ t('svgVideo.guide') }}</option>
                  <option value="embed">{{ t('svgVideo.embed') }}</option>
                </select>
              </label>
            </div>
            <label class="block">
              <span class="input-label">{{ t(mode === 'reference' ? 'svgVideo.editPrompt' : 'svgVideo.prompt') }}</span>
              <textarea v-model="prompt" class="input min-h-32 resize-y" :required="mode === 'text'" maxlength="4000"
                :placeholder="t(mode === 'reference' ? 'svgVideo.editPlaceholder' : 'svgVideo.placeholder')" />
            </label>
            <MediaUpload :title="t('svgVideo.audio')" :select-label="t('svgVideo.chooseAudio')"
              accept="audio/*,.mp3,.m4a,.wav,.ogg,.aac,.flac" :detail="t('svgVideo.audioHint')" :filename="audioTrack?.name"
              @select="selectAudio" @remove="removeAudio" />
            <p v-if="audioError" role="alert" class="text-sm text-red-600 dark:text-red-400">{{ audioError }}</p>
            <div>
              <label for="svg-duration" class="input-label">{{ t('svgVideo.duration') }}</label>
              <div class="flex flex-wrap items-center gap-2">
                <input id="svg-duration" v-model.number="seconds" type="number" min="1" :max="maxSeconds" step="1"
                  required class="input w-24" aria-describedby="svg-duration-hint" :aria-invalid="!validDuration" />
                <button v-for="n in [4, 6, 10]" :key="n" type="button" :aria-pressed="seconds === n"
                  class="rounded-lg border px-3 py-2 text-sm focus-visible:outline-primary-500"
                  :class="seconds === n ? 'border-primary-500 text-primary-700 dark:text-primary-300' : 'border-gray-200 dark:border-dark-600'"
                  @click="seconds = n">{{ t('svgVideo.seconds', { n }) }}</button>
              </div>
              <p id="svg-duration-hint" class="mt-1 text-xs"
                :class="validDuration ? 'text-gray-500 dark:text-gray-400' : 'text-red-600 dark:text-red-400'">
                {{ t('svgVideo.durationHint', { max: maxSeconds }) }}
              </p>
            </div>
            <div class="flex items-center justify-between border-t pt-4 dark:border-dark-700">
              <h2 class="font-semibold">{{ t('imagePlayground.settings') }}</h2>
              <button type="button" class="btn btn-secondary py-1 text-xs" :disabled="loading" @click="loadKeys">
                {{ t('common.refresh') }}
              </button>
            </div>
            <label v-if="keys.length" class="block">
              <span class="input-label">{{ t('svgVideo.group') }}</span>
              <select v-model="groupFilter" class="input" :disabled="loading" @change="selectGroupKey">
                <option value="all">{{ t('svgVideo.allGroups') }}</option>
                <option v-for="[id, name] in groupChoices" :key="id" :value="id">{{ name }}</option>
              </select>
            </label>
            <label v-if="keys.length" class="block">
              <span class="input-label">{{ t('imagePlayground.key') }}</span>
              <select v-model.number="keyId" class="input" :disabled="loading">
                <option v-for="key in filteredKeys" :key="key.id" :value="key.id">
                  {{ key.group?.name ? key.group.name + ' · ' : '' }}{{ key.name }} · …{{ key.key.slice(-4) }}
                </option>
              </select>
            </label>
            <p v-else class="text-sm text-gray-500">
              {{ t(loading ? 'common.loading' : 'svgVideo.noKeys') }}
              <router-link v-if="!loading" to="/keys" class="text-primary-600">{{ t('svgVideo.manageKeys') }}</router-link>
            </p>
            <label v-if="selectedKey" class="block">
              <span class="input-label">{{ t(mode === 'reference' ? 'svgVideo.visionModel' : 'svgVideo.model') }}</span>
              <select v-model="model" class="input" :disabled="loadingModels || loading">
                <option v-if="!models.length" value="">{{ t(loadingModels ? 'common.loading' : 'svgVideo.noModels') }}</option>
                <option v-for="id in models" :key="id" :value="id">{{ id }}</option>
              </select>
            </label>
          </fieldset>
          <p v-if="settingsError || generationError" role="alert" class="text-sm text-red-600 dark:text-red-400">
            {{ settingsError || generationError }}
          </p>
          <button class="btn btn-primary w-full" type="submit" :disabled="!ready">
            {{ t(generating ? 'svgVideo.generating' : 'svgVideo.run') }}
          </button>
          <p class="text-xs text-gray-500 dark:text-gray-400">{{ t('svgVideo.billing') }}</p>
        </form>

        <section class="card min-w-0 space-y-4 p-5">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h2 class="font-semibold">{{ t(!generating && isDemo ? 'svgVideo.demo' : 'svgVideo.result') }}</h2>
            <span class="text-xs text-gray-500 dark:text-gray-400">960 × 540 · 24 fps · {{ t('svgVideo.seconds', { n: generating ? seconds : filmSeconds }) }}</span>
          </div>
          <div class="relative aspect-video overflow-hidden rounded-xl bg-gray-900">
            <div ref="playerHost" class="h-full w-full" :aria-busy="generating" />
            <div v-if="generating" role="status" class="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-gray-900 text-sm text-white">
              <span aria-hidden="true" class="h-7 w-7 rounded-full border-2 border-white/30 border-t-white motion-safe:animate-spin" />
              {{ t('svgVideo.generating') }}
            </div>
          </div>
          <div v-show="!generating" class="flex flex-wrap items-center justify-between gap-3">
            <p v-if="caption" class="min-w-0 flex-1 break-words text-sm text-gray-600 dark:text-gray-300">{{ caption }}</p>
            <a v-if="downloadUrl" class="btn btn-secondary" :href="downloadUrl" download="svg-video.mp4">{{ t('svgVideo.download') }}</a>
            <button v-else class="btn btn-secondary" type="button" :disabled="busy || checkingAudio" @click="exportVideo">
              {{ exporting ? t('svgVideo.exporting', { percent }) : t('svgVideo.export') }}
            </button>
          </div>
          <p v-if="exportError" role="alert" class="text-sm text-red-600 dark:text-red-400">{{ exportError }}</p>
        </section>
      </div>
    </div>
  </AppLayout>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { createRoot, type Root } from 'react-dom/client'
import AppLayout from '@/components/layout/AppLayout.vue'
import MediaUpload from '@/components/svgVideo/MediaUpload.vue'
import { keysAPI } from '@/api/keys'
import { GatewayError } from '@/api/playgroundGateway'
import { listVideoModels, generateFilm, InvalidFilmError, type VideoReference } from '@/api/svgVideo'
import { SvgFilm, videoConfig, type ReferenceImage } from '@/components/svgVideo/SvgFilm'
import { filmPlayer } from '@/components/svgVideo/player'
import { demoFilm } from '@/components/svgVideo/demo'
import type { ApiKey } from '@/types'

const { t } = useI18n()
const lifetime = new AbortController()
const playerHost = ref<HTMLElement>()
let root: Root | undefined
const film = shallowRef(demoFilm)
const audioTrack = shallowRef<{ url: string; name: string }>()
const audioError = ref('')
const checkingAudio = ref(false)
let cancelAudioCheck: (() => void) | undefined
const playbackFilm = computed(() => audioTrack.value ? { ...film.value, audioSrc: audioTrack.value.url } : film.value)
const filmSeconds = ref(6)
const isDemo = ref(true)
const caption = ref('')
const prompt = ref('')
const modes = ['text', 'reference'] as const
const mode = ref<(typeof modes)[number]>('text')
const imageUse = ref<VideoReference['use']>('guide')
const referenceImage = shallowRef<ReferenceImage>()
const imageName = ref('')
const imageError = ref('')
const readingImage = ref(false)
let selection = 0
const maxSeconds = 60
const seconds = ref<number | ''>(6)
const validDuration = computed(() => typeof seconds.value === 'number' && Number.isInteger(seconds.value) &&
  seconds.value >= 1 && seconds.value <= maxSeconds)
const keys = shallowRef<ApiKey[]>([])
const groupFilter = ref('all')
const groupChoices = computed(() => new Map(keys.value.map(key => [
  String(key.group_id ?? ''), key.group?.name || (key.group_id ? '#' + key.group_id : t('svgVideo.ungrouped'))
] as const)))
const filteredKeys = computed(() => groupFilter.value === 'all' ? keys.value :
  keys.value.filter(key => String(key.group_id ?? '') === groupFilter.value))
const keyId = ref(0)
const selectedKey = computed(() => keys.value.find(key => key.id === keyId.value))
const models = ref<string[]>([])
const model = ref('')
const loading = ref(false)
const loadingModels = ref(false)
const generating = ref(false)
const exporting = ref(false)
const percent = ref(0)
const downloadUrl = ref('')
const settingsError = ref('')
const generationError = ref('')
const exportError = ref('')
const busy = computed(() => generating.value || exporting.value)
const ready = computed(() => validDuration.value && !busy.value && !checkingAudio.value && !loading.value && !loadingModels.value &&
  (mode.value === 'text' ? !!prompt.value.trim() : !!referenceImage.value && !readingImage.value) &&
  !!selectedKey.value && !!model.value && models.value.includes(model.value))

function clearReference() {
  selection++
  referenceImage.value = undefined
  imageName.value = ''
  imageError.value = ''
  readingImage.value = false
}

async function selectReference(file: File) {
  clearReference()
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 12 * 1024 * 1024) {
    imageError.value = t('svgVideo.invalidImage')
    return
  }
  const current = selection
  readingImage.value = true
  const url = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    if (current !== selection) return
    // Freeze a still frame and keep multimodal requests and exported SVG frames bounded.
    const scale = Math.min(1, 1600 / Math.max(image.naturalWidth, image.naturalHeight))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
    const context = canvas.getContext('2d')
    if (!context) throw new Error()
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    referenceImage.value = { dataUrl: canvas.toDataURL('image/webp', 0.92), width: canvas.width, height: canvas.height }
    imageName.value = file.name
  } catch {
    if (current === selection) imageError.value = t('svgVideo.invalidImage')
  } finally {
    URL.revokeObjectURL(url)
    if (current === selection) readingImage.value = false
  }
}

function removeAudio() {
  cancelAudioCheck?.()
  if (audioTrack.value) URL.revokeObjectURL(audioTrack.value.url)
  audioTrack.value = undefined
  audioError.value = ''
}

function selectAudio(file: File) {
  cancelAudioCheck?.()
  audioError.value = ''
  if (!file.type.startsWith('audio/') && !/\.(mp3|m4a|wav|ogg|aac|flac)$/i.test(file.name)) {
    audioError.value = t('svgVideo.invalidAudio')
    return
  }
  const url = URL.createObjectURL(file)
  const probe = new Audio()
  checkingAudio.value = true
  const finish = (accepted: boolean) => {
    probe.onloadedmetadata = probe.onerror = null
    probe.removeAttribute('src')
    probe.load()
    checkingAudio.value = false
    cancelAudioCheck = undefined
    if (accepted) {
      if (audioTrack.value) URL.revokeObjectURL(audioTrack.value.url)
      audioTrack.value = { url, name: file.name }
    } else {
      URL.revokeObjectURL(url)
    }
  }
  cancelAudioCheck = () => finish(false)
  probe.preload = 'metadata'
  probe.onloadedmetadata = () => finish(true)
  probe.onerror = () => {
    finish(false)
    audioError.value = t('svgVideo.invalidAudio')
  }
  probe.src = url
}

function message(error: unknown, fallback: string) {
  if (error instanceof GatewayError) {
    const details = [`HTTP ${error.status} · ${error.path}`]
    if (error.status === 504) details.push(t('svgVideo.gatewayTimeout'))
    if (error.message) details.push(error.message)
    if (error.requestId) details.push(t('svgVideo.requestId', { id: error.requestId }))
    return details.join(' · ')
  }
  return error && typeof error === 'object' && 'message' in error && typeof error.message === 'string' && error.message
    ? error.message : fallback
}

function selectGroupKey() {
  if (!filteredKeys.value.some(key => key.id === keyId.value)) keyId.value = filteredKeys.value[0]?.id ?? 0
}

async function loadKeys() {
  loading.value = true
  settingsError.value = ''
  const previous = keyId.value
  try {
    const available: ApiKey[] = []
    let page = 1
    while (!lifetime.signal.aborted) {
      const result = await keysAPI.list(page, 100, { status: 'active' }, { signal: lifetime.signal })
      available.push(...result.items.filter(key => key.status === 'active' &&
        (!key.expires_at || Date.parse(key.expires_at) > Date.now())))
      if (page >= result.pages) break
      page++
    }
    keys.value = available
    if (!groupChoices.value.has(groupFilter.value)) groupFilter.value = 'all'
    keyId.value = filteredKeys.value.find(key => key.id === previous)?.id ?? filteredKeys.value[0]?.id ?? 0
  } catch (error) {
    keys.value = []
    if (!lifetime.signal.aborted) settingsError.value = message(error, t('imagePlayground.loadError'))
  } finally {
    loading.value = false
  }
}

watch(selectedKey, async (key, _, onCleanup) => {
  const controller = new AbortController()
  onCleanup(() => controller.abort())
  const previous = model.value
  models.value = []
  model.value = ''
  loadingModels.value = !!key
  if (!key) return
  settingsError.value = ''
  try {
    const catalog = await listVideoModels(key.key, controller.signal)
    if (controller.signal.aborted) return
    models.value = catalog
    model.value = catalog.includes(previous) ? previous : catalog[0] ?? ''
  } catch (error) {
    if (!controller.signal.aborted) settingsError.value = message(error, t('imagePlayground.modelError'))
  } finally {
    if (!controller.signal.aborted) loadingModels.value = false
  }
})

function clearDownload() {
  if (downloadUrl.value) URL.revokeObjectURL(downloadUrl.value)
  downloadUrl.value = ''
}

async function generate() {
  const duration = seconds.value
  if (!ready.value || !selectedKey.value || typeof duration !== 'number') return
  generating.value = true
  generationError.value = ''
  const reference = mode.value === 'reference' && referenceImage.value
    ? { use: imageUse.value, image: referenceImage.value } : undefined
  const description = prompt.value.trim() || t(imageUse.value === 'embed' ? 'svgVideo.embedPrompt' : 'svgVideo.guidePrompt')
  try {
    const next = await generateFilm(selectedKey.value.key, model.value, description, duration, lifetime.signal, reference)
    if (lifetime.signal.aborted) return
    film.value = next
    filmSeconds.value = duration
    caption.value = description
    isDemo.value = false
  } catch (error) {
    if (!lifetime.signal.aborted) generationError.value = error instanceof InvalidFilmError
      ? t('svgVideo.invalid') : message(error, t('imagePlayground.requestError'))
  } finally {
    generating.value = false
  }
}

async function exportVideo() {
  if (busy.value || checkingAudio.value) return
  exporting.value = true
  percent.value = 0
  exportError.value = ''
  try {
    const { canRenderMediaOnWeb, renderMediaOnWeb } = await import('@remotion/web-renderer')
    const renderFilm = playbackFilm.value
    const format = { container: 'mp4', videoCodec: 'h264', muted: !renderFilm.audioSrc } as const
    const support = await canRenderMediaOnWeb({ ...format, ...videoConfig })
    if (lifetime.signal.aborted) return
    if (!support.canRender) {
      exportError.value = t('svgVideo.unsupported')
      return
    }
    const result = await renderMediaOnWeb({
      ...format, composition: { id: 'SvgFilm', component: SvgFilm, ...videoConfig,
        durationInFrames: filmSeconds.value * videoConfig.fps, defaultProps: { film: renderFilm } },
      inputProps: { film: renderFilm }, signal: lifetime.signal,
      onProgress: ({ progress }) => { percent.value = Math.round(progress * 100) }
    })
    const blob = await result.getBlob()
    if (!lifetime.signal.aborted) downloadUrl.value = URL.createObjectURL(blob)
  } catch (error) {
    if (!lifetime.signal.aborted) exportError.value = message(error, t('svgVideo.exportFailed'))
  } finally {
    exporting.value = false
  }
}

watch([playbackFilm, filmSeconds], () => {
  clearDownload()
  exportError.value = ''
})
watch([playbackFilm, filmSeconds, generating], () => {
  root?.render(generating.value ? null : filmPlayer(playbackFilm.value, filmSeconds.value))
})

onMounted(() => {
  if (playerHost.value) {
    root = createRoot(playerHost.value)
    root.render(filmPlayer(film.value, filmSeconds.value))
  }
  void loadKeys()
})

onBeforeUnmount(() => {
  selection++
  lifetime.abort()
  root?.unmount()
  removeAudio()
  clearDownload()
})
</script>
