// Diagnostics panel, loaded on demand so the home page pays nothing for it.
import { mount, unmount } from 'svelte'
import Diagnostics from './Diagnostics.svelte'

export const hint = () =>
  console.log(
    '%c🍓 mảnh 2/3: %cbVZcbWJbUF9te0RH\n%cmảnh 1 trốn trong mã nguồn trang. mảnh 3 ở #2312.\nkhóa: ngày mình hẹn nhau, 4 chữ số.',
    'color:#d7263d;font-weight:700',
    'font:700 14px monospace',
    'color:#8b5e4a',
  )

let box: ReturnType<typeof mount> | undefined
export const open = () => {
  box ??= mount(Diagnostics, {
    target: document.body,
    props: {
      onclose: () => {
        if (box) unmount(box)
        box = undefined
      },
    },
  })
}
