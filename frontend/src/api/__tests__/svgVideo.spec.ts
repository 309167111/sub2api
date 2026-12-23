import { afterEach, describe, expect, it, vi } from 'vitest'
import { demoFilm } from '@/components/svgVideo/demo'
import { generateFilm, InvalidFilmError, parseFilm, type VideoReference } from '../svgVideo'

afterEach(() => vi.unstubAllGlobals())

describe('SVG video generation', () => {
  it('preserves the status and request ID for an HTML proxy timeout without resubmitting', async () => {
    const fetch = vi.fn().mockResolvedValue(new Response('<h1>504 Gateway Time-out</h1>', {
      status: 504, headers: { 'Content-Type': 'text/html', 'X-Request-ID': 'qa-timeout' }
    }))
    vi.stubGlobal('fetch', fetch)
    await expect(generateFilm('key', 'chat', 'animate', 6, new AbortController().signal)).rejects.toMatchObject({
      status: 504, path: '/v1/svg-video/chat/completions/async', requestId: 'qa-timeout'
    })
    expect(fetch).toHaveBeenCalledTimes(1)
  })
  const image = { dataUrl: 'data:image/png;base64,aW1hZ2U=', width: 320, height: 200 }
  const imageLayer = { reference: true, width: 480, frames: [[0, 480, 270, 0, 1, 1]] }
  const embedded = { ...demoFilm, layers: [...demoFilm.layers, imageLayer] }
  it('keeps polling the same accepted task across a transient gateway timeout', async () => {
    vi.useFakeTimers()
    try {
      const fetch = vi.fn()
        .mockResolvedValueOnce(Response.json({ id: 'svg-1' }, { status: 202 }))
        .mockResolvedValueOnce(Response.json({ status: 'processing' }))
        .mockResolvedValueOnce(new Response(null, { status: 504 }))
        .mockResolvedValueOnce(Response.json({ status: 'completed', content: JSON.stringify(demoFilm) }))
      vi.stubGlobal('fetch', fetch)
      const film = generateFilm('key', 'chat', 'animate', 6, new AbortController().signal)
      await vi.advanceTimersByTimeAsync(6000)
      await expect(film).resolves.toEqual(demoFilm)
      expect(fetch.mock.calls.map(([, options]) => options.method)).toEqual(['POST', 'GET', 'GET', 'GET'])
    } finally {
      vi.useRealTimers()
    }
  })
  it('uses the selected gateway key and model and accepts a fenced film response', async () => {
    const content = '```json\n' + JSON.stringify(demoFilm) + '\n```'
    const fetch = vi.fn().mockResolvedValueOnce(Response.json({ id: 'svg-1' }, { status: 202 }))
      .mockResolvedValueOnce(Response.json({ status: 'completed', content }))
    vi.stubGlobal('fetch', fetch)
    const film = await generateFilm('test-key', 'chat-model', 'paper plane', 6, new AbortController().signal)
    expect(film).toEqual(demoFilm)
    const [[url, init]] = fetch.mock.calls
    expect(new URL(url).pathname).toBe('/v1/svg-video/chat/completions/async')
    expect(fetch.mock.calls[1][0]).toMatch(/\/v1\/svg-video\/tasks\/svg-1$/)
    expect(fetch.mock.calls[1][1].method).toBe('GET')
    expect(init.headers.get('Authorization')).toBe('Bearer test-key')
    expect(JSON.parse(init.body)).toEqual({ model: 'chat-model', prompt: 'paper plane', seconds: 6 })
  })

  it.each(['guide', 'embed'] as const)('sends multimodal content and binds the image for %s', async use => {
    const scene = use === 'embed' ? embedded : demoFilm
    const content = JSON.stringify({ ...scene, referenceImage: { dataUrl: 'https://example.test/other' } })
    const fetch = vi.fn().mockResolvedValueOnce(Response.json({ id: 'svg-1' }, { status: 202 }))
      .mockResolvedValueOnce(Response.json({ status: 'completed', content }))
    vi.stubGlobal('fetch', fetch)
    const reference: VideoReference = { use, image }
    const result = await generateFilm('key', 'vision', 'animate', 6, new AbortController().signal, reference)
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({
      model: 'vision', prompt: 'animate', seconds: 6,
      reference: { use, data_url: image.dataUrl, width: 320, height: 200 }
    })
    expect(result).toEqual(use === 'embed' ? { ...scene, referenceImage: image } : scene)
  })

  it('requires an uploaded image for reference layers and a reference layer for embedding', () => {
    expect(() => parseFilm(JSON.stringify(embedded))).toThrow(InvalidFilmError)
    expect(() => parseFilm(JSON.stringify(demoFilm), image)).toThrow(InvalidFilmError)
    expect(() => parseFilm(JSON.stringify({ ...embedded, layers: [{ ...imageLayer, width: -1 }] }), image)).toThrow(InvalidFilmError)
  })

  it.each([
    { frames: [[0.6, 0, 0, 0, 1, 1], [0.2, 0, 0, 0, 1, 1]] },
    { fill: 'url(https://example.test/paint)' },
    { path: '<image />' },
    { frames: [] }
  ])('rejects invalid layer data before it reaches the player', change => {
    const film = { ...demoFilm, layers: [{ ...demoFilm.layers[0], ...change }] }
    expect(() => parseFilm(JSON.stringify(film))).toThrow(InvalidFilmError)
  })
})
