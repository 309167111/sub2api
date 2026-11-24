<template>
  <AppLayout>
    <div class="mx-auto max-w-7xl">
      <div class="mb-4 lg:hidden">
        <h1 class="text-2xl font-semibold text-gray-900 dark:text-white">{{ t('imagePlayground.title') }}</h1>
        <p class="mt-1 text-sm text-gray-500 dark:text-gray-400">{{ t('imagePlayground.description') }}</p>
      </div>

      <div class="grid items-start gap-5 xl:grid-cols-[minmax(0,420px)_minmax(0,1fr)]">
        <form class="card space-y-5 p-5" :aria-busy="busy" @submit.prevent="generate">
          <fieldset :disabled="busy" class="space-y-4">
            <div class="grid grid-cols-2 gap-1 rounded-xl bg-gray-100 p-1 dark:bg-dark-700">
              <button v-for="choice in modes" :key="choice" type="button"
                class="rounded-lg px-2 py-2 text-sm font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-500"
                :class="mode === choice
                  ? 'bg-white text-primary-700 shadow-sm dark:bg-dark-900 dark:text-primary-300'
                  : 'text-gray-600 enabled:hover:text-primary-700 dark:text-gray-400 dark:enabled:hover:text-primary-300'"
                :aria-pressed="mode === choice" @click="mode = choice">
                {{ t(`imagePlayground.${choice}`) }}
              </button>
            </div>
            <label class="block">
              <span class="input-label">{{ t('imagePlayground.prompt') }}</span>
              <textarea v-model="prompt" class="input min-h-32 resize-y" required
                :placeholder="t('imagePlayground.placeholder')" />
            </label>
            <div v-if="mode === 'edit'" class="space-y-2">
              <label class="block">
                <span class="input-label">{{ t('imagePlayground.references') }}</span>
                <input type="file"
                  class="sr-only" multiple accept="image/png,image/jpeg,image/webp" @change="selectFiles($event, false)" />
                <span class="image-upload-trigger">
                  <span class="image-upload-icon"><Icon name="upload" size="sm" aria-hidden="true" /></span>
                  {{ t(references.length ? 'imagePlayground.replaceReferences' : 'imagePlayground.chooseReferences') }}
                </span>
              </label>
              <ul v-if="references.length" class="space-y-1">
                <li v-for="(file, index) in references" :key="index" class="flex items-center gap-2 text-xs">
                  <span class="min-w-0 flex-1 truncate">{{ file.name }}</span>
                  <button type="button" class="text-primary-600 dark:text-primary-400"
                    @click="removeReference(index)">{{ t('common.remove') }}</button>
                </li>
              </ul>
              <label class="block">
                <span class="input-label">{{ t('imagePlayground.mask') }}</span>
                <input type="file" class="sr-only" accept="image/png" @change="selectFiles($event, true)" />
                <span class="image-upload-trigger">
                  <span class="image-upload-icon"><Icon name="upload" size="sm" aria-hidden="true" /></span>
                  {{ t(mask ? 'imagePlayground.replaceMask' : 'imagePlayground.chooseMask') }}
                </span>
              </label>
              <div v-if="mask" class="flex items-center gap-2 text-xs">
                <span class="min-w-0 flex-1 truncate">{{ mask.name }}</span>
                <button type="button" class="text-primary-600 dark:text-primary-400"
                  @click="acceptFiles(references, null)">{{ t('common.remove') }}</button>
              </div>
              <p class="text-xs text-gray-500 dark:text-gray-400">{{ t('imagePlayground.uploads') }}</p>
              <p v-if="fileError" role="alert" class="text-sm text-red-600 dark:text-red-400">{{ fileError }}</p>
            </div>
          </fieldset>

          <fieldset :disabled="busy || loadingSettings || creatingKey" class="space-y-3 border-t pt-4 dark:border-dark-700">
            <div class="flex items-center justify-between gap-3">
              <h2 class="font-semibold">{{ t('imagePlayground.settings') }}</h2>
              <button type="button" class="btn btn-secondary py-1 text-xs" @click="loadSettings">
                {{ t('common.refresh') }}
              </button>
            </div>
            <label class="block">
              <span class="input-label">{{ t('imagePlayground.group') }}</span>
              <select v-model.number="groupId" class="input" @change="loadKeys()">
                <option v-if="!groups.length" :value="0">{{ t(loadingSettings ? 'common.loading' : 'imagePlayground.noGroups') }}</option>
                <option v-for="group in groups" :key="group.id" :value="group.id">{{ group.name }}</option>
              </select>
            </label>
            <label v-if="groupId" class="block">
              <span class="input-label">{{ t('imagePlayground.key') }}</span>
              <select v-model.number="keyId" class="input" @change="loadModels">
                <option v-if="!keys.length" :value="0">{{ t(loadingSettings ? 'common.loading' : 'imagePlayground.noKeys') }}</option>
                <option v-for="key in keys" :key="key.id" :value="key.id">{{ key.name }} · …{{ key.key.slice(-4) }}</option>
              </select>
            </label>
            <button v-if="groupId && !keys.length && !loadingSettings && !settingsError" type="button"
              class="btn btn-secondary w-full" @click="createKey">
              {{ t('imagePlayground.createKey') }}
            </button>
            <label v-if="keyId" class="block">
              <span class="input-label">{{ t('imagePlayground.model') }}</span>
              <select v-model="model" class="input" :disabled="loadingModels">
                <option v-if="!models.length" value="">{{ t(loadingModels ? 'common.loading' : 'imagePlayground.noModels') }}</option>
                <option v-for="item in models" :key="item" :value="item">{{ item }}</option>
              </select>
            </label>
            <p v-if="settingsError || modelError" role="alert" class="text-sm text-red-600 dark:text-red-400">
              {{ settingsError || modelError }}
            </p>
            <p v-if="groupPrices.length" class="text-xs text-gray-500 dark:text-gray-400">
              {{ t('imagePlayground.groupPricing') }} · {{ groupPrices.join(' · ') }}
            </p>
            <div class="grid grid-cols-2 gap-3">
              <label>
                <span class="input-label">{{ t('imagePlayground.size') }}</span>
                <select v-model="size" class="input">
                  <option value="">{{ t('imagePlayground.auto') }}</option>
                  <option value="1024x1024">1:1 · 1024 × 1024</option>
                  <option value="1536x1024">3:2 · 1536 × 1024</option>
                  <option value="1024x1536">2:3 · 1024 × 1536</option>
                  <template v-if="supportsLargerSizes">
                    <option value="2048x2048">1:1 · 2048 × 2048</option>
                    <option value="2048x1152">16:9 · 2048 × 1152</option>
                    <option value="3840x2160">16:9 · 3840 × 2160</option>
                    <option value="2160x3840">9:16 · 2160 × 3840</option>
                  </template>
                </select>
              </label>
              <label>
                <span class="input-label">{{ t('imagePlayground.quality') }}</span>
                <select v-model="quality" class="input">
                  <option value="">{{ t('imagePlayground.auto') }}</option>
                  <option v-for="level in qualityLevels" :key="level" :value="level">{{ t(`imagePlayground.${level}`) }}</option>
                </select>
              </label>
            </div>
            <details>
              <summary class="cursor-pointer text-sm font-medium">{{ t('imagePlayground.advanced') }}</summary>
              <div class="mt-3 grid grid-cols-2 gap-3">
                <label>
                  <span class="input-label">{{ t('imagePlayground.count') }}</span>
                  <select v-model.number="count" class="input">
                    <option v-for="number in 10" :key="number" :value="number">{{ number }}</option>
                  </select>
                </label>
                <label>
                  <span class="input-label">{{ t('imagePlayground.format') }}</span>
                  <select v-model="format" class="input">
                    <option value="png">PNG</option>
                    <option value="jpeg">JPEG</option>
                    <option value="webp">WebP</option>
                  </select>
                </label>
                <label v-if="format !== 'png'">
                  <span class="input-label">{{ t('imagePlayground.compression') }} (%)</span>
                  <input v-model.number="compression" class="input" type="number" min="0" max="100" />
                </label>
                <label>
                  <span class="input-label">{{ t('imagePlayground.background') }}</span>
                  <select v-model="background" class="input">
                    <option value="">{{ t('imagePlayground.auto') }}</option>
                    <option value="opaque">{{ t('imagePlayground.opaque') }}</option>
                  </select>
                </label>
                <label v-if="supportsComplexity">
                  <span class="input-label">{{ t('imagePlayground.complexity') }}</span>
                  <select v-model="complexity" class="input">
                    <option value="">{{ t('imagePlayground.auto') }}</option>
                    <option v-for="level in qualityLevels" :key="level" :value="level">{{ t(`imagePlayground.${level}`) }}</option>
                  </select>
                </label>
              </div>
            </details>
          </fieldset>
          <button type="submit" class="btn btn-primary w-full" :disabled="!canGenerate">
            {{ t(busy ? 'common.loading' : mode === 'edit' ? 'imagePlayground.runEdit' : 'imagePlayground.run') }}
          </button>
        </form>

        <div class="min-w-0 space-y-5">
          <section class="card space-y-4 p-5">
            <h2 class="font-semibold">{{ t('imagePlayground.results') }}</h2>
            <div v-if="images.length" class="grid gap-4" :class="{ 'sm:grid-cols-2': images.length > 1 }">
              <figure v-for="(source, index) in images" :key="index" class="min-w-0 overflow-hidden rounded-lg bg-gray-100 dark:bg-dark-700">
                <img :src="source" :alt="t('imagePlayground.resultImage', { number: index + 1 })"
                  class="max-h-[65vh] w-full object-contain" referrerpolicy="no-referrer" />
                <figcaption class="flex flex-wrap justify-center gap-2 p-2">
                  <a v-if="source.startsWith('http')" class="btn btn-secondary text-xs" :href="source"
                    target="_blank" rel="noopener noreferrer">{{ t('imagePlayground.open') }}</a>
                  <button type="button" class="btn btn-secondary text-xs" @click="downloadImage(source, index)">
                    {{ t('imagePlayground.download') }}
                  </button>
                  <button type="button" class="btn btn-secondary text-xs" :disabled="busy || readingReference"
                    @click="useAsReference(source, index)">{{ t('imagePlayground.useAsReference') }}</button>
                </figcaption>
              </figure>
            </div>
            <div v-else class="grid min-h-72 place-items-center rounded-xl border border-dashed border-gray-200 bg-gray-50/70 p-6 text-center dark:border-dark-600 dark:bg-dark-900">
              <div class="flex max-w-sm flex-col items-center gap-3">
                <span class="grid h-11 w-11 place-items-center rounded-xl bg-primary-50 text-primary-600 dark:bg-primary-950 dark:text-primary-300">
                  <Icon :name="busy ? 'sync' : resultError ? 'infoCircle' : 'sparkles'" size="md" aria-hidden="true"
                    :class="{ 'motion-safe:animate-spin': busy }" />
                </span>
                <p role="status" class="text-sm text-gray-500 dark:text-gray-400">
                  {{ busy ? t('imagePlayground.waiting') : resultError || t('imagePlayground.emptyResult') }}
                </p>
              </div>
            </div>
            <p v-if="images.length && resultError" role="alert" class="text-sm text-red-600 dark:text-red-400">{{ resultError }}</p>
          </section>

          <section class="card p-5">
            <h2 class="font-semibold">{{ t('imagePlayground.history') }}</h2>
            <p v-if="!history.length" class="mt-3 text-sm text-gray-500 dark:text-gray-400">
              {{ t('imagePlayground.emptyHistory') }}
            </p>
            <ul v-else class="mt-3 divide-y divide-gray-100 dark:divide-dark-700">
              <li v-for="entry in history" :key="entry.id" class="flex flex-wrap items-center justify-between gap-2 py-3">
                <div class="min-w-0 flex-1">
                  <p class="truncate text-sm font-medium" :title="entry.prompt">{{ entry.prompt }}</p>
                  <p class="text-xs text-gray-500 dark:text-gray-400">
                    {{ entry.model }} · {{ t(`imagePlayground.${entry.status}`) }} · {{ new Date(entry.createdAt).toLocaleString() }}
                  </p>
                </div>
                <div class="flex flex-wrap gap-2">
                  <button type="button" class="btn btn-secondary text-xs" :disabled="busy" @click="openEntry(entry)">
                    {{ t(entry.taskId ? 'imagePlayground.refreshTask' : 'imagePlayground.results') }}
                  </button>
                  <button type="button" class="btn btn-secondary text-xs" :disabled="busy" @click="prompt = entry.prompt">
                    {{ t('imagePlayground.reuse') }}
                  </button>
                </div>
              </li>
            </ul>
          </section>
        </div>
      </div>
    </div>
  </AppLayout>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import AppLayout from '@/components/layout/AppLayout.vue'
