import encode from '@jsquash/avif/encode.js'

// One job per worker; the page terminates it after the reply, which frees the wasm heap and pthreads.
onmessage = async (e: MessageEvent<{ px: ImageData; quality: number }>) => {
  try {
    const buf = await encode(e.data.px, { quality: e.data.quality })
    postMessage(buf, { transfer: [buf] })
  } catch (err) {
    postMessage(String(err))
  }
}
