// 刘看山 fait le tour du studio : il arrive en bas à droite, une bulle (comme celles des portes du jeu 找准卖点)
// gonfle au-dessus de lui et le texte s'écrit, avec la plume. Chaque étape ouvre la partie dont il parle, même
// si elle est encore fermée (cadenas) ; les bords de l'écran sont un peu floutés pendant la visite.
// Il passe tout seul à la suite après ~3 s si l'on ne fait rien (une barre se remplit sous le texte) ;
// « 下一步 » / « 上一步 » pour aller à son rythme. À la fin, ou sur la croix : retour à la page du cours.
// Utilisé pendant que le cours se fabrique (le temps d'attente) et par le bouton « 演示导览 » du lien démo.

import './guide.css'
import { mountMascot, WAVE, type Mascot } from './mascot'
import { typeOut } from './typewriter'

export interface GuideStep {
  sec: string
  title: string
  text: string
  /** bouton d'action en plus de « 下一步 » (ex. « 进入课堂 ») */
  act?: { label: string; run: () => void }
  /** à faire une fois la partie ouverte */
  enter?: () => void
}

interface Opts {
  steps: GuideStep[]
  /** ouvre une partie, cadenas ou pas ; false si elle n'existe pas encore (on montre alors son lien du menu) */
  peek: (sec: string) => boolean
  /** le lien du menu d'une partie */
  link: (sec: string) => HTMLElement | null
  /** fin de la visite (dernière étape, croix, Échap) : retour à la page du cours */
  home: () => void
  /** temps d'attente avant l'étape suivante, une fois le texte écrit */
  wait?: number
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
const STEP_MS = 34

let running: { stop: () => void } | null = null

export function runGuide(o: Opts) {
  running?.stop()
  const wait = o.wait ?? 3000
  const root = document.documentElement
  root.classList.add('lg-on')

  const veil = document.createElement('div')
  veil.className = 'lg-veil'
  const box = document.createElement('div')
  box.className = 'lg is-hidden'
  box.setAttribute('role', 'dialog')
  box.setAttribute('aria-label', '刘看山导览')
  box.innerHTML = `
    <div class="lg-bubble" aria-live="polite"></div>
    <button type="button" class="lg-liu" aria-label="刘看山"><span class="lg-liu-in"></span></button>`
  document.body.append(veil, box)
  const bubble = box.querySelector<HTMLElement>('.lg-bubble')!
  const liu: Mascot = mountMascot(box.querySelector<HTMLElement>('.lg-liu-in')!, WAVE)

  let at = -1
  let timer = 0
  let stopType: () => void = () => {}
  let spot: HTMLElement | null = null
  let over = false

  const clearAuto = () => {
    window.clearTimeout(timer)
    bubble.classList.remove('is-counting')
  }
  /** le texte est écrit : la barre se remplit, puis étape suivante (sauf si l'on a pris la main) */
  const countdown = () => {
    clearAuto()
    bubble.style.setProperty('--wait', `${wait}ms`)
    void bubble.offsetWidth
    bubble.classList.add('is-counting')
    timer = window.setTimeout(() => next(), wait)
  }

  function unspot() {
    spot?.classList.remove('lg-spot')
    spot = null
    veil.style.removeProperty('--sx')
    veil.classList.remove('has-spot')
  }
  /** le lien du menu de la partie, entouré, et net dans le flou */
  function spotLink(sec: string) {
    const a = o.link(sec)
    const r = a?.getBoundingClientRect()
    if (!a || !r || !r.width) return
    spot = a
    a.classList.add('lg-spot')
    veil.style.setProperty('--sx', `${r.left + r.width / 2}px`)
    veil.style.setProperty('--sy', `${r.top + r.height / 2}px`)
    veil.classList.add('has-spot')
  }

  function paint() {
    const s = o.steps[at]
    const last = at === o.steps.length - 1
    bubble.innerHTML = `
      <div class="lg-top"><small>刘看山带你逛 · ${at + 1} / ${o.steps.length}</small><button type="button" class="lg-x" aria-label="结束导览">×</button></div>
      <b class="lg-h">${esc(s.title)}</b>
      <p class="lg-t">${esc(s.text)}</p>
      <div class="lg-row">
        ${at > 0 ? '<button type="button" class="lg-prev">上一步</button>' : ''}
        ${s.act ? `<button type="button" class="lg-act">${esc(s.act.label)}</button>` : ''}
        <button type="button" class="lg-next">${last ? '回到课程' : '下一步'}</button>
      </div>
      <i class="lg-bar" aria-hidden="true"></i>`
    bubble.querySelector('.lg-x')!.addEventListener('click', () => end())
    bubble.querySelector('.lg-prev')?.addEventListener('click', () => go(at - 1))
    bubble.querySelector('.lg-act')?.addEventListener('click', () => {
      const run = s.act!.run
      end(false)
      run()
    })
    bubble.querySelector('.lg-next')!.addEventListener('click', () => next())
    // la bulle gonfle depuis sa pointe, puis le texte s'écrit avec la plume
    bubble.classList.remove('is-in')
    void bubble.offsetWidth
    bubble.classList.add('is-in')
    const t = bubble.querySelector<HTMLElement>('.lg-t')!
    stopType()
    stopType = typeOut(t, { delay: 380, step: STEP_MS, sound: true })
    clearAuto()
    timer = window.setTimeout(countdown, 380 + s.text.length * STEP_MS + 250)
    liu.hop()
  }

  function go(i: number) {
    if (over) return
    at = Math.max(0, Math.min(o.steps.length - 1, i))
    const s = o.steps[at]
    unspot()
    if (o.peek(s.sec)) {
      if (s.enter) window.setTimeout(s.enter, 450)
    } else {
      // la partie n'existe pas encore (cours en fabrication) : on montre où elle sera, dans le menu
      o.peek('video')
      requestAnimationFrame(() => spotLink(s.sec))
    }
    paint()
  }
  function next() {
    if (at >= o.steps.length - 1) end()
    else go(at + 1)
  }

  /** fin : retour à la page du cours (sauf quand on vient de lancer une action, ex. « 进入课堂 ») */
  function end(home = true) {
    if (over) return
    over = true
    clearAuto()
    stopType()
    unspot()
    removeEventListener('pointerdown', takeOver, true)
    removeEventListener('wheel', takeOver, true)
    removeEventListener('keydown', onKey, true)
    root.classList.remove('lg-on')
    box.classList.add('is-hidden')
    veil.classList.add('is-out')
    window.setTimeout(() => {
      liu.destroy()
      box.remove()
      veil.remove()
    }, 450)
    running = null
    if (home) o.home()
  }

  // on touche la page (hors bulle) : on regarde, Liu attend qu'on appuie sur « 下一步 »
  const takeOver = (e: Event) => {
    if (box.contains(e.target as Node)) return
    clearAuto()
    window.clearTimeout(timer)
  }
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') end()
  }
  addEventListener('pointerdown', takeOver, true)
  addEventListener('wheel', takeOver, { capture: true, passive: true })
  addEventListener('keydown', onKey, true)
  // la souris sur la bulle : on lit, pas d'étape suivante en dessous
  bubble.addEventListener('pointerenter', () => {
    clearAuto()
    window.clearTimeout(timer)
  })
  box.querySelector('.lg-liu')!.addEventListener('click', () => liu.hop())

  // il arrive dans le coin, puis il parle
  requestAnimationFrame(() => {
    box.classList.remove('is-hidden')
    veil.classList.add('is-on')
  })
  window.setTimeout(() => go(0), 450)
  running = { stop: () => end(false) }
  return running
}
