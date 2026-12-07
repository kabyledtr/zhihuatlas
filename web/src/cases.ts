// Accueil, rubrique « 实战案例 » (#case) : trois vraies marques chinoises, chacune vers un marché.
// Un clic ouvre le studio en démo (studio.html?demo=<slug>) : le cours, la feuille de route et le reste ont été
// fabriqués à l'avance par le moteur complet (serveur : server/demo/<slug>/, GET /api/demo). On arrive directement
// dans le cours, comme un responsable dont le projet vient d'être prêt — sans la visite de 刘看山.
// Tant que le serveur n'a pas la démo d'un cas, sa carte reste visible mais dit « 案例准备中 ».

// (styles : cases.css, chargé par l'accueil seulement ; le studio n'importe que isCase)
import { flagSvg } from './flags'
import { isLand } from './globe/geo'
import { rip, soundReady } from './sound'

export interface Case {
  slug: string
  brand: string
  latin: string
  flag: string
  market: string
  /** code du pays d'arrivée, en grand sur le billet */
  to: string
  product: string
  /** la question du responsable ; le passage entre [ ] est surligné */
  mission: string
  /** fond du billet (une teinte profonde de la marque) et couleur vive (le pays sur la carte, la route, le surligneur) */
  bg: string
  accent: string
  /** le pays d'arrivée sur la carte : son centre [lat, lng] et le rayon (en degrés) des points allumés */
  dest: [number, number]
  glow: number
  /** la portion de carte montrée : longitudes de → à, latitudes du haut → du bas (le Pacifique pour les États-Unis) */
  view: [number, number, number, number]
}

export const CASES: Case[] = [
  {
    slug: 'pechoin',
    brand: '百雀羚',
    latin: 'Pechoin',
    flag: 'FR',
    market: '法国',
    to: 'FR',
    product: '多效蛋白修护精华液',
    mission: '法国人最懂护肤，也最挑剔：[一瓶国货精华]，怎么让她们愿意第一次试？',
    bg: '#0f4a36',
    accent: '#6ee7b0',
    dest: [46.6, 2.4],
    glow: 5.5,
    view: [-60, 140, 74, -10],
  },
  {
    slug: 'joyoung',
    brand: '九阳',
    latin: 'Joyoung',
    flag: 'IN',
    market: '印度',
    to: 'IN',
    product: '九阳豆浆机',
    mission: '印度家庭天天喝奶，却很少喝豆浆：[一台豆浆机]，怎么走进他们的厨房？',
    bg: '#7a1d1a',
    accent: '#ffb48a',
    dest: [22.6, 79],
    glow: 5,
    view: [40, 150, 56, -4],
  },
  {
    slug: 'maogeping',
    brand: '毛戈平',
    latin: 'Maogeping',
    flag: 'US',
    market: '美国',
    to: 'US',
    product: '女神塑颜高光粉膏',
    mission: '美国的彩妆货架最拥挤：[一位中国化妆师的高光膏]，凭什么被看见？',
    bg: '#1e1a17',
    accent: '#e8c27a',
    dest: [39.5, -98],
    glow: 10,
    view: [95, 300, 68, -8],
  },
]

/** les démos des trois cas ne montrent pas la visite guidée : le studio s'en sert pour le savoir */
export const isCase = (slug: string | null | undefined) => !!slug && CASES.some((c) => c.slug === slug)

