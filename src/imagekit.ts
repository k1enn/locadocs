import { rename } from './files'

export type Format = 'png' | 'jpeg' | 'webp' | 'avif'
// quality is 1..100 and ignored for png; height always follows width at the source ratio.
export type Settings = { format: Format; quality: number; width: number }

export const FORMATS: Format[] = ['png', 'jpeg', 'webp', 'avif']
export const MAX = 16384

export const heightFor = (img: HTMLImageElement, width: number) =>
  Math.max(1, Math.round((width * img.naturalHeight) / img.naturalWidth))

function avif(px: ImageData, quality: number): Promise<Blob> {
  const w = new Worker(new URL('./viewers/avif.worker.ts', import.meta.url), { type: 'module' })
  return new Promise<Blob>((ok, fail) => {
    w.onmessage = (e) => (e.data instanceof ArrayBuffer ? ok(new Blob([e.data], { type: 'image/avif' })) : fail(new Error(e.data)))
    w.onerror = (e) => fail(new Error(e.message || 'AVIF worker failed to load'))
    w.postMessage({ px, quality }, [px.data.buffer])
  }).finally(() => w.terminate())
}

// <img> already decoded every input (SVG rasterizes, GIF gives its current frame), so one canvas path covers all.
export async function encode(img: HTMLImageElement, s: Settings): Promise<Blob> {
  const canvas = new OffscreenCanvas(s.width, heightFor(img, s.width))
  const ctx = canvas.getContext('2d')!
  ctx.imageSmoothingQuality = 'high'
  // JPEG has no alpha, and transparent pixels would turn black.
  if (s.format === 'jpeg') {
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
  }
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
  if (s.format === 'avif') return avif(ctx.getImageData(0, 0, canvas.width, canvas.height), s.quality)
  const blob = await canvas.convertToBlob({ type: `image/${s.format}`, quality: s.quality / 100 })
  // Browsers silently fall back to PNG for types they cannot encode.
  if (blob.type !== `image/${s.format}`) throw new Error(`This browser cannot make ${s.format.toUpperCase()}`)
  return blob
}

export async function reencode(file: File, format: Format): Promise<File> {
  const img = new Image()
  img.src = URL.createObjectURL(file)
  try {
    await img.decode()
    // SVGs without width/height decode with no natural size.
    if (!img.naturalWidth) throw new Error(`${file.name} has no pixel size, so it cannot be converted`)
    const blob = await encode(img, { format, quality: 80, width: img.naturalWidth })
    return new File([blob], rename(file.name, '', format === 'jpeg' ? 'jpg' : format), { type: blob.type })
  } finally {
    URL.revokeObjectURL(img.src)
  }
}
