import MarkdownIt from 'markdown-it'
import type { Mount } from '.'

// html: false (default) escapes raw HTML, and markdown-it drops javascript: links.
export const md = new MarkdownIt({ linkify: true })

const show: Mount = async (el, file) => {
  el.innerHTML = md.render(await file.text())
}
export default show

export const printable = true
