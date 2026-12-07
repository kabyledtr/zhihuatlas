// Petits bruits de l'interface, fabriqués à la volée (aucun fichier son à télécharger).
// Tous très bas et filtrés : ils accompagnent le geste, ils ne doivent jamais agresser l'oreille.
//
// - whoosh : un souffle d'air léger, calé sur un mouvement de caméra (plus présent quand la carte
//   file le plus vite) ; il ne dure que le cœur du mouvement ;
// - klack : une touche de clavier, douce, quand le drapeau se plante ;
// - scribble : un grattement de plume, quand le personnage « écrit » sa bulle ;
// - tick : un petit clic clair (une pièce qui apparaît) ; chime : un carillon doux (transformation).

let ctx: AudioContext | null = null
let noise: AudioBuffer | null = null
let white: AudioBuffer | null = null

const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches

function audio() {
  ctx ??= new AudioContext({ latencyHint: 'interactive' })
  if (ctx.state === 'suspended') void ctx.resume()
  noise ??= makeNoise(ctx)
  white ??= makeWhite(ctx)
  return { c: ctx, n: noise, w: white }
}

/** le son ne peut démarrer qu'après un geste : on le prépare au tout premier clic / touche / toucher,
 *  pour qu'il soit prêt (et sans retard) au moment où il doit jouer */
function unlock() {
  try {
    audio()
  } catch {
    // pas de son possible
  }
  ;['pointerdown', 'keydown', 'touchstart'].forEach((t) => window.removeEventListener(t, unlock, true))
}
;['pointerdown', 'keydown', 'touchstart'].forEach((t) => window.addEventListener(t, unlock, { capture: true, passive: true }))

/** le son est-il prêt à jouer tout de suite ? (sinon on ne joue rien, plutôt qu'en retard) */
function ready() {
  const a = audio()
  return a.c.state === 'running' ? a : null
}

/** pour les autres fichiers : le son peut-il jouer maintenant (après un premier geste) ? */
export function soundReady() {
  try {
    return !reduced && !!ready()
  } catch {
    return false
  }
}

/** bruit blanc : riche en aigus, pour le grattement de plume (le bruit rose n'en a presque pas) */
function makeWhite(c: AudioContext) {
  const buf = c.createBuffer(1, c.sampleRate, c.sampleRate)
  const d = buf.getChannelData(0)
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
  return buf
}

/** bruit « rose » (plus doux que le bruit blanc) : 2 secondes, jouées en boucle */
function makeNoise(c: AudioContext) {
  const buf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate)
  const d = buf.getChannelData(0)
  let b0 = 0
  let b1 = 0
  let b2 = 0
  for (let i = 0; i < d.length; i++) {
    const w = Math.random() * 2 - 1
    b0 = 0.997 * b0 + w * 0.029
    b1 = 0.985 * b1 + w * 0.032
    b2 = 0.95 * b2 + w * 0.048
    d[i] = (b0 + b1 + b2 + w * 0.05) * 0.9
  }
  return buf
}

/**
 * Souffle de zoom pour un mouvement de `ms` millisecondes qui suit la courbe `ease`.
 * Il ne couvre que le milieu du mouvement (là où ça va vite), pas le départ ni l'arrivée.
 * `up` : on s'approche (le son monte) ; sinon il descend. `pan` : -1 gauche … 1 droite.
 */
export function whoosh(ms: number, ease: (x: number) => number, { up = true, pan = 0, volume = 0.007 } = {}) {
  if (reduced) return
  try {
    const { c, n } = audio()
    // fenêtre du son : de 22 % à 78 % du mouvement
    const a = 0.22
    const b = 0.78
    const d = ((b - a) * ms) / 1000
    const t = c.currentTime + 0.016 + (a * ms) / 1000
    const N = 64
    const freq = new Float32Array(N)
    const gain = new Float32Array(N)
    const [f0, f1] = up ? [900, 3400] : [3000, 900]
    for (let i = 0; i < N; i++) {
      const x = a + ((b - a) * i) / (N - 1)
      const h = 0.01
      const speed = (ease(x + h) - ease(x - h)) / (2 * h)
      // bord de fenêtre adouci (sinus), pour qu'il n'y ait aucun « clic »
      const edge = Math.sin((Math.PI * i) / (N - 1))
      gain[i] = Math.max(0.0001, volume * Math.min(1, speed / 3) * edge)
      freq[i] = f0 * (f1 / f0) ** ((ease(x) - ease(a)) / (ease(b) - ease(a)))
    }

    const src = c.createBufferSource()
    src.buffer = n
    src.loop = true
    const band = c.createBiquadFilter()
    band.type = 'bandpass'
    band.Q.value = 1.1
    band.frequency.setValueCurveAtTime(freq, t, d)
    const air = c.createBiquadFilter() // rien de grave : le souffle reste léger
    air.type = 'highpass'
    air.frequency.value = 500
    const soft = c.createBiquadFilter()
    soft.type = 'lowpass'
    soft.frequency.value = 4200
    const g = c.createGain()
    g.gain.setValueCurveAtTime(gain, t, d)
    const p = c.createStereoPanner()
    p.pan.value = Math.max(-1, Math.min(1, pan)) * 0.3

    src.connect(band).connect(air).connect(soft).connect(g).connect(p).connect(c.destination)
    src.start(t, Math.random() * 1.5)
    src.stop(t + d + 0.05)
  } catch {
    // pas de son possible (navigateur, réglages) : tant pis, rien ne casse
  }
}

