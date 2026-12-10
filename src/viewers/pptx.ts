import { PptxViewer, RECOMMENDED_ZIP_LIMITS } from '@aiden0z/pptx-renderer'
import type { Mount } from '.'

// Not printable: slides render windowed (lazy), so print would only catch the visible few; Exact PDF covers it.
const show: Mount = async (el, file) => {
  const v = await PptxViewer.open(await file.arrayBuffer(), el, {
    zipLimits: RECOMMENDED_ZIP_LIMITS,
    lazySlides: true,
    lazyMedia: true,
    listOptions: { windowed: true },
  })
  return () => v.destroy()
}
export default show
