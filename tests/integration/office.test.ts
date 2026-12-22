import * as docx from 'docx'
import writeXlsx from 'write-excel-file/browser'
import { describe, expect, test } from 'vitest'
import { fileOf, part, rawXlsx, run, unzip } from '../fixtures'

const { Paragraph, TextRun } = docx
const T = (text: string, over = {}) => new Paragraph({ children: [new TextRun({ text, ...over })] })
const docxOf = async (children: docx.FileChild[], name = 'a.b.docx', over: Partial<docx.IPropertiesOptions> = {}) =>
  new File([await docx.Packer.toBlob(new docx.Document({ sections: [{ children }], ...over }))], name)
const linkTo = (link: string) => docxOf([new Paragraph({ children: [new docx.ExternalHyperlink({ link, children: [new TextRun('open')] })] })])
const xlsxOf = async (sheets: { sheet: string; data: unknown[][] }[], name = 'book.xlsx') =>
  new File([await writeXlsx(sheets as never, { dateFormat: 'yyyy-mm-dd' } as never).toBlob()], name)
const one = async (id: string, f: File) => (await run(id, f))[0]
const dom = async (f: File) => new DOMParser().parseFromString(await f.text(), 'text/html')
const all = async (id: string, f: File) => Promise.all((await run(id, f)).map(async (x) => [x.name, await x.text()]))
const csv = (body: BlobPart, name = 'data.csv') => new File([body], name)
// Reads the sheet back with the app's own Excel reader.
const cells = async (body: BlobPart, name?: string) => JSON.parse(await (await one('excel-json', await one('csv-excel', csv(body, name)))).text()).Sheet1

describe('Word to HTML', () => {
  describe('content', () => {
    test('WHT-01 | headings, bold, italic | matching tags, .html name', async () => {
      const f = await one(
        'word-html',
        await docxOf([new Paragraph({ text: 'Title', heading: docx.HeadingLevel.HEADING_1 }), T('strong', { bold: true }), T('slant', { italics: true })]),
      )
      const d = await dom(f)
      expect([f.name, f.type]).toEqual(['a.b.html', 'text/html'])
      expect([d.querySelector('h1')?.textContent, d.querySelector('strong')?.textContent, d.querySelector('em')?.textContent]).toEqual([
        'Title',
        'strong',
        'slant',
      ])
    })
    test('WHT-02 | bullet list with 2 items | ul with 2 li', async () => {
      const d = await dom(await one('word-html', await docxOf(['a', 'b'].map((text) => new Paragraph({ text, bullet: { level: 0 } })))))
      expect([...d.querySelectorAll('ul > li')].map((x) => x.textContent)).toEqual(['a', 'b'])
    })
    test('WHT-03 | 2x2 table | 2 rows, 4 cells', async () => {
      const row = (...ts: string[]) => new docx.TableRow({ children: ts.map((t) => new docx.TableCell({ children: [new Paragraph(t)] })) })
      const d = await dom(await one('word-html', await docxOf([new docx.Table({ rows: [row('1', '2'), row('3', '4')] })])))
      expect([d.querySelectorAll('tr').length, [...d.querySelectorAll('td')].map((c) => c.textContent)]).toEqual([2, ['1', '2', '3', '4']])
    })
    test('WHT-04 | picture in the document | kept inside the page as data', async () => {
      const { png } = await import('../fixtures')
      const d = await dom(
        await one(
          'word-html',
          await docxOf([new Paragraph({ children: [new docx.ImageRun({ type: 'png', data: png(4, 4), transformation: { width: 4, height: 4 } })] })]),
        ),
      )
      expect(d.querySelector('img')?.src).toMatch(/^data:image\/png;base64,/)
    })
    test('WHT-05 | Vietnamese, emoji, Japanese | unchanged', async () =>
      expect((await dom(await one('word-html', await docxOf([T('Tiếng Việt 🍓 日本')])))).body.textContent?.trim()).toBe('Tiếng Việt 🍓 日本'))
    test('WHT-06 | document with no text | empty page, no error', async () =>
      expect((await dom(await one('word-html', await docxOf([])))).body.textContent?.trim()).toBe(''))
    test('WHT-07 | web and mail links | links kept', async () => {
      for (const l of ['https://example.com/a?b=1&c=2', 'mailto:a@example.com'])
        expect((await dom(await one('word-html', await linkTo(l)))).querySelector('a')?.getAttribute('href')).toBe(l)
    })
  })
  describe('security', () => {
    test('WHT-08 | text that looks like HTML (<script>) | shown as text', async () => {
      const d = await dom(await one('word-html', await docxOf([T('<script>alert(1)</script>')])))
      expect(d.querySelector('script')).toBeNull()
      expect(d.body.textContent).toContain('<script>alert(1)</script>')
    })
    test('WHT-09 | javascript: link in the document | no link that runs code', async () => {
      const d = await dom(await one('word-html', await linkTo('javascript:alert(1)')))
      expect(d.body.textContent).toContain('open')
      expect([...d.querySelectorAll('a')].map((a) => a.protocol)).not.toContain('javascript:')
    })
  })
  describe('broken input', () => {
    test('WHT-10 | empty file, text file, zip that is not Word | rejected', async () => {
      const zip = await xlsxOf([{ sheet: 'S', data: [[{ value: 'x' }]] }], 'x.docx')
      for (const f of [fileOf('', 'x.docx'), fileOf('junk', 'x.docx'), zip]) await expect(run('word-html', f)).rejects.toThrow()
    })
  })
})