/** une touche de clavier, douce : un petit clic clair puis le « toc » feutré du fond de course */
export function klack(delayMs = 0, volume = 0.006) {
  if (reduced) return
  try {
    const { c, n } = audio()
    const t = c.currentTime + delayMs / 1000
    const burst = (at: number, freq: number, q: number, vol: number, decay: number) => {
      const src = c.createBufferSource()
      src.buffer = n
      const band = c.createBiquadFilter()
      band.type = 'bandpass'
      band.frequency.value = freq
      band.Q.value = q
      const g = c.createGain()
      g.gain.setValueAtTime(0.0001, at)
      g.gain.exponentialRampToValueAtTime(vol, at + 0.0015)
      g.gain.exponentialRampToValueAtTime(0.0001, at + decay)
      src.connect(band).connect(g).connect(c.destination)
      src.start(at, Math.random() * 1.5)
      src.stop(at + decay + 0.02)
    }
    burst(t, 5200, 1.8, volume, 0.012) // le clic, net
    burst(t + 0.006, 1100, 1.4, volume * 0.6, 0.03) // le fond de course, feutré
  } catch {
    // pas de son : rien ne casse
  }
}

/** un petit grattement de plume, presque imperceptible (une lettre qui s'écrit) */
export function scribble(volume = 0.004) {
  if (reduced) return
  try {
    const a = ready()
    if (!a) return
    const { c, w: n } = a
    const t = c.currentTime
    const src = c.createBufferSource()
    src.buffer = n
    src.playbackRate.value = 0.9 + Math.random() * 0.3
    const band = c.createBiquadFilter()
    band.type = 'bandpass'
    band.frequency.value = 3600 + Math.random() * 2200
    band.Q.value = 1.8
    const g = c.createGain()
    const v = volume * (0.6 + Math.random() * 0.4)
    const d = 0.018 + Math.random() * 0.018
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(v, t + 0.004)
    g.gain.exponentialRampToValueAtTime(0.0001, t + d)
    src.connect(band).connect(g).connect(c.destination)
    src.start(t, Math.random() * 0.9)
    src.stop(t + d + 0.02)
  } catch {
    // pas de son : rien ne casse
  }
}

/** petite mélodie magique (quatre notes qui montent, comme un carillon), très douce */
export function chime(volume = 0.006) {
  if (reduced) return
  try {
    const a = ready()
    if (!a) return
    const { c } = a
    const notes = [1046.5, 1318.5, 1568, 2093]
    notes.forEach((f, i) => {
      const t = c.currentTime + i * 0.085
      const o = c.createOscillator()
      o.type = 'sine'
      o.frequency.value = f
      const g = c.createGain()
      g.gain.setValueAtTime(0.0001, t)
      g.gain.exponentialRampToValueAtTime(volume, t + 0.01)
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.6)
      o.connect(g).connect(c.destination)
      o.start(t)
      o.stop(t + 0.65)
    })
  } catch {
    // pas de son : rien ne casse
  }
}

/**
 * Petit clic de touche, très court et clair (une pièce qui apparaît) ; `pitch` > 1 le rend plus aigu
 * (on monte d'un cran à chaque pièce, comme dans un jeu).
 */
