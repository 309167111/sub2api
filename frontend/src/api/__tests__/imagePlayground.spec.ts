import { afterEach, describe, expect, it, vi } from 'vitest'
import { getImageTask, listImageModels, submitImage } from '../imagePlayground'

const signal = new AbortController().signal
const parameters = { model: 'gpt-image-2', prompt: 'A red kite', n: 1 }

afterEach(() => vi.unstubAllGlobals())

describe('image playground gateway', () => {
  it('reads image models using the selected API key', async () => {
    const fetch = vi.fn().mockResolvedValue(Response.json({
      data: [{ id: 'gpt-image-2' }, { id: 'gpt-5' }, { id: 'gpt-image-2' }]
    }))
    vi.stubGlobal('fetch', fetch)

    await expect(listImageModels('selected-key', signal)).resolves.toEqual(['gpt-image-2'])
    expect(fetch).toHaveBeenCalledWith(expect.stringMatching(/\/v1\/models$/), expect.objectContaining({
      credentials: 'omit', redirect: 'error', signal
    }))
    expect(fetch.mock.calls[0][1].headers.get('Authorization')).toBe('Bearer selected-key')
  })

  it('sends multipart edits and polls with the submitting key', async () => {
    const task = { id: 'image-task', status: 'processing', expires_at: 2000000000 }
    const fetch = vi.fn().mockImplementation(async () => Response.json(task))
    vi.stubGlobal('fetch', fetch)
    const reference = new File(['ref'], 'reference.png', { type: 'image/png' })
    const mask = new File(['mask'], 'mask.png', { type: 'image/png' })

    await expect(submitImage('selected-key', signal, parameters, [reference], mask, true)).resolves.toEqual({ task })
    await expect(getImageTask(task.id, 'selected-key', signal)).resolves.toEqual(task)

    const [[submitUrl, submit], [pollUrl, poll]] = fetch.mock.calls
    expect(submitUrl).toMatch(/\/v1\/images\/edits\/async$/)
    expect(submit.body.getAll('image[]')).toEqual([reference])
    expect(submit.body.get('mask')).toEqual(mask)
    expect(submit.body.get('prompt')).toBe(parameters.prompt)
    expect(submit.headers.has('Content-Type')).toBe(false)
    expect(pollUrl).toMatch(/\/v1\/images\/tasks\/image-task$/)
    expect(poll.headers.get('Authorization')).toBe('Bearer selected-key')
  })

  it('falls back to synchronous generation only when async is disabled', async () => {
    const result = { data: [{ b64_json: 'aW1hZ2U=' }] }
    const fetch = vi.fn()
      .mockResolvedValueOnce(Response.json({ error: { message: 'async image tasks are not enabled' } }, { status: 404 }))
      .mockResolvedValueOnce(Response.json(result))
    vi.stubGlobal('fetch', fetch)

    await expect(submitImage('selected-key', signal, parameters, [], null, true)).resolves.toEqual({ result })
    expect(fetch.mock.calls.map(([url]) => new URL(url).pathname)).toEqual([
      '/v1/images/generations/async', '/v1/images/generations'
    ])
  })

  it('returns a terminal failed task with the gateway error details', async () => {
    const task = { id: 'image-task', status: 'failed', error: { message: 'Upstream timeout' } }
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json(task)))

    await expect(getImageTask(task.id, 'selected-key', signal)).resolves.toEqual(task)
  })

  it('does not resubmit when acceptance is uncertain', async () => {
    const fetch = vi.fn().mockRejectedValue(new TypeError('Lost connection'))
    vi.stubGlobal('fetch', fetch)

    await expect(submitImage('selected-key', signal, parameters, [], null, true)).rejects.toThrow('Lost connection')
    expect(fetch).toHaveBeenCalledTimes(1)
  })
})