import Icon from '@/components/icons/Icon.vue'
import { keysAPI } from '@/api/keys'
import { userGroupsAPI } from '@/api/groups'
import { getImageSources, getImageTask, listImageModels, submitImage } from '@/api/imagePlayground'
import { useAuthStore } from '@/stores/auth'
import type { ApiKey, Group } from '@/types'

interface Entry {
  id: string
  prompt: string
  model: string
  format: string
  keyId: number
  createdAt: number
  status: 'processing' | 'completed' | 'failed'
  taskId?: string
  expiresAt?: number
}

const { t } = useI18n()
const auth = useAuthStore()
const storageKey = auth.user ? `image-playground:tasks:${auth.user.id}` : ''
const modes = ['generate', 'edit'] as const
const qualityLevels = ['low', 'medium', 'high'] as const
const uploadTypes = ['image/png', 'image/jpeg', 'image/webp']
const MiB = 1024 * 1024
const historyLimit = 20
const lifetime = new AbortController()
let modelRequest: AbortController | undefined
let nextSyncId = 0

const mode = ref<(typeof modes)[number]>('generate')
const prompt = ref('')
const references = ref<File[]>([])
const mask = ref<File | null>(null)
const fileError = ref('')
const groups = ref<Group[]>([])
const keys = ref<ApiKey[]>([])
const models = ref<string[]>([])
const groupId = ref(0)
const keyId = ref(0)
const model = ref('')
const size = ref('')
const quality = ref('')
const format = ref('png')
const count = ref(1)
const compression = ref<number | string>(100)
const background = ref('')
const complexity = ref('')
const loadingSettings = ref(false)
const loadingModels = ref(false)
const creatingKey = ref(false)
const readingReference = ref(false)
const settingsError = ref('')
const modelError = ref('')
const busy = ref(false)
const images = ref<string[]>([])
const resultFormat = ref('png')
const resultError = ref('')
const history = ref<Entry[]>([])
let lastSyncResult: { id: string; images: string[]; error: string } | undefined

