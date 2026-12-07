// Le petit bruit du feutre sur le tableau blanc, fabriqué sur place (Web Audio, aucun fichier) :
// un frottement de bruit filtré, court, un peu différent à chaque trait.

let ctx: AudioContext | null = null
let noise: AudioBuffer | null = null

function setup() {
  if (ctx) return ctx
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!AC) return null
  ctx = new AC()
  noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate)
  const d = noise.getChannelData(0)
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
  return ctx
}

/** une lettre au feutre de `ms` millisecondes, au volume `volume` (0…1) : 1 à 3 petits traits feutrés, doux */
export function scribble(ms: number, volume: number) {
  if (volume <= 0 || ms < 15 || matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const c = setup()
  if (!c || !noise) return
  if (c.state === 'suspended') void c.resume()
  // un caractère = quelques traits courts, avec de petits silences (la pointe se lève entre deux traits)
  const total = Math.min(ms, 260) / 1000
  const n = total > 0.07 ? 1 + Math.floor(Math.random() * 3) : 1
  let t = c.currentTime
  for (let k = 0; k < n; k++) {
    const dur = (total / n) * (0.55 + Math.random() * 0.3)
    stroke(c, t, dur, volume)
    t += total / n
  }
}

function stroke(c: AudioContext, t: number, dur: number, volume: number) {
  // un feutre sur un tableau blanc : un léger crissement (bande aiguë étroite, qui glisse un peu avec le geste),
  // avec un grain rapide (la pointe accroche la surface), et presque pas de souffle
  const src = c.createBufferSource()
  src.buffer = noise
  const squeak = c.createBiquadFilter()
  squeak.type = 'bandpass'
  squeak.Q.value = 7 + Math.random() * 4
  const f0 = 2600 + Math.random() * 1400
  squeak.frequency.setValueAtTime(f0, t)
  squeak.frequency.linearRampToValueAtTime(f0 * (0.85 + Math.random() * 0.3), t + dur)
  const soft = c.createBiquadFilter()
  soft.type = 'lowpass'
  soft.frequency.value = 6500
  // le grain : un tremblement d'amplitude rapide (30-45 Hz)
  const grain = c.createGain()
  grain.gain.value = 0.65
  const lfo = c.createOscillator()
  lfo.frequency.value = 30 + Math.random() * 15
  const depth = c.createGain()
  depth.gain.value = 0.35
  lfo.connect(depth).connect(grain.gain)
  const g = c.createGain()
  // très bas : on l'entend à peine, sous la voix
  const v = Math.min(1, volume) * (0.035 + Math.random() * 0.015)
  g.gain.setValueAtTime(0, t)
  g.gain.linearRampToValueAtTime(v, t + Math.min(0.015, dur / 4))
  g.gain.linearRampToValueAtTime(v * 0.8, t + dur * 0.75)
  g.gain.linearRampToValueAtTime(0, t + dur)
  src.connect(squeak).connect(soft).connect(grain).connect(g).connect(c.destination)
  src.start(t, Math.random() * 0.7, dur + 0.02)
  lfo.start(t)
  lfo.stop(t + dur + 0.05)
}
