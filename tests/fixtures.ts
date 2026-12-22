import { PDFDocument, PDFName, StandardFonts, type PDFFont, type PDFPage } from '@cantoo/pdf-lib'
import { strFromU8, strToU8, unzipSync, zipSync, zlibSync } from 'fflate'
import { jobs, type Tick } from '../src/convert'

export const bytesOf = async (f: Blob) => new Uint8Array(await f.arrayBuffer())
export const fileOf = (b: Uint8Array | string, name: string, type = '') => new File([b as BlobPart], name, { type })
export const PDF = 'application/pdf'

type Fonts = { regular: PDFFont; bold: PDFFont; italic: PDFFont }
type Draw = (p: PDFPage, f: Fonts, d: PDFDocument) => void
// One draw function per page; size is the page size in points.
export async function pdf(
  pages: Draw[],
  { name = 'doc.pdf', size = [400, 400], tweak }: { name?: string; size?: [number, number]; tweak?: (d: PDFDocument) => void } = {},
): Promise<File> {
  const d = await PDFDocument.create()
  const f = {
    regular: await d.embedFont(StandardFonts.Helvetica),
    bold: await d.embedFont(StandardFonts.HelveticaBold),
    italic: await d.embedFont(StandardFonts.HelveticaOblique),
  }
  for (const draw of pages) draw(d.addPage(size), f, d)
  tweak?.(d)
  return fileOf(await d.save({ addDefaultPage: false }), name, PDF)
}
// Lines at 12pt, 14pt apart, from the top left.
export const write =
  (...ls: string[]): Draw =>
  (p, f) =>
    ls.forEach((l, i) => p.drawText(l, { x: 40, y: 350 - i * 14, size: 12, font: f.regular }))
export const textPdf = (texts: string[], name = 'doc.pdf') =>
  pdf(
    texts.map((t) => write(t)),
    { name },
  )
export const lockedPdf = (opts: { userPassword?: string; ownerPassword: string }) =>
  pdf([write('Secret')], { name: 'locked.pdf', tweak: (d) => d.encrypt(opts) })

// Text drawn with one Helvetica letter remapped in ToUnicode, the way ligature, icon and CJK fonts map their glyphs.
export async function mappedPdf(text: string, map: Record<string, string>): Promise<File> {
  const d = await PDFDocument.create()
  const f = await d.embedFont(StandardFonts.Helvetica)
  d.addPage([400, 200]).drawText(text, { x: 40, y: 100, size: 12, font: f })
  await d.flush()
  const hex = (s: string, n: number) => [...Array(s.length)].map((_, i) => s.charCodeAt(i).toString(16).padStart(n, '0')).join('')
  const rows = Object.entries(map).map(([c, to]) => `<${hex(c, 2)}> <${hex(to, 4)}>`)
  const cmap = `/CIDInit /ProcSet findresource begin 12 dict begin begincmap /CMapName /X def 1 begincodespacerange <00> <FF> endcodespacerange ${rows.length} beginbfchar ${rows.join(' ')} endbfchar endcmap end end`
  const dict = d.context.lookup(f.ref) as unknown as { set(k: PDFName, v: unknown): void }
  dict.set(PDFName.of('ToUnicode'), d.context.register(d.context.flateStream(cmap)))
  return fileOf(await d.save(), 'mapped.pdf', PDF)
}

const crc = (b: Uint8Array) => {
  let c = -1
  for (const x of b) {
    c ^= x
    for (let k = 8; k--;) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0)
  }
  return ~c >>> 0
}
const u32 = (n: number) => [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]
const CHANNELS: Record<number, number> = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }
// A valid PNG of any colour type and depth, filled with one sample byte.
export function png(w: number, h: number, { color = 2, depth = 8, fill = 128 } = {}): Uint8Array {
  const chunk = (type: string, data: Uint8Array | number[]) => {
    const body = new Uint8Array([...strToU8(type), ...data])
    return [...u32(data.length), ...body, ...u32(crc(body))]
  }
  const row = Math.ceil((w * CHANNELS[color] * depth) / 8) + 1
  const raw = new Uint8Array(row * h).fill(color === 3 ? 0 : fill)
  for (let y = 0; y < h; y++) raw[y * row] = 0
  return new Uint8Array([
    137,
    80,
    78,
    71,
    13,
    10,
    26,
    10,
    ...chunk('IHDR', [...u32(w), ...u32(h), depth, color, 0, 0, 0]),
    ...(color === 3 ? chunk('PLTE', [255, 0, 0, 0, 255, 0]) : []),
    ...chunk('IDAT', zlibSync(raw)),
    ...chunk('IEND', []),
  ])
}

