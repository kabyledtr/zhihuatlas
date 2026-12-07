// L'écriture en direct au tableau (salle de classe) : chaque lettre apparaît quand le feutre passe dessus,
// dans l'ordre de lecture ; les barres, cadres et photos apparaissent quand le feutre arrive à leur hauteur.
// `onPen` donne la position du feutre (coordonnées de l'écran) pour que Liu et le feutre la suivent ;
// null quand il a fini. Le style (police manuscrite, encre) est dans board-hand.css.

/** éléments sans texte qui « se dessinent » : barres, rails, photos, jauges */
const SHAPES = '.viz-col i, .viz-track, .vs-share i, .bd-item, .pd-photo, .zh-av'

export interface BoardWriter {
  /** tout afficher d'un coup (scène changée, mouvements réduits) */
  finish: () => void
  /** arrêter l'écriture là où elle en est (bouton pause du cours), puis la reprendre */
  pause: () => void
  resume: () => void
  done: Promise<void>
}

type Step = { kind: 'c'; el: HTMLElement; block: Element | null } | { kind: 's'; el: HTMLElement; block: Element | null }

const rnd = (a: number, b: number) => a + Math.random() * (b - a)

/** onPen(p, ms, travel) : la pointe du feutre doit être en p dans ms millisecondes ; travel = feutre levé (déplacement) */
/** ink : la couleur de l'encre de la lettre (Liu prend le feutre de cette couleur) */
export type PenFn = (p: { x: number; y: number } | null, ms?: number, travel?: boolean, ink?: 'blue' | 'black') => void

