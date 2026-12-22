import { isRotatedGeometryRun, type LocalDocumentHandle, type PageLayout, type PageRenderRaster, type PageTextSnapshot } from '@embedpdf/engine'
import { engine } from './viewers/pdfium'
import { rename } from './files'
import type { Tick } from './convert'

// One glyph's ink and lean, read off the page render: the engine reports no font weight or style.
type Mark = { c: string; ink: number; slant: number }
// A word on one line, in page space: points from the page's top-left, y down. `glue`: a joined line-end hyphen follows.
type Word = { text: string; x: number; right: number; top: number; bottom: number; size: number; marks: Mark[]; bold: boolean; italic: boolean; glue: boolean }
type Line = Word[]
type Para = Line[]
type Page = { width: number; height: number; words: Word[] }
type Box = { x: number; y: number; width: number; height: number }
// One glyph off the text layer, before cleanup. `run`: its layout run, 1 font on 1 line.
export type Glyph = { text: string; loose: Box; tight?: Box; size: number; top: number; space: boolean; run: number }

const NO_TEXT = 'No text found in this PDF. It looks scanned, so there is nothing to convert.'
// Render scale for reading glyph style: 1 misses about 1 in 3 italic words in 12pt text, 2 misses none.
const SCALE = 2

async function withDoc<T>(file: File, fn: (doc: LocalDocumentHandle, pages: PageLayout[]) => Promise<T>): Promise<T> {
  const doc = await engine.open({ kind: 'bytes', bytes: new Uint8Array(await file.arrayBuffer()) })
  try {
    return await fn(doc, (await doc.pages.list()).pages)
  } finally {
    await doc.close()
  }
}

// Text offset of a character boundary: charMap anchors mark where characters stop mapping 1:1 to text.
function offset(t: PageTextSnapshot, c: number) {
  let a: readonly [number, number] = [0, 0]
  for (const m of t.charMap ?? []) {
    if (m[0] > c) break
    a = m
  }
  return a[1] + c - a[0]
}

function mark(px: PageRenderRaster, box: Box, c: string, size: number): Mark {
  const d = new Uint8Array(px.data)
  const b = px.transform.pageToPixels(box)
  const x0 = Math.max(0, Math.floor(b.x)),
    y0 = Math.max(0, Math.floor(b.y))
  const x1 = Math.min(px.width, Math.ceil(b.x + b.width)),
    y1 = Math.min(px.height, Math.ceil(b.y + b.height))
  let s = 0,
    sx = 0,
    sy = 0,
    sxy = 0,
    syy = 0
  for (let y = y0; y < y1; y++)
    for (let x = x0; x < x1; x++) {
      const i = y * px.stride + x * 4
      const v = 255 - (d[i] + d[i + 1] + d[i + 2]) / 3
      s += v
      sx += v * x
      sy += v * y
      sxy += v * x * y
      syy += v * y * y
    }
  const vary = s ? syy - (sy * sy) / s : 0
  return { c, ink: s / (size * size), slant: vary ? -(sxy - (sx * sy) / s) / vary : 0 }
}

// Leaked glyph ids from fonts with no ToUnicode map, in the Mac TrueType glyph order: glyph 36 is 'A', so the text is code + 29.
const unshift = (t: string) =>
  t.replace(/\S/gu, (c) => {
    const n = c.codePointAt(0)!
    return n >= 3 && n <= 97 ? String.fromCharCode(n + 29) : ''
  })

// How much a run reads like words in any Latin script language: the share of letters that are vowels plus the share of words
// that have one, so 0 to 2. Normal text scores over 1, so twice its score is out of reach and it is never decoded.
function wordy(s: string) {
  const n = s.match(/\p{L}/gu)?.length ?? 0,
    ws = s.match(/\p{L}{2,}/gu) ?? []
  return { n, score: (n && (s.match(/[aeiou]/gi)?.length ?? 0) / n) + (ws.length && ws.filter((w) => /[aeiou]/i.test(w)).length / ws.length) }
}

