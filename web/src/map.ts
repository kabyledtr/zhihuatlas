// Page « Carte des marchés » (dernière étape du parcours).
// Un parchemin, posé en biais, se redresse en se déroulant de droite à gauche (effet 3D), puis la
// « caméra » se déplace sur la carte : la ville de l'entreprise dans la Grande Baie, les marchés
// conseillés en Chine, puis à l'étranger. Chaque sceau rouge ouvre une petite fiche ; on peut
// l'ajouter à ses marchés visés.
//
// La carte (public/map/world.svg) vient de Natural Earth, version « point de vue de la Chine »
// (Taïwan, Hong Kong et Macao avec la Chine, ligne en pointillés de la mer de Chine du Sud),
// projection de Miller centrée sur le méridien 0 (comme sur la maquette).
// Les marchés affichés sont pour l'instant un aperçu fixe (indiqué sur la page) : la vraie liste
// viendra de l'analyse (route serveur à venir).

import './sync'
import './home.css'
import './flow.css'
import './map.css'
import { updateAnalysis, updateCompany } from './analyze'
import { cityAt } from './city'
import { flagStatic, flagWaving } from './flags'
import { CURIOUS, SCOPE, mountMascot } from './mascot'
import { HELLO, extraSvg, hatSvg } from './outfits'
import { fill, t, type TextKey } from './i18n'
import { loadDraft, saveDraft } from './journey'
import { ALL_MARKETS, flagOf, isLive, marketById, type Market } from './markets'
import { costumeOf, mountCostume } from './costume'
import { klack, whoosh } from './sound'
import { typeOut } from './typewriter'
import { startProduction } from './production'
import { requireZhihu, zhihuReturn } from './zhihu'
import { sweepFrom, sweepPage, warmSweep } from './liquid-glass/glass-sweep'
import { LOGO } from './logo'
import { openCompare } from './compare'
import { lockEl } from './access'
import { ESSAI_START, isEssai, prepareEssai } from './essai'
// version française pour l'équipe (développement seulement)
if (import.meta.env.DEV) void import('./devlang')

const app = document.querySelector<HTMLDivElement>('#app')
if (!app) throw new Error('#app introuvable')

// adresse de test de l'équipe (/map.html?essai) : tout le parcours sans rien dépenser (voir essai.ts)
await prepareEssai()
const essai = isEssai()
const draft = loadDraft()

const svg = (body: string, size = 20) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`
const I = {
  arrow: svg('<path d="M5 12h14M13 6l6 6-6 6"/>', 18),
  search: svg('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>', 20),
  back: svg('<path d="M19 12H5M11 6l-6 6 6 6"/>', 18),
}

/* ---------- projection (identique à celle qui a dessiné world.svg) ---------- */

const MAP_W = 2400

/** machine modeste (peu de cœurs ou peu de mémoire) : effets allégés (vague la plus simple, pas de flou pendant les glissements, bouton qui apparaît en fondu) */
const WEAK =
  (navigator.hardwareConcurrency || 8) <= 4 || ((navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8) <= 4

const MAP_H = 1202.1
const CM = 0
const K = MAP_W / (2 * Math.PI)
const miller = (lat: number) => 1.25 * Math.log(Math.tan(Math.PI / 4 + 0.4 * ((lat * Math.PI) / 180)))
const Y0 = miller(84)
/** [latitude, longitude] → coordonnées sur la carte (pixels de world.svg) */
const toMap = ([lat, lng]: [number, number]) => ({
  x: ((((lng - CM + 540) % 360) - 180 + 180) * MAP_W) / 360,
  y: (Y0 - miller(lat)) * K,
})

/* ---------- marchés (aperçu) ---------- */


const originName = draft?.city ?? '深圳'
const origin = cityAt(draft?.city ?? null)
// la ville de l'entreprise n'est pas un « marché » : c'est le point de départ
const MARKETS = ALL_MARKETS.filter((m) => m.name !== originName.replace(/市$/, ''))

/** distance à vol d'oiseau depuis la ville de l'entreprise, en kilomètres */
function km(at: [number, number]) {
  const R = 6371
  const rad = Math.PI / 180
  const [a1, b1] = [origin[0] * rad, origin[1] * rad]
  const [a2, b2] = [at[0] * rad, at[1] * rad]
  const h = Math.sin((a2 - a1) / 2) ** 2 + Math.cos(a1) * Math.cos(a2) * Math.sin((b2 - b1) / 2) ** 2
  return Math.round(2 * R * Math.asin(Math.sqrt(h)))
}
const kmText = (at: [number, number]) => `${km(at).toLocaleString('zh-CN')} 公里`

/* ---------- squelette ---------- */

const layer = (name: string, cls: string) => `<img class="m-layer ${cls}" src="/scenery/${name}.webp" alt="" draggable="false" />`

app.innerHTML = `
  <div class="flow mapping">
    <!-- coins de papier, comme sur l'accueil -->
    <img class="m-corner m-corner-tl" src="/scenery/paper-tl.webp" alt="" draggable="false" />
    <img class="m-corner m-corner-br" src="/scenery/paper-br.webp" alt="" draggable="false" />
    <!-- décor peint à l'encre, sur papier -->
    <div class="m-decor" aria-hidden="true">
      ${layer('far', 'd-far-r')}
      ${layer('mist', 'd-mist-l')}
      ${layer('mist', 'd-mist-r')}
      ${layer('hills', 'd-hills')}
      ${layer('pine', 'd-pine')}
    </div>
    <!-- premier plan : le rocher et le personnage, devant le parchemin -->
    ${layer('summit', 'd-summit')}
    <div class="mascot m-mascot"></div>

    <img class="m-landmark" alt="" draggable="false" />

    <header class="m-head">
      <a class="brand" href="/">${LOGO}</a>
    </header>

    <main class="m-main">
      <h1 class="m-title f-in" style="--d:0" data-t="map.title"></h1>
      <p class="m-sub f-in" style="--d:1" data-t="map.sub"></p>
      <span class="m-ornament f-in" style="--d:2" aria-hidden="true"><i></i></span>

      <div class="stage">
        <div class="scroll" role="img">
          <div class="parch">
            <div class="m-viewport">
              <div class="m-world"></div>
              <div class="m-grain" aria-hidden="true"></div>
              <canvas class="m-routes"></canvas>
              <div class="m-pins"></div>
            </div>
            <svg class="m-burn" viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden="true"></svg>
            <svg class="m-compass" viewBox="0 0 100 100" aria-hidden="true">
              <circle cx="50" cy="50" r="34" fill="none" stroke="currentColor" stroke-width="1"/>
              <circle cx="50" cy="50" r="40" fill="none" stroke="currentColor" stroke-width=".6" stroke-dasharray="1.5 3"/>
              <path d="M50 6 55 50 50 94 45 50Z" fill="currentColor" opacity=".85"/>
              <path d="M6 50 50 45 94 50 50 55Z" fill="currentColor" opacity=".5"/>
              <path d="M22 22 52 48 78 78 48 52Z" fill="currentColor" opacity=".25"/>
              <path d="M78 22 52 52 22 78 48 48Z" fill="currentColor" opacity=".25"/>
              <text x="50" y="4.5" text-anchor="middle" font-size="8" fill="currentColor">北</text>
            </svg>
            <div class="m-tip" role="region" aria-live="polite" hidden></div>
          </div>
          <!-- le rouleau de papier, à droite : la feuille s'en déroule vers la gauche -->
          <img class="m-roll" src="/scenery/roll.webp" alt="" draggable="false" />

        </div>
      </div>

      <div class="m-bottom">
        <div class="m-pick">
          <button class="m-back" type="button">${I.back}</button>
          <button class="m-pick-btn" type="button" aria-haspopup="true" aria-expanded="false">${I.search}</button>
          <div class="m-picker" hidden>
            <input class="m-search" type="search" data-t-placeholder="map.search" />
            <div class="m-groups"></div>
          </div>
        </div>
        <button class="cmp-open" type="button">不知道去哪？帮我比较</button>
        <p class="m-picked" aria-live="polite"></p>
        <button class="m-next" type="button" hidden><span data-t="map.next"></span>${I.arrow}</button>
      </div>
      <p class="m-note" data-t="map.note"></p>
    </main>
  </div>