const ARROW = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>`
const PLANE = `<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="M21 15.2v-1.9l-7.6-4.6V3.6a1.4 1.4 0 0 0-2.8 0v5.1L3 13.3v1.9l7.6-2.4v5.1l-2 1.5V21l3.4-1 3.4 1v-1.6l-2-1.5v-5.1z"/></svg>`

const flagImg = (code: string) => {
  const svg = flagSvg(code)
  return svg ? `<span class="cs-flag" style="background-image:url(&quot;data:image/svg+xml,${encodeURIComponent(svg)}&quot;)"></span>` : ''
}

/** le départ de chaque billet : Shanghai */
const FROM: [number, number] = [31.2, 121.5]

/** la carte en points (terres seulement), le pays d'arrivée allumé, et la route depuis Shanghai.
    Rien que des points, sans frontières ; une seule forme par couleur (des traits de longueur nulle à bouts ronds). */
function dotMap(c: Case) {
  const [l0, l1, top, bot] = c.view
  const W = 160
  const step = (l1 - l0) / W
  const H = Math.round((top - bot) / step)
  const x = (lng: number) => (lng - l0) / step
  const y = (lat: number) => (top - lat) / step
  let land = ''
  let lit = ''
  const [dl, dg] = c.dest
  for (let lat = top - step / 2; lat > bot; lat -= step)
    for (let lng = l0 + step / 2; lng < l1; lng += step) {
      if (!isLand(lat, lng)) continue
      const near = Math.hypot((lng - dg) * Math.cos((lat * Math.PI) / 180), lat - dl) < c.glow
      const d = `M${x(lng).toFixed(1)} ${y(lat).toFixed(1)}h0`
      if (near) lit += d
      else land += d
    }
  const dLng = dg < l0 ? dg + 360 : dg
  const [ax, ay, bx, by] = [x(FROM[1]), y(FROM[0]), x(dLng), y(dl)]
  // la route : une courbe qui monte entre les deux points
  const mx = (ax + bx) / 2
  const my = Math.max(4, Math.min(ay, by) - Math.abs(bx - ax) * 0.22)
  const route = `M${ax.toFixed(1)} ${ay.toFixed(1)}Q${mx.toFixed(1)} ${my.toFixed(1)} ${bx.toFixed(1)} ${by.toFixed(1)}`
  return `<svg class="cs-map" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <path class="cs-land" d="${land}"/>
    <path class="cs-lit" d="${lit}"/>
    <path class="cs-route" d="${route}" pathLength="1"/>
    <circle class="cs-from" cx="${ax.toFixed(1)}" cy="${ay.toFixed(1)}" r="1.6"/>
    <circle class="cs-to" cx="${bx.toFixed(1)}" cy="${by.toFixed(1)}" r="2"/>
    <circle class="cs-ping" cx="${bx.toFixed(1)}" cy="${by.toFixed(1)}" r="2"/>
  </svg>`
}

/** position de repos de chaque billet (posés sur la table, un peu de travers) et d'où il est lancé */
const POSE = [
  { tilt: -2, fx: -90, fr: -16 },
  { tilt: 1.4, fx: 0, fr: 12 },
  { tilt: -1, fx: 90, fr: 18 },
]

// un billet d'embarquement en deux morceaux : le billet (carte, CN → pays, détails) et le talon, détachable
const card = (c: Case, i: number) => `
  <li class="cs-item io" style="--d:${i};--tilt:${POSE[i].tilt}deg;--fx:${POSE[i].fx}px;--fr:${POSE[i].fr}deg">
    <a class="cs-card" href="/studio.html?demo=${c.slug}" data-slug="${c.slug}" style="--bg:${c.bg};--ac:${c.accent}" draggable="false">
      <span class="cs-tag" aria-hidden="true">${PLANE}${c.to}</span>
      <span class="cs-main">
        ${dotMap(c)}
        <span class="cs-top"><span>出海登机牌 · BOARDING PASS</span><span>No.0${i + 1}</span></span>
        <span class="cs-fly">
          <span class="cs-pt"><b>CN</b><small>中国 · 上海</small></span>
          <span class="cs-mid">${PLANE}<small>直飞</small></span>
          <span class="cs-pt is-to"><b>${c.to}</b><small>${flagImg(c.flag)}${c.market}</small></span>
        </span>
        <span class="cs-grid">
          <span><small>品牌</small><b>${c.brand} <i>${c.latin}</i></b></span>
          <span class="is-r"><small>航班</small><b class="cs-mono">TJ-${c.to}0${i + 1}</b></span>
          <span><small>随身携带</small><b>${c.product}</b></span>
          <span class="is-r"><small>登机</small><b>现在</b></span>
        </span>
        <span class="cs-mission"><small>乘客：你，${c.brand}的出海负责人</small><span>${c.mission.replace(/\[(.+?)\]/, '<mark>$1</mark>')}</span></span>
      </span>
      <span class="cs-stub">
        <span class="cs-bars" aria-hidden="true"></span>
        <span class="cs-go"><span class="cs-go-t">点一下登机牌，或者撕下这张票根，都能进入课堂</span>${ARROW}</span>
      </span>
    </a>
  </li>`

export const CASES_HTML = `
  <section class="sec cs" id="case">
    <!-- ordinateur : la rubrique reste à l'écran et les cas arrivent un par un au défilement (mountCases) -->
    <div class="cs-run">
      <div class="cs-pin">
        <header class="sec-head io">
          <p class="kicker">实战案例</p>
          <h2 class="sec-title">假如你是他们的出海负责人</h2>
        </header>
        <p class="sec-lead io">三个真实的中国品牌，三个海外市场。课程、路线图和每一步的工具，都已用完整的探界引擎做好。点击登机牌，或者撕下票根，直接进课堂。</p>
        <ol class="cs-list">${CASES.map(card).join('')}</ol>
        <p class="cs-foot io" style="--d:3">案例仅作演示，与品牌方无关</p>
      </div>
    </div>
  </section>`

/** les cas que le serveur n'a pas encore : le billet reste, mais dit qu'il se prépare et ne s'ouvre pas */
/** `go` : comment on embarque (par défaut, on ouvre le cours). Sur /jury, on demande d'abord la connexion Zhihu. */
export function mountCases(root: ParentNode, custom?: (href: string) => void) {
  const go = custom ?? ((href: string) => (location.href = href))
  const cards = [...root.querySelectorAll<HTMLAnchorElement>('.cs-card')]
  if (!cards.length) return
  pinCases(root.querySelector<HTMLElement>('.cs')!)
  void fetch('/api/demo', { signal: AbortSignal.timeout(8000) })
    .then((r) => (r.ok ? (r.json() as Promise<{ slug: string }[]>) : []))
    .catch(() => [] as { slug: string }[])
    .then((list) => {
      const ready = new Set(list.map((d) => d.slug))
      for (const a of cards) {
        if (ready.has(a.dataset.slug!)) continue
        a.classList.add('is-soon')
        a.setAttribute('aria-disabled', 'true')
        a.querySelector('.cs-go-t')!.textContent = '案例准备中，暂未开放登机'
      }
    })
  const nudge = (a: HTMLElement) => {
    a.classList.remove('is-nudge')
    void a.offsetWidth
    a.classList.add('is-nudge')
  }
  for (const a of cards) {
    const drag = tearable(a, () => {
      if (a.classList.contains('is-soon')) return false
      // le talon tombe, puis on embarque
      window.setTimeout(() => go(a.href), 750)
      return true
    }, () => nudge(a))
    a.addEventListener('click', (e) => {
      // un glisser n'est pas un clic
      if (drag.moved()) return void e.preventDefault()
      if (a.classList.contains('is-soon')) {
        e.preventDefault()
        return nudge(a)
      }
      // accueil : le lien normal (Cmd+clic marche) ; /jury : on passe par `custom` (connexion Zhihu d'abord)
      if (!custom) return
      e.preventDefault()
      custom(a.href)
    })
  }
}

/** le talon se déchire petit à petit, le long de la ligne prédécoupée, en suivant la souris ou le doigt.
    On l'attrape d'un côté et on tire (vers l'autre côté, ou vers le bas) : la déchirure avance trou par trou (un tout
    petit bruit de papier), la partie détachée se plie vers le bas et flotte, avec un léger retard sur le doigt.
    Passé un peu plus de la moitié, il finit de se déchirer tout seul, flotte en tombant comme une feuille, et le cours
    s'ouvre. Lâché avant : il se recolle. Dessin : le talon reste en place, découpé à partir du front de la
    déchirure, et une copie (« le rabat ») montre la partie détachée, pliée autour du haut du front ; leurs bords se
    rejoignent exactement sur la verticale du front (le rabat est coupé en biais, de l'angle du pli).
    Servi aussi aux billets de /engine (engine-page.ts) : stub = leur talon, flapClass = leur rabat. */
export function tearable(a: HTMLElement, onTear: () => boolean, refused: () => void, stubSel = '.cs-stub', flapClass = 'cs-flap') {
  const stub = a.querySelector<HTMLElement>(stubSel)!
  const HOLE = 12
  const AUTO = 0.58
  let id: number | null = null
  let x0 = 0
  let y0 = 0
  let s = 1
  let W = 0
  let H = 0
  let left = true
  // ce que le doigt demande (tL, tAng) et ce qu'on dessine (L, ang), qui le suit en douceur
  let tL = 0
  let tAng = 0
  let L = 0
  let ang = 0
  let auto = false
  let holes = 0
  let soundAt = 0
  let wasMoved = false
  let flap: HTMLElement | null = null
  let raf = 0
  let t0 = 0

  const draw = (wob = 0) => {
    if (!flap) return
    const cut = left ? L : W - L
    const A = ang + wob
    const lean = Math.tan((A * Math.PI) / 180) * (H + 60)
    const B = H + 60
    if (left) {
      stub.style.clipPath = `inset(-40px -40px -40px ${L.toFixed(1)}px)`
      flap.style.clipPath = `polygon(-400px -40px, ${cut.toFixed(1)}px -40px, ${cut.toFixed(1)}px 0px, ${(cut - lean).toFixed(1)}px ${B}px, -400px ${B}px)`
    } else {
      stub.style.clipPath = `inset(-40px ${L.toFixed(1)}px -40px -40px)`
      flap.style.clipPath = `polygon(${cut.toFixed(1)}px -40px, ${W + 400}px -40px, ${W + 400}px ${B}px, ${(cut + lean).toFixed(1)}px ${B}px, ${cut.toFixed(1)}px 0px)`
    }
    flap.style.transformOrigin = `${cut.toFixed(1)}px 0px`
    flap.style.transform = `rotate(${(left ? -A : A).toFixed(2)}deg)`
  }
  const cleanup = () => {
    cancelAnimationFrame(raf)
    raf = 0
    flap?.remove()
    flap = null
    stub.style.clipPath = ''
    stub.style.visibility = ''
    a.classList.remove('is-tearing')
    L = tL = ang = tAng = 0
    auto = false
  }
  // chaque image : on rattrape le doigt en douceur, avec un petit balancement (le papier flotte)
  const frame = (now: number) => {
    raf = 0
    L += (tL - L) * (auto ? 0.16 : 0.24)
    ang += (tAng - ang) * 0.1
    const wob = Math.sin((now - t0) / 260) * 2.2 * Math.min(1, L / (W * 0.5))
    draw(wob)
    const n = Math.floor(L / HOLE)
    if (n > holes) {
      if (now - soundAt > 45 && soundReady()) {
        rip()
        soundAt = now
      }
      holes = n
    }
    if (auto && L >= W * 0.985) return finish()
    // relâché : quand tout est revenu en place, on range le rabat
    if (id === null && !auto && tL === 0 && L < 0.5 && Math.abs(ang) < 0.3) return cleanup()
    raf = requestAnimationFrame(frame)
  }
  const kick = () => {
    if (!raf) raf = requestAnimationFrame(frame)
  }
  const finish = () => {
    id = null
    rip(0.006, true)
    if (!onTear()) {
      refused()
      auto = false
      tL = 0
      tAng = 0
      return kick()
    }
    // détaché : le talon entier descend en flottant, comme une feuille
    L = W
    draw()
    stub.style.visibility = 'hidden'
    const f = flap!
    f.style.clipPath = 'none'
    f.style.setProperty('--dir', left ? '-1' : '1')
    f.classList.add('is-fall')
  }

  stub.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || id !== null || auto || stub.style.visibility === 'hidden') return
    cleanup()
    id = e.pointerId
    x0 = e.clientX
    y0 = e.clientY
    const r = stub.getBoundingClientRect()
    W = stub.offsetWidth
    H = stub.offsetHeight
    // l'accueil peut être agrandi (zoom) : pixels d'écran → pixels du billet
    s = r.width / (W || 1) || 1
    left = (e.clientX - r.left) / s < W / 2
    holes = 0
    wasMoved = false
    t0 = performance.now()
    stub.setPointerCapture(id)
  })
  stub.addEventListener('pointermove', (e) => {
    if (e.pointerId !== id) return
    const dx = (e.clientX - x0) / s
    const dy = (e.clientY - y0) / s
    if (!wasMoved && Math.hypot(dx, dy) < 5) return
    if (!flap) {
      wasMoved = true
      flap = stub.cloneNode(true) as HTMLElement
      flap.classList.add(flapClass)
      flap.style.left = `${stub.offsetLeft}px`
      flap.style.top = `${stub.offsetTop}px`
      flap.style.width = `${W}px`
      a.append(flap)
      a.classList.add('is-tearing')
    }
    // la déchirure avance quand on tire vers l'autre côté (ou vers le bas) ; elle ne recule pas
    const along = left ? dx : -dx
    tL = Math.max(tL, Math.min(W, along * 1.05 + Math.max(0, dy) * 0.55))
    // le rabat pend vers le doigt
    tAng = Math.max(0, Math.min(34, dy * 0.28 + (tL / W) * 10))
    // assez déchiré : la suite se fait toute seule
    if (tL >= W * AUTO) {
      auto = true
      id = null
      tL = W
      tAng = Math.max(tAng, 18)
    }
    kick()
  })
  const up = (e: PointerEvent) => {
    if (e.pointerId !== id) return
    id = null
    if (!flap || auto) return
    tL = 0
    tAng = 0
    kick()
  }
  stub.addEventListener('pointerup', up)
  stub.addEventListener('pointercancel', up)
  // revenu sur la page avec le bouton « retour » : le talon est de nouveau en place
  addEventListener('pageshow', () => cleanup())
  return {
    moved: () => {
      const m = wasMoved
      wasMoved = false
      return m
    },
  }
}

/** ordinateur : la rubrique est tenue à l'écran ; le 1er cas arrive avec elle, puis le 2e, puis le 3e, au fil du
    défilement (et repartent si on remonte). Téléphone, ou animations réduites : les cartes apparaissent simplement
    l'une après l'autre en descendant (.io). */
function pinCases(sec: HTMLElement) {
  const run = sec.querySelector<HTMLElement>('.cs-run')!
  const pin = sec.querySelector<HTMLElement>('.cs-pin')!
  const items = [...sec.querySelectorAll<HTMLElement>('.cs-item')]
  const wide = matchMedia('(min-width: 1101px) and (min-height: 560px)')
  const still = matchMedia('(prefers-reduced-motion: reduce)')
  const clamp = (x: number) => Math.min(1, Math.max(0, x))
  const ease = (x: number) => 1 - (1 - x) ** 3
  // où commence chaque carte, sur la course de la rubrique (p : -0.4 en arrivant, 0 une fois tenue, 1 à la fin)
  const START = [-0.38, 0.1, 0.46]
  const LEN = 0.26
  let raf = 0
  const paint = () => {
    raf = 0
    const on = wide.matches && !still.matches
    sec.classList.toggle('is-pinned', on)
    if (!on) return items.forEach((li) => li.style.removeProperty('--r'))
    // en vrais pixels d'écran (l'accueil peut être agrandi par son zoom)
    const r = run.getBoundingClientRect()
    const span = Math.max(1, r.height - pin.getBoundingClientRect().height)
    const navH = (parseFloat(getComputedStyle(pin).top) || 0) * (r.height / (run.offsetHeight || 1))
    const p = (navH - r.top) / span
    items.forEach((li, i) => {
      const k = ease(clamp((p - START[i]) / LEN))
      li.style.setProperty('--r', k.toFixed(4))
      li.classList.toggle('is-in', k > 0.93)
    })
  }
  const kick = () => {
    if (!raf) raf = requestAnimationFrame(paint)
  }
  addEventListener('scroll', kick, { passive: true })
  addEventListener('resize', kick)
  wide.addEventListener('change', kick)
  paint()

  // menu « 实战案例 » : le menu amène en haut de la rubrique (story.ts) ; une fois arrivé, on continue tout seul,
  // doucement, jusqu'à ce que les trois billets soient posés. Un geste de la personne (molette, doigt, touche) arrête tout.
  const settle = (tries = 0, last = -1) => {
    const r = run.getBoundingClientRect()
    // le défilement du menu continue (ou n'est pas encore sur la rubrique) : on attend qu'il soit posé dessus
    if (Math.abs(scrollY - last) > 2 || r.top > innerHeight * 0.5 || r.bottom < innerHeight) {
      if (tries < 30) setTimeout(() => settle(tries + 1, scrollY), 150)
      return
    }
    const navH = (parseFloat(getComputedStyle(pin).top) || 0) * (r.height / (run.offsetHeight || 1))
    const span = Math.max(1, r.height - pin.getBoundingClientRect().height)
    const from = scrollY
    const to = scrollY + (r.top - navH) + (START[2] + LEN + 0.04) * span
    const T = 1600
    const t0 = performance.now()
    let stop = false
    const halt = () => (stop = true)
    const off = () => ['wheel', 'touchstart', 'keydown'].forEach((t) => removeEventListener(t, halt))
    ;['wheel', 'touchstart', 'keydown'].forEach((t) => addEventListener(t, halt, { passive: true, once: true }))
    const step = (now: number) => {
      if (stop) return off()
      const t = Math.min(1, (now - t0) / T)
      const e = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2
      scrollTo({ top: from + (to - from) * e, behavior: 'instant' })
      if (t < 1) requestAnimationFrame(step)
      else off()
    }
    requestAnimationFrame(step)
  }
  document.addEventListener('click', (e) => {
    if (!(e.target as HTMLElement).closest('a[href="#case"]')) return
    if (!wide.matches || still.matches) return
    // laisse d'abord le menu faire son défilement jusqu'à la rubrique
    setTimeout(() => settle(), 500)
  })
}
