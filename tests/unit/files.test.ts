import { describe, expect, test } from 'vitest'
import { bytes, htmlPage, rename } from '../../src/files'
import { heightFor } from '../../src/imagekit'

describe('File names and sizes', () => {
  describe('output name', () => {
    const cases: [string, string, string, string, string][] = [
      ['simple name', 'a.pdf', '', 'docx', 'a.docx'],
      ['several dots', 'report.final.pdf', '-merged', 'pdf', 'report.final-merged.pdf'],
      ['no extension', 'README', '', 'txt', 'README.txt'],
      ['upper case extension', 'A.PDF', '-p1', 'pdf', 'A-p1.pdf'],
      ['Vietnamese, emoji and spaces', 'báo cáo 🍓.docx', '', 'pdf', 'báo cáo 🍓.pdf'],
      ['trailing dot', 'a.', '', 'pdf', 'a..pdf'],
      ['dot file keeps its name', '.md', '', 'html', '.md.html'],
      ['suffix with a dot', 'book.xlsx', '-v1.0', 'csv', 'book-v1.0.csv'],
      ['suffix with $& stays literal', 'a.xlsx', '-$&', 'csv', 'a-$&.csv'],
    ]
    cases.forEach(([what, name, suffix, ext, want], i) =>
      test(`FIL-0${i + 1} | ${what}: ${name} | ${want}`, () => expect(rename(name, suffix, ext)).toBe(want)),
    )
  })

  describe('readable size', () => {
    const cases: [number, string][] = [
      [0, '0 B'],
      [1023, '1023 B'],
      [1024, '1 KB'],
      [1535, '1 KB'],
      [1536, '2 KB'],
      [1048576, '1.0 MB'],
      [1572864, '1.5 MB'],
      [104857600, '100.0 MB'],
    ]
    cases.forEach(([n, want], i) => test(`FIL-${10 + i} | ${n} bytes | ${want}`, () => expect(bytes(n)).toBe(want)))
  })

  describe('HTML page shell', () => {
    test('FIL-20 | name with <script>, & and quotes | title is escaped', async () => {
      const t = await htmlPage('<script>"a"&b</script>.md', '<p>x</p>').text()
      expect(t).toContain('<title>&#60;script&#62;&#34;a&#34;&#38;b&#60;/script&#62;.md</title>')
      expect(t).not.toContain('<script>')
    })
    test('FIL-21 | any body | body kept as is in a UTF-8 page with a style', async () => {
      const t = await htmlPage('a.md', '<p>xin chào</p>').text()
      expect(t).toMatch(/^<!doctype html>/)
      expect(t).toContain('<meta charset="utf-8">')
      expect(t).toContain('max-width:46rem')
      expect(t).toContain('<body>\n<p>xin chào</p></body>')
    })
    test('FIL-22 | notes.md | file is notes.html with type text/html', () => {
      const f = htmlPage('notes.md', '')
      expect([f.name, f.type]).toEqual(['notes.html', 'text/html'])
    })
  })

  describe('image height', () => {
    const cases: [string, number, number, number, number][] = [
      ['same width', 200, 100, 200, 100],
      ['half width', 200, 100, 100, 50],
      ['rounds to nearest', 3, 2, 2, 1],
      ['very wide image never reaches 0', 10000, 1, 10, 1],
      ['very tall image', 1, 5000, 2, 10000],
    ]
    cases.forEach(([what, w, h, to, want], i) =>
      test(`FIL-${23 + i} | ${what}: ${w}x${h} to width ${to} | height ${want}`, () =>
        expect(heightFor({ naturalWidth: w, naturalHeight: h } as HTMLImageElement, to)).toBe(want)),
    )
  })
})