`

document.title = t('map.meta')
app.querySelectorAll<HTMLElement>('[data-t]').forEach((el) => (el.textContent = t(el.dataset.t as TextKey)))
app.querySelectorAll<HTMLInputElement>('[data-t-placeholder]').forEach((el) => (el.placeholder = t(el.dataset.tPlaceholder as TextKey)))
const mascotEl = app.querySelector<HTMLDivElement>('.m-mascot')!
mountMascot(mascotEl, SCOPE)
// téléphone : le personnage, en petit, est accroché en haut de la carte (il dépasse du bord du papier) ;
// ordinateur : debout sur son rocher, en bas à gauche
const phone = window.matchMedia('(max-width: 760px)')
const mascotHome = { parent: mascotEl.parentElement!, next: mascotEl.nextSibling }
/* bulle du personnage : à la fin du déroulé, il explique quoi faire (et ce qu'on y gagne) */
const bubble = document.createElement('div')
bubble.className = 'm-bubble'
bubble.setAttribute('role', 'status')
bubble.hidden = true
/** sur téléphone, une seule phrase courte : la bulle cache moins la carte */
const bubbleHtml = () =>
  `${phone.matches ? `<p style="--i:0">${t('map.bubbleShort')}</p>` : `<p style="--i:0">${t('map.bubble1')}</p><p style="--i:1">${t('map.bubble2')}</p>`}<button type="button" class="m-bubble-x" aria-label="${t('map.bubbleClose')}">×</button>`
bubble.innerHTML = bubbleHtml()

function placeMascot() {
  const stage = app!.querySelector<HTMLDivElement>('.stage')!
  if (phone.matches) stage.prepend(mascotEl)
  else mascotHome.parent.insertBefore(mascotEl, mascotHome.next)
  mascotEl.classList.toggle('is-peek', phone.matches)
  // sur téléphone, le personnage est derrière le papier : la bulle va sur la carte, à côté de sa tête
  if (phone.matches) stage.append(bubble)
  else mascotEl.append(bubble)
  if (bubble.hidden) bubble.innerHTML = bubbleHtml()
}

/** la bulle apparaît, puis le personnage écrit son texte (voir typewriter.ts) */
let stopTyping = () => {}
function showBubble() {
  bubble.hidden = false
  stopTyping = typeOut(bubble, { delay: 220 })
}
/** la bulle s'efface dès qu'on fait quelque chose (clic sur un point, sur le bouton bleu, sur ×) */
function hideBubble() {
  if (bubble.hidden || bubble.classList.contains('is-out')) return
  stopTyping()
  bubble.classList.add('is-out')
  window.setTimeout(() => {
    bubble.hidden = true
    bubble.classList.remove('is-out')
  }, 350)
}
bubble.addEventListener('click', (e) => (e.target as HTMLElement).closest('.m-bubble-x') && hideBubble())
placeMascot()
phone.addEventListener('change', placeMascot)

/* ---------- le décor bouge un peu avec la souris (la carte reste fixe) ---------- */

if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
  const root = app.querySelector<HTMLDivElement>('.mapping')!
  let raf = 0
  window.addEventListener(
    'pointermove',
    (e) => {
      if (raf) return
      raf = requestAnimationFrame(() => {
        raf = 0
        root.style.setProperty('--mx', (e.clientX / innerWidth - 0.5).toFixed(3))
        root.style.setProperty('--my', (e.clientY / innerHeight - 0.5).toFixed(3))
      })
    },
    { passive: true },
  )
}
requestAnimationFrame(() => document.documentElement.classList.add('is-ready'))

const scroll = app.querySelector<HTMLDivElement>('.scroll')!

/**
 * Bords déchirés du papier : un masque dessiné une fois, avec des petites irrégularités (toujours les
 * mêmes, pour que le papier ne change pas d'une visite à l'autre). Haut et bas très déchirés, bord
 * gauche un peu, bord droit droit (il sort du rouleau).
 */
function tornMask() {
  let seed = 7
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  const edge = (from: number, to: number, fixed: number, depth: number, vertical: boolean) => {
    const pts: string[] = []
    const n = 180
    // ondulation lente (le bord n'est pas droit) + petites dents (les fibres déchirées)
    const p1 = rnd() * 6.28
    const p2 = rnd() * 6.28
    const p3 = rnd() * 6.28
    let tooth = 0
    for (let i = 0; i <= n; i++) {
      const u = i / n
      const t = from + (to - from) * u
      const wave = 0.5 + 0.22 * Math.sin(u * 7 + p1) + 0.14 * Math.sin(u * 17 + p2) + 0.08 * Math.sin(u * 41 + p3)
      tooth = tooth * 0.45 + (rnd() - 0.5) * 0.9
      const d = Math.max(0.05, depth * (wave + tooth * 0.35))
      pts.push(vertical ? `${(fixed + d).toFixed(1)},${t.toFixed(1)}` : `${t.toFixed(1)},${(fixed + (fixed > 500 ? -d : d)).toFixed(1)}`)
    }
    return pts
  }
  const top = edge(0, 1000, 0, 34, false)
  const right = ['1000,20', '1000,980']
  const bottom = edge(1000, 0, 1000, 36, false)
  const left = edge(1000, 0, 0, 14, true)
  const d = `M${[...top, ...right, ...bottom, ...left].join('L')}Z`
  const svgMask = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 1000 1000' preserveAspectRatio='none'><path d='${d}' fill='white'/></svg>`
  return { d, mask: `url("data:image/svg+xml,${encodeURIComponent(svgMask)}")` }
}
const torn = tornMask()
scroll.style.setProperty('--torn', torn.mask)
// bords brûlés : le même contour, repassé en brun foncé et flouté (seul l'intérieur se voit)
app.querySelector('.m-burn')!.innerHTML = `
  <defs>
    <filter id="burn-wide" x="-5%" y="-5%" width="110%" height="110%"><feGaussianBlur stdDeviation="9"/></filter>
    <filter id="burn-thin" x="-5%" y="-5%" width="110%" height="110%"><feGaussianBlur stdDeviation="1.6"/></filter>
  </defs>
  <path d="${torn.d}" fill="none" stroke="#6b3d12" stroke-opacity=".55" stroke-width="46" filter="url(#burn-wide)"/>
  <path d="${torn.d}" fill="none" stroke="#3b1e06" stroke-opacity=".75" stroke-width="7" filter="url(#burn-thin)"/>`


scroll.setAttribute('aria-label', t('map.label'))
const viewport = app.querySelector<HTMLDivElement>('.m-viewport')!
const world = app.querySelector<HTMLDivElement>('.m-world')!
const routes = app.querySelector<HTMLCanvasElement>('.m-routes')!
const pins = app.querySelector<HTMLDivElement>('.m-pins')!
const tip = app.querySelector<HTMLDivElement>('.m-tip')!
const picked = app.querySelector<HTMLParagraphElement>('.m-picked')!
const next = app.querySelector<HTMLButtonElement>('.m-next')!
const ctx = routes.getContext('2d')!

/* ---------- caméra ---------- */

interface Cam {
  x: number
  y: number
  z: number
}

let VW = 0
let VH = 0
let dpr = 1
/** échelle de base : la carte entière tient dans la largeur du parchemin */
const base = () => VW / MAP_W
let cam: Cam = { x: MAP_W / 2, y: MAP_H / 2, z: 1 }

/** la carte fait le tour du monde (comme Google Maps) : un écart en x est ramené entre -½ et +½ largeur */
const wrapX = (dx: number) => dx - MAP_W * Math.round(dx / MAP_W)
/** l'abscisse de la copie du point la plus proche d'une autre */
const near = (x: number, ref: number) => ref + wrapX(x - ref)
const toScreen = (p: { x: number; y: number }) => ({
  x: VW / 2 + wrapX(p.x - cam.x) * base() * cam.z,
  y: VH / 2 + (p.y - cam.y) * base() * cam.z,
})

