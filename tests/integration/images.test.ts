import { PDFDocument } from '@cantoo/pdf-lib'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { encode, reencode, type Format } from '../../src/imagekit'
import { toImages } from '../../src/pdfconvert'
import { merge } from '../../src/pdfkit'
import { JPEG, bytesOf, exifJpeg, fileOf, pdf, png, textPdf } from '../fixtures'

afterEach(() => void vi.restoreAllMocks())

const draw = async (w: number, h: number, type: string, paint = (c: OffscreenCanvasRenderingContext2D) => ((c.fillStyle = 'red'), c.fillRect(0, 0, w, h))) => {
  const c = new OffscreenCanvas(w, h)
  paint(c.getContext('2d')!)
  return bytesOf(await c.convertToBlob({ type }))
}
const noise = (w: number, h: number) =>
  draw(w, h, 'image/png', (c) => {
    const px = c.createImageData(w, h)
    for (let i = 0; i < px.data.length; i++) px.data[i] = i % 4 === 3 ? 255 : (i * 7919) % 251
    c.putImageData(px, 0, 0)
  })
const GIF = Uint8Array.from(atob('R0lGODlhAQABAPAAAP8AAAAAACH5BAAAAAAALAAAAAABAAEAAAICRAEAOw=='), (c) => c.charCodeAt(0))
// 2x1, 24 bit, bottom up.
const BMP = new Uint8Array([
  66, 77, 62, 0, 0, 0, 0, 0, 0, 0, 54, 0, 0, 0, 40, 0, 0, 0, 2, 0, 0, 0, 1, 0, 0, 0, 1, 0, 24, 0, 0, 0, 0, 0, 8, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
  0, 0, 0, 0, 0, 255, 0, 0, 255, 0, 0,
])
const svg = (attrs: string) => `<svg xmlns="http://www.w3.org/2000/svg" ${attrs}><rect width="5" height="5" fill="red"/></svg>`
const SVG = 'image/svg+xml'

// Page size as the reader sees it, after the page's own rotation.
const seen = async (f: File) =>
  (await PDFDocument.load(await bytesOf(f)))
    .getPages()
    .map((p) => (p.getRotation().angle % 180 ? [p.getHeight(), p.getWidth()] : [p.getWidth(), p.getHeight()]))
const size = async (f: Blob) => {
  const b = await createImageBitmap(f)
  return [b.width, b.height]
}
const pixel = async (f: Blob, x = 0, y = 0) => {
  const c = new OffscreenCanvas(64, 64).getContext('2d')!
  c.drawImage(await createImageBitmap(f), 0, 0)
  return [...c.getImageData(x, y, 1, 1).data]
}

