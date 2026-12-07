// L'entrée du jury, une page à part (rien sur le site public) :
//   /jury?code=XXXX  → le lien direct à envoyer aux juges : le code est envoyé tout seul, retiré de l'adresse,
//                      puis on entre sur le site, tout ouvert
//   /jury            → la même page avec un champ pour taper le code
// Déjà juge : « 你已经在评委版 », avec « 进入网站 » et « 退出评委版 ». Sans version publique (développement) : tout est
// déjà ouvert, on le dit. Le serveur garde le code dans un cookie (POST /api/access, contrat de Flo) : on ne stocke rien.

import './jury.css'
import { exitJury, getAccess } from './access'
import { mountIntroInline } from './intro-video'
import { normalizeUrl } from './analyze'
import { requireZhihu } from './zhihu'
import { githubButton, mountGithub } from './github'
import { LOGO as SITE_LOGO } from './logo'
import { CASES_HTML, mountCases } from './cases'
import './cases.css'

const app = document.querySelector<HTMLElement>('#app')!
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)

// où aller ensuite : ?next=/studio.html?demo=… (seulement une adresse de ce site), sinon l'accueil
const params = new URLSearchParams(location.search)
const nextRaw = params.get('next') ?? '/'
const next = nextRaw.startsWith('/') && !nextRaw.startsWith('//') ? nextRaw : '/'
const code = params.get('code')?.trim() ?? ''
// le code ne reste ni dans l'adresse ni dans l'historique
if (params.has('code')) {
  params.delete('code')
  history.replaceState(null, '', `${location.pathname}${params.size ? `?${params}` : ''}`)
}

// le logo du site (les images : globe, « Zhihu », « Atlas »), fixe : pas la boucle Atlas ↔ 探界 (jury.css)
const LOGO = `<a class="jy-brand" href="/" aria-label="ZhihuAtlas 探界">${SITE_LOGO.replace(' is-intro', '')}</a>`
const LIU = `<span class="jy-liu" aria-hidden="true"><img src="/pet-wave/body.webp" alt="" draggable="false" /><img src="/pet-wave/eye-open.webp" alt="" draggable="false" /></span>`

function frame(inner: string) {
  app.innerHTML = `<main class="jy">${LOGO}<section class="jy-card">${LIU}${inner}</section><p class="jy-foot">评审专用页面 · 请勿外传</p></main>`
}

/* ---------- une fois entré : une page à faire défiler, comme l'accueil ----------
   Pas de menu : le logo posé sur le coin de papier (haut gauche), le même coin retourné tout en bas à droite.
   0 l'accueil (paysage peint, Liu Kanshan sur son sommet ; tout part en profondeur au défilement) ·
   01 pourquoi · 02 comment (5 étapes ; sur grand écran, la rubrique reste en place et les écrans de l'appli
   défilent étape par étape, comme l'histoire de l'accueil) · 03 les 3 cas (billets d'embarquement, cases.ts) ·
   04 essayer soi-même · 05 le moteur (les chiffres comptent). Les blocs arrivent au défilement (.io → .in). */

const GO = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>'
const ic = (d: string) => `<span class="jr-ic"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}" /></svg></span>`

const WHY: [string, string, string][] = [
  ['M12 3a6 6 0 0 0-3.6 10.8V16h7.2v-2.2A6 6 0 0 0 12 3zM9.5 19h5', '国内卖家，靠经验猜', '“老外最在意价格”“包装要有中国风”……很多出海判断，来自国内的想象。'],
  ['M4 6h16v10H8l-4 4zM9 10h6', '通用大模型，也在猜', '直接问 AI，会得到一份像样的报告：可数字不知道从哪来，链接常常打不开。'],
  ['M3 12h3l3-7 4 14 3-7h5', '探界，先去听', '知乎上的中国经验，加上目标国家顾客的原话。代码算数字，Claude 写结论，每句都能点回原文。'],
]

