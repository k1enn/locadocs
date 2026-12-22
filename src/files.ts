export function save(files: File[]) {
  for (const f of files) {
    const url = URL.createObjectURL(f)
    Object.assign(document.createElement('a'), { href: url, download: f.name }).click()
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
  }
}

// "report.final.pdf" -> "report.final-merged.pdf"; a leading dot is part of the name: ".md" -> ".md.html"
export const rename = (name: string, suffix: string, ext: string) => `${name.replace(/(?!^)\.[^.]+$/, '')}${suffix}.${ext}`

export const bytes = (b: number) => (b < 1024 ? `${b} B` : b < 1048576 ? `${Math.round(b / 1024)} KB` : `${(b / 1048576).toFixed(1)} MB`)

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`)
const style = `body{max-width:46rem;margin:2rem auto;padding:0 1rem;font:16px/1.7 system-ui,sans-serif;color:#5b3a33}
h1,h2,h3{color:#a3122a;line-height:1.3}a{color:#a3122a}img{max-width:100%}
pre{padding:1rem;border-radius:12px;background:#dcefe0;white-space:pre-wrap}code{font-family:ui-monospace,monospace}
blockquote{margin:1rem 0;padding:.2rem 1rem;border-left:4px solid #f8c8d4;background:#fff1f4}
table{border-collapse:collapse}td,th{padding:4px 10px;border:1px solid #fde1e8}`

// Standalone page for HTML exports; `body` is trusted converter output, the title comes from a file name.
export const htmlPage = (name: string, body: string) =>
  new File(
    [
      `<!doctype html>\n<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${esc(name)}</title><style>${style}</style></head>\n<body>\n${body}</body></html>\n`,
    ],
    rename(name, '', 'html'),
    { type: 'text/html' },
  )
