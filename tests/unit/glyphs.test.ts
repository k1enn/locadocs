import { describe, expect, test } from 'vitest'
import { cleanGlyphs, type Glyph } from '../../src/pdfconvert'

const g = (text: string, x = 0, over: Partial<Glyph> = {}): Glyph => ({
  text,
  loose: { x, y: 10, width: 6, height: 10 },
  size: 10,
  top: 10,
  space: false,
  run: 0,
  ...over,
})
const line = (s: string, run = 0) => [...s].map((c, i) => g(c, i * 6, { run }))
const text = (gs: Glyph[]) =>
  cleanGlyphs(gs)
    .map((x) => x.text)
    .join('')
// The reverse of the decode: what a font without a text map leaks for this string.
const leak = (s: string) => [...s].map((c) => String.fromCharCode(c.charCodeAt(0) - 29)).join('')
// An accent glyph whose center sits `gap` above the top of the letter at x.
const above = (c: string, x = 0, gap = 1) => g(c, x, { loose: { x, y: 10 - gap - 1, width: 6, height: 2 } })
const below = (c: string, gap = 1) => g(c, 0, { loose: { x: 0, y: 20 + gap - 1, width: 6, height: 2 } })

describe('PDF text cleanup', () => {
  describe('glyphs without text', () => {
    test('GLY-01 | no glyphs | empty', () => expect(cleanGlyphs([])).toEqual([]))
    test('GLY-02 | plain text | unchanged', () => expect(text(line('Hello, World 42!'))).toBe('Hello, World 42!'))
    const drop = {
      'control U+0001': '\u0001',
      'delete U+007F': '\u007f',
      'control U+009F': '\u009f',
      'private use U+E000': '\ue000',
      'private use U+F8FF': '\uf8ff',
      'broken surrogate': '\ud83c',
      'replacement U+FFFD': '\ufffd',
    }
    Object.entries(drop).forEach(([what, c], i) => test(`GLY-0${3 + i} | ${what} between letters | dropped`, () => expect(text(line(`a${c}b`))).toBe('ab')))
    test('GLY-10 | tab, no break space, emoji and CJK | kept', () => expect(text([g('\t'), g('\u00a0'), g('🍓'), g('日')])).toBe('\t\u00a0🍓日'))
    test('GLY-11 | glyph with empty text (joined hyphen) | kept as a marker', () => expect(cleanGlyphs([g('')])).toHaveLength(1))
    test('GLY-12 | icon inside a longer glyph text | only the icon goes', () => expect(text([g('a\ue000b')])).toBe('ab'))
  })

  describe('accents drawn as separate glyphs (TeX)', () => {
    const pairs: [string, string, string][] = [
      ['¨', 'u', 'ü'],
      ['´', 'e', 'é'],
      ['`', 'a', 'à'],
      ['^', 'o', 'ô'],
      ['~', 'n', 'ñ'],
      ['ˆ', 'e', 'ê'],
      ['˜', 'a', 'ã'],
      ['ˇ', 's', 'š'],
      ['˘', 'a', 'ă'],
      ['˙', 'z', 'ż'],
      ['˚', 'a', 'å'],
      ['˝', 'o', 'ő'],
      ['¯', 'u', 'ū'],
    ]
    pairs.forEach(([a, l, want], i) => test(`GLY-${13 + i} | ${a} over ${l} | ${want}`, () => expect(text([above(a), g(l)])).toBe(want)))
    test('GLY-26 | ¸ under c | ç', () => expect(text([g('c'), below('¸')])).toBe('ç'))
    test('GLY-27 | ˛ under a | ą', () => expect(text([g('a'), below('˛')])).toBe('ą'))
    test('GLY-28 | ´ over dotless ı | í', () => expect(text([above('´'), g('ı')])).toBe('í'))
    test('GLY-29 | accent with no composed form (´ over q) | letter plus combining mark', () => expect(text([above('´'), g('q')])).toBe('q\u0301'))
    test('GLY-30 | ¸ above a letter, ´ below a letter | not joined', () => {
      expect(text([above('¸'), g('c')])).toBe('¸c')
      expect(text([g('e'), below('´')])).toBe('e´')
    })
    test('GLY-31 | accent exactly half a font size above | joined', () => expect(text([above('´', 0, 5), g('e')])).toBe('é'))
    test('GLY-32 | accent more than half a font size above | not joined', () => expect(text([above('´', 0, 5.1), g('e')])).toBe('´e'))
    test('GLY-33 | accent beside the letter | not joined', () => {
      expect(text([above('´', 7), g('e')])).toBe('´e')
      expect(text([above('´', -7), g('e')])).toBe('´e')
    })
    test('GLY-34 | accent center on the letter edge | joined', () => expect(text([above('´', 3), g('e')])).toBe('é'))
    test('GLY-35 | accent over a digit or space | not joined', () => {
      expect(text([above('^'), g('2')])).toBe('^2')
      expect(text([above('^'), g(' ')])).toBe('^ ')
    })
    test('GLY-36 | 2 letters stacked under 1 accent | the nearest letter takes it', () => {
      const far = g('o', 0, { loose: { x: 0, y: 12, width: 6, height: 10 } })
      expect(text([above('´'), far, g('e')])).toBe('oé')
      expect(text([above('´'), g('e'), far])).toBe('éo')
    })
    test('GLY-37 | 2 accents for 2 letters | each letter gets its own', () => expect(text([above('´'), g('e'), above('`', 6), g('a', 6)])).toBe('éà'))
    test('GLY-38 | tight box differs from the loose box | the tight box decides', () => {
      const e = g('e', 0, { tight: { x: 0, y: 14, width: 6, height: 6 } })
      expect(text([above('´', 0, -3), e])).toBe('é')
      expect(text([above('´', 0, 5), e])).toBe('´e')
    })
    test('GLY-39 | lone accent, as in code `x` | kept', () => expect(text(line('`x`'))).toBe('`x`'))
  })

  describe('fonts that leak glyph numbers', () => {
    const prose = 'the cat and the dog are in this house'
    test('GLY-40 | English prose leaked as glyph numbers | decoded', () => expect(text(line(leak(prose)))).toBe(prose))
    test('GLY-41 | Indonesian prose leaked | decoded', () =>
      expect(text(line(leak('dan yang untuk dengan adalah ini')))).toBe('dan yang untuk dengan adalah ini'))
    test('GLY-42 | leaked digits, comma and capitals next to prose | decoded too', () =>
      expect(text(line(leak('This is the year 2024, ok')))).toBe('This is the year 2024, ok'))
    test('GLY-43 | normal prose | never decoded', () => expect(text(line(prose))).toBe(prose))
    test('GLY-44 | acronyms (DDL DML SQL TCP) | never decoded', () => expect(text(line('DDL DML SQL TCP HTTP'))).toBe('DDL DML SQL TCP HTTP'))
    test('GLY-45 | Vietnamese and other accented prose | never decoded', () =>
      expect(text(line('Cộng hòa xã hội chủ nghĩa Việt Nam'))).toBe('Cộng hòa xã hội chủ nghĩa Việt Nam'))
    test('GLY-46 | leaked run with under 4 letters | left alone', () => expect(text(line('QRW'))).toBe('QRW'))
    test('GLY-47 | leaked words with no common word | left alone', () => {
      const s = leak('zebra banana potato').replace(/[^A-Z]/g, ' ')
      expect(text(line(s))).toBe(s)
    })
    test('GLY-48 | 1 leaked run beside 1 normal run | only the leaked run is decoded', () =>
      expect(text([...line(leak(prose), 1), ...line(' DDL DML', 2)])).toBe(prose + ' DDL DML'))
    test('GLY-49 | leaked code with no letter in the table | dropped', () => expect(text([...line(leak(prose)), g('é', 300)])).toBe(prose))
    test('GLY-50 | highest leaked code (97) | decoded to ~', () => expect(text([...line(leak(prose)), g('a', 300)])).toBe(prose + '~'))
  })

  test('GLY-51 | any cleanup | input glyphs are not changed', () => {
    const input = [above('´'), g('e'), g('\ue000')]
    const copy = structuredClone(input)
    cleanGlyphs(input)
    expect(input).toEqual(copy)
  })
})
