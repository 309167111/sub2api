import { GatewayError, gatewayRequest } from './playgroundGateway'
import type { Film, Keyframe, Layer, ReferenceImage } from '@/components/svgVideo/SvgFilm'

export type VideoReference = { use: 'guide' | 'embed'; image: ReferenceImage }

export class InvalidFilmError extends Error {}

const hex = /^#[0-9a-f]{6}$/i
function bounded(value: unknown, low: number, high: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= low && value <= high
}

function isFrame(value: unknown): value is Keyframe {
  return Array.isArray(value) && value.length === 6 &&
    bounded(value[0], 0, 1) && bounded(value[1], -4000, 4000) && bounded(value[2], -4000, 4000) &&
    bounded(value[3], -3600, 3600) && bounded(value[4], 0, 20) && bounded(value[5], 0, 1)
}

function isLayer(raw: unknown, allowImage: boolean): raw is Layer {
  if (!raw || typeof raw !== 'object') return false
  const layer = raw as Record<string, unknown>
  const frames = layer.frames
  if (!Array.isArray(frames) || !frames.length || frames.length > 16 || !frames.every(isFrame) ||
    !frames.every((frame, i) => i === 0 || frame[0] > frames[i - 1][0])) return false
  if (layer.reference !== undefined) {
    return allowImage && layer.reference === true && bounded(layer.width, 1, 3840) &&
      layer.path === undefined && layer.text === undefined
  }
  const path = typeof layer.path === 'string' && layer.path.length <= 8000 &&
    /^[Mm][MmZzLlHhVvCcSsQqTtAaEe\d.,+\s-]+$/.test(layer.path)
  const text = typeof layer.text === 'string' && layer.text.trim().length > 0 && layer.text.length <= 160
  return (path ? layer.text === undefined : text && layer.path === undefined) &&
    typeof layer.fill === 'string' && (hex.test(layer.fill) || layer.fill === 'none') &&
    (layer.stroke === undefined || (typeof layer.stroke === 'string' && hex.test(layer.stroke))) &&
    (layer.strokeWidth === undefined || bounded(layer.strokeWidth, 0, 100)) &&
    (layer.fontSize === undefined || bounded(layer.fontSize, 1, 240))
}

export function parseFilm(content: unknown, image?: ReferenceImage): Film {
  if (typeof content !== 'string' || content.length > 160000) throw new InvalidFilmError()
  let film
  try {
    film = JSON.parse(content.trim().replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/i, '$1'))
  } catch { throw new InvalidFilmError() }
  if (!film || typeof film.background !== 'string' || !hex.test(film.background) ||
    !Array.isArray(film.layers) || !film.layers.length || film.layers.length > 48 ||
    !film.layers.every((layer: unknown) => isLayer(layer, !!image)) ||
    (image && !film.layers.some((layer: Layer) => layer.reference))) throw new InvalidFilmError()
  // Bind only the locally selected asset. The model controls placement, never the image URL.
  return { background: film.background, layers: film.layers, ...(image && { referenceImage: image }) }
}

export async function listVideoModels(key: string, signal: AbortSignal) {
  const { data } = await gatewayRequest<{ data: { id: string }[] }>('/v1/models', key, signal)
  return [...new Set(data.map(item => item.id).filter(id => id && !/(?:image|embedding|whisper|tts|moderation|realtime|transcribe|sora)/i.test(id)))]
}

type FilmTask = {
  status: 'processing' | 'completed' | 'failed'
  content?: string
  http_status?: number
  error?: { message?: string }
}

function waitForPoll(signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    signal.throwIfAborted()
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', abort)
      resolve()
    }, 3000)
    function abort() {
      clearTimeout(timer)
      reject(signal.reason)
    }
    signal.addEventListener('abort', abort, { once: true })
  })
}

export async function generateFilm(key: string, model: string, prompt: string, seconds: number, signal: AbortSignal, reference?: VideoReference) {
  const task = await gatewayRequest<{ id: string }>(
    '/v1/svg-video/chat/completions/async', key, signal, {
      model, prompt, seconds,
      reference: reference && {
        use: reference.use, data_url: reference.image.dataUrl,
        width: reference.image.width, height: reference.image.height
      }
    })
  if (!task.id) throw new InvalidFilmError()
  const path = '/v1/svg-video/tasks/' + encodeURIComponent(task.id)
  let pollFailures = 0
  for (;;) {
    let state: FilmTask
    try {
      state = await gatewayRequest<FilmTask>(path, key, signal)
      pollFailures = 0
    } catch (error) {
      // A failed status lookup is safe to retry. Never resubmit the billable generation.
      const transient = error instanceof TypeError || (error instanceof GatewayError && error.status >= 500)
      if (signal.aborted || !transient || ++pollFailures > 3) throw error
      await waitForPoll(signal)
      continue
    }
    if (state.status === 'completed') return parseFilm(state.content, reference?.use === 'embed' ? reference.image : undefined)
    if (state.status === 'failed') throw new GatewayError(state.http_status || 502, state.error?.message || '', path, null)
    if (state.status !== 'processing') throw new InvalidFilmError()
    await waitForPoll(signal)
  }
}