describe('Merge PDFs', () => {
  describe('images only a browser can read', () => {
    test('MRG-42 | WebP 30x10 | page of 30x10', async () =>
      expect(await seen(await merge([fileOf(await draw(30, 10, 'image/webp'), 'a.webp', 'image/webp')], 'm.pdf'))).toEqual([[30, 10]]))
    test('MRG-43 | GIF 1x1 | page of 1x1', async () => expect(await seen(await merge([fileOf(GIF, 'a.gif', 'image/gif')], 'm.pdf'))).toEqual([[1, 1]]))
    test('MRG-44 | BMP 2x1 | page of 2x1', async () => expect(await seen(await merge([fileOf(BMP, 'a.bmp', 'image/bmp')], 'm.pdf'))).toEqual([[2, 1]]))
    test('MRG-45 | AVIF 64x32 | page of 64x32', async () => {
      const avif = await reencode(fileOf(await draw(64, 32, 'image/png'), 'a.png', 'image/png'), 'avif')
      expect(await seen(await merge([avif], 'm.pdf'))).toEqual([[64, 32]])
    })
    test('MRG-46 | SVG with a size | page of that size', async () =>
      expect(await seen(await merge([fileOf(svg('width="40" height="20"'), 'a.svg', SVG)], 'm.pdf'))).toEqual([[40, 20]]))
    test('MRG-47 | SVG with no size | a page is still made', async () => {
      const [[w, h]] = await seen(await merge([fileOf(svg('viewBox="0 0 20 10"'), 'a.svg', SVG)], 'm.pdf'))
      expect(Math.min(w, h)).toBeGreaterThan(0)
    })
    test('MRG-48 | broken WebP | rejected', async () => {
      await expect(merge([fileOf('junk', 'a.webp', 'image/webp')], 'm.pdf')).rejects.toThrow()
    })
  })
  describe('wrong names, in a real browser', () => {
    test('MRG-49 | PDF bytes named report.txt | merged as PDF', async () =>
      expect(await seen(await merge([fileOf(await bytesOf(await textPdf(['Odd'])), 'report.txt', 'text/plain')], 'm.pdf'))).toEqual([[400, 400]]))
    test('MRG-50 | WebP saved as photo.jpg, common for web downloads | read by content', async () =>
      expect(await seen(await merge([fileOf(await draw(30, 10, 'image/webp'), 'photo.jpg', 'image/jpeg')], 'm.pdf'))).toEqual([[30, 10]]))
    test('MRG-51 | PNG and JPEG with no type from the system | read by content', async () =>
      expect(await seen(await merge([fileOf(png(30, 20), 'a.png'), fileOf(JPEG, 'a.jpg')], 'm.pdf'))).toEqual([
        [30, 20],
        [8, 4],
      ]))
  })
  describe('phone photos, in a real browser', () => {
    for (const [i, o] of [5, 6, 7, 8].entries())
      test(`MRG-${52 + i} | 8x4 JPEG with EXIF orientation ${o} | page is upright, 4x8`, async () =>
        expect(await seen(await merge([fileOf(exifJpeg(o), 'p.jpg', 'image/jpeg')], 'm.pdf'))).toEqual([[4, 8]]))
  })
})

describe('Merge PDFs', () => {
  test('MRG-56 | PDF form with a filled field | the typed value is still visible', async () => {
    const f = await pdf(
      [
        (p, _, d) => {
          const field = d.getForm().createTextField('name')
          field.setText('MMMM')
          field.addToPage(p, { x: 0, y: 0, width: 32, height: 32, borderWidth: 0 })
        },
      ],
      { size: [32, 32] },
    )
    const [img] = await toImages(await merge([f], 'm.pdf'))
    const c = new OffscreenCanvas(64, 64).getContext('2d')!
    c.drawImage(await createImageBitmap(img), 0, 0)
    const dark = c.getImageData(0, 0, 64, 64).data.filter((v, i) => i % 4 === 0 && v < 100).length
    expect(dark).toBeGreaterThan(20)
  })
})

