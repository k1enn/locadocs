import Papa from 'papaparse'
import type { Mount } from '.'
import { table } from './table'

export const parse = <T>(file: File, config: Papa.ParseConfig = {}) =>
  new Promise<T[]>((resolve, error) => Papa.parse<T, File>(file, { ...config, skipEmptyLines: true, complete: (r) => resolve(r.data), error }))

const show: Mount = async (el, file) => {
  el.append(table(await parse<string[]>(file)))
}
export default show

export const printable = true
