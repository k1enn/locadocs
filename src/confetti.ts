// One shared canvas; the rAF loop runs only while particles live, so idle costs nothing.
type P = { x: number; y: number; vx: number; vy: number; a: number; va: number; s: number; life: number; img: HTMLCanvasElement }

const MAX = 120
const ps: P[] = []
let cv: HTMLCanvasElement | undefined
let ctx: CanvasRenderingContext2D
let sprites: HTMLCanvasElement[]
let running = false
let dpr = 1
let last = 0

// Emoji are rasterized once: drawImage of a bitmap is far cheaper than fillText every frame.
const sprite = (g: string) => {
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const x = c.getContext('2d')!
  x.font = '48px serif'
  x.textAlign = 'center'
  x.textBaseline = 'middle'
  x.fillText(g, 32, 36)
  return c
}

function tick(t: number) {
  const dt = Math.min((t - last) / 16.7, 3)
  last = t
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.clearRect(0, 0, cv!.width, cv!.height)
  for (let i = ps.length; i--; ) {
    const p = ps[i]
    p.life -= dt
    if (p.life <= 0) {
      ps[i] = ps[ps.length - 1]
      ps.pop()
      continue
    }
    p.vx *= 0.985
    p.vy += 0.22 * dt
    p.x += p.vx * dt
    p.y += p.vy * dt
    p.a += p.va * dt
    const c = Math.cos(p.a) * dpr
    const s = Math.sin(p.a) * dpr
    ctx.globalAlpha = Math.min(1, p.life / 25)
    ctx.setTransform(c, s, -s, c, p.x * dpr, p.y * dpr)
    ctx.drawImage(p.img, -p.s / 2, -p.s / 2, p.s, p.s)
  }
  if (ps.length) requestAnimationFrame(tick)
  else running = false
}

export function confetti(x: number, y: number, { n = 14, power = 4, up = 2 } = {}) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
  if (!cv) {
    cv = document.body.appendChild(document.createElement('canvas'))
    cv.className = 'fx'
    cv.setAttribute('aria-hidden', 'true')
    ctx = cv.getContext('2d')!
    sprites = [...'🎀💗✨'].map(sprite)
  }
  if (!running) {
    dpr = devicePixelRatio || 1
    const w = Math.round(innerWidth * dpr)
    const h = Math.round(innerHeight * dpr)
    if (cv.width !== w || cv.height !== h) [cv.width, cv.height] = [w, h]
    running = true
    last = performance.now()
    requestAnimationFrame(tick)
  }
  for (let k = Math.min(n, MAX - ps.length); k-- > 0; ) {
    const a = Math.random() * Math.PI * 2
    const v = power * (0.4 + Math.random() * 0.6)
    ps.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - up, a, va: (Math.random() - 0.5) * 0.2, s: 14 + Math.random() * 12, life: 70 + Math.random() * 50, img: sprites[k % 3] })
  }
}