/** la carte couvre toujours tout le parchemin */
function clampCam(c: Cam): Cam {
  // ordinateur : la carte couvre toute la feuille ; téléphone (feuille plus haute que la carte) : la
  // largeur entière reste visible, centrée en hauteur, sans étirer la carte
  const zFit = phone.matches ? 1 : Math.max(1, VH / (MAP_H * base()))
  const z = Math.max(zFit, c.z)
  const halfW = VW / 2 / (base() * z)
  const halfH = VH / 2 / (base() * z)
  void halfW
  return {
    z,
    // de gauche à droite, la carte se répète : pas de bord
    x: ((c.x % MAP_W) + MAP_W) % MAP_W,
    y: halfH * 2 >= MAP_H ? MAP_H / 2 : Math.min(MAP_H - halfH, Math.max(halfH, c.y)),
  }
}

/** cadre qui montre une liste de points (avec une marge) */
function frame(points: [number, number][], margin = 0.15): Cam {
  const ps = points.map(toMap)
  const xs = ps.map((p) => p.x)
  const ys = ps.map((p) => p.y)
  const w = Math.max(...xs) - Math.min(...xs) || 1
  const h = Math.max(...ys) - Math.min(...ys) || 1
  const z = Math.min((VW / base() / w) * (1 - margin * 2), (VH / base() / h) * (1 - margin * 2), 48)
  return clampCam({ x: (Math.max(...xs) + Math.min(...xs)) / 2, y: (Math.max(...ys) + Math.min(...ys)) / 2, z })
}

// la Chine au centre de la carte du monde
const CENTER_X = toMap([35, 104]).x
const views = {
  // le monde entier, centré (sur téléphone aussi : la feuille a la forme de la carte)
  world: () => clampCam({ x: CENTER_X, y: MAP_H * 0.5, z: 1 }),
  home: () => frame([...MARKETS.filter((m) => m.home).map((m) => m.at), origin]),
  origin: () => clampCam({ ...toMap(origin), z: 22 }),
}

function apply() {
  const s = base() * cam.z
  // loin (vue du monde) : les villes chinoises sont trop serrées pour afficher leur nom
  pins.classList.toggle('view-world', cam.z < 2.2)
  world.style.transform = `translate(${VW / 2 - cam.x * s}px, ${VH / 2 - cam.y * s}px) scale(${s})`
  // la copie de la carte, collée du côté où la vue dépasse le bord
  if (twin) twin.style.left = `${cam.x < MAP_W / 2 ? -MAP_W : MAP_W}px`
  // le trait des frontières garde la même finesse quel que soit le zoom
  drawRoutes()
  placePins()
}

let twin: SVGSVGElement | null = null

/* ---------- routes (pointillés rouges, tracés au fur et à mesure) ---------- */

const arcs = MARKETS.map((m) => ({ id: m.id, home: m.home, p: 0 }))
const selected = new Set<string>()

function drawRoutes() {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, VW, VH)
  const A = toScreen(toMap(origin))
  const curve = (B: { x: number; y: number }, p: number) => {
    const dist = Math.hypot(B.x - A.x, B.y - A.y)
    const mx = (A.x + B.x) / 2
    const my = (A.y + B.y) / 2 - dist * 0.28
    ctx.beginPath()
    ctx.moveTo(A.x, A.y)
    const n = 56
    for (let i = 1; i <= Math.round(n * p); i++) {
      const s = i / n
      ctx.lineTo((1 - s) * (1 - s) * A.x + 2 * (1 - s) * s * mx + s * s * B.x, (1 - s) * (1 - s) * A.y + 2 * (1 - s) * s * my + s * s * B.y)
    }
  }
  ctx.lineCap = 'round'
  arcs.forEach((a) => {
    if (a.p <= 0) return
    const m = MARKETS.find((x) => x.id === a.id)!
    const O = toMap(origin)
    const Bm = toMap(m.at)
    // la route part de l'entreprise vers la copie du marché la plus proche (l'Amérique par le Pacifique)
    const B = { x: A.x + wrapX(Bm.x - O.x) * base() * cam.z, y: toScreen(Bm).y }
    const on = selected.has(m.id)
    // halo lumineux, puis trait en pointillés par-dessus (comme sur la maquette)
    ctx.setLineDash([])
    ctx.shadowColor = 'rgba(90, 150, 255, 0.9)'
    ctx.shadowBlur = on ? 14 : 8
    ctx.strokeStyle = on ? 'rgba(255, 255, 255, 0.85)' : 'rgba(255, 255, 255, 0.45)'
    ctx.lineWidth = on ? 2.4 : 1.6
    curve(B, a.p)
    ctx.stroke()
    ctx.shadowBlur = 0
    ctx.setLineDash([5, 6])
    ctx.strokeStyle = on ? 'rgba(20, 70, 200, 0.95)' : 'rgba(40, 90, 200, 0.7)'
    ctx.lineWidth = 1.3
    curve(B, a.p)
    ctx.stroke()
  })
  ctx.setLineDash([])
}

/* ---------- sceaux et fiche ---------- */

let openId: string | null = null

function buildPins() {
  const o = document.createElement('span')
  o.className = 'm-origin'
  o.dataset.id = 'origin'
  o.innerHTML = `<i></i><b>${t('map.from')} · ${originName}</b>`
  pins.append(o)
  MARKETS.forEach((m) => {
    const b = document.createElement('button')
    b.type = 'button'
    b.className = `m-pin ${m.high ? 'is-high' : ''} ${m.home ? 'is-home' : 'is-abroad'} ${isLive(m) ? '' : 'is-soon'}`
    b.dataset.id = m.id
    b.innerHTML = `<i></i><span>${m.name}</span>`
    b.setAttribute('aria-label', `${m.name}，${t(m.high ? 'map.high' : 'map.mid')}`)
    b.addEventListener('click', (e) => {
      e.stopPropagation()
      if (openId === m.id) {
        void closeFocus()
        return
      }
      // onde au clic, pour bien voir quel repère on a choisi
      const burst = document.createElement('span')
      burst.className = 'm-burst'
      burst.style.left = b.style.left
      burst.style.top = b.style.top
      pins.append(burst)
      window.setTimeout(() => burst.remove(), 850)
      pins.querySelectorAll('.m-pin.is-open').forEach((p) => p.classList.remove('is-open'))
      b.classList.add('is-open')
      void focus(m)
    })
    pins.append(b)
  })
}

function placePins() {
  pins.querySelectorAll<HTMLElement>('[data-id]').forEach((el) => {
    const id = el.dataset.id!
    const at = id === 'origin' ? origin : MARKETS.find((m) => m.id === id)!.at
    const p = toScreen(toMap(at))
    el.style.left = `${p.x}px`
    el.style.top = `${p.y}px`
    el.classList.toggle('is-off', p.x < -20 || p.x > VW + 20 || p.y < -20 || p.y > VH + 20)
  })
}

/** monument du marché ouvert (tour Eiffel, tour de Canton…), dans le coin de la page, s'il existe */
const landmark = app.querySelector<HTMLImageElement>('.m-landmark')!
landmark.addEventListener('error', () => landmark.classList.remove('is-on'))
landmark.addEventListener('load', () => landmark.classList.add('is-on'))
function showLandmark(id: string | null) {
  landmark.classList.remove('is-on')
  if (id) landmark.src = `/landmarks/${id}.webp`
}

/**
 * Marché ouvert : pas de fiche, seulement du texte posé sur la carte.
 * - en haut à droite : la ville, sa province (ou son continent), la distance depuis l'entreprise ;
 * - en bas à droite : le bouton pour choisir ce marché (et le retour au monde) ;
 * - sur le point lui-même : un drapeau qui tombe et se plante, puis se déploie.
 */
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, i?: number) => {
  const e = document.createElement(tag)
  e.className = cls
  if (i !== undefined) e.style.setProperty('--i', String(i))
  return e
}

