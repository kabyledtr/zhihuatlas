// Le personnage (刘看山 en béret et marinière), debout sur le sommet, monté en couches :
//   corps (béret compris, sans l'œil), œil ouvert, œil fermé, bout de foulard qui flotte.
// Le béret fait partie de l'image du corps : il ne peut jamais manquer.
// Les couches corps et œil ouvert ont le même cadre : elles se superposent exactement.
// Les images sont dans web/public/pet/ ; positions en % du cadre (777 × 960 px d'origine).

import { typeOut } from './typewriter'

interface Piece {
  name: string
  src: string
  /** coin haut gauche et largeur, en % du cadre ; absent = toute la surface */
  box?: { x: number; y: number; w: number }
}

export interface MascotConfig {
  /** couches, de l'arrière vers l'avant */
  pieces: Piece[]
  /** centre de l'œil, en % du cadre (pour que le regard suive la souris) */
  eye: { x: number; y: number }
  /** taille du cadre d'origine, en px (pour garder les proportions) */
  frame: { w: number; h: number }
  /** déplacement de l'œil fermé quand il regarde (en % de sa propre boîte), s'il diffère du béret */
  closedLook?: { x: number; y: number }
}

/** le personnage en béret et marinière, avec son ordinateur (accueil) */
export const BERET: MascotConfig = {
  frame: { w: 777, h: 960 },
  eye: { x: 43.6, y: 29.5 },
  pieces: [
  { name: 'scarf', src: '/pet/scarf.webp', box: { x: 1, y: 44, w: 22 } },
  { name: 'body', src: '/pet/body.webp' },
  { name: 'eye-open', src: '/pet/eye-open.webp' },
  { name: 'eye-closed', src: '/pet/eye-closed.webp', box: { x: 40.2, y: 28.9, w: 7 } },
  ],
}

/** le personnage qui salue de la main (accueil, debout sur la roche) */
export const WAVE: MascotConfig = {
  frame: { w: 850, h: 1110 },
  eye: { x: 52.88, y: 26.35 },
  pieces: [
    { name: 'body', src: '/pet-wave/body.webp' },
    { name: 'eye-open', src: '/pet-wave/eye-open.webp' },
    { name: 'eye-closed', src: '/pet-wave/eye-closed.webp', box: { x: 45.71, y: 23.44, w: 13.18 } },
  ],
}

/** le personnage sans habits, curieux, une main au menton (page profil) */
export const CURIOUS: MascotConfig = {
  frame: { w: 810, h: 1177 },
  eye: { x: 50, y: 28.6 },
  pieces: [
    { name: 'body', src: '/pet-curious/body.webp' },
    { name: 'eye-open', src: '/pet-curious/eye-open.webp' },
    { name: 'eye-closed', src: '/pet-curious/eye-closed.webp', box: { x: 45.6, y: 27.6, w: 8.9 } },
  ],
}

/** le personnage à la longue-vue, qui scrute l'horizon (page carte) */
export const SCOPE: MascotConfig = {
  frame: { w: 1053, h: 968 },
  eye: { x: 42.94, y: 28.99 },
  pieces: [
    { name: 'body', src: '/pet-scope/body.webp' },
    { name: 'eye-open', src: '/pet-scope/eye-open.webp' },
    { name: 'eye-closed', src: '/pet-scope/eye-closed.webp', box: { x: 39.22, y: 25.83, w: 9.31 } },
  ],
}

/** le personnage en tenue d'un pays (web/public/pet-country/<code>/), une baguette à la main */
function costume(code: string, w: number, h: number, eye: [number, number], closed: [number, number, number]): MascotConfig {
  return {
    frame: { w, h },
    eye: { x: eye[0], y: eye[1] },
    // l'œil ouvert bouge de 2,2 % × 1,8 % du cadre : l'œil fermé (dans sa petite boîte) doit suivre pareil
    closedLook: { x: (2.2 * 100) / closed[2], y: (1.8 * 100 * h) / (closed[2] * w) },
    pieces: [
      { name: 'body', src: `/pet-country/${code}/body.webp` },
      { name: 'eye-open', src: `/pet-country/${code}/eye-open.webp` },
      { name: 'eye-closed', src: `/pet-country/${code}/eye-closed.webp`, box: { x: closed[0], y: closed[1], w: closed[2] } },
    ],
  }
}

export const COSTUMES: Record<string, MascotConfig> = {
  fr: costume('fr', 877, 1060, [41.12, 22.62], [36.6, 18.87, 8.89]),
  de: costume('de', 876, 1113, [40.9, 26.32], [36.42, 22.73, 8.9]),
  us: costume('us', 939, 1132, [44.67, 27.23], [40.15, 23.5, 8.95]),
  gb: costume('gb', 885, 1100, [41.0, 25.45], [36.5, 21.82, 8.93]),
  in: costume('in', 944, 1208, [42.07, 29.26], [37.61, 25.75, 8.9]),
}

const reduced = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
const rand = (min: number, max: number) => min + Math.random() * (max - min)

export interface Mascot {
  /** le personnage dit quelque chose dans une bulle, à gauche de sa tête (une erreur, un conseil…) ;
   *  null la referme */
  say: (text: string | null, shake?: boolean) => void
  /** un clin d'œil */
  wink: () => void
  /** fait regarder dans une direction (-1…1 ; null : il suit de nouveau la souris) */
  look: (x: number | null, y?: number) => void
  /** petit saut de joie */
  hop: () => void
  destroy: () => void
}

