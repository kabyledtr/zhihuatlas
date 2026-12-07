// 出海工具箱 · 出口成本与税费 : un petit monde miniature vu de haut (isométrique), animé, pour comprendre la marge.
// À gauche la Chine (l'usine, le port), la mer au milieu (cargos, voiliers), à droite le pays visé (douane, impôts,
// entrepôt Amazon, la boutique en ligne, l'acheteur). Chaque endroit où l'on paie est un « stand » cliquable : il dit
// combien, pourquoi, et d'où vient le chiffre (sources officielles de GET /api/tools/:job/landed, voir landed.ts).
// « 出发 » : le colis traverse le monde, chaque stand lui prend sa part (−$…), et à l'arrivée des billets s'envolent
// vers l'usine avec ce qui reste par pièce.
// Tout est dessiné en code sur un canvas (pas de fichier à télécharger) ; l'animation s'arrête quand la rubrique
// n'est pas à l'écran.

import './harbor.css'
import { loadLanded, SYM, type Fba, type Landed } from './landed'
import { klack, pop, tick, twinkle } from './sound'

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
const link = (s: { title: string; url: string } | null | undefined, label?: string) =>
  s ? `<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(label ?? s.title)} ↗</a>` : ''
const still = matchMedia('(prefers-reduced-motion: reduce)').matches

/* ---------- le monde : une grille isométrique ---------- */

const GX = 26
const GY = 13
const TW = 64
const TH = 32
/** de la mer en plus tout autour : les bords de l'image se fondent dans le blanc de la page */
const PAD = 130
const OX = GY * (TW / 2) + 10 + PAD
const OY = 150
const W = (GX + GY) * (TW / 2) + 20 + 2 * PAD
const H = (GX + GY) * (TH / 2) + OY + 20 + PAD
/** définition du dessin (la caméra zoome : on dessine plus fin que la taille d'origine) */
const RES = Math.min(2, Math.max(1.5, globalThis.devicePixelRatio || 1))

/** case (gx, gy) à la hauteur z (px) → point de l'image */
const iso = (gx: number, gy: number, z = 0): [number, number] => [OX + (gx - gy) * (TW / 2), OY + (gx + gy) * (TH / 2) - z]

const chinaEdge = (gy: number) => 7 + Math.round(Math.sin(gy * 0.9) * 0.8)
const farEdge = (gy: number) => 16 + Math.round(Math.cos(gy * 0.7 + 1) * 0.8)
const landAt = (gx: number, gy: number): 0 | 1 | 2 => {
  if (gx < 0 || gy < 0 || gx >= GX || gy >= GY) return 0
  if (gx <= chinaEdge(gy)) return 1
  if (gx >= farEdge(gy)) return 2
  return 0
}

/* ---------- les stands : chaque endroit où l'on paie ---------- */

type Key = 'factory' | 'port' | 'customs' | 'tax' | 'fba' | 'shop' | 'buyer'
interface Stand {
  key: Key
  name: string
  sub: string
  gx: number
  gy: number
  z: number
  /** décalage de l'étiquette (px écran), pour qu'elles ne se cachent pas */
  lx?: number
}
const STANDS: Stand[] = [
  { key: 'factory', name: '工厂', sub: '出厂成本', gx: 3, gy: 4, z: 92 },
  { key: 'port', name: '上海港 · 货船', sub: '头程运费', gx: 6.6, gy: 7.4, z: 86 },
  { key: 'customs', name: '海关', sub: '关税', gx: 17.7, gy: 4.6, z: 62 },
  { key: 'tax', name: '税务局', sub: '进口税', gx: 18.2, gy: 8.6, z: 66, lx: -24 },
  { key: 'fba', name: '亚马逊仓', sub: 'FBA 配送费', gx: 21.4, gy: 4.2, z: 64 },
  { key: 'shop', name: '网店', sub: '平台佣金', gx: 21.8, gy: 8.8, z: 56 },
  { key: 'buyer', name: '买家', sub: '当地卖价', gx: 23.6, gy: 11, z: 58, lx: -78 },
]

/** le trajet du colis : [gx, gy, stand atteint (index) | -1, en bateau ?] */
const PATH: [number, number, number, boolean][] = [
  [3.1, 5.4, 0, false],
  [5, 6.4, -1, false],
  [6.8, 7.7, 1, false],
  [8.4, 7.7, -1, true],
  [12, 6.6, -1, true],
  [15.4, 5.7, -1, true],
  [17.2, 5.6, 2, false],
  [18.1, 8.0, 3, false],
  [20.4, 6.2, 4, false],
  [21.5, 8.4, 5, false],
  [23.2, 10.4, 6, false],
]
const SEA_START = 3
const SEA_END = 5
const ROADS: [number, number][][] = [
  [
    [3.1, 5.4],
    [5, 6.4],
    [6.8, 7.7],
  ],
  [
    [16.3, 5.7],
    [17.2, 5.6],
    [18.1, 8.0],
    [20.4, 6.2],
    [21.5, 8.4],
    [23.2, 10.4],
  ],
]

/* ---------- petits outils de dessin ---------- */

