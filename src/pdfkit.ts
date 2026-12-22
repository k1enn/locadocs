import { PDFDocument, degrees } from '@cantoo/pdf-lib'
import { rename } from './files'
import { kindOf } from './kind'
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
    return await new Promise<Blob>((ok, fail) => c.toBlob((b) => (b ? ok(b) : fail(new Error(`Cannot read ${f.name}`))), 'image/png')).then((b) =>
      b.arrayBuffer(),
    )
  } finally {
    URL.revokeObjectURL(img.src)
  }
}

// EXIF orientation of a JPEG, 1 to 8. Phones save the photo as the sensor saw it plus this tag; pdf-lib ignores the tag.
function orientation(b: Uint8Array): number {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength)
  try {
    for (let i = 2; v.getUint8(i) === 0xff && v.getUint8(i + 1) !== 0xda; i += 2 + v.getUint16(i + 2)) {
      if (v.getUint8(i + 1) !== 0xe1 || v.getUint32(i + 4) !== 0x45786966) continue
      const tiff = i + 10
      const le = v.getUint16(tiff) === 0x4949
      const dir = tiff + v.getUint32(tiff + 4, le)
      for (let e = dir + 2; e < dir + 2 + 12 * v.getUint16(dir, le); e += 12) if (v.getUint16(e, le) === 0x112) return v.getUint16(e + 8, le)
    }
  } catch {
    // damaged EXIF: the photo is still good, so it goes in as stored
  }
  return 1
}

export async function merge(files: File[], name: string, tick: Tick = () => {}): Promise<File> {
  const out = await PDFDocument.create()
  for (const [i, f] of files.entries()) {
    tick(i / (files.length + 1), `Adding ${f.name} (${i + 1}/${files.length})`)
    const b = new Uint8Array(await f.arrayBuffer())
    if ((await kindOf(f)) === 'pdf') {
      const src = await PDFDocument.load(b)
      for (const p of await out.copyPages(src, src.getPageIndices())) out.addPage(p)
      continue
    }
    // by content: a wrong extension is common, such as a WebP saved as .jpg
    const jpg = b[0] === 0xff && b[1] === 0xd8
    const img = jpg ? await out.embedJpg(b) : await out.embedPng(b[0] === 0x89 && b[1] === 0x50 ? b : await toPng(f))
    const { width, height } = img
    const o = jpg ? orientation(b) : 1
    const page = out.addPage([width, height])
    page.drawImage(img, [2, 4, 5, 7].includes(o) ? { x: width, y: 0, width: -width, height } : { x: 0, y: 0 })
    page.setRotation(degrees([0, 0, 180, 180, 270, 90, 90, 270][o - 1] ?? 0))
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