describe('Word to Markdown', () => {
  test('WMD-01 | headings, bold, link | Markdown marks, .md name', async () => {
    const f = await one(
      'word-md',
      await docxOf([
        new Paragraph({ text: 'Title', heading: docx.HeadingLevel.HEADING_2 }),
        T('strong', { bold: true }),
        new Paragraph({ children: [new docx.ExternalHyperlink({ link: 'https://example.com', children: [new TextRun('site')] })] }),
      ]),
    )
    expect([f.name, f.type]).toEqual(['a.b.md', 'text/markdown'])
    expect(await f.text()).toBe('## Title\n\n**strong**\n\n[site](https://example.com)')
  })
  test('WMD-02 | bullet list | list items', async () =>
    expect(await (await one('word-md', await docxOf(['a', 'b'].map((text) => new Paragraph({ text, bullet: { level: 0 } }))))).text()).toMatch(
      /^\*\s+a\n\*\s+b$/,
    ))
  test('WMD-03 | text with *, _ and # | escaped, so it does not become formatting', async () =>
    expect(await (await one('word-md', await docxOf([T('# not *a* _title_')]))).text()).toBe('\\# not \\*a\\* \\_title\\_'))
  test('WMD-04 | document with no text | empty file', async () => expect((await one('word-md', await docxOf([]))).size).toBe(0))
  test('WMD-05 | javascript: link in the document | no link that runs code', async () => {
    const t = await (await one('word-md', await linkTo('javascript:alert(1)'))).text()
    expect(t).toContain('open')
    expect(t).not.toMatch(/\]\(\s*javascript:/i)
  })
  test('WMD-06 | broken file | rejected', async () => {
    await expect(run('word-md', fileOf('junk', 'x.docx'))).rejects.toThrow()
  })
})