const selectedKey = computed(() => keys.value.find(key => key.id === keyId.value))
const selectedGroup = computed(() => groups.value.find(group => group.id === groupId.value))
const groupPrices = computed(() => {
  const group = selectedGroup.value
  if (!group) return []
  return ([['1K', group.image_price_1k], ['2K', group.image_price_2k], ['4K', group.image_price_4k]] as const)
    .flatMap(([tier, price]) => typeof price === 'number' ? [`${tier} $${price}`] : [])
})
const supportsLargerSizes = computed(() => /^gpt-image-2(?:[.-]|$)/.test(model.value))
const supportsComplexity = computed(() => /^gpt-image-2\.6-(flare|sunburst)$/.test(model.value))
const canGenerate = computed(() => !busy.value && !loadingSettings.value && !creatingKey.value && !readingReference.value &&
  !loadingModels.value && !!selectedKey.value && models.value.includes(model.value) &&
  !!prompt.value.trim() && (mode.value === 'generate' || (references.value.length > 0 && !fileError.value)))

watch(model, value => {
  if (value && !supportsLargerSizes.value && Number(size.value.split('x')[0]) > 1536) size.value = ''
})

function errorMessage(error: unknown, fallback: string): string {
  return typeof error === 'object' && error !== null && 'message' in error &&
    typeof error.message === 'string' && error.message ? error.message : fallback
}

