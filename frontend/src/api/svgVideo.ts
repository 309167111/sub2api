import { gatewayRequest } from './playgroundGateway'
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

export async function generateFilm(key: string, model: string, prompt: string, seconds: number, signal: AbortSignal, reference?: VideoReference) {
  const completion = await gatewayRequest<{ choices?: { message?: { content?: string } }[] }>(
    '/v1/svg-video/chat/completions', key, signal, {
      model, prompt, seconds,
      reference: reference && {
        use: reference.use, data_url: reference.image.dataUrl,
        width: reference.image.width, height: reference.image.height
      }
    })
  return parseFilm(completion.choices?.[0]?.message?.content, reference?.use === 'embed' ? reference.image : undefined)
}