// 8x4 red baseline JPEG.
export const JPEG = Uint8Array.from(
  atob(
    '/9j/4AAQSkZJRgABAQAAAQABAAD/4gHYSUNDX1BST0ZJTEUAAQEAAAHIAAAAAAQwAABtbnRyUkdCIFhZWiAH4AABAAEAAAAAAABhY3NwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQAA9tYAAQAAAADTLQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAlkZXNjAAAA8AAAACRyWFlaAAABFAAAABRnWFlaAAABKAAAABRiWFlaAAABPAAAABR3dHB0AAABUAAAABRyVFJDAAABZAAAAChnVFJDAAABZAAAAChiVFJDAAABZAAAAChjcHJ0AAABjAAAADxtbHVjAAAAAAAAAAEAAAAMZW5VUwAAAAgAAAAcAHMAUgBHAEJYWVogAAAAAAAAb6IAADj1AAADkFhZWiAAAAAAAABimQAAt4UAABjaWFlaIAAAAAAAACSgAAAPhAAAts9YWVogAAAAAAAA9tYAAQAAAADTLXBhcmEAAAAAAAQAAAACZmYAAPKnAAANWQAAE9AAAApbAAAAAAAAAABtbHVjAAAAAAAAAAEAAAAMZW5VUwAAACAAAAAcAEcAbwBvAGcAbABlACAASQBuAGMALgAgADIAMAAxADb/2wBDABsSFBcUERsXFhceHBsgKEIrKCUlKFE6PTBCYFVlZF9VXVtqeJmBanGQc1tdhbWGkJ6jq62rZ4C8ybqmx5moq6T/2wBDARweHigjKE4rK06kbl1upKSkpKSkpKSkpKSkpKSkpKSkpKSkpKSkpKSkpKSkpKSkpKSkpKSkpKSkpKSkpKSkpKT/wAARCAAEAAgDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAT/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAABAb/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCAANSP/9k=',
  ),
  (c) => c.charCodeAt(0),
)
// The same JPEG with an EXIF orientation tag, as phones write it. le: Intel byte order, else Motorola.
export function exifJpeg(orientation: number, le = false): Uint8Array {
  const n = (v: number, size: number) => {
    const b = Array.from({ length: size }, (_, i) => (v >>> (8 * (size - 1 - i))) & 255)
    return le ? b.reverse() : b
  }
  const tiff = [
    ...(le ? [0x49, 0x49] : [0x4d, 0x4d]),
    ...n(42, 2),
    ...n(8, 4),
    ...n(1, 2),
    ...n(0x112, 2),
    ...n(3, 2),
    ...n(1, 4),
    ...n(orientation, 2),
    0,
    0,
    ...n(0, 4),
  ]
  const body = [0x45, 0x78, 0x69, 0x66, 0, 0, ...tiff]
  return new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0, body.length + 2, ...body, ...JPEG.slice(2)])
}

export const run = (id: string, files: File | File[], tick: Tick = () => {}) => jobs.find((j) => j.id === id)!.run([files].flat(), tick)
export const unzip = async (f: Blob) => unzipSync(await bytesOf(f))
export const part = async (f: Blob, path: string) => strFromU8((await unzip(f))[path])

// An .xlsx from raw sheet XML, for cells the writer library cannot make: errors, formulas, merges, styles.
export const rawXlsx = (sheets: Record<string, string>, name = 'raw.xlsx') => {
  const names = Object.keys(sheets)
  const X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
  const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
  const P = 'http://schemas.openxmlformats.org/package/2006'
  const M = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
  const T = 'application/vnd.openxmlformats-officedocument.spreadsheetml'
  return fileOf(
    zipSync({
      '[Content_Types].xml': strToU8(
        `${X}<Types xmlns="${P}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${T}.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${T}.styles+xml"/>${names.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${T}.worksheet+xml"/>`).join('')}</Types>`,
      ),
      '_rels/.rels': strToU8(
        `${X}<Relationships xmlns="${P}/relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
      ),
      'xl/workbook.xml': strToU8(
        `${X}<workbook xmlns="${M}" xmlns:r="${R}"><sheets>${names.map((n, i) => `<sheet name="${n}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`,
      ),
      'xl/_rels/workbook.xml.rels': strToU8(
        `${X}<Relationships xmlns="${P}/relationships">${names.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${R}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId99" Type="${R}/styles" Target="styles.xml"/></Relationships>`,
      ),
      // Style 1 is a built in date format.
      'xl/styles.xml': strToU8(
        `${X}<styleSheet xmlns="${M}"><fonts count="1"><font/></fonts><fills count="1"><fill/></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" xfId="0"/><xf numFmtId="14" xfId="0" applyNumberFormat="1"/></cellXfs></styleSheet>`,
      ),
      ...Object.fromEntries(
        Object.values(sheets).map((rows, i) => [
          `xl/worksheets/sheet${i + 1}.xml`,
          strToU8(`${X}<worksheet xmlns="${M}"><sheetData>${rows}</sheetData></worksheet>`),
        ]),
      ),
    }),
    name,
  )
}