const str = (r: string, v: string) => `<c r="${r}" t="inlineStr"><is><t>${v}</t></is></c>`
describe('Excel to CSV', () => {
  test('XCS-01 | 2 sheets | 1 CSV per sheet, named after the sheet', async () =>
    expect(
      await all(
        'excel-csv',
        rawXlsx({ Jan: `<row r="1">${str('A1', 'a')}<c r="B1"><v>1</v></c></row>`, 'Feb 2024': `<row r="1">${str('A1', 'b')}</row>` }, 'book.v1.xlsx'),
      ),
    ).toEqual([
      ['book.v1-Jan.csv', 'a,1'],
      ['book.v1-Feb 2024.csv', 'b'],
    ]))
  test('XCS-02 | comma, quote and line break in cells | quoted by CSV rules', async () =>
    expect((await all('excel-csv', rawXlsx({ S: `<row r="1">${str('A1', 'a,b')}${str('B1', 'say "hi"')}${str('C1', 'x&#10;y')}</row>` })))[0][1]).toBe(
      '"a,b","say ""hi""","x\ny"',
    ))
  test('XCS-03 | empty cells inside and an empty row | columns stay in place', async () =>
    expect((await all('excel-csv', rawXlsx({ S: `<row r="1">${str('A1', 'a')}${str('C1', 'c')}</row><row r="3">${str('B3', 'b')}</row>` })))[0][1]).toBe(
      'a,,c\r\n,,\r\n,b,',
    ))
  test('XCS-04 | TRUE, FALSE, 0, decimals, negative | written as values', async () =>
    expect(
      (
        await all(
          'excel-csv',
          rawXlsx({
            S: '<row r="1"><c r="A1" t="b"><v>1</v></c><c r="B1" t="b"><v>0</v></c><c r="C1"><v>0</v></c><c r="D1"><v>1.5</v></c><c r="E1"><v>-3</v></c></row>',
          }),
        )
      )[0][1],
    ).toBe('true,false,0,1.5,-3'))
  test('XCS-05 | formula cell | its saved result, not the formula', async () =>
    expect((await all('excel-csv', rawXlsx({ S: '<row r="1"><c r="A1"><f>1+2</f><v>3</v></c></row>' })))[0][1]).toBe('3'))
  test('XCS-06 | date cell | the right day', async () =>
    expect((await all('excel-csv', rawXlsx({ S: '<row r="1"><c r="A1" s="1"><v>45292</v></c></row>' })))[0][1]).toMatch(/^2024-01-01/))
  test('XCS-07 | sheet with no cells | empty CSV, no error', async () => expect((await all('excel-csv', rawXlsx({ S: '' })))[0]).toEqual(['raw-S.csv', '']))
  test('XCS-08 | Vietnamese and emoji in cells and sheet name | unchanged', async () =>
    expect(await all('excel-csv', rawXlsx({ 'Tháng 1': `<row r="1">${str('A1', 'dâu tây 🍓')}</row>` }))).toEqual([['raw-Tháng 1.csv', 'dâu tây 🍓']]))
  test('XCS-09 | empty file, text file | rejected', async () => {
    for (const b of ['', 'junk']) await expect(run('excel-csv', fileOf(b, 'x.xlsx'))).rejects.toThrow()
  })
  test('XCS-10 | 5000 rows | all rows', async () => {
    const rows = Array.from({ length: 5000 }, (_, i) => `<row r="${i + 1}"><c r="A${i + 1}"><v>${i}</v></c></row>`).join('')
    expect((await all('excel-csv', rawXlsx({ S: rows })))[0][1].split('\r\n')).toHaveLength(5000)
  })
})

describe('Excel to JSON', () => {
  test('XJS-01 | text, number, TRUE, empty cell | types kept, empty is null', async () => {
    const f = await one('excel-json', rawXlsx({ S: `<row r="1">${str('A1', 'a')}<c r="B1"><v>2</v></c><c r="C1" t="b"><v>1</v></c>${str('E1', 'e')}</row>` }))
    expect([f.name, f.type]).toEqual(['raw.json', 'application/json'])
    expect(JSON.parse(await f.text())).toEqual({ S: [['a', 2, true, null, 'e']] })
  })
  test('XJS-02 | 2 sheets | 1 key per sheet', async () =>
    expect(Object.keys(JSON.parse(await (await one('excel-json', rawXlsx({ B: '', A: '' }))).text()))).toEqual(['B', 'A']))
  test('XJS-03 | sheet named __proto__ | kept as data', async () =>
    expect(await (await one('excel-json', rawXlsx({ __proto__x: '', ['__proto__']: '<row r="1"><c r="A1"><v>1</v></c></row>' }))).text()).toContain(
      '"__proto__"',
    ))
  test('XJS-04 | broken file | rejected', async () => {
    await expect(run('excel-json', fileOf('junk', 'x.xlsx'))).rejects.toThrow()
  })
})

