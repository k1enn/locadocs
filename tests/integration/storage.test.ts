import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { save } from '../../src/files'
import * as recent from '../../src/recent'

const file = (name: string, body = name, lastModified = 1) => new File([body], name, { type: 'text/plain', lastModified })
const names = async () => (await recent.list()).map((r) => r.name)
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('Recent files', () => {
  let clock = 1_000_000
  beforeEach(async () => {
    vi.spyOn(Date, 'now').mockImplementation(() => ++clock)
    await recent.clear()
  })
  test('REC-01 | nothing opened yet | empty list', async () => expect(await names()).toEqual([]))
  test('REC-02 | 3 files opened | newest first', async () => {
    for (const n of ['a', 'b', 'c']) await recent.put(file(n))
    expect(await names()).toEqual(['c', 'b', 'a'])
  })
  test('REC-03 | the same file opened again | 1 entry, moved to the top', async () => {
    for (const n of ['a', 'b', 'a']) await recent.put(file(n))
    expect(await names()).toEqual(['a', 'b'])
  })
  test('REC-04 | same name, different content or date | separate entries', async () => {
    await recent.put(file('a', 'x'))
    await recent.put(file('a', 'longer'))
    await recent.put(file('a', 'x', 2))
    expect(await names()).toEqual(['a', 'a', 'a'])
  })
  test('REC-05 | 10 files opened | only the newest 8 stay', async () => {
    for (let i = 0; i < 10; i++) await recent.put(file(`f${i}`))
    expect(await names()).toEqual(['f9', 'f8', 'f7', 'f6', 'f5', 'f4', 'f3', 'f2'])
  })
  test('REC-06 | file read back | same bytes, name, size and type', async () => {
    await recent.put(file('dâu 🍓.txt', 'nội dung'))
    const [r] = await recent.list()
    expect([r.name, r.size, r.type, await r.file.text()]).toEqual(['dâu 🍓.txt', new Blob(['nội dung']).size, 'text/plain', 'nội dung'])
  })
  test('REC-07 | file of 100 MB and 1 byte more | first is kept, second is not', async () => {
    const mb = new Blob([new Uint8Array(1048576)])
    await recent.put(new File(Array(100).fill(mb), 'limit'))
    await recent.put(new File([...Array(100).fill(mb), 'x'], 'over'))
    expect(await names()).toEqual(['limit'])
  })
  test('REC-08 | empty file | kept', async () => {
    await recent.put(file('empty', ''))
    expect(await names()).toEqual(['empty'])
  })
  test('REC-09 | forget 1 file, forget an unknown one | only that file goes', async () => {
    await recent.put(file('a'))
    await recent.put(file('b'))
    await recent.remove((await recent.list())[0].key)
    await recent.remove('no such key')
    expect(await names()).toEqual(['a'])
  })
  test('REC-10 | forget all | empty list', async () => {
    await recent.put(file('a'))
    await recent.clear()
    expect(await names()).toEqual([])
  })
  test('REC-11 | 5 files at the same moment | all kept', async () => {
    await Promise.all([...'abcde'].map((n) => recent.put(file(n))))
    expect((await names()).sort()).toEqual([...'abcde'])
  })
})

describe('Saving files', () => {
  test('SAV-01 | 2 files | 2 downloads with the right names and content', async () => {
    const got: [string, string][] = []
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      got.push([this.download, this.href])
    })
    save([file('a.txt', 'one'), file('dâu.txt', 'two')])
    expect(got.map(([n]) => n)).toEqual(['a.txt', 'dâu.txt'])
    expect(await Promise.all(got.map(async ([, u]) => (await fetch(u)).text()))).toEqual(['one', 'two'])
  })
  test('SAV-02 | after 60 seconds | memory is released, not earlier', () => {
    vi.useFakeTimers()
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    const free = vi.spyOn(URL, 'revokeObjectURL')
    save([file('a')])
    vi.advanceTimersByTime(59_999)
    expect(free).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(free).toHaveBeenCalledTimes(1)
  })
  test('SAV-03 | no files | no download', () => {
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    save([])
    expect(click).not.toHaveBeenCalled()
  })
})