const HOW: [string, string, string, string][] = [
  ['M10 14a4 4 0 0 1 0-6l3-3a4 4 0 0 1 6 6l-1 1M14 10a4 4 0 0 1 0 6l-3 3a4 4 0 0 1-6-6l1-1', '你的商品', '读官网或手填', '有链接就自动读出品牌、商品、价格；没有就手动填。'],
  ['M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21zM12 12.5a3 3 0 1 0 0-6 3 3 0 0 0 0 6z', '选出口国家', '想卖到哪里', '美国、法国、印度……不知道选哪？引擎帮你比一比。'],
  ['M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4', '刘看山去查', '知乎和外网', '知乎上中国卖家的经验，加上当地亚马逊、Reddit、论坛的真实评价。'],
  ['M4 7h10M4 17h6M14 17h6M18 7h2M14 4v6M10 14v6', '核心引擎', '交叉比对', '数字只由代码算；国内的看法和当地的原话一条条对照。'],
  ['M6 3h9l4 4v14H6zM9 12h7M9 16h5', '生成报告', '一整堂出海课', '刘看山讲课，还有路线图、上架文案、合规清单等工具。'],
]

/** les écrans de l'appli (web/public/story) et, pour chaque étape, leur place : [gauche %, haut %, largeur %, inclinaison] */
type Pos = [number, number, number, number] | null
const WINS: [string, string, Pos[]][] = [
  ['company', '企业档案', [[8, 14, 84, -2], [-6, 4, 50, -6], null, null, null]],
  ['map', '选择目标市场', [null, [10, 12, 80, 2], [-4, 2, 52, -5], [0, 6, 62, -4], null]],
  ['voices', '原文出处', [null, null, [18, 10, 76, 2], [36, 30, 62, 3], null]],
  ['vn', '实战演练', [null, null, null, null, [0, 0, 60, -3]]],
  ['roadmap', '出海路线图', [null, null, null, null, [40, 20, 58, 3]]],
  ['chat', '刘看山助手', [null, null, null, null, [12, 52, 50, -1]]],
]
const STEP_WINS = [0, 1, 2, 2, 3]
const win = (src: string, label: string, cls = 'jr-win') =>
  `<figure class="${cls}"><span class="jr-win-bar"><i></i><i></i><i></i><em>${label}</em></span><img src="/story/${src}.jpg" alt="${label}" loading="lazy" decoding="async" draggable="false" /></figure>`

const LINK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 14a4 4 0 0 1 0-6l3-3a4 4 0 0 1 6 6l-1 1M14 10a4 4 0 0 1 0 6l-3 3a4 4 0 0 1-6-6l1-1" /></svg>'
const UPLOAD = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 16V4M7 9l5-5 5 5M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" /></svg>'

/** après « 开始分析 » : ce qui va se passer */
const NEXT = ['确认品牌', '选一个国家', '等 3–8 分钟', '上课']


/** [préfixe, nombre (compté au défilement), suffixe, ligne, petite ligne] */
const ENGINE: [string, number, string, string, string][] = [
  ['', 96, '%', '的结论能追溯到原文', 'Claude Opus 5.5 单独作答只有 47%'],
  ['3–', 8, ' 分钟', '一次完整运行', '知乎部分约 1 分钟就能开始上课'],
  ['≤ ', 3, ' 美元', '一个品牌的全部花费', '所有模型和数据，随时可以取消'],
]

/** un titre découpé caractère par caractère (même entrée que le titre de l'accueil) ; `[…]` = surligné */
function chars(text: string) {
  let i = 0
  return text
    .split(/(\[[^\]]+\]|\n)/)
    .map((part) => {
      if (part === '\n') return '<br />'
      const hot = part.startsWith('[')
      const s = Array.from(hot ? part.slice(1, -1) : part)
        .map((c) => `<span class="ch" style="--i:${i++}">${c}</span>`)
        .join('')
      return hot ? `<mark>${s}</mark>` : s
    })
    .join('')
}

const head = (k: string, title: string, lead = '') =>
  `<header class="jr-head"><p class="jr-k io">${k}</p><h2 class="jr-h io" style="--d:1">${title}</h2>${lead ? `<p class="jr-lead io" style="--d:2">${lead}</p>` : ''}</header>`