// Real prose has function words, acronym runs ("DDL DML" would decode to "aai aji") do not; English and Indonesian.
const COMMON = /\b(the|and|of|to|in|is|for|with|this|that|on|are|by|or|as|from|dan|yang|di|ini|untuk|dengan|dari|pada|adalah)\b/
// Control, private use and lone surrogate code points and U+FFFD: icon and figure glyphs with no text, shown as boxes. Whitespace controls stay.
// oxlint-disable-next-line no-control-regex
const BOX = /[\0-\x08\x0e-\x1f\x7f-\x9f\p{Co}\p{Cs}\uFFFD]/gu
// TeX draws an accent as its own glyph over the letter; each spacing accent maps to its combining mark.
const ACCENT = new Map(
  [...'¨´`^~ˆ˜¸ˇ˘˙˚˝¯˛'].map((c, i) => [c, '\u0308\u0301\u0300\u0302\u0303\u0302\u0303\u0327\u030C\u0306\u0307\u030A\u030B\u0304\u0328'[i]]),
)

export function cleanGlyphs(gs: Glyph[]): Glyph[] {
  const runs = new Map<number, string>()
  for (const g of gs) runs.set(g.run, (runs.get(g.run) ?? '') + g.text)
  const fix = new Set(
    [...runs]
      .filter(([, t]) => {
        const o = wordy(t),
          d = wordy(unshift(t))
        return d.n >= 4 && d.score >= 1.2 && d.score > o.score * 2 && COMMON.test(unshift(t))
      })
      .map(([r]) => r),
  )
  // Decoding comes before the box filter: a leaked space, digit or comma is a control char (glyph 3 to 31).
  const out = gs.flatMap((g) => {
    const text = (fix.has(g.run) ? unshift(g.text) : g.text).replace(BOX, '')
    return text || !g.text ? [{ ...g, text }] : []
  })
  const box = (g: Glyph) => g.tight ?? g.loose
  const gone = new Set<Glyph>()
  for (const a of out) {
    const mark = ACCENT.get(a.text)
    if (!mark) continue
    const ab = box(a),
      cx = ab.x + ab.width / 2,
      cy = ab.y + ab.height / 2
    const below = a.text === '¸' || a.text === '˛'
    let base: Glyph | undefined,
      near = Infinity
    for (const b of out) {
      const bb = box(b)
      // How far the accent's center sits above the letter's top, or below its bottom for a cedilla or ogonek.
      const d = below ? cy - bb.y - bb.height : bb.y - cy
      if (gone.has(b) || ACCENT.has(b.text) || !/\p{L}/u.test(b.text) || cx < bb.x || cx > bb.x + bb.width || d < 0 || d > a.size * 0.5 || d >= near) continue
      base = b
      near = d
    }
    if (!base) continue
    // TeX puts accents on a dotless i, so an accented ı is an i.
    base.text = (base.text.replace('ı', 'i') + mark).normalize('NFC')
    gone.add(a)
  }
  return out.filter((g) => !gone.has(g))
}

const same = (a?: Box, b?: Box) => a?.x === b?.x && a?.y === b?.y && a?.width === b?.width && a?.height === b?.height

