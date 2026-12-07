// 刘看山, petit, en bas à droite du studio, SEULEMENT pendant que le cours se fabrique : il dit en une phrase
// quoi faire en attendant sur la page ouverte (avec un bouton pour le faire). Quand le cours est prêt, il le
// dit (« 课做好了！ » + 进入课堂), puis il s'en va. Pas de présentation plein écran, rien quand le cours est prêt.

import './companion.css'
import { mountMascot, WAVE, type Mascot } from './mascot'
import { typeOut } from './typewriter'

export interface Tip {
  text: string
  /** bouton d'action (ex. « 进入课堂 ») */
  act?: { label: string; run: () => void }
}

interface Opts {
  /** ce que Liu conseille sur une page pendant l'attente (null : rien à dire) */
  tip: (sec: string) => Tip | null
  /** la section affichée */
  here: () => string
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
/** des fenêtres qui prennent tout l'écran : Liu se fait discret */
const BUSY = ['cr-open', 'vn-open', 'rm-touring']
const busy = () => BUSY.some((c) => document.documentElement.classList.contains(c)) || !!document.querySelector('.tl-win, .rm-box, .lg')

export function mountCompanion(o: Opts) {
  const corner = document.createElement('div')
  corner.className = 'lb is-hidden'
  corner.innerHTML = `
    <div class="lb-bubble" role="status" hidden></div>
    <button type="button" class="lb-liu" aria-label="刘看山"><span class="lb-liu-in"></span></button>`
  const bubble = corner.querySelector<HTMLElement>('.lb-bubble')!
  const liuBtn = corner.querySelector<HTMLButtonElement>('.lb-liu')!
  let liu: Mascot | null = null
  let on = false
  let shown = false
  let startTimer = 0
  const seen = new Set<string>()

  function say(t: Tip, head = '课程制作中') {
    bubble.innerHTML = `
      <div class="lb-top"><small>${esc(head)}</small><button type="button" class="lb-x" aria-label="关闭">×</button></div>
      <p class="lb-t">${esc(t.text)}</p>
      ${t.act ? `<div class="lb-btns"><button type="button" class="lb-act">${esc(t.act.label)}</button></div>` : ''}`
    bubble.querySelector('.lb-x')!.addEventListener('click', close)
    bubble.querySelector('.lb-act')?.addEventListener('click', () => {
      close()
      t.act!.run()
    })
    bubble.hidden = false
    bubble.classList.remove('is-in')
    void bubble.offsetWidth
    bubble.classList.add('is-in')
    typeOut(bubble.querySelector<HTMLElement>('.lb-t')!, { step: 16, sound: false })
    liu?.hop()
  }
  function close() {
    bubble.hidden = true
  }
  function tipHere() {
    const t = o.tip(o.here())
    if (t) say(t)
    else close()
  }
  liuBtn.addEventListener('click', () => (bubble.hidden ? tipHere() : close()))

  /** au-dessus de la boîte du bas des jeux (feuille de route, 合规) pour ne pas cacher leurs boutons */
  function place() {
    const card = document.querySelector<HTMLElement>('.st-sec.is-on .rm-card')
    const r = card?.getBoundingClientRect()
    const lift = r && r.height && r.top < innerHeight ? Math.max(0, innerHeight - r.top + 6) : 0
    corner.style.setProperty('--lift', `${lift}px`)
  }
  window.addEventListener('resize', place)
  window.addEventListener('scroll', place, { passive: true })

  let tipTimer = 0
  window.addEventListener('st-section', () => {
    if (!on) return
    requestAnimationFrame(place)
    close()
    // une fois par page : le conseil s'ouvre tout seul
    window.clearTimeout(tipTimer)
    const sec = o.here()
    if (seen.has(sec)) return
    tipTimer = window.setTimeout(() => {
      if (!on || busy() || o.here() !== sec) return
      seen.add(sec)
      tipHere()
    }, 900)
  })
  new MutationObserver(() => corner.classList.toggle('is-busy', busy())).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
  new MutationObserver(() => corner.classList.toggle('is-busy', busy())).observe(document.body, { childList: true })

  return {
    /** le cours commence à se fabriquer : Liu arrive dans le coin */
    start() {
      if (on) return
      on = true
      // on attend un peu : si le cours est en fait déjà prêt (démo, cours gardé), Liu ne vient pas du tout
      startTimer = window.setTimeout(() => {
        if (!on) return
        shown = true
        document.body.append(corner)
        liu = mountMascot(corner.querySelector<HTMLElement>('.lb-liu-in')!, WAVE)
        place()
        requestAnimationFrame(() => corner.classList.remove('is-hidden'))
        seen.add(o.here())
        window.setTimeout(() => on && !busy() && tipHere(), 700)
      }, 2500)
    },
    /** le cours est prêt : Liu l'annonce, puis s'en va */
    done(act: Tip['act']) {
      if (!on) return
      on = false
      window.clearTimeout(startTimer)
      if (!shown) return
      const leave = () => {
        corner.classList.add('is-hidden')
        window.setTimeout(() => {
          liu?.destroy()
          corner.remove()
        }, 500)
      }
      say({ text: '课做好了！点「进入课堂」，我来给你讲。', act: act && { label: act.label, run: () => (leave(), act.run()) } }, '刘看山')
      bubble.querySelector('.lb-x')!.addEventListener('click', leave)
      window.setTimeout(leave, 14000)
    },
  }
}