/** en tête de page : les trois chiffres qui comptent */
const FACTS: [string, string][] = [
  ['96%', '结论能点回原文'],
  ['3–8 分钟', '一次完整分析'],
  ['≤ 3 美元', '一个品牌的全部花费'],
]

/** le chemin conseillé aux jurys : [ancre, quoi, combien de temps] */
const ROUTE: [string, string, string][] = [
  ['film', '看介绍视频', '1 分钟'],
  ['how', '五步怎么用', '2 分钟'],
  ['case', '打开一个案例', '3 分钟'],
  ['try', '贴链接，现场试', '3–8 分钟'],
  ['engine', '技术和数据', '2 分钟'],
]

/** le repère sur le côté pendant le défilement */
const GUIDE: [string, string][] = [
  ['film', '介绍视频'],
  ['why', '为什么'],
  ['how', '五步怎么用'],
  ['case', '三个案例'],
  ['try', '自己试'],
  ['engine', '核心引擎'],
]

/** 05 · qui fait quoi dans le moteur */
const WHO: [string, string, string][] = [
  ['code', '代码', '采集原文，保留链接和时间；比例、排序、样本量全部由代码计算，AI 不碰数字。'],
  ['haiku', 'Claude Haiku 5.5', '逐条标注：每条评价说的是什么、好评还是差评。'],
  ['sonnet', 'Claude Sonnet 5.5', '知乎上的看法对照当地的真实声音，找出差距；引文逐字核对原文。'],
  ['opus', 'Claude Opus 5.5', '规划当地语言的搜索词；只用收集到的证据写成一堂课，每句挂上出处。'],
]

const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches

function route(already: boolean, open = false) {
  document.documentElement.classList.add('jr-on')
  app.innerHTML = `
  <div class="jr">
    <img class="jr-wave is-tl" src="/scenery/wave-tl.svg" alt="" draggable="false" aria-hidden="true" />
    <a class="jr-brand" href="/" aria-label="ZhihuAtlas 探界">${SITE_LOGO}</a>
    ${githubButton('jr-gh')}

    <section class="jr-hero">
      <div class="jr-scenery" aria-hidden="true">
        <img class="jr-l jr-far" src="/scenery/far.webp" alt="" draggable="false" />
        <img class="jr-l jr-mist is-back" src="/scenery/mist.webp" alt="" draggable="false" />
        <img class="jr-l jr-hills" src="/scenery/hills.webp" alt="" draggable="false" />
        <div class="jr-l jr-peak">
          <img class="jr-summit" src="/scenery/summit.webp" alt="" draggable="false" />
          <div class="jr-liu"><span class="jr-liu-shadow"></span><span class="jr-liu-bob"><img src="/pet-wave/body.webp" alt="" draggable="false" /><img src="/pet-wave/eye-open.webp" alt="" draggable="false" /></span></div>
        </div>
        <img class="jr-l jr-mist is-front" src="/scenery/mist.webp" alt="" draggable="false" />
        <span class="jr-fade"></span>
      </div>

      <div class="jr-hero-txt">
        <p class="jr-k jr-in" style="--d:0">评审专用${open ? ' · 现在不需要邀请码' : ''} · 约 10 分钟</p>
        <h1 class="jr-title" aria-label="欢迎，评审老师。这是知乎探界。">${chars('欢迎，评审老师。\n这是[知乎探界]。')}</h1>
        <p class="jr-lead jr-in" style="--d:6">贴一个官网链接，刘看山去知乎和目标国家的网站听真实的声音；代码算数字，Claude 写成一堂<mark>句句有出处</mark>的出海课。</p>
        <ul class="jr-facts jr-in" style="--d:8">
          ${FACTS.map(([n, t]) => `<li><b>${n}</b><span>${t}</span></li>`).join('')}
        </ul>
        <nav class="jr-route jr-in" style="--d:10" aria-label="评审路线">
          <p>评审路线 · 按顺序看就好，点任意一步直接跳过去</p>
          <ol>${ROUTE.map(([id, t, m], i) => `<li><a href="#${id}"><span class="jr-route-n">${i + 1}</span><b>${t}</b><small>${m}</small></a></li>`).join('')}</ol>
        </nav>
      </div>
      <a class="jr-down jr-in" style="--d:12" href="#film"><span class="jr-mouse" aria-hidden="true"></span><span><b>滚动向下</b><small>五分钟看懂探界</small></span></a>
    </section>

    <section class="jr-sec jr-film" id="film">
      ${head('先看一分钟', '74 秒，看懂<mark>知乎探界</mark>', '从贴一个链接，到一整堂出海课：刘看山带你走一遍。点中间的按钮播放，可以全屏。')}
      <div class="jr-player-wrap io is-pop" style="--d:2"><div class="jr-player"></div></div>
    </section>

    <section class="jr-sec" id="why">
      ${head('01 · 为什么', '出海最难的，是不知道当地人<mark>真正在想什么</mark>')}
      <ul class="jr-why">
        ${WHY.map(([d, t, p], i) => `<li class="jr-card io is-pop${i === 2 ? ' is-hot' : ''}" style="--d:${i + 1}">${ic(d)}<b>${t}</b><p>${p}</p></li>`).join('')}
      </ul>
    </section>

    <section class="jr-how-wrap" id="how" style="--n:${HOW.length}">
      <div class="jr-how-pin">
        <div class="jr-how-side">
          ${head('02 · 怎么用', '五步，<br />从一个链接到<mark>一堂出海课</mark>', '用户只做第一步和第二步，剩下的交给刘看山。往下滚动，或点任意一步，右边就换成那一步的真实画面。')}
          <ol class="jr-how">
            ${HOW.map(([d, who, t, p], i) => `<li class="jr-step io" style="--d:${i + 2}" data-i="${i}">
              <button type="button" class="jr-step-btn">${ic(d)}<span class="jr-step-t"><small>0${i + 1} · ${who}</small><b>${t}</b></span></button>
              <p>${p}</p>
              ${win(WINS[STEP_WINS[i]][0], WINS[STEP_WINS[i]][1], 'jr-win is-inline')}
            </li>`).join('')}
          </ol>
        </div>
        <div class="jr-stage" aria-hidden="true">
          <span class="jr-stage-glow"></span>
          ${WINS.map(([src, label]) => win(src, label)).join('')}
          <span class="jr-stage-step"><b>01</b> / 05</span>
        </div>
      </div>
    </section>

    <div class="jr-cases" id="cases">
      ${CASES_HTML.replace('<p class="kicker">实战案例</p>', '<p class="kicker">03 · 实战案例 · 不用等，马上打开</p>')}
    </div>

    <section class="jr-sec jr-try-sec" id="try">
      ${head('04 · 自己试', '贴一个链接，<mark>现场跑一次</mark>', '选一个你熟悉的中国品牌，把官网或商品页链接贴在下面，点「开始分析」。')}
      <p class="jr-ok io" style="--d:2">${open ? '现在不需要邀请码，所有功能都已打开' : '评委版已开启 · 完整引擎和全部功能'}</p>
      <form class="jr-url io" style="--d:3" autocomplete="off" novalidate>
        <span class="jr-url-ic">${LINK}</span>
        <input class="jr-url-in" type="text" inputmode="url" name="url" autocapitalize="off" spellcheck="false" placeholder="官网或商品链接，例如 joyoung.com" aria-label="品牌官网或商品页链接" />
        <button class="jr-url-go" type="submit">开始分析 ${GO}</button>
      </form>
      <p class="jr-url-err" role="alert"></p>
      <div class="jr-alts io" style="--d:4">
        <a class="jr-nosite" href="/profile.html"><span class="jr-nosite-ic">${UPLOAD}</span><span class="jr-nosite-q">还没有网站？</span><span class="jr-nosite-a">上传资料，照样分析</span><span class="jr-nosite-go">${GO}</span></a>
        <a class="jr-idea" href="/ideas.html?from=jury"><span><small>还没有产品？</small><b>帮我选一个能卖的</b></span>${GO}</a>
      </div>
      <p class="jr-then io" style="--d:5">点「开始分析」之后：${NEXT.map((t) => `<b>${t}</b>`).join('<i>→</i>')}</p>
    </section>

    <section class="jr-sec" id="engine">
      ${head('05 · 核心引擎', '每一句，都能点回<mark>原文</mark>', '数字和判定永远由代码算出；AI 只负责阅读、分类和写作。')}
      <ol class="jr-who">
        ${WHO.map(([k, who, what], i) => `<li class="io is-${k}" style="--d:${i + 1}"><b>${who}</b><p>${what}</p></li>`).join('')}
      </ol>
      <ul class="jr-nums">
        ${ENGINE.map(([a, n, z, t, s], i) => `<li class="io" style="--d:${i + 1}"><b>${a}<span class="jr-count" data-n="${n}">${n}</span>${z}</b><span>${t}</span><small>${s}</small><i class="jr-bar"></i></li>`).join('')}
      </ul>
      <div class="jr-more io">
        <a class="jr-big" href="/engine"><i class="jr-big-bang" aria-hidden="true">!</i><span class="jr-big-t"><small>想知道它是怎么做到的？点这里</small><b>看完整技术报告</b><em>全流程图 · 盲评对比 · 每一步谁在工作</em></span><span class="jr-big-go">${GO}</span></a>
      </div>
    </section>

    <section class="jr-end">
      <h2 class="jr-h io">谢谢你的时间</h2>
      <p class="jr-lead io" style="--d:1">从一个链接开始，到一堂句句有出处的出海课。</p>
      <div class="jr-cta io" style="--d:2">
        <a class="jr-btn is-dark" href="#case">看三个案例 ${GO}</a>
        <a class="jr-btn" href="#try">贴链接，现场试一次</a>
      </div>
      <p class="jy-foot io" style="--d:3">评审专用页面 · 请勿外传 · <a href="/terms">用户协议</a> · <a href="/privacy">隐私政策</a>${already ? ' · <button type="button" class="jr-out">退出评委版</button>' : ''}</p>
    </section>
    <nav class="jr-guide" aria-label="页面目录">
      ${GUIDE.map(([id, t]) => `<a href="#${id}" data-id="${id}"><span>${t}</span><i></i></a>`).join('')}
    </nav>
    <img class="jr-wave is-br" src="/scenery/wave-tl.svg" alt="" draggable="false" aria-hidden="true" />
  </div>`

  const jr = app.querySelector<HTMLElement>('.jr')!
  app.querySelectorAll('.jr-out').forEach((b) => b.addEventListener('click', () => void exitJury()))
  mountIntroInline(app.querySelector<HTMLElement>('.jr-player')!)
  // un juré qui ouvre un des 3 cas (clic ou talon déchiré) : d'abord la connexion Zhihu (OAuth), puis le cours
  mountCases(app, (href) => {
    const u = new URL(href, location.href)
    const to = u.pathname + u.search + u.hash
    void requireZhihu(to).then((ok) => {
      if (ok) location.href = to
    })
  })
  // l'entrée du premier écran, une fois les images du décor prêtes (ou au plus tard après 1,2 s)
  const imgs = [...app.querySelectorAll<HTMLImageElement>('.jr-scenery img, .jr-wave.is-tl')]
  let ready = false
  const go = () => !ready && (ready = true) && requestAnimationFrame(() => jr.classList.add('is-ready'))
  Promise.all(imgs.map((im) => (im.complete ? 0 : new Promise((r) => im.addEventListener('load', r, { once: true }))))).then(go)
  window.setTimeout(go, 1200)

  // arrivée des blocs ; les chiffres du moteur comptent jusqu'à leur valeur
  const io = new IntersectionObserver(
    (entries) =>
      entries.forEach((e) => {
        if (!e.isIntersecting) return
        e.target.classList.add('in')
        io.unobserve(e.target)
        e.target.querySelectorAll<HTMLElement>('.jr-count').forEach(count)
      }),
    { rootMargin: '0px 0px -12% 0px' },
  )
  app.querySelectorAll('.io').forEach((el) => io.observe(el))
  // le coin de papier du bas se dévoile quand on arrive à la fin
  const end = new IntersectionObserver(([e]) => e.isIntersecting && jr.classList.add('is-end'), { threshold: 0.3 })
  end.observe(app.querySelector('.jr-end')!)

  mountUrl(app.querySelector<HTMLFormElement>('.jr-url')!)
  mountGithub(app)
  mountHow(app.querySelector<HTMLElement>('.jr-how-wrap')!)
  mountGuide(app.querySelector<HTMLElement>('.jr-guide')!, app.querySelector<HTMLElement>('.jr-hero')!)
  mountDepth(app.querySelector<HTMLElement>('.jr-hero')!)

  // les liens internes : un défilement doux
  app.querySelectorAll<HTMLAnchorElement>('a[href^="#"]').forEach((a) =>
    a.addEventListener('click', (e) => {
      const el = document.getElementById(a.getAttribute('href')!.slice(1))
      if (!el) return
      e.preventDefault()
      window.scrollTo({ top: el.getBoundingClientRect().top + scrollY - 20, behavior: 'smooth' })
    }),
  )
}

