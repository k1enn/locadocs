export type Kind = 'pdf' | 'docx' | 'xlsx' | 'pptx' | 'md' | 'csv' | 'text' | 'image'

const byExt: Record<string, Kind> = {
  pdf: 'pdf',
  docx: 'docx',
  xlsx: 'xlsx',
  pptx: 'pptx',
  md: 'md',
  markdown: 'md',
  csv: 'csv',
  tsv: 'csv',
  txt: 'text',
  json: 'text',
  xml: 'text',
  log: 'text',
  png: 'image',
  jpg: 'image',
  jpeg: 'image',
  webp: 'image',
  avif: 'image',
  gif: 'image',
  bmp: 'image',
  svg: 'image',
}

// Picker `accept` list for the given kinds.
export const extsOf = (kinds: Kind[]) =>
  Object.keys(byExt)
    .filter((e) => kinds.includes(byExt[e]))
    .map((e) => `.${e}`)
    .join(',')

// PDF by magic bytes (misnamed files are common); OOXML zips and text formats by extension.
export async function kindOf(file: File): Promise<Kind | null> {
  if ((await file.slice(0, 1024).text()).includes('%PDF-')) return 'pdf'
  const ext = file.name.split('.').pop()!.toLowerCase()
  // hasOwn: "a.constructor" would find the member every object inherits
  return Object.hasOwn(byExt, ext) ? byExt[ext] : null
}