/** la distance défile de 0 jusqu'au bon nombre de kilomètres */
function countUp(target: HTMLElement, to: number, ms = 1100, delay = 420) {
  const t0 = performance.now() + delay
  const step = (now: number) => {
    if (!target.isConnected) return
    const p = Math.min(1, Math.max(0, (now - t0) / ms))
    target.textContent = Math.round(to * (1 - (1 - p) ** 3)).toLocaleString('zh-CN')
    if (p < 1) requestAnimationFrame(step)
  }
  target.textContent = '0'
  requestAnimationFrame(step)
}

function fillTip(m: Market) {
  tip.replaceChildren()

  const info = el('div', 'm-info')
  const kind = el('small', 'm-info-kind m-line', 0)
  kind.textContent = `${t(m.home ? 'map.home' : 'map.abroad')} · ${t(m.high ? 'map.high' : 'map.mid')}`
  const name = el('b', 'm-info-name m-line', 1)
  name.textContent = m.name
  const place = el('span', 'm-info-place m-line', 2)
  place.textContent = m.home ? `中国 · ${m.region}` : m.region
  const dist = el('span', 'm-info-km m-line', 3)
  const n = el('em', '')
  dist.append(`距${originName.replace(/市$/, '')} `, n, ' 公里')
  info.append(kind, name, place, dist)
  countUp(n, km(m.at))

  const act = el('div', 'm-act')
  const close = el('button', 'm-close')
  close.type = 'button'
  close.textContent = t('map.backWorld')
  close.addEventListener('click', () => void closeFocus())
  const add = el('button', 'm-add')
  add.type = 'button'
  const sync = () => {
    const on = selected.has(m.id)
    add.textContent = isLive(m) ? t(on ? 'map.added' : 'map.add') : '该市场即将开放'
    add.classList.toggle('is-on', on)
    add.classList.toggle('is-soon', !isLive(m))
    add.disabled = !isLive(m)
  }
  add.addEventListener('click', () => {
    // un marché pas encore ouvert ne se choisit pas
    if (!isLive(m)) return
    if (selected.has(m.id)) selected.delete(m.id)
    else selected.add(m.id)
    sync()
    updatePicked()
  })
  sync()
  act.append(close, add)

  tip.append(info, act)
}

/**
 * Mât du drapeau, dessiné : pommeau doré avec sa bague, mât en bois arrondi (reflet sur le côté),
 * bague de métal en bas et fine pointe d'acier qui entre dans le point.
 */
const POLE = `<svg class="m-plant-pole" viewBox="0 0 12 84" aria-hidden="true">
  <defs>
    <linearGradient id="pole-wood" x1="0" x2="1">
      <stop offset="0" stop-color="#2e1d0f"/><stop offset=".3" stop-color="#7a5230"/>
      <stop offset=".5" stop-color="#c39463"/><stop offset=".75" stop-color="#6b4526"/><stop offset="1" stop-color="#2a1a0c"/>
    </linearGradient>
    <linearGradient id="pole-gold" x1="0" x2="1">
      <stop offset="0" stop-color="#8a6420"/><stop offset=".45" stop-color="#f3d58a"/><stop offset="1" stop-color="#9a7228"/>
    </linearGradient>
    <radialGradient id="pole-ball" cx=".35" cy=".3" r=".75">
      <stop offset="0" stop-color="#fff6d2"/><stop offset=".45" stop-color="#e2b65a"/><stop offset="1" stop-color="#85601d"/>
    </radialGradient>
    <linearGradient id="pole-steel" x1="0" x2="1">
      <stop offset="0" stop-color="#3a3f4a"/><stop offset=".45" stop-color="#b9c0cc"/><stop offset="1" stop-color="#3a3f4a"/>
    </linearGradient>
  </defs>
  <rect x="4.7" y="10" width="2.6" height="66" rx="1.3" fill="url(#pole-wood)"/>
  <path d="M4.5 75.5h3l-.2 1.2c-.3 2.4-.7 4.6-1.3 7.3-.6-2.7-1-4.9-1.3-7.3Z" fill="url(#pole-steel)"/>
  <rect x="4.2" y="73.4" width="3.6" height="2.4" rx=".6" fill="url(#pole-gold)"/>
  <rect x="3.6" y="8.6" width="4.8" height="2.2" rx=".8" fill="url(#pole-gold)"/>
  <circle cx="6" cy="5" r="3.9" fill="url(#pole-ball)"/>
</svg>`

/** drapeau planté sur le point du marché ouvert */
function plantFlag(m: Market) {
  const f = el('span', 'm-plant')
  f.dataset.id = m.id
  const stick = el('span', 'm-plant-stick')
  stick.insertAdjacentHTML('beforeend', POLE)
  stick.append(flagWaving(flagOf(m), 'flag-wave m-plant-flag'))
  f.append(el('i', 'm-plant-ring'), el('i', 'm-plant-shadow'), stick)
  pins.append(f)
  placePins()
  // « toc » doux au moment exact où le mât touche le sol (fin de la chute : 0,38 s)
  klack(380)
}

let leaveTimer = 0
function openTip(id: string | null) {
  openId = id
  pins.querySelectorAll<HTMLElement>('.m-pin').forEach((p) => p.classList.toggle('is-open', p.dataset.id === id))
  window.clearTimeout(leaveTimer)
  const m = MARKETS.find((x) => x.id === id)
  if (!m) {
    // tout s'efface en douceur
    showLandmark(null)
    tip.classList.add('is-out')
    pins.querySelectorAll('.m-plant').forEach((f) => f.classList.add('is-out'))
    leaveTimer = window.setTimeout(() => {
      tip.hidden = true
      tip.classList.remove('is-out')
      pins.querySelectorAll('.m-plant').forEach((f) => f.remove())
    }, 560)
    return
  }
  pins.querySelectorAll('.m-plant').forEach((f) => f.remove())
  tip.classList.remove('is-out')
  fillTip(m)
  tip.hidden = false
  plantFlag(m)
  showLandmark(m.id)
}

/** clic sur un point : la caméra s'approche de la zone, puis la fiche se déplie à côté */
/**
 * Clic sur un point : la caméra plonge droit vers lui. Pendant le trajet, le point glisse en ligne
 * droite vers sa place finale (à gauche de la fiche) pendant que le zoom augmente : pas de détour par
 * le centre. Déjà zoomé sur un autre point : on glisse directement de l'un à l'autre.
 */
async function focus(m: Market) {
  if (busy) return
  hideBubble()
  busy = true
  openTip(null)
  // le repère choisi reste mis en avant pendant que la caméra s'approche
  pins.querySelector(`.m-pin[data-id="${m.id}"]`)?.classList.add('is-open')
  const P0 = toMap(m.at)
  const P = { x: near(P0.x, cam.x), y: P0.y }
  const z0 = cam.z
  const z1 = m.zoom
  const S0 = toScreen(P)
  // le point se pose un peu à gauche et en bas du centre : le drapeau au-dessus, le texte en haut à droite
  const S1 = VW < 600 ? { x: VW * 0.4, y: VH * 0.64 } : { x: VW * 0.4, y: VH * 0.6 }
  const ms = z0 > 2 ? 1000 : 1400
  // petit souffle d'air, calé sur le mouvement (plus fort quand la carte file le plus vite)
  whoosh(ms, ease, { up: z1 >= z0, pan: S0.x / VW - 0.5 })
  await tween(ms, (p) => {
    const z = Math.exp(Math.log(z0) + (Math.log(z1) - Math.log(z0)) * p)
    const sx = S0.x + (S1.x - S0.x) * p
    const sy = S0.y + (S1.y - S0.y) * p
    const k = base() * z
    cam = { x: P.x - (sx - VW / 2) / k, y: P.y - (sy - VH / 2) / k, z }
    apply()
  })
  busy = false
  openTip(m.id)
}

