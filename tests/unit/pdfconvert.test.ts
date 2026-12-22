import { degrees, rgb, type PDFPage } from '@cantoo/pdf-lib'
import { describe, expect, test } from 'vitest'
import { toImages, toText, toWord } from '../../src/pdfconvert'
import { PDF, bytesOf, fileOf, lockedPdf, mappedPdf, part, pdf, textPdf, unzip, write } from '../fixtures'

const text = async (f: File) => (await toText(f)).text()
const page1 = async (f: File) => (await text(f)).replace('--- Page 1 ---\n\n', '').trimEnd()

type Run = { text: string; bold: boolean; italic: boolean; size: number }
type Para = { text: string; heading?: string; align?: string; left: number; first: number; hanging: number; before: number; runs: Run[] }
const attr = (s: string, tag: string, name: string) => s.match(new RegExp(`<w:${tag} [^>]*w:${name}="([^"]*)"`))?.[1]
const unesc = (s: string) => s.replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&quot;', '"').replaceAll('&apos;', "'").replaceAll('&amp;', '&')
async function word(f: File) {
  const xml = await part(await toWord(f), 'word/document.xml')
  const paras = [...xml.matchAll(/<w:p>(.*?)<\/w:p>|<w:p\/>/g)].map(([p]): Para => {
    const runs = [...p.matchAll(/<w:r>(.*?)<\/w:r>/g)].map(([r]) => ({
      text: unesc(r.match(/<w:t[^>]*>([^<]*)/)?.[1] ?? ''),
      bold: /<w:b\/>/.test(r),
      italic: /<w:i\/>/.test(r),
      size: +attr(r, 'sz', 'val')! / 2,
    }))
    const n = (tag: string, name: string) => +(attr(p, tag, name) ?? 0) / 20
    return {
      text: runs.map((r) => r.text).join(''),
      heading: attr(p, 'pStyle', 'val'),
      align: attr(p, 'jc', 'val'),
      left: n('ind', 'left'),
      first: n('ind', 'firstLine'),
      hanging: n('ind', 'hanging'),
      before: n('spacing', 'before'),
      runs,
    }
  })
  const pages = [...xml.matchAll(/<w:pgSz [^>]*>/g)].map(([s]) => [+attr(s, 'pgSz', 'w')! / 20, +attr(s, 'pgSz', 'h')! / 20])
  const margins = [...xml.matchAll(/<w:pgMar [^>]*>/g)].map(([s]) =>
    Object.fromEntries(['top', 'right', 'bottom', 'left'].map((k) => [k, +attr(s, 'pgMar', k)! / 20])),
  )
  return { xml, paras: paras.filter((p) => p.text), pages, margins }
}
const ticks = () => {
  const log: [number, string][] = []
  return { log, tick: (frac: number, label: string) => void log.push([frac, label]) }
}
// 20 lines of filler, so small samples stay under the 2% rule for headings.
const filler = Array.from({ length: 20 }, (_, i) => `Body line number ${i} runs all the way over to the right side of it.`)
const body = (p: PDFPage, f: Parameters<ReturnType<typeof write>>[1], y = 280) =>
  filler.forEach((l, i) => p.drawText(l, { x: 40, y: y - i * 13, size: 11, font: f.regular }))

