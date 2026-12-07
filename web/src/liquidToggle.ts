// L'interrupteur « liquide » (d'après le Liquid toggle de Bencho, licence MIT — bencho.dev/licence), refait sans
// React ni framer-motion : un ressort écrit à la main fait le même travail.
//
// Il habille un interrupteur qui existe déjà : <label><input type="checkbox"><i></i>…</label>. La case reste la
// source de vérité (formulaire, événement « change ») ; le <i> devient le rail, et une goutte y glisse.
//
// Ce qu'on garde de l'original, et pourquoi :
//   - UN SEUL CORPS. Pas de seconde goutte qui traîne derrière : elle se change en fil, et un fil, c'est une traîne.
//     La goutte s'allonge dans le sens où elle va et s'amincit en travers (scaleY = 1/scaleX : la même quantité de
//     goutte quoi qu'elle fasse).
//   - L'allongement vient de la VITESSE (lissée par un ressort), pas d'un délai : on tire lentement, elle reste
//     ronde ; on la lance, elle s'étire.
//   - Le gonflement au survol est multiplié DANS la même transformation. Mis à part (propriété CSS `scale`), il
//     s'appliquerait avant le translateX et ferait glisser la goutte vers le bout du rail.
//   - Le ressort d'arrivée : raideur 170, amortissement 21.5, masse 0.9 (zeta ≈ 0.87) — un soupçon de souplesse à
//     l'arrivée, pas de rebond.
//   - Pas de saut au premier mouvement : le décalage de la prise est pris au PREMIER déplacement, pas à l'appui.
//   - La bascule se fait en passant le milieu, sous le doigt, pas au lâcher ; un appui sans déplacement est un clic.
//   - Pas de filtre « goo » : avec un seul corps, il n'a rien à fusionner et ne ferait que flouter le bord.

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/** habille tous les interrupteurs `sel` (des <label> qui contiennent une case et un <i>) sous `root` */
export function liquidSwitches(root: ParentNode, sel: string) {
  root.querySelectorAll<HTMLLabelElement>(sel).forEach((label) => {
    const input = label.querySelector<HTMLInputElement>('input[type="checkbox"]')
    const rail = label.querySelector<HTMLElement>(':scope > i')
    if (input && rail && !rail.classList.contains('liq-sw')) liquidToggle(label, input, rail)
  })
}

