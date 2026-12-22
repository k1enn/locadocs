import { describe, expect, test } from 'vitest'
import { extsOf, kindOf } from '../../src/kind'

const kind = (name: string, body: BlobPart = 'plain body') => kindOf(new File([body], name))

describe('File type detection', () => {
  describe('known extensions', () => {
    const known = {
      pdf: ['pdf'],
      docx: ['docx'],
      xlsx: ['xlsx'],
      pptx: ['pptx'],
      md: ['md', 'markdown'],
      csv: ['csv', 'tsv'],
      text: ['txt', 'json', 'xml', 'log'],
      image: ['png', 'jpg', 'jpeg', 'webp', 'avif', 'gif', 'bmp', 'svg'],
    }
    let n = 0
    for (const [k, exts] of Object.entries(known))
      for (const e of exts) test(`KND-${String(++n).padStart(2, '0')} | file.${e} | detected as ${k}`, async () => expect(await kind(`file.${e}`)).toBe(k))
  })

  describe('odd names', () => {
    test('KND-50 | upper and mixed case extension (A.DOCX, a.JpEg) | same as lower case', async () => {
      expect(await kind('A.DOCX')).toBe('docx')
      expect(await kind('a.JpEg')).toBe('image')
    })
    test('KND-21 | several dots (report.final.v2.xlsx) | last extension wins', async () => expect(await kind('report.final.v2.xlsx')).toBe('xlsx'))
    test('KND-22 | misleading inner extension (photo.png.txt) | last extension wins', async () => expect(await kind('photo.png.txt')).toBe('text'))
    test('KND-23 | Vietnamese, emoji and spaces in the name | still detected', async () => expect(await kind('báo cáo 🍓 quý 1.csv')).toBe('csv'))
    test('KND-24 | dot file (.md) | detected by the part after the dot', async () => expect(await kind('.md')).toBe('md'))
    test('KND-25 | no extension (README) | unknown', async () => expect(await kind('README')).toBeNull())
    test('KND-26 | trailing dot (file.) | unknown', async () => expect(await kind('file.')).toBeNull())
    test('KND-27 | empty name | unknown', async () => expect(await kind('')).toBeNull())
    for (const [i, e] of ['doc', 'xls', 'ppt', 'docm', 'xlsm', 'odt', 'rtf', 'html', 'zip', 'exe', 'heic', 'tiff'].entries())
      test(`KND-${28 + i} | unsupported type file.${e} | unknown`, async () => expect(await kind(`file.${e}`)).toBeNull())
    test('KND-40 | extension equal to an Object member (a.constructor, a.__proto__) | unknown, not a function', async () => {
      expect(await kind('a.constructor')).toBeNull()
      expect(await kind('a.__proto__')).toBeNull()
    })
  })

  describe('PDF by content', () => {
    test('KND-41 | PDF bytes named report.txt | detected as pdf', async () => expect(await kind('report.txt', '%PDF-1.7\n')).toBe('pdf'))
    test('KND-42 | PDF bytes with no extension | detected as pdf', async () => expect(await kind('download', '%PDF-1.4')).toBe('pdf'))
    test('KND-43 | junk before the PDF header, header ends at byte 1024 | detected as pdf', async () =>
      expect(await kind('a', ' '.repeat(1019) + '%PDF-1.4')).toBe('pdf'))
    test('KND-44 | PDF header cut by the 1024 byte limit | not a PDF', async () => expect(await kind('a', ' '.repeat(1020) + '%PDF-1.4')).toBeNull())
    test('KND-45 | text that only mentions PDF | stays text', async () => expect(await kind('a.txt', 'open the PDF-file')).toBe('text'))
    test('KND-46 | empty file named a.pdf | pdf by extension', async () => expect(await kind('a.pdf', '')).toBe('pdf'))
    test('KND-47 | empty file with no extension | unknown', async () => expect(await kind('a', '')).toBeNull())
  })

  describe('picker filter', () => {
    test('KND-48 | extensions for md and csv | exact accept list', () => expect(extsOf(['md', 'csv'])).toBe('.md,.markdown,.csv,.tsv'))
    test('KND-49 | no kinds | empty accept list', () => expect(extsOf([])).toBe(''))
  })
})
