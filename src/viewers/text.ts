import type { Mount } from '.'

const show: Mount = async (el, file) => {
  el.append(Object.assign(document.createElement('pre'), { textContent: await file.text() }))
}
export default show

export const printable = true
