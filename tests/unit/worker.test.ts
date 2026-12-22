import { readFileSync, readdirSync } from 'node:fs'
import { DatabaseSync, type SQLInputValue } from 'node:sqlite'
import { beforeEach, describe, expect, test, vi } from 'vitest'

const ORIGIN = 'https://site.test'
const NOW = new Date('2026-12-01T00:00:00Z').getTime()
const id = (ms = NOW, r = 0) => ms * 1024 + r

// D1 is SQLite, so the worker runs its real SQL against the real migrations here.
function d1() {
  const db = new DatabaseSync(':memory:')
  for (const f of readdirSync('telemetry/drizzle').sort()) if (f.endsWith('.sql')) db.exec(readFileSync(`telemetry/drizzle/${f}`, 'utf8'))
  const prepare = (sql: string) => {
    let params: SQLInputValue[] = []
    const all = () => ({ results: db.prepare(sql).all(...params), success: true })
    const st = {
      bind: (...p: SQLInputValue[]) => ((params = p), st),
      all: async () => all(),
      run: async () => all(),
      raw: async () => all().results.map((r) => Object.values(r)),
      all_: all,
    }
    return st
  }
  return { db, prepare, batch: async (sts: ReturnType<typeof prepare>[]) => sts.map((s) => s.all_()) }
}

let DB: ReturnType<typeof d1>
let limit: ReturnType<typeof vi.fn>
let fetch: (r: Request) => Promise<Response>
beforeEach(async () => {
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] })
  // The run counter is cached in the module, so each test gets a fresh copy.
  vi.resetModules()
  DB = d1()
  limit = vi.fn(async () => ({ success: true }))
  const worker = (await import('../../telemetry/index')).default as unknown as { fetch(r: Request, env: unknown): Promise<Response> }
  fetch = (r) => worker.fetch(r, { DB, ORIGIN, RL: { limit } })
})
const post = (body: unknown, headers: Record<string, string> = { origin: ORIGIN, 'cf-connecting-ip': '1.2.3.4' }) =>
  fetch(new Request('https://t.test/', { method: 'POST', headers, body: typeof body === 'string' ? body : JSON.stringify(body) }))
const rows = () => DB.db.prepare('select * from ev order by id').all()
const runEv = (over = {}) => ({ id: id(), job: 'pdf-word', ok: true, ms: 1200, n: 1, ...over })
const viewEv = (over = {}) => ({ id: id(), kind: 'pdf', ok: true, ...over })

