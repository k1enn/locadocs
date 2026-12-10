import { mount, unmount } from 'svelte'
import type { Mount } from '.'
import Image from './Image.svelte'

const show: Mount = async (el, file) => {
  const c = mount(Image, { target: el, props: { file } })
  return () => unmount(c)
}
export default show