async function readPage(doc: LocalDocumentHandle, p: PageLayout, styled: boolean): Promise<Page> {
  const page = doc.page(p.ref)
  const [layout, text, px] = await Promise.all([
    page.text.layout(),
    page.text.get(),
    styled ? page.render.raw({ viewport: { kind: 'scale', scale: SCALE }, background: 'white', includeAnnotations: false }) : undefined,
  ])
  const glyphs: Glyph[] = []
  layout.runs.forEach((r, run) => {
    // shortcut: rotated text is skipped, upgrade if vertical or turned text matters.
    if (isRotatedGeometryRun(r)) return
    r.glyphs.forEach((g, k) => {
      const t = text.text.slice(offset(text, r.start + k), offset(text, r.start + k + 1)).replace(/[\r\n]/g, '')
      // A glyph that stands for many characters (ffi, an emoji) comes once per character, with the same boxes each time.
      // Both boxes must match: TeX sets an accent and its letter in the same loose box.
      const q = r.glyphs[k - 1]
      if (q && !g.space && same(q.loose, g.loose) && same(q.tight, g.tight)) return void (glyphs.at(-1)!.text += t)
      glyphs.push({ text: t, loose: g.loose, tight: g.tight, size: r.rect.height, top: r.rect.y, space: !!g.space, run })
    })
  })
  const words: Word[] = []
  let w: Word | undefined
  for (const g of cleanGlyphs(glyphs)) {
    const { text: t, loose: box, size, top } = g
    if (!t.trim()) {
      if (w && !t && !g.space && g.tight) w.glue = true
      w = undefined
      continue
    }
    // Producers split words across text objects, so a word goes on while its glyphs touch on the same line.
    if (!w || box.x - w.right > size * 0.15 || box.x < w.right - size * 0.3 || Math.abs(w.top - top) > size * 0.3 || Math.abs(w.size / size - 1) > 0.1) {
      w = { text: '', x: box.x, right: 0, top, bottom: top + size, size, marks: [], bold: false, italic: false, glue: false }
      words.push(w)
    }
    w.text += t
    w.right = box.x + box.width
    if (px && g.tight) w.marks.push(mark(px, g.tight, t, size))
  }
  const turned = p.rotation === 90 || p.rotation === 270
  return { width: turned ? p.size.height : p.size.width, height: turned ? p.size.width : p.size.height, words }
}

// Pages finish out of order under Promise.all, so progress counts completions.
function counter(tick: Tick, pages: number, steps: number, verb: string) {
  let k = 0
  return <T>(v: T) => (tick(++k / steps, `${verb} page ${k} of ${pages}`), v)
}

const median = (a: number[]) => a.sort((x, y) => x - y)[a.length >> 1]

// Each glyph is compared with the median of the same character across the document, which is mostly regular text.
function style(words: Word[]) {
  const by = new Map<string, Mark[]>()
  for (const w of words)
    for (const m of w.marks) {
      const ms = by.get(m.c)
      if (ms) ms.push(m)
      else by.set(m.c, [m])
    }
  const base = new Map([...by].map(([c, ms]) => [c, { ink: median(ms.map((m) => m.ink)), slant: median(ms.map((m) => m.slant)) }]))
  for (const w of words) {
    let ink = 0,
      ref = 0,
      lean = 0
    for (const m of w.marks) {
      const b = base.get(m.c)!
      ink += m.ink
      ref += b.ink
      lean += m.slant - b.slant
    }
    w.bold = ink > ref * 1.25
    w.italic = lean > w.marks.length * 0.06
  }
}

// Words in reading order become lines: same band, moving right.
function lines(words: Word[]): Line[] {
  const out: Line[] = []
  for (const w of words) {
    const l = out.at(-1),
      p = l?.at(-1)
    const mid = (w.top + w.bottom) / 2
    if (l && p && mid > p.top && mid < p.bottom && w.x > p.x) l.push(w)
    else out.push([w])
  }
  return out
}

// A short word has too few glyphs to judge, so it takes the style its neighbours on the line agree on.
function smooth(ls: Line[]) {
  for (const l of ls)
    l.forEach((w, i) => {
      const a = l[i - 1] ?? l[i + 1],
        b = l[i + 1] ?? a
      if (w.marks.length < 4 && a && a.bold === b.bold && a.italic === b.italic) Object.assign(w, { bold: a.bold, italic: a.italic })
    })
}