describe('CSV to Excel', () => {
  describe('cell types', () => {
    test('CXL-01 | whole, decimal, negative numbers | real numbers', async () => expect(await cells('1,2.5,-3,0,0.5')).toEqual([[1, 2.5, -3, 0, 0.5]]))
    test('CXL-02 | TRUE and false | real booleans', async () => expect(await cells('TRUE,false')).toEqual([[true, false]]))
    test('CXL-03 | empty cell | empty', async () => expect(await cells('a,,c')).toEqual([['a', null, 'c']]))
    test('CXL-04 | leading zeros (007, 00123, 0912345678) | zeros kept', async () =>
      expect(await cells('007,00123,0912345678')).toEqual([['007', '00123', '0912345678']]))
    test('CXL-22 | 00, -007, 00.5 | kept as typed', async () => expect(await cells('00,-007,00.5')).toEqual([['00', '-007', '00.5']]))
    test('CXL-23 | .5, 5., 1e3, -0.5 | still numbers', async () => expect(await cells('.5,5.,1e3,-0.5')).toEqual([[0.5, 5, 1000, -0.5]]))
    test('CXL-24 | truest, 12ab, x12, 12 34 | text, because only part of it looks like a value', async () =>
      expect(await cells('truest,12ab,x12,12 34')).toEqual([['truest', '12ab', 'x12', '12 34']]))
    test('CXL-25 | 1234567, 1e10, 2.50 | whole number read', async () => expect(await cells('1234567,1e10,2.50')).toEqual([[1234567, 1e10, 2.5]]))
    test('CXL-05 | 20 digit number | every digit kept', async () => expect(await cells('12345678901234567890')).toEqual([['12345678901234567890']]))
    test('CXL-06 | phone +84912345678 | plus sign kept', async () => expect(await cells('+84912345678')).toEqual([['+84912345678']]))
    test('CXL-07 | date and time 2024-01-02T03:04:05Z | file is made, value readable', async () => {
      const [[v]] = await cells('2024-01-02T03:04:05Z')
      expect(String(v)).toContain('2024-01-02')
    })
    test('CXL-08 | plain date 2024-01-02 | kept', async () => expect(await cells('2024-01-02')).toEqual([['2024-01-02']]))
    test('CXL-09 | NaN, Infinity, 1e999 | text, not broken numbers', async () =>
      expect(await cells('NaN,Infinity,1e999')).toEqual([['NaN', 'Infinity', '1e999']]))
    test('CXL-10 | =1+1 and =cmd() | text, never a live formula', async () => {
      const x = await one('csv-excel', csv('=1+1,=cmd()'))
      expect(await part(x, 'xl/worksheets/sheet1.xml')).not.toContain('<f>')
      expect(await cells('=1+1,=cmd()')).toEqual([['=1+1', '=cmd()']])
    })
  })
  describe('CSV shapes', () => {
    test('CXL-11 | quoted comma, quote, line break | 1 cell each', async () =>
      expect(await cells('"a,b","say ""hi""","x\ny"')).toEqual([['a,b', 'say "hi"', 'x\ny']]))
    test('CXL-12 | tab, semicolon and pipe files | columns found', async () => {
      expect(await cells('a\tb\nc\td', 'x.tsv')).toEqual([
        ['a', 'b'],
        ['c', 'd'],
      ])
      for (const s of [';', '|'])
        expect(await cells(`a${s}b\nc${s}d`)).toEqual([
          ['a', 'b'],
          ['c', 'd'],
        ])
    })
    test('CXL-13 | file starts with a BOM | BOM is not in the first cell', async () => expect(await cells('\ufeffname,age')).toEqual([['name', 'age']]))
    test('CXL-14 | Windows, Unix and old Mac line ends | same rows', async () => {
      for (const nl of ['\r\n', '\n', '\r'])
        expect(await cells(`a,b${nl}c,d${nl}`)).toEqual([
          ['a', 'b'],
          ['c', 'd'],
        ])
    })
    test('CXL-15 | blank lines | skipped', async () => expect(await cells('a\n\n\nb\n')).toEqual([['a'], ['b']]))
    test('CXL-16 | rows of different length | short rows padded, nothing lost', async () =>
      expect(await cells('a\nb,c,d')).toEqual([
        ['a', null, null],
        ['b', 'c', 'd'],
      ]))
    test('CXL-17 | Vietnamese, emoji, <, & | unchanged', async () => expect(await cells('dâu 🍓,<b>&')).toEqual([['dâu 🍓', '<b>&']]))
    test('CXL-18 | control characters in a cell | file is still valid XML', async () => {
      const files = await unzip(await one('csv-excel', csv('a\u0001b\u000bc,ok')))
      for (const [name, b] of Object.entries(files))
        if (name.endsWith('.xml'))
          expect([name, new DOMParser().parseFromString(new TextDecoder().decode(b), 'text/xml').querySelector('parsererror')]).toEqual([name, null])
    })
    test('CXL-19 | empty file | workbook with an empty sheet', async () => expect(await cells('')).toEqual([]))
    test('CXL-20 | 5000 rows | all rows', async () => expect(await cells(Array.from({ length: 5000 }, (_, i) => i).join('\n'))).toHaveLength(5000))
  })
  test('CXL-21 | sales.2024.csv | sales.2024.xlsx', async () => expect((await one('csv-excel', csv('a', 'sales.2024.csv'))).name).toBe('sales.2024.xlsx'))
})