/** le champ du lien : comme sur l'accueil (vérifié, puis « est-ce votre entreprise ? » ; connexion Zhihu d'abord si
 *  besoin). Le jury garde son cookie : le vrai moteur tourne pour lui. */
function mountUrl(f: HTMLFormElement) {
  const input = f.querySelector<HTMLInputElement>('.jr-url-in')!
  const err = f.nextElementSibling as HTMLElement
  const say = (t: string) => {
    err.textContent = t
    f.classList.toggle('is-bad', !!t)
    if (t) input.focus()
  }
  input.addEventListener('input', () => say(''))
  f.addEventListener('submit', async (e) => {
    e.preventDefault()
    if (!input.value.trim()) return say('先贴一个链接：品牌官网、店铺或商品页都可以。')
    const url = normalizeUrl(input.value)
    if (!url) return say('这个链接好像不完整，例如：www.joyoung.com')
    const next = `/review.html?url=${encodeURIComponent(url)}`
    if (await requireZhihu(next)) location.href = next
  })
}

/** le repère sur le côté : il apparaît après le premier écran et suit la rubrique en cours */
function mountGuide(guide: HTMLElement, hero: HTMLElement) {
  const links = [...guide.querySelectorAll<HTMLAnchorElement>('a')]
  const secs = links.map((a) => document.getElementById(a.dataset.id!))
  let raf = 0
  const tick = () => {
    raf = 0
    guide.classList.toggle('is-on', scrollY > hero.offsetHeight * 0.6)
    const mid = innerHeight * 0.45
    let on = 0
    secs.forEach((s, i) => s && s.getBoundingClientRect().top < mid && (on = i))
    links.forEach((a, i) => a.classList.toggle('is-on', i === on))
  }
  addEventListener('scroll', () => (raf ||= requestAnimationFrame(tick)), { passive: true })
  tick()
}