async function loadSettings() {
  loadingSettings.value = true
  settingsError.value = ''
  try {
    groups.value = (await userGroupsAPI.getAvailable()).filter(group =>
      group.status === 'active' && group.allow_image_generation &&
      ['openai', 'composite'].includes(group.platform))
    if (!groups.value.some(group => group.id === groupId.value)) groupId.value = groups.value[0]?.id ?? 0
    await loadKeys(keyId.value)
  } catch (error) {
    groups.value = []
    groupId.value = 0
    await loadKeys()
    settingsError.value = errorMessage(error, t('imagePlayground.loadError'))
  } finally {
    loadingSettings.value = false
  }
}

async function loadKeys(preferredKey = 0) {
  modelRequest?.abort()
  loadingSettings.value = true
  settingsError.value = ''
  keys.value = []
  keyId.value = 0
  const group = groupId.value
  try {
    if (group) {
      const available: ApiKey[] = []
      let page = 1
      let pages = 1
      do {
        const result = await keysAPI.list(page++, 100, { group_id: group, status: 'active' }, { signal: lifetime.signal })
        pages = result.pages
        available.push(...result.items.filter(key => key.group_id === group && key.status === 'active' &&
          (!key.expires_at || Date.parse(key.expires_at) > Date.now())))
      } while (page <= pages)
      keys.value = available
      keyId.value = available.find(key => key.id === preferredKey)?.id ?? available[0]?.id ?? 0
    }
  } catch (error) {
    settingsError.value = errorMessage(error, t('imagePlayground.loadError'))
  } finally {
    loadingSettings.value = false
    void loadModels()
  }
}

