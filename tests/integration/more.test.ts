import { degrees } from '@cantoo/pdf-lib'
import { strFromU8, unzipSync, zipSync } from 'fflate'
import { afterEach, describe, expect, test, vi } from 'vitest'
import type { Kind } from '../../src/kind'
import { reencode } from '../../src/imagekit'
import { toImages } from '../../src/pdfconvert'
import { merge } from '../../src/pdfkit'
import { viewers } from '../../src/viewers'
import { JPEG, PDF, bytesOf, exifJpeg, fileOf, pdf, png, rawXlsx, run, textPdf } from '../fixtures'
import { pptx } from './pptx'

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})
const image = () => fileOf(png(8, 4), 'a.png', 'image/png')
// The colour in the middle of each quarter: top left, top right, bottom left, bottom right.
const quarters = async (f: Blob) => {
  const b = await createImageBitmap(f)
  const c = new OffscreenCanvas(b.width, b.height).getContext('2d')!
  c.drawImage(b, 0, 0)
  const names: Record<string, string> = { '100': 'R', '010': 'G', '001': 'B', '111': 'W', '000': 'K' }
  return [
    [1, 1],
    [3, 1],
    [1, 3],
    [3, 3],
  ]
    .map(([x, y]) => names[Array.from(c.getImageData((x * b.width) >> 2, (y * b.height) >> 2, 1, 1).data.slice(0, 3), (v) => +(v > 128)).join('')])
    .join('')
}
const webp = async () => fileOf(await bytesOf(await reencode(image(), 'webp')), 'big.webp', 'image/webp')

describe('Image conversion', () => {
  describe('through the job list', () => {
    for (const [i, e] of ['png', 'jpg', 'webp', 'avif'].entries())
      test(`ENC-${25 + i} | job img-${e} | a.${e}`, async () => expect((await run(`img-${e}`, image())).map((f) => f.name)).toEqual([`a.${e}`]))
  })
  describe('AVIF worker trouble', () => {
    const worker = (act: (w: { onmessage(e: unknown): void; onerror(e: unknown): void }) => void) => {
      const stop = vi.fn()
      vi.stubGlobal(
        'Worker',
        class {
          onmessage = () => {}
          onerror = () => {}
          terminate = stop
          postMessage() {
            queueMicrotask(() => act(this))
          }
        },
      )
      return stop
    }
    test('ENC-29 | worker file cannot load, for example offline | clear message, worker stopped', async () => {
      const stop = worker((w) => w.onerror({ message: '' }))
      await expect(reencode(image(), 'avif')).rejects.toThrow('AVIF worker failed to load')
      expect(stop).toHaveBeenCalledTimes(1)
    })
    test('ENC-30 | encoder reports out of memory | that message is shown, worker stopped', async () => {
      const stop = worker((w) => w.onmessage({ data: 'out of memory' }))
      await expect(reencode(image(), 'avif')).rejects.toThrow('out of memory')
      expect(stop).toHaveBeenCalledTimes(1)
    })
  })
})

describe('Merge PDFs', () => {
  describe('browser limits', () => {
    test('MRG-57 | picture too big for the browser to redraw | message names the file, memory is released', async () => {
      const f = await webp()
      vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((cb) => cb(null))
      const free = vi.spyOn(URL, 'revokeObjectURL')
      await expect(merge([f], 'm.pdf')).rejects.toThrow('Cannot read big.webp')
      expect(free).toHaveBeenCalledTimes(1)
    })
    test('MRG-59 | photo with 4 colours in all 8 EXIF orientations | PDF page looks the same as the photo in the browser', async () => {
      const c = new OffscreenCanvas(64, 32)
      const g = c.getContext('2d')!
      for (const [i, color] of ['#f00', '#0f0', '#00f', '#fff'].entries()) {
        g.fillStyle = color
        g.fillRect((i % 2) * 32, (i >> 1) * 16, 32, 16)
      }
      const photo = await bytesOf(await c.convertToBlob({ type: 'image/jpeg', quality: 1 }))
      for (const [i, want] of ['RGBW', 'GRWB', 'WBGR', 'BWRG', 'RBGW', 'BRWG', 'WGBR', 'GWRB'].entries()) {
        const exif = exifJpeg(i + 1)
        const f = fileOf(new Uint8Array([...photo.slice(0, 2), ...exif.slice(2, exif.length - JPEG.length + 2), ...photo.slice(2)]), 'p.jpg', 'image/jpeg')
        const [page] = await toImages(await merge([f], 'm.pdf'))
        expect([i + 1, await quarters(f), await quarters(page)]).toEqual([i + 1, want, want])
      }
    })
    test('MRG-58 | PDF type but no .pdf in the name | merged', async () =>
      expect((await merge([fileOf(await bytesOf(await textPdf(['a'])), 'download', PDF)], 'm.pdf')).size).toBeGreaterThan(0))
  })
})