function paragraphs(ls: Line[]): Para[] {
  const right = Math.max(...ls.map((l) => l[l.length - 1].right))
  const paras: Para[] = []
  for (const l of ls) {
    const p = paras.at(-1),
      a = p?.at(-1)
    if (p && a && continues(a, l, right)) p.push(l)
    else paras.push([l])
  }
  return paras
}

// Each word with the text before it: a space, or nothing after a line-end hyphen that joins its word across the line.
const spaced = (para: Para) => para.flatMap((l, li) => l.map((w, wi) => ({ w, sep: wi || (li && !para[li - 1].at(-1)!.glue) ? ' ' : '' })))

const BULLET = /^([•◦▪●○■□‣⁃–*-]|\(?\d{1,3}[.)]|\(?[a-zA-Z][.)])$/

// The next line belongs to the same paragraph when it sits close below at the same size, and the line above
// stopped short only because the next line's first word did not fit.
function continues(a: Line, b: Line, right: number) {
  const s = a[0].size,
    gap = b[0].top - a[0].bottom
  const room = right - a[a.length - 1].right
  return gap > -s * 0.5 && gap < s * 0.5 && Math.abs(b[0].size / s - 1) < 0.1 && room < b[0].right - b[0].x + s && !BULLET.test(b[0].text)
}

// The PDF's line box is about 1.1 em for common fonts; Word wants the em size in half points.
const halfPoints = (size: number) => Math.round(size / 1.1) * 2
const twips = (pt: number) => Math.max(0, Math.round(pt * 20))
// Characters per half-point size, and the size most of them use.
const tally = (ws: Word[]) => {
  const m = new Map<number, number>()
  for (const w of ws) m.set(halfPoints(w.size), (m.get(halfPoints(w.size)) ?? 0) + w.text.length)
  return m
}
const main = (m: Map<number, number>) => [...m].reduce((a, b) => (b[1] > a[1] ? b : a))[0]