function liquidToggle(label: HTMLLabelElement, input: HTMLInputElement, rail: HTMLElement) {
  label.classList.add('liq-label')
  rail.classList.add('liq-sw')
  rail.setAttribute('aria-hidden', 'true')
  rail.innerHTML = '<span class="liq-thumb"></span>'
  const thumb = rail.firstElementChild as HTMLElement
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches

  // la géométrie vient du CSS (le rail et la goutte) : une seule source pour la taille et la course
  const geo = () => {
    const T = rail.clientWidth
    const D = thumb.offsetWidth
    const pad = (rail.clientHeight - D) / 2
    return { shut: pad, open: T - D - pad, mid: T / 2 - D / 2, span: T }
  }

  let x = 0
  let v = 0 // vitesse de la goutte (px/s)
  let vs = 0 // vitesse lissée, qui donne l'allongement
  let vsV = 0
  let swell = 1
  let swellV = 0
  let hot = false
  let held = false
  let raf = 0
  let last = 0

  const draw = () => {
    const { span } = geo()
    // l'original : 1400 puis 600 px/s pour un rail de 92 px ; à 44 px, la course est deux fois plus courte
    const k = 1 + (reduce ? 0 : Math.min(0.4, Math.abs(vs) / (600 * (span / 92))) * 0.36)
    const sw = clamp(swell, 0.9, 1.1)
    thumb.style.transform = `translateX(${x}px) scale(${k * sw}, ${sw / k})`
  }

  /** un pas de ressort (raideur, amortissement, masse) */
  const spring = (pos: number, vel: number, to: number, kS: number, c: number, m: number, dt: number) => {
    const a = (-kS * (pos - to) - c * vel) / m
    vel += a * dt
    return [pos + vel * dt, vel] as const
  }

  const tick = (now: number) => {
    const dt = Math.min(0.032, (now - (last || now)) / 1000) || 1 / 60
    last = now
    const g = geo()
    // EN PETITS PAS FIXES. Les ressorts « vs » et « swell » sont raides (380 / 34 / 0.6) : calculés d'un seul pas
    // quand l'ordinateur rame (30 images/s, dt = 32 ms), le calcul devient instable et la goutte grossit sans fin —
    // la page s'allongeait, l'ordinateur ralentissait, donc ramait encore plus. Avec des pas de 4 ms au plus, c'est
    // stable quelle que soit la vitesse de l'écran.
    const n = Math.ceil(dt / 0.004)
    const h = dt / n
    for (let i = 0; i < n; i++) {
      if (!held) {
        const target = input.checked ? g.open : g.shut
        ;[x, v] = reduce ? [target, 0] : spring(x, v, target, 170, 21.5, 0.9, h)
      }
      ;[vs, vsV] = spring(vs, vsV, v, 380, 34, 0.6, h)
      ;[swell, swellV] = spring(swell, swellV, hot ? 1.035 : 1, 380, 34, 0.6, h)
    }
    // garde-fou : jamais hors du rail, jamais de valeur folle
    if (![x, v, vs, vsV, swell, swellV].every(Number.isFinite)) {
      x = input.checked ? g.open : g.shut
      v = vs = vsV = swellV = 0
      swell = 1
    }
    x = clamp(x, g.shut, g.open)
    draw()
    const target = input.checked ? g.open : g.shut
    const still = Math.abs(x - target) < 0.05 && Math.abs(v) < 0.5 && Math.abs(vs) < 0.5 && Math.abs(swell - (hot ? 1.035 : 1)) < 0.001
    if (held || !still) raf = requestAnimationFrame(tick)
    else {
      raf = 0
      last = 0
      x = target
      v = vs = 0
      draw()
    }
  }
  const wake = () => {
    if (!raf) raf = requestAnimationFrame(tick)
  }

  const sync = () => {
    rail.dataset.on = String(input.checked)
    wake()
  }

  // la case peut être cochée par le code (réglages chargés) sans « change » : on écoute aussi la propriété
  const proto = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'checked')!
  Object.defineProperty(input, 'checked', {
    configurable: true,
    get: () => proto.get!.call(input),
    set: (val: boolean) => {
      proto.set!.call(input, val)
      sync()
    },
  })
  input.addEventListener('change', sync)

  // la position de départ, sans animation (une fois le rail mesurable)
  requestAnimationFrame(() => {
    const g = geo()
    x = input.checked ? g.open : g.shut
    rail.dataset.on = String(input.checked)
    draw()
  })

  label.addEventListener('pointerenter', () => ((hot = true), wake()))
  label.addEventListener('pointerleave', () => ((hot = false), wake()))

  // --- tirer la goutte ---
  let grip: { id: number; grab: number | null; moved: boolean; t: number } | null = null
  let swallowClick = false
  const local = (cx: number) => cx - rail.getBoundingClientRect().left
  rail.addEventListener('pointerdown', (e) => {
    grip = { id: e.pointerId, grab: null, moved: false, t: performance.now() }
    held = true
    try {
      rail.setPointerCapture(e.pointerId)
    } catch {
      // pointeur pas « vivant » (test) : on tire quand même
    }
    wake()
  })
  rail.addEventListener('pointermove', (e) => {
    if (!grip || grip.id !== e.pointerId) return
    const g = geo()
    const at = local(e.clientX)
    if (grip.grab === null) grip.grab = at - x // pris au premier mouvement : aucun saut
    const next = clamp(at - grip.grab, g.shut, g.open)
    const now = performance.now()
    if (Math.abs(next - x) > 0.4) grip.moved = true
    v = (next - x) / Math.max(0.008, (now - grip.t) / 1000)
    grip.t = now
    x = next
    const past = next > g.mid
    if (past !== input.checked) {
      input.checked = past
      input.dispatchEvent(new Event('change', { bubbles: true }))
    }
  })
  const up = (e: PointerEvent) => {
    if (!grip) return
    try {
      rail.releasePointerCapture(e.pointerId)
    } catch {
      // jamais capturé
    }
    // un glissé a déjà basculé la case : le clic du <label> qui suit ne doit pas la rebasculer
    swallowClick = grip.moved
    grip = null
    held = false
    wake()
  }
  rail.addEventListener('pointerup', up)
  rail.addEventListener('pointercancel', up)
  label.addEventListener(
    'click',
    (e) => {
      if (!swallowClick) return
      swallowClick = false
      e.preventDefault()
    },
    true,
  )
}