describe('Image conversion', () => {
  const src = async () => fileOf(await draw(64, 32, 'image/png'), 'my.photo.png', 'image/png')
  describe('formats', () => {
    const want: [Format, string][] = [
      ['png', 'my.photo.png'],
      ['jpeg', 'my.photo.jpg'],
      ['webp', 'my.photo.webp'],
      ['avif', 'my.photo.avif'],
    ]
    want.forEach(([f, name], i) =>
      test(`ENC-0${i + 1} | PNG 64x32 to ${f} | ${name}, same size, still red`, async () => {
        const r = await reencode(await src(), f)
        expect([r.name, r.type, await size(r)]).toEqual([name, `image/${f}`, [64, 32]])
        const [red, green] = await pixel(r, 30, 15)
        expect(red).toBeGreaterThan(240)
        expect(green).toBeLessThan(15)
      }),
    )
    const inputs: [string, Uint8Array | string, string, string, number[]][] = [
      ['GIF', GIF, 'a.gif', 'image/gif', [1, 1]],
      ['BMP', BMP, 'a.bmp', 'image/bmp', [2, 1]],
      ['SVG with a size', svg('width="40" height="20"'), 'a.svg', SVG, [40, 20]],
      ['JPEG', JPEG, 'a.jpg', 'image/jpeg', [8, 4]],
      ['JPEG named .png', JPEG, 'a.png', 'image/png', [8, 4]],
    ]
    inputs.forEach(([what, b, name, type, dims], i) =>
      test(`ENC-0${5 + i} | ${what} to PNG | ${dims.join('x')} PNG`, async () =>
        expect(await size(await reencode(fileOf(b, name, type), 'png'))).toEqual(dims)),
    )
    test('ENC-10 | phone photo with EXIF orientation 6 | saved upright', async () =>
      expect(await size(await reencode(fileOf(exifJpeg(6), 'p.jpg', 'image/jpeg'), 'png'))).toEqual([4, 8]))
  })

  describe('transparency', () => {
    const clear = async () => fileOf(await draw(16, 16, 'image/png', () => undefined as never), 'a.png', 'image/png')
    test('ENC-11 | transparent PNG to JPEG | white, not black', async () =>
      expect(await pixel(await reencode(await clear(), 'jpeg'), 5, 5)).toEqual([255, 255, 255, 255]))
    for (const [i, f] of (['png', 'webp', 'avif'] as const).entries())
      test(`ENC-${12 + i} | transparent PNG to ${f} | stays transparent`, async () => expect((await pixel(await reencode(await clear(), f), 5, 5))[3]).toBe(0))
  })

  describe('size and quality', () => {
    const img = async () => {
      const i = new Image()
      i.src = URL.createObjectURL(new Blob([(await noise(64, 32)) as BlobPart]))
      await i.decode()
      return i
    }
    test('ENC-15 | width 64 to 16 | height follows, 16x8', async () =>
      expect(await size(await encode(await img(), { format: 'png', quality: 80, width: 16 }))).toEqual([16, 8]))
    test('ENC-16 | width 1 | 1x1, not 1x0', async () => expect(await size(await encode(await img(), { format: 'png', quality: 80, width: 1 }))).toEqual([1, 1]))
    for (const [i, format] of (['jpeg', 'webp', 'avif'] as const).entries())
      test(`ENC-${17 + i} | ${format} quality 5 and 95 | low quality is smaller`, async () => {
        const im = await img()
        const [lo, hi] = await Promise.all([5, 95].map((quality) => encode(im, { format, quality, width: 64 })))
        expect(lo.size).toBeLessThan(hi.size)
      })
    test('ENC-20 | PNG quality 5 and 95 | same bytes', async () => {
      const im = await img()
      const [lo, hi] = await Promise.all([5, 95].map((quality) => encode(im, { format: 'png', quality, width: 64 })))
      expect(lo.size).toBe(hi.size)
    })
  })

  describe('broken input', () => {
    test('ENC-21 | empty file, text file, cut PNG | rejected', async () => {
      for (const b of [new Uint8Array(), new Uint8Array([1, 2, 3]), png(30, 20).slice(0, 20)])
        await expect(reencode(fileOf(b, 'a.png', 'image/png'), 'jpeg')).rejects.toThrow()
    })
    test('ENC-22 | SVG with width 0 | clear message with the file name', async () => {
      await expect(reencode(fileOf(svg('width="0" height="0"'), 'zero.svg', SVG), 'png')).rejects.toThrow('zero.svg has no pixel size')
    })
    test('ENC-23 | browser that cannot write WebP | clear message, no wrong file', async () => {
      const f = await src()
      vi.spyOn(OffscreenCanvas.prototype, 'convertToBlob').mockResolvedValue(new Blob([], { type: 'image/png' }))
      await expect(reencode(f, 'webp')).rejects.toThrow('This browser cannot make WEBP')
    })
    test('ENC-24 | good and broken files | memory of the source is released', async () => {
      const free = vi.spyOn(URL, 'revokeObjectURL')
      await reencode(await src(), 'png')
      await reencode(fileOf('junk', 'a.png'), 'png').catch(() => {})
      expect(free).toHaveBeenCalledTimes(2)
    })
  })
})
