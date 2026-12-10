import readExcelFile from 'read-excel-file/browser'
import type { Mount } from '.'
import { table } from './table'

const show: Mount = async (el, file) => {
  for (const { sheet, data } of await readExcelFile(file)) {
    el.append(Object.assign(document.createElement('h2'), { textContent: sheet }), table(data))
  }
}
export default show

export const printable = true
