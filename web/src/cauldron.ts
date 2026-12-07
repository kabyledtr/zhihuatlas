// La marmite du « 广告熬制 » (ads.ts) : une marmite en porcelaine bleu et blanc (web/public/cauldron/pot.webp), et
// par-dessus, sur un canvas, le liquide qui tourne, des bulles, de la vapeur. Les ingrédients tombent dedans (splash), « mix » fait bouillir et tourner vite,
// « boom » fait un éclair et une gerbe d'étincelles quand la pub sort.

type Mode = 'idle' | 'mix' | 'boom'

interface Dot {
  a: number
  r: number
  s: number
}
interface Bubble {
  x: number
  y: number
  r: number
  max: number
  life: number
}
interface Ring {
  x: number
  y: number
  t: number
}
interface Spark {
  x: number
  y: number
  vx: number
  vy: number
  life: number
  hue: number
}
interface Puff {
  x: number
  y: number
  r: number
  life: number
  vx: number
}

export interface Cauldron {
  /** point où tombent les ingrédients (coordonnées de la page) */
  mouth(): { x: number; y: number }
  splash(): void
  mode(m: Mode): void
  destroy(): void
}

/** débord du canvas autour de la marmite (même valeurs que .cd-cv dans ads.css) */
const PAD_X = 90
const PAD_Y = 50
const rnd = (a: number, b: number) => a + Math.random() * (b - a)