function shade(hex: string, k: number) {
  const n = parseInt(hex.slice(1), 16)
  const f = (c: number) => Math.max(0, Math.min(255, Math.round(k > 0 ? c + (255 - c) * k : c * (1 + k))))
  return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`
}

/** un pavé posé sur la grille : [gx, gx+w] × [gy, gy+d], haut de h px, posé à z */
function box(g: CanvasRenderingContext2D, gx: number, gy: number, w: number, d: number, h: number, color: string, z = 0) {
  const a = iso(gx, gy + d, z)
  const b = iso(gx + w, gy + d, z)
  const c = iso(gx + w, gy, z)
  const t = (p: [number, number]): [number, number] => [p[0], p[1] - h]
  const poly = (pts: [number, number][], fill: string) => {
    g.beginPath()
    pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)))
    g.closePath()
    g.fillStyle = fill
    g.fill()
  }
  const top0 = iso(gx, gy, z)
  poly([a, b, t(b), t(a)], shade(color, -0.18))
  poly([b, c, t(c), t(b)], shade(color, -0.32))
  poly([t(top0), t(c), t(b), t(a)], shade(color, 0.12))
}

/** un toit à deux pans au-dessus d'un pavé (faîte le long de gx) */
function roof(g: CanvasRenderingContext2D, gx: number, gy: number, w: number, d: number, z: number, rise: number, color: string) {
  const p = (x: number, y: number, zz: number) => iso(x, y, zz)
  const m = gy + d / 2
  const tri = (pts: [number, number][], fill: string) => {
    g.beginPath()
    pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)))
    g.closePath()
    g.fillStyle = fill
    g.fill()
  }
  tri([p(gx, gy + d, z), p(gx + w, gy + d, z), p(gx + w, m, z + rise), p(gx, m, z + rise)], shade(color, -0.05))
  tri([p(gx + w, gy + d, z), p(gx + w, gy, z), p(gx + w, m, z + rise)], shade(color, -0.3))
  tri([p(gx, gy, z), p(gx + w, gy, z), p(gx + w, m, z + rise), p(gx, m, z + rise)], shade(color, 0.15))
}

function tree(g: CanvasRenderingContext2D, gx: number, gy: number, s = 1, color = '#5fae6e') {
  const [x, y] = iso(gx, gy)
  g.fillStyle = 'rgba(20,40,60,.16)'
  g.beginPath()
  g.ellipse(x + 3, y + 2, 9 * s, 4.5 * s, 0, 0, Math.PI * 2)
  g.fill()
  g.fillStyle = '#8a6a4a'
  g.fillRect(x - 1.5, y - 8 * s, 3, 8 * s)
  g.fillStyle = color
  g.beginPath()
  g.arc(x, y - 14 * s, 9 * s, 0, Math.PI * 2)
  g.fill()
  g.fillStyle = shade(color, 0.25)
  g.beginPath()
  g.arc(x - 3 * s, y - 17 * s, 4.5 * s, 0, Math.PI * 2)
  g.fill()
}

/* ---------- le décor fixe (dessiné une fois) ---------- */


/* ---------- les détails des bâtiments : fenêtres, portes, enseignes sur les murs ---------- */

/** un rectangle posé sur un mur (de (ax, ay) à (bx, by) au sol, entre les hauteurs z0 et z1) */
function wallQuad(g: CanvasRenderingContext2D, ax: number, ay: number, bx: number, by: number, z0: number, z1: number, fill: string) {
  const pts = [iso(ax, ay, z0), iso(bx, by, z0), iso(bx, by, z1), iso(ax, ay, z1)]
  g.beginPath()
  pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)))
  g.closePath()
  g.fillStyle = fill
  g.fill()
}

/** des rangées de fenêtres sur les deux murs visibles d'un pavé */
function windows(g: CanvasRenderingContext2D, gx: number, gy: number, w: number, d: number, z: number, h: number, rows: number, colsL: number, colsR: number, color = '#cfe4f7') {
  for (let r = 0; r < rows; r++) {
    const z0 = z + (h * (r + 0.28)) / rows
    const z1 = z + (h * (r + 0.72)) / rows
    for (let c = 0; c < colsL; c++) {
      const x0 = gx + (w * (c + 0.22)) / colsL
      const x1 = gx + (w * (c + 0.78)) / colsL
      wallQuad(g, x0, gy + d, x1, gy + d, z0, z1, color)
      wallQuad(g, x0, gy + d, x1, gy + d, z0, z0 + 1.2, 'rgba(255,255,255,.7)')
    }
    for (let c = 0; c < colsR; c++) {
      const y0 = gy + d - (d * (c + 0.22)) / colsR
      const y1 = gy + d - (d * (c + 0.78)) / colsR
      wallQuad(g, gx + w, y0, gx + w, y1, z0, z1, shade(color, -0.12))
    }
  }
}

/** une enseigne écrite sur un mur (« left » : le mur de face à gauche, « right » : celui de droite) */
function sign(g: CanvasRenderingContext2D, side: 'left' | 'right', gx: number, gy: number, z: number, text: string, bg: string, fg = '#fff', size = 11) {
  const [x, y] = iso(gx, gy, z)
  g.save()
  g.translate(x, y)
  g.transform(1, side === 'left' ? 0.5 : -0.5, 0, 1, 0, 0)
  g.font = `700 ${size}px "PingFang SC", "Noto Sans SC", system-ui, sans-serif`
  const tw = g.measureText(text).width + 12
  g.fillStyle = bg
  g.beginPath()
  g.roundRect(-tw / 2, -size - 4, tw, size + 8, 3)
  g.fill()
  g.fillStyle = fg
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillText(text, 0, -size / 2)
  g.restore()
}

/** un réverbère */
function lamp(g: CanvasRenderingContext2D, gx: number, gy: number) {
  const [x, y] = iso(gx, gy, 10)
  g.fillStyle = '#5d6a82'
  g.fillRect(x - 1, y - 26, 2, 26)
  g.fillStyle = '#fff3c4'
  g.beginPath()
  g.arc(x, y - 27, 3.2, 0, Math.PI * 2)
  g.fill()
}

/** un buisson rond */
function bush(g: CanvasRenderingContext2D, gx: number, gy: number, color = '#6dbb73') {
  const [x, y] = iso(gx, gy, 10)
  g.fillStyle = 'rgba(20,40,60,.12)'
  g.beginPath()
  g.ellipse(x + 2, y + 1, 8, 3.5, 0, 0, Math.PI * 2)
  g.fill()
  g.fillStyle = color
  for (const [dx, dy, r] of [
    [-4, -3, 4.5],
    [3, -4, 5],
    [0, -7, 4.5],
  ]) {
    g.beginPath()
    g.arc(x + dx, y + dy, r, 0, Math.PI * 2)
    g.fill()
  }
}

/** une petite clôture le long d'un bord */
function fence(g: CanvasRenderingContext2D, ax: number, ay: number, bx: number, by: number, n: number) {
  g.strokeStyle = '#f7f2e8'
  g.lineWidth = 1.6
  const [x0, y0] = iso(ax, ay, 16)
  const [x1, y1] = iso(bx, by, 16)
  g.beginPath()
  g.moveTo(x0, y0)
  g.lineTo(x1, y1)
  g.stroke()
  for (let i = 0; i <= n; i++) {
    const t = i / n
    const [x, y] = iso(ax + (bx - ax) * t, ay + (by - ay) * t, 10)
    g.beginPath()
    g.moveTo(x, y)
    g.lineTo(x, y - 9)
    g.stroke()
  }
}

/** le domaine Amazon du pays (pour l'enseigne du magasin) */
const AMZ: Record<string, string> = { US: '.com', GB: '.co.uk', DE: '.de', FR: '.fr', IN: '.in', JP: '.co.jp', IT: '.it', ES: '.es', CA: '.ca', AU: '.com.au', MX: '.com.mx', BR: '.com.br', AE: '.ae', SA: '.sa', SG: '.sg', NL: '.nl', SE: '.se', PL: '.pl', TR: '.com.tr' }

/** le logo Amazon dessiné : le mot en minuscules et le sourire orange en flèche, du « a » au « z » */
function amazonMark(g: CanvasRenderingContext2D, size: number, tld = '', dark = false) {
  g.font = `700 ${size}px "Helvetica Neue", Arial, sans-serif`
  const word = 'amazon'
  const ww = g.measureText(word).width
  g.font = `600 ${size * 0.55}px "Helvetica Neue", Arial, sans-serif`
  const tw = tld ? g.measureText(tld).width + 2 : 0
  const total = ww + tw
  const x0 = -total / 2
  g.textBaseline = 'alphabetic'
  g.textAlign = 'left'
  g.fillStyle = dark ? '#ffffff' : '#131921'
  g.font = `700 ${size}px "Helvetica Neue", Arial, sans-serif`
  g.fillText(word, x0, 0)
  if (tld) {
    g.font = `600 ${size * 0.55}px "Helvetica Neue", Arial, sans-serif`
    g.fillText(tld, x0 + ww + 2, 0)
  }
  // le sourire : de sous le « a » jusque sous le « z », avec sa pointe
  const ax = x0 + size * 0.25
  const zx = x0 + ww * 0.78
  const y = size * 0.22
  g.strokeStyle = '#ff9900'
  g.lineWidth = Math.max(1.4, size * 0.13)
  g.lineCap = 'round'
  g.beginPath()
  g.moveTo(ax, y)
  g.quadraticCurveTo((ax + zx) / 2, y + size * 0.34, zx, y - size * 0.02)
  g.stroke()
  g.beginPath()
  g.moveTo(zx - size * 0.16, y - size * 0.1)
  g.lineTo(zx + size * 0.04, y - size * 0.03)
  g.lineTo(zx - size * 0.05, y + size * 0.14)
  g.stroke()
}

/** le logo à plat sur un toit (vu de haut, dans le sens des cases) */
function roofLogo(g: CanvasRenderingContext2D, gx: number, gy: number, z: number, size: number, tld: string) {
  const [x, y] = iso(gx, gy, z)
  g.save()
  g.translate(x, y)
  g.transform(1, 0.5, -1, 0.5, 0, 0)
  amazonMark(g, size, tld)
  g.restore()
}

/** le logo sur un mur, sur un panneau blanc */
function wallLogo(g: CanvasRenderingContext2D, side: 'left' | 'right', gx: number, gy: number, z: number, size: number, tld: string) {
  const [x, y] = iso(gx, gy, z)
  g.save()
  g.translate(x, y)
  g.transform(1, side === 'left' ? 0.5 : -0.5, 0, 1, 0, 0)
  g.font = `700 ${size}px "Helvetica Neue", Arial, sans-serif`
  const w = g.measureText('amazon').width + (tld ? size * 0.55 * tld.length * 0.6 : 0) + 14
  g.fillStyle = '#ffffff'
  g.beginPath()
  g.roundRect(-w / 2, -size - 3, w, size * 1.75 + 4, 3)
  g.fill()
  amazonMark(g, size, tld)
  g.restore()
}

function drawStatic(g: CanvasRenderingContext2D, market = '') {
  const tld = AMZ[market.toUpperCase()] ?? ''
  // la mer
  const sea = g.createLinearGradient(0, 0, 0, H)
  sea.addColorStop(0, '#bfe0f5')
  sea.addColorStop(1, '#94c8ea')
  g.fillStyle = sea
  g.fillRect(0, 0, W, H)

  // les terres : herbe, et une bande de sable sur la côte
  for (let s = 0; s < GX + GY; s++)
    for (let gx = 0; gx < GX; gx++) {
      const gy = s - gx
      const l = landAt(gx, gy)
      if (!l) continue
      const coast = [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ].some(([dx, dy]) => landAt(gx + dx, gy + dy) === 0 && gx + dx >= 0 && gx + dx < GX)
      const base = coast ? '#efe0b8' : (gx + gy) % 2 ? (l === 1 ? '#a9d98f' : '#9fd6a0') : l === 1 ? '#a2d488' : '#97d098'
      box(g, gx, gy, 1, 1, coast ? 6 : 10, base)
    }

  // les routes
  g.lineCap = 'round'
  g.lineJoin = 'round'
  for (const r of ROADS) {
    g.beginPath()
    r.forEach(([x, y], i) => {
      const [sx, sy] = iso(x, y, 10)
      if (i) g.lineTo(sx, sy)
      else g.moveTo(sx, sy)
    })
    g.strokeStyle = '#c9ccd6'
    g.lineWidth = 13
    g.stroke()
    g.setLineDash([6, 8])
    g.strokeStyle = '#ffffff'
    g.lineWidth = 1.6
    g.stroke()
    g.setLineDash([])
  }

  // la route maritime, en pointillés
  g.beginPath()
  PATH.slice(SEA_START - 1, SEA_END + 1).forEach(([x, y], i) => {
    const [sx, sy] = iso(x, y, 0)
    if (i) g.lineTo(sx, sy)
    else g.moveTo(sx, sy)
  })
  g.setLineDash([3, 9])
  g.strokeStyle = 'rgba(255,255,255,.85)'
  g.lineWidth = 2.4
  g.stroke()
  g.setLineDash([])

  // les deux quais
  box(g, 6.9, 7.2, 1.8, 0.9, 6, '#b9a68a', 0)
  box(g, 15.2, 5.2, 1.4, 0.9, 6, '#b9a68a', 0)

  // arbres
  for (const [x, y, s] of [
    [0.6, 1.2, 1],
    [1.4, 8.5, 1.1],
    [0.8, 10.6, 0.9],
    [4.6, 1.4, 0.8],
    [5.2, 10.8, 1],
    [3.2, 9.6, 0.9],
    [19.2, 1.3, 0.9],
    [24.4, 2.6, 1],
    [19.8, 11.3, 1],
    [24.8, 6.6, 0.8],
    [17.4, 11.6, 0.9],
  ])
    tree(g, x, y, s, x < 10 ? '#5fae6e' : '#4fa37a')

  // 工厂 : bâtiment en brique + cheminée
  box(g, 1.6, 2.4, 2.6, 1.9, 34, '#d98f6f', 10)
  for (let i = 0; i < 3; i++) roof(g, 1.6 + i * 0.87, 2.4, 0.87, 1.9, 44, 12, '#b76a52')
  box(g, 3.5, 2.5, 0.45, 0.45, 70, '#8f5c4c', 10)
  box(g, 3.5, 2.5, 0.45, 0.45, 4, '#f2f2f2', 80)
  windows(g, 1.6, 2.4, 2.6, 1.9, 10, 34, 2, 6, 3, '#ffe9b8')
  wallQuad(g, 2.55, 4.3, 3.15, 4.3, 10, 26, '#7a4a3c')
  wallQuad(g, 2.6, 4.3, 3.1, 4.3, 10, 24, '#9b6a58')
  sign(g, 'left', 2.2, 4.3, 46, '工厂', '#b3463a', '#fff', 12)
  bush(g, 1.4, 4.8)
  bush(g, 4.5, 4.9)

  // 港口 : conteneurs empilés + grue
  const cont = ['#e86a5c', '#4d8fdc', '#f3b341', '#5bbf8f']
  for (let i = 0; i < 4; i++) box(g, 5.6 + (i % 2) * 0.75, 8.6 + Math.floor(i / 2) * 0.4, 0.7, 0.36, 12, cont[i], 10)
  box(g, 5.8, 8.6, 0.7, 0.36, 12, cont[2], 22)
  // la grue du port : deux pieds, un bras jaune qui passe au-dessus du quai
  box(g, 7.2, 6.6, 0.16, 0.16, 58, '#f3b341', 10)
  box(g, 7.2, 7.3, 0.16, 0.16, 58, '#f3b341', 10)
  box(g, 7.1, 6.6, 1.9, 0.86, 6, '#e3a332', 66)
  box(g, 8.7, 6.85, 0.3, 0.36, 10, '#3a4e74', 56)
  lamp(g, 6.2, 7.0)
  lamp(g, 4.3, 6.1)

  // 海关 : petit bâtiment gris-bleu + barrière
  box(g, 17.2, 3.6, 1.3, 1.1, 26, '#cfd9ea', 10)
  roof(g, 17.2, 3.6, 1.3, 1.1, 36, 10, '#5b77a8')
  windows(g, 17.2, 3.6, 1.3, 1.1, 10, 26, 1, 3, 2)
  wallQuad(g, 17.65, 4.7, 17.95, 4.7, 10, 22, '#3a4e74')
  sign(g, 'left', 17.85, 4.7, 40, '海关', '#3a4e74')
  // la barrière rouge et blanche sur la route
  for (let i = 0; i < 6; i++) {
    const [x0, y0] = iso(16.5, 5.2 + i * 0.12, 18)
    const [x1, y1] = iso(16.5, 5.32 + i * 0.12, 18)
    g.strokeStyle = i % 2 ? '#ffffff' : '#e05a4f'
    g.lineWidth = 3
    g.beginPath()
    g.moveTo(x0, y0)
    g.lineTo(x1, y1)
    g.stroke()
  }
  box(g, 16.45, 5.1, 0.12, 0.12, 12, '#5d6a82', 10)
  // 税务局 : bâtiment blanc à colonnes
  box(g, 17.6, 7.7, 1.4, 1.1, 30, '#f3efe6', 10)
  for (let i = 0; i < 4; i++) box(g, 17.66 + i * 0.36, 8.82, 0.12, 0.12, 24, '#ffffff', 10)
  roof(g, 17.55, 7.65, 1.5, 1.2, 40, 9, '#9aa6b8')
  box(g, 17.5, 8.85, 1.6, 0.25, 3, '#e6e0d3', 10)
  sign(g, 'left', 18.3, 8.8, 46, '税务局', '#6b7890')
  windows(g, 17.6, 7.7, 1.4, 1.1, 10, 30, 2, 0, 2)
  // 亚马逊仓 : grand entrepôt
  box(g, 20.2, 2.9, 2.6, 1.8, 28, '#e7c79a', 10)
  box(g, 20.2, 4.62, 2.6, 0.08, 6, '#3a4e74', 26)
  for (let i = 0; i < 3; i++) box(g, 20.45 + i * 0.75, 4.66, 0.5, 0.06, 14, '#8b7458', 10)
  // les bandes du toit et l'enseigne
  for (let i = 1; i < 6; i++) wallQuad(g, 20.2 + i * 0.43, 2.9, 20.2 + i * 0.43, 4.7, 38, 38.6, 'rgba(120,90,50,.25)')
  roofLogo(g, 21.25, 3.85, 38, 30, '')
  sign(g, 'left', 21.5, 4.7, 32, 'FBA 配送中心', '#232f3e', '#ff9900', 11)
  windows(g, 20.2, 2.9, 2.6, 1.8, 10, 28, 1, 0, 4, '#f6e2c0')
  // des palettes de cartons devant
  for (let i = 0; i < 3; i++) box(g, 20.5 + i * 0.6, 5.0, 0.35, 0.3, 8 + (i % 2) * 5, '#c99a62', 10)
  // 网店 : petite boutique à auvent
  box(g, 21.3, 8.2, 1.1, 0.9, 22, '#fdf6ea', 10)
  for (let i = 0; i < 5; i++) box(g, 21.3 + i * 0.22, 9.1, 0.22, 0.18, 3, i % 2 ? '#ffffff' : '#ef6f6c', 28)
  wallQuad(g, 21.38, 9.1, 21.9, 9.1, 12, 24, '#cfe4f7')
  wallQuad(g, 22.0, 9.1, 22.28, 9.1, 10, 22, '#5d6a82')
  wallLogo(g, 'right', 22.4, 8.65, 31, 10, tld)
  bush(g, 21.1, 9.6, '#7cc47d')
  // 买家 : maison
  box(g, 23.1, 10.4, 1.1, 1, 22, '#fff4dc', 10)
  roof(g, 23.05, 10.35, 1.2, 1.1, 32, 14, '#d9715f')
  wallQuad(g, 23.5, 11.4, 23.75, 11.4, 10, 22, '#8b5e4a')
  windows(g, 23.1, 10.4, 1.1, 1, 10, 22, 1, 0, 2)
  wallQuad(g, 23.15, 11.4, 23.4, 11.4, 15, 21, '#cfe4f7')
  box(g, 23.95, 10.5, 0.18, 0.18, 14, '#a75a48', 36)
  fence(g, 22.8, 11.9, 24.5, 11.9, 6)
  // le colis Amazon devant la porte de l'acheteur
  box(g, 23.85, 11.55, 0.3, 0.26, 7, '#c79a64', 10)
  {
    const [x, y] = iso(24.0, 11.81, 13)
    g.save()
    g.translate(x, y)
    g.transform(1, 0.5, 0, 1, 0, 0)
    g.strokeStyle = '#1b2440'
    g.lineWidth = 1.2
    g.lineCap = 'round'
    g.beginPath()
    g.moveTo(-3.5, -1)
    g.quadraticCurveTo(0, 1.5, 3.5, -1)
    g.stroke()
    g.restore()
  }
  bush(g, 24.6, 11.2, '#7cc47d')
  // des réverbères le long des routes du pays
  for (const [x, y] of [
    [17.8, 6.5],
    [19.6, 7.4],
    [21.0, 7.1],
    [22.5, 9.6],
  ])
    lamp(g, x, y)
}

/* ---------- ce qui bouge ---------- */

interface Mover {
  pts: [number, number][]
  t: number
  speed: number
  kind: 'truck' | 'person' | 'ship' | 'sail'
  color: string
  back?: boolean
}

function along(pts: [number, number][], t: number): [number, number, number] {
  // t ∈ [0, 1] sur la longueur totale ; renvoie aussi le sens (dx > 0 ?)
  const seg: number[] = []
  let total = 0
  for (let i = 1; i < pts.length; i++) {
    const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])
    seg.push(d)
    total += d
  }
  let r = Math.max(0, Math.min(1, t)) * total
  for (let i = 0; i < seg.length; i++) {
    if (r <= seg[i] || i === seg.length - 1) {
      const k = seg[i] ? Math.min(1, r / seg[i]) : 0
      const [a, b] = [pts[i], pts[i + 1]]
      return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, b[0] - a[0]]
    }
    r -= seg[i]
  }
  return [pts[0][0], pts[0][1], 1]
}

function drawShip(g: CanvasRenderingContext2D, gx: number, gy: number, bob: number, hull: string, load: string[], big = true) {
  const L = big ? 1.8 : 1.1
  const Wd = big ? 0.55 : 0.4
  const [x, y] = iso(gx, gy)
  g.fillStyle = 'rgba(255,255,255,.55)'
  g.beginPath()
  g.ellipse(x - 14, y + 4, big ? 30 : 18, big ? 7 : 5, 0.45, 0, Math.PI * 2)
  g.fill()
  box(g, gx - L / 2, gy - Wd / 2, L, Wd, 9, hull, bob)
  box(g, gx - L / 2, gy - Wd / 2, L, Wd, 2, '#ffffff', bob + 9)
  load.forEach((c, i) => box(g, gx - L / 2 + 0.15 + i * 0.36, gy - Wd / 2 + 0.06, 0.32, Wd - 0.12, 8, c, bob + 11))
  box(g, gx + L / 2 - 0.42, gy - Wd / 2 + 0.06, 0.3, Wd - 0.12, 16, '#f4f4f4', bob + 11)
}

function drawSail(g: CanvasRenderingContext2D, gx: number, gy: number, bob: number) {
  const [x, y] = iso(gx, gy, bob)
  g.fillStyle = 'rgba(255,255,255,.5)'
  g.beginPath()
  g.ellipse(x - 8, y + 3, 12, 4, 0.45, 0, Math.PI * 2)
  g.fill()
  box(g, gx - 0.35, gy - 0.14, 0.7, 0.28, 5, '#e98b6d', bob)
  g.fillStyle = '#ffffff'
  g.beginPath()
  g.moveTo(x, y - 7)
  g.lineTo(x, y - 30)
  g.lineTo(x + 14, y - 10)
  g.closePath()
  g.fill()
}

function drawTruck(g: CanvasRenderingContext2D, gx: number, gy: number, color: string) {
  box(g, gx - 0.3, gy - 0.14, 0.42, 0.28, 10, color, 10)
  box(g, gx + 0.12, gy - 0.14, 0.18, 0.28, 7, '#f6f6f6', 10)
}

function drawPerson(g: CanvasRenderingContext2D, gx: number, gy: number, color: string, step: number) {
  const [x, y] = iso(gx, gy, 10)
  const b = Math.abs(Math.sin(step)) * 1.5
  g.fillStyle = 'rgba(20,40,60,.18)'
  g.beginPath()
  g.ellipse(x, y + 1, 3.5, 1.6, 0, 0, Math.PI * 2)
  g.fill()
  g.fillStyle = color
  g.fillRect(x - 2, y - 8 - b, 4, 7)
  g.fillStyle = '#f2c9a5'
  g.beginPath()
  g.arc(x, y - 11 - b, 2.6, 0, Math.PI * 2)
  g.fill()
}

function drawParcel(g: CanvasRenderingContext2D, gx: number, gy: number, z: number) {
  box(g, gx - 0.17, gy - 0.17, 0.34, 0.34, 11, '#c99a63', z)
  const [x, y] = iso(gx, gy, z + 11)
  g.strokeStyle = '#f5e2bf'
  g.lineWidth = 1.5
  g.beginPath()
  g.moveTo(x - 9, y)
  g.lineTo(x + 9, y)
  g.stroke()
}

function drawBill(g: CanvasRenderingContext2D, x: number, y: number, rot: number, good: boolean, sym: string) {
  g.save()
  g.translate(x, y)
  g.rotate(rot)
  g.fillStyle = good ? '#5cbf7c' : '#e46f6f'
  g.fillRect(-11, -6, 22, 12)
  g.strokeStyle = 'rgba(255,255,255,.8)'
  g.lineWidth = 1
  g.strokeRect(-9, -4, 18, 8)
  g.fillStyle = '#fff'
  g.font = '700 8px system-ui, sans-serif'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillText(sym.trim() || '¥', 0, 0.5)
  g.restore()
}

/* ---------- le calcul (le même que la carte 到岸成本, plus la commission de la plateforme) ---------- */

interface Inputs {
  cost: number | null
  ship: number | null
  fba: number | null
  commission: number | null
}
function compute(d: Landed, x: Inputs) {
  if (!d.fx || x.cost == null) return null
  const goods = x.cost * d.fx.perCny
  const ship = (x.ship ?? 0) * d.fx.perCny
  const rate = d.line?.rate ?? null
  const vat = d.vat?.rate ?? null
  const duty = rate != null ? (rate / 100) * (d.dutyBase === 'goods' ? goods : goods + ship) : 0
  const landed = goods + ship + duty
  const importVat = vat != null ? (vat / 100) * landed : 0
  const mp = d.market_price && d.market_price.currency === d.fx.currency ? d.market_price : null
  const net = (p: number) => (vat != null ? p / (1 + vat / 100) : p)
  const fba = x.fba ?? 0
  const com = (p: number) => ((x.commission ?? 0) / 100) * p
  const left = (p: number) => net(p) - landed - fba - com(p)
  return { goods, ship, duty, landed, importVat, fba, com: mp ? com(mp.median) : 0, mp, net, left, rate, vat }
}

/* ---------- la rubrique ---------- */

export interface HarborText {
  title: string
  text: string
}

export function mountHarbor(host: HTMLElement, job: string | null, place: string, head?: HarborText) {
  host.classList.add('hb')
  host.innerHTML = `
    <div class="hb-view">
      <div class="hb-world"><div class="hb-stage" style="width:${W}px;height:${H}px">
        <canvas width="${Math.round(W * RES)}" height="${Math.round(H * RES)}" style="width:${W}px;height:${H}px" aria-hidden="true"></canvas>
      </div></div>
      <div class="hb-labels">
        ${STANDS.map((s, i) => {
          const [x, y] = iso(s.gx, s.gy, s.z)
          return `<button type="button" class="hb-stand" style="--d:${i}" data-i="${i}" data-x="${x}" data-y="${y}" data-lx="${s.lx ?? 0}"><b><i>${i + 1}</i>${s.name}</b><span>${s.sub}</span><em class="hb-amt"></em></button>`
        }).join('')}
        <span class="hb-profit" hidden></span>
      </div>
      <div class="hb-hud">
        <h1 class="hb-h">${esc(head?.title ?? '出口成本与税费')}</h1>
        <p class="hb-p">一件货从中国工厂到${esc(place)}买家手里，路上每一站都要花钱。看看最后每件还剩多少。</p>
        <ol class="hb-steps">
          <li data-s="0"><i>1</i><span>点「工厂」，填一件货的出厂成本</span></li>
          <li data-s="1"><i>2</i><span>点地图上任意一站，看这一步花多少、为什么</span></li>
          <li data-s="2"><i>3</i><span>按 ▶ 播放，看一件货走完全程，钱在哪一站被扣掉</span></li>
        </ol>
        <p class="hb-sum"></p>
        <button type="button" class="hb-go"><span class="hb-go-i" aria-hidden="true">▶</span><span class="hb-go-t"></span></button>
      </div>
      <button type="button" class="hb-home" hidden>⤢ 看全景</button>
      <aside class="hb-card" aria-live="polite" hidden></aside>
      <span class="hb-tail" hidden></span>
    </div>`

  const $ = <T extends HTMLElement>(s: string) => host.querySelector<T>(s)!
  const canvas = $<HTMLCanvasElement>('canvas')
  const stage = $('.hb-stage')
  const view = $('.hb-view')
  const card = $('.hb-card')
  const hud = $('.hb-hud')
  const homeBtn = $<HTMLButtonElement>('.hb-home')
  const tail = $('.hb-tail')
  const standEls = [...host.querySelectorAll<HTMLButtonElement>('.hb-stand')]
  const profitEl = $('.hb-profit')
  const sumEl = $('.hb-sum')
  const go = $<HTMLButtonElement>('.hb-go')
  const stepEls = [...host.querySelectorAll<HTMLElement>('.hb-steps li')]
  /** les stands déjà ouverts (pour cocher l'étape 2) et si le voyage a déjà été joué (étape 3) */
  const seen = new Set<number>()
  let played = false
  /** le bouton dit ce qu'il fait ; les étapes se cochent au fur et à mesure */
  function steps(ready: boolean) {
    go.disabled = !ready
    go.querySelector('.hb-go-t')!.innerHTML = ready
      ? '<b>播放：一件货的旅程</b><small>工厂 → 海关 → 亚马逊仓 → 买家，每一站扣多少</small>'
      : '<b>先填出厂成本</b><small>填好后就能播放一件货的旅程</small>'
    const done = [x.cost != null, seen.size > 0, played]
    stepEls.forEach((el, i) => {
      el.classList.toggle('is-done', done[i])
      el.classList.toggle('is-now', !done[i] && done.slice(0, i).every(Boolean))
    })
  }

  // le décor fixe, une fois, dans une image à part (en haute définition : la caméra zoome)
  const bg = document.createElement('canvas')
  bg.width = Math.round(W * RES)
  bg.height = Math.round(H * RES)
  const bgc = bg.getContext('2d')!
  bgc.scale(RES, RES)
  drawStatic(bgc)
  const g = canvas.getContext('2d')!

  /* ----- la caméra : un point du monde au centre de l'écran, et un zoom ----- */
  let vw = 0
  let vh = 0
  const narrow = () => vw < 720
  const cam = { x: W / 2, y: H / 2, z: 0.6, tx: W / 2, ty: H / 2, tz: 0.6 }
  /** le zoom où tout le monde tient à l'écran (sur téléphone : assez gros pour lire, on fait glisser) */
  const fitZ = () => {
    const z = Math.min((vw * 0.97) / (W - 2 * PAD + 40), (vh * 0.95) / (H - PAD - OY + 140))
    return narrow() ? Math.max(z, 0.5) : z
  }
  /** la zone libre de l'écran (sur téléphone : sous le texte du haut, au-dessus de la fiche) */
  const safe = () => {
    const top = narrow() ? hud.offsetHeight + 12 : 0
    const bottom = narrow() && !card.hidden ? Math.min(card.offsetHeight, vh * 0.5) : 0
    return { top, bottom }
  }
  let mode: 'home' | 'stand' | 'trip' = 'home'
  function home(now = false) {
    mode = 'home'
    // la vue de départ est déjà de près (le monde dépasse de l'écran : on le tire pour se promener)
    const z = bigZ()
    const s = safe()
    cam.tz = z
    // grand écran : le monde glisse un peu à gauche, la carte du texte (en haut à droite) ne cache pas 海关
    cam.tx = narrow() ? iso(4, 5)[0] : W / 2 + 110 / z
    cam.ty = (OY - 60 + H - PAD) / 2 - (s.top - s.bottom) / 2 / z - 70 / z
    // téléphone : l'usine se place dans le tiers haut de la zone libre, sous le texte
    if (narrow()) cam.ty = iso(4, 5)[1] - 40 - (s.top + (vh - s.top - s.bottom) * 0.32 - vh / 2) / z
    homeBtn.hidden = true
    if (now) Object.assign(cam, { x: cam.tx, y: cam.ty, z: cam.tz })
  }
  /** la caméra plonge vers un point du monde ; sur grand écran il se place à gauche (la fiche va à droite) */
  function look(wx: number, wy: number, z: number) {
    const s = safe()
    cam.tz = z
    cam.tx = wx + (narrow() ? 0 : (vw * 0.14) / z)
    cam.ty = wy - (s.top - s.bottom) / 2 / z + (narrow() ? 0 : 40 / z)
  }
  /** le zoom de la vue de départ : de près, comme un stand cliqué */
  const bigZ = () => (narrow() ? Math.max(fitZ() * 1.25, 0.72) : Math.min(1.3, Math.max(fitZ() * 1.9, 0.95)))
  /** un stand cliqué : encore plus près */
  const zoomIn = () => (narrow() ? Math.min(1.1, bigZ() * 1.3) : Math.min(1.7, bigZ() * 1.35))
  /** la vue ne peut pas quitter le monde : son centre reste au-dessus des îles (avec un peu de jeu) */
  function keepIn(x: number, y: number, z: number): [number, number] {
    const slack = 110 / z
    const box = { x0: PAD + 20, x1: W - PAD - 20, y0: OY - 60, y1: H - PAD - 20 }
    const lim = (v: number, a: number, b: number, half: number) => {
      const lo = a + half - slack
      const hi = b - half + slack
      return lo > hi ? (a + b) / 2 : Math.max(lo, Math.min(hi, v))
    }
    return [lim(x, box.x0, box.x1, vw / 2 / z), lim(y, box.y0, box.y1, vh / 2 / z)]
  }
  /** un point du monde → un point de l'écran */
  const project = (wx: number, wy: number): [number, number] => [(wx - cam.x) * cam.z + vw / 2 + tilt.x * -14, (wy - cam.y) * cam.z + vh / 2 + tilt.y * -8]

  const size = () => {
    vw = view.clientWidth
    vh = view.clientHeight
    if (mode === 'home') home(!cam.z || cam.z === 0.6)
    else if (mode === 'stand') look(...standPoint(selected), zoomIn())
  }
  const standPoint = (i: number): [number, number] => iso(STANDS[i].gx, STANDS[i].gy, STANDS[i].z / 2)

  // tirer pour déplacer la vue (souris et doigt ; à la verticale, le doigt fait défiler la page)
  let grab: { x: number; y: number; cx: number; cy: number; moved: boolean } | null = null
  view.addEventListener('pointerdown', (e) => {
    if ((e.target as HTMLElement).closest('button, input, a, .hb-card, .hb-hud')) return
    grab = { x: e.clientX, y: e.clientY, cx: cam.tx, cy: cam.ty, moved: false }
  })
  addEventListener('pointermove', (e) => {
    if (!grab) return
    const dx = e.clientX - grab.x
    const dy = e.clientY - grab.y
    if (!grab.moved && Math.hypot(dx, dy) < 5) return
    grab.moved = true
    view.classList.add('is-grab')
    ;[cam.tx, cam.ty] = keepIn(grab.cx - dx / cam.z, grab.cy - dy / cam.z, cam.tz)
    homeBtn.hidden = false
  })
  const drop = (e: PointerEvent) => {
    if (!grab) return
    const clickBg = !grab.moved && e.type === 'pointerup'
    grab = null
    view.classList.remove('is-grab')
    // un clic dans la mer : on revient à la vue d'ensemble
    if (clickBg && mode === 'stand' && Math.abs(cam.z - cam.tz) < 0.01 && Math.hypot(cam.x - cam.tx, cam.y - cam.ty) < 4) closeCard()
  }
  addEventListener('pointerup', drop)
  addEventListener('pointercancel', drop)
  homeBtn.addEventListener('click', () => closeCard())
  host.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && mode === 'stand') closeCard()
  })
  function closeCard() {
    card.hidden = true
    standEls.forEach((el) => el.classList.remove('is-on'))
    home()
  }

  /* ----- l'état ----- */
  let data: Landed | null = null
  let status: 'loading' | 'ok' | 'locked' | 'none' | 'error' = job ? 'loading' : 'none'
  const x: Inputs = { cost: null, ship: null, fba: null, commission: 15 }
  let fbaInfo: Fba | null = null
  let selected = 0

  const cur = () => data?.fx?.currency ?? data?.market_price?.currency ?? ''
  const sym = () => SYM[cur()] ?? `${cur()} `
  const money = (n: number) => `${n < 0 ? '−' : ''}${sym()}${Math.abs(n).toFixed(2)}`

  if (job)
    void loadLanded(job).then((d) => {
      if (d === 'locked') status = 'locked'
      else if (!d) status = 'error'
      else {
        data = d
        bgc.setTransform(RES, 0, 0, RES, 0, 0)
        drawStatic(bgc, d.market)
        status = 'ok'
        fbaInfo = d.fba ?? null
        if (fbaInfo?.estimate && fbaInfo.currency === cur()) x.fba = fbaInfo.estimate.feeWithSurcharge
      }
      refresh()
    })

  /* ----- les montants sur les stands, et le résumé ----- */
  function amounts(): Record<Key, string> {
    const r = data ? compute(data, x) : null
    const e = { factory: '', port: '', customs: '', tax: '', fba: '', shop: '', buyer: '' } as Record<Key, string>
    if (!data) return e
    e.customs = data.line ? data.line.rateText : '待核实'
    e.tax = data.vat?.rate != null ? `${data.vat.rate}%` : '不计入'
    e.buyer = r?.mp ? money(r.mp.median) : data.market_price ? money(data.market_price.median) : ''
    if (!r) return e
    e.factory = money(-r.goods)
    e.port = x.ship != null ? money(-r.ship) : '待填'
    e.customs = r.rate != null ? money(-r.duty) : '按原文计算'
    e.tax = r.vat != null ? `${money(-r.importVat)} 可抵扣` : '不计入'
    e.fba = !(data.fba || data.fbaLookup) ? '' : x.fba != null ? money(-r.fba) : '待填'
    e.shop = x.commission != null ? money(-r.com) : '待填'
    return e
  }
  function refresh() {
    const a = amounts()
    standEls.forEach((el, i) => {
      el.querySelector('.hb-amt')!.textContent = a[STANDS[i].key]
      el.classList.toggle('is-on', mode === 'stand' && i === selected)
    })
    const r = data ? compute(data, x) : null
    if (r?.mp) {
      const left = r.left(r.mp.median)
      sumEl.innerHTML = `<span>到岸成本 <b>${money(r.landed)}</b></span><span>按中位价 ${money(r.mp.median)} 卖，每件${left >= 0 ? `还剩 <mark>${money(left)}</mark>` : `<mark class="is-bad">亏 ${money(-left)}</mark>`}</span>`
    } else if (status === 'loading') sumEl.innerHTML = `<span class="hb-sum-l">刘看山正在查官方税则和今天的汇率…第一次大约 20–40 秒</span>`
    else if (status === 'locked') sumEl.innerHTML = `<span class="hb-sum-l">这是评委版功能。<a href="/studio.html?demo=beneunder">看完整演示案例 →</a></span>`
    else if (status === 'none') sumEl.innerHTML = `<span class="hb-sum-l">这节课是示例内容，没有接入分析引擎。生成你自己的课程后，就能算出口成本。</span>`
    else if (status === 'error') sumEl.innerHTML = `<span class="hb-sum-l">暂时查不到官方税则，稍后再试。</span>`
    else sumEl.innerHTML = ''
    steps(!!r)
    showCard()
  }

  /* ----- la fiche du stand choisi ----- */
  const field = (cls: string, label: string, hint: string, val: number | null, ph: string, unit: string) =>
    `<label class="hb-field"><span>${label}<em>${hint}</em></span><span class="hb-in"><i>${unit}</i><input class="${cls}" type="number" inputmode="decimal" min="0" step="0.01" placeholder="${ph}" value="${val ?? ''}" /></span></label>`
  function showCard() {
    const s = STANDS[selected]
    const d = data
    const r = d ? compute(d, x) : null
    let body = ''
    if (s.key === 'factory') {
      body = `<p>做出一件货的钱：材料、人工、包装。只有你自己知道，填上它，其他的刘看山来查。</p>
        ${field('hb-cost', '出厂成本（元/件）', '必填', x.cost, '例如 45', '¥')}
        ${d?.fx ? `<p class="hb-src">换成当地货币：1 元 = ${d.fx.perCny.toFixed(4)} ${esc(d.fx.currency)} · ${link(d.fx.source, '欧洲央行')} · ${esc(d.fx.at)}</p>` : ''}
        ${r ? `<p class="hb-big">货值 ${money(r.goods)} / 件</p>` : ''}`
    } else if (s.key === 'port') {
      body = `<p>从工厂到海外仓的头程：快递、空运或海运拼箱。各家货代报价不同，没有公开价目表，问你的货代填进来。</p>
        ${field('hb-ship', '头程运费（元/件）', '知道就填', x.ship, '待填', '¥')}
        ${r && x.ship != null ? `<p class="hb-big">${money(r.ship)} / 件</p>` : ''}`
    } else if (s.key === 'customs') {
      body = d
        ? `<p>货到${esc(place)}海关，按商品的 HS 编码收关税${d.dutyBase === 'goods' ? '（按货值算）' : '（按货值 + 运费算）'}。</p>
          <p class="hb-hs"><b>HS ${esc(d.hs.code)}</b> ${esc(d.hs.nameZh)}</p>
          <p class="hb-why${/核实/.test(d.hs.why) ? ' is-check' : ''}">${/核实/.test(d.hs.why) ? '<mark>需核实</mark>' : ''}${esc(d.hs.why)}</p>
          ${d.line ? `<p class="hb-big">税率 ${esc(d.line.rateText)}${r && d.line.rate != null ? ` → ${money(r.duty)} / 件` : ''}</p><p class="hb-src">税号 ${esc(d.line.code)} · ${link(d.line.source)}</p>` : `<p class="hb-src">税率要到官方系统查：${link(d.lookup)}</p>`}
          ${d.line && d.line.rate == null ? '<p class="hb-warn">这个税率不是单纯的百分比，按原文计算，没有算进总数。</p>' : ''}
          ${d.extra.map((e) => `<p class="hb-warn">${esc(e.text)} ${link({ title: '核对', url: e.url })}</p>`).join('')}`
        : wait()
    } else if (s.key === 'tax') {
      body = d
        ? `<p>${esc(d.vat?.name ?? '进口税')}：${esc(d.vat?.note ?? '')}</p>
          ${d.vat?.rate != null ? `<p class="hb-big">${d.vat.rate}%${r ? ` → ${money(r.importVat)} / 件` : ''}</p><p>进口时先交，之后卖货收的增值税里可以抵扣，所以不算进成本；但当地卖价里含这部分税，算利润时要先去掉。</p>` : ''}
          <p class="hb-src">${link(d.vat?.source)}</p>`
        : wait()
    } else if (s.key === 'fba') {
      const f = fbaInfo
      body = d
        ? !(d.fba || d.fbaLookup)
          ? `<p>这个国家没有亚马逊 FBA 的数据。自己发货的话，把当地快递费加进头程运费里。</p>`
          : f?.estimate
            ? `<p>亚马逊替你存货、打包、送到买家手上，按包裹大小和重量收费。</p>
              <p class="hb-big">${money(f.estimate.feeWithSurcharge)} / 件</p>
              <p class="hb-src">${esc(f.estimate.tierZh)} · 计费重量 ${f.estimate.shipG} g · ${esc(f.estimate.weightRule)}${f.peak ? ` · 旺季费率（${esc(f.peak.from)}–${esc(f.peak.to)}）` : ''} · 含燃油附加费 ${f.surchargePct}% · ${link(f.source)}</p>`
            : f
              ? `<p>亚马逊按包裹大小和重量收费。商品资料里缺${esc(f.missing.join('、') || '重量和尺寸')}，填上就按官方费率表算：</p>
                <div class="hb-fba-q"><input class="hb-w" placeholder="重量，如 850g" value="${esc(d.weight ?? '')}" /><input class="hb-d" placeholder="尺寸，如 40x30x8cm" value="${esc(d.dimensions ?? '')}" /><button type="button" class="hb-fba-go">算配送费</button></div>`
              : `<p>${esc(place)}的亚马逊没有公开费率表，到官方页面查：${link(d.fbaLookup)}</p>
                ${field('hb-fba', `配送费（${esc(cur())}/件）`, '查到就填', x.fba, '待填', sym().trim())}`
        : wait()
    } else if (s.key === 'shop') {
      body = `<p>平台按卖价收的佣金（亚马逊叫 referral fee），比例看类目（亚马逊多数类目 8%–15%），在卖家后台能查到。先按 15% 算，改成你的类目比例。</p>
        ${field('hb-com', '平台佣金（%）', '知道就填', x.commission, '待填', '%')}
        ${r && x.commission != null && r.mp ? `<p class="hb-big">${money(r.com)} / 件（按中位价）</p>` : ''}
        <p class="hb-src">广告费、退货、仓储费没有算进来。</p>`
    } else {
      body = d
        ? d.market_price
          ? `<p>${esc(place)}同类商品正在卖的价格（引擎采到 ${d.market_price.n} 个在售价格）。</p>
            <p class="hb-big">中位 ${money(d.market_price.median)}</p>
            <p class="hb-src">${money(d.market_price.p25)} – ${money(d.market_price.p75)}${r?.vat != null && r.mp ? ` · 去掉 ${r.vat}% 增值税后中位是 ${money(r.net(r.mp.median))}` : ''}</p>
            ${
              r?.mp
                ? `<table class="hb-t"><tr><th>按 ${money(r.mp.p25)} 卖</th><td>${money(r.left(r.mp.p25))}</td></tr><tr class="is-m"><th>按 ${money(r.mp.median)} 卖</th><td>${money(r.left(r.mp.median))}</td></tr><tr><th>按 ${money(r.mp.p75)} 卖</th><td>${money(r.left(r.mp.p75))}</td></tr></table>`
                : ''
            }`
          : `<p>引擎没有采到${esc(place)}的在售价格。</p>`
        : wait()
    }
    card.innerHTML = `<button type="button" class="hb-x" aria-label="关闭">×</button><p class="hb-card-k">第 ${selected + 1} 站 / ${STANDS.length}</p><h4>${s.name}<small>${s.sub}</small></h4>${body}
      <div class="hb-nav"><button type="button" class="hb-prev" ${selected ? '' : 'disabled'}>← 上一站</button><button type="button" class="hb-next" ${selected < STANDS.length - 1 ? '' : 'disabled'}>下一站 →</button></div>`
    const num = (cls: string, set: (v: number | null) => void) => {
      const el = card.querySelector<HTMLInputElement>(cls)
      el?.addEventListener('input', () => {
        const v = parseFloat(el.value)
        set(el.value.trim() !== '' && v >= 0 ? v : null)
        softRefresh()
      })
    }
    num('.hb-cost', (v) => (x.cost = v && v > 0 ? v : null))
    num('.hb-ship', (v) => (x.ship = v))
    num('.hb-fba', (v) => (x.fba = v))
    num('.hb-com', (v) => (x.commission = v))
    card.querySelector('.hb-x')?.addEventListener('click', () => closeCard())
    card.querySelector('.hb-prev')?.addEventListener('click', () => select(selected - 1))
    card.querySelector('.hb-next')?.addEventListener('click', () => select(selected + 1))
    card.querySelector('.hb-fba-go')?.addEventListener('click', () => {
      if (!data) return
      const q = new URLSearchParams({
        market: data.market.toLowerCase(),
        weight: card.querySelector<HTMLInputElement>('.hb-w')!.value.trim(),
        dims: card.querySelector<HTMLInputElement>('.hb-d')!.value.trim(),
        kind: data.product,
      })
      void fetch(`/api/tools/fba?${q}`, { signal: AbortSignal.timeout(15000) })
        .then((r) => (r.ok ? (r.json() as Promise<Fba>) : null))
        .catch(() => null)
        .then((f) => {
          if (f) {
            fbaInfo = f
            x.fba = f.estimate && f.currency === cur() ? f.estimate.feeWithSurcharge : null
          }
          refresh()
        })
    })
  }
  const wait = () =>
    status === 'loading' ? '<p class="hb-src">刘看山正在查官方税则…</p>' : status === 'locked' ? '<p>这是评委版功能。</p>' : '<p>这一站需要分析引擎的数据。</p>'
  /** en tapant : on met à jour les montants et le résumé sans redessiner la fiche (le curseur reste dans le champ) */
  function softRefresh() {
    const a = amounts()
    standEls.forEach((el, i) => (el.querySelector('.hb-amt')!.textContent = a[STANDS[i].key]))
    const keep = card.querySelector<HTMLInputElement>('input:focus')
    const r = data ? compute(data, x) : null
    steps(!!r)
    if (r?.mp) {
      const left = r.left(r.mp.median)
      sumEl.innerHTML = `<span>到岸成本 <b>${money(r.landed)}</b></span><span>按中位价 ${money(r.mp.median)} 卖，每件${left >= 0 ? `还剩 <mark>${money(left)}</mark>` : `<mark class="is-bad">亏 ${money(-left)}</mark>`}</span>`
    }
    const big = card.querySelector('.hb-big')
    if (!keep || !big) return
    const s = STANDS[selected].key
    if (r && s === 'factory') big.textContent = `货值 ${money(r.goods)} / 件`
    if (r && s === 'port') big.textContent = `${money(r.ship)} / 件`
  }

  let popAt = 0
  /** un stand : la caméra plonge dessus et sa fiche éclot juste à côté */
  function select(i: number) {
    selected = Math.max(0, Math.min(STANDS.length - 1, i))
    if (selected > 0) seen.add(selected)
    mode = 'stand'
    card.hidden = false
    refresh()
    card.classList.remove('is-pop')
    void card.offsetWidth
    card.classList.add('is-pop')
    popAt = performance.now()
    look(...standPoint(selected), zoomIn())
    homeBtn.hidden = false
  }
  standEls.forEach((el, i) => el.addEventListener('click', () => select(i)))
  // chaque clic sur un bouton de la scène (stands, fiche, « 看全景 », « 跟一件货走一趟 ») : un petit « klack » de touche
  host.addEventListener('click', (e) => {
    if ((e.target as HTMLElement).closest('button')) klack()
  })

  /** pendant le voyage : la caméra suit le colis */
  function follow(gx: number, gy: number) {
    if (mode !== 'trip') return
    const [wx, wy] = iso(gx, gy)
    const z = bigZ()
    cam.tz = z
    cam.tx = wx
    cam.ty = wy - safe().top / 2 / z
  }

  /** ce qui flotte au-dessus du monde (montants, « 每件赚 ») suit la caméra */
  const pins: { el: HTMLElement; wx: number; wy: number }[] = []

  /* ----- le voyage du colis ----- */
  let trip: { t0: number; hits: Set<number>; done: boolean; bills: { t0: number; dx: number; dy: number; r: number }[] } | null = null
  const TRIP_MS = 9000
  const legLen = (() => {
    const L: number[] = [0]
    for (let i = 1; i < PATH.length; i++) L.push(L[i - 1] + Math.hypot(PATH[i][0] - PATH[i - 1][0], PATH[i][1] - PATH[i - 1][1]))
    return L
  })()
  const tripPts = PATH.map(([a, b]) => [a, b] as [number, number])

  go.addEventListener('click', () => {
    if (!data || !compute(data, x)) return
    pop()
    profitEl.hidden = true
    trip = { t0: performance.now(), hits: new Set(), done: false, bills: [] }
    host.classList.add('is-trip')
    card.hidden = true
    standEls.forEach((el) => el.classList.remove('is-on'))
    mode = 'trip'
    homeBtn.hidden = true
  })

  function floatText(gx: number, gy: number, z: number, text: string, cls = '') {
    const [sx, sy] = iso(gx, gy, z)
    const el = document.createElement('span')
    el.className = `hb-float ${cls}`
    el.textContent = text
    $('.hb-labels').append(el)
    const pin = { el, wx: sx, wy: sy }
    pins.push(pin)
    window.setTimeout(() => {
      el.remove()
      pins.splice(pins.indexOf(pin), 1)
    }, 1800)
  }

  /* ----- le monde qui vit ----- */
  const movers: Mover[] = [
    { kind: 'ship', pts: [[9.6, 2.2], [15, 1.6]], t: 0.2, speed: 0.018, color: '#3d6fb6' },
    { kind: 'ship', pts: [[14.6, 11.4], [9.4, 10.6]], t: 0.6, speed: 0.014, color: '#b54d4d' },
    { kind: 'sail', pts: [[10.5, 4.2], [12.5, 5.0], [11.8, 9.2], [10, 8.6], [10.5, 4.2]], t: 0, speed: 0.012, color: '' },
    { kind: 'truck', pts: ROADS[0], t: 0.1, speed: 0.05, color: '#4d8fdc' },
    { kind: 'truck', pts: ROADS[1], t: 0.5, speed: 0.03, color: '#f3b341' },
    { kind: 'truck', pts: ROADS[1].slice().reverse(), t: 0.2, speed: 0.025, color: '#5bbf8f' },
    ...[
      [[1.2, 5.6], [2.8, 6.4], [1.8, 7.6]],
      [[4.6, 3.2], [5.4, 4.8]],
      [[5.2, 8.0], [6.2, 9.8]],
      [[17, 6.6], [19.4, 6.8]],
      [[19.6, 9.4], [20.8, 10.8], [22.2, 11.6]],
      [[22.4, 6.4], [24.2, 7.6]],
      [[23, 2.2], [24.6, 4.2]],
    ].map((pts, i) => ({ kind: 'person' as const, pts: pts as [number, number][], t: (i * 0.37) % 1, speed: 0.06 + (i % 3) * 0.02, color: ['#ef6f6c', '#4d8fdc', '#f3b341', '#7b6cf0', '#3cae7e'][i % 5] })),
  ]
  const smoke: { x: number; y: number; r: number; a: number }[] = []
  const sparkles = Array.from({ length: 26 }, () => ({ gx: 8 + Math.random() * 8, gy: Math.random() * GY, p: Math.random() * 6 }))
  const clouds = [
    { gx: 2, gy: -2, s: 1.2, v: 0.12 },
    { gx: 14, gy: 3, s: 1, v: 0.09 },
    { gx: 22, gy: 0, s: 0.9, v: 0.1 },
  ]

  let last = performance.now()
  let raf = 0
  let visible = false

  /* la scène suit le curseur : la vue glisse un peu, les nuages (plus près de l'œil) glissent plus que le sol */
  const tilt = { x: 0, y: 0, tx: 0, ty: 0 }
  if (!still && matchMedia('(pointer: fine)').matches) {
    view.addEventListener('pointermove', (e) => {
      const r = view.getBoundingClientRect()
      tilt.tx = ((e.clientX - r.left) / r.width) * 2 - 1
      tilt.ty = ((e.clientY - r.top) / r.height) * 2 - 1
    })
    view.addEventListener('pointerleave', () => {
      tilt.tx = 0
      tilt.ty = 0
    })
  }
  /** la caméra rejoint sa cible en douceur ; tout ce qui flotte au-dessus est recalé */
  function camera(dt: number) {
    const k = still ? 1 : 1 - Math.exp(-dt * 4.2)
    cam.x += (cam.tx - cam.x) * k
    cam.y += (cam.ty - cam.y) * k
    cam.z += (cam.tz - cam.z) * k
    tilt.x += (tilt.tx - tilt.x) * Math.min(1, dt * 4)
    tilt.y += (tilt.ty - tilt.y) * Math.min(1, dt * 4)
    const ox = vw / 2 - cam.x * cam.z - tilt.x * 14
    const oy = vh / 2 - cam.y * cam.z - tilt.y * 8
    host.classList.toggle('is-zoom', mode !== 'home')
    stage.style.transform = `translate3d(${ox.toFixed(1)}px, ${oy.toFixed(1)}px, 0) scale(${cam.z.toFixed(4)})`
    // les bulles des stands : à leur place, et plus discrètes près des bords
    for (const el of standEls) {
      const [sx, sy] = project(Number(el.dataset.x), Number(el.dataset.y))
      const edge = Math.min(sx, vw - sx, sy - 20, vh - sy + 60)
      el.style.left = `${(sx + Number(el.dataset.lx) * Math.min(1.4, cam.z / 0.62)).toFixed(1)}px`
      el.style.top = `${sy.toFixed(1)}px`
      el.style.opacity = String(Math.max(0, Math.min(1, edge / 70)))
      el.style.pointerEvents = edge < 20 ? 'none' : ''
    }
    for (const p of pins) {
      const [sx, sy] = project(p.wx, p.wy)
      p.el.style.left = `${sx.toFixed(1)}px`
      p.el.style.top = `${sy.toFixed(1)}px`
    }
    // la fiche : juste à côté du stand choisi (sur téléphone, elle reste en bas de l'écran)
    if (!card.hidden && !narrow()) {
      const [sx, sy] = project(...standPoint(selected))
      const cw = card.offsetWidth
      const ch = card.offsetHeight
      const right = sx + 90 + cw < vw - 16
      const left = right ? sx + 90 : sx - 90 - cw
      // sous la carte du haut à droite si elles se croisent
      const under = (right ? sx + 90 + cw : sx - 90) > vw - hud.offsetWidth - 40 ? hud.offsetTop + hud.offsetHeight + 12 : 16
      const top = Math.max(under, Math.min(vh - ch - 16, sy - ch * 0.42))
      card.style.left = `${Math.max(16, left).toFixed(1)}px`
      card.style.top = `${top.toFixed(1)}px`
      card.classList.toggle('is-left', !right)
      const ty = Math.max(24, Math.min(ch - 24, sy - top))
      card.style.setProperty('--ty', `${ty.toFixed(0)}px`)
      // la pointe, entre la bulle et le stand
      const cl = Math.max(16, left)
      tail.hidden = card.classList.contains('is-pop') && performance.now() - popAt < 260
      tail.classList.toggle('is-left', !right)
      tail.style.left = `${(right ? cl - 14 : cl + cw + 14).toFixed(1)}px`
      tail.style.top = `${(top + ty).toFixed(1)}px`
    } else tail.hidden = true
  }
  function frame(now: number) {
    raf = 0
    const dt = Math.min(0.05, (now - last) / 1000)
    last = now
    camera(dt)
    g.setTransform(RES, 0, 0, RES, 0, 0)
    g.drawImage(bg, 0, 0, W, H)

    // reflets sur l'eau
    for (const s of sparkles) {
      s.p += dt * 1.4
      const a = Math.max(0, Math.sin(s.p))
      if (a < 0.05) continue
      const [sx, sy] = iso(s.gx, s.gy)
      g.strokeStyle = `rgba(255,255,255,${0.7 * a})`
      g.lineWidth = 1.4
      g.beginPath()
      g.moveTo(sx - 6, sy)
      g.quadraticCurveTo(sx, sy - 3, sx + 6, sy)
      g.stroke()
    }

    // ce qui bouge, trié de l'arrière vers l'avant
    const draws: [number, () => void][] = []
    for (const m of movers) {
      if (!still) m.t += dt * m.speed * (m.back ? -1 : 1)
      if (m.kind === 'sail') m.t %= 1
      else if (m.t > 1 || m.t < 0) {
        m.back = !m.back
        m.t = Math.max(0, Math.min(1, m.t))
      }
      const [gx, gy] = along(m.pts, m.t)
      const bob = Math.sin(now / 500 + gx) * 1.5
      if (m.kind === 'ship') draws.push([gx + gy, () => drawShip(g, gx, gy, bob, m.color, ['#e86a5c', '#f3b341', '#4d8fdc'])])
      else if (m.kind === 'sail') draws.push([gx + gy, () => drawSail(g, gx, gy, bob)])
      else if (m.kind === 'truck') draws.push([gx + gy, () => drawTruck(g, gx, gy, m.color)])
      else draws.push([gx + gy, () => drawPerson(g, gx, gy, m.color, now / 120 + m.t * 40)])
    }

    // le cargo du voyage : à quai en Chine, ou en mer pendant le voyage
    let heroAt: [number, number] = [PATH[SEA_START][0], PATH[SEA_START][1]]
    let parcel: [number, number, number] | null = null
    if (trip && !trip.done) {
      const k = Math.min(1, (now - trip.t0) / TRIP_MS)
      const e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2
      const [px, py] = along(tripPts, e)
      const dist = e * legLen[legLen.length - 1]
      const onSea = dist >= legLen[SEA_START] && dist <= legLen[SEA_END]
      if (onSea) heroAt = [px, py]
      else if (dist > legLen[SEA_END]) heroAt = [PATH[SEA_END][0], PATH[SEA_END][1]]
      parcel = [px, py, onSea ? 22 : 10]
      follow(px, py)
      // chaque stand atteint prend sa part
      PATH.forEach(([gx, gy, si], i) => {
        if (si < 0 || trip!.hits.has(si) || dist < legLen[i] - 0.05) return
        trip!.hits.add(si)
        const a = amounts()[STANDS[si].key]
        standEls[si].classList.add('is-hit')
        window.setTimeout(() => standEls[si].classList.remove('is-hit'), 900)
        if (a && si < 6) floatText(gx, gy, 40, `${a}`, a.startsWith('−') ? 'is-cost' : '')
        tick(1 + si * 0.1)
      })
      if (k >= 1) {
        trip.done = true
        payBack(now)
        home()
      }
    } else if (trip?.done) heroAt = [PATH[SEA_END][0], PATH[SEA_END][1]]
    const bob = Math.sin(now / 520) * 1.5
    draws.push([heroAt[0] + heroAt[1], () => drawShip(g, heroAt[0], heroAt[1], bob, '#1f56d0', ['#ffffff', '#e86a5c', '#5bbf8f'])])
    if (parcel) {
      const p = parcel
      draws.push([p[0] + p[1] + 0.5, () => drawParcel(g, p[0], p[1], p[2] + (p[2] > 10 ? bob : 0))])
    }
    draws.sort((a, b) => a[0] - b[0]).forEach(([, f]) => f())

    // la fumée de l'usine
    if (!still && Math.random() < dt * 6) {
      const [cx, cy] = iso(3.72, 2.72, 84)
      smoke.push({ x: cx, y: cy, r: 4, a: 0.7 })
    }
    for (let i = smoke.length - 1; i >= 0; i--) {
      const s = smoke[i]
      s.y -= dt * 16
      s.x += dt * 7
      s.r += dt * 5
      s.a -= dt * 0.28
      if (s.a <= 0) {
        smoke.splice(i, 1)
        continue
      }
      g.fillStyle = `rgba(255,255,255,${s.a})`
      g.beginPath()
      g.arc(s.x, s.y, s.r, 0, Math.PI * 2)
      g.fill()
    }

    // nuages et leur ombre
    for (const c of clouds) {
      if (!still) c.gx += dt * c.v
      if (c.gx > GX + 4) c.gx = -6
      const [cx0, cy0] = iso(c.gx, c.gy, 0)
      // les nuages sont plus près de l'œil : ils glissent plus que le sol quand la souris bouge
      const sx = cx0 + tilt.x * 26
      const sy = cy0 + tilt.y * 14
      g.fillStyle = 'rgba(30,60,100,.07)'
      g.beginPath()
      g.ellipse(sx + 30, sy + 60, 46 * c.s, 16 * c.s, 0, 0, Math.PI * 2)
      g.fill()
      g.fillStyle = 'rgba(255,255,255,.82)'
      for (const [dx, dy, r] of [
        [0, 0, 22],
        [20, 4, 17],
        [-20, 5, 15],
        [8, -10, 15],
      ])
        g.beginPath(), g.arc(sx + dx * c.s, sy - 90 + dy * c.s, r * c.s, 0, Math.PI * 2), g.fill()
    }

    // les billets qui reviennent à l'usine
    if (trip?.done && trip.bills.length) {
      const [fx, fy] = iso(3, 3.6, 70)
      const [bx, by] = iso(23.4, 10.6, 50)
      let alive = 0
      for (const b of trip.bills) {
        const k = (now - b.t0) / 1600
        if (k < 0 || k > 1) continue
        alive++
        const e = 1 - (1 - k) ** 2
        const good = (profitEl.dataset.good ?? '1') === '1'
        const [x0, y0, x1, y1] = good ? [bx, by, fx, fy] : [bx, by, bx + 160, by - 220]
        const px = x0 + (x1 - x0) * e + b.dx * Math.sin(k * Math.PI)
        const py = y0 + (y1 - y0) * e - 160 * Math.sin(k * Math.PI) + b.dy * Math.sin(k * Math.PI)
        drawBill(g, px, py, b.r + k * 6, good, sym())
      }
      if (!alive && now - trip.t0 > TRIP_MS + 3000) trip.bills = []
    }

    if (visible) raf = requestAnimationFrame(frame)
  }

  function payBack(now: number) {
    if (!data || !trip) return
    const r = compute(data, x)
    if (!r?.mp) return
    const left = r.left(r.mp.median)
    const good = left >= 0
    profitEl.dataset.good = good ? '1' : '0'
    trip.bills = Array.from({ length: 14 }, (_, i) => ({ t0: now + i * 90, dx: (Math.random() - 0.5) * 120, dy: (Math.random() - 0.5) * 60, r: Math.random() * 6 }))
    twinkle()
    window.setTimeout(() => {
      const [sx, sy] = good ? iso(5.6, 3.2, 110) : iso(23.4, 10.6, 150)
      // téléphone : au milieu de la scène (au-dessus de l'usine, il passerait sous le texte du haut)
      const at = pins.findIndex((p) => p.el === profitEl)
      if (at >= 0) pins.splice(at, 1)
      profitEl.style.left = ''
      profitEl.style.top = ''
      if (!narrow()) pins.push({ el: profitEl, wx: sx, wy: sy })
      profitEl.className = `hb-profit ${good ? '' : 'is-bad'}${narrow() ? ' is-mid' : ''}`
      profitEl.innerHTML = good ? `每件赚 <mark>${money(left)}</mark>` : `每件亏 <mark>${money(-left)}</mark>`
      profitEl.hidden = false
      host.classList.remove('is-trip')
      played = true
      steps(true)
    }, 1500)
  }

  // l'animation ne tourne que si la rubrique est à l'écran
  new IntersectionObserver(([e]) => {
    visible = e.isIntersecting
    if (visible && !raf) {
      last = performance.now()
      raf = requestAnimationFrame(frame)
    }
  }).observe(host)
  size()
  new ResizeObserver(size).observe(view)
  frame(performance.now())

  refresh()
}