function count(el: HTMLElement) {
  const n = Number(el.dataset.n)
  if (reduce) return
  const t0 = performance.now()
  const step = (t: number) => {
    const k = Math.min(1, (t - t0) / 1400)
    el.textContent = String(Math.round(n * (1 - Math.pow(1 - k, 3))))
    if (k < 1) requestAnimationFrame(step)
  }
  requestAnimationFrame(step)
}

/** l'accueil part en profondeur au défilement : le texte monte, le personnage et les montagnes à des vitesses
 *  différentes (--s : 0 → 1 sur la hauteur de l'écran) */
function mountDepth(hero: HTMLElement) {
  if (reduce) return
  let raf = 0
  const set = () => {
    raf = 0
    const s = Math.min(1, Math.max(0, scrollY / Math.max(1, hero.offsetHeight)))
    hero.style.setProperty('--s', s.toFixed(4))
  }
  addEventListener('scroll', () => (raf ||= requestAnimationFrame(set)), { passive: true })
  set()
}

/** 02 · les 5 étapes. Grand écran : la rubrique reste en place, le défilement fait avancer les étapes et les écrans
 *  de l'appli glissent à leur place. Petit écran : une colonne, chaque étape avec son écran. */
function mountHow(wrap: HTMLElement) {
  const steps = [...wrap.querySelectorAll<HTMLElement>('.jr-step')]
  const wins = [...wrap.querySelectorAll<HTMLElement>('.jr-stage .jr-win')]
  const label = wrap.querySelector<HTMLElement>('.jr-stage-step b')!
  const big = matchMedia('(min-width: 1101px) and (min-height: 600px)')
  let cur = -1
  const show = (i: number) => {
    if (i === cur) return
    cur = i
    steps.forEach((s, k) => {
      s.classList.toggle('is-on', k === i)
      s.classList.toggle('is-done', k < i)
    })
    label.textContent = `0${i + 1}`
    wins.forEach((w, k) => {
      const p = WINS[k][2][i]
      w.classList.toggle('is-on', !!p)
      if (p) {
        w.style.left = `${p[0]}%`
        w.style.top = `${p[1]}%`
        w.style.width = `${p[2]}%`
        w.style.setProperty('--r', `${p[3]}deg`)
        w.style.zIndex = String(10 + k)
      }
    })
  }
  const range = () => {
    const top = wrap.getBoundingClientRect().top + scrollY
    return [top, wrap.offsetHeight - innerHeight] as const
  }
  let raf = 0
  const tick = () => {
    raf = 0
    if (!big.matches) return
    const [top, len] = range()
    const p = Math.min(0.9999, Math.max(0, (scrollY - top) / Math.max(1, len)))
    wrap.style.setProperty('--p', p.toFixed(4))
    show(Math.floor(p * steps.length))
  }
  addEventListener('scroll', () => (raf ||= requestAnimationFrame(tick)), { passive: true })
  addEventListener('resize', tick)
  show(0)
  tick()
  // un clic sur une étape : on défile jusqu'à elle
  steps.forEach((s, i) =>
    s.querySelector('button')!.addEventListener('click', () => {
      if (!big.matches) return
      const [top, len] = range()
      window.scrollTo({ top: top + ((i + 0.5) / steps.length) * len, behavior: 'smooth' })
    }),
  )
}