export function mountCauldron(host: HTMLElement): Cauldron {
  const cv = document.createElement('canvas')
  cv.className = 'cd-cv'
  cv.setAttribute('aria-hidden', 'true')
  host.append(cv)
  const g = cv.getContext('2d')!
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches

  let W = 0
  let H = 0
  let dpr = 1
  const size = () => {
    // le canvas déborde du cadre de la marmite (voir .cd-cv) : la lueur et la vapeur ne sont jamais coupées net
    const r = cv.getBoundingClientRect()
    dpr = Math.min(2, devicePixelRatio || 1)
    W = r.width
    H = r.height
    cv.width = Math.round(W * dpr)
    cv.height = Math.round(H * dpr)
  }
  size()
  const ro = new ResizeObserver(size)
  ro.observe(host)
  ro.observe(cv)

  // la porcelaine (image carrée, fond transparent), un peu élargie ; la surface du liquide est mesurée sur l'image
  const pot = new Image()
  pot.src = '/cauldron/pot.webp'
  let potReady = false
  void pot.decode().then(() => (potReady = true)).catch(() => {})
  const WIDE = 1.1
  // la porcelaine n'occupe qu'une partie de l'image : on ne dessine que ce cadre (proportions de l'image)
  const CROP = { x: 0.16, y: 0.19, w: 0.68, h: 0.66 }
  const geo = () => {
    const ar = (CROP.w / CROP.h) * WIDE
    const S = Math.min((W - 2 * PAD_X) / ar, H - 2 * PAD_Y)
    const w = S * ar
    const x0 = W / 2 - w / 2
    const y0 = PAD_Y + (H - 2 * PAD_Y - S) / 2
    // surface du liquide, mesurée sur l'image (centre 0.498 / 0.343, demi-axes 0.243 / 0.068)
    const cx = x0 + ((0.498 - CROP.x) / CROP.w) * w
    const my = y0 + ((0.343 - CROP.y) / CROP.h) * S
    return { S, w, x0, y0, cx, my, R: (0.243 / CROP.w) * w, ry: (0.068 / CROP.h) * S }
  }

  const dots: Dot[] = Array.from({ length: 70 }, () => ({ a: rnd(0, Math.PI * 2), r: Math.sqrt(Math.random()) * 0.92, s: rnd(0.6, 1.4) }))
  const bubbles: Bubble[] = []
  const rings: Ring[] = []
  const sparks: Spark[] = []
  const puffs: Puff[] = []
  let mode: Mode = 'idle'
  let heat = 0 // 0 calme → 1 ébullition
  let spin = 0
  let flash = 0
  let hue = 220
  let tilt = 0
  let tiltTo = 0
  let t0 = performance.now()
  let raf = 0
  let visible = true

  const onMove = (e: PointerEvent) => {
    const r = host.getBoundingClientRect()
    tiltTo = Math.max(-1, Math.min(1, (e.clientX - r.left - r.width / 2) / (r.width / 2)))
  }
  window.addEventListener('pointermove', onMove, { passive: true })
  const io = new IntersectionObserver(([e]) => {
    visible = e.isIntersecting
    if (visible && !raf) raf = requestAnimationFrame(frame)
  })
  io.observe(host)

  function frame(now: number) {
    raf = 0
    const dt = Math.min(0.05, (now - t0) / 1000)
    t0 = now
    const want = mode === 'idle' ? 0 : 1
    heat += (want - heat) * Math.min(1, dt * 2.2)
    tilt += (tiltTo - tilt) * Math.min(1, dt * 3)
    spin += dt * (0.35 + heat * 2.6)
    flash = Math.max(0, flash - dt * 1.6)
    hue = 220 + (mode === 'mix' ? Math.sin(now / 900) * 28 : 0)

    const { S, w, x0, y0, R, cx, my, ry } = geo()
    g.setTransform(dpr, 0, 0, dpr, 0, 0)
    g.clearRect(0, 0, W, H)
    if (S < 40) return loop()
    // elle flotte doucement ; quand ça bout, elle tremble un peu
    const bob = reduce ? 0 : Math.sin(now / 1400) * 3 * (1 - heat) + (heat > 0.3 ? Math.sin(now / 45) * heat * 1.2 : 0)
    const dx = tilt * 4

    // lueur derrière la marmite
    const glow = g.createRadialGradient(cx, my + S * 0.3, S * 0.1, cx, my + S * 0.3, Math.min(S * (0.8 + heat * 0.2), cx, H - my - S * 0.3, my + S * 0.3))
    glow.addColorStop(0, `hsla(${hue}, 100%, 70%, ${0.2 + heat * 0.3 + flash * 0.5})`)
    glow.addColorStop(1, 'hsla(220, 100%, 70%, 0)')
    g.fillStyle = glow
    g.fillRect(0, 0, W, H)

    if (potReady) g.drawImage(pot, CROP.x * pot.width, CROP.y * pot.height, CROP.w * pot.width, CROP.h * pot.height, x0 + dx, y0 + bob, w, S)

    // le liquide qui bouge, posé sur celui de l'image
    const lx = cx + dx
    const ly = my + bob
    const lrx = R
    const lry = ry
    g.save()
    g.beginPath()
    g.ellipse(lx, ly, lrx, lry, 0, 0, Math.PI * 2)
    g.clip()
    const liq = g.createRadialGradient(lx - lrx * 0.2, ly - lry * 0.3, 0, lx, ly, lrx)
    liq.addColorStop(0, `hsla(${hue + 10}, 100%, ${78 + flash * 15}%, ${0.1 + heat * 0.35 + flash * 0.4})`)
    liq.addColorStop(1, `hsla(${hue + 8}, 95%, 45%, ${0.05 + heat * 0.3})`)
    g.fillStyle = liq
    g.fillRect(lx - lrx, ly - lry, lrx * 2, lry * 2)
    // tourbillon : des traits clairs qui tournent en perspective
    g.lineCap = 'round'
    for (const d of dots) {
      d.a += dt * d.s * (0.35 + heat * 3.2) * (1.15 - d.r)
      const x = lx + Math.cos(d.a) * d.r * lrx
      const y = ly + Math.sin(d.a) * d.r * lry
      const x2 = lx + Math.cos(d.a - 0.18 - heat * 0.25) * d.r * lrx
      const y2 = ly + Math.sin(d.a - 0.18 - heat * 0.25) * d.r * lry
      g.strokeStyle = `rgba(235, 245, 255, ${0.22 + heat * 0.4})`
      g.lineWidth = 1.1 + d.r * 1.3
      g.beginPath()
      g.moveTo(x2, y2)
      g.lineTo(x, y)
      g.stroke()
    }
    // spirale au centre quand ça mélange
    if (heat > 0.05) {
      g.strokeStyle = `rgba(255, 255, 255, ${heat * 0.4})`
      g.lineWidth = 2
      g.beginPath()
      for (let i = 0; i < 60; i++) {
        const k = i / 60
        const a = spin * 2 + k * Math.PI * 4
        const x = lx + Math.cos(a) * k * lrx * 0.8
        const y = ly + Math.sin(a) * k * lry * 0.8
        if (i) g.lineTo(x, y)
        else g.moveTo(x, y)
      }
      g.stroke()
    }
    // ronds de splash
    for (let i = rings.length - 1; i >= 0; i--) {
      const rg = rings[i]
      rg.t += dt
      if (rg.t > 1) {
        rings.splice(i, 1)
        continue
      }
      g.strokeStyle = `rgba(255, 255, 255, ${0.8 * (1 - rg.t)})`
      g.lineWidth = 2
      g.beginPath()
      g.ellipse(rg.x + dx, rg.y + bob, rg.t * lrx * 0.7, rg.t * lry * 0.7, 0, 0, Math.PI * 2)
      g.stroke()
    }
    // bulles
    if (!reduce && Math.random() < dt * (2 + heat * 26)) {
      const a = rnd(0, Math.PI * 2)
      const r = Math.sqrt(Math.random()) * 0.85
      bubbles.push({ x: cx + Math.cos(a) * r * lrx, y: my + Math.sin(a) * r * lry, r: 0, max: rnd(3, 6 + heat * 5), life: 0 })
    }
    for (let i = bubbles.length - 1; i >= 0; i--) {
      const b = bubbles[i]
      b.life += dt
      b.r = Math.min(b.max, b.life * 14)
      if (b.life > 0.9) {
        bubbles.splice(i, 1)
        continue
      }
      g.fillStyle = 'rgba(220, 236, 255, 0.35)'
      g.strokeStyle = 'rgba(255, 255, 255, 0.9)'
      g.lineWidth = 1.2
      g.beginPath()
      g.arc(b.x + dx, b.y + bob - b.r * 0.3, b.r, 0, Math.PI * 2)
      g.fill()
      g.stroke()
    }
    g.restore()

    // vapeur
    if (!reduce && Math.random() < dt * (1.2 + heat * 9)) puffs.push({ x: cx + rnd(-R * 0.6, R * 0.6), y: my - ry * 0.2, r: rnd(R * 0.1, R * 0.2), life: 0, vx: rnd(-12, 12) })
    for (let i = puffs.length - 1; i >= 0; i--) {
      const p = puffs[i]
      p.life += dt / (2.4 - heat * 0.8)
      if (p.life > 1) {
        puffs.splice(i, 1)
        continue
      }
      p.y -= dt * (26 + heat * 40)
      p.x += dt * p.vx
      const pr = p.r * (1 + p.life * 1.6)
      const pg = g.createRadialGradient(p.x, p.y, 0, p.x, p.y, pr)
      const al = Math.sin(p.life * Math.PI) * (0.28 + heat * 0.25)
      pg.addColorStop(0, `rgba(235, 243, 255, ${al})`)
      pg.addColorStop(1, 'rgba(235, 243, 255, 0)')
      g.fillStyle = pg
      g.beginPath()
      g.arc(p.x, p.y, pr, 0, Math.PI * 2)
      g.fill()
    }

    // étincelles (boom)
    for (let i = sparks.length - 1; i >= 0; i--) {
      const s = sparks[i]
      s.life -= dt * 0.9
      if (s.life <= 0) {
        sparks.splice(i, 1)
        continue
      }
      s.vy += 520 * dt
      s.x += s.vx * dt
      s.y += s.vy * dt
      g.fillStyle = `hsla(${s.hue}, 100%, 70%, ${s.life})`
      g.beginPath()
      g.arc(s.x, s.y, 2 + s.life * 3, 0, Math.PI * 2)
      g.fill()
    }
    // éclair
    if (flash > 0) {
      const fl = g.createRadialGradient(cx, my, 0, cx, my, Math.min(R * (1 + (1 - flash) * 2.5), cx, H - my, my))
      fl.addColorStop(0, `rgba(255, 255, 255, ${flash})`)
      fl.addColorStop(0.4, `rgba(170, 205, 255, ${flash * 0.6})`)
      fl.addColorStop(1, 'rgba(170, 205, 255, 0)')
      g.fillStyle = fl
      g.fillRect(0, 0, W, H)
    }
    loop()
  }
  const loop = () => {
    if (visible && !raf) raf = requestAnimationFrame(frame)
  }
  raf = requestAnimationFrame(frame)

  return {
    mouth() {
      const r = cv.getBoundingClientRect()
      const { cx, my } = geo()
      return { x: r.left + cx, y: r.top + my }
    },
    splash() {
      const { R, cx, my, ry } = geo()
      rings.push({ x: cx + rnd(-R * 0.25, R * 0.25), y: my + rnd(-ry * 0.2, ry * 0.2), t: 0 })
      for (let i = 0; i < 10; i++) sparks.push({ x: cx + rnd(-R * 0.2, R * 0.2), y: my, vx: rnd(-90, 90), vy: rnd(-260, -140), life: 0.6, hue: 205 })
    },
    mode(m) {
      mode = m
      if (m === 'boom') {
        flash = 1
        const { R, cx, my } = geo()
        for (let i = 0; i < 90; i++) {
          const a = rnd(-Math.PI * 0.95, -Math.PI * 0.05)
          const v = rnd(220, 620)
          sparks.push({ x: cx + rnd(-R * 0.4, R * 0.4), y: my, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rnd(0.7, 1.2), hue: [205, 220, 45, 190][i % 4] })
        }
        window.setTimeout(() => mode === 'boom' && (mode = 'idle'), 1200)
      }
    },
    destroy() {
      cancelAnimationFrame(raf)
      ro.disconnect()
      io.disconnect()
      window.removeEventListener('pointermove', onMove)
      cv.remove()
    },
  }
}
