// La voix de Liu Kanshan dans la salle de classe.
// - Si le serveur a une clé Azure : voix neuronale 晓晓 (POST /api/tts), très naturelle ; chaque phrase
//   est préparée à l'avance pour qu'il n'y ait pas de blanc entre deux phrases.
// - Sinon : la meilleure voix chinoise du navigateur.
// `onProgress(p)` (0 → 1) permet d'écrire le texte au rythme exact de la voix.

export interface Speech {
  stop: () => void
  pause: () => void
  resume: () => void
}

interface SayOptions {
  volume: number
  onProgress?: (p: number) => void
  onEnd?: () => void
}

import { isEssai } from './essai'

let azure: Promise<boolean> | null = null
/** la voix Azure est-elle disponible ? (demandé une seule fois au serveur) */
export function azureReady() {
  // mode essai (/map.html?essai) : la voix du navigateur, gratuite
  if (isEssai()) return Promise.resolve(false)
  azure ??= fetch('/api/tts/status')
    .then((r) => (r.ok ? r.json() : { ready: false }))
    .then((j: { ready?: boolean }) => Boolean(j.ready))
    .catch(() => false)
  return azure
}

const audioCache = new Map<string, Promise<string | null>>()
/** prépare l'audio d'une phrase (sans la jouer) */
export function prefetch(text: string): Promise<string | null> {
  let p = audioCache.get(text)
  if (!p) {
    // un raté passager d'Azure : on réessaie une fois tout de suite ; s'il rate encore, la phrase passe à la voix
    // du navigateur cette fois-ci, mais l'échec n'est pas gardé (la prochaine lecture redemande la voix Azure)
    const once = async () => {
      try {
        const r = await fetch('/api/tts', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text }) })
        return r.ok ? URL.createObjectURL(await r.blob()) : null
      } catch {
        return null
      }
    }
    const asked = azureReady().then(async (ok) => {
      if (!ok) return null
      const url = (await once()) ?? (await new Promise((w) => setTimeout(w, 400)).then(once))
      if (!url) audioCache.delete(text)
      return url
    })
    p = asked
    audioCache.set(text, asked)
  }
  return p
}

/** la voix chinoise la plus naturelle du navigateur (secours) */
function browserVoice(): SpeechSynthesisVoice | null {
  const vs = (window.speechSynthesis?.getVoices() ?? []).filter((v) => /^zh/i.test(v.lang) && !/HK|TW/i.test(v.lang))
  const score = (v: SpeechSynthesisVoice) =>
    (/natural|neural|online|premium|enhanced/i.test(v.name) ? 10 : 0) +
    (/xiaoxiao|xiaoyi|yunxi|tingting|ting-ting|lili|meijia|yaoyao|huihui|google 普通话/i.test(v.name) ? 6 : 0) +
    (/zh[-_]CN/i.test(v.lang) ? 3 : 0) -
    (/eddy|flo|grandma|grandpa|reed|rocko|sandy|shelley/i.test(v.name) ? 8 : 0)
  return vs.sort((a, b) => score(b) - score(a))[0] ?? null
}

let current: HTMLAudioElement | null = null
/**
 * Le curseur (0 → 1) suit l'oreille, pas l'amplitude : l'oreille entend en « logarithme », donc
 * 50 % du curseur doit sonner à moitié moins fort, pas presque pareil. On met le curseur au carré.
 */
export const gain = (v: number) => Math.max(0, Math.min(1, v * v))
/** change le volume de la phrase en cours */
export function setLiveVolume(v: number) {
  if (current) current.volume = gain(v)
}

/** dit une phrase ; renvoie de quoi l'arrêter, la mettre en pause, la reprendre */
export function say(text: string, o: SayOptions): Speech {
  let stopped = false
  let raf = 0
  let audio: HTMLAudioElement | null = null
  let fallbackTimer = 0
  const finish = () => {
    if (stopped) return
    stopped = true
    cancelAnimationFrame(raf)
    o.onProgress?.(1)
    o.onEnd?.()
  }

  // secours : voix du navigateur (ou silence) au rythme estimé
  const browser = () => {
    const est = Math.max(1600, Array.from(text).length * 230)
    const t0 = performance.now()
    let boundary = 0
    const tick = () => {
      if (stopped) return
      const p = Math.max((performance.now() - t0) / est, boundary)
      o.onProgress?.(Math.min(0.99, p))
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    const synth = window.speechSynthesis
    const v = browserVoice()
    if (synth && v && o.volume > 0) {
      const u = new SpeechSynthesisUtterance(text)
      u.voice = v
      u.lang = v.lang
      u.volume = gain(o.volume)
      u.onboundary = (e) => (boundary = (e.charIndex + (e.charLength || 1)) / text.length)
      u.onend = finish
      u.onerror = () => (fallbackTimer = window.setTimeout(finish, Math.max(0, est - (performance.now() - t0))))
      synth.cancel()
      synth.speak(u)
      fallbackTimer = window.setTimeout(finish, est * 2.2 + 1500)
    } else {
      fallbackTimer = window.setTimeout(finish, est)
    }
  }

  void prefetch(text).then((url) => {
    if (stopped) return
    if (!url || o.volume === 0) {
      browser()
      return
    }
    audio = new Audio(url)
    current = audio
    audio.volume = gain(o.volume)
    audio.onended = finish
    audio.onerror = () => browser()
    const tick = () => {
      if (stopped || !audio) return
      if (audio.duration) o.onProgress?.(Math.min(0.99, audio.currentTime / audio.duration))
      raf = requestAnimationFrame(tick)
    }
    audio
      .play()
      .then(() => (raf = requestAnimationFrame(tick)))
      .catch(() => {
        // le navigateur refuse le son sans clic : on continue au rythme de lecture, sans voix
        audio = null
        o.volume = 0
        browser()
      })
  })

  return {
    stop: () => {
      stopped = true
      cancelAnimationFrame(raf)
      window.clearTimeout(fallbackTimer)
      audio?.pause()
      window.speechSynthesis?.cancel()
    },
    pause: () => {
      audio?.pause()
      window.speechSynthesis?.pause()
    },
    resume: () => {
      void audio?.play()
      window.speechSynthesis?.resume()
    },
  }
}