/** retour au monde : le zoom diminue régulièrement, le centre glisse en douceur (pas de saut) */
async function closeFocus() {
  if (busy) return
  openTip(null)
  busy = true
  const from = { ...cam }
  const w = views.world()
  const to = { ...w, x: near(w.x, from.x) }
  // le même souffle, à l'envers : le son redescend pendant qu'on s'éloigne
  whoosh(1100, ease, { up: false })
  await tween(1100, (p) => {
    const z = Math.exp(Math.log(from.z) + (Math.log(to.z) - Math.log(from.z)) * p)
    // le centre suit la même courbe que le zoom (sinon il « dérape » au début)
    const q = (1 / from.z - 1 / z) / (1 / from.z - 1 / to.z || 1)
    cam = { x: from.x + (to.x - from.x) * q, y: from.y + (to.y - from.y) * q, z }
    apply()
  })
  cam = clampCam(to)
  apply()
  busy = false
}

function updatePicked() {
  pins.querySelectorAll<HTMLElement>('.m-pin').forEach((p) => p.classList.toggle('is-picked', selected.has(p.dataset.id!)))
  const names = MARKETS.filter((m) => selected.has(m.id)).map((m) => m.name)
  picked.textContent = names.length ? `${fill(t('map.picked'), { n: names.length })}：${names.join('、')}` : t('map.pickNone')
  const show = names.length > 0 && next.hidden
  const change = next.hidden === !!names.length
  // le bouton suivant apparaît (ou disparaît) : le retour et la loupe glissent en douceur jusqu'à
  // leur nouvelle place, un peu floutés pendant le trajet (animation FLIP)
  const pick = app!.querySelector<HTMLElement>('.m-pick')!
  const from = change ? pick.getBoundingClientRect().left : 0
  next.hidden = !names.length
  if (change) {
    const dx = from - pick.getBoundingClientRect().left
    if (dx && !matchMedia('(prefers-reduced-motion: reduce)').matches && WEAK)
      pick.animate([{ transform: `translateX(${dx}px)` }, { transform: 'none' }], { duration: 520, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' })
    else if (dx && !matchMedia('(prefers-reduced-motion: reduce)').matches)
      pick.animate(
        [
          { transform: `translateX(${dx}px)`, filter: 'blur(0)' },
          { transform: `translateX(${dx * 0.45}px)`, filter: 'blur(2.5px)', offset: 0.45 },
          { transform: 'none', filter: 'blur(0)' },
        ],
        { duration: 620, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
      )
  }
  if (show) {
    solveIn(next)
    warmLater()
  }
  drawRoutes()
  saveMarkets()
}

/* le bouton « 生成我的市场课程 » apparaît en bleu avec un « solve » : l'inverse d'une dissolution —
   des grains épars qui se rassemblent vite en bouton net, puis des ondes qui partent du bouton en boucle (« clique-moi »).
   Filtre SVG léger (bruit calculé une seule fois, une seule octave, zone serrée) et seuil progressif
   (pas de paliers) pour que ce soit fluide ; il démarre une fois le zoom de la carte lancé. */
let solveRun = 0
function solveIn(btn: HTMLElement) {
  btn.classList.remove('is-solved')
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return void btn.classList.add('is-solved')
  // machine modeste : un simple fondu, sans le filtre en grains (recalculé à chaque image)
  if (WEAK) {
    btn.animate([{ opacity: 0, transform: 'scale(0.96)' }, { opacity: 1, transform: 'none' }], { duration: 420, easing: 'ease-out' })
    return void btn.classList.add('is-solved')
  }
  let f = document.querySelector<SVGSVGElement>('#m-solve-svg')
  if (!f) {
    document.body.insertAdjacentHTML(
      'beforeend',
      `<svg id="m-solve-svg" width="0" height="0" style="position:absolute" aria-hidden="true"><filter id="m-solve" x="-12%" y="-30%" width="124%" height="160%" color-interpolation-filters="sRGB">
        <feTurbulence type="fractalNoise" baseFrequency="0.75" numOctaves="1" seed="4" result="n"/>
        <feDisplacementMap in="SourceGraphic" in2="n" scale="0" xChannelSelector="R" yChannelSelector="G" result="d"/>
        <feComponentTransfer in="n" result="m"><feFuncA type="linear" slope="6" intercept="-6"/></feComponentTransfer>
        <feComposite in="d" in2="m" operator="in"/>
      </filter></svg>`,
    )
    f = document.querySelector<SVGSVGElement>('#m-solve-svg')!
  }
  const disp = f.querySelector('feDisplacementMap')!
  const mask = f.querySelector('feFuncA')!
  const run = ++solveRun
  const T = 750
  const DELAY = 80
  const t0 = performance.now() + DELAY
  btn.style.opacity = '0'
  btn.style.filter = 'url(#m-solve)'
  // départ : tout est « dissous » (aucun grain visible, grains très éparpillés)
  mask.setAttribute('intercept', '-6')
  disp.setAttribute('scale', '46')
  const ease = (k: number) => 0.5 - Math.cos(Math.PI * k) / 2
  const step = (now: number) => {
    if (run !== solveRun) return
    const k = Math.max(0, Math.min(1, (now - t0) / T))
    const e = ease(k)
    disp.setAttribute('scale', (46 * Math.pow(1 - e, 1.6)).toFixed(2))
    // le seuil monte doucement : les grains apparaissent un à un, puis se rejoignent
    mask.setAttribute('intercept', (-6 + 7.2 * e).toFixed(3))
    btn.style.opacity = String(Math.min(1, e * 2.2))
    if (k < 1) requestAnimationFrame(step)
    else {
      btn.style.filter = ''
      btn.style.opacity = ''
      btn.classList.add('is-solved')
    }
  }
  requestAnimationFrame(step)
}

// les marchés choisis sont gardés par le serveur (rapports détaillés et vidéo par pays)
let saveTimer = 0
function saveMarkets() {
  const id = draft?.analysisId
  const company = draft?.companyId
  // mode essai : la fiche est celle de la démo, on n'y enregistre rien
  if ((!id && !company) || busy || essai) return
  window.clearTimeout(saveTimer)
  saveTimer = window.setTimeout(() => {
    if (id) void updateAnalysis(id, { markets: [...selected] }).catch(() => undefined)
    // sans site, les marchés vont directement dans la fiche entreprise
    else if (company) void updateCompany(company, { markets: [...selected] }).catch(() => undefined)
  }, 600)
}

viewport.addEventListener('click', () => {
  if (openId) void closeFocus()
})
tip.addEventListener('click', (e) => e.stopPropagation())

/* ---------- on fait glisser la carte, on zoome (molette, pincement), comme sur Google Maps ---------- */

const parch = app.querySelector<HTMLDivElement>('.parch')!
const Z_MAX = 40
const touches = new Map<number, { x: number; y: number }>()
let dragged = false
let downAt = { x: 0, y: 0 }
let pinch0: { d: number; z: number } | null = null
/** zoome autour d'un point de l'écran (il reste sous le doigt ou la souris) */
function zoomAt(z: number, sx: number, sy: number) {
  const r = viewport.getBoundingClientRect()
  const ox = sx - r.left - VW / 2
  const oy = sy - r.top - VH / 2
  const k0 = base() * cam.z
  const mx = cam.x + ox / k0
  const my = cam.y + oy / k0
  const c = clampCam({ ...cam, z: Math.min(Z_MAX, z) })
  const k1 = base() * c.z
  cam = clampCam({ x: mx - ox / k1, y: my - oy / k1, z: c.z })
  apply()
}
const grabbable = (t: EventTarget | null) => !(t as HTMLElement).closest('a, input, .m-tip, .m-picker, button:not(.m-pin)')
parch.addEventListener('pointerdown', (e) => {
  if (busy || !grabbable(e.target) || (e.pointerType === 'mouse' && e.button !== 0)) return
  touches.set(e.pointerId, { x: e.clientX, y: e.clientY })
  if (touches.size === 1) {
    dragged = false
    downAt = { x: e.clientX, y: e.clientY }
  }
  if (touches.size === 2) {
    const [a, b] = [...touches.values()]
    pinch0 = { d: Math.hypot(a.x - b.x, a.y - b.y), z: cam.z }
  }
})
window.addEventListener('pointermove', (e) => {
  const prev = touches.get(e.pointerId)
  if (!prev || busy) return
  const now = { x: e.clientX, y: e.clientY }
  touches.set(e.pointerId, now)
  if (!dragged && Math.hypot(now.x - downAt.x, now.y - downAt.y) < 5) return
  if (!dragged) {
    dragged = true
    parch.classList.add('is-grabbing')
    hideBubble()
  }
  if (touches.size >= 2 && pinch0) {
    const [a, b] = [...touches.values()]
    zoomAt((pinch0.z * Math.hypot(a.x - b.x, a.y - b.y)) / (pinch0.d || 1), (a.x + b.x) / 2, (a.y + b.y) / 2)
    return
  }
  // la carte suit la main (pendant un pincement, le milieu des deux doigts la fait glisser aussi)
  const k = base() * cam.z * (touches.size >= 2 ? 2 : 1)
  cam = clampCam({ ...cam, x: cam.x - (now.x - prev.x) / k, y: cam.y - (now.y - prev.y) / k })
  apply()
})
const release = (e: PointerEvent) => {
  if (!touches.delete(e.pointerId)) return
  if (touches.size < 2) pinch0 = null
  if (!touches.size) parch.classList.remove('is-grabbing')
}
window.addEventListener('pointerup', release)
window.addEventListener('pointercancel', release)
// après un glissement, le clic qui suit n'ouvre ni ne ferme rien
parch.addEventListener(
  'click',
  (e) => {
    if (!dragged) return
    dragged = false
    e.stopPropagation()
    e.preventDefault()
  },
  true,
)
parch.addEventListener(
  'wheel',
  (e) => {
    if (busy) return
    e.preventDefault()
    hideBubble()
    zoomAt(cam.z * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)), e.clientX, e.clientY)
  },
  { passive: false },
)

/* ---------- mise en page ---------- */

function resize() {
  // taille de mise en page (offsetWidth ignore l'inclinaison 3D du parchemin)
  VW = viewport.offsetWidth
  VH = viewport.offsetHeight
  if (!VW || !VH) return
  dpr = Math.min(2, window.devicePixelRatio || 1)
  routes.width = Math.round(VW * dpr)
  routes.height = Math.round(VH * dpr)
  routes.style.width = `${VW}px`
  routes.style.height = `${VH}px`
  cam = clampCam(cam)
  apply()
}

/* ---------- animation ---------- */

const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
const ease = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2)
const wait = (ms: number) => new Promise((r) => window.setTimeout(r, reduced ? 0 : ms))
function tween(ms: number, step: (p: number) => void) {
  return new Promise<void>((resolve) => {
    if (reduced) {
      step(1)
      resolve()
      return
    }
    const t0 = performance.now()
    const tick = (now: number) => {
      const p = Math.min(1, (now - t0) / ms)
      step(ease(p))
      if (p < 1) requestAnimationFrame(tick)
      else resolve()
    }
    requestAnimationFrame(tick)
  })
}

