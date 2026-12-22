import { PDFArray, PDFDict, PDFDocument, PDFName, PDFNumber, degrees } from '@cantoo/pdf-lib'
import { describe, expect, test } from 'vitest'
import { merge, split } from '../../src/pdfkit'
import { toText } from '../../src/pdfconvert'
import { JPEG, PDF, bytesOf, exifJpeg, fileOf, lockedPdf, pdf, png, textPdf, write } from '../fixtures'

const load = async (f: File) => PDFDocument.load(await bytesOf(f))
const sizes = async (f: File) => (await load(f)).getPages().map((p) => [p.getWidth(), p.getHeight(), p.getRotation().angle])
// Read back with PDFium, not pdf-lib, so the output is checked by a second engine.
const texts = async (f: File) =>
  (await (await toText(f)).text())
    .split(/--- Page \d+ ---/)
    .slice(1)
    .map((t) => t.trim())
const ticks = () => {
  const log: [number, string][] = []
  return { log, tick: (frac: number, label: string) => void log.push([frac, label]) }
}

describe('Merge PDFs', () => {
  describe('page order and content', () => {
    test('MRG-01 | 2 PDFs with 2 and 1 pages | 3 pages in the order added', async () => {
      const out = await merge([await textPdf(['A one', 'A two']), await textPdf(['B one'])], 'm.pdf')
      expect(await texts(out)).toEqual(['A one', 'A two', 'B one'])
    })
    test('MRG-02 | same files, reversed | pages reversed too', async () => {
      const out = await merge([await textPdf(['B one']), await textPdf(['A one', 'A two'])], 'm.pdf')
      expect(await texts(out)).toEqual(['B one', 'A one', 'A two'])
    })
    test('MRG-03 | 1 PDF alone | copied unchanged', async () => expect(await texts(await merge([await textPdf(['Only'])], 'm.pdf'))).toEqual(['Only']))
    test('MRG-04 | the same file twice | its pages appear twice', async () => {
      const f = await textPdf(['Same'])
      expect(await texts(await merge([f, f], 'm.pdf'))).toEqual(['Same', 'Same'])
    })
    test('MRG-05 | 30 files | 30 pages in order', async () => {
      const names = Array.from({ length: 30 }, (_, i) => `File ${i + 1}`)
      expect(await texts(await merge(await Promise.all(names.map((n) => textPdf([n]))), 'm.pdf'))).toEqual(names)
    })
    test('MRG-06 | A5, A4 landscape and a turned page | each page keeps its own size and rotation', async () => {
      const a = await pdf([write('a')], { size: [420, 595] })
      const b = await pdf([write('b')], { size: [842, 595] })
      const c = await pdf([(p) => p.setRotation(degrees(90))], { size: [300, 200] })
      expect(await sizes(await merge([a, b, c], 'm.pdf'))).toEqual([
        [420, 595, 0],
        [842, 595, 0],
        [300, 200, 90],
      ])
    })
    test('MRG-07 | page with a crop box | crop box survives', async () => {
      const f = await pdf([(p) => p.setCropBox(10, 20, 100, 50)])
      expect((await load(await merge([f], 'm.pdf'))).getPage(0).getCropBox()).toEqual({ x: 10, y: 20, width: 100, height: 50 })
    })
    test('MRG-08 | page with a link | the link still works', async () => {
      const f = await pdf([
        (p, _, d) =>
          p.node.set(PDFName.of('Annots'), d.context.obj([{ Type: 'Annot', Subtype: 'Link', Rect: [0, 0, 50, 50], A: { S: 'URI', URI: d.context.obj('x') } }])),
      ])
      const annots = (await load(await merge([f], 'm.pdf'))).getPage(0).node.Annots() as PDFArray
      expect(annots.lookup(0, PDFDict).get(PDFName.of('Subtype'))).toBe(PDFName.of('Link'))
    })
    test('MRG-09 | page size set on the parent node only | size is kept', async () => {
      const f = await pdf([write('inherit')], {
        tweak: (d) => {
          const page = d.getPage(0).node
          page.Parent()!.set(PDFName.of('MediaBox'), page.MediaBox())
          page.delete(PDFName.of('MediaBox'))
        },
      })
      expect(await sizes(await merge([f], 'm.pdf'))).toEqual([[400, 400, 0]])
    })
    test('MRG-10 | PDF with 0 pages plus a normal one | only the real page is added', async () =>
      expect(await texts(await merge([await pdf([]), await textPdf(['Real'])], 'm.pdf'))).toEqual(['Real']))
  })

  describe('images', () => {
    test('MRG-11 | PNG 30x20 | 1 page of 30x20', async () =>
      expect(await sizes(await merge([fileOf(png(30, 20), 'a.png', 'image/png')], 'm.pdf'))).toEqual([[30, 20, 0]]))
    test('MRG-12 | JPEG 8x4 | 1 page of 8x4, the JPEG bytes are not re-encoded', async () => {
      const out = await merge([fileOf(JPEG, 'a.jpg', 'image/jpeg')], 'm.pdf')
      expect(await sizes(out)).toEqual([[8, 4, 0]])
      expect(Buffer.from(await bytesOf(out)).includes(Buffer.from(JPEG))).toBe(true)
    })
    test('MRG-13 | 1x1 pixel PNG | 1x1 page', async () =>
      expect(await sizes(await merge([fileOf(png(1, 1), 'a.png', 'image/png')], 'm.pdf'))).toEqual([[1, 1, 0]]))
    const kinds = { grey: [0, 8], 'black and white': [0, 1], palette: [3, 8], 'grey with alpha': [4, 8], 'colour with alpha': [6, 8], '16 bit colour': [2, 16] }
    Object.entries(kinds).forEach(([what, [color, depth]], i) =>
      test(`MRG-${14 + i} | ${what} PNG | embedded at full size`, async () =>
        expect(await sizes(await merge([fileOf(png(16, 9, { color, depth }), 'a.png', 'image/png')], 'm.pdf'))).toEqual([[16, 9, 0]])),
    )
    test('MRG-20 | PDF, PNG, PDF mixed | order kept', async () => {
      const out = await merge([await textPdf(['First']), fileOf(png(30, 20), 'a.png', 'image/png'), await textPdf(['Last'])], 'm.pdf')
      expect(await sizes(out)).toEqual([
        [400, 400, 0],
        [30, 20, 0],
        [400, 400, 0],
      ])
      expect(await texts(out)).toEqual(['First', '', 'Last'])
    })
    test('MRG-21 | JPEG saved with a .png name | read by content', async () =>
      expect(await sizes(await merge([fileOf(JPEG, 'a.png', 'image/png')], 'm.pdf'))).toEqual([[8, 4, 0]]))
    test('MRG-22 | PNG saved with a .jpg name | read by content', async () =>
      expect(await sizes(await merge([fileOf(png(30, 20), 'a.jpg', 'image/jpeg')], 'm.pdf'))).toEqual([[30, 20, 0]]))
    test('MRG-24 | truncated PNG | rejected', async () => {
      await expect(merge([fileOf(png(30, 20).slice(0, 40), 'a.png', 'image/png')], 'm.pdf')).rejects.toThrow()
    })
  })

  describe('phone photo rotation (EXIF)', () => {
    const turns: [number, number][] = [
      [1, 0],
      [3, 180],
      [6, 90],
      [8, 270],
    ]
    turns.forEach(([o, angle], i) =>
      test(`MRG-${25 + i} | JPEG with orientation ${o} | page turned ${angle} degrees`, async () =>
        expect(await sizes(await merge([fileOf(exifJpeg(o), 'p.jpg', 'image/jpeg')], 'm.pdf'))).toEqual([[8, 4, angle]])),
    )
    test('MRG-29 | orientation in Intel byte order | read too', async () =>
      expect(await sizes(await merge([fileOf(exifJpeg(6, true), 'p.jpg', 'image/jpeg')], 'm.pdf'))).toEqual([[8, 4, 90]]))
    // As phones write it: other blocks come first, and orientation is not the first tag.
    const phone = (o: number) => {
      const block = (m: number, body: number[]) => [0xff, m, (body.length + 2) >> 8, (body.length + 2) & 255, ...body]
      const tag = (id: number, v: number) => [id >> 8, id & 255, 0, 3, 0, 0, 0, 1, v >> 8, v & 255, 0, 0]
      const exif = [0x45, 0x78, 0x69, 0x66, 0, 0, 0x4d, 0x4d, 0, 42, 0, 0, 0, 8, 0, 3, ...tag(0x100, 6), ...tag(0x101, 8), ...tag(0x112, o), 0, 0, 0, 0]
      const jfif = block(0xe0, [0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0])
      const xmp = block(0xe1, [...new TextEncoder().encode('http://ns.adobe.com/xap/1.0/\0' + 'x'.repeat(300))])
      return fileOf(new Uint8Array([0xff, 0xd8, ...jfif, ...xmp, ...block(0xe1, exif), ...JPEG.slice(2)]), 'p.jpg', 'image/jpeg')
    }
    test('MRG-60 | JFIF and XMP blocks before EXIF, orientation is the third tag | still found', async () => {
      for (const [o, angle] of turns) expect(await sizes(await merge([phone(o)], 'm.pdf'))).toEqual([[8, 4, angle]])
    })
    test('MRG-61 | EXIF bytes after the picture data starts | not read as EXIF', async () => {
      const tail = exifJpeg(6).slice(2)
      expect(await sizes(await merge([fileOf(new Uint8Array([...JPEG, ...tail]), 'p.jpg', 'image/jpeg')], 'm.pdf'))).toEqual([[8, 4, 0]])
    })
    test('MRG-30 | invalid orientation 0 and 9 | treated as upright', async () => {
      for (const o of [0, 9]) expect(await sizes(await merge([fileOf(exifJpeg(o), 'p.jpg', 'image/jpeg')], 'm.pdf'))).toEqual([[8, 4, 0]])
    })
    test('MRG-31 | EXIF block with a broken offset | photo still added upright', async () => {
      const b = exifJpeg(6)
      b.set([0xff, 0xff, 0xff, 0xff], 16)
      expect(await sizes(await merge([fileOf(b, 'p.jpg', 'image/jpeg')], 'm.pdf'))).toEqual([[8, 4, 0]])
    })
    test('MRG-32 | EXIF without an orientation tag | upright', async () => {
      const b = exifJpeg(6)
      b[23] = 0x13
      expect(await sizes(await merge([fileOf(b, 'p.jpg', 'image/jpeg')], 'm.pdf'))).toEqual([[8, 4, 0]])
    })
  })

  describe('input detection', () => {
    test('MRG-33 | PDF named A.PDF with no type | merged as PDF', async () =>
      expect(await texts(await merge([fileOf(await bytesOf(await textPdf(['Up'])), 'A.PDF')], 'm.pdf'))).toEqual(['Up']))
    test('MRG-34 | PDF bytes named report.txt, as the file list accepts it | merged as PDF', async () =>
      expect(await texts(await merge([fileOf(await bytesOf(await textPdf(['Odd'])), 'report.txt', 'text/plain')], 'm.pdf'))).toEqual(['Odd']))
    test('MRG-35 | junk bytes before the PDF header | merged', async () => {
      const b = await bytesOf(await textPdf(['Late']))
      expect(await texts(await merge([fileOf(new Uint8Array([10, 10, 10, ...b]), 'a.pdf', PDF)], 'm.pdf'))).toEqual(['Late'])
    })
  })

  describe('broken input', () => {
    test('MRG-36 | empty .pdf | rejected', async () => {
      await expect(merge([fileOf('', 'e.pdf', PDF)], 'm.pdf')).rejects.toThrow(/No PDF header/)
    })
    test('MRG-37 | text renamed to .pdf | rejected', async () => {
      await expect(merge([fileOf('hello', 'e.pdf', PDF)], 'm.pdf')).rejects.toThrow(/No PDF header/)
    })
    test('MRG-38 | password protected PDF | rejected as encrypted', async () => {
      await expect(merge([await lockedPdf({ userPassword: 'u', ownerPassword: 'o' })], 'm.pdf')).rejects.toThrow(/encrypted/)
    })
    test('MRG-39 | 1 good file and 1 broken file | the whole merge fails, no partial file', async () => {
      await expect(merge([await textPdf(['ok']), fileOf('hello', 'e.pdf', PDF)], 'm.pdf')).rejects.toThrow()
    })
  })

  describe('result file and progress', () => {
    test('MRG-40 | any merge | PDF type, the given name, valid header, input untouched', async () => {
      const f = await textPdf(['x'])
      const before = await bytesOf(f)
      const out = await merge([f], 'tên mới.pdf')
      expect([out.name, out.type]).toEqual(['tên mới.pdf', PDF])
      expect(await out.slice(0, 5).text()).toBe('%PDF-')
      expect(await bytesOf(f)).toEqual(before)
    })
    test('MRG-41 | 3 files | progress names each file, then the save step', async () => {
      const { log, tick } = ticks()
      await merge([await textPdf(['a'], 'a.pdf'), await textPdf(['b'], 'b.pdf'), await textPdf(['c'], 'c.pdf')], 'm.pdf', tick)
      expect(log).toEqual([
        [0, 'Adding a.pdf (1/3)'],
        [0.25, 'Adding b.pdf (2/3)'],
        [0.5, 'Adding c.pdf (3/3)'],
        [0.75, 'Saving PDF'],
      ])
    })
  })
})

