import { mount, unmount } from 'svelte'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import App from '../../src/App.svelte'
import { confetti } from '../../src/confetti'
import * as recent from '../../src/recent'
import { toText } from '../../src/pdfconvert'
import { fileOf, textPdf } from '../fixtures'

let el: HTMLElement
let app: ReturnType<typeof mount>
let saved: File[]
beforeEach(async () => {
  await recent.clear()
  location.hash = ''
  saved = []
  const make = URL.createObjectURL.bind(URL)
  vi.spyOn(URL, 'createObjectURL').mockImplementation((b) => (b instanceof File && saved.push(b), make(b)))
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  el = document.body.appendChild(document.createElement('div'))
})
afterEach(async () => {
  await unmount(app)
  el.remove()
  vi.restoreAllMocks()
})
const start = (early: File[] = []) => void (app = mount(App, { target: el, props: { early } }))
const see = (text: string | RegExp, ms = 10_000) =>
  vi.waitFor(() => (typeof text === 'string' ? expect(el.innerText).toContain(text) : expect(el.innerText).toMatch(text)), ms)
const button = (name: RegExp | string) =>
  [...el.querySelectorAll('button')].find((b) => {
    const n = (b.getAttribute('aria-label') ?? b.innerText).trim()
    return typeof name === 'string' ? n === name : name.test(n)
  })!
const pick = (files: File[], input = el.querySelector<HTMLInputElement>('.home input[type=file]')!) => {
  const d = new DataTransfer()
  files.forEach((f) => d.items.add(f))
  input.files = d.files
  input.dispatchEvent(new Event('change', { bubbles: true }))
}
const drop = (files: File[]) => {
  const d = new DataTransfer()
  files.forEach((f) => d.items.add(f))
  window.dispatchEvent(new DragEvent('drop', { dataTransfer: d, bubbles: true, cancelable: true }))
}
const choose = async (id: string, i = 0) => {
  const s = el.querySelectorAll('select')[i]
  s.value = id
  s.dispatchEvent(new Event('change', { bubbles: true }))
  await new Promise((r) => setTimeout(r))
}
const rows = () => [...el.querySelectorAll('.rows li')].map((r) => r.querySelector('.fname')!.firstChild!.textContent)
const md = (name: string) => fileOf('# Hi', name)
const pages = async (f: File) =>
  (await (await toText(f)).text())
    .split(/--- Page \d+ ---/)
    .slice(1)
    .map((t) => t.trim())