function welcome(already: boolean) {
  // une adresse précise demandée (?next=…) : on y va directement ; sinon, le parcours conseillé
  if (next !== '/' && !already) {
    frame(`<p class="jy-k">评委版</p><h1>欢迎，评审老师</h1><p class="jy-p">完整版已经为你打开。</p><a class="jy-go" href="${esc(next)}">进入网站 <span aria-hidden="true">→</span></a>`)
    window.setTimeout(() => location.assign(next), 1600)
    return
  }
  route(already)
}

function form(err = '') {
  frame(`
    <p class="jy-k">评委入口</p>
    <h1>输入邀请码</h1>
    <p class="jy-p">进入完整版：真实分析引擎、微信助手、国家比较和知乎收藏。</p>
    <form class="jy-form" autocomplete="off">
      <input class="jy-in" name="code" type="password" placeholder="邀请码" aria-label="邀请码" required />
      <button type="submit" class="jy-go">进入评委版 <span aria-hidden="true">→</span></button>
    </form>
    <p class="jy-err" role="alert">${esc(err)}</p>`)
  const f = app.querySelector<HTMLFormElement>('.jy-form')!
  const input = f.querySelector<HTMLInputElement>('.jy-in')!
  input.focus()
  f.addEventListener('submit', (e) => {
    e.preventDefault()
    if (input.value.trim()) void enter(input.value.trim())
  })
}

async function enter(c: string) {
  frame(`<p class="jy-k">评委入口</p><h1>正在进入评委版…</h1><span class="jy-spin" aria-hidden="true"></span>`)
  try {
    const r = await fetch('/api/access', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code: c }) })
    if (r.ok) return welcome(false)
    const j = (await r.json().catch(() => null)) as { error?: string } | null
    form(j?.error ?? (r.status === 429 ? '试得太多了，请稍后再试' : '邀请码不对，请再检查一下'))
  } catch {
    form('连不上服务器，请稍后再试')
  }
}

void (async () => {
  const a = await getAccess()
  if (!a.lite) {
    // pas de version publique (développement) : tout est déjà ouvert
    return route(false, true)
  }
  if (a.jury) return welcome(true)
  if (code) return enter(code)
  form()
})()