export function tick(pitch = 1, volume = 0.005) {
  if (reduced) return
  try {
    const a = ready()
    if (!a) return
    const { c, w } = a
    const t = c.currentTime
    const src = c.createBufferSource()
    src.buffer = w
    const band = c.createBiquadFilter()
    band.type = 'bandpass'
    band.frequency.value = 4800 * pitch
    band.Q.value = 2.4
    const g = c.createGain()
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(volume, t + 0.001)
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.014)
    src.connect(band).connect(g).connect(c.destination)
    src.start(t, Math.random() * 0.9)
    src.stop(t + 0.03)
    // une note très brève par-dessus : le clic « sonne » un peu
    const o = c.createOscillator()
    o.type = 'sine'
    o.frequency.value = 1760 * pitch
    const og = c.createGain()
    og.gain.setValueAtTime(0.0001, t)
    og.gain.exponentialRampToValueAtTime(volume * 0.5, t + 0.002)
    og.gain.exponentialRampToValueAtTime(0.0001, t + 0.07)
    o.connect(og).connect(c.destination)
    o.start(t)
    o.stop(t + 0.08)
  } catch {
    // pas de son : rien ne casse
  }
}

/** apparition du personnage : un souffle d'air très doux qui s'ouvre, sans note (pas de carillon) */
export function reveal(volume = 0.005) {
  if (reduced) return
  try {
    const a = ready()
    if (!a) return
    const { c, n } = a
    const t = c.currentTime
    const src = c.createBufferSource()
    src.buffer = n
    const band = c.createBiquadFilter()
    band.type = 'lowpass'
    band.frequency.setValueAtTime(600, t)
    band.frequency.exponentialRampToValueAtTime(3500, t + 0.25)
    const g = c.createGain()
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(volume, t + 0.06)
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5)
    src.connect(band).connect(g).connect(c.destination)
    src.start(t, Math.random() * 1.5)
    src.stop(t + 0.55)
  } catch {
    // pas de son : rien ne casse
  }
}

/** un petit « tok » rond et feutré, pour le défilement : une note grave très courte, à peine audible */
export function blip(volume = 0.0035) {
  if (reduced) return
  try {
    const a = ready()
    if (!a) return
    const { c } = a
    const t = c.currentTime
    const o = c.createOscillator()
    o.type = 'sine'
    o.frequency.setValueAtTime(660, t)
    o.frequency.exponentialRampToValueAtTime(420, t + 0.05)
    const g = c.createGain()
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(volume, t + 0.004)
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.07)
    o.connect(g).connect(c.destination)
    o.start(t)
    o.stop(t + 0.08)
  } catch {
    // pas de son : rien ne casse
  }
}

/** le coffre s'ouvre : trois petites notes claires et douces qui montent, comme une boîte à musique */
export function twinkle(volume = 0.0045) {
  if (reduced) return
  try {
    const a = ready()
    if (!a) return
    const { c } = a
    ;[1318.5, 1760, 2637].forEach((f, i) => {
      const t = c.currentTime + i * 0.07
      const o = c.createOscillator()
      o.type = 'sine'
      o.frequency.value = f
      const g = c.createGain()
      g.gain.setValueAtTime(0.0001, t)
      g.gain.exponentialRampToValueAtTime(volume * (1 - i * 0.18), t + 0.008)
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.32)
      o.connect(g).connect(c.destination)
      o.start(t)
      o.stop(t + 0.35)
    })
  } catch {
    // pas de son : rien ne casse
  }
}

/**
 * Un cran de molette (comme un engrenage qui tourne) : un petit « tk » sec et feutré, très court, avec un rien de
 * corps grave. `pitch` varie un peu d'un cran à l'autre pour que ce ne soit jamais mécanique.
 */
export function notch(pitch = 1, volume = 0.006) {
  if (reduced) return
  try {
    const a = ready()
    if (!a) return
    const { c, n } = a
    const t = c.currentTime + 0.005
    // le contact de la dent : bruit filtré, médium, très bref
    const src = c.createBufferSource()
    src.buffer = n
    const band = c.createBiquadFilter()
    band.type = 'bandpass'
    band.frequency.value = 2300 * pitch
    band.Q.value = 3.2
    const soft = c.createBiquadFilter()
    soft.type = 'lowpass'
    soft.frequency.value = 4200
    const g = c.createGain()
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(volume, t + 0.001)
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.016)
    src.connect(band).connect(soft).connect(g).connect(c.destination)
    src.start(t, Math.random() * 1.5)
    src.stop(t + 0.03)
    // le petit corps du mécanisme : une note grave étouffée
    const o = c.createOscillator()
    o.type = 'triangle'
    o.frequency.setValueAtTime(420 * pitch, t)
    o.frequency.exponentialRampToValueAtTime(260 * pitch, t + 0.03)
    const og = c.createGain()
    og.gain.setValueAtTime(0.0001, t)
    og.gain.exponentialRampToValueAtTime(volume * 0.55, t + 0.002)
    og.gain.exponentialRampToValueAtTime(0.0001, t + 0.035)
    o.connect(og).connect(c.destination)
    o.start(t)
    o.stop(t + 0.045)
  } catch {
    // pas de son : rien ne casse
  }
}