describe('Excel to CSV', () => {
  test('XCS-11 | any sheet | file type is CSV', async () => expect((await run('excel-csv', rawXlsx({ S: '' }))).map((f) => f.type)).toEqual(['text/csv']))
})

describe('File viewers', () => {
  describe('printing and closing', () => {
    const print: Record<Kind, boolean> = { pdf: false, docx: true, xlsx: true, pptx: false, md: true, csv: true, text: true, image: false }
    for (const [i, k] of (Object.keys(print) as Kind[]).entries())
      test(`VIW-${35 + i} | ${k} viewer | print button ${print[k] ? 'on' : 'off'}`, async () => expect(!!(await viewers[k]()).printable).toBe(print[k]))
    test('VIW-43 | image and PowerPoint closed | nothing is left on the page', async () => {
      for (const [k, f] of [
        ['image', image()],
        ['pptx', fileOf(pptx(['One']), 'a.pptx')],
      ] as const) {
        const el = document.body.appendChild(document.createElement('div'))
        const close = await (await viewers[k]()).default(el, f)
        expect(el.childElementCount).toBeGreaterThan(0)
        if (k === 'image') await vi.waitFor(() => expect(el.textContent).toContain('8 × 4 px'))
        close!()
        expect([k, el.childElementCount]).toEqual([k, 0])
        el.remove()
      }
    })
  })
  test('VIW-45 | image closed before it finished loading | no error in the background', async () => {
    const errors: string[] = []
    const seen = (e: ErrorEvent) => {
      e.stopImmediatePropagation()
      e.preventDefault()
      errors.push(e.message)
    }
    addEventListener('error', seen, true)
    try {
      const el = document.createElement('div')
      const close = await (await viewers.image()).default(el, image())
      const loaded = new Promise((done) => el.querySelector('img')!.addEventListener('load', done))
      close!()
      await loaded
      await new Promise((done) => setTimeout(done))
      expect(errors).toEqual([])
    } finally {
      removeEventListener('error', seen, true)
    }
  })
  test('VIW-44 | PowerPoint that unpacks to a huge file (zip bomb, 40 MB in 1 part) | refused', async () => {
    const parts = unzipSync(pptx(['One']))
    expect(strFromU8(parts['ppt/presentation.xml'])).toContain('sldIdLst')
    const bomb = fileOf(zipSync({ ...parts, 'ppt/media/image1.png': new Uint8Array(40 * 1024 * 1024) }, { level: 1 }), 'a.pptx')
    expect(bomb.size).toBeLessThan(1024 * 1024)
    await expect((await viewers.pptx()).default(document.createElement('div'), bomb)).rejects.toThrow()
  })
})

describe('PDF to images', () => {
  test('IMG-10 | page turned 90, 180, 270 degrees with ink in the top left | ink is where a PDF reader shows it', async () => {
    for (const [angle, want] of [
      [0, 'KWWW'],
      [90, 'WKWW'],
      [180, 'WWWK'],
      [270, 'WWKW'],
    ] as const) {
      const [f] = await toImages(
        await pdf([(p) => (p.drawRectangle({ x: 0, y: 100, width: 150, height: 100 }), p.setRotation(degrees(angle)))], { size: [300, 200] }),
      )
      expect([angle, await quarters(f)]).toEqual([angle, want])
    }
  })
})