describe('App screens', () => {
  describe('adding files', () => {
    test('UI-01 | nothing added | drop area, no Convert button', async () => {
      start()
      await see('Drop files here')
      expect(button(/^Convert/)).toBeUndefined()
    })
    test('UI-02 | 1 PDF | row with PDF to Word preselected', async () => {
      start()
      pick([await textPdf(['a'], 'a.pdf')])
      await see('Convert 1 file →')
      expect([rows(), el.querySelector('select')!.value]).toEqual([['a.pdf'], 'pdf-word'])
    })
    test('UI-03 | known and unknown files together | known kept, unknown named in a message', async () => {
      start()
      pick([md('a.md'), fileOf('x', 'b.zip'), fileOf('x', 'c.exe')])
      await see('Skipped b.zip, c.exe: not a file locadocs knows.')
      expect(rows()).toEqual(['a.md'])
    })
    test('UI-04 | file named a.constructor | skipped with a message', async () => {
      start()
      pick([md('a.md'), fileOf('x', 'a.constructor')])
      await see('a.md')
      expect(rows()).toEqual(['a.md'])
      expect(el.innerText).toContain('Skipped a.constructor')
    })
    test('UI-05 | text file | view only, Convert is off', async () => {
      start()
      pick([fileOf('x', 'a.txt')])
      await see('view only')
      expect(button(/^Convert/).disabled).toBe(true)
    })
    test('UI-06 | the same file twice | 2 rows', async () => {
      start()
      const f = md('a.md')
      pick([f, f])
      await see('Convert 2 files →')
      expect(rows()).toEqual(['a.md', 'a.md'])
    })
    test('UI-07 | files dropped on the page, then more dropped | all listed', async () => {
      start()
      drop([md('a.md')])
      await see('a.md')
      drop([md('b.md')])
      await see('Convert 2 files →')
      expect(rows()).toEqual(['a.md', 'b.md'])
    })
    test('UI-08 | files picked before the app loaded | in the list', async () => {
      start([md('early.md')])
      await see('early.md')
    })
    test('UI-09 | file name with HTML | shown as text', async () => {
      start()
      pick([md('<img src=x onerror=1>.md')])
      await see('<img src=x onerror=1>.md')
      expect(el.querySelector('.rows img')).toBeNull()
    })
    test('UI-10 | 1 of 2 files removed | the other one stays', async () => {
      start()
      pick([md('a.md'), md('b.md')])
      await see('Convert 2 files →')
      button('Remove a.md').click()
      await see('Convert 1 file →')
      expect(rows()).toEqual(['b.md'])
    })
  })

  describe('converting', () => {
    test('UI-11 | split a 2 page PDF | 2 files saved, ready screen, Convert more starts over', async () => {
      start()
      pick([await textPdf(['a', 'b'], 'x.pdf')])
      await see('Convert 1 file →')
      await choose('split')
      button(/^Convert/).click()
      await see('Your 2 files are ready ♡')
      expect(saved.map((f) => f.name)).toEqual(['x-p1.pdf', 'x-p2.pdf'])
      button('Convert more').click()
      await see('Drop files here')
    })
    test('UI-12 | 2 files with different targets | each uses its own', async () => {
      start()
      pick([md('a.md'), await textPdf(['hello'], 'b.pdf')])
      await see('Convert 2 files →')
      await choose('pdf-text', 1)
      button(/^Convert/).click()
      await see('Your 2 files are ready ♡')
      expect(saved.map((f) => f.name)).toEqual(['a.html', 'b.txt'])
    })
    test('UI-13 | Save again on the ready screen | the same file is saved again', async () => {
      start()
      pick([md('a.md')])
      await see('Convert 1 file →')
      button(/^Convert/).click()
      await see('Your file is ready ♡')
      button('Save again').click()
      expect(saved.map((f) => f.name)).toEqual(['a.html', 'a.html'])
    })
    test('UI-14 | 1 good and 1 broken PDF | good one saved, broken row shows an error and can be retried', async () => {
      start()
      pick([await textPdf(['ok'], 'good.pdf'), fileOf('junk', 'bad.pdf')])
      await see('Convert 2 files →')
      await choose('split', 0)
      await choose('split', 1)
      button(/^Convert/).click()
      await see('Done ♡')
      await see('No PDF header found')
      expect(saved.map((f) => f.name)).toEqual(['good-p1.pdf'])
      expect(button(/^Convert/).innerText).toContain('1 file →')
      expect(button(/^Convert/).disabled).toBe(false)
    })
    test('UI-15 | a file to convert next to a view only text file | ready screen still appears', async () => {
      start()
      pick([md('a.md'), fileOf('x', 'notes.txt')])
      await see('Convert 1 file →')
      button(/^Convert/).click()
      await vi.waitFor(() => expect(saved).toHaveLength(1))
      await see('Your file is ready ♡', 2000)
    })
    test('UI-16 | all rows removed after an error, then a new file | ready screen lists only the new file', async () => {
      start()
      pick([await textPdf(['ok'], 'old.pdf'), fileOf('junk', 'bad.pdf')])
      await see('Convert 2 files →')
      await choose('split', 0)
      await choose('split', 1)
      button(/^Convert/).click()
      await see('No PDF header found')
      button('Remove old.pdf').click()
      await new Promise((r) => setTimeout(r))
      button('Remove bad.pdf').click()
      await see('Drop files here')
      pick([md('new.md')])
      await see('Convert 1 file →')
      button(/^Convert/).click()
      await see(/Your .*ready/)
      expect([...el.querySelectorAll('.done .fname')].map((x) => x.textContent)).toEqual(['new.html'])
    })
  })

  describe('merging', () => {
    const toggle = () => el.querySelector<HTMLInputElement>('.merge input')
    test('UI-17 | 1 PDF, or a PDF with a CSV | no merge option', async () => {
      start()
      pick([await textPdf(['a'], 'a.pdf')])
      await see('Convert 1 file →')
      expect(toggle()).toBeNull()
      pick([fileOf('a', 'b.csv')])
      await see('Convert 2 files →')
      expect(toggle()).toBeNull()
    })
    test('UI-18 | 2 PDFs with merge on | 1 PDF in list order', async () => {
      start()
      pick([await textPdf(['First'], 'a.pdf'), await textPdf(['Second'], 'b.pdf')])
      await see('Merge into 1 PDF')
      toggle()!.click()
      await see('Merge 2 files →')
      button(/^Merge/).click()
      await see('Your file is ready ♡')
      expect(saved.map((f) => f.name)).toEqual(['a-merged.pdf'])
      expect(await pages(saved[0])).toEqual(['First', 'Second'])
    })
    test('UI-19 | merge with 1 broken PDF | nothing saved, error shown', async () => {
      start()
      pick([await textPdf(['a'], 'a.pdf'), fileOf('junk', 'bad.pdf')])
      await see('Merge into 1 PDF')
      toggle()!.click()
      await see('Merge 2 files →')
      button(/^Merge/).click()
      await see('No PDF header found')
      expect(saved).toEqual([])
    })
  })

  describe('viewing', () => {
    test('UI-20 | View, then Close | file shown with its name, list is still there after', async () => {
      start()
      pick([md('a.md')])
      await see('Convert 1 file →')
      button('View').click()
      await vi.waitFor(() => expect(el.querySelector('main:not(.home) h1')?.textContent).toBe('Hi'))
      expect([location.hash, el.querySelector('header .name')!.textContent]).toEqual(['#view', 'a.md'])
      button('Close').click()
      await see('Convert 1 file →')
      expect(rows()).toEqual(['a.md'])
    })
    test('UI-21 | browser Back while viewing | back to the list', async () => {
      start()
      pick([md('a.md')])
      await see('Convert 1 file →')
      button('View').click()
      await see('Print / PDF')
      location.hash = ''
      await see('Convert 1 file →')
    })
    test('UI-22 | unknown file opened in the viewer | clear message, no print', async () => {
      start()
      pick([md('a.md')])
      await see('Convert 1 file →')
      button('View').click()
      await see('Print / PDF')
      pick([fileOf('x', 'b.zip')], el.querySelector<HTMLInputElement>('header input[type=file]')!)
      await see('Unsupported file: b.zip')
      expect(button('Print / PDF')).toBeUndefined()
    })
    test('UI-23 | file dropped while viewing | viewer shows the new file, list is not changed', async () => {
      start()
      pick([md('a.md')])
      await see('Convert 1 file →')
      button('View').click()
      await see('Print / PDF')
      drop([fileOf('second file', 'b.txt')])
      await vi.waitFor(() => expect(el.querySelector('main:not(.home) pre')?.textContent).toBe('second file'))
      button('Close').click()
      await see('Convert 1 file →')
      expect(rows()).toEqual(['a.md'])
    })
    test('UI-24 | #view in the address with no file | home screen', async () => {
      location.hash = '#view'
      start()
      await see('Drop files here')
    })
    test('UI-25 | file viewed, app opened again | listed in Recent, Forget all clears it', async () => {
      start()
      pick([md('a.md')])
      await see('Convert 1 file →')
      button('View').click()
      await see('Print / PDF')
      await vi.waitFor(async () => expect(await recent.list()).toHaveLength(1))
      await unmount(app)
      location.hash = ''
      start()
      await see(/Recent[\s\S]*a\.md/)
      button('Forget all').click()
      await vi.waitFor(() => expect(el.innerText).not.toContain('a.md'))
    })
    test('UI-29 | home screen, then a file open | exactly 1 visible main landmark in each state', async () => {
      const visibleMains = () => [...el.querySelectorAll('main')].filter((m) => !m.hidden)
      start()
      await see('Drop files here')
      expect(visibleMains().map((m) => m.classList.contains('home'))).toEqual([true])
      pick([md('a.md')])
      await see('Convert 1 file →')
      button('View').click()
      await vi.waitFor(() => expect(el.querySelector('main:not(.home) h1')?.textContent).toBe('Hi'))
      expect(visibleMains().map((m) => m.classList.contains('home'))).toEqual([false])
      button('Close').click()
      await see('Convert 1 file →')
      expect(visibleMains().map((m) => m.classList.contains('home'))).toEqual([true])
    })
  })

  describe('small extras', () => {
    const dialog = () => document.querySelector('[role=dialog]')
    const key = (k: string) => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }))
    test('UI-26 | diagnostics code typed, then Escape | panel opens and closes', async () => {
      start()
      for (const k of 'nhi') key(k)
      await vi.waitFor(() => expect(dialog()).not.toBeNull())
      key('Escape')
      await vi.waitFor(() => expect(dialog()).toBeNull())
    })
    test('UI-27 | reduced motion set in the system | no confetti', () => {
      start()
      const before = document.querySelectorAll('canvas.fx').length
      vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: true } as MediaQueryList)
      confetti(10, 10)
      expect(document.querySelectorAll('canvas.fx').length).toBe(before)
    })
    test('UI-28 | counter off or not reachable | footer says made with love', async () => {
      start()
      await see('made with love')
    })
  })
})