async function loadModels() {
  modelRequest?.abort()
  const previousModel = model.value
  model.value = ''
  models.value = []
  modelError.value = ''
  const key = selectedKey.value
  const controller = new AbortController()
  modelRequest = controller
  loadingModels.value = !!key
  if (!key || lifetime.signal.aborted) return
  try {
    const catalog = await listImageModels(key.key, controller.signal)
    if (controller.signal.aborted) return
    models.value = catalog
    model.value = [previousModel, 'gpt-image-2'].find(id => catalog.includes(id)) ?? catalog[0] ?? ''
  } catch (error) {
    if (!controller.signal.aborted) modelError.value = errorMessage(error, t('imagePlayground.modelError'))
  } finally {
    if (modelRequest === controller) loadingModels.value = false
  }
}

async function createKey() {
  creatingKey.value = true
  try {
    const key = await keysAPI.create(t('imagePlayground.keyName'), groupId.value)
    await loadKeys(key.id)
  } catch (error) {
    settingsError.value = errorMessage(error, t('imagePlayground.keyError'))
  } finally {
    creatingKey.value = false
  }
}

function acceptFiles(nextReferences: File[], nextMask: File | null): boolean {
  const all = nextMask ? [...nextReferences, nextMask] : nextReferences
  const valid = nextReferences.length <= 16 && all.every(file => uploadTypes.includes(file.type) && file.size <= 12 * MiB) &&
    all.reduce((total, file) => total + file.size, 0) <= 31 * MiB && (!nextMask || nextMask.type === 'image/png')
  fileError.value = valid ? '' : t('imagePlayground.invalidFiles')
  if (valid) {
    references.value = nextReferences
    mask.value = nextMask
  }
  return valid
}

function selectFiles(event: Event, isMask: boolean) {
  const input = event.target as HTMLInputElement
  const files = Array.from(input.files ?? [])
  acceptFiles(isMask ? references.value : files, isMask ? files[0] ?? null : mask.value)
  input.value = ''
}

function removeReference(index: number) {
  acceptFiles(references.value.filter((_, position) => position !== index), mask.value)
}

function saveHistory() {
  if (!storageKey) return
  try {
    sessionStorage.setItem(storageKey, JSON.stringify(history.value.filter(entry => entry.taskId)))
  } catch {
    // The active view can still show results when session storage is unavailable.
  }
}

function remember(entry: Entry) {
  history.value = [entry, ...history.value].slice(0, historyLimit)
  saveHistory()
}

async function readTask(entry: Entry, secret: string, waitForResult: boolean) {
  if (!entry.taskId) return
  const signal = lifetime.signal
  const taskId = entry.taskId
  try {
    do {
      if (entry.expiresAt && entry.expiresAt <= Date.now()) {
        resultError.value = t('imagePlayground.expired')
        return
      }
      const task = await getImageTask(taskId, secret, signal)
      if (signal.aborted) return
      if (entry.status !== task.status) {
        entry.status = task.status
        saveHistory()
      }
      if (task.status === 'completed') {
        images.value = getImageSources(task.result, entry.format, task.image_url)
        if (!images.value.length) resultError.value = t('imagePlayground.noImages')
        return
      }
      if (task.status === 'failed') {
        resultError.value = task.error?.message || t('imagePlayground.requestError')
        return
      }
      if (!waitForResult) {
        resultError.value = t('imagePlayground.processing')
        return
      }
      await new Promise<void>(resolve => window.setTimeout(resolve, 3000))
    } while (!signal.aborted)
  } catch (error) {
    if (!signal.aborted) resultError.value = errorMessage(error, t('imagePlayground.pollError'))
  }
}