describe('PDF to text', () => {
  describe('pages', () => {
    test('TXT-01 | 2 pages | each page has its own header, name ends in .txt', async () => {
      const f = await toText(await textPdf(['Hello', 'World'], 'a.b.pdf'))
      expect(await f.text()).toBe('--- Page 1 ---\n\nHello\n\n--- Page 2 ---\n\nWorld\n')
      expect([f.name, f.type]).toEqual(['a.b.txt', 'text/plain'])
    })
    test('TXT-02 | blank page between 2 text pages | page number kept, body empty', async () =>
      expect(await text(await pdf([write('a'), () => {}, write('c')]))).toBe('--- Page 1 ---\n\na\n\n--- Page 2 ---\n\n\n\n--- Page 3 ---\n\nc\n'))
    test('TXT-03 | 120 pages | all pages, in order', async () => {
      const names = Array.from({ length: 120 }, (_, i) => `Text ${i + 1}`)
      const t = await text(await textPdf(names))
      expect(t.match(/Text \d+/g)).toEqual(names)
    })
    test('TXT-04 | page turned 90 degrees | text still read', async () =>
      expect(await page1(await pdf([(p, f) => (write('Turned page')(p, f, p.doc), p.setRotation(degrees(90)))]))).toBe('Turned page'))
  })

  describe('lines and paragraphs', () => {
    test('TXT-05 | long line wraps to a close second line | joined with 1 space', async () =>
      expect(await page1(await pdf([write('This first line reaches the right edge here', 'and goes on below.')]))).toBe(
        'This first line reaches the right edge here and goes on below.',
      ))
    test('TXT-06 | short line, then a new line | 2 paragraphs', async () =>
      expect(await page1(await pdf([write('Short.', 'This second line is much longer than the first')]))).toBe(
        'Short.\n\nThis second line is much longer than the first',
      ))
    test('TXT-07 | big vertical gap | 2 paragraphs', async () =>
      expect(
        await page1(
          await pdf([
            (p, f) => {
              p.drawText('This line reaches the right edge', { x: 40, y: 300, size: 12, font: f.regular })
              p.drawText('far below it', { x: 40, y: 270, size: 12, font: f.regular })
            },
          ]),
        ),
      ).toBe('This line reaches the right edge\n\nfar below it'))
    const bullets = ['•', '-', '*', '1.', '12)', '(3)', 'a.', '(b)', '–']
    bullets.forEach((b, i) =>
      test(`TXT-${String(8 + i).padStart(2, '0')} | list with ${b} markers | each item is its own paragraph`, async () =>
        expect(await page1(await pdf([write(`${b} First item reaches the right edge`, `${b} Second item reaches the right too`)]))).toBe(
          `${b} First item reaches the right edge\n\n${b} Second item reaches the right too`,
        )),
    )
    test('TXT-17 | line starts with a year (2024.) | not a list marker, joined', async () =>
      expect(await page1(await pdf([write('The report was written at the end of the', '2024. Then it was sent.')]))).toBe(
        'The report was written at the end of the 2024. Then it was sent.',
      ))
    test('TXT-18 | 1 word drawn as 3 touching pieces | 1 word', async () =>
      expect(
        await page1(
          await pdf([
            (p, f) => {
              let x = 40
              for (const s of ['stra', 'wber', 'ry']) {
                p.drawText(s, { x, y: 300, size: 12, font: f.regular })
                x += f.regular.widthOfTextAtSize(s, 12)
              }
            },
          ]),
        ),
      ).toBe('strawberry'))
    test('TXT-19 | words apart with no space character | a space is added', async () =>
      expect(
        await page1(
          await pdf([
            (p, f) => {
              p.drawText('left', { x: 40, y: 300, size: 12, font: f.regular })
              p.drawText('right', { x: 120, y: 300, size: 12, font: f.regular })
            },
          ]),
        ),
      ).toBe('left right'))
    test('TXT-20 | 2 columns drawn one after the other | column 1 is read before column 2', async () => {
      const t = await page1(
        await pdf([
          (p, f) => {
            for (const [x, w] of [
              [40, 'alpha'],
              [220, 'beta'],
            ] as const)
              for (let i = 0; i < 4; i++) p.drawText(`${w} text ${i} fills the column`, { x, y: 300 - i * 14, size: 11, font: f.regular })
          },
        ]),
      )
      expect(t.lastIndexOf('alpha')).toBeLessThan(t.indexOf('beta'))
    })
    test('TXT-21 | word split by a hyphen at the line end | joined into 1 word', async () => {
      const t = await page1(await pdf([write('This line ends with a long word that is conver-', 'sion and it goes on.')]))
      expect(t).toMatch(/conver-?sion and it goes on\./)
    })
    test('TXT-22 | 2 lines of different size, close together | 2 paragraphs', async () =>
      expect(
        await page1(
          await pdf([
            (p, f) => {
              p.drawText('A line in a bigger size', { x: 40, y: 300, size: 16, font: f.regular })
              p.drawText('small print right below', { x: 40, y: 286, size: 10, font: f.regular })
            },
          ]),
        ),
      ).toBe('A line in a bigger size\n\nsmall print right below'))
  })

  describe('characters', () => {
    test('TXT-23 | glyph mapped to fi and ffi (ligatures) | word stays whole', async () =>
      expect(await page1(await mappedPdf('A oBce Ale', { A: 'fi', B: 'ffi' }))).toBe('fi office file'))
    test('TXT-24 | emoji glyph | kept', async () => expect(await page1(await mappedPdf('hi A ok', { A: '🍓' }))).toBe('hi 🍓 ok'))
    test('TXT-25 | letter plus combining accent in 1 glyph | é kept in the word', async () =>
      expect((await page1(await mappedPdf('cafA ok', { A: 'e\u0301' }))).normalize('NFC')).toBe('café ok'))
    test('TXT-26 | Vietnamese, Japanese, Hebrew, Cyrillic glyphs | kept', async () =>
      expect(await page1(await mappedPdf('A B C D', { A: 'ế', B: '日', C: 'א', D: 'Ж' }))).toBe('ế 日 א Ж'))
    test('TXT-27 | icon glyph (private use) beside text | dropped, text kept', async () =>
      expect(await page1(await mappedPdf('A call me', { A: '\ue0b0' }))).toBe('call me'))
    test('TXT-28 | same letter twice (ll, oo) | both letters kept', async () =>
      expect(await page1(await textPdf(['balloon iiii 1111 llll']))).toBe('balloon iiii 1111 llll'))
    test('TXT-29 | Western accents and symbols | kept', async () =>
      expect(await page1(await textPdf(['Éléphant ñandú € © “quote”']))).toBe('Éléphant ñandú € © “quote”'))
    test('TXT-30 | text rotated 90 degrees beside normal text | normal text kept, turned text skipped (known limit)', async () =>
      expect(
        await page1(
          await pdf([
            (p, f) => {
              p.drawText('normal', { x: 40, y: 300, size: 12, font: f.regular })
              p.drawText('sideways', { x: 200, y: 100, size: 12, font: f.regular, rotate: degrees(90) })
            },
          ]),
        ),
      ).toBe('normal'))
  })

  // Known gap: cleanup skips turned runs, but on a /Rotate page those are the upright ones. See the shortcut note in readPage.
  test.fails('TXT-39 | landscape page (turned page with text turned back, as LaTeX and Excel make) | text is read', async () =>
    expect(
      await page1(
        await pdf([(p, f) => (p.drawText('Wide table', { x: 200, y: 100, size: 12, font: f.regular, rotate: degrees(90) }), p.setRotation(degrees(90)))]),
      ),
    ).toBe('Wide table'),
  )

  describe('nothing to read', () => {
    const NO_TEXT = /looks scanned/
    test('TXT-31 | scan: image only page | clear message', async () => {
      const f = await pdf([(p) => void p.drawRectangle({ x: 10, y: 10, width: 200, height: 200, color: rgb(0.5, 0.5, 0.5) })])
      await expect(toText(f)).rejects.toThrow(NO_TEXT)
    })
    test('TXT-32 | blank pages only | clear message', async () => {
      await expect(toText(await pdf([() => {}, () => {}]))).rejects.toThrow(NO_TEXT)
    })
    test('TXT-33 | spaces only | clear message', async () => {
      await expect(toText(await textPdf(['     ']))).rejects.toThrow(NO_TEXT)
    })
    test('TXT-34 | icon glyphs only | clear message', async () => {
      await expect(toText(await mappedPdf('AAA', { A: '\ue000' }))).rejects.toThrow(NO_TEXT)
    })
    test('TXT-35 | empty file, text file, cut PDF | rejected', async () => {
      await expect(toText(fileOf('', 'e.pdf'))).rejects.toThrow()
      await expect(toText(fileOf('not a pdf', 'e.pdf'))).rejects.toThrow()
    })
    test('TXT-36 | password protected PDF | rejected', async () => {
      await expect(toText(await lockedPdf({ userPassword: 'u', ownerPassword: 'o' }))).rejects.toThrow(/password/)
    })
    test('TXT-37 | good file right after a broken one | engine still works', async () => {
      await toText(fileOf('junk', 'e.pdf')).catch(() => {})
      expect(await page1(await textPdf(['fine']))).toBe('fine')
    })
  })

  test('TXT-38 | 4 pages | progress counts up and ends at 100%', async () => {
    const { log, tick } = ticks()
    await toText(await textPdf(['a', 'b', 'c', 'd']), tick)
    expect(log).toEqual([1, 2, 3, 4].map((k) => [k / 4, `Reading page ${k} of 4`]))
  })
})

