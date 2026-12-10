import { PDFDocument } from '@cantoo/pdf-lib'
import { rename } from './files'
import type { Tick } from './convert'

const pdf = (bytes: Uint8Array, name: string) => new File([bytes as BlobPart], name, { type: 'application/pdf' })

// pdf-lib embeds only png and jpeg, so the browser redraws every other image format as png.
async function toPng(f: File): Promise<ArrayBuffer> {
  const img = new Image()
  img.src = URL.createObjectURL(f)
  try {
    await img.decode()
    const c = Object.assign(document.createElement('canvas'), { width: img.naturalWidth || 600, height: img.naturalHeight || 600 })
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
    return await new Promise<Blob>((ok, fail) => c.toBlob((b) => (b ? ok(b) : fail(new Error(`Cannot read ${f.name}`))), 'image/png')).then((b) => b.arrayBuffer())
  } finally {
    URL.revokeObjectURL(img.src)
  }
}

export async function merge(files: File[], name: string, tick: Tick = () => {}): Promise<File> {
  const out = await PDFDocument.create()
  for (const [i, f] of files.entries()) {
    tick(i / (files.length + 1), `Adding ${f.name} (${i + 1}/${files.length})`)
    if (f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf')) {
      const src = await PDFDocument.load(await f.arrayBuffer())
      for (const p of await out.copyPages(src, src.getPageIndices())) out.addPage(p)
      continue
    }
    const img = f.type === 'image/jpeg' ? await out.embedJpg(await f.arrayBuffer()) : await out.embedPng(f.type === 'image/png' ? await f.arrayBuffer() : await toPng(f))
    out.addPage([img.width, img.height]).drawImage(img, { x: 0, y: 0 })
  }
  tick(files.length / (files.length + 1), 'Saving PDF')
  return pdf(await out.save(), name)
}

export async function split(file: File, tick: Tick = () => {}): Promise<File[]> {
  const src = await PDFDocument.load(await file.arrayBuffer())
  const n = src.getPageCount()
  let k = 0
  return Promise.all(
    src.getPageIndices().map(async (i) => {
      const one = await PDFDocument.create()
      one.addPage((await one.copyPages(src, [i]))[0])
      const f = pdf(await one.save(), rename(file.name, `-p${i + 1}`, 'pdf'))
      tick(++k / n, `Splitting page ${k} of ${n}`)
      return f
    }),
  )
}