async function generate() {
  const key = selectedKey.value
  if (!key || !canGenerate.value) return
  busy.value = true
  images.value = []
  resultError.value = ''
  resultFormat.value = format.value
  const parameters: Record<string, string | number> = { model: model.value, prompt: prompt.value.trim(), n: count.value }
  if (size.value) parameters.size = size.value
  if (quality.value) parameters.quality = quality.value
  if (format.value !== 'png') {
    parameters.output_format = format.value
    if (typeof compression.value === 'number') parameters.output_compression = compression.value
  }
  if (background.value) parameters.background = background.value
  if (supportsComplexity.value && complexity.value) parameters.complexity = complexity.value
  const editing = mode.value === 'edit'
  const entry: Entry = {
    id: `sync-${++nextSyncId}`, prompt: String(parameters.prompt), model: model.value, format: format.value,
    keyId: key.id, createdAt: Date.now(), status: 'processing'
  }
  try {
    const response = await submitImage(key.key, lifetime.signal, parameters,
      editing ? references.value : [], editing ? mask.value : null, selectedGroup.value?.platform === 'openai')
    if ('task' in response) {
      entry.id = response.task.id
      entry.taskId = response.task.id
      entry.expiresAt = response.task.expires_at * 1000
      remember(entry)
      await readTask(history.value[0], key.key, true)
    } else {
      images.value = getImageSources(response.result, entry.format)
      if (!images.value.length) resultError.value = t('imagePlayground.noImages')
      entry.status = 'completed'
      lastSyncResult = { id: entry.id, images: images.value, error: resultError.value }
      remember(entry)
    }
  } catch (error) {
    if (!lifetime.signal.aborted) resultError.value = errorMessage(error, t('imagePlayground.requestError'))
  } finally {
    busy.value = false
  }
}

async function openEntry(entry: Entry) {
  if (busy.value) return
  busy.value = true
  images.value = []
  resultError.value = ''
  resultFormat.value = entry.format
  try {
    if (entry.taskId) {
      const key = await keysAPI.getById(entry.keyId)
      if (!lifetime.signal.aborted) await readTask(entry, key.key, false)
    } else {
      const result = lastSyncResult?.id === entry.id ? lastSyncResult : undefined
      images.value = result?.images ?? []
      resultError.value = result?.error ?? t('imagePlayground.syncUnavailable')
    }
  } catch (error) {
    if (!lifetime.signal.aborted) resultError.value = errorMessage(error, t('imagePlayground.pollError'))
  } finally {
    busy.value = false
  }
}

async function readImage(source: string): Promise<Blob> {
  if (source.startsWith('data:image/')) {
    const separator = source.indexOf(',')
    const mime = source.slice('data:'.length, source.indexOf(';'))
    const bytes = Uint8Array.from(atob(source.slice(separator + 1)), character => character.charCodeAt(0))
    return new Blob([bytes], { type: mime })
  }
  const response = await fetch(source, {
    credentials: 'omit', referrerPolicy: 'no-referrer', signal: lifetime.signal
  })
  if (!response.ok) throw new Error()
  return response.blob()
}

async function downloadImage(source: string, index: number) {
  try {
    const file = await readImage(source)
    const url = URL.createObjectURL(file)
    const link = document.createElement('a')
    link.href = url
    link.download = `image-${index + 1}.${file.type.split('/')[1] || resultFormat.value}`
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  } catch {
    if (!lifetime.signal.aborted) resultError.value = t('imagePlayground.downloadFailed')
  }
}

async function useAsReference(source: string, index: number) {
  readingReference.value = true
  try {
    const file = await readImage(source)
    const reference = new File([file], `image-${index + 1}.${resultFormat.value}`, { type: file.type })
    mode.value = 'edit'
    acceptFiles([...references.value, reference], mask.value)
  } catch {
    if (!lifetime.signal.aborted) resultError.value = t('imagePlayground.referenceFailed')
  } finally {
    readingReference.value = false
  }
}

onMounted(() => {
  try {
    const saved = storageKey ? JSON.parse(sessionStorage.getItem(storageKey) || '[]') : []
    if (Array.isArray(saved)) history.value = saved.slice(0, historyLimit)
  } catch {
    history.value = []
  }
  void loadSettings()
})

onBeforeUnmount(() => {
  lifetime.abort()
  modelRequest?.abort()
})
</script>

<style scoped>
.image-upload-trigger {
  @apply flex cursor-pointer items-center gap-3 rounded-xl border border-dashed border-primary-200
    bg-primary-50/40 px-3 py-2.5 text-sm font-medium text-primary-700 transition-colors
    dark:border-primary-800 dark:bg-primary-950/30 dark:text-primary-200;
}

.image-upload-icon {
  @apply grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-primary-100 text-primary-700
    dark:bg-primary-900/60 dark:text-primary-300;
}

input:enabled + .image-upload-trigger:hover {
  @apply border-primary-400 bg-primary-50 dark:border-primary-600 dark:bg-primary-900/40;
}

input:focus-visible + .image-upload-trigger {
  @apply outline outline-2 outline-offset-2 outline-primary-500;
}

input:disabled + .image-upload-trigger {
  @apply cursor-not-allowed opacity-50;
}
</style>