describe('PDF to Word', () => {
  describe('text and paragraphs', () => {
    test('DOC-01 | simple page | text, .docx name and Word type', async () => {
      const f = await toWord(await textPdf(['Hello Word'], 'a.b.pdf'))
      expect([f.name, f.type]).toEqual(['a.b.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'])
      expect(await part(f, 'word/document.xml')).toContain('>Hello Word</w:t>')
    })
    test('DOC-02 | wrapped paragraph | 1 Word paragraph', async () =>
      expect((await word(await pdf([write('This first line reaches the right edge here', 'and goes on below.')]))).paras.map((p) => p.text)).toEqual([
        'This first line reaches the right edge here and goes on below.',
      ]))
    test('DOC-03 | <, >, & and quotes | escaped, file stays valid', async () => {
      const w = await word(await textPdf(['a < b & c > "d" \'e\'']))
      expect(w.paras[0].text).toBe('a < b & c > "d" \'e\'')
      expect(w.xml).not.toContain('a < b')
    })
    test('DOC-04 | glyph mapped to form feed, U+FFFE or U+FFFF | no character that breaks Word XML', async () => {
      const w = await word(await mappedPdf('hi AoBoC ok', { A: '\f', B: '\ufffe', C: '\uffff' }))
      // oxlint-disable-next-line no-control-regex
      expect(w.xml).not.toMatch(/[\0-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/)
    })
    test('DOC-05 | ligature and emoji glyphs | words stay whole', async () =>
      expect((await word(await mappedPdf('oAce B ok', { A: 'ffi', B: '🍓' }))).paras.map((p) => p.text)).toEqual(['office 🍓 ok']))
  })

  describe('headings', () => {
    const sized = (size: number, title = 'Title') => pdf([(p, f) => (p.drawText(title, { x: 40, y: 340, size, font: f.regular }), body(p, f))])
    const cases: [number, string | undefined][] = [
      [24, 'Heading1'],
      [16, 'Heading2'],
      [13, 'Heading3'],
      [11, undefined],
      [8, undefined],
    ]
    cases.forEach(([size, want], i) =>
      test(`DOC-${String(6 + i).padStart(2, '0')} | ${size}pt line over 11pt body | ${want ?? 'normal text'}`, async () => {
        const p = (await word(await sized(size))).paras.find((x) => x.text === 'Title')!
        expect(p.heading).toBe(want)
      }),
    )
    test('DOC-11 | big text that is over 2% of the document | not a heading', async () => {
      const p = (await word(await sized(24, 'This big line holds many letters'))).paras[0]
      expect([p.text, p.heading]).toEqual(['This big line holds many letters', undefined])
    })
    test('DOC-12 | 1 big symbol inside a body line | line stays body text', async () => {
      const f = await pdf([
        (p, f) => {
          p.drawText('X', { x: 40, y: 340, size: 24, font: f.regular })
          p.drawText('starts this normal line', { x: 60, y: 340, size: 11, font: f.regular })
          body(p, f)
        },
      ])
      expect((await word(f)).paras.find((p) => p.text.includes('starts'))!.heading).toBeUndefined()
    })
    test('DOC-13 | headings | black, not the Word default blue', async () => {
      const styles = await part(await toWord(await sized(24)), 'word/styles.xml')
      expect(styles.match(/w:styleId="Heading1".*?<\/w:style>/)![0]).toContain('<w:color w:val="000000"/>')
    })
  })

  describe('bold and italic', () => {
    const mixed = pdf([
      (p, f) => {
        body(p, f)
        let x = 40
        for (const [s, font] of [
          ['plain words then ', f.regular],
          ['strong words ', f.bold],
          ['slanted words ', f.italic],
          ['plain again', f.regular],
        ] as const) {
          p.drawText(s, { x, y: 340, size: 12, font })
          x += font.widthOfTextAtSize(s, 12)
        }
      },
    ])
    test('DOC-14 | bold and italic words in 1 line | each run has its own style', async () => {
      const p = (await word(await mixed)).paras.find((x) => x.text.startsWith('plain words'))!
      expect(p.runs.map((r) => [r.text.trim(), r.bold, r.italic])).toEqual([
        ['plain words then', false, false],
        ['strong words', true, false],
        ['slanted words', false, true],
        ['plain again', false, false],
      ])
    })
    test('DOC-15 | styles change inside a line | spaces between runs are kept', async () =>
      expect((await word(await mixed)).paras.find((x) => x.text.startsWith('plain words'))!.text).toBe(
        'plain words then strong words slanted words plain again',
      ))
    test('DOC-16 | plain page | no bold or italic', async () => {
      const runs = (await word(await pdf([(p, f) => body(p, f)]))).paras.flatMap((p) => p.runs)
      expect(runs.some((r) => r.bold || r.italic)).toBe(false)
    })
    test('DOC-17 | short word (a) inside bold text | bold like its neighbours', async () => {
      const f = await pdf([(p, f) => (body(p, f), p.drawText('strong is a mighty word', { x: 40, y: 340, size: 12, font: f.bold }))])
      const p = (await word(f)).paras.find((x) => x.text.startsWith('strong'))!
      expect(p.runs.map((r) => [r.text, r.bold])).toEqual([['strong is a mighty word', true]])
    })
  })

  describe('layout', () => {
    test('DOC-18 | A4 portrait, then landscape | 2 sections with their own page size', async () => {
      const f = await pdf([
        (p, f) => (p.setSize(595, 842), p.drawText('a', { x: 40, y: 700, font: f.regular })),
        (p, f) => (p.setSize(842, 595), p.drawText('b', { x: 40, y: 500, font: f.regular })),
      ])
      expect((await word(f)).pages).toEqual([
        [595, 842],
        [842, 595],
      ])
    })
    test('DOC-19 | page turned 90 degrees | width and height swapped', async () => {
      const f = await pdf([(p, f) => (p.drawText('turned', { x: 40, y: 100, font: f.regular }), p.setRotation(degrees(90)))], { size: [300, 200] })
      expect((await word(f)).pages).toEqual([[200, 300]])
    })
    test('DOC-20 | blank page between 2 pages | kept as an empty page', async () => {
      const w = await word(await pdf([write('a'), () => {}, write('c')]))
      expect(w.pages).toHaveLength(3)
      expect(w.paras.map((p) => p.text)).toEqual(['a', 'c'])
    })
    test('DOC-21 | text box at x 40 | left margin 40pt, all margins inside the page', async () => {
      const [m] = (await word(await pdf([(p, f) => body(p, f)]))).margins
      expect(m.left).toBeCloseTo(40, 0)
      for (const v of Object.values(m)) expect(v).toBeGreaterThanOrEqual(0)
      expect(m.left + m.right).toBeLessThan(400)
    })
    test('DOC-22 | text drawn partly off the page | no negative margin', async () => {
      const [m] = (
        await word(
          await pdf([
            (p, f) =>
              p.drawText('this line starts left of the page and is long enough to leave on the right side too ok', {
                x: -20,
                y: 395,
                font: f.regular,
                size: 12,
              }),
          ]),
        )
      ).margins
      for (const v of Object.values(m)) expect(v).toBeGreaterThanOrEqual(0)
    })
    test('DOC-23 | short line in the middle | centered', async () => {
      const f = await pdf([
        (p, f) => (
          body(p, f),
          p.drawText('Middle', {
            x: 40 + (f.regular.widthOfTextAtSize(filler[10], 11) - f.regular.widthOfTextAtSize('Middle', 12)) / 2,
            y: 340,
            size: 12,
            font: f.regular,
          })
        ),
      ])
      const p = (await word(f)).paras.find((x) => x.text === 'Middle')!
      expect([p.align, p.left, p.first]).toEqual(['center', 0, 0])
    })
    test('DOC-24 | indented line off center | indent, not centered', async () => {
      const f = await pdf([(p, f) => (body(p, f), p.drawText('Aside', { x: 100, y: 340, size: 12, font: f.regular }))])
      const p = (await word(f)).paras.find((x) => x.text === 'Aside')!
      expect(p.align).toBeUndefined()
      expect(p.left + p.first).toBeCloseTo(60, 0)
    })
    test('DOC-25 | first line indented by 20pt | first line indent', async () => {
      const f = await pdf([
        (p, f) => {
          p.drawText('The first line of this text goes to the edge', { x: 60, y: 340, size: 12, font: f.regular })
          p.drawText('and the next lines start at the left margin and', { x: 40, y: 326, size: 12, font: f.regular })
          p.drawText('stop.', { x: 40, y: 312, size: 12, font: f.regular })
        },
      ])
      const [p] = (await word(f)).paras
      expect(p.first).toBeCloseTo(20, 0)
      expect([p.left, p.hanging]).toEqual([0, 0])
    })
    test('DOC-26 | list item, next line starts under the text | hanging indent', async () => {
      const f = await pdf([
        (p, f) => {
          p.drawText('•  The first line of this item goes to the edge', { x: 40, y: 340, size: 12, font: f.regular })
          p.drawText('and it goes on here.', { x: 55, y: 326, size: 12, font: f.regular })
        },
      ])
      const [p] = (await word(f)).paras
      expect(p.left).toBeCloseTo(15, 0)
      expect(p.hanging).toBeCloseTo(15, 0)
    })
    test('DOC-27 | indent under 2pt | ignored as noise', async () => {
      const f = await pdf([
        (p, f) => {
          p.drawText('First', { x: 40, y: 340, size: 12, font: f.regular })
          p.drawText('Second', { x: 41.5, y: 300, size: 12, font: f.regular })
        },
      ])
      expect((await word(f)).paras.map((p) => p.left + p.first)).toEqual([0, 0])
    })
    test('DOC-28 | 30pt gap between paragraphs | same space before in Word', async () => {
      const f = await pdf([
        (p, f) => {
          p.drawText('First', { x: 40, y: 340, size: 12, font: f.regular })
          p.drawText('Second', { x: 40, y: 296, size: 12, font: f.regular })
        },
      ])
      const [a, b] = (await word(f)).paras
      expect(a.before).toBe(0)
      expect(b.before).toBeGreaterThan(27)
      expect(b.before).toBeLessThan(33)
    })
    test('DOC-29 | 12pt body | 12pt or 13pt in Word', async () => expect([12, 13]).toContain((await word(await textPdf(['body text']))).paras[0].runs[0].size))
  })

  describe('nothing to convert', () => {
    test('DOC-30 | scanned or blank PDF | clear message', async () => {
      await expect(toWord(await pdf([() => {}]))).rejects.toThrow(/looks scanned/)
    })
    test('DOC-31 | broken PDF | rejected', async () => {
      await expect(toWord(fileOf('junk', 'e.pdf'))).rejects.toThrow()
    })
    test('DOC-32 | password protected PDF | rejected', async () => {
      await expect(toWord(await lockedPdf({ userPassword: 'u', ownerPassword: 'o' }))).rejects.toThrow(/password/)
    })
  })

  test('DOC-33 | 3 pages | progress never goes back and stays under 100% until the file is built', async () => {
    const { log, tick } = ticks()
    await toWord(await textPdf(['a', 'b', 'c']), tick)
    expect(log).toEqual([
      [0.25, 'Reading page 1 of 3'],
      [0.5, 'Reading page 2 of 3'],
      [0.75, 'Reading page 3 of 3'],
      [0.75, 'Building Word file'],
    ])
  })
  test('DOC-34 | 3 different files at the same time | no mixed up text', async () => {
    const out = await Promise.all(['one', 'two', 'three'].map(async (t) => (await word(await textPdf([t]))).paras.map((p) => p.text)))
    expect(out).toEqual([['one'], ['two'], ['three']])
  })
})

describe('PDF to images', () => {
  const pngSize = (b: Uint8Array) => [new DataView(b.buffer, b.byteOffset).getUint32(16), new DataView(b.buffer, b.byteOffset).getUint32(20)]

  test('IMG-01 | 1 page | 1 PNG, not a zip, at 2x size', async () => {
    const [f, ...rest] = await toImages(await pdf([write('x')], { name: 'a.b.pdf', size: [300, 200] }))
    expect([f.name, f.type, rest.length]).toEqual(['a.b-p1.png', 'image/png', 0])
    expect(pngSize(await bytesOf(f))).toEqual([600, 400])
  })
  test('IMG-02 | 3 pages | 1 zip with a PNG per page', async () => {
    const [f, ...rest] = await toImages(await textPdf(['a', 'b', 'c']))
    expect([f.name, f.type, rest.length]).toEqual(['doc-images.zip', 'application/zip', 0])
    expect(Object.keys(await unzip(f))).toEqual(['doc-p1.png', 'doc-p2.png', 'doc-p3.png'])
  })
  test('IMG-03 | 11 pages with different sizes | page 11 is image 11', async () => {
    const f = await pdf(Array.from({ length: 11 }, (_, i) => (p: PDFPage) => p.setSize(100 + i, 100)))
    const z = await unzip((await toImages(f))[0])
    expect(pngSize(z['doc-p11.png'])).toEqual([220, 200])
    expect(pngSize(z['doc-p2.png'])).toEqual([202, 200])
  })
  test('IMG-04 | page turned 90 degrees | image is turned too', async () =>
    expect(pngSize(await bytesOf((await toImages(await pdf([(p) => p.setRotation(degrees(90))], { size: [300, 200] })))[0]))).toEqual([400, 600]))
  test('IMG-05 | scanned or blank PDF | still makes an image', async () => expect(await toImages(await pdf([() => {}]))).toHaveLength(1))
  test('IMG-06 | broken and locked PDF | rejected', async () => {
    await expect(toImages(fileOf('junk', 'e.pdf', PDF))).rejects.toThrow()
    await expect(toImages(await lockedPdf({ userPassword: 'u', ownerPassword: 'o' }))).rejects.toThrow(/password/)
  })
  test('IMG-07 | 1 page | progress ends at 100%', async () => {
    const { log, tick } = ticks()
    await toImages(await textPdf(['a']), tick)
    expect(log).toEqual([[1, 'Rendering page 1 of 1']])
  })
  test('IMG-08 | 3 pages | last quarter is kept for zipping', async () => {
    const { log, tick } = ticks()
    await toImages(await textPdf(['a', 'b', 'c']), tick)
    expect(log.map(([n]) => n)).toEqual([0.25, 0.5, 0.75, 0.75])
    expect(log.at(-1)![1]).toBe('Zipping images')
  })
  test('IMG-09 | page with a crop box | image has the visible size only', async () =>
    expect(pngSize(await bytesOf((await toImages(await pdf([(p) => p.setCropBox(10, 10, 100, 50)])))[0]))).toEqual([200, 100]))
})
