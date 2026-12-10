// Downloads the ZetaOffice (LibreOffice WASM) engine for the Exact PDF tool into public/lo/engine/.
import { createHash } from 'node:crypto'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'

const cdn = 'https://cdn.zetaoffice.net/zetaoffice_latest/'
// zetaoffice_latest moves; pins make an upstream change fail here instead of silently swapping the engine.
const pins = {
  'soffice.js': '5143e5354f470b87f86ba272bcfef857bd13e6f07b59666e48a7ccb89643cd77',
  'soffice.data.js.metadata': '5d9d909d0b9b38443c0f19704032d0fc12d654f6c9c24c2c3b237739c4848ae3',
  'soffice.wasm': '9ebd9a487e849a24b9c69f843ebdb451709c27b7722c010e36846433474a5bd4',
  'soffice.data': '3dab0a5448e599dccc1b1e69f4f86ea9eb30777c3f1ed7b9c386a5f4163e361c',
}
// Cloudflare Pages rejects files over 25 MiB.
const PART = 20 * 1024 * 1024
const ver = pins['soffice.wasm'].slice(0, 8)
const root = new URL('../public/lo/engine/', import.meta.url)
const dir = new URL(`${ver}/`, root)
rmSync(root, { recursive: true, force: true })
mkdirSync(dir, { recursive: true })

const manifest = { dir: `/lo/engine/${ver}/`, wasm: 0, data: 0, bytes: 0 }
for (const [name, sha] of Object.entries(pins)) {
  const res = await fetch(cdn + name)
  if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`)
  const buf = Buffer.from(await res.arrayBuffer())
  const got = createHash('sha256').update(buf).digest('hex')
  if (got !== sha) throw new Error(`${name}: sha256 ${got}, pinned ${sha}`)
  if (!/\.(wasm|data)$/.test(name)) {
    writeFileSync(new URL(name, dir), buf)
    manifest.bytes += buf.length
    continue
  }
  const gz = gzipSync(buf, { level: 9 })
  const n = Math.ceil(gz.length / PART)
  for (let i = 0; i < n; i++) writeFileSync(new URL(`${name}.gz.${i}`, dir), gz.subarray(i * PART, (i + 1) * PART))
  manifest[name.slice('soffice.'.length)] = n
  manifest.bytes += gz.length
  console.log(`${name}: ${buf.length} B raw, ${gz.length} B gzip, ${n} parts`)
}
// MPL-2.0 / LGPL-3.0 ask us to point recipients at the source of what we serve.
writeFileSync(
  new URL('SOURCES.txt', dir),
  `ZetaOffice ${ver}: LibreOffice (MPL-2.0), Qt 5.15 (LGPL-3.0), Emscripten runtime (MIT).
Sources:
https://git.libreoffice.org/core/+/refs/heads/distro/allotropia/zeta-24-2
https://github.com/allotropia/emscripten/commits/fixed-3.1.65
https://github.com/allotropia/qt5/tree/5.15.2%2Bwasm
https://github.com/allotropia/qtbase/tree/5.15.2%2Bwasm
`,
)
writeFileSync(new URL('../src/lo.manifest.json', import.meta.url), JSON.stringify(manifest) + '\n')
console.log(manifest)
