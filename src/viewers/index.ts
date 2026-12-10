import type { Kind } from '../kind'

// Every viewer owns its library and fills `el`; the cleanup it returns runs when the file closes.
export type Mount = (el: HTMLElement, file: File) => Promise<void | (() => void)>
export type Viewer = { default: Mount; printable?: boolean }

export const viewers: Record<Kind, () => Promise<Viewer>> = {
  pdf: () => import('./pdf'),
  docx: () => import('./docx'),
  xlsx: () => import('./xlsx'),
  pptx: () => import('./pptx'),
  md: () => import('./md'),
  csv: () => import('./csv'),
  text: () => import('./text'),
  image: () => import('./image'),
}
