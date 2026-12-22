import * as docx from 'docx'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import type { Kind } from '../../src/kind'
import { viewers, warmEngine } from '../../src/viewers'
import { table } from '../../src/viewers/table'
import { toText } from '../../src/pdfconvert'
import { fileOf, lockedPdf, pdf, png, rawXlsx, textPdf, write } from '../fixtures'
import { pptx } from './pptx'

let el: HTMLElement
let close: void | (() => void)
beforeEach(() => {
  el = document.body.appendChild(Object.assign(document.createElement('main'), { style: 'width:900px;height:600px' }))
  close = undefined
})
afterEach(() => {
  close?.()
  el.remove()
  vi.restoreAllMocks()
})
const show = async (kind: Kind, f: File) => {
  const m = await viewers[kind]()
  close = await m.default(el, f)
  return m
}
const button = (name: string) => [...el.querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') ?? b.textContent)?.trim() === name)!
const saved = () => {
  const got: File[] = []
  const make = URL.createObjectURL.bind(URL)
  vi.spyOn(URL, 'createObjectURL').mockImplementation((b) => (b instanceof File && got.push(b), make(b)))
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  return got
}

describe('File viewers', () => {
  describe('table', () => {
    const cells = (t: HTMLElement) => [...t.querySelectorAll('tr')].map((r) => [...r.querySelectorAll('td')].map((c) => c.textContent))
    test('VIW-01 | text, number, false, date, empty | readable text', () =>
      expect(cells(table([['a', 1, false, new Date(0), null, undefined, 0]]))).toEqual([['a', '1', 'false', '1970-01-01T00:00:00.000Z', '', '', '0']]))
    test('VIW-02 | cell with HTML | shown as text', () => {
      const t = table([['<img src=x onerror=alert(1)>']])
      expect([t.querySelector('img'), t.querySelector('td')!.textContent]).toEqual([null, '<img src=x onerror=alert(1)>'])
    })
    test('VIW-03 | rows at the limit and 1 over | note only when cut', () => {
      expect(table([[1], [2]], 2).querySelector('caption')).toBeNull()
      const t = table([[1], [2], [3]], 2)
      expect([t.querySelectorAll('tr').length, t.querySelector('caption')!.textContent]).toEqual([2, 'First 2 of 3 rows'])
    })
    test('VIW-04 | no rows | empty table', () => expect(cells(table([]))).toEqual([]))
  })

  describe('text, CSV, Markdown, Office', () => {
    test('VIW-05 | text file with HTML | shown as is, can print', async () => {
      const m = await show('text', fileOf('<b>x</b>\n 🍓', 'a.txt'))
      expect([el.querySelector('pre')!.textContent, m.printable]).toEqual(['<b>x</b>\n 🍓', true])
    })
    test('VIW-06 | CSV with quotes and a blank line | table', async () => {
      await show('csv', fileOf('a,"b,c"\n\n1,2', 'a.csv'))
      expect([...el.querySelectorAll('td')].map((c) => c.textContent)).toEqual(['a', 'b,c', '1', '2'])
    })
    test('VIW-07 | CSV with leading zeros | shown as typed', async () => {
      await show('csv', fileOf('007', 'a.csv'))
      expect(el.querySelector('td')!.textContent).toBe('007')
    })
    test('VIW-08 | Markdown with raw HTML and a javascript: link | no code in the page', async () => {
      await show('md', fileOf('# Hi\n\n<img src=x onerror=alert(1)> [x](javascript:alert(1))', 'a.md'))
      expect([el.querySelector('h1')!.textContent, el.querySelector('img, a')]).toEqual(['Hi', null])
    })
    test('VIW-09 | Excel with 2 sheets | title and table for each', async () => {
      await show('xlsx', rawXlsx({ One: '<row r="1"><c r="A1"><v>1</v></c></row>', Two: '<row r="1"><c r="A1"><v>2</v></c></row>' }))
      expect([[...el.querySelectorAll('h2')].map((h) => h.textContent), [...el.querySelectorAll('td')].map((c) => c.textContent)]).toEqual([
        ['One', 'Two'],
        ['1', '2'],
      ])
    })
    test('VIW-10 | Word file | text is shown, can print', async () => {
      const d = new docx.Document({ sections: [{ children: [new docx.Paragraph('Xin chào 🍓')] }] })
      const m = await show('docx', new File([await docx.Packer.toBlob(d)], 'a.docx'))
      expect(el.textContent).toContain('Xin chào 🍓')
      expect(m.printable).toBe(true)
    })
    test('VIW-11 | PowerPoint with 2 slides | first slide is shown, closing cleans up', async () => {
      const m = await show('pptx', fileOf(pptx(['Slide one', 'Slide two']), 'a.pptx'))
      await vi.waitFor(() => expect(el.textContent).toContain('Slide one'), 5000)
      expect(m.printable).toBeFalsy()
      expect(() => close!()).not.toThrow()
      close = undefined
    })
    for (const [i, k] of (['docx', 'xlsx', 'pptx'] as const).entries())
      test(`VIW-${12 + i} | broken .${k} | rejected, so the app can show why`, async () => {
        await expect(show(k, fileOf('junk', `a.${k}`))).rejects.toThrow()
      })
  })

  describe('image viewer', () => {
    const image = async () => {
      await show('image', fileOf(png(40, 20), 'pic.v1.png', 'image/png'))
      await vi.waitFor(() => expect(el.querySelector('figcaption')!.textContent).toContain('40 × 20 px'))
      return { width: el.querySelector<HTMLInputElement>('input[type=number]')!, go: el.querySelector<HTMLButtonElement>('button[type=submit]')! }
    }
    const type = async (i: HTMLInputElement, v: string) => {
      i.value = v
      i.dispatchEvent(new Event('input', { bubbles: true }))
      await new Promise((r) => setTimeout(r))
    }
    const pick = async (f: string) => {
      el.querySelector<HTMLInputElement>(`input[value=${f}]`)!.click()
      await new Promise((r) => setTimeout(r))
    }
    test('VIW-15 | PNG 40x20 opened | own size and format preselected', async () => {
      const { width } = await image()
      expect([width.value, el.querySelector<HTMLInputElement>('input[type=radio]:checked')!.value]).toEqual(['40', 'png'])
    })
    test('VIW-16 | width 10 typed | shows height 5, saves 10x5', async () => {
      const { width, go } = await image()
      const got = saved()
      await type(width, '10')
      expect(el.querySelector('.hint')!.textContent).toContain('Height 5 px')
      go.click()
      await vi.waitFor(() => expect(got).toHaveLength(1))
      const b = await createImageBitmap(got[0])
      expect([got[0].name, b.width, b.height]).toEqual(['pic.v1.png', 10, 5])
    })
    test('VIW-17 | JPEG picked | quality slider appears, saves .jpg', async () => {
      const { go } = await image()
      expect(el.querySelector('input[type=range]')).toBeNull()
      const got = saved()
      await pick('jpeg')
      expect(el.querySelector('input[type=range]')).not.toBeNull()
      go.click()
      await vi.waitFor(() => expect(got.map((f) => f.name)).toEqual(['pic.v1.jpg']))
    })
    for (const [i, v] of ['0', '-5', '1.5', '', '16385'].entries())
      test(`VIW-${18 + i} | width "${v}" | download is off`, async () => {
        const { width, go } = await image()
        await type(width, v)
        expect(go.disabled).toBe(true)
      })
    test('VIW-23 | width 16384, the largest allowed | download is on', async () => {
      const { width, go } = await image()
      await type(width, '16384')
      expect(go.disabled).toBe(false)
    })
    test('VIW-24 | broken image | download stays off', async () => {
      await show('image', fileOf('junk', 'a.png', 'image/png'))
      await new Promise((r) => setTimeout(r, 200))
      expect(el.querySelector<HTMLButtonElement>('button[type=submit]')!.disabled).toBe(true)
    })
  })

  describe('PDF viewer and page tools', () => {
    const open = async (f: File) => {
      await show('pdf', f)
      await vi.waitFor(() => expect(el.querySelector('[role=toolbar]')).not.toBeNull(), 15_000)
    }
    const pages = () =>
      el
        .querySelector('[role=toolbar]')!
        .textContent!.match(/p (\d+)\/(\d+)/)!
        .slice(1)
        .join('/')
    const save = async () => {
      const got = saved()
      button('Save').click()
      await vi.waitFor(() => expect(got).toHaveLength(1), 10_000)
      return got[0]
    }
    const texts = async (f: File) =>
      (await (await toText(f)).text())
        .split(/--- Page \d+ ---/)
        .slice(1)
        .map((t) => t.trim())
    test('VIW-25 | 3 page PDF | opens on page 1 of 3', async () => {
      await open(await textPdf(['One', 'Two', 'Three']))
      expect(pages()).toBe('1/3')
    })
    test('VIW-26 | saved with no change | name ends in -edited, same text', async () => {
      await open(await textPdf(['One', 'Two'], 'a.b.pdf'))
      const f = await save()
      expect([f.name, await texts(f)]).toEqual(['a.b-edited.pdf', ['One', 'Two']])
    })
    test('VIW-27 | page 1 deleted | saved file has the other pages, undo brings it back', async () => {
      await open(await textPdf(['One', 'Two', 'Three']))
      button('✕ Delete').click()
      await vi.waitFor(() => expect(pages()).toMatch(/\/2$/))
      expect(await texts(await save())).toEqual(['Two', 'Three'])
      button('Undo').click()
      await vi.waitFor(() => expect(pages()).toMatch(/\/3$/))
    })
    test('VIW-28 | page 1 moved down | saved in the new order', async () => {
      await open(await textPdf(['One', 'Two']))
      expect(button('Move page up').disabled).toBe(true)
      button('Move page down').click()
      await vi.waitFor(() => expect(button('Undo').disabled).toBe(false))
      expect(await texts(await save())).toEqual(['Two', 'One'])
    })
    test('VIW-29 | page rotated | saved page is turned 90 degrees', async () => {
      const { PDFDocument } = await import('@cantoo/pdf-lib')
      await open(await textPdf(['One']))
      button('↻ Rotate').click()
      await vi.waitFor(() => expect(button('Undo').disabled).toBe(false))
      expect((await PDFDocument.load(await (await save()).arrayBuffer())).getPage(0).getRotation().angle).toBe(90)
    })
    test('VIW-30 | PDF with 1 page | delete is off', async () => {
      await open(await textPdf(['One']))
      expect(button('✕ Delete').disabled).toBe(true)
    })
    test('VIW-31 | broken PDF | says it cannot open', async () => {
      await show('pdf', fileOf('junk', 'a.pdf'))
      await vi.waitFor(() => expect(el.textContent).toContain('Cannot open PDF'), 15_000)
    })
    test('VIW-32 | password protected PDF | says the file is locked, does not wait forever', async () => {
      await show('pdf', await lockedPdf({ userPassword: 'u', ownerPassword: 'o' }))
      await vi.waitFor(() => expect(el.innerText).toMatch(/password|locked|protected|cannot open/i), 5000)
    })
    test('VIW-33 | closed while still loading | no error', async () => {
      await show('pdf', await pdf([write('x')]))
      expect(() => close!()).not.toThrow()
      close = undefined
    })
  })

  test('VIW-34 | engine warm up asked twice | starts once', async () => {
    expect(warmEngine()).toBe(warmEngine())
    await warmEngine()
  })
})
