import zetaUrl from 'zetajs/zeta.js?url'
import { rename } from './files'
import type { Tick } from './convert'

type Manifest = { dir: string; wasm: number; data: number; bytes: number }
// Written by `npm run fetch-lo`; missing until then.
const manifest = Object.values(import.meta.glob<Manifest>('./lo.manifest.json', { eager: true, import: 'default' }))[0]

type Engine = { frame: HTMLIFrameElement; port: MessagePort }
let engine: Promise<Engine> | undefined
let fail = (_: Error) => {}
let idle: ReturnType<typeof setTimeout> | undefined

const mb = (b: number) => Math.round(b / 1e6)

const stop = () => {
  engine?.then((e) => e.frame.remove(), () => {})
  engine = undefined
}

// Parts keep each file under Cloudflare Pages' 25 MiB cap; joined they are one gzip stream.
const unpack = async (m: Manifest, name: string, n: number, got: (bytes: number) => void) => {
  const parts = await Promise.all(
    Array.from({ length: n }, async (_, i) => {
      const r = await fetch(`${m.dir}${name}.gz.${i}`)
      if (!r.ok) throw new Error(`Exact PDF download failed: ${r.status} ${r.url}`)
      return new Response(r.body!.pipeThrough(new TransformStream({ transform: (c, out) => (got(c.length), out.enqueue(c)) }))).blob()
    }),
  )
  return new Response(new Blob(parts).stream().pipeThrough(new DecompressionStream('gzip')), { headers: { 'Content-Type': 'application/wasm' } })
}

// LibreOffice's Qt glue needs a DOM, so it runs in a hidden same-origin iframe whose /lo/ CSP allows eval;
// the office itself works in emscripten pthreads, off the main thread.
const boot = async (m: Manifest, tick: Tick, at: number): Promise<Engine> => {
  let sum = 0
  // m.bytes also counts soffice.js and its metadata (about 1 MB, loaded later), so the bar stops near 99%.
  const got = (b: number) => tick((sum += b) / m.bytes, `Downloading LibreOffice ${mb(sum)}/${mb(m.bytes)} MB`)
  got(0)
  const [wasm, data] = await Promise.all([unpack(m, 'soffice.wasm', m.wasm, got), unpack(m, 'soffice.data', m.data, got).then((r) => r.arrayBuffer())])
  tick(at, 'Starting LibreOffice')
  const frame = Object.assign(document.createElement('iframe'), { src: '/lo/frame.html', hidden: true })
  const loaded = new Promise((r) => (frame.onload = r))
  document.body.append(frame)
  await loaded
  const w = frame.contentWindow as any
  const abs = (p: string) => new URL(p, location.href).href
  return new Promise((resolve, reject) => {
    fail = reject
    w.Module = {
      canvas: w.document.getElementById('qtcanvas'),
      locateFile: (p: string) => m.dir + p,
      mainScriptUrlOrBlob: abs(m.dir + 'soffice.js'),
      uno_scripts: [abs(zetaUrl), abs('/lo/office.js')],
      instantiateWasm: (imports: WebAssembly.Imports, done: (i: WebAssembly.Instance, m: WebAssembly.Module) => void) => {
        w.WebAssembly.instantiateStreaming(wasm, imports).then((r: WebAssembly.WebAssemblyInstantiatedSource) => done(r.instance, r.module), reject)
        return {}
      },
      getPreloadedPackage: () => data,
      onAbort: (what: unknown) => fail(new Error(`Exact PDF engine crashed: ${what}`)),
    }
    const script = Object.assign(w.document.createElement('script'), { src: abs(m.dir + 'soffice.js') })
    script.onerror = () => reject(new Error('Exact PDF engine failed to load'))
    script.onload = () =>
      w.Module.uno_main.then((port: MessagePort) => {
        port.onmessage = (e) => e.data.ready && resolve({ frame, port })
      })
    w.document.body.append(script)
  })
}

const convert = async (e: Engine, file: File) => {
  const fs = (e.frame.contentWindow as any).FS
  const from = `/tmp/in${file.name.match(/\.\w+$/)?.[0] ?? ''}`
  const to = '/tmp/out.pdf'
  fs.writeFile(from, new Uint8Array(await file.arrayBuffer()))
  try {
    const { error } = await new Promise<{ error?: string }>((resolve, reject) => {
      fail = reject
      e.port.onmessage = (m) => resolve(m.data)
      e.port.postMessage({ from, to })
    })
    if (error) throw new Error(`Exact PDF failed: ${error}`)
    const pdf: Uint8Array<ArrayBuffer> = fs.readFile(to)
    fs.unlink(to)
    return [new File([pdf], rename(file.name, '', 'pdf'), { type: 'application/pdf' })]
  } finally {
    fs.unlink(from)
  }
}

export async function exactPdf(file: File, tick: Tick = () => {}, at = 0): Promise<File[]> {
  const m = manifest
  if (!m) throw new Error('Exact PDF engine is not installed (npm run fetch-lo)')
  clearTimeout(idle)
  if (!engine && !(await caches.match(`${m.dir}soffice.wasm.gz.0`))) {
    if (!confirm(`Exact PDF uses LibreOffice and downloads ${mb(m.bytes)} MB once. It is cached for next time. Continue?`)) return []
  }
  try {
    const e = await (engine ??= boot(m, tick, at))
    tick(at, `Converting ${file.name}`)
    return await convert(e, file)
  } catch (e) {
    stop()
    throw e
  } finally {
    // The engine holds about 1 GB; drop it when the user stops converting.
    idle = setTimeout(stop, 60_000)
  }
}
