import { describe, expect, test } from 'vitest'
import { jobs } from '../../src/convert'
import { run, textPdf, unzip } from '../fixtures'

describe('Job list and queue', () => {
  describe('what each job takes and makes', () => {
    const table: Record<string, [string[], string]> = {
      'pdf-word': [['pdf'], 'DOCX'],
      'pdf-images': [['pdf'], 'PNG'],
      'pdf-text': [['pdf'], 'TXT'],
      merge: [['pdf', 'image'], 'PDF'],
      split: [['pdf'], 'PDF'],
      'word-pdf': [['docx'], 'PDF'],
      'excel-pdf': [['xlsx'], 'PDF'],
      'ppt-pdf': [['pptx'], 'PDF'],
      'word-html': [['docx'], 'HTML'],
      'word-md': [['docx'], 'MD'],
      'excel-csv': [['xlsx'], 'CSV'],
      'excel-json': [['xlsx'], 'JSON'],
      'csv-excel': [['csv'], 'XLSX'],
      'csv-json': [['csv'], 'JSON'],
      'md-html': [['md'], 'HTML'],
      'img-pdf': [['image'], 'PDF'],
      'img-png': [['image'], 'PNG'],
      'img-jpg': [['image'], 'JPG'],
      'img-webp': [['image'], 'WEBP'],
      'img-avif': [['image'], 'AVIF'],
    }
    Object.entries(table).forEach(([id, [from, to]], i) =>
      test(`JOB-${21 + i} | ${id} | takes ${from.join(' and ')}, label ${to}`, () => {
        const j = jobs.find((x) => x.id === id)!
        expect([j.from, j.to]).toEqual([from, to])
      }),
    )
    test('JOB-41 | whole list | no job is missing from this table', () => expect(jobs.map((j) => j.id).sort()).toEqual(Object.keys(table).sort()))
  })
  describe('PDF jobs from start to end', () => {
    test('JOB-42 | pdf-word | a .docx with the text', async () => {
      const [f] = await run('pdf-word', await textPdf(['Hello'], 'a.pdf'))
      expect(f.name).toBe('a.docx')
      expect(new TextDecoder().decode((await unzip(f))['word/document.xml'])).toContain('Hello')
    })
    test('JOB-43 | pdf-images with 2 pages | a zip', async () =>
      expect((await run('pdf-images', await textPdf(['a', 'b'], 'a.pdf'))).map((f) => f.name)).toEqual(['a-images.zip']))
  })
})
