import './sync'
import './home.css'
import { mountGlobe } from './globe/globe'
import { WAVE, mountMascot } from './mascot'
import { tick } from './sound'
import { normalizeUrl } from './analyze'
import { requireZhihu } from './zhihu'
import { mountNavLogin } from './nav-login'
import { githubButton, mountGithub } from './github'
import { t, type TextKey } from './i18n'
import { loadDraft } from './journey'
import { ideasProgress } from './idea-pick'
import { LOGO } from './logo'
import { mountStory } from './story'
import { ENGINE_HTML, mountEngine } from './engine'
import { INTRO_BTN, INTRO_CARD, mountIntroCard, mountIntroVideo } from './intro-video'
import { CASES_HTML, mountCases } from './cases'
import './cases.css'
// version française pour l'équipe (développement seulement)
if (import.meta.env.DEV) void import('./devlang')

const app = document.querySelector<HTMLDivElement>('#app')
if (!app) throw new Error('#app introuvable')

/* connexion Zhihu : plus à l'accueil ; elle est demandée une fois le site lu, juste avant de choisir les produits
   (review.ts), ou à l'ouverture du formulaire « sans site » (profile.ts) */

// ordinateur : tout le contenu est mis à l'échelle de l'écran pour tenir sans défilement
// (dessiné pour 1440 × 900 ; tablette et téléphone : pas d'échelle)
const fit = () => {
  const ui = innerWidth > 1100 ? Math.min(1.8, Math.max(0.6, Math.min(innerWidth / 1440, innerHeight / 900))) : 1
  document.documentElement.style.setProperty('--ui', ui.toFixed(3))
}
fit()
window.addEventListener('resize', fit)

/* ---------- icônes (SVG en ligne, couleur = currentColor) ---------- */

const icon = (body: string, size = 24) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`

/** le logo GitHub (lien vers le dépôt, en haut à droite) */

const ICONS = {
  bars: icon('<rect x="3" y="13" width="4" height="7" rx="1.2"/><rect x="10" y="8" width="4" height="12" rx="1.2"/><rect x="17" y="3" width="4" height="17" rx="1.2"/>'),
  layers: icon('<path d="M12 3 3 7.5l9 4.5 9-4.5L12 3Z"/><path d="m3 12 9 4.5 9-4.5"/><path d="m3 16.5 9 4.5 9-4.5"/>'),
  monitor: icon('<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>'),
  globe: icon('<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.6 2.7 3.9 5.7 3.9 9s-1.3 6.3-3.9 9c-2.6-2.7-3.9-5.7-3.9-9S9.4 5.7 12 3Z"/>'),
  bolt: icon('<path d="M13 2 4 14h7l-1 8 9-12h-7l1-8Z"/>'),
  link: icon('<path d="M10 14a4.5 4.5 0 0 0 6.4 0l3.2-3.2a4.5 4.5 0 0 0-6.4-6.4l-1.1 1.1"/><path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3.2 3.2a4.5 4.5 0 0 0 6.4 6.4l1.1-1.1"/>'),
  arrow: icon('<path d="M5 12h14M13 6l6 6-6 6"/>', 20),
  cap: icon('<path d="M2 9.5 12 5l10 4.5L12 14 2 9.5Z"/><path d="M6 11.5V16c0 1.4 2.7 3 6 3s6-1.6 6-3v-4.5"/><path d="M22 9.5v5"/>', 26),
  translate: icon('<path d="M4 5h9M8.5 3v2M6 5c.6 3.2 2.6 5.6 5.5 7"/><path d="M11 5c-.8 3.6-3.1 6.4-6.5 8"/><path d="m13 21 4-9 4 9M14.4 18h5.2"/>', 18),
  chevron: icon('<path d="m6 9 6 6 6-6"/>', 14),
  upload: icon('<path d="M12 16V4M7 9l5-5 5 5"/><path d="M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/>', 18),
}

/* ---------- décor : 7 calques peints à l'encre, de l'arrière vers l'avant ---------- */

const layer = (name: string) =>
  `<img class="layer layer-${name}" src="/scenery/${name}.webp" alt="" draggable="false" decoding="async" />`

const SCENERY = `
<div class="scenery" aria-hidden="true">
  <div class="far-wrap">${layer('far')}</div>
  <div class="drift drift-back">${layer('mist')}</div>
  <div class="hills-wrap">${layer('hills')}</div>
  ${layer('summit')}
  <div class="drift drift-front">${layer('mist')}</div>
  <div class="scenery-fade"></div>
  <img class="layer layer-paper-tl layer-wave-tl" src="/scenery/wave-tl.svg" alt="" draggable="false" decoding="async" />
  <!-- coin bas droite : la même feuille bordée de rubans bleus qu'en haut à gauche, retournée -->
  <img class="layer layer-paper-br layer-wave-br" src="/scenery/wave-tl.svg" alt="" draggable="false" decoding="async" />