/** ms : le temps que doit prendre l'écriture (calé sur la voix de la scène) ; sans, 7 à 11 s selon la longueur */
export function writeBoard(board: HTMLElement, onPen: PenFn = () => {}, opts: { ms?: number } = {}): BoardWriter {
  const root = board.querySelector<HTMLElement>('.bd-in')
  let resolve!: () => void
  const done = new Promise<void>((r) => (resolve = r))
  const end = () => {
    board.classList.remove('is-writing')
    board.classList.add('is-written')
    onPen(null)
    resolve()
  }
  if (!root || matchMedia('(prefers-reduced-motion: reduce)').matches) {
    end()
    return { finish: () => undefined, pause: () => undefined, resume: () => undefined, done }
  }

  // 1. découper le texte en lettres (avec un petit décalage vertical à chaque lettre : écrit à la main)
  //    et repérer les formes, dans l'ordre de lecture
  const steps: Step[] = []
  const blockOf = (el: Element) => el.closest('[style*="--i"], .viz-title, .viz-badge, .bd-note, .bd-demo, p, li')
  const textNode = (child: Text) => {
    const t = child.textContent ?? ''
    // un seul conteneur par morceau de texte : la mise en page (flex, grille) ne voit qu'un élément, comme avant
    // (balises à part : les règles du tableau sur `span` ne les touchent pas)
    const frag = document.createElement('bw-t')
    // les mots latins et les nombres restent d'un bloc (pas coupés en fin de ligne)
    for (const tok of t.match(/\s+|[A-Za-z0-9$€£¥%+\-–.,:/'’]+|./gsu) ?? []) {
      if (/^\s+$/.test(tok)) {
        frag.append(tok)
        continue
      }
      const host = tok.length > 1 ? frag.appendChild(document.createElement('bw-w')) : frag
      for (const ch of Array.from(tok)) {
        const sp = document.createElement('bw-c')
        sp.textContent = ch
        host.append(sp)
        steps.push({ kind: 'c', el: sp, block: null })
      }
    }
    child.replaceWith(frag)
  }
  const walk = (node: Node) => {
    for (const child of [...node.childNodes]) {
      if (child.nodeType === Node.TEXT_NODE) {
        const t = child.textContent ?? ''
        if (!t.trim()) continue
        // une ponctuation qui ferme (。，、！？…) ne commence jamais une ligne : collée à ce qui la précède
        const lead = t.match(/^[。，、！？；：）」』”’.,!?;:)]+/u)?.[0]
        const prev = child.previousSibling
        if (lead && prev instanceof HTMLElement && !prev.matches(SHAPES) && getComputedStyle(prev).display.startsWith('inline') && (prev.textContent ?? '').length <= 16) {
          const glue = document.createElement('bw-w')
          prev.replaceWith(glue)
          glue.append(prev)
          for (const ch of Array.from(lead)) {
            const sp = document.createElement('bw-c')
            sp.textContent = ch
            glue.append(sp)
            steps.push({ kind: 'c', el: sp, block: null })
          }
          const rest = t.slice(lead.length)
          if (!rest.trim()) {
            child.remove()
            continue
          }
          child.textContent = rest
        }
        textNode(child as Text)
      } else if (child instanceof HTMLElement) {
        if (child.matches(SHAPES)) {
          child.classList.add('bw-shape')
          steps.push({ kind: 's', el: child, block: null })
          continue
        }
        walk(child)
      }
    }
  }
  walk(root)
  for (const s of steps) s.block = blockOf(s.el)
  inkUp(steps)
  board.classList.add('is-writing')

  // 2. le rythme : le tableau doit être fini quand Liu finit de parler (opts.ms), ni avant (il attendrait sans rien faire),
  //    ni après (la scène suivante couperait l'écriture). À chaque lettre, on recalcule la vitesse avec le temps qui reste.
  const chars = steps.filter((s) => s.kind === 'c').length || 1
  const t0 = performance.now() + 450
  let deadline = t0 + (opts.ms ?? Math.max(30, Math.min(80, 9000 / chars)) * chars * 1.25)
  // ce qui reste à partir de l'étape i : lettres, et déplacements (feutre levé) probables
  const charsLeft = new Array<number>(steps.length + 1).fill(0)
  const movesLeft = new Array<number>(steps.length + 1).fill(0)
  for (let k = steps.length - 1; k >= 0; k--) {
    const st = steps[k]
    charsLeft[k] = charsLeft[k + 1] + (st.kind === 'c' ? 1 : 0)
    movesLeft[k] = movesLeft[k + 1] + (st.kind === 's' || k === 0 || steps[k - 1].block !== st.block ? 1 : 0)
  }
  /** durée d'une lettre et d'un déplacement, d'après le temps qui reste */
  const pace = () => {
    const left = Math.max(0, deadline - performance.now())
    const moves = movesLeft[i] * 480
    // jamais trop vite : une lettre prend au moins 45 ms (la classe attend la fin de l'écriture si la voix finit avant)
    const per = Math.max(45, Math.min(150, (left - moves) / Math.max(1, charsLeft[i])))
    const travel = per <= 46 ? Math.max(320, Math.min(480, (left * 0.25) / Math.max(1, movesLeft[i]))) : 480
    return { per, travel }
  }
  let i = 0
  let timer = 0
  let stopped = false
  let paused = false
  let pausedAt = 0
  let lastBlock: Element | null = null
  /** où est la pointe du feutre (coordonnées de l'écran) */
  let at: { x: number; y: number } | null = null
  /** la lettre vers laquelle le feutre vient de se déplacer (on l'écrit au tour suivant) */
  let reached: Step | null = null

  const box = (el: HTMLElement) => el.getBoundingClientRect()
  // bleu ou noir : d'après la couleur réelle de la lettre (chiffres, mots-clés, soulignés en bleu ; le reste en encre foncée)
  const inkOf = (el: HTMLElement): 'blue' | 'black' => {
    const m = getComputedStyle(el).color.match(/\d+(\.\d+)?/g)
    if (!m) return 'black'
    const [r, , b] = m.map(Number)
    return b > 150 && b - r > 90 ? 'blue' : 'black'
  }
  let ink: 'blue' | 'black' = 'black'
  const penTo = (p: { x: number; y: number }, ms: number, travel = false) => {
    at = p
    onPen(p, ms, travel, ink)
  }
  const show = (s: Step) => {
    s.el.classList.add('is-on')
    // la ligne (ou carte) qui contient la lettre apparaît avec elle, même si la lettre est dans un paragraphe à l'intérieur
    s.el.closest('[style*="--i"]')?.classList.add('bw-started')
    const b = s.block
    if (b && b !== lastBlock) {
      lastBlock?.classList.add('bw-done')
      b.classList.add('bw-started')
      lastBlock = b
    }
  }
  const tick = () => {
    if (stopped || paused) return
    if (i >= steps.length) {
      lastBlock?.classList.add('bw-done')
      return end()
    }
    const s = steps[i]
    const r = box(s.el)
    // un élément invisible (caché, sans taille) : on l'affiche sans y envoyer le feutre
    const br = board.getBoundingClientRect()
    if ((!r.width && !r.height) || r.right < br.left || r.left > br.right || r.bottom < br.top || r.top > br.bottom) {
      i++
      show(s)
      timer = window.setTimeout(tick, 0)
      return
    }
    ink = s.kind === 'c' ? inkOf(s.el) : 'blue'
    const y = r.top + r.height * 0.72
    const start = s.kind === 'c' ? { x: r.left, y } : { x: r.left + r.width / 2, y: r.top + r.height / 2 }
    // 1. le feutre doit d'abord aller là où commence la lettre (nouvelle ligne, nouveau bloc, une forme) :
    //    il s'y déplace (le feutre levé), et on n'écrit qu'une fois arrivé
    const far = !at || s.kind === 's' || s.block !== lastBlock || Math.abs(start.x - at.x) > r.width * 1.6 + 4 || Math.abs(start.y - at.y) > r.height * 0.5
    if (far && reached !== s) {
      const dist = at ? Math.hypot(start.x - at.x, start.y - at.y) : 400
      const { travel } = pace()
      const ms = Math.round(Math.max(320, Math.min(travel * 1.6, 280 + dist * 0.9)))
      reached = s
      penTo(start, ms, true)
      timer = window.setTimeout(tick, ms + 40)
      return
    }
    i++
    // 2. on écrit : la lettre se dessine de gauche à droite pendant que la pointe glisse dessus, au même rythme
    const d = s.kind === 's' ? Math.min(380, pace().travel) : Math.round(pace().per * rnd(0.85, 1.2))
    s.el.style.setProperty('--d', `${d}ms`)
    show(s)
    if (s.kind === 'c') penTo({ x: r.right, y }, d)
    timer = window.setTimeout(tick, d)
  }
  // la première ligne attend que le tableau soit arrivé
  timer = window.setTimeout(tick, 450)

  return {
    finish: () => {
      if (stopped) return
      stopped = true
      window.clearTimeout(timer)
      end()
    },
    pause: () => {
      if (stopped || paused) return
      paused = true
      pausedAt = performance.now()
      window.clearTimeout(timer)
    },
    resume: () => {
      if (stopped || !paused) return
      paused = false
      // le temps passé en pause ne compte pas : le rythme reste calé sur la voix
      deadline += performance.now() - pausedAt
      timer = window.setTimeout(tick, 60)
    },
    done,
  }
}

/**
 * La main : chaque lettre un peu penchée, un peu plus grande ou plus petite, la ligne qui ondule,
 * et l'encre qui s'essouffle au fil d'une phrase (le feutre s'use, puis Liu appuie plus fort).
 * Chaque bloc (titre, ligne, note) est aussi très légèrement de travers.
 */
function inkUp(steps: Step[]) {
  let block: Element | null | undefined
  let k = 0
  let phase = 0
  let ink = 1
  let slope = 1
  for (const s of steps) {
    if (s.kind !== 'c') continue
    if (s.block !== block) {
      block = s.block
      k = 0
      phase = rnd(0, 6.28)
      ink = rnd(0.95, 1)
      slope = rnd(-1, 1)
      if (block instanceof HTMLElement && !block.style.getPropertyValue('--br')) block.style.setProperty('--br', `${rnd(-1.3, 1.3).toFixed(2)}deg`)
    }
    k++
    // le feutre sèche doucement, et de temps en temps il « reprend » (on réappuie)
    ink = Math.random() < 0.06 ? rnd(0.95, 1) : Math.max(0.68, ink - rnd(0.005, 0.02))
    const st = s.el.style
    // la ligne ondule et descend un peu (on écrit rarement droit), chaque lettre a sa forme
    const drift = Math.min(k, 40) * 0.004 * slope
    st.setProperty('--y', `${(Math.sin(k * 0.3 + phase) * 0.07 + drift + rnd(-0.05, 0.05)).toFixed(3)}em`)
    st.setProperty('--r', `${rnd(-4, 4).toFixed(1)}deg`)
    st.setProperty('--s', rnd(0.92, 1.08).toFixed(3))
    st.setProperty('--x', `${rnd(-0.035, 0.05).toFixed(3)}em`)
    st.setProperty('--a', (ink * rnd(0.93, 1)).toFixed(2))
  }
}

/** le filtre « grain du feutre » (léger tremblement des traits), ajouté une fois à la page */
export function ensureRoughFilter() {
  if (document.getElementById('bd-rough')) return
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('width', '0')
  svg.setAttribute('height', '0')
  svg.setAttribute('aria-hidden', 'true')
  svg.style.position = 'absolute'
  // 1. le trait tremble un peu ; 2. le feutre sèche : de fines stries claires dans les traits, comme un vrai feutre
  svg.innerHTML = `<filter id="bd-rough" x="-2%" y="-2%" width="104%" height="104%">
    <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="7" result="n"/>
    <feDisplacementMap in="SourceGraphic" in2="n" scale="1.2" xChannelSelector="R" yChannelSelector="G" result="d"/>
    <feTurbulence type="fractalNoise" baseFrequency="0.05 0.7" numOctaves="2" seed="3" result="s"/>
    <feColorMatrix in="s" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -3 2.4" result="m"/>
    <feComposite in="d" in2="m" operator="in"/>
  </filter>`
  document.body.append(svg)
}