/** déplacement de caméra : zoom régulier (échelle logarithmique), qui prend un peu de hauteur en route */
async function fly(dest: Cam, ms = 1500, lift = 0.28) {
  const from = { ...cam }
  const to = { ...dest, x: near(dest.x, from.x) }
  await tween(ms, (p) => {
    const z = Math.exp(Math.log(from.z) + (Math.log(to.z) - Math.log(from.z)) * p)
    const dip = 1 - Math.sin(Math.PI * p) * lift
    cam = clampCam({ x: from.x + (to.x - from.x) * p, y: from.y + (to.y - from.y) * p, z: z * dip })
    apply()
  })
}


/* ---------- « 选择一个目的地 » : liste des destinations (国内 / 海外), avec recherche ---------- */

// la recherche est secondaire (on choisit surtout sur la carte) : une petite loupe discrète
const pickBtn = app.querySelector<HTMLButtonElement>('.m-pick-btn')!
pickBtn.title = t('map.pick')
pickBtn.setAttribute('aria-label', t('map.pick'))
const picker = app.querySelector<HTMLDivElement>('.m-picker')!
const search = picker.querySelector<HTMLInputElement>('.m-search')!
const groups = picker.querySelector<HTMLDivElement>('.m-groups')!

function renderPicker() {
  const q = search.value.trim()
  const hit = (m: Market) => !q || m.name.includes(q)
  groups.replaceChildren()
  for (const home of [true, false]) {
    const list = MARKETS.filter((m) => m.home === home && hit(m))
    if (!list.length) continue
    const g = document.createElement('div')
    g.className = 'm-group'
    const h = document.createElement('p')
    h.textContent = t(home ? 'map.home' : 'map.abroad')
    g.append(h)
    list.forEach((m) => {
      const b = document.createElement('button')
      b.type = 'button'
      b.className = `m-option ${selected.has(m.id) ? 'is-on' : ''} ${isLive(m) ? '' : 'is-soon'}`
      b.innerHTML = `<span class="m-option-name"></span><small class="m-option-km"></small>${isLive(m) ? `<i class="${m.high ? 'is-high' : ''}" title="${t(m.high ? 'map.high' : 'map.mid')}"></i>` : '<em class="m-soon">即将开放</em>'}`
      b.prepend(flagStatic(flagOf(m), 'flag m-option-flag'))
      b.querySelector('.m-option-name')!.textContent = m.name
      b.querySelector('.m-option-km')!.textContent = kmText(m.at)
      b.addEventListener('click', () => {
        openPicker(false)
        void goTo(m)
      })
      g.append(b)
    })
    groups.append(g)
  }
  if (!groups.children.length) {
    const p = document.createElement('p')
    p.className = 'm-empty'
    p.textContent = t('map.noMatch')
    groups.append(p)
  }
}

function openPicker(on: boolean) {
  picker.hidden = !on
  pickBtn.setAttribute('aria-expanded', String(on))
  if (on) {
    renderPicker()
    search.focus()
  }
}

/** depuis la liste : même chose qu'un clic sur le point */
const goTo = (m: Market) => focus(m)

// « 不知道去哪？帮我比较 » : comparatif rapide des pays ouverts à l'étranger ; « 选这个市场 » le coche et va dessus
app.querySelector<HTMLButtonElement>('.cmp-open')!.addEventListener('click', () => {
  hideBubble()
  openPicker(false)
  openCompare({
    analysisId: draft?.analysisId ?? null,
    companyId: draft?.companyId ?? null,
    company: draft?.name?.trim() ?? '',
    markets: ALL_MARKETS.filter((m) => !m.home && isLive(m)).map((m) => m.id),
    onPick: (id) => {
      const m = marketById(id)
      if (!m) return
      selected.add(id)
      updatePicked()
      void goTo(m)
    },
  })
})

pickBtn.addEventListener('click', () => {
  hideBubble()
  openPicker(picker.hidden !== false)
})
search.addEventListener('input', renderPicker)
document.addEventListener('click', (e) => {
  if (picker.hidden === false && !(e.target as HTMLElement).closest('.m-pick')) openPicker(false)
})
// Échap : ferme la liste si elle est ouverte, sinon revient à la vue du monde
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return
  if (picker.hidden === false) openPicker(false)
  else if (openId) void closeFocus()
})

// retour à l'étape d'avant : la vérification des infos de l'entreprise (lien collé ; l'analyse déjà
// faite est réutilisée, rien n'est relancé), ou le formulaire pour ceux qui n'ont pas de site
const backBtn = app.querySelector<HTMLButtonElement>('.m-back')!
backBtn.title = t('map.back')
backBtn.setAttribute('aria-label', t('map.back'))
backBtn.addEventListener('click', () => {
  location.href = draft?.url ? `/review.html?url=${encodeURIComponent(draft.url)}` : '/profile.html'
})

let busy = true