export async function toWord(file: File, tick: Tick = () => {}): Promise<File> {
  const [pages, d] = await Promise.all([
    withDoc(file, (doc, ls) => {
      const done = counter(tick, ls.length, ls.length + 1, 'Reading')
      return Promise.all(ls.map((p) => readPage(doc, p, true).then(done)))
    }),
    import('docx'),
  ])
  const words = pages.flatMap((p) => p.words)
  if (!words.length) throw new Error(NO_TEXT)
  style(words)
  const sizes = tally(words)
  const body = main(sizes),
    total = words.reduce((n, w) => n + w.text.length, 0)
  // Headings are rare: a size carrying 2%+ of the text is body copy (code, captions), and thousands of false headings stall OnlyOffice.
  const level = (hp: number) =>
    sizes.get(hp)! >= total * 0.02
      ? undefined
      : hp >= body * 1.8
        ? d.HeadingLevel.HEADING_1
        : hp >= body * 1.35
          ? d.HeadingLevel.HEADING_2
          : hp >= body * 1.12
            ? d.HeadingLevel.HEADING_3
            : undefined

  const sections = pages.map(({ width, height, words }) => {
    const size = { width: twips(width), height: twips(height) }
    if (!words.length) return { properties: { page: { size } }, children: [new d.Paragraph({})] }
    const left = Math.min(...words.map((w) => w.x)),
      right = Math.max(...words.map((w) => w.right))
    const top = Math.min(...words.map((w) => w.top)),
      bottom = Math.max(...words.map((w) => w.bottom))
    let above = top
    const ls = lines(words)
    smooth(ls)
    const children = paragraphs(ls).map((para) => {
      const hp = Math.max(...para.flat().map((w) => halfPoints(w.size)))
      const runs: { text: string; bold: boolean; italics: boolean; size: number }[] = []
      for (const { w, sep } of spaced(para)) {
        const r = runs.at(-1),
          size = halfPoints(w.size)
        if (r && r.bold === w.bold && r.italics === w.italic && r.size === size) r.text += sep + w.text
        else runs.push({ text: sep + w.text, bold: w.bold, italics: w.italic, size })
      }
      // Under 2pt of indent is glyph-box noise, not layout.
      const snap = (pt: number) => (Math.abs(pt) < 2 ? 0 : pt)
      const rest = left + snap((para[1] ?? para[0])[0].x - left),
        first = rest + snap(para[0][0].x - rest)
      const end = Math.max(...para.map((l) => l.at(-1)!.right))
      const centered = para.length === 1 && first - left > hp && Math.abs((first + end) / 2 - (left + right) / 2) < hp / 2
      const before = para[0][0].top - above
      above = Math.max(...para.at(-1)!.map((w) => w.bottom))
      return new d.Paragraph({
        // The paragraph's main size, not its biggest glyph: 1 large symbol must not make body text a heading.
        heading: level(main(tally(para.flat()))),
        alignment: centered ? d.AlignmentType.CENTER : undefined,
        spacing: { before: twips(before), after: 0 },
        indent: centered ? undefined : { left: twips(rest - left), ...(first < rest ? { hanging: twips(rest - first) } : { firstLine: twips(first - rest) }) },
        children: runs.map((r) => new d.TextRun(r)),
      })
    })
    // Word's fonts run a little taller than the PDF's, so half the bottom gap is kept as slack against spilling a page.
    const margin = { top: twips(top), left: twips(left), right: twips(width - right), bottom: twips((height - bottom) / 2) }
    return { properties: { page: { size, margin } }, children }
  })
  // The text colour is not read, so headings stay as black as the body instead of the docx default blue.
  const black = { run: { color: '000000' } }
  tick(pages.length / (pages.length + 1), 'Building Word file')
  const blob = await d.Packer.toBlob(new d.Document({ sections, styles: { default: { heading1: black, heading2: black, heading3: black } } }))
  return new File([blob], rename(file.name, '', 'docx'), { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' })
}

export async function toImages(file: File, tick: Tick = () => {}): Promise<File[]> {
  const [pngs, { zipSync }] = await Promise.all([
    withDoc(file, (doc, ls) => {
      const done = counter(tick, ls.length, ls.length > 1 ? ls.length + 1 : 1, 'Rendering')
      return Promise.all(
        ls.map(async (p) =>
          done(
            new Uint8Array(
              await (
                await (await doc.page(p.ref).render.image({ viewport: { kind: 'scale', scale: 2 }, rotation: p.rotation, format: 'png' })).blob()
              ).arrayBuffer(),
            ),
          ),
        ),
      )
    }),
    import('fflate'),
  ])
  const name = (i: number) => rename(file.name, `-p${i + 1}`, 'png')
  if (pngs.length === 1) return [new File([pngs[0]], name(0), { type: 'image/png' })]
  tick(pngs.length / (pngs.length + 1), 'Zipping images')
  // PNG is already compressed, so the zip only stores it.
  const zip = zipSync(Object.fromEntries(pngs.map((b, i) => [name(i), b])), { level: 0 })
  return [new File([zip], rename(file.name, '-images', 'zip'), { type: 'application/zip' })]
}

export async function toText(file: File, tick: Tick = () => {}): Promise<File> {
  const pages = await withDoc(file, (doc, ls) => {
    const done = counter(tick, ls.length, ls.length, 'Reading')
    return Promise.all(ls.map((p) => readPage(doc, p, false).then(done)))
  })
  if (!pages.some((p) => p.words.length)) throw new Error(NO_TEXT)
  const texts = pages.map((p) =>
    paragraphs(lines(p.words))
      .map((para) =>
        spaced(para)
          .map(({ w, sep }) => sep + w.text)
          .join(''),
      )
      .join('\n\n'),
  )
  const txt = texts.map((t, i) => `--- Page ${i + 1} ---\n\n${t}\n`).join('\n')
  return new File([txt], rename(file.name, '', 'txt'), { type: 'text/plain' })
}
