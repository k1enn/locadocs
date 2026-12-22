import * as docx from 'docx'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { toText } from '../../src/pdfconvert'
import { fileOf, rawXlsx, run } from '../fixtures'
import { pptx } from './pptx'

// The 80 MB engine is not in git. Without `npm run fetch-lo` these tests are skipped, so CI stays light.
const engine = Object.keys(import.meta.glob('../../src/lo.manifest.json')).length > 0
const word = async (text: string, name = 'a.b.docx') =>
  new File([await docx.Packer.toBlob(new docx.Document({ sections: [{ children: [new docx.Paragraph(text)] }] }))], name)
const pages = async (f: File) =>
  (await (await toText(f)).text())
    .split(/--- Page \d+ ---/)
    .slice(1)
    .map((t) => t.trim())
const frames = () => document.querySelectorAll('iframe[src="/lo/frame.html"]').length
afterEach(() => void vi.restoreAllMocks())

// In order: the first tests need an engine that has not started yet.
describe.skipIf(!engine)('Office to exact PDF (LibreOffice)', () => {
  describe('download', () => {
    test('EXA-01 | user says no to the download | nothing made, engine not started', async () => {
      const ask = vi.spyOn(window, 'confirm').mockReturnValue(false)
      expect(await run('word-pdf', [await word('a'), await word('b')])).toEqual([])
      expect(ask).toHaveBeenCalledTimes(1)
      expect(ask.mock.calls[0][0]).toMatch(/downloads \d+ MB once/)
      expect(frames()).toBe(0)
    })
    test('EXA-02 | download fails with 404 | clear message', async () => {
      vi.spyOn(window, 'confirm').mockReturnValue(true)
      vi.spyOn(window, 'fetch').mockImplementation(async () => new Response('', { status: 404 }))
      await expect(run('word-pdf', await word('a'))).rejects.toThrow('Exact PDF download failed: 404')
    })
  })
  describe('conversion', () => {
    const yes = () => vi.spyOn(window, 'confirm').mockReturnValue(true)
    test('EXA-03 | Word file, first try after the failed download | PDF with the same text', async () => {
      yes()
      const ticks: number[] = []
      const [f] = await run('word-pdf', await word('Hello from Word'), (n) => ticks.push(n))
      expect([f.name, f.type, await pages(f)]).toEqual(['a.b.pdf', 'application/pdf', ['Hello from Word']])
      expect(Math.max(...ticks)).toBeLessThanOrEqual(1)
    }, 120_000)
    test('EXA-04 | Vietnamese text | same text in the PDF', async () => {
      yes()
      expect(await pages((await run('word-pdf', await word('Dâu tây ngọt, giá rẻ')))[0])).toEqual(['Dâu tây ngọt, giá rẻ'])
    }, 60_000)
    test('EXA-05 | Excel file | values in the PDF', async () => {
      yes()
      const [f] = await run('excel-pdf', rawXlsx({ S: '<row r="1"><c r="A1"><v>12345</v></c></row>' }))
      expect((await pages(f)).join()).toContain('12345')
    }, 60_000)
    test('EXA-06 | PowerPoint with 2 slides | 2 pages in order', async () => {
      yes()
      const [f] = await run('ppt-pdf', fileOf(pptx(['Slide one', 'Slide two']), 'a.pptx'))
      expect(await pages(f)).toEqual(['Slide one', 'Slide two'])
    }, 60_000)
    test('EXA-07 | 2 files in a row | 2 PDFs, engine started once', async () => {
      yes()
      const out = await run('word-pdf', [await word('one', '1.docx'), await word('two', '2.docx')])
      expect([out.map((f) => f.name), await Promise.all(out.map(pages)), frames()]).toEqual([['1.pdf', '2.pdf'], [['one'], ['two']], 1])
    }, 60_000)
    test('EXA-08 | file name with spaces, accents and no extension | name kept, no crash', async () => {
      yes()
      const [f] = await run('word-pdf', await word('ok', 'báo cáo 🍓.docx'))
      expect(f.name).toBe('báo cáo 🍓.pdf')
    }, 60_000)
    test('EXA-09 | damaged Word file (cut in half) | error, and the next file still works', async () => {
      yes()
      const whole = await word('x'.repeat(500))
      await expect(run('word-pdf', new File([whole.slice(0, whole.size / 2)], 'cut.docx'))).rejects.toThrow(/Exact PDF/)
      expect(await pages((await run('word-pdf', await word('after')))[0])).toEqual(['after'])
    }, 120_000)
  })
})
