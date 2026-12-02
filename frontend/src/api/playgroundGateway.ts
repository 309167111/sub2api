import { buildGatewayUrl } from './url'

export class GatewayError extends Error {
  constructor(readonly status: number, message: string) {
    super(message)
  }
}

export async function gatewayRequest<T>(path: string, key: string, signal: AbortSignal, body?: FormData | object): Promise<T> {
  const headers = new Headers({ Authorization: `Bearer ${key}` })
  if (body && !(body instanceof FormData)) headers.set('Content-Type', 'application/json')
  const response = await fetch(buildGatewayUrl(path), {
    method: body ? 'POST' : 'GET',
    headers,
    body: body instanceof FormData ? body : body ? JSON.stringify(body) : undefined,
    credentials: 'omit',
    redirect: 'error',
    cache: 'no-store',
    signal
  })
  const payload = await response.json().catch(() => null)
  if (!response.ok || !payload || (payload.error && !payload.status)) {
    throw new GatewayError(response.status, payload?.error?.message || payload?.message || '')
  }
  return payload
}
