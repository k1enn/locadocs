import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('Usage counter in the app', () => {
  const URL_T = 'https://t.test/'
  const queue = () => JSON.parse(localStorage.tq ?? '[]')
  const ev = { job: 'split', ok: true, ms: 5, n: 1 }
  const post = vi.fn<(u: string, o?: RequestInit) => Promise<Response>>()
  const load = async (url = URL_T) => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    vi.resetModules()
    vi.stubEnv('VITE_T_URL', url)
    vi.stubGlobal('fetch', post)
    vi.stubGlobal('navigator', nav)
    vi.stubGlobal('document', page)
    vi.stubGlobal('addEventListener', (_: string, fn: () => void) => (hide = fn))
    return import('../../src/telemetry')
  }
  const idle = async () => {
    await vi.advanceTimersByTimeAsync(30_000)
    await vi.advanceTimersByTimeAsync(0)
  }
  const nav = { onLine: true }
  const page = { visibilityState: 'visible' }
  let hide = () => {}
  beforeEach(() => {
    // A plain object behaves like localStorage for this code: it only reads and writes 1 key.
    vi.stubGlobal('localStorage', {})
    nav.onLine = true
    page.visibilityState = 'visible'
    post.mockReset().mockResolvedValue(new Response(null, { status: 204 }))
  })

  test('TEL-01 | counter address not set | nothing stored, nothing sent', async () => {
    const t = await load('')
    t.track(ev)
    await idle()
    expect([queue(), await t.uses()]).toEqual([[], undefined])
    expect(post).not.toHaveBeenCalled()
  })
  test('TEL-02 | 1 conversion | sent once after 30 seconds, then the queue is empty', async () => {
    const t = await load()
    // Past the send that runs 5 seconds after start.
    await vi.advanceTimersByTimeAsync(5_000)
    t.track(ev)
    expect(queue()).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(29_000)
    expect(post).not.toHaveBeenCalled()
    await idle()
    expect(post).toHaveBeenCalledTimes(1)
    expect(JSON.parse(post.mock.calls[0][1]!.body as string)).toEqual([{ ...ev, id: expect.any(Number) }])
    expect(queue()).toEqual([])
  })
  test('TEL-03 | any event | no file name or other private data, only the known fields', async () => {
    const t = await load()
    t.track(ev)
    expect(Object.keys(queue()[0]).sort()).toEqual(['id', 'job', 'ms', 'n', 'ok'])
  })
  test('TEL-04 | event id | holds the time, safe as a number', async () => {
    const t = await load()
    t.track(ev)
    const { id } = queue()[0]
    expect(Number.isSafeInteger(id)).toBe(true)
    expect(Math.abs(Math.floor(id / 1024) - Date.now())).toBeLessThan(5000)
  })
  test('TEL-05 | 25 events waiting | sends 20 at most, keeps the rest', async () => {
    const t = await load()
    for (let i = 0; i < 25; i++) t.track({ ...ev, ms: i })
    await idle()
    expect(JSON.parse(post.mock.calls[0][1]!.body as string)).toHaveLength(20)
    expect(queue().length).toBeLessThanOrEqual(5)
  })
  test('TEL-06 | 205 events offline | newest 200 kept', async () => {
    const t = await load()
    for (let i = 0; i < 205; i++) t.track({ ...ev, ms: i })
    expect([queue().length, queue()[0].ms, queue()[199].ms]).toEqual([200, 5, 204])
  })
  for (const [i, status] of [429, 500, 503].entries())
    test(`TEL-0${7 + i} | server answers ${status} | event kept for later`, async () => {
      post.mockResolvedValue(new Response(null, { status }))
      const t = await load()
      t.track(ev)
      await idle()
      expect(queue()).toHaveLength(1)
    })
  test('TEL-10 | server answers 400 | event dropped, queue not stuck', async () => {
    post.mockResolvedValue(new Response(null, { status: 400 }))
    const t = await load()
    t.track(ev)
    await idle()
    expect(queue()).toEqual([])
  })
  test('TEL-11 | network error | event kept, next try works', async () => {
    post.mockRejectedValueOnce(new TypeError('offline'))
    const t = await load()
    // Past the send that runs 5 seconds after start.
    await vi.advanceTimersByTimeAsync(5_000)
    t.track(ev)
    await idle()
    expect(queue()).toHaveLength(1)
    t.track(ev)
    await idle()
    expect(queue()).toEqual([])
  })
  test('TEL-12 | browser is offline | nothing sent, event kept', async () => {
    nav.onLine = false
    const t = await load()
    t.track(ev)
    await idle()
    expect(post).not.toHaveBeenCalled()
    expect(queue()).toHaveLength(1)
  })
  test('TEL-13 | broken text in storage | treated as empty, tracking goes on', async () => {
    localStorage.tq = '{broken'
    const t = await load()
    t.track(ev)
    expect(queue()).toHaveLength(1)
  })
  test('TEL-14 | storage is full | no crash', async () => {
    const t = await load()
    vi.stubGlobal(
      'localStorage',
      new Proxy(
        {},
        {
          set: () => {
            throw new DOMException('full', 'QuotaExceededError')
          },
        },
      ),
    )
    expect(() => t.track(ev)).not.toThrow()
  })
  test('TEL-15 | total for the footer: 1234, error 500, no network | 1234, nothing, nothing', async () => {
    const t = await load()
    post.mockResolvedValueOnce(Response.json(1234))
    expect(await t.uses()).toBe(1234)
    post.mockResolvedValueOnce(new Response(null, { status: 500 }))
    expect(await t.uses()).toBeUndefined()
    post.mockRejectedValueOnce(new TypeError('offline'))
    expect(await t.uses()).toBeUndefined()
  })
  test('TEL-16 | tab is hidden | waiting events are sent at once', async () => {
    const t = await load()
    t.track(ev)
    hide()
    expect(post).not.toHaveBeenCalled()
    page.visibilityState = 'hidden'
    hide()
    expect(post).toHaveBeenCalledTimes(1)
    expect(post.mock.calls[0][1]).toMatchObject({ method: 'POST', keepalive: true })
  })
  test('TEL-17 | app opened with events from last time | sent after 5 seconds', async () => {
    localStorage.tq = JSON.stringify([{ ...ev, id: 1 }])
    await load()
    await vi.advanceTimersByTimeAsync(4_999)
    expect(post).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(post).toHaveBeenCalledTimes(1)
  })
  test('TEL-18 | hidden twice while a send is running | sent once', async () => {
    const t = await load()
    post.mockReturnValue(new Promise(() => {}))
    t.track(ev)
    page.visibilityState = 'hidden'
    hide()
    hide()
    expect(post).toHaveBeenCalledTimes(1)
  })
  test('TEL-19 | new event while a send is running | not lost', async () => {
    const t = await load()
    let done: (r: Response) => void = () => {}
    post.mockReturnValue(new Promise((r) => (done = r)))
    t.track(ev)
    page.visibilityState = 'hidden'
    hide()
    t.track({ ...ev, ms: 77 })
    done(new Response(null, { status: 204 }))
    await vi.advanceTimersByTimeAsync(0)
    expect(queue().map((e: { ms: number }) => e.ms)).toEqual([77])
  })
})
