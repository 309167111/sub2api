import { GatewayError, gatewayRequest as request } from './playgroundGateway'

interface ImageResult {
  data?: Array<{ url?: string; b64_json?: string }>
}

interface ImageTask {
  id: string
  status: 'processing' | 'completed' | 'failed'
  expires_at: number
  result?: ImageResult
  image_url?: string
  error?: { message?: string }
}

export async function listImageModels(key: string, signal: AbortSignal): Promise<string[]> {
  const response = await request<{ data: Array<{ id: string }> }>('/v1/models', key, signal)
  return [...new Set(response.data.map(({ id }) => id).filter(id => id.startsWith('gpt-image-')))]
}

export async function submitImage(
  key: string, signal: AbortSignal, parameters: Record<string, string | number>,
  references: File[], mask: File | null, allowAsync: boolean
): Promise<{ task: ImageTask } | { result: ImageResult }> {
  const path = references.length ? '/v1/images/edits' : '/v1/images/generations'
  let body: FormData | typeof parameters = parameters
  if (references.length) {
    body = new FormData()
    for (const [name, value] of Object.entries(parameters)) body.append(name, String(value))
    for (const file of references) body.append('image[]', file)
    if (mask) body.append('mask', mask)
  }

  if (allowAsync) {
    try {
      return { task: await request<ImageTask>(`${path}/async`, key, signal, body) }
    } catch (error) {
      // Only retry when the gateway explicitly rejected the request before accepting a task.
      if (!(error instanceof GatewayError && error.status === 404 &&
        error.message === 'async image tasks are not enabled')) throw error
    }
  }
  return { result: await request<ImageResult>(path, key, signal, body) }
}

export function getImageTask(id: string, key: string, signal: AbortSignal): Promise<ImageTask> {
  return request(`/v1/images/tasks/${encodeURIComponent(id)}`, key, signal)
}

export function getImageSources(result: ImageResult | undefined, format: string, fallback?: string): string[] {
  const mime = format === 'jpg' ? 'jpeg' : format
  const images = (result?.data ?? []).flatMap(({ url, b64_json }) => {
    if (b64_json) return [`data:image/${mime};base64,${b64_json}`]
    return url && /^https?:\/\//i.test(url) ? [url] : []
  })
  if (!images.length && fallback && /^https?:\/\//i.test(fallback)) images.push(fallback)
  return images
}