/**
 * Un cran grave et sourd (un engrenage feutré, une molette sous un doigt) : un petit « toum » mat, sans aigus,
 * plus senti qu'entendu. `pitch` varie un peu d'un cran à l'autre.
 */
export function tok(pitch = 1, volume = 0.0035) {
  if (reduced) return
  try {
    const a = ready()
    if (!a) return
    const { c, n } = a
    const t = c.currentTime + 0.005
    // tout passe par un filtre qui coupe les aigus : le son reste rond et sombre
    const dark = c.createBiquadFilter()
    dark.type = 'lowpass'
    dark.frequency.value = 900
    dark.Q.value = 0.5
    dark.connect(c.destination)
    // le corps : une note grave qui tombe vite
    const o = c.createOscillator()
    o.type = 'sine'
    o.frequency.setValueAtTime(320 * pitch, t)
    o.frequency.exponentialRampToValueAtTime(170 * pitch, t + 0.03)
    const og = c.createGain()
    og.gain.setValueAtTime(0.0001, t)
    og.gain.exponentialRampToValueAtTime(volume, t + 0.002)
    og.gain.exponentialRampToValueAtTime(0.0001, t + 0.05)
    o.connect(og).connect(dark)
    o.start(t)
    o.stop(t + 0.06)
    // le contact de la dent : un frottement très bref, dans le médium-grave
    const src = c.createBufferSource()
    src.buffer = n
    const band = c.createBiquadFilter()
    band.type = 'bandpass'
    band.frequency.value = 650 * pitch
    band.Q.value = 1.4
    const g = c.createGain()
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(volume * 0.7, t + 0.0015)
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.014)
    src.connect(band).connect(g).connect(dark)
    src.start(t, Math.random() * 1.5)
    src.stop(t + 0.025)
  } catch {
    // pas de son : rien ne casse
  }
}

/** une bulle qui éclot : un « pop » court, rond et doux (la note monte vite puis s'éteint) */
export function pop(volume = 0.005) {
  if (reduced) return
  try {
    const a = ready()
    if (!a) return
    const { c } = a
    const t = c.currentTime
    const o = c.createOscillator()
    o.type = 'sine'
    o.frequency.setValueAtTime(280, t)
    o.frequency.exponentialRampToValueAtTime(940, t + 0.035)
    o.frequency.exponentialRampToValueAtTime(700, t + 0.09)
    const g = c.createGain()
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(volume, t + 0.006)
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.11)
    o.connect(g).connect(c.destination)
    o.start(t)
    o.stop(t + 0.12)
  } catch {
    // pas de son : rien ne casse
  }
}

/**
 * Une fibre de papier qui cède (un trou de la ligne prédécoupée) : un craquement sec et clair, très court.
 * `big` : le dernier trou, quand le talon se détache (un peu plus long et plus grave).
 */
export function rip(volume = 0.0035, big = false) {
  if (reduced) return
  try {
    const a = ready()
    if (!a) return
    const { c, w } = a
    const t = c.currentTime + 0.002
    const len = big ? 0.07 : 0.012 + Math.random() * 0.012
    const src = c.createBufferSource()
    src.buffer = w
    const band = c.createBiquadFilter()
    band.type = 'bandpass'
    band.frequency.value = (big ? 2200 : 3200) + Math.random() * 2200
    band.Q.value = 1.4
    const high = c.createBiquadFilter()
    high.type = 'highpass'
    high.frequency.value = 1400
    const g = c.createGain()
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(volume * (big ? 1.3 : 0.6 + Math.random() * 0.5), t + 0.0015)
    g.gain.exponentialRampToValueAtTime(0.0001, t + len)
    src.connect(band).connect(high).connect(g).connect(c.destination)
    src.start(t, Math.random() * 0.8)
    src.stop(t + len + 0.02)
  } catch {
    // pas de son : rien ne casse
  }
}
