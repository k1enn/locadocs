import { PDFDocument, StandardFonts, degrees, type PDFFont, type PDFPage } from '@cantoo/pdf-lib'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { cleanGlyphs, toText, toWord, type Glyph } from '../../src/pdfconvert'
import { engine } from '../../src/viewers/pdfium'
import { fileOf, part, pdf, textPdf, write } from '../fixtures'

afterEach(() => void vi.restoreAllMocks())

const page1 = async (f: File) => (await (await toText(f)).text()).replace('--- Page 1 ---\n\n', '').trimEnd()
const xmlOf = async (f: File) => part(await toWord(f), 'word/document.xml')
const paras = (xml: string) =>
  [...xml.matchAll(/<w:p>(.*?)<\/w:p>/g)].map(([p]) => ({
    text: [...p.matchAll(/<w:t[^>]*>([^<]*)/g)].map((m) => m[1]).join(''),
    centered: p.includes('<w:jc w:val="center"/>'),
    left: +(p.match(/w:left="(\d+)"/)?.[1] ?? 0) / 20 + +(p.match(/w:firstLine="(\d+)"/)?.[1] ?? 0) / 20,
    runs: [...p.matchAll(/<w:r>(.*?)<\/w:r>/g)].map(([r]) => ({
      text: r.match(/<w:t[^>]*>([^<]*)/)![1].trim(),
      bold: r.includes('<w:b/>'),
      size: +r.match(/<w:sz w:val="(\d+)"/)![1] / 2,
    })),
  }))
const lineAt = (p: PDFPage, y: number, x: number, ...parts: [string, PDFFont, number?][]) => {
  for (const [s, font, size = 12] of parts) {
    p.drawText(s, { x, y, size, font })
    x += font.widthOfTextAtSize(s, size)
  }
}
const LONG = 'Plain body text that runs along the whole width of it'
const body = (p: PDFPage, font: PDFFont, n = 14) => Array.from({ length: n }, (_, i) => p.drawText(`${LONG} ${i}`, { x: 40, y: 300 - i * 14, size: 12, font }))

describe('PDF text cleanup', () => {
  describe('more accents and icons', () => {
    const g = (text: string, y = 10, height = 10): Glyph => ({ text, loose: { x: 0, y, width: 6, height }, size: 10, top: 10, space: false, run: 0 })
    test('GLY-52 | icon glyph with no text left | removed, not kept as an empty glyph', () => expect(cleanGlyphs([g('\ue000')])).toEqual([]))
    test('GLY-53 | 2 accents over 1 letter (^ and ´ over e) | ế', () =>
      expect(cleanGlyphs([g('^', 7, 2), g('´', 6, 2), g('e')]).map((x) => x.text)).toEqual(['ế']))
  })
})

describe('PDF to text', () => {
  describe('line starts that look like a list', () => {
    for (const [i, s] of ['1.5 million people', 'a.m. on the same day', '-5 degrees outside'].entries())
      test(`TXT-${40 + i} | wrapped line starts with "${s.split(' ')[0]}" | not a list item, joined`, async () =>
        expect(await page1(await pdf([write('This sentence goes on to the very end here', s)]))).toBe(`This sentence goes on to the very end here ${s}`))
  })
  test('TXT-44 | accent and letter with the same advance box, as TeX and monospace fonts make them | 1 letter á', async () => {
    const d = await PDFDocument.create()
    const font = await d.embedFont(StandardFonts.Courier)
    const p = d.addPage([400, 200])
    for (const [s, x] of [
      ['c', 40],
      ['´', 47.2],
      ['a', 47.2],
      ['t', 54.4],
    ] as const)
      p.drawText(s, { x, y: 100, size: 12, font })
    expect(await page1(fileOf(await d.save(), 'a.pdf'))).toBe('cát')
  })
  test('TXT-43 | good file, then a page that fails | the PDF is closed both times, so memory is freed', async () => {
    const open = engine.open.bind(engine)
    let opened = 0
    let closed = 0
    vi.spyOn(engine, 'open').mockImplementation((async (...a: Parameters<typeof engine.open>) => {
      const doc = await open(...a)
      opened++
      const close = doc.close.bind(doc)
      doc.close = (async () => (closed++, close())) as typeof doc.close
      return doc
    }) as unknown as typeof engine.open)
    await toText(await textPdf(['a']))
    await toText(await textPdf(['a']), () => {
      throw new Error('stop')
    }).catch(() => {})
    expect([opened, closed]).toEqual([2, 2])
  })
})