</div>`

/* ---------- sous le premier écran : comment ça marche, exemple, veille, confiance ---------- */

const el = (key: TextKey, tag = 'span', cls = '') => `<${tag}${cls ? ` class="${cls}"` : ''} data-t="${key}"></${tag}>`

const MORE = `
<div class="more">
  <!-- comment ça marche : l'histoire (story.ts) est en plein écran par-dessus la page ; ici, sa place (#how). La veille
       (自动监测) et « pourquoi c'est fiable » y sont racontés aussi, d'où plus de sections à part. -->
  <section class="story-anchor" id="how"></section>

  <!-- le moteur, juste après l'histoire et en premier dans le menu : c'est le cœur de l'appli (engine.ts) -->
  ${ENGINE_HTML}

  <!-- trois vraies marques, cours déjà fabriqués : un clic et on est dans le cours (cases.ts) -->
  ${CASES_HTML}

  <section class="cta io">
    <h2 class="cta-title"><span class="wash" data-t="cta.title"></span></h2>
    ${el('cta.sub', 'p', 'cta-sub')}
    <div class="cta-actions">
      <button class="btn btn-dark cta-go" type="button">${el('cta.btn')}${ICONS.arrow}</button>
      <button class="cta-docs" type="button">${ICONS.upload}${el('hero.import')}</button>
    </div>
  </section>

  <img class="cta-far" src="/scenery/far.webp" alt="" draggable="false" decoding="async" loading="lazy" />

  <footer class="foot">
    ${el('footer.tag', 'span', 'foot-tag')}
    <a class="foot-link" href="/engine">核心引擎详解</a>
    <a class="foot-legal" href="/terms">用户协议</a>
    <a class="foot-legal" href="/privacy">隐私政策</a>
    <span class="foot-copy">© 2026</span>
  </footer>
