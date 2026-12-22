// POST /: anonymous tool usage events into D1. Stores no IP, header or field beyond schema.ts.
// GET /: total convert runs, for the site footer.
import { drizzle } from 'drizzle-orm/d1'
import { ev, total } from './schema'

const ID = /^[a-z0-9-]{1,24}$/
const DAY = 864e5 * 1024 // event ids are ms * 1024 + random
const int = (v: unknown, lo: number, hi: number): v is number => Number.isSafeInteger(v) && (v as number) >= lo && (v as number) <= hi
const keys = (e: object, n: number) => Object.keys(e).length === n

export default {
  async fetch(req, env) {
    const cors = { 'Access-Control-Allow-Origin': env.ORIGIN }
    const res = (status: number) => new Response(null, { status, headers: cors })
    if (req.method === 'GET') {
      const [{ n }] = await drizzle(env.DB).select().from(total)
      return Response.json(n, { headers: { ...cors, 'Cache-Control': 'public, max-age=3600, stale-while-revalidate=86400' } })
    }
    if (req.method !== 'POST') return res(405)
    // Stops other sites from making their visitors post here; curl can fake it, the rate limit covers that.
    if (req.headers.get('origin') !== env.ORIGIN) return res(403)
    // The IP is only the limiter key, never stored.
    if (!(await env.RL.limit({ key: req.headers.get('cf-connecting-ip') ?? '' })).success) return res(429)
    const body = await req.text()
    if (body.length > 4096) return res(413)
    let a: unknown
    try {
      a = JSON.parse(body)
    } catch {
      return res(400)
    }
    if (!Array.isArray(a) || a.length > 20) return res(400)

    const now = Date.now() * 1024
    const rows: (typeof ev.$inferInsert)[] = []
    for (const e of a) {
      // Offline events may be up to 30 days old; ids from wild clocks are dropped.
      if (!e || typeof e !== 'object' || !int(e.id, now - 30 * DAY, now + DAY) || typeof e.ok !== 'boolean') continue
      if (keys(e, 5) && ID.test(e.job) && int(e.ms, 0, 864e5) && int(e.n, 1, 1000)) rows.push({ id: e.id, job: e.job, ok: e.ok, ms: e.ms, n: e.n })
      else if (keys(e, 3) && ID.test(e.kind)) rows.push({ id: e.id, kind: e.kind, ok: e.ok })
    }
    if (rows.length) {
      const db = drizzle(env.DB)
      // 1 insert per row: D1 caps bound params at 100 per query. 1 batch is 1 transaction, so a retry never half applies.
      const [first, ...rest] = rows.map((r) => db.insert(ev).values(r).onConflictDoNothing())
      await db.batch([first, ...rest])
    }
    return res(204)
  },
} satisfies ExportedHandler<Env>