export function mountMascot(host: HTMLElement, config: MascotConfig = BERET): Mascot {
  // ombres douces sous les pieds, posées sur la montagne (elles ne sautent pas avec lui)
  const shadow = document.createElement('div')
  shadow.className = 'feet-shadow'
  host.append(shadow)

  // .bob : la respiration ; .rig : les couches (et le saut au clic)
  const bob = document.createElement('div')
  bob.className = 'bob'
  const rig = document.createElement('div')
  rig.className = 'rig'
  rig.style.aspectRatio = `${config.frame.w} / ${config.frame.h}`
  if (config.closedLook) {
    rig.style.setProperty('--closed-x', `${config.closedLook.x}%`)
    rig.style.setProperty('--closed-y', `${config.closedLook.y}%`)
  }

  for (const p of config.pieces) {
    const img = document.createElement('img')
    img.src = p.src
    img.alt = ''
    img.decoding = 'async'
    img.draggable = false
    img.className = `part part-${p.name}`
    if (p.box) {
      img.style.left = `${p.box.x}%`
      img.style.top = `${p.box.y}%`
      img.style.width = `${p.box.w}%`
    } else {
      img.classList.add('part-full')
    }
    rig.append(img)
  }
  bob.append(rig)
  host.append(bob)

  // les traits jaunes vont dans le cadre du personnage, pour rester collés à sa tête
  const sparks = host.querySelector('.sparks')
  if (sparks) rig.append(sparks)

  // on n'affiche le personnage qu'une fois toutes ses images prêtes (jamais de morceaux manquants) ;
  // si une image ne se charge pas, on le cache entièrement
  const imgs = Array.from(rig.querySelectorAll<HTMLImageElement>('img'))
  Promise.all(imgs.map((i) => i.decode()))
    .then(() => host.classList.add('is-loaded'))
    .catch(() => host.classList.add('is-missing'))

  const timers: number[] = []
  const later = (fn: () => void, ms: number) => timers.push(window.setTimeout(fn, ms))

  // --- clignement des yeux : toutes les 2,5 à 6 s, parfois deux fois de suite ---
  const blink = () => {
    rig.classList.add('blink')
    later(() => rig.classList.remove('blink'), 140)
    if (Math.random() < 0.25) {
      later(() => rig.classList.add('blink'), 300)
      later(() => rig.classList.remove('blink'), 440)
    }
    later(blink, rand(2500, 6000))
  }

  // --- l'œil suit la souris, le corps se penche un peu vers elle ---
  let targetX = 0
  let targetY = 0
  let lookX = 0
  let lookY = 0
  let raf = 0
  let forced = false
  const look = (x: number | null, y = 0) => {
    forced = x !== null
    if (x === null) return
    targetX = x
    targetY = y
    if (!raf) raf = requestAnimationFrame(step)
  }
  const onPointer = (e: PointerEvent) => {
    if (forced) return
    const r = rig.getBoundingClientRect()
    const ex = r.left + (r.width * config.eye.x) / 100
    const ey = r.top + (r.height * config.eye.y) / 100
    const dx = e.clientX - ex
    const dy = e.clientY - ey
    const d = Math.hypot(dx, dy) || 1
    const reach = Math.min(1, d / 250)
    targetX = (dx / d) * reach
    targetY = (dy / d) * reach
    if (!raf) raf = requestAnimationFrame(step)
  }
  const step = () => {
    lookX += (targetX - lookX) * 0.18
    lookY += (targetY - lookY) * 0.18
    rig.style.setProperty('--look-x', lookX.toFixed(3))
    rig.style.setProperty('--look-y', lookY.toFixed(3))
    // on s'arrête quand le regard est arrivé ; un nouveau mouvement de souris relance
    if (Math.abs(targetX - lookX) > 0.002 || Math.abs(targetY - lookY) > 0.002) raf = requestAnimationFrame(step)
    else raf = 0
  }

  // --- un clic : il fait un petit saut et ferme les yeux de joie (le béret reste collé) ---
  const hop = () => {
    rig.classList.remove('hop')
    host.classList.remove('is-hopping')
    void rig.offsetWidth
    rig.classList.add('hop')
    host.classList.add('is-hopping')
    later(() => {
      rig.classList.remove('hop')
      host.classList.remove('is-hopping')
    }, 950)
  }
  host.addEventListener('click', hop)

  // --- la bulle « il te parle » : apparaît avec un petit rebond, il secoue la tête, puis elle se referme ---
  const speech = document.createElement('p')
  speech.className = 'pet-say'
  speech.setAttribute('role', 'alert')
  host.append(speech)
  let speechTimer = 0
  const say = (text: string | null, shake = true) => {
    window.clearTimeout(speechTimer)
    if (!text) {
      host.classList.remove('is-saying')
      return
    }
    speech.textContent = text
    speech.classList.toggle('is-hello', !shake)
    typeOut(speech, { delay: 120, step: 26 })
    host.classList.remove('is-saying')
    rig.classList.remove('nope')
    void speech.offsetWidth
    host.classList.add('is-saying')
    if (shake) {
      rig.classList.add('nope')
      later(() => rig.classList.remove('nope'), 700)
    }
    speechTimer = window.setTimeout(() => host.classList.remove('is-saying'), 4500)
  }

  if (!reduced()) {
    later(blink, 4200)
    window.addEventListener('pointermove', onPointer, { passive: true })
  }

  const destroy = () => {
    timers.forEach(clearTimeout)
    window.clearTimeout(speechTimer)
    cancelAnimationFrame(raf)
    window.removeEventListener('pointermove', onPointer)
    host.removeEventListener('click', hop)
    rig.remove()
    speech.remove()
    shadow.remove()
    bob.remove()
  }
  const wink = () => {
    rig.classList.add('blink')
    later(() => rig.classList.remove('blink'), 260)
  }

  return { say, wink, look, hop, destroy }
}
