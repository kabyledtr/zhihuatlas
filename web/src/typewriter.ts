// Le personnage « écrit » ce qu'il dit : chaque caractère apparaît l'un après l'autre, avec un
// grattement de plume très discret joué exactement à l'image où la lettre apparaît.
//
// Le texte est découpé en cases invisibles dès le départ : la bulle a tout de suite sa taille
// finale et rien ne bouge pendant l'écriture. Utilisé partout où le personnage parle.

import { scribble } from './sound'

const devFr = () => {
  if (!import.meta.env.DEV) return false
  try {
    return localStorage.getItem('dev-lang') === 'fr'
  } catch {
    return false
  }
}
const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
const running = new WeakMap<HTMLElement, () => void>()

/** découpe le texte de `root` (balises comprises, ex. <b>) en une case par caractère */
function split(root: HTMLElement) {
  const out: { el: HTMLElement; block: number }[] = []
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  const nodes: Text[] = []
  while (walker.nextNode()) nodes.push(walker.currentNode as Text)
  const blocks = [...root.querySelectorAll('p')]
  nodes.forEach((node) => {
    const block = Math.max(0, blocks.findIndex((b) => b.contains(node)))
    const frag = document.createDocumentFragment()
    for (const ch of Array.from(node.data)) {
      const span = document.createElement('span')
      span.className = 'tw-ch'
      span.textContent = ch
      frag.append(span)
      out.push({ el: span, block })
    }
    node.replaceWith(frag)
  })
  return out
}

/**
 * Écrit le contenu de `root`, lettre par lettre, après `delay` ms.
 * `step` : ms par caractère ; `pause` : temps de respiration entre deux paragraphes.
 * Renvoie une fonction qui arrête l'écriture (et affiche tout).
 */
export function typeOut(root: HTMLElement, { delay = 0, step = 30, pause = 260, sound = true } = {}) {
  running.get(root)?.()
  // version française de l'équipe : pas d'écriture lettre par lettre (le texte doit rester entier pour être traduit)
  if (devFr()) return () => undefined
  const letters = split(root)
  if (reduced() || !letters.length) {
    letters.forEach((l) => l.el.classList.add('on'))
    return () => undefined
  }
  // moment d'apparition de chaque caractère
  const times: number[] = []
  let at = delay
  letters.forEach((l, i) => {
    if (i > 0 && l.block !== letters[i - 1].block) at += pause
    times.push(at)
    at += step
  })

  let i = 0
  let raf = 0
  const t0 = performance.now()
  const frame = (now: number) => {
    const t = now - t0
    let wrote = false
    while (i < letters.length && times[i] <= t) {
      const el = letters[i].el
      el.classList.add('on')
      if (/[\p{L}\p{N}]/u.test(el.textContent ?? '')) wrote = true
      i++
    }
    // un seul grattement par image, et seulement quand une vraie lettre vient d'apparaître
    if (wrote && sound && Math.random() < 0.85) scribble()
    if (i < letters.length) raf = requestAnimationFrame(frame)
    else running.delete(root)
  }
  raf = requestAnimationFrame(frame)

  const stop = () => {
    cancelAnimationFrame(raf)
    letters.forEach((l) => l.el.classList.add('on'))
    running.delete(root)
  }
  running.set(root, stop)
  return stop
}