</div>`

/* ---------- squelette de la page ---------- */


app.innerHTML = `
  <div class="page">
    <div class="sky" aria-hidden="true"></div>

    <header class="nav reveal" style="--d:0">
      <a class="brand" href="/" aria-label="ZhihuAtlas 探界">${LOGO}</a>
      <nav class="nav-links" aria-label="Menu">
        <a href="#engine" data-t="nav.engine"></a>
        <a href="#case" data-t="nav.cases"></a>
        <a href="#start" data-t="nav.uses"></a>
        <a href="#how" data-t="nav.features"></a>
        <a href="/demo" class="nav-tour" role="button" data-t="nav.tour"></a>
      </nav>
      <div class="nav-actions">
        <a class="fav-link my-link" href="/studio.html#projects" title="我的项目：做过的产品和课程，保存在知乎账号里" hidden>我的项目</a>
        <!-- 登录 avec Zhihu, ou la photo du compte connecté (nav-login.ts) -->
        <div class="nav-me"></div>
        <!-- le lien vers le dépôt du projet (github.ts : adresse à ajouter là-bas) -->
        ${githubButton('gh-link')}
        <a class="idea-cta" href="/ideas.html" title="还没有产品？从知乎的真实讨论里，帮你挑一个能卖到海外的产品">
          <span class="idea-cta-t"><small>还没有产品？</small><b>帮我选一个能卖的</b></span>
          ${ICONS.arrow}
        </a>
      </div>
    </header>

    <main class="hero">
      <section class="hero-text">
        <h1 class="title" aria-live="polite"></h1>
        <p class="subtitle reveal" style="--d:9"><span class="sub-long" data-t="hero.subtitle"></span><span class="sub-short" data-t="hero.subtitleShort"></span></p>

        <p class="analyze-hint reveal" style="--d:10">第一步：贴上你的官网或商品链接</p>
        <form class="analyze reveal" style="--d:11" autocomplete="off" novalidate>
          <span class="analyze-icon">${ICONS.link}</span>
          <input class="analyze-input" type="text" inputmode="url" name="url" autocapitalize="off" spellcheck="false" data-t-placeholder="hero.placeholder" data-t-placeholder-short="hero.placeholderShort" />
          <button class="btn btn-primary analyze-btn" type="submit"><span data-t="hero.analyze"></span>${ICONS.arrow}</button>
        </form>

        <div class="hero-alts">
        <button class="nosite reveal" style="--d:12" type="button">
          <span class="nosite-icon">${ICONS.upload}</span>
          <span class="nosite-q" data-t="hero.nosite"></span>
          <span class="nosite-a" data-t="hero.import"></span>
          <span class="nosite-arrow">${ICONS.arrow}</span>
        </button>

          ${INTRO_BTN}
        </div>

        ${INTRO_CARD}


        <div class="features-wrap">
        </div>
      </section>

      <section class="hero-visual" aria-hidden="false">
        <div class="orbit" aria-hidden="true"></div>
        <div class="globe" role="img"></div>

      </section>
    </main>

    <!-- tout en bas du premier écran : la même souris que pendant l'histoire (le défilement y est déjà « tenu ») -->
    <button type="button" class="hero-scroll reveal" style="--d:15"><span class="story-mouse" aria-hidden="true"></span><span><b>滚动向下</b><small>看看探界怎么帮你出海</small></span></button>

    ${SCENERY}

    <!-- la branche de pin est au premier plan, devant le globe -->
    <div class="sway" aria-hidden="true">${layer('pine')}</div>

    <!-- pas d'aria-hidden : sa bulle (les erreurs) doit être lue par les lecteurs d'écran -->
    <div class="mascot">
      <svg class="sparks" viewBox="0 0 80 70" aria-hidden="true">
        <path d="M20 46 6 38M30 30 18 16M46 26 46 8" stroke="#ffc21a" stroke-width="7" stroke-linecap="round"/>
      </svg>
    </div>
  </div>


  ${MORE}