describe('PDF to Word', () => {
  describe('bold words in plain text', () => {
    const boldWords = async (f: File, start: string) =>
      paras(await xmlOf(f))
        .find((p) => p.text.startsWith(start))!
        .runs.filter((r) => r.bold)
        .map((r) => r.text)
    test('DOC-35 | 1 long bold word between plain words | only that word is bold', async () =>
      expect(
        await boldWords(
          await pdf([(p, f) => (body(p, f.regular), lineAt(p, 340, 40, ['you must ', f.regular], ['never ', f.bold], ['open this box', f.regular]))]),
          'you must',
        ),
      ).toEqual(['never']))
    test('DOC-36 | short bold word (or) between plain words | plain like its neighbours', async () =>
      expect(
        await boldWords(
          await pdf([(p, f) => (body(p, f.regular), lineAt(p, 340, 40, ['take apples ', f.regular], ['or ', f.bold], ['pears home', f.regular]))]),
          'take',
        ),
      ).toEqual([]))
    test('DOC-37 | short plain word between a bold and a plain word | stays plain', async () =>
      expect(
        await boldWords(await pdf([(p, f) => (body(p, f.regular), lineAt(p, 340, 40, ['Warning ', f.bold], ['do not touch this', f.regular]))]), 'Warning'),
      ).toEqual(['Warning']))
    test('DOC-38 | bold lines in the middle of the page | bold there, plain above and below', async () => {
      const f = await pdf([
        (p, f) =>
          Array.from({ length: 20 }, (_, i) => p.drawText(`${LONG} ${i}`, { x: 40, y: 360 - i * 16, size: 12, font: i > 5 && i < 14 ? f.bold : f.regular })),
      ])
      const got = paras(await xmlOf(f)).flatMap((p) => p.runs)
      const lines = (bold: boolean) =>
        got
          .filter((r) => r.bold === bold)
          .flatMap((r) => r.text.match(/\d+/g) ?? [])
          .map(Number)
          .sort((a, b) => a - b)
      expect(lines(true)).toEqual([6, 7, 8, 9, 10, 11, 12, 13])
    })
  })

  describe('page setup', () => {
    test('DOC-39 | page turned 270 degrees | width and height swapped', async () => {
      const xml = await xmlOf(
        await pdf([(p, f) => (p.drawText('turned', { x: 40, y: 100, font: f.regular }), p.setRotation(degrees(270)))], { size: [300, 200] }),
      )
      expect(xml).toMatch(/<w:pgSz w:w="4000" w:h="6000"/)
    })
    test('DOC-40 | blank wide page after a normal one | keeps its own size', async () => {
      const xml = await xmlOf(await pdf([write('a'), (p) => p.setSize(500, 250)]))
      expect([...xml.matchAll(/<w:pgSz w:w="(\d+)" w:h="(\d+)"/g)].map((m) => [+m[1] / 20, +m[2] / 20])).toEqual([
        [400, 400],
        [500, 250],
      ])
    })
    test('DOC-41 | text from 60pt to 200pt above the bottom | top margin at the first line, bottom margin is half the gap', async () => {
      const xml = await xmlOf(await pdf([(p, f) => [330, 200].forEach((y) => p.drawText(LONG, { x: 40, y, size: 12, font: f.regular }))]))
      const m = (k: string) => +xml.match(new RegExp(`<w:pgMar [^>]*w:${k}="(\\d+)"`))![1] / 20
      expect(m('top')).toBeGreaterThan(54)
      expect(m('top')).toBeLessThan(64)
      expect(m('bottom')).toBeGreaterThan(94)
      expect(m('bottom')).toBeLessThan(102)
    })
  })

  describe('alignment', () => {
    const wide = (f: PDFFont) => f.widthOfTextAtSize(`${LONG} 10`, 12)
    test('DOC-42 | full width lines | never centered', async () =>
      expect(paras(await xmlOf(await pdf([(p, f) => body(p, f.regular)]))).some((p) => p.centered)).toBe(false))
    test('DOC-43 | short line 15pt left of the middle | indented, not centered', async () => {
      const f = await pdf([
        (p, f) => (
          body(p, f.regular),
          p.drawText('Nearly', {
            x: 25 + (40 + 40 + wide(f.regular)) / 2 - f.regular.widthOfTextAtSize('Nearly', 12) / 2 - 40,
            y: 340,
            size: 12,
            font: f.regular,
          })
        ),
      ])
      const p = paras(await xmlOf(f)).find((x) => x.text === 'Nearly')!
      expect(p.centered).toBe(false)
      expect(p.left).toBeGreaterThan(50)
    })
    test('DOC-44 | 12pt and 9pt text on 1 line | 2 runs with their own size', async () => {
      const f = await pdf([(p, f) => (body(p, f.regular), lineAt(p, 340, 40, ['Price today ', f.regular], ['tax not included', f.regular, 9]))])
      const { runs } = paras(await xmlOf(f)).find((p) => p.text.startsWith('Price'))!
      expect(runs.map((r) => r.text)).toEqual(['Price today', 'tax not included'])
      expect(runs[0].size).toBeGreaterThan(runs[1].size)
    })
  })
  test('DOC-45 | damaged page list | rejected, not an empty file', async () => {
    await expect(toWord(fileOf('%PDF-1.7\n1 0 obj\n<<>>\nendobj\ntrailer\n<</Root 1 0 R>>\n%%EOF', 'a.pdf'))).rejects.toThrow()
  })
})