/** un point apparaît : sa route se trace depuis l'entreprise, puis il s'allume */
async function spawn(m: Market) {
  const a = arcs.find((x) => x.id === m.id)!
  await tween(420, (p) => {
    a.p = p
    drawRoutes()
  })
  pins.querySelector(`[data-id="${m.id}"]`)?.classList.add('is-shown')
}

async function play() {
  // 1. le parchemin se déroule sur la ville de l'entreprise uniquement
  cam = views.origin()
  apply()
  await wait(300)
  scroll.classList.add('is-open')
  await wait(900)
  pins.querySelector('.m-origin')?.classList.add('is-shown')
  await wait(1200)
  scroll.classList.add('is-done')
  if (!phone.matches) window.setTimeout(showBubble, 450)
  // 2. on recule jusqu'au monde entier
  await fly(views.world(), 1700)
  // téléphone : le personnage surgit au-dessus de la carte une fois qu'elle est entièrement dépliée
  if (phone.matches) {
    mascotEl.classList.add('is-up')
    window.setTimeout(showBubble, 600)
  }
  // 3. les points apparaissent un par un : d'abord la Chine et la Grande Baie, puis l'étranger
  const order = [...MARKETS.filter((m) => m.home), ...MARKETS.filter((m) => !m.home)]
  await Promise.all(order.map((m, i) => wait(i * 85).then(() => spawn(m))))
  busy = false
  updatePicked()
}

/** aura au clic sur les boutons bleus : une onde depuis le point cliqué + un halo autour du bouton */
document.addEventListener('pointerdown', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>('.m-add, .m-pick-btn, .m-next, .mm-go')
  if (!b || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const r = b.getBoundingClientRect()
  const wave = document.createElement('span')
  wave.className = 'm-ripple'
  const dot = document.createElement('i')
  dot.style.left = `${e.clientX - r.left}px`
  dot.style.top = `${e.clientY - r.top}px`
  wave.append(dot)
  const aura = document.createElement('span')
  aura.className = 'm-aura'
  b.append(wave, aura)
  window.setTimeout(() => {
    wave.remove()
    aura.remove()
  }, 950)
})

/*
 * Bouton « 生成我的市场课程 » : le personnage à la longue-vue tourne sur lui-même dans un nuage
 * d'encre et en ressort habillé aux couleurs du marché choisi (béret, chapeau tyrolien…), puis on
 * entre dans le studio où il prépare le cours.
 */
next.addEventListener('click', () => void morph())

/** couleurs des confettis (celles du drapeau) */
const COLORS: Record<string, [string, string]> = {
  fr: ['#0055a4', '#ef4135'],
  de: ['#dd0000', '#ffce00'],
  us: ['#b22234', '#3c3b6e'],
  gb: ['#c8102e', '#012169'],
  in: ['#ff9933', '#138808'],
  cn: ['#de2910', '#ffde00'],
}

async function morph() {
  const ids = [...selected]
  const first = marketById(ids[0])
  if (!first || busy) return
  busy = true
  if (draft) saveDraft({ ...draft, markets: ids })
  else saveDraft({ name: '', url: null, city: originName, about: '', logo: null, docs: [], analysisId: null, markets: ids })
  // le cours se fabrique pour un compte Zhihu : sans compte relié, on part se connecter et on reviendra ici
  // (les marchés choisis sont gardés ci-dessus ; au retour, « zhihu=linked » relance cette transformation)
  if (!essai && !(await requireZhihu())) return
  const c = costumeOf(first)
  // un vrai cours : on quitte le mode « 测试 » (gardé dans l'onglet), sinon le studio montrerait le contenu de démo
  try {
    sessionStorage.removeItem('studio-test')
  } catch {
    // stockage bloqué : rien à retirer
  }
  // la fabrication du cours démarre tout de suite sur le serveur, pendant la transformation
  // (mode essai : rien n'est fabriqué ; le studio simule le chargement à partir de maintenant)
  if (essai) {
    try {
      sessionStorage.setItem(ESSAI_START, String(Date.now()))
    } catch {
      // stockage bloqué : le studio partira de son ouverture
    }
  } else for (const id of ids) void startProduction(id, draft?.name?.trim() || '你的品牌', draft?.analysisId ?? null, draft?.companyId ?? null)
  const goto = () => (location.href = `/studio.html?m=${encodeURIComponent(first.id)}`)

  const o = document.createElement('div')
  o.className = 'm-morph'
  o.style.setProperty('--c1', COLORS[c.code]?.[0] ?? '#1f4fd1')
  o.style.setProperty('--c2', COLORS[c.code]?.[1] ?? '#f3c14a')
  // les pièces sont posées autour du personnage (dans la scène) : la première à sa gauche, à mi-hauteur,
  // les deux autres à sa droite, l'une au-dessus de l'autre
  o.innerHTML = `
    <div class="mm-rays" aria-hidden="true"></div>
    <p class="mm-title"><span></span></p>
    <div class="mm-stage">
      <span class="mm-ring" aria-hidden="true"></span>
      <div class="mm-base"></div>
      <div class="mm-new"></div>
      <div class="mm-dots" aria-hidden="true">${'<i></i>'.repeat(16)}</div>
      <span class="mm-item mm-hat"><span class="mm-orb">${hatSvg(c.code)}</span></span>
      <span class="mm-item mm-extra"><span class="mm-orb">${extraSvg(c.code)}</span></span>
      <span class="mm-item mm-flag"><span class="mm-orb"></span></span>
    </div>
    <div class="mm-say" role="status"><b class="mm-hello"></b><p></p></div>
    <button class="mm-go" type="button">进入课程工作室 →</button>`
  // la page tourne derrière une vague de bleus façon verre liquide (sweepPage, du kit liquid-glass) :
  // elle se penche vers le bouton, puis la vague s'ouvre en cercle depuis lui et la scène de l'habillage
  // est déjà là derrière. Sans WebGL ou avec moins d'animations, la scène s'affiche simplement.
  await new Promise<void>((done) => {
    const change = () => {
      o.classList.add('is-turned')
      app!.append(o)
      done()
    }
    if (!sweepPage({ ...sweepFrom(next, 'center'), colors: SWEEP_BLUE, tune: TURN, work: Promise.resolve(), change })) change()
  })
  // pièces dessinées en 3D (web/public/pet-country/<code>/hat.webp, outfit.webp, flag.webp) si elles
  // existent ; sinon, les dessins simples d'outfits.ts et le drapeau qui flotte
  const pieceImg = (sel: string, name: string, fallback: () => void) => {
    const host = o.querySelector<HTMLElement>(`${sel} .mm-orb`)!
    const img = new Image()
    img.alt = ''
    img.draggable = false
    img.className = 'mm-piece'
    img.onload = () => host.replaceChildren(img)
    img.onerror = fallback
    img.src = `/pet-country/${c.code}/${name}.webp`
  }
  pieceImg('.mm-hat', 'hat', () => undefined)
  pieceImg('.mm-extra', 'outfit', () => undefined)
  pieceImg('.mm-flag', 'flag', () => o.querySelector('.mm-flag .mm-orb')!.append(flagWaving(flagOf(first))))
  // les petits points qui partent du personnage quand il apparaît, aux couleurs du drapeau
  o.querySelectorAll<HTMLElement>('.mm-dots i').forEach((el, i) => {
    el.style.setProperty('--a', `${(i / 16) * 360 + Math.random() * 14}deg`)
    el.style.setProperty('--r', (0.7 + Math.random() * 0.7).toFixed(2))
    el.style.setProperty('--t', `${Math.random() * 0.15}s`)
  })
  // départ vers le studio (clic sur le bouton, ou tout seul au bout de quelques secondes) : des ondes partent
  // du bouton, la bulle part en grains, l'écran passe en bleu nuit et la lumière s'ouvre sous le personnage
  let leaving = false
  const leave = async () => {
    if (leaving) return
    leaving = true
    step('is-leave')
    void grain(say, true, 600)
    await wait(window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 950)
    goto()
  }
  o.querySelector('.mm-go')!.addEventListener('click', () => void leave())
  // le texte de la bulle est en place dès le début (invisible) : rien ne bouge quand elle apparaît
  const say = o.querySelector<HTMLElement>('.mm-say')!
  say.querySelector('b')!.textContent = HELLO[c.code] ?? 'Hello!'
  say.querySelector('p')!.innerHTML = fill(t('map.morph'), { country: c.country, outfit: c.outfit })
  const title = o.querySelector<HTMLElement>('.mm-title span')!
  const step = (cls: string) => o.classList.add(cls)

  // le personnage « nu », curieux ; les pièces de la tenue apparaissent l'une après l'autre (la première
  // tout de suite) et à chaque fois il tourne la tête vers elle
  const base = mountMascot(o.querySelector<HTMLElement>('.mm-base')!, CURIOUS)
  const ready = mountCostume(o.querySelector<HTMLElement>('.mm-new')!, c)
  const pieces = [
    { cls: 'is-hat', label: '帽子！', look: [-1, 0] },
    { cls: 'is-extra', label: '衣服！', look: [1, -0.5] },
    { cls: 'is-flag', label: '国旗！', look: [1, 0.5] },
  ] as const
  step('is-on')
  // la scène apparaît sous la lueur des bords, et le petit Liu blanc fait son entrée
  await wait(90)
  step('is-enter')
  await wait(900)
  for (const pc of pieces) {
    base.look(pc.look[0], pc.look[1])
    title.textContent = pc.label
    step(pc.cls)
    await wait(560)
  }
  base.look(0, -0.3)
  await wait(180)

  // les pièces filent vers lui ; il se défait en grains… et ressort en grains, habillé aux couleurs du pays
  title.textContent = '变身！'
  step('is-merge')
  await wait(360)
  await ready
  // les deux se croisent : l'ancien part en grains pendant que le nouveau arrive en grains
  const gone = grain(o.querySelector<HTMLElement>('.mm-base')!, true, 650)
  await wait(260)
  step('is-new')
  await grain(o.querySelector<HTMLElement>('.mm-new')!, false, 800)
  await gone
  base.destroy()
  title.textContent = '变身完成！'
  step('is-say')
  typeOut(say.querySelector('p')!, { delay: 250, sound: false })
  await wait(900)
  step('is-go')
  await wait(4200)
  void leave()
}