describe('CSV to JSON', () => {
  const rows = async (s: string) => JSON.parse(await (await one('csv-json', csv(s))).text())
  test('CJS-01 | header and 2 rows | 2 objects', async () =>
    expect(await rows('id,name\n1,An\n2,Bo')).toEqual([
      { id: '1', name: 'An' },
      { id: '2', name: 'Bo' },
    ]))
  test('CJS-02 | 007 and long numbers | exact text', async () =>
    expect(await rows('id\n007\n12345678901234567890')).toEqual([{ id: '007' }, { id: '12345678901234567890' }]))
  test('CJS-03 | same header twice | both values kept', async () => expect(Object.values((await rows('a,a\n1,2'))[0])).toEqual(['1', '2']))
  test('CJS-04 | row longer than the header | extra value kept', async () => expect(JSON.stringify(await rows('a\n1,2'))).toContain('"2"'))
  test('CJS-05 | row shorter than the header | row kept', async () => expect(await rows('a,b\n1')).toEqual([{ a: '1' }]))
  test('CJS-06 | header only, empty file | empty list', async () => {
    expect(await rows('a,b')).toEqual([])
    expect(await rows('')).toEqual([])
  })
  test('CJS-07 | BOM before the first header | clean key', async () => expect(await rows('\ufeffid\n1')).toEqual([{ id: '1' }]))
  test('CJS-08 | data.csv | data.json, JSON type', async () => {
    const f = await one('csv-json', csv('a\n1'))
    expect([f.name, f.type]).toEqual(['data.json', 'application/json'])
  })
})

describe('Markdown to HTML', () => {
  const html = async (s: string) => dom(await one('md-html', fileOf(s, 'notes.md')))
  test('MHT-01 | heading, list, table, code | matching tags', async () => {
    const d = await html('# T\n\n- a\n- b\n\n|x|y|\n|-|-|\n|1|2|\n\n```\ncode\n```')
    expect([
      d.querySelector('h1')?.textContent,
      d.querySelectorAll('li').length,
      d.querySelectorAll('td').length,
      d.querySelector('pre code')?.textContent,
    ]).toEqual(['T', 2, 2, 'code\n'])
  })
  test('MHT-02 | bare web address | becomes a link', async () =>
    expect((await html('see https://example.com now')).querySelector('a')?.href).toBe('https://example.com/'))
  test('MHT-03 | raw HTML with onerror and script | shown as text', async () => {
    const d = await html('<img src=x onerror=alert(1)>\n\n<script>alert(1)</script>')
    expect(d.querySelector('img, script')).toBeNull()
  })
  test('MHT-04 | javascript:, vbscript: and data:text/html links | not links', async () => {
    for (const u of ['javascript:alert(1)', 'JaVaScRiPt:alert(1)', 'vbscript:x', 'data:text/html,x'])
      expect((await html(`[x](${u})`)).querySelector('a')).toBeNull()
  })
  test('MHT-05 | empty file | empty page', async () => expect((await html('')).body.textContent?.trim()).toBe(''))
  test('MHT-06 | Vietnamese and emoji | unchanged', async () => expect((await html('dâu tây 🍓')).body.textContent?.trim()).toBe('dâu tây 🍓'))
})
