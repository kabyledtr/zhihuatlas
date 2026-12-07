// Globe 3D décoratif, en points, sur un canvas.
// Adapté du composant MapGlobe de SakaniUI (https://github.com/samzydd/Sakani-design-system),
// licence MIT, Copyright (c) 2026 Samuel Okpere. Voir web/src/globe/LICENSE.
// Version sans React : il tourne tout seul, se fait tourner à la souris ou au doigt (avec de l'élan),
// et dessine des arcs lumineux entre quelques villes. Il se met en pause quand il n'est pas visible.

import { arcPath, clamp, globeDots, orthographic, sphere, type LatLng } from './geo'

export interface GlobeOptions {
  /** Lieu face à l'écran au départ, [latitude, longitude]. */
  center?: LatLng
  /** Degrés par seconde. */
  rotationSpeed?: number
  /** Degrés entre deux points : plus petit = plus dense. */
  dotSpacing?: number
  arcs?: { from: LatLng; to: LatLng }[]
  markers?: LatLng[]
}

const reduced = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

export function mountGlobe(host: HTMLElement, options: GlobeOptions = {}) {
  const { center = [22, 105], rotationSpeed = 7, dotSpacing = 1, arcs = [], markers = [] } = options

  const canvas = document.createElement('canvas')
  canvas.setAttribute('aria-hidden', 'true')
  host.append(canvas)
  const g = canvas.getContext('2d')
  if (!g) return () => canvas.remove()

  // seules les terres sont dessinées point par point ; l'océan est un dégradé
  const landDots = globeDots(dotSpacing).filter((d) => d.land)
  const arcPts = arcs.map((a) => arcPath(a.from, a.to))
  const view = { rot: center[1], tilt: clamp(center[0], -60, 60), vr: 0, vt: 0, dragging: false, idleUntil: 0 }
  let size = 0
  let visible = true

  const resize = () => {
    const s = host.clientWidth
    // l'échelle de la page (--ui) agrandit le globe : on augmente sa résolution d'autant pour qu'il reste net
    const ui = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--ui')) || 1
    const dpr = Math.min(2.5, Math.min(1.5, window.devicePixelRatio || 1) * Math.max(1, ui))
    size = s
    canvas.width = Math.round(s * dpr)
    canvas.height = Math.round(s * dpr)
    canvas.style.width = `${s}px`
    canvas.style.height = `${s}px`
    g.setTransform(dpr, 0, 0, dpr, 0, 0)
  }
  const ro = new ResizeObserver(resize)
  ro.observe(host)
  resize()
  const io = new IntersectionObserver(([e]) => {
    visible = e.isIntersecting
  })
  io.observe(host)

  const t0 = performance.now()
  const draw = (now: number) => {
    const S = size
    if (!S) return
    const R = S * 0.42
    const cx = S / 2
    const cy = S / 2
    const px = S / 480
    const P = orthographic(view.rot, view.tilt)
    g.clearRect(0, 0, S, S)

    // halo bleu très doux autour du globe
    const halo = g.createRadialGradient(cx, cy, R * 0.95, cx, cy, Math.min(R * 1.16, S / 2))
    halo.addColorStop(0, 'rgba(90,150,255,0.18)')
    halo.addColorStop(1, 'rgba(90,150,255,0)')
    g.fillStyle = halo
    g.beginPath()
    g.arc(cx, cy, S / 2, 0, Math.PI * 2)
    g.fill()

    // l'océan : bleu moyen, plus clair en haut à gauche (lumière), plus profond sur le bord
    const ocean = g.createRadialGradient(cx - R * 0.4, cy - R * 0.5, R * 0.1, cx, cy, R)
    ocean.addColorStop(0, 'rgb(156,192,250)')
    ocean.addColorStop(0.55, 'rgb(112,160,240)')
    ocean.addColorStop(1, 'rgb(78,132,228)')
    g.fillStyle = ocean
    g.beginPath()
    g.arc(cx, cy, R, 0, Math.PI * 2)
    g.fill()

    // le quadrillage (méridiens et parallèles), très discret
    g.save()
    g.beginPath()
    g.arc(cx, cy, R, 0, Math.PI * 2)
    g.clip()
    g.lineWidth = 0.6 * px
    g.strokeStyle = 'rgba(255,255,255,0.07)'
    const line = (pts: [number, number][]) => {
      let open = false
      g.beginPath()
      for (const [lat, lng] of pts) {
        const s = sphere([lat, lng])
        const p = P(s.cp, s.sp, s.lam)
        if (p.z <= 0) {
          open = false
          continue
        }
        const x = cx + R * p.x
        const y = cy - R * p.y
        if (open) g.lineTo(x, y)
        else g.moveTo(x, y)
        open = true
      }
      g.stroke()
    }
    for (let lat = -80; lat <= 80; lat += 10) {
      const pts: [number, number][] = []
      for (let lng = -180; lng <= 180; lng += 4) pts.push([lat, lng])
      line(pts)
    }
    for (let lng = -180; lng < 180; lng += 10) {
      const pts: [number, number][] = []
      for (let lat = -88; lat <= 88; lat += 4) pts.push([lat, lng])
      line(pts)
    }

    // les continents : cases d'un degré, assez grandes pour se toucher, donc des terres pleines
    const cell = R * (Math.PI / 180) * dotSpacing * 0.62
    const land = new Path2D()
    for (const d of landDots) {
      const p = P(d.cp, d.sp, d.lam)
      if (p.z <= 0.01) continue
      const x = cx + R * p.x
      const y = cy - R * p.y
      const r = cell * (0.75 + 0.25 * p.z)
      land.rect(x - r, y - r, 2 * r, 2 * r)
    }
    g.fillStyle = 'rgba(236,243,255,0.92)'
    g.fill(land)
    // l'ombre côté droit : les terres sont plus sombres loin de la lumière
    const shade = g.createLinearGradient(cx - R, cy - R, cx + R, cy + R)
    shade.addColorStop(0, 'rgba(255,255,255,0)')
    shade.addColorStop(1, 'rgba(60,110,220,0.28)')
    g.fillStyle = shade
    g.fillRect(cx - R, cy - R, 2 * R, 2 * R)
    g.restore()

    // reflet de verre en haut à gauche
    const gloss = g.createRadialGradient(cx - R * 0.45, cy - R * 0.55, 0, cx - R * 0.45, cy - R * 0.55, R * 0.9)
    gloss.addColorStop(0, 'rgba(255,255,255,0.35)')
    gloss.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = gloss
    g.beginPath()
    g.arc(cx, cy, R, 0, Math.PI * 2)
    g.fill()

    // les arcs : seulement côté visible, avec une lueur qui voyage le long de chacun
    g.lineCap = 'round'
    const time = (now - t0) / 1000
    arcPts.forEach((pts, ai) => {
      const head = ((time / 2.8 + ai * 0.37) % 1) * (pts.length - 1)
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1]
        const b = pts[i]
        const p0 = P(a.cp, a.sp, a.lam)
        const p1 = P(b.cp, b.sp, b.lam)
        const zmin = Math.min(p0.z, p1.z)
        const X1 = p1.x * b.h
        const Y1 = p1.y * b.h
        if (zmin < 0.04 || (Math.hypot(X1, Y1) > 0.995 && zmin < 0.35)) continue
        const fade = Math.min(1, (zmin - 0.04) / 0.25)
        const glow = Math.max(0, 1 - Math.abs(i - head) / 6)
        g.strokeStyle = `rgba(255,255,255,${(0.25 + 0.3 * Math.sin((Math.PI * i) / pts.length) + 0.55 * glow) * fade})`
        g.lineWidth = (1 + 1.2 * glow) * px
        g.beginPath()
        g.moveTo(cx + R * p0.x * a.h, cy - R * p0.y * a.h)
        g.lineTo(cx + R * X1, cy - R * Y1)
        g.stroke()
      }
    })

    // les villes : un point blanc qui pulse doucement
    for (const m of markers) {
      const s = sphere(m)
      const p = P(s.cp, s.sp, s.lam)
      if (p.z <= 0.05) continue
      const k = Math.min(1, (p.z - 0.05) / 0.1)
      const x = cx + R * p.x
      const y = cy - R * p.y
      const pulse = (time % 2.4) / 2.4
      g.strokeStyle = `rgba(255,255,255,${0.7 * (1 - pulse) * k})`
      g.lineWidth = 1.4 * px
      g.beginPath()
      g.arc(x, y, (4 + 14 * pulse) * px, 0, Math.PI * 2)
      g.stroke()
      g.fillStyle = `rgba(255,255,255,${k})`
      g.shadowColor = 'rgba(255,255,255,0.9)'
      g.shadowBlur = 10 * px
      g.beginPath()
      g.arc(x, y, 3.4 * px, 0, Math.PI * 2)
      g.fill()
      g.shadowBlur = 0
    }
  }

  let raf = 0
  let last = performance.now()
  const tick = (now: number) => {
    const dt = Math.min(0.05, (now - last) / 1000)
    last = now
    if (!view.dragging) {
      // l'élan après un glisser, puis retour à la rotation douce
      view.rot += view.vr * dt
      view.tilt = clamp(view.tilt + view.vt * dt, -60, 60)
      view.vr *= Math.pow(0.04, dt)
      view.vt *= Math.pow(0.04, dt)
      if (!reduced() && now > view.idleUntil) view.rot += rotationSpeed * dt
    }
    if (visible) draw(now)
    raf = requestAnimationFrame(tick)
  }
  raf = requestAnimationFrame(tick)

  // glisser pour faire tourner
  let drag: { x: number; y: number; t: number } | null = null
  const onDown = (e: PointerEvent) => {
    host.setPointerCapture(e.pointerId)
    drag = { x: e.clientX, y: e.clientY, t: performance.now() }
    view.dragging = true
    view.vr = 0
    view.vt = 0
  }
  const onMove = (e: PointerEvent) => {
    if (!drag) return
    const k = (180 / Math.max(1, size * 0.84 * Math.PI)) * 1.6
    const dx = e.clientX - drag.x
    const dy = e.clientY - drag.y
    const dt = Math.max(1, performance.now() - drag.t) / 1000
    view.rot -= dx * k
    view.tilt = clamp(view.tilt + dy * k, -60, 60)
    view.vr = (-dx * k) / dt
    view.vt = (dy * k) / dt
    drag = { x: e.clientX, y: e.clientY, t: performance.now() }
  }
  const onUp = () => {
    if (!drag) return
    drag = null
    view.dragging = false
    view.idleUntil = performance.now() + 1500
    if (reduced()) {
      view.vr = 0
      view.vt = 0
    }
  }
  host.addEventListener('pointerdown', onDown)
  host.addEventListener('pointermove', onMove)
  host.addEventListener('pointerup', onUp)
  host.addEventListener('pointercancel', onUp)

  return () => {
    cancelAnimationFrame(raf)
    ro.disconnect()
    io.disconnect()
    host.removeEventListener('pointerdown', onDown)
    host.removeEventListener('pointermove', onMove)
    host.removeEventListener('pointerup', onUp)
    host.removeEventListener('pointercancel', onUp)
    canvas.remove()
  }
}