/** prépare à l'avance la photo de la page et les dessins de la vague (sinon le premier clic saccade) :
    quand le bouton bleu a fini d'apparaître et que la page est au repos (jamais pendant que les boutons
    glissent : ça les faisait ramer), ou au survol du bouton */
let unwarm = () => undefined as void
let warmedAt = 0
function warmTurn() {
  // une préparation récente suffit : la relancer juste avant le clic la jetterait
  if (next.hidden || performance.now() - warmedAt < 4000) return
  warmedAt = performance.now()
  unwarm()
  unwarm = warmSweep(next, 'center')
}
function warmLater() {
  const idle = (window as Window & { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => number }).requestIdleCallback
  window.setTimeout(() => (idle ? idle(warmTurn, { timeout: 1500 }) : warmTurn()), 900)
}
next.addEventListener('pointerenter', warmTurn)

/** les réglages de notre bascule : la page se penche vite et peu (la carte reste lisible), la vague
    déforme moins et passe plus vite que les réglages d'origine du kit */
const TURN = {
  gather: WEAK ? 300 : 420,
  snap: 360,
  hold: 1.1,
  strike: 1.3,
  rippleRun: 650,
  release: 900,
  run: 1300,
  letGo: 180,
  dots: WEAK ? 0 : 0.35,
  wave: WEAK
    ? { amplitude: 10, swell: 6, aberration: 0, blur: 0, blurAhead: 0, blurBehind: 0, particleCount: 0, pull: 8, inhale: 16 }
    : { amplitude: 15, swell: 10, aberration: 0.35, blur: 9, blurAhead: 60, blurBehind: 140, particleCount: 28, pull: 10, inhale: 24 },
}

/** la vague du sweep, du fond de son sillage à son front : bleu profond, bleu vif, bleu clair, bleu pâle */
const SWEEP_BLUE = ['#0b3aa8', '#1f5ff0', '#6fa4ff', '#dbe8ff']

let grainN = 0
/** apparition (out = false) ou disparition (out = true) en grains : un bruit fin sert de masque dont le seuil
    monte ou descend, et les grains s'éparpillent un peu (même effet que le bouton bleu de la carte) */
function grain(el: HTMLElement, out: boolean, ms: number): Promise<void> {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
    el.style.opacity = out ? '0' : ''
    return Promise.resolve()
  }
  const id = `m-grain-${++grainN}`
  document.body.insertAdjacentHTML(
    'beforeend',
    `<svg id="${id}-svg" width="0" height="0" style="position:absolute" aria-hidden="true"><filter id="${id}" x="-15%" y="-15%" width="130%" height="130%" color-interpolation-filters="sRGB">
      <feTurbulence type="fractalNoise" baseFrequency="0.7" numOctaves="1" seed="${grainN}" result="n"/>
      <feDisplacementMap in="SourceGraphic" in2="n" scale="0" xChannelSelector="R" yChannelSelector="G" result="d"/>
      <feComponentTransfer in="n" result="m"><feFuncA type="linear" slope="6" intercept="${out ? 1.2 : -6}"/></feComponentTransfer>
      <feComposite in="d" in2="m" operator="in"/>
    </filter></svg>`,
  )
  const svgEl = document.getElementById(`${id}-svg`)!
  const disp = svgEl.querySelector('feDisplacementMap')!
  const mask = svgEl.querySelector('feFuncA')!
  el.style.filter = `url(#${id})`
  el.style.opacity = out ? '1' : '0'
  const smooth = (k: number) => 0.5 - Math.cos(Math.PI * k) / 2
  const t0 = performance.now()
  return new Promise((done) => {
    const frame = (now: number) => {
      const k = Math.min(1, (now - t0) / ms)
      // v : 0 = tout en grains éparpillés, 1 = entier
      const v = out ? 1 - smooth(k) : smooth(k)
      disp.setAttribute('scale', (40 * Math.pow(1 - v, 1.6)).toFixed(2))
      mask.setAttribute('intercept', (-6 + 7.2 * v).toFixed(3))
      el.style.opacity = String(Math.min(1, v * 2.2))
      if (k < 1) return void requestAnimationFrame(frame)
      el.style.filter = ''
      el.style.opacity = out ? '0' : ''
      svgEl.remove()
      done()
    }
    requestAnimationFrame(frame)
  })
}document.addEventListener('contextmenu', (e) => {
  if ((e.target as HTMLElement).closest('.f-paper, .parch')) e.preventDefault()
})

/* ---------- démarrage : on charge la carte, puis on lance le déroulé ---------- */

buildPins()
new ResizeObserver(() => resize()).observe(viewport)
fetch('/map/world.svg')
  .then((r) => r.text())
  .then((text) => {
    world.innerHTML = text
    const svgEl = world.querySelector('svg')
    if (svgEl) {
      twin = svgEl.cloneNode(true) as SVGSVGElement
      twin.classList.add('m-twin')
      world.append(twin)
    }
  })
  .catch(() => {
    // pas de carte : on garde le parchemin et les sceaux
  })
  .finally(() => {
    resize()
    void play().then(resumeAfterZhihu)
  })

/** retour de la connexion Zhihu : les marchés choisis avant de partir sont repris et le cours se lance tout seul */
function resumeAfterZhihu() {
  const back = zhihuReturn()
  if (back !== 'linked') return
  const ids = (loadDraft()?.markets ?? []).filter((id) => {
    const m = marketById(id)
    return !!m && isLive(m)
  })
  if (!ids.length) return
  ids.forEach((id) => selected.add(id))
  updatePicked()
  void morph()
}

// version publique : la comparaison des pays est réservée au jury (cadenas, le clic ouvre « 评委入口 »)
document.querySelectorAll<HTMLElement>('.cmp-open').forEach((b) => lockEl(b, '国家比较是评委版功能。'))
