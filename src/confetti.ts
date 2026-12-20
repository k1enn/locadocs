import { motifs, type MotifName } from './motifs'

// One shared canvas; the rAF loop runs only while particles live, so idle costs nothing.
type P = {
  x: number
  y: number
  vx: number
  vy: number
  a: number
  va: number
  f: number
  vf: number
  s: number
  life: number
  img?: HTMLCanvasElement
  color: string
}

const MAX = 160
const PAPER = ['#d7263d', '#f8c8d4', '#f08fa8', '#ffd66b', '#a3122a']
// 6 in 10 are paper bits, the rest are motifs: hearts most, then berries and bows
const MIX: (MotifName | null)[] = [null, null, null, null, null, null, 'heart', 'heart', 'berry', 'bow']
const ps: P[] = []
let cv: HTMLCanvasElement | undefined
let ctx: CanvasRenderingContext2D
let sprites: Record<MotifName, HTMLCanvasElement>
let running = false
let dpr = 1
let last = 0

// Motifs are rasterized once: drawImage of a bitmap is far cheaper than filling paths every frame.
const sprite = (name: MotifName) => {
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const x = c.getContext('2d')!
  x.scale(2, 2)
  for (const [fill, d] of motifs[name]) {
    x.fillStyle = fill
    x.fill(new Path2D(d))
  }
  return c
}

function tick(t: number) {
  const dt = Math.min((t - last) / 16.7, 3)
  last = t
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.clearRect(0, 0, cv!.width, cv!.height)
  for (let i = ps.length; i--;) {
    const p = ps[i]
    p.life -= dt
    if (p.life <= 0) {
      ps[i] = ps[ps.length - 1]
      ps.pop()
      continue
    }
    // air drag caps the fall speed, so bits drift down instead of dropping
    p.vx *= 0.985 ** dt
    p.vy = (p.vy + 0.2 * dt) * 0.97 ** dt
    p.f += p.vf * dt
    p.x += (p.vx + Math.sin(p.f) * 0.7) * dt
    p.y += p.vy * dt
    p.a += p.va * dt
    // squash one axis by cos(flip) to fake a 3D tumble; motifs tumble less so they stay readable
    const k = p.img ? 0.7 + 0.3 * Math.cos(p.f) : Math.cos(p.f)
    const c = Math.cos(p.a) * dpr
    const s = Math.sin(p.a) * dpr
    ctx.globalAlpha = Math.min(1, p.life / 25)
    ctx.setTransform(c, s, -s * k, c * k, p.x * dpr, p.y * dpr)
    if (p.img) ctx.drawImage(p.img, -p.s / 2, -p.s / 2, p.s, p.s)
    else {
      ctx.fillStyle = p.color
      ctx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2)
    }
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
    sprites = { berry: sprite('berry'), bow: sprite('bow'), heart: sprite('heart') }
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
  for (let k = Math.min(n, MAX - ps.length); k-- > 0;) {
    const a = Math.random() * Math.PI * 2
    const v = power * (0.4 + Math.random() * 0.6)
    const m = MIX[Math.floor(Math.random() * MIX.length)]
    ps.push({
      x,
      y,
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v - up,
      a,
      va: (Math.random() - 0.5) * 0.2,
      f: Math.random() * Math.PI * 2,
      vf: (m ? 0.05 : 0.12) + Math.random() * 0.1,
      s: m ? 16 + Math.random() * 12 : 8 + Math.random() * 6,
      life: 90 + Math.random() * 60,
      img: m ? sprites[m] : undefined,
      color: PAPER[k % PAPER.length],
    })
  }
}
