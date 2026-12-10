import { mount, unmount } from 'svelte'
import type { Mount } from '.'
import Pdf from './Pdf.svelte'

const show: Mount = async (el, file) => {
  const c = mount(Pdf, { target: el, props: { file } })
  return () => unmount(c)
}
export default show
