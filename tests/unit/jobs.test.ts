import { beforeEach, describe, expect, test, vi } from 'vitest'
import { jobs, tags } from '../../src/convert'
import type { Kind } from '../../src/kind'
import { exactPdf } from '../../src/lo'
import { fileOf, run, textPdf } from '../fixtures'

vi.mock('../../src/lo', () => ({ exactPdf: vi.fn() }))
const lo = vi.mocked(exactPdf)
beforeEach(() => void lo.mockReset())

const md = (name: string, body = '# hi') => fileOf(body, name)
const ticks = () => {
  const log: [number, string][] = []
  return { log, tick: (frac: number, label: string) => void log.push([frac, label]) }
}

describe('Job list and queue', () => {
  describe('job list', () => {
    test('JOB-01 | all jobs | unique ids, known tags', () => {
      expect(new Set(jobs.map((j) => j.id)).size).toBe(jobs.length)
      for (const j of jobs) expect(tags).toContain(j.tag)
    })
    const first: Record<Exclude<Kind, 'text'>, string> = {
      pdf: 'pdf-word',
      docx: 'word-pdf',
      xlsx: 'excel-pdf',
      pptx: 'ppt-pdf',
      md: 'md-html',
      csv: 'csv-excel',
      image: 'img-pdf',
    }
    Object.entries(first).forEach(([k, id], i) =>
      test(`JOB-0${2 + i} | a ${k} file is added | ${id} is preselected`, () =>
        expect(jobs.filter((j) => j.id !== 'merge' && j.from.includes(k as Kind))[0].id).toBe(id)),
    )
    test('JOB-09 | a text file is added | view only, no job', () => expect(jobs.filter((j) => j.from.includes('text'))).toEqual([]))
    test('JOB-10 | image jobs | png, jpg, webp and avif targets', () =>
      expect(jobs.filter((j) => /^img-(?!pdf)/.test(j.id)).map((j) => [j.id, j.title, j.to])).toEqual([
        ['img-png', 'Image to PNG', 'PNG'],
        ['img-jpg', 'Image to JPG', 'JPG'],
        ['img-webp', 'Image to WEBP', 'WEBP'],
        ['img-avif', 'Image to AVIF', 'AVIF'],
      ]))
  })

  describe('many files in 1 job', () => {
    test('JOB-11 | 3 files | results in the order added', async () =>
      expect((await run('md-html', [md('c.md'), md('a.md'), md('b.md')])).map((f) => f.name)).toEqual(['c.html', 'a.html', 'b.html']))
    test('JOB-12 | 1 file | progress label has no counter', async () => {
      const { log, tick } = ticks()
      await run('md-html', md('a.md'), tick)
      expect(log).toEqual([[0, 'Converting · a.md']])
    })
    test('JOB-13 | 2 PDFs | progress runs once from 0 to 100% over both', async () => {
      const { log, tick } = ticks()
      await run('pdf-text', [await textPdf(['a', 'b'], 'a.pdf'), await textPdf(['c'], 'b.pdf')], tick)
      expect(log).toEqual([
        [0, 'Converting · a.pdf (1/2)'],
        [0.25, 'Reading page 1 of 2 · a.pdf (1/2)'],
        [0.5, 'Reading page 2 of 2 · a.pdf (1/2)'],
        [0.5, 'Converting · b.pdf (2/2)'],
        [1, 'Reading page 1 of 1 · b.pdf (2/2)'],
      ])
    })
    test('JOB-14 | split 2 PDFs | all parts in 1 flat list', async () =>
      expect((await run('split', [await textPdf(['a', 'b'], 'x.pdf'), await textPdf(['c'], 'y.pdf')])).map((f) => f.name)).toEqual([
        'x-p1.pdf',
        'x-p2.pdf',
        'y-p1.pdf',
      ]))
    test('JOB-15 | second of 3 files is broken | error is passed on, third is not started', async () => {
      const { log, tick } = ticks()
      await expect(run('pdf-text', [await textPdf(['a'], 'a.pdf'), fileOf('junk', 'b.pdf'), await textPdf(['c'], 'c.pdf')], tick)).rejects.toThrow()
      expect(log.some(([, l]) => l.includes('c.pdf'))).toBe(false)
    })
    test('JOB-16 | no files | no results', async () => expect(await run('md-html', [])).toEqual([]))
    test('JOB-17 | merge and images to PDF | named after the first file', async () => {
      const f = [await textPdf(['a'], 'first.pdf'), await textPdf(['b'], 'second.pdf')]
      expect((await run('merge', f)).map((x) => x.name)).toEqual(['first-merged.pdf'])
      expect((await run('img-pdf', f)).map((x) => x.name)).toEqual(['first.pdf'])
    })
  })

  describe('Office to PDF queue', () => {
    const [a, b, c] = ['a', 'b', 'c'].map((n) => fileOf('', `${n}.docx`))
    const tick = () => {}
    test('JOB-18 | 2 files | one after the other, each with its share of the bar', async () => {
      let open = 0
      lo.mockImplementation(async (f) => {
        expect(++open).toBe(1)
        await new Promise((r) => setTimeout(r, 5))
        open--
        return [fileOf('', f.name + '.pdf')]
      })
      expect((await run('word-pdf', [a, b], tick)).map((f) => f.name)).toEqual(['a.docx.pdf', 'b.docx.pdf'])
      expect(lo.mock.calls).toEqual([
        [a, tick, 0],
        [b, tick, 0.5],
      ])
    })
    test('JOB-19 | user declines the download | no result, asked only once', async () => {
      lo.mockResolvedValue([])
      expect(await run('excel-pdf', [a, b, c])).toEqual([])
      expect(lo).toHaveBeenCalledTimes(1)
    })
    test('JOB-20 | engine fails on file 2 | error is passed on', async () => {
      lo.mockResolvedValueOnce([a]).mockRejectedValueOnce(new Error('Exact PDF failed: x'))
      await expect(run('ppt-pdf', [a, b, c])).rejects.toThrow('Exact PDF failed: x')
      expect(lo).toHaveBeenCalledTimes(2)
    })
  })
})