describe('Usage counter server', () => {
  describe('requests', () => {
    test('WRK-01 | PUT, DELETE, OPTIONS | 405', async () => {
      for (const method of ['PUT', 'DELETE', 'OPTIONS']) expect((await fetch(new Request('https://t.test/', { method }))).status).toBe(405)
    })
    test('WRK-02 | post from another site or with no origin | 403, nothing stored', async () => {
      expect((await post([runEv()], { origin: 'https://evil.test' })).status).toBe(403)
      expect((await post([runEv()], {})).status).toBe(403)
      expect(rows()).toEqual([])
    })
    test('WRK-03 | over the rate limit | 429, nothing stored', async () => {
      limit.mockResolvedValue({ success: false })
      expect((await post([runEv()])).status).toBe(429)
      expect(rows()).toEqual([])
    })
    test('WRK-04 | rate limit key | the visitor IP, or empty when missing', async () => {
      await post([])
      await post([], { origin: ORIGIN })
      expect(limit.mock.calls).toEqual([[{ key: '1.2.3.4' }], [{ key: '' }]])
    })
    test('WRK-05 | body of 4096 and 4097 characters | 204 and 413', async () => {
      expect((await post('[]'.padEnd(4096))).status).toBe(204)
      expect((await post('[]'.padEnd(4097))).status).toBe(413)
    })
    test('WRK-06 | broken JSON, empty body, object, number, null | 400', async () => {
      for (const b of ['[', '', '{}', '5', 'null']) expect((await post(b)).status).toBe(400)
    })
    test('WRK-07 | 20 events and 21 events | stored and 400', async () => {
      const many = (n: number) => Array.from({ length: n }, (_, i) => viewEv({ id: id(NOW, i) }))
      expect((await post(many(21))).status).toBe(400)
      expect(rows()).toHaveLength(0)
      expect((await post(many(20))).status).toBe(204)
      expect(rows()).toHaveLength(20)
    })
    test('WRK-08 | empty list | 204, nothing stored', async () => {
      expect((await post([])).status).toBe(204)
      expect(rows()).toEqual([])
    })
    test('WRK-09 | every answer | allows only the site origin', async () => {
      expect((await post([])).headers.get('access-control-allow-origin')).toBe(ORIGIN)
      expect((await fetch(new Request('https://t.test/'))).headers.get('access-control-allow-origin')).toBe(ORIGIN)
    })
  })

  describe('stored events', () => {
    test('WRK-10 | 1 run and 1 view | only the known columns are stored', async () => {
      await post([runEv(), viewEv({ id: id(NOW, 1), ok: false })])
      expect(rows()).toEqual([
        { id: id(), job: 'pdf-word', kind: null, ok: 1, ms: 1200, n: 1 },
        { id: id(NOW, 1), job: null, kind: 'pdf', ok: 0, ms: null, n: null },
      ])
    })
    test('WRK-11 | the same event sent twice | stored once', async () => {
      await post([runEv()])
      expect((await post([runEv({ ok: false })])).status).toBe(204)
      expect(rows()).toHaveLength(1)
      expect(rows()[0].ok).toBe(1)
    })
    test('WRK-12 | 1 bad event among 2 good ones | only the bad one is dropped', async () => {
      await post([runEv(), runEv({ id: 1 }), runEv({ id: id(NOW, 2) })])
      expect(rows()).toHaveLength(2)
    })
    const DAY = 864e5
    const ok: [string, object][] = [
      ['30 days old', runEv({ id: id(NOW - 30 * DAY) })],
      ['clock 1 day ahead', runEv({ id: id(NOW + DAY) })],
      ['ms 0', runEv({ ms: 0 })],
      ['ms of a full day', runEv({ ms: DAY })],
      ['1000 files', runEv({ n: 1000 })],
      ['24 character job id', runEv({ job: 'a'.repeat(24) })],
      ['view of an unknown file (none)', viewEv({ kind: 'none' })],
    ]
    ok.forEach(([what, e], i) =>
      test(`WRK-${13 + i} | ${what} | stored`, async () => {
        await post([e])
        expect(rows()).toHaveLength(1)
      }),
    )
    const bad: [string, unknown][] = [
      ['older than 30 days', runEv({ id: id(NOW - 30 * DAY) - 1 })],
      ['clock over 1 day ahead', runEv({ id: id(NOW + DAY) + 1 })],
      ['id as text', runEv({ id: String(id()) })],
      ['id with a fraction', runEv({ id: 1.5 })],
      ['ok is not true or false', runEv({ ok: 1 })],
      ['negative ms', runEv({ ms: -1 })],
      ['ms over a day', runEv({ ms: DAY + 1 })],
      ['0 files', runEv({ n: 0 })],
      ['1001 files', runEv({ n: 1001 })],
      ['job id with upper case', runEv({ job: 'PDF' })],
      ['25 character job id', runEv({ job: 'a'.repeat(25) })],
      ['empty job id', runEv({ job: '' })],
      ['SQL in the job id', runEv({ job: "x');drop table ev;--" })],
      ['extra field, for example a file name', { ...runEv(), name: 'secret.pdf' }],
      ['missing field', { id: id(), job: 'x', ok: true, ms: 1 }],
      ['view with an extra field', viewEv({ name: 'secret.pdf' })],
      ['view kind with a space', viewEv({ kind: 'a b' })],
      ['null, number, text, list', null],
    ]
    bad.forEach(([what, e], i) =>
      test(`WRK-${20 + i} | ${what} | dropped, still 204`, async () => {
        expect((await post(e === null ? [null, 5, 'x', []] : [e])).status).toBe(204)
        expect(rows()).toEqual([])
      }),
    )
  })

  describe('public counter', () => {
    const count = async () => (await fetch(new Request('https://t.test/'))).json()
    test('WRK-38 | 2 runs and 1 view stored | counts runs only', async () => {
      await post([runEv(), runEv({ id: id(NOW, 1) }), viewEv({ id: id(NOW, 2) })])
      expect(await count()).toBe(2)
    })
    test('WRK-39 | run stored between 2 reads | the next read has the new number', async () => {
      expect(await count()).toBe(0)
      await post([runEv()])
      expect(await count()).toBe(1)
    })
    test('WRK-40 | browser cache | 1 hour, then an old number while a new one loads', async () =>
      expect((await fetch(new Request('https://t.test/'))).headers.get('cache-control')).toBe('public, max-age=3600, stale-while-revalidate=86400'))
    test('WRK-41 | the same run sent twice | counted once', async () => {
      await post([runEv()])
      await post([runEv()])
      expect(await count()).toBe(1)
    })
    test('WRK-42 | 20 runs in 1 post | all 20 counted', async () => {
      await post(Array.from({ length: 20 }, (_, i) => runEv({ id: id(NOW, i) })))
      expect(await count()).toBe(20)
    })
    test('WRK-43 | database with 2 runs and 1 view from before the total row | starts at 2', () => {
      const db = new DatabaseSync(':memory:')
      const sql = (f: string) => db.exec(readFileSync(`telemetry/drizzle/${f}`, 'utf8'))
      sql('0000_init.sql')
      db.exec("insert into ev (id, job, kind, ok) values (1, 'split', null, 1), (2, 'merge', null, 0), (3, null, 'pdf', 1)")
      sql('0001_total.sql')
      expect(db.prepare('select n from total').all()).toEqual([{ n: 2 }])
    })
  })
})