`

// au défilement, l'accueil part morceau par morceau : le texte d'abord (du titre au bouton), puis le personnage,
// le globe, la branche de pin, et le paysage en dernier
const q = (sel: string) => [...app.querySelectorAll<HTMLElement>(sel)]
mountStory(app.querySelector<HTMLElement>('.story-anchor')!, q('.page > :not(.nav)'), [
  { els: q('.title'), lift: true },
  { els: q('.subtitle'), lift: true },
  { els: q('.analyze-hint, .analyze'), lift: true },
  { els: q('.nosite, .iv-btn, .hero-scroll'), lift: true },
  { els: q('.mascot') },
  { els: q('.hero-visual') },
  { els: q('.sway') },
  { els: q('.scenery') },
])

/* ---------- titre : découpé caractère par caractère (animation d'entrée) ---------- */

const title = app.querySelector<HTMLHeadingElement>('.title')!

function renderTitle() {
  let i = 0
  const units = (text: string) =>
    Array.from(text)
      .map((u) => `<span class="ch" style="--i:${i++}">${u}</span>`)
      .join('')
  title.innerHTML = `
    <span class="title-line">${units(t('hero.line1'))}</span>
    <span class="title-line">${units(t('hero.line2'))}<span class="highlight">${units(t('hero.highlight'))}</span></span>`
  title.setAttribute('aria-label', `${t('hero.line1')}${t('hero.line2')}${t('hero.highlight')}`)
  title.style.setProperty('--n', String(i))
}

/* ---------- textes ---------- */

const narrow = window.matchMedia('(max-width: 640px)')
narrow.addEventListener('change', () => applyTexts())
const globeEl = app.querySelector<HTMLDivElement>('.globe')!

function applyTexts() {
  document.title = t('meta.title')
  app!.querySelectorAll<HTMLElement>('[data-t]').forEach((el) => {
    el.textContent = t(el.dataset.t as TextKey)
  })
  app!.querySelectorAll<HTMLInputElement>('[data-t-placeholder]').forEach((el) => {
    // sur téléphone, version courte du texte d'exemple, pour qu'il soit lisible en entier
    const key = narrow.matches && el.dataset.tPlaceholderShort ? el.dataset.tPlaceholderShort : el.dataset.tPlaceholder
    el.placeholder = t(key as TextKey)
  })
  globeEl.setAttribute('aria-label', t('globe.label'))
  renderTitle()
}

/* ---------- analyser : par lien, ou par fichiers importés ; les deux mènent au même endroit ---------- */


const analyzeForm = app.querySelector<HTMLFormElement>('.analyze')!
const analyzeInput = analyzeForm.querySelector<HTMLInputElement>('.analyze-input')!

/** Deux chemins vers la carte : avec un lien → « est-ce votre entreprise ? » ; sans site → le formulaire. */
const goNext = async (url?: string) => {
  const next = url ? `/review.html?url=${encodeURIComponent(url)}` : '/profile.html'
  // pas encore relié à Zhihu : on passe par la connexion tout de suite (et on revient sur la page suivante),
  // plutôt que de lire le site jusqu'à 100 % puis d'être renvoyé d'un coup vers Zhihu
  if (!(await requireZhihu(next))) return
  location.href = next
}

// une erreur : le champ tremble, et le personnage la dit dans une bulle
const showHint = (key: TextKey | null) => {
  analyzeForm.classList.toggle('is-invalid', !!key)
  mascot.say(key ? t(key) : null)
  if (key) {
    analyzeForm.classList.remove('shake')
    void analyzeForm.offsetWidth
    analyzeForm.classList.add('shake')
  }
}

analyzeInput.addEventListener('input', () => showHint(null))
analyzeForm.addEventListener('submit', (e) => {
  e.preventDefault()
  if (!analyzeInput.value.trim()) {
    showHint('analyze.needUrl')
    analyzeInput.focus()
    return
  }
  const url = normalizeUrl(analyzeInput.value)
  if (!url) {
    showHint('analyze.badUrl')
    analyzeInput.focus()
    return
  }
  showHint(null)
  void goNext(url)
})

// bouton « 还没有生意？ » : une onde part de l'endroit touché, puis on change de page
const ideaCta = app.querySelector<HTMLAnchorElement>('.idea-cta')!
// parcours déjà commencé sur cet appareil : le bouton devient « reprendre » (et dit ce que le 商机助手 a trouvé)
{
  const p = ideasProgress()
  if (p.started) {
    ideaCta.classList.add('is-resume')
    ideaCta.querySelector('.idea-cta-t')!.innerHTML = `<small>${p.finds ? `你的商机助手找到了 ${p.finds} 个机会` : '你的商机助手'}</small><b>${p.finds ? '去看看' : '继续找机会'}</b>`
    if (p.niche) ideaCta.title = `方向：${p.niche}`
  }
}
ideaCta.addEventListener('pointerdown', (e) => {
  const r = ideaCta.getBoundingClientRect()
  const dot = document.createElement('span')
  dot.className = 'idea-cta-ripple'
  dot.style.left = `${e.clientX - r.left}px`
  dot.style.top = `${e.clientY - r.top}px`
  // assez grande pour couvrir tout le bouton
  dot.style.setProperty('--s', String(Math.ceil((Math.hypot(r.width, r.height) * 2) / 10)))
  ideaCta.append(dot)
  dot.addEventListener('animationend', () => dot.remove())
})
ideaCta.addEventListener('click', (e) => {
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return
  e.preventDefault()
  window.setTimeout(() => (location.href = ideaCta.href), 260)
})

app.querySelector<HTMLButtonElement>('.nosite')!.addEventListener('click', () => void goNext())
app.querySelector<HTMLButtonElement>('.cta-docs')!.addEventListener('click', () => void goNext())

// le bouton du bas remonte au champ du lien, prêt à être rempli
const toLink = () => {
  window.scrollTo({ top: 0, behavior: 'smooth' })
  window.setTimeout(() => analyzeInput.focus({ preventScroll: true }), 450)
}
app.querySelector<HTMLButtonElement>('.cta-go')!.addEventListener('click', toLink)

/* ---------- sections du bas : elles apparaissent en douceur quand on arrive dessus ---------- */

mountEngine(app.querySelector<HTMLElement>('#engine')!)
mountIntroVideo(app.querySelector<HTMLElement>('.iv-btn')!)
// « 视频导览 » du menu : la visite guidée en vidéo (web/public/tour/tour.mp4 ; absente → « 视频导览制作中 »)
mountIntroVideo(app.querySelector<HTMLElement>('.nav-tour')!, {
  src: '/tour/tour.mp4',
  label: '探界视频导览',
  // l'adresse à partager : /demo ouvre l'accueil avec ce lecteur déjà ouvert
  path: '/demo',
  soon: ['视频导览制作中', '很快上线。先往下看看三步怎么用吧。'],
})
mountIntroCard(app.querySelector<HTMLElement>('.iv-card-wrap'))
// « 滚动向下 » du premier écran : comme un coup de molette, l'histoire passe à l'étape suivante
app.querySelector('.hero-scroll')!.addEventListener('click', () => document.querySelector<HTMLElement>('.story-next')?.click())

// un seul « 滚动向下 », fixé en bas de l'écran dès le premier écran ; il s'efface en arrivant aux « 测试结果 »
// du 核心引擎. Ceux de l'histoire et du 核心引擎 restent cachés : un clic ici fait ce qu'ils feraient.
{
  const more = document.createElement('button')
  more.type = 'button'
  more.className = 'hero-scroll is-page'
  more.innerHTML = '<span class="story-mouse" aria-hidden="true"></span><span><b>滚动向下</b><small>看看探界怎么帮你出海</small></span>'
  const onScreen = (el: Element | null) => {
    const r = el?.getBoundingClientRect()
    return !!r && r.width > 0 && r.bottom > 0 && r.top < window.innerHeight
  }
  more.addEventListener('click', () => {
    // l'histoire tient le défilement : étape suivante de l'histoire
    if (document.documentElement.classList.contains('story-lock')) return document.querySelector<HTMLElement>('.story-next')?.click()
    // dans le 核心引擎 : étape suivante du moteur
    const eg = document.querySelector<HTMLElement>('.eg-next')
    if (eg && onScreen(eg)) return eg.click()
    window.scrollBy({ top: Math.round(window.innerHeight * 0.85), behavior: 'smooth' })
  })
  document.body.append(more)
  let raf = 0
  const check = () => {
    raf = 0
    // il s'efface dès les « 测试结果 » du 核心引擎 (le défilement guidé est fini), et revient si on remonte
    const proof = document.querySelector('.eg-proof')?.getBoundingClientRect()
    const end =
      !document.documentElement.classList.contains('story-lock') &&
      ((!!proof && proof.width > 0 && proof.top < window.innerHeight * 0.85) || window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 80)
    // sauf pendant la rubrique 实战案例 tenue à l'écran : les cas arrivent encore un par un
    const cs = document.querySelector('.cs.is-pinned .cs-run')?.getBoundingClientRect()
    const cases = !!cs && cs.top < window.innerHeight * 0.6 && cs.bottom > window.innerHeight + 40
    more.classList.toggle('is-end', end && !cases)
  }
  const onScroll = () => {
    if (!raf) raf = requestAnimationFrame(check)
  }
  window.addEventListener('scroll', onScroll, { passive: true })
  window.addEventListener('resize', onScroll)
  check()
}

const io = new IntersectionObserver(
  (entries) => {
    entries.forEach((e) => {
      if (!e.isIntersecting) return
      e.target.classList.add('in')
      io.unobserve(e.target)
    })
  },
  { rootMargin: '0px 0px -12% 0px' },
)
app.querySelectorAll('.io').forEach((el) => io.observe(el))
mountCases(app)
mountGithub(app)

/* ---------- images : pas de clic droit « enregistrer », pas de glisser-déposer ---------- */

const PROTECTED = 'img, canvas, .scenery, .mascot, .globe'
document.addEventListener('contextmenu', (e) => {
  if ((e.target as HTMLElement).closest(PROTECTED)) e.preventDefault()
})
document.addEventListener('dragstart', (e) => {
  if ((e.target as HTMLElement).closest(PROTECTED)) e.preventDefault()
})

/* ---------- le décor bouge très légèrement avec la souris (effet de profondeur) ---------- */

// La variable --px est posée seulement sur les quelques éléments qui bougent (pas sur toute la page,
// sinon le navigateur recalcule tout à chaque mouvement de souris), et au plus une fois par image.
const movers = app.querySelectorAll<HTMLElement>('.layer-far, .layer-hills, .layer-summit, .drift, .mascot')
if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
  let pending = false
  let lastX = 0
  let nextX = 0
  window.addEventListener(
    'pointermove',
    (e) => {
      nextX = e.clientX / window.innerWidth - 0.5
      if (pending) return
      pending = true
      requestAnimationFrame(() => {
        pending = false
        if (Math.abs(nextX - lastX) < 0.01) return
        lastX = nextX
        const v = nextX.toFixed(3)
        movers.forEach((el) => el.style.setProperty('--px', v))
      })
    },
    { passive: true },
  )
}

// E. une fois le décor peint, on retire les masques de « peinture » (inutiles et coûteux ensuite)
window.setTimeout(() => document.documentElement.classList.add('scene-done'), 2200)

/* ---------- personnage (en couches, voir mascot.ts) ---------- */

const mascotEl = app.querySelector<HTMLDivElement>('.mascot')!
mascotEl.classList.add('is-wave')
let mascot = mountMascot(mascotEl, WAVE)

/* Un clic sur le personnage : il fait un clin d'œil et dit bonjour, dans une langue au hasard. */
const HELLOS = ['Bonjour !', 'Hallo!', 'Hello!', 'Namaste!', 'Hola!', 'Ciao!', 'Konnichiwa!', 'Olá!', '你好！', 'Annyeong!', 'Merhaba!', 'Xin chào!', 'Sawasdee!', 'Salaam!']
let lastHello = -1
mascotEl.addEventListener('click', () => {
  let i = Math.floor(Math.random() * HELLOS.length)
  if (i === lastHello) i = (i + 1) % HELLOS.length
  lastHello = i
  mascot.wink()
  mascot.say(HELLOS[i], false)
  tick(1.1, 0.003)
})

// téléphone : pas de globe ni de sommet ; le personnage, en petit, est accroché au-dessus de la carte
// des atouts (le bas de son corps passe derrière). Ordinateur : debout sur son sommet.
const mascotHome = { parent: mascotEl.parentElement!, next: mascotEl.nextSibling }
function placeMascot() {
  if (narrow.matches) app!.querySelector('.features-wrap')!.prepend(mascotEl)
  else mascotHome.parent.insertBefore(mascotEl, mascotHome.next)
  mascotEl.classList.toggle('is-peek', narrow.matches)
}
placeMascot()
narrow.addEventListener('change', placeMascot)

/* ---------- globe ---------- */

// La Grande Baie (Shenzhen) et les pays mis en avant :
const CHINA: [number, number] = [22.54, 114.06] // Shenzhen (Grande Baie)
const COUNTRIES: [number, number][] = [
  [40.71, -74.0], // États-Unis (New York)
  [48.86, 2.35], // France (Paris)
  [52.52, 13.4], // Allemagne (Berlin)
  [51.51, -0.13], // Royaume-Uni (Londres)
  [28.61, 77.21], // Inde (New Delhi)
  [37.57, 126.98], // Corée du Sud (Séoul)
]

// depuis la Grande Baie (Shenzhen), des routes vers les pays étrangers
mountGlobe(globeEl, {
  center: [32, 60],
  arcs: COUNTRIES.map((c) => ({ from: CHINA, to: c })),
  markers: [CHINA, ...COUNTRIES],
})

/* ---------- démarrage : on lance les animations d'entrée une fois la page prête ---------- */

applyTexts()
requestAnimationFrame(() => {
  document.documentElement.classList.add('is-ready')
  title.classList.add('play')
})

/* ---------- « 我的项目 » : une fois connecté avec Zhihu, un lien discret vers son espace (projects.ts, dans le studio).
   L'historique n'est plus sur l'accueil (demande de Flo) : il est lu dans le compte, sur le serveur. ---------- */

{
  const link = app.querySelector<HTMLAnchorElement>('.my-link')!
  const show = () =>
    void fetch('/api/me', { cache: 'no-store' })
      .then((r) => (r.ok ? (r.json() as Promise<{ linked: boolean }>) : { linked: false }))
      .then((me) => {
        // le studio a besoin d'un projet en cours ; sans aucun projet, il n'y a pas encore d'historique à montrer
        link.hidden = !(me.linked && loadDraft())
      })
      .catch(() => undefined)
  show()
  window.addEventListener('sync:ready', show)
}

const navMe = document.querySelector<HTMLElement>('.nav-me')
if (navMe) void mountNavLogin(navMe)
