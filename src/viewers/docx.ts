import { renderAsync } from 'docx-preview'
import type { Mount } from '.'

const show: Mount = async (el, file) => {
  await renderAsync(file, el)
}
export default show

export const printable = true
