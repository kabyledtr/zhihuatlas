// Barre de question des chats IA, façon « neon prompt bar » (uimaxx.ing), refaite sans React, dans le bleu de l'appli.
// Tout formulaire `form.neon-bar` de la page est équipé automatiquement (même ceux créés plus tard, comme la bulle
// du tableau) :
//   - une lueur bleue qui l'entoure (elle glisse doucement seulement quand on survole ou qu'on écrit) ;
//   - un champ où chaque lettre arrive en montant d'un flou, avec un curseur qui glisse au lieu de sauter ;
//   - au clic, une onde de lumière part de l'endroit cliqué et se propage dans la barre ; à l'envoi, depuis le bouton.
// Le vrai <input> reste au-dessus, transparent : clavier, sélection, dictée et envoi marchent comme avant.

import './neon.css'

const VALUE = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!

/** l'onde : `soft` (un simple clic) reste petite et pâle ; à l'envoi, elle traverse toute la barre */
function wave(form: HTMLElement, x: number, y: number, soft = false) {
  const r = form.getBoundingClientRect()
  const w = document.createElement('span')
  w.className = soft ? 'nb-wave is-soft' : 'nb-wave'
  w.setAttribute('aria-hidden', 'true')
  w.style.left = `${x - r.left}px`
  w.style.top = `${y - r.top}px`
  // assez grande pour atteindre le coin le plus loin
  const far = Math.hypot(Math.max(x - r.left, r.right - x), Math.max(y - r.top, r.bottom - y))
  w.style.setProperty('--d', `${soft ? 90 : Math.ceil(far * 2)}px`)
  form.querySelector('.nb-clip')!.append(w)
  w.addEventListener('animationend', () => w.remove(), { once: true })
  if (soft) return
  form.classList.add('is-lit')
  clearTimeout(Number(form.dataset.lit))
  form.dataset.lit = String(window.setTimeout(() => form.classList.remove('is-lit'), 900))
}

function enhance(form: HTMLFormElement) {
  if (form.dataset.neon) return
  const found = form.querySelector<HTMLInputElement>('input[type="text"], input:not([type])')
  if (!found) return
  const input: HTMLInputElement = found
  form.dataset.neon = '1'

  const halo = document.createElement('span')
  halo.className = 'nb-halo'
  halo.setAttribute('aria-hidden', 'true')
  halo.innerHTML = '<span class="nb-drift"><i class="nb-g1"></i><i class="nb-g2"></i><i class="nb-g3"></i><i class="nb-rim"></i></span>'
  const clip = document.createElement('span')
  clip.className = 'nb-clip'
  clip.setAttribute('aria-hidden', 'true')
  form.prepend(halo, clip)

  const field = document.createElement('span')
  field.className = 'nb-field'
  const view = document.createElement('span')
  view.className = 'nb-view'
  view.setAttribute('aria-hidden', 'true')
  const mirror = document.createElement('span')
  mirror.className = 'nb-mirror'
  const caret = document.createElement('span')
  caret.className = 'nb-caret'
  caret.setAttribute('aria-hidden', 'true')
  view.append(mirror)
  input.before(field)
  field.append(view, caret, input)

  // null : rien encore dessiné (le premier passage pose le texte d'attente et l'état « vide »)
  let shown: string | null = null
  let timer = 0

  /** redessine le texte : garde les lettres déjà là, fait arriver seulement les nouvelles */
  function render(typing = false) {
    const v = VALUE.get!.call(input) as string
    if (v !== shown) {
      if (!v) {
        mirror.replaceChildren()
        const ph = document.createElement('span')
        ph.className = 'nb-ph'
        ph.textContent = input.placeholder
        mirror.append(ph)
      } else {
        const chars = [...v]
        const old = shown ? [...shown] : []
        let same = 0
        while (same < chars.length && same < old.length && chars[same] === old[same]) same++
        if (!shown) mirror.replaceChildren()
        while (mirror.children.length > same) mirror.lastChild!.remove()
        const frag = document.createDocumentFragment()
        for (const ch of chars.slice(same)) {
          const s = document.createElement('span')
          s.textContent = ch
          if (typing) s.className = 'nb-in'
          frag.append(s)
        }
        mirror.append(frag)
      }
      shown = v
      // vide : la lueur se fait discrète
      form.classList.toggle('is-empty', !v)
    }
    place()
    if (typing) {
      field.classList.add('is-typing')
      clearTimeout(timer)
      timer = window.setTimeout(() => field.classList.remove('is-typing'), 650)
    }
  }
  /** le curseur : mesuré sur le texte avant lui, puis glissé jusque-là */
  function place() {
    const v = VALUE.get!.call(input) as string
    const at = [...v.slice(0, input.selectionStart ?? v.length)].length
    const last = shown && at > 0 ? (mirror.children[at - 1] as HTMLElement | undefined) : undefined
    const x = (last ? last.offsetLeft + last.offsetWidth : 0) - input.scrollLeft
    mirror.style.translate = `${-input.scrollLeft}px 0`
    caret.style.translate = `${x}px -50%`
  }

  // les valeurs posées par le code (vidé après l'envoi, dictée, suggestion) redessinent aussi le champ
  Object.defineProperty(input, 'value', {
    configurable: true,
    get() {
      return VALUE.get!.call(this)
    },
    set(v: string) {
      VALUE.set!.call(this, v)
      queueMicrotask(() => render())
    },
  })

  input.addEventListener('input', () => render(true))
  for (const ev of ['select', 'keyup', 'click', 'scroll']) input.addEventListener(ev, place)
  input.addEventListener('focus', () => requestAnimationFrame(place))
  form.addEventListener('pointerdown', (e) => {
    if (!(e.target as HTMLElement).closest('button')) wave(form, e.clientX, e.clientY, true)
  })
  form.addEventListener('submit', () => {
    const b = form.querySelector<HTMLElement>('button[type="submit"]')?.getBoundingClientRect()
    if (b) wave(form, b.left + b.width / 2, b.top + b.height / 2)
  })
  render()
}

/**
 * Pendant que 刘看山 répond : le bouton envoyer devient la petite boule animée (thinking orb), puis redevient
 * la flèche. Renvoie de quoi arrêter (ou passer `false`).
 */
export function neonBusy(form: HTMLElement | null, on: boolean) {
  if (!form) return
  const btn = form.querySelector<HTMLElement>('button[type="submit"]')
  if (!btn) return
  form.classList.toggle('is-replying', on)
  const old = btn.querySelector<HTMLElement>('.nb-orb')
  if (!on) {
    ;(old as (HTMLElement & { stop?: () => void }) | null)?.stop?.()
    old?.remove()
    return
  }
  if (old) return
  const box = document.createElement('span') as HTMLElement & { stop?: () => void }
  box.className = 'nb-orb'
  box.setAttribute('aria-hidden', 'true')
  btn.append(box)
  void import('./orb').then(({ mountOrb }) => {
    if (box.isConnected) box.stop = mountOrb(box, 'composing', 20)
  })
}

function scan(root: ParentNode) {
  root.querySelectorAll<HTMLFormElement>('form.neon-bar:not([data-neon])').forEach(enhance)
}

scan(document)
new MutationObserver((list) => {
  for (const m of list)
    for (const n of m.addedNodes)
      if (n instanceof HTMLElement && (n.matches('form.neon-bar') || n.querySelector('form.neon-bar'))) {
        if (n.matches('form.neon-bar')) enhance(n as HTMLFormElement)
        scan(n)
      }
}).observe(document.body, { childList: true, subtree: true })