describe('Split PDF', () => {
  describe('pages', () => {
    test('SPL-01 | 3 pages | 3 files with the right page each', async () => {
      const out = await split(await textPdf(['One', 'Two', 'Three'], 'my.report.pdf'))
      expect(out.map((f) => f.name)).toEqual(['my.report-p1.pdf', 'my.report-p2.pdf', 'my.report-p3.pdf'])
      expect(await Promise.all(out.map(texts))).toEqual([['One'], ['Two'], ['Three']])
    })
    test('SPL-02 | 1 page | 1 file ending in -p1', async () => expect((await split(await textPdf(['One'], 'a.pdf'))).map((f) => f.name)).toEqual(['a-p1.pdf']))
    test('SPL-03 | 12 pages | files stay in page order past 9', async () => {
      const out = await split(await textPdf(Array.from({ length: 12 }, (_, i) => `Page ${i + 1}`)))
      expect(out[9].name).toBe('doc-p10.pdf')
      expect(await texts(out[11])).toEqual(['Page 12'])
    })
    test('SPL-04 | mixed sizes and a turned page | each file keeps its size and rotation', async () => {
      const f = await pdf([(p) => p.setSize(100, 200), (p) => p.setRotation(degrees(270))])
      expect(await Promise.all((await split(f)).map(sizes))).toEqual([[[100, 200, 0]], [[400, 400, 270]]])
    })
    test('SPL-05 | blank page in the middle | blank page still becomes a file', async () => {
      const out = await split(await pdf([write('a'), () => {}, write('c')]))
      expect(await sizes(out[1])).toEqual([[400, 400, 0]])
      expect(out).toHaveLength(3)
    })
    test('SPL-06 | rotation set on the parent node only | rotation is kept', async () => {
      const f = await pdf([write('x')], { tweak: (d) => d.getPage(0).node.Parent()!.set(PDFName.of('Rotate'), PDFNumber.of(90)) })
      expect(await sizes((await split(f))[0])).toEqual([[400, 400, 90]])
    })
    test('SPL-07 | split, then merge the parts | same text as the original', async () => {
      const f = await textPdf(['One', 'Two', 'Three'])
      expect(await texts(await merge(await split(f), 'm.pdf'))).toEqual(await texts(f))
    })
    test('SPL-08 | 1 big image used on page 2 only | page 1 does not carry it', async () => {
      const noise = crypto.getRandomValues(new Uint8Array(50_000))
      const f = await pdf([write('light'), (p, _, d) => p.node.set(PDFName.of('Heavy'), d.context.register(d.context.stream(noise)))])
      const [light, heavy] = await split(f)
      expect(heavy.size).toBeGreaterThan(50_000)
      expect(light.size).toBeLessThan(10_000)
    })
  })

  describe('broken input', () => {
    test('SPL-09 | PDF with 0 pages | no files', async () => expect(await split(await pdf([]))).toEqual([]))
    test('SPL-10 | empty file | rejected', async () => {
      await expect(split(fileOf('', 'e.pdf', PDF))).rejects.toThrow(/No PDF header/)
    })
    test('SPL-11 | password protected PDF | rejected as encrypted', async () => {
      await expect(split(await lockedPdf({ userPassword: 'u', ownerPassword: 'o' }))).rejects.toThrow(/encrypted/)
    })
  })

  describe('result file and progress', () => {
    test('SPL-12 | PDF with no extension in its name | name gets -p1.pdf', async () => {
      const [f] = await split(await textPdf(['x'], 'download'))
      expect([f.name, f.type]).toEqual(['download-p1.pdf', PDF])
    })
    test('SPL-13 | 4 pages | progress counts 1 to 4 and ends at 100%', async () => {
      const { log, tick } = ticks()
      await split(await textPdf(['a', 'b', 'c', 'd']), tick)
      expect(log).toEqual([1, 2, 3, 4].map((k) => [k / 4, `Splitting page ${k} of 4`]))
    })
  })
})
