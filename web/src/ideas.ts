// Parcours « 还没有生意？ » : pour ceux qui n'ont ni business, ni site, ni produit.
// 1. se connecter avec Zhihu (pour la démo : bouton simulé)
// 2. dire dans quelle niche on aimerait se lancer (totalement facultatif)
// 3. un cours des bases dans la salle de classe de Liu ; pendant ce temps, son « agent de recherche
//    de niche » se crée à partir de son profil Zhihu
// 4. brancher cet agent (WeChat) : il explore Zhihu et envoie un message quand il voit
//    quelque chose de rentable qui le concerne
// 5. les trouvailles du 商机助手 s'affichent aussi ici (商机雷达, sans WeChat) : « 用这个做生意 » ouvre la fiche
//    entreprise pré-remplie, puis c'est le parcours normal (carte, comparatif des pays, studio). Voir idea-pick.ts.
// Pas de feuille de route ici, et pas de liste d'idées toutes faites.

import './sync'
import './home.css'
// le tableau du cours (.bd) et la salle de classe sont dessinés par les styles du studio
import './studio.css'
import './ideas.css'
import type { IdeasRequest } from '../../shared/types'
import { BASICS, INTERESTS, pickSamples } from './ideas-data'
import { openClassroom } from './classroom'
import { renderBoard } from './board'
import { costumeOf, mountCostume } from './costume'
import { marketById } from './markets'
import { getAccess, lockEl } from './access'
import { prepareLesson, type Lesson } from './lesson'
import { typeOut } from './typewriter'
import { klack, tick } from './sound'
import { LOGO } from './logo'
import { goLinkZhihu, zhihuMe, zhihuReturn } from './zhihu'
import { KIND_TEXT, fetchFinds, loadFinds, nicheKey, pickFromFind, startWith, type Find } from './idea-pick'
// version française pour l'équipe (développement seulement)
if (import.meta.env.DEV) void import('./devlang')

const app = document.querySelector<HTMLDivElement>('#app')!
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
const svg = (body: string, size = 20) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`
const I = {
  arrow: svg('<path d="M5 12h14M13 6l6 6-6 6"/>', 18),
  back: svg('<path d="M19 12H5M11 6l-6 6 6 6"/>', 18),
  check: svg('<path d="m5 12 5 5 9-10"/>', 16),
  star: svg('<path d="m12 3.5 2.6 5.3 5.9.9-4.25 4.1 1 5.8L12 16.9l-5.25 2.7 1-5.8L3.5 9.7l5.9-.9z"/>', 16),
  trash: svg('<path d="M4 7h16M9 7V4h6v3M6.5 7l1 13h9l1-13M10 11v5M14 11v5"/>', 16),
  x: svg('<path d="M6 6l12 12M18 6 6 18"/>', 16),
  play: svg('<path d="M8 5v14l11-7z" fill="currentColor" stroke="none"/>', 22),
  book: svg('<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M4 21V5"/>', 18),
  radar: svg('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>', 18),
  wechat: svg('<path d="M9.5 4C5.4 4 2 6.8 2 10.2c0 1.9 1 3.6 2.7 4.8L4 17.5l2.8-1.4c.8.2 1.7.4 2.7.4h.6a5.6 5.6 0 0 1-.2-1.5c0-3.4 3.3-6.1 7.3-6.1h.6C17 6 13.6 4 9.5 4Z"/><path d="M22 15c0-2.8-2.7-5-6-5s-6 2.2-6 5 2.7 5 6 5c.7 0 1.4-.1 2-.3l2.2 1.1-.6-2A4.8 4.8 0 0 0 22 15Z"/>', 18),
}

/* ---------- ce qu'on retient (sur cet appareil) ---------- */

interface State {
  step: number
  loggedIn: boolean
  interests: string[]
  about: string
  freq: string
  saved: boolean
  /** la plus loin des étapes atteintes : on peut revenir au cours puis retourner au 商机助手 */
  max?: number
}
const KEY = 'ideas-flow'
const state: State = { step: 0, loggedIn: false, interests: [], about: '', freq: '每周', saved: false }
try {
  Object.assign(state, JSON.parse(localStorage.getItem(KEY) ?? '{}'))
} catch {
  // rien de gardé
}
const save = () => {
  try {
    localStorage.setItem(KEY, JSON.stringify(state))
  } catch {
    // stockage bloqué
  }
}

const STEPS = ['登录知乎', '你的方向', '生意入门课', '商机助手', '商机雷达']
const FREQS = ['每天', '每周', '有新机会时']


// même cadre que le tableau de bord du studio : les 4 étapes dans la barre de gauche, l'étape en cours à droite
const LOCK = svg('<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>', 14)
app.innerHTML = `
  <div class="studio ideas">
    <aside class="st-side">
      <a class="st-brand" href="/">${LOGO}</a>
      <div class="st-project">
        <span class="st-project-logo">知</span>
        <div><b>还没有生意？</b><small>用知乎找到第一个好点子</small></div>
      </div>
      <button type="button" class="st-menu-btn" aria-label="菜单"><i></i><i></i><i></i></button>
      <div class="st-drawer">
        <nav class="st-nav">
          <p class="st-nav-h">四步找到第一个生意</p>
          ${STEPS.map((s, i) => `<a href="#" data-i="${i}"><i>${i + 1}</i><span>${s}</span><em class="st-badge is-done">已完成</em><span class="st-lock">${LOCK}</span></a>${i === 2 ? '<div class="st-nav-sub id-sub" hidden></div>' : ''}${i === 4 ? '<div class="st-nav-sub id-sub id-rsub" hidden></div>' : ''}`).join('')}
        </nav>
        <a class="st-back" href="/">${I.back}<span>回到首页</span></a>
        <div class="id-me" hidden><span class="id-me-ava"></span><div><b></b><small>知乎账号 · 已连接</small></div></div>
      </div>
    </aside>
    <main class="st-main">
      <div class="st-top"><p class="st-crumb"><span>还没有生意？</span><i>›</i><b class="id-crumb"></b></p></div>
      <section class="id-card" aria-live="polite"></section>
    </main>
  </div>`

const card = app.querySelector<HTMLElement>('.id-card')!
const side = app.querySelector<HTMLElement>('.st-side')!

function paintSteps() {
  app.querySelectorAll<HTMLAnchorElement>('.st-nav > a').forEach((a, i) => {
    const max = Math.max(state.step, state.max ?? 0)
    const done = i !== state.step && i <= max && (i < state.step || i < max)
    a.classList.toggle('is-done', done && i < 4)
    // seul le cours (étape 3) se rouvre ; la connexion et la niche restent faites ; le 商机助手 déjà atteint reste ouvert
    a.classList.toggle('is-fixed', done && i < 2)
    a.classList.toggle('is-on', i === state.step)
    a.classList.toggle('is-locked', i > max)
    if (done && i < 4) a.querySelector('i')!.innerHTML = I.check
    else a.querySelector('i')!.textContent = String(i < 4 || JURY ? i + 1 : i)
    a.toggleAttribute('aria-current', i === state.step)
  })
  app.querySelector('.id-crumb')!.textContent = STEPS[state.step]
}
// barre de gauche : une étape déjà faite se rouvre d'un clic ; téléphone : le menu s'ouvre et se ferme
app.querySelectorAll<HTMLAnchorElement>('.st-nav > a').forEach((a, i) =>
  a.addEventListener('click', (e) => {
    e.preventDefault()
    side.classList.remove('is-open')
    // 商机雷达 : toujours la page des nouvelles idées (même depuis 已收藏 ou 回收站)
    if (i === 4 && state.step === 4 && rview !== 'new') {
      rview = 'new'
      go(4)
    } else if (i !== state.step && i >= 2 && i <= Math.max(state.step, state.max ?? 0)) {
      if (i === 4) rview = 'new'
      go(i)
    }
  }),
)
// en bas de la barre : le pseudo et la photo du compte Zhihu relié
void zhihuMe().then((me) => {
  if (!me.linked || !me.user) return
  const box = side.querySelector<HTMLElement>('.id-me')!
  box.querySelector('b')!.textContent = me.user.name.replace(/（模拟）$/, '')
  const ava = box.querySelector<HTMLElement>('.id-me-ava')!
  if (me.user.avatar) {
    const img = new Image()
    img.alt = ''
    img.referrerPolicy = 'no-referrer'
    img.onload = () => ava.replaceChildren(img)
    img.src = me.user.avatar
  }
  ava.textContent = me.user.name.trim().charAt(0) || '知'
  box.hidden = false
})
side.querySelector('.st-menu-btn')!.addEventListener('click', () => side.classList.toggle('is-open'))

// changement d'étape : l'étape en cours s'efface (0,25 s), puis la suivante entre
let leaving = 0
function go(step: number) {
  state.step = Math.max(0, Math.min(STEPS.length - 1, step))
  state.max = Math.max(state.max ?? 0, state.step)
  save()
  window.clearTimeout(leaving)
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
  card.classList.add('is-out')
  leaving = window.setTimeout(() => {
    card.classList.remove('is-out')
    render()
    window.scrollTo({ top: 0 })
  }, reduce ? 0 : 260)
}

function render() {
  state.max = Math.max(state.max ?? 0, state.step)
  paintSteps()
  // étapes 1 et 2 : pages seules, plein écran ; le tableau de bord commence à l'étape 3
  app.querySelector('.ideas')!.classList.toggle('is-intro', state.step <= 1)
  card.classList.remove('is-in')
  void card.offsetWidth
  card.classList.add('is-in')
  card.dataset.step = String(state.step)
  ;[stepLogin, stepNiche, stepCourse, stepAgent, stepRadar][state.step]()
  // cours déjà chargé : ses chapitres restent dans la barre de gauche aux étapes suivantes
  if (state.step >= 2) void loadBasics().then(showChapters)
  paintRadarSub()
}

const nav = (back: boolean, next: string, disabled = false) => `
  <div class="id-nav">
    ${back ? `<button type="button" class="id-back">${I.back}<span>上一步</span></button>` : '<span></span>'}
    <button type="button" class="id-next"${disabled ? ' disabled' : ''}><span>${next}</span>${I.arrow}</button>
  </div>`
const onNav = (next: () => void) => {
  card.querySelector('.id-back')?.addEventListener('click', () => go(state.step - 1))
  card.querySelector('.id-next')?.addEventListener('click', () => {
    klack(0)
    next()
  })
}

/* ---------- 1. connexion Zhihu : page seule, plein écran (le tableau de bord commence à l'étape 2) ---------- */

// retour de la page « 授权 » de Zhihu : « zhihu=linked » → on passe à l'étape 2 ; « zhihu=error » → on le dit ici
const zhihuBack = zhihuReturn()
if (zhihuBack === 'linked') {
  state.loggedIn = true
  state.step = Math.max(state.step, 1)
  save()
}

/** en haut des pages plein écran : le logo à gauche, « retour » à droite */
const introBar = (back: string) => `
  <div class="id-intro-bar">
    <a class="id-intro-brand" href="/" aria-label="ZhihuAtlas 探界">${LOGO}</a>
    <button type="button" class="id-intro-back">${I.back}<span>${back}</span></button>
  </div>`
/** « retour » : vers l'étape `to`, ou l'accueil (-1) */
const bindIntroBar = (to: number) =>
  card.querySelector('.id-intro-back')?.addEventListener('click', () => {
    klack(0)
    if (to < 0) location.href = '/'
    else go(to)
  })

function stepLogin() {
  card.innerHTML = `
    ${introBar('返回首页')}
    <div class="id-hero">
      <span class="id-zh-logo">知</span>
      <h1>用知乎，找到你的<br />第一个生意点子</h1>
      <p>知乎上每天都有人说<span class="id-nw">「求推荐」「为什么没有」</span>，刘看山帮你把这些需求变成生意。</p>
      <button type="button" class="id-login">
        <span class="id-login-ic">知</span><span class="id-login-t">用知乎账号登录</span><i class="id-spin" aria-hidden="true"></i>
      </button>
      <p class="id-login-err"${zhihuBack === 'error' ? '' : ' hidden'}>知乎没有完成授权，再试一次吧。</p>
      <ul class="id-perks">
        <li><b>0 准备</b><span>不用网站，不用产品</span></li>
        <li><b>1 分钟</b><span>一节生意入门课</span></li>
        <li><b>商机助手</b><span>替你盯着知乎找机会</span></li>
      </ul>
    </div>`
  const btn = card.querySelector<HTMLButtonElement>('.id-login')!
  btn.addEventListener('click', async () => {
    klack(0)
    // on demande toujours au serveur (l'ancienne connexion simulée ne compte plus)
    btn.classList.add('is-busy')
    btn.disabled = true
    // déjà relié (cookie de session) : pas besoin de repasser par Zhihu
    const me = await zhihuMe()
    if (me.linked) {
      state.loggedIn = true
      save()
      return go(1)
    }
    // la vraie page « 授权 » de Zhihu (ou le faux Zhihu tant que les clés du concours manquent) ; retour ici
    goLinkZhihu('/ideas.html')
  })
  bindIntroBar(-1)
}

/* ---------- 2. la niche (totalement facultatif) ---------- */

const hasNiche = () => state.interests.length > 0 || state.about.trim() !== ''
const nicheText = () => [...state.interests, state.about.trim()].filter(Boolean).join('、')

/** les 10 niches en cartes : couleur, icône, quelques exemples de produits */
const NICHE: Record<string, { c: string; ico: string; ex: string }> = {
  家居收纳: { c: '#2f7cf6', ex: '收纳盒 · 衣柜整理 · 小户型', ico: '<path d="M3 8h18v12H3z"/><path d="M3 8l2-4h14l2 4M9 12h6"/>' },
  宠物: { c: '#f08a24', ex: '猫砂盆 · 宠物零食 · 牵引绳', ico: '<circle cx="6" cy="9" r="2"/><circle cx="10" cy="5.5" r="2"/><circle cx="14" cy="5.5" r="2"/><circle cx="18" cy="9" r="2"/><path d="M12 11c-3 0-6 4.5-6 7a2.5 2.5 0 0 0 3.5 2.2c1.6-.7 3.4-.7 5 0A2.5 2.5 0 0 0 18 18c0-2.5-3-7-6-7Z"/>' },
  美妆护肤: { c: '#e8558f', ex: '防晒 · 面膜 · 化妆刷', ico: '<path d="M9 21h6V11H9z"/><path d="M10 11V6l4-3v8"/>' },
  母婴: { c: '#ef7a6a', ex: '婴儿车 · 辅食 · 安抚玩具', ico: '<path d="M9 3h6M10 3v3a4 4 0 0 0-2 3.5V19a2 2 0 0 0 2 2h4a2 2 0 0 0 2-2V9.5A4 4 0 0 0 14 6V3"/><path d="M8 13h8"/>' },
  数码配件: { c: '#4f5bd5', ex: '手机壳 · 充电器 · 耳机', ico: '<path d="M4 15v-3a8 8 0 0 1 16 0v3"/><rect x="3" y="14" width="4" height="7" rx="1.5"/><rect x="17" y="14" width="4" height="7" rx="1.5"/>' },
  户外运动: { c: '#1f9d63', ex: '露营 · 骑行 · 登山', ico: '<path d="M2 20 9.5 6l4 7 2-3L22 20Z"/><path d="M9.5 6 12 2"/>' },
  食品饮料: { c: '#c9772a', ex: '茶叶 · 零食 · 咖啡', ico: '<path d="M4 8h13v5a6 6 0 0 1-6 6h-1a6 6 0 0 1-6-6Z"/><path d="M17 10h1.5a2.5 2.5 0 0 1 0 5H17M8 2v3M12 2v3"/>' },
  服饰箱包: { c: '#8a5cf6', ex: '汉服 · 帆布包 · 围巾', ico: '<path d="M5 8h14l-1 13H6Z"/><path d="M9 10V6a3 3 0 0 1 6 0v4"/>' },
  手工文创: { c: '#d9a21b', ex: '手账 · 陶瓷 · 刺绣', ico: '<path d="M4 20c4 0 5-3 5-5a3 3 0 0 0-3-3c-2 0-3 2-3 4v4Z"/><path d="m9 13 10-10 2 2-10 10"/>' },
  健康养生: { c: '#16a3a3', ex: '养生茶 · 按摩 · 艾灸', ico: '<path d="M5 21c0-8 5-14 15-16-1 10-6 15-14 15"/><path d="M5 21 14 12"/>' },
}

function stepNiche() {
  if (state.interests.length > 1) state.interests = state.interests.slice(0, 1)
  let at = Math.max(0, INTERESTS.indexOf(state.interests[0] ?? ''))
  card.innerHTML = `
    ${introBar('上一步')}
    <div class="nc">
      <div class="id-title">
        <h2>你想在哪个方向做点什么？</h2>
        <p>左右滑动，点一下就选中，只选一个。没想好也没关系，直接跳过。</p>
      </div>
      <div class="nc-stage" tabindex="0" role="listbox" aria-label="选择方向">
        <div class="nc-track">${INTERESTS.map(
          (v, i) => `
          <button type="button" class="nc-item" data-i="${i}" role="option" style="--c:${NICHE[v]?.c ?? '#2f7cf6'};--k:${i}">
            <span class="nc-tile">${svg(NICHE[v]?.ico ?? '', 64)}<i class="nc-check">${I.check}</i></span>
          </button>`,
        ).join('')}</div>
        <button type="button" class="nc-arrow is-prev" aria-label="上一个">${svg('<path d="m15 5-7 7 7 7"/>', 22)}</button>
        <button type="button" class="nc-arrow is-next" aria-label="下一个">${svg('<path d="m9 5 7 7-7 7"/>', 22)}</button>
      </div>
      <div class="nc-info"><b class="nc-name"></b><small class="nc-ex"></small></div>
      <div class="nc-dots">${INTERESTS.map((_, i) => `<button type="button" data-i="${i}" aria-label="第 ${i + 1} 个"></button>`).join('')}</div>
      <p class="nc-sum"></p>
      <label class="nc-own">
        <span>或者用一句话说说</span>
        <input type="text" maxlength="120" placeholder="例如：我养猫，想做和猫有关的东西" value="${esc(state.about)}" />
      </label>
      <div class="nc-go">
        <button type="button" class="id-next"><span></span>${I.arrow}</button>
      </div>
    </div>`
  const stage = card.querySelector<HTMLElement>('.nc-stage')!
  const track = card.querySelector<HTMLElement>('.nc-track')!
  const items = [...card.querySelectorAll<HTMLButtonElement>('.nc-item')]
  const dots = [...card.querySelectorAll<HTMLButtonElement>('.nc-dots button')]
  const sum = card.querySelector<HTMLElement>('.nc-sum')!
  const nextLabel = card.querySelector<HTMLElement>('.id-next span')!
  const draw = () => {
    items.forEach((el, i) => {
      const x = i - at
      el.style.setProperty('--x', String(x))
      el.style.setProperty('--a', String(Math.abs(x)))
      el.classList.toggle('is-center', x === 0)
      const on = state.interests.includes(INTERESTS[i])
      el.classList.toggle('is-on', on)
      el.setAttribute('aria-selected', String(on))
      el.tabIndex = -1
    })
    dots.forEach((d, i) => {
      d.classList.toggle('is-at', i === at)
      d.classList.toggle('is-on', state.interests.includes(INTERESTS[i]))
    })
    card.querySelector<HTMLElement>('.is-prev')!.hidden = at === 0
    card.querySelector<HTMLElement>('.is-next')!.hidden = at === INTERESTS.length - 1
    const v = INTERESTS[at]
    card.querySelector('.nc-name')!.textContent = v
    card.querySelector('.nc-ex')!.textContent = NICHE[v]?.ex ?? ''
    sum.innerHTML = state.interests.length ? `已选 <b>${esc(state.interests[0])}</b>` : '点一下中间的方向即可选择（只选 1 个）'
    sum.classList.toggle('is-some', state.interests.length > 0)
    sum.classList.remove('is-err')
    nextLabel.textContent = hasNiche() ? '下一步' : '跳过，直接开始'
  }
  const move = (i: number) => {
    const n = Math.max(0, Math.min(INTERESTS.length - 1, i))
    if (n !== at) tick()
    at = n
    draw()
  }
  // l'élément secoué de gauche à droite (on relance l'animation à chaque fois)
  const shake = (el: Element) => {
    el.classList.remove('is-shake')
    void (el as HTMLElement).offsetWidth
    el.classList.add('is-shake')
  }
  const toggle = (i: number) => {
    const v = INTERESTS[i]
    const el = items[i]
    // un seul domaine : déjà un autre de choisi → refus (la tuile, le message et le bouton bleu tremblent)
    if (!state.interests.includes(v) && state.interests.length) {
      draw()
      sum.innerHTML = `只能选 1 个方向，先在「${esc(state.interests[0])}」上点一下取消`
      sum.classList.add('is-err')
      shake(sum)
      shake(el)
      shake(card.querySelector('.nc-go .id-next')!)
      return
    }
    state.interests = state.interests.includes(v) ? [] : [v]
    save()
    klack(0)
    el.classList.remove('is-pop')
    void el.offsetWidth
    if (state.interests.includes(v)) el.classList.add('is-pop')
    draw()
  }
  // un clic sur la carte du milieu la choisit ; sur une voisine, il l'amène au milieu
  items.forEach((el, i) => el.addEventListener('click', () => (i === at ? toggle(i) : move(i))))
  dots.forEach((d, i) => d.addEventListener('click', () => move(i)))
  card.querySelector('.is-prev')!.addEventListener('click', () => move(at - 1))
  card.querySelector('.is-next')!.addEventListener('click', () => move(at + 1))
  stage.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') move(at - 1)
    else if (e.key === 'ArrowRight') move(at + 1)
    else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      toggle(at)
    }
  })
  // glisser du doigt ou de la souris : les cartes suivent, puis on s'arrête sur la plus proche
  let x0: number | null = null
  let dragged = 0
  stage.addEventListener('pointerdown', (e) => {
    if ((e.target as HTMLElement).closest('.nc-arrow') || e.button > 0) return
    x0 = e.clientX
    dragged = 0
  })
  const onMove = (e: PointerEvent) => {
    if (x0 === null || !stage.isConnected) return
    dragged = e.clientX - x0
    if (Math.abs(dragged) > 6) {
      stage.classList.add('is-dragging')
      const edge = (dragged > 0 && at === 0) || (dragged < 0 && at === INTERESTS.length - 1)
      track.style.setProperty('--drag', `${edge ? dragged / 3 : dragged}px`)
    }
  }
  const onUp = () => {
    if (x0 === null) return
    x0 = null
    stage.classList.remove('is-dragging')
    track.style.setProperty('--drag', '0px')
    const step = (items[at]?.offsetWidth ?? 260) * 0.8
    const n = Math.round(-dragged / step)
    if (n) move(at + n)
  }
  window.addEventListener('pointermove', onMove)
  window.addEventListener('pointerup', onUp)
  window.addEventListener('pointercancel', onUp)
  // après un glissé, le clic qui suit ne choisit rien
  stage.addEventListener(
    'click',
    (e) => {
      if (Math.abs(dragged) > 6) {
        e.stopPropagation()
        e.preventDefault()
        dragged = 0
      }
    },
    true,
  )
  // deux doigts sur le trackpad : un geste = une carte
  let wAcc = 0
  let wDone = false
  let wTimer = 0
  stage.addEventListener(
    'wheel',
    (e) => {
      if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return
      e.preventDefault()
      wAcc += e.deltaX
      window.clearTimeout(wTimer)
      wTimer = window.setTimeout(() => ((wAcc = 0), (wDone = false)), 220)
      if (!wDone && Math.abs(wAcc) > 30) {
        wDone = true
        move(at + Math.sign(wAcc))
      }
    },
    { passive: false },
  )
  const own = card.querySelector<HTMLInputElement>('.nc-own input')!
  own.addEventListener('input', () => {
    state.about = own.value
    save()
    draw()
  })
  card.querySelector('.id-next')!.addEventListener('click', () => {
    klack(0)
    window.removeEventListener('pointermove', onMove)
    window.removeEventListener('pointerup', onUp)
    window.removeEventListener('pointercancel', onUp)
    go(2)
  })
  bindIntroBar(0)
  draw()
}

const request = (): IdeasRequest => ({ interests: state.interests, about: state.about.trim() || undefined })

/* ---------- 3. le cours des bases (et l'agent qui se crée pendant ce temps) ---------- */

let basics: Promise<Lesson> | null = null
const loadBasics = () =>
  (basics ??= fetch('/api/basics', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(request()) })
    .then((r) => (r.ok ? (r.json() as Promise<{ lesson: Lesson }>) : Promise.reject()))
    .then((j) => prepareLesson(j.lesson))
    .catch(() => BASICS))

// la même tenue que l'accueil (béret, marinière), mais la version « en cours » : un feutre à la main pour
// écrire au tableau, sans l'ordinateur (la tenue des villes chinoises n'a pas d'image : on aurait l'ordinateur)
const costume = costumeOf(marketById('fr')!)
let courseSeen = false

function stepCourse() {
  card.innerHTML = `
    <div class="id-title">
      <h2>生意入门课</h2>
      <p>刘看山用 1 分钟讲讲做生意最基本的道理：不讲数字，只讲思路。</p>
    </div>
    <div class="id-making">
      <div class="id-typing" aria-hidden="true">
        <span class="id-bubble"><i></i><i></i><i></i></span>
        <img src="/pet/laptop.webp" alt="" draggable="false" />
      </div>
      <p class="id-making-t">刘看山正在准备你的课程…</p>
      <div class="id-load" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><span class="id-load-bar"><i></i></span><b>0%</b></div>
    </div>
    <button type="button" class="id-enter" hidden>
      <span class="id-enter-board"></span>
      <span class="id-enter-pet"></span>
      <span class="id-enter-cta"><span class="id-enter-pill"><i>${I.play}</i><b>进入课堂</b><small>约 1 分钟 · 可随时提问</small></span></span>
    </button>
    <p class="id-next-hint"><i>${I.radar}</i><span>${hasNiche() ? `下一步，商机助手会围绕「${esc(nicheText())}」在知乎上找机会。` : '下一步，商机助手会在知乎上替你找机会。'}</span></p>
    ${nav(true, JURY ? '接上我的商机助手' : '打开商机雷达')}`
  const ring = card.querySelector<HTMLElement>('.id-load')!
  const making = card.querySelector<HTMLElement>('.id-making')!
  const enter = card.querySelector<HTMLButtonElement>('.id-enter')!
  const t0 = performance.now()
  // une courte préparation (le vrai cours arrive du serveur, sinon celui écrit à la main)
  const dur = courseSeen ? 0 : 2600
  void loadBasics().then((lesson) => {
    showChapters(lesson)
    const frame = (now: number) => {
      if (!card.contains(ring)) return
      const p = dur ? Math.min(1, (now - t0) / dur) : 1
      const n = Math.round(p * 100)
      ring.querySelector<HTMLElement>('.id-load-bar i')!.style.width = `${n}%`
      ring.querySelector('b')!.textContent = `${n}%`
      ring.setAttribute('aria-valuenow', String(n))
      if (p < 1) return void requestAnimationFrame(frame)
      making.hidden = true
      enter.hidden = false
      enter.querySelector('.id-enter-board')!.append(renderBoard(lesson, 0, 0, 'CN', false, { company: '你', logo: null }))
      void mountCostume(enter.querySelector<HTMLElement>('.id-enter-pet')!, costume)
      enter.addEventListener('click', () => open(lesson))
      if (!courseSeen) {
        courseSeen = true
        tick()
      }
    }
    requestAnimationFrame(frame)
  })
  onNav(() => go(afterCourse()))
}

/** les chapitres du cours, sous « 生意入门课 » dans la barre de gauche (comme les parties du cours dans le studio) */
function showChapters(lesson: Lesson) {
  const sub = side.querySelector<HTMLElement>('.id-sub:not(.id-rsub)')!
  sub.innerHTML = lesson.chapters.map((c, i) => `<a href="#" data-ch="${i}"><i>${i + 1}</i><span>${esc(c.title)}</span></a>`).join('')
  sub.hidden = false
  sub.querySelectorAll('a').forEach((a) =>
    a.addEventListener('click', (e) => {
      e.preventDefault()
      side.classList.remove('is-open')
      open(lesson, Number(a.dataset.ch))
    }),
  )
}

function open(lesson: Lesson, ci = 0) {
  void document.documentElement.requestFullscreen?.().catch(() => undefined)
  openClassroom({
    lesson,
    costume,
    start: { ci, si: 0 },
    flag: 'CN',
    project: '生意入门课',
    logo: null,
    links: [{ label: '返回', href: '#' }],
    sugs: ['这一页讲的是什么？', '怎么判断一个需求是真的？', '第一次做生意要准备多少钱？', '去哪里找第一批客户？'],
    end: JURY
      ? { text: '学会了基本思路！你的商机助手已经在知乎上替你找机会了，接上微信，一有发现就告诉你。', done: '接上我的商机助手', onDone: () => go(3) }
      : { text: '学会了基本思路！接下来，刘看山在知乎上替你找找真实的需求。', done: '看看商机雷达', onDone: () => go(4) },
    onClose: () => undefined,
  })
}

/* ---------- 4. l'agent de recherche de niche (WeChat) ---------- */

let scoutSent = false
/** après le cours : WeChat pour le jury, le radar pour le public */
const afterCourse = () => (JURY ? 3 : 4)
/* WeChat sur téléphone : on ne peut pas scanner l'écran qu'on tient. Dans WeChat : appui long sur le code ;
   ailleurs : enregistrer le code, puis l'ouvrir depuis « 扫一扫 » → « 相册 » */
const inWeChat = /MicroMessenger/i.test(navigator.userAgent)
const onPhone = matchMedia('(pointer: coarse) and (max-width: 860px)').matches
const qrHow = () =>
  inWeChat
    ? '长按下面的二维码，选「识别图中二维码」，再点「关注」。'
    : onPhone
      ? '在手机上：先把二维码保存到相册，再打开微信「扫一扫」→ 右上角「相册」，选这张图，点「关注」。'
      : '打开微信 → 右上角「＋」→「扫一扫」，扫下面的码，点「关注」。'
const freqTime = () => (state.freq === '每天' ? '每天 08:00' : state.freq === '每周' ? '每周一 08:00' : '有新机会时')

/* un jury arrive de /jury par « /ideas.html?from=jury » ; on le garde pour la session (le retour de Zhihu perd l'adresse).
   En ligne, c'est le code d'accès (cookie du serveur) qui ouvre vraiment WeChat ; sans version publique (développement),
   ?from=jury suffit. */
const FROM_JURY = (() => {
  try {
    if (new URLSearchParams(location.search).get('from') === 'jury') sessionStorage.setItem('ideas-jury', '1')
    return sessionStorage.getItem('ideas-jury') === '1'
  } catch {
    return false
  }
})()
const isJury = () => getAccess().then((a) => a.jury || (!a.lite && FROM_JURY))

function stepAgent() {
  {
    // un exemple de message (la vraie recherche sur Zhihu est faite par le serveur)
    const ex = pickSamples(state.interests)[0]
    const msg = `早上好！我在知乎上逛了一圈 👀\n\n「${ex.tags[0]}」话题下，这周有 ${12 + (ex.demand % 17)} 个人在说：「${ex.quotes[0]?.text ?? ex.need}」好的回答却很少，可能是个机会。\n\n回复「看看」，我把讨论整理给你。`
    // le jury (code d'accès, ou ?from=jury depuis /jury) : le 商机助手 sur WeChat lui est ouvert ; le public : à revoir
    const juryNote = `<p class="ag-jury" hidden><mark>评委版</mark>　微信商机提醒只对评委开放</p>`
    card.innerHTML = `
      <div class="id-title">
        <h2>接上你的商机助手</h2>
        <p>它围绕${hasNiche() ? `「${esc(nicheText())}」` : '你感兴趣的方向'}一直替你逛知乎，发现可能赚钱的新需求，就在微信上告诉你。</p>
      </div>
      <div class="id-agent ag">
        <ol class="ag-steps">
          <li>
            <span class="ag-n">1</span>
            <div class="ag-body"><b>多久提醒你一次？</b>
              <div class="id-chips">${FREQS.map((f) => `<button type="button" class="id-chip${state.freq === f ? ' is-on' : ''}" data-freq="${f}">${f}</button>`).join('')}</div>
            </div>
          </li>
          <li>
            <span class="ag-n">2</span>
            <div class="ag-body"><b>用微信扫码，关注刘看山</b>
              <small class="ag-how">${qrHow()}</small>
              <div class="id-qr"><span class="id-qr-ph">${I.wechat}<small>二维码加载中…</small></span></div>
            </div>
          </li>
          <li>
            <span class="ag-n">3</span>
            <div class="ag-body"><b>开启提醒</b>
              <small>刘看山马上在微信里给你发第一条商机，之后按你选的时间提醒。</small>
              <button type="button" class="id-save${state.saved ? ' is-ok' : ''}">${state.saved ? `${I.check}已开启商机提醒` : `${I.wechat}开启商机提醒`}</button>
            </div>
          </li>
        </ol>
        <div class="wx-stage ag-stage">
          <div class="wx-phone" aria-label="微信预览">
            <span class="wx-key wx-key-a"></span><span class="wx-key wx-key-b"></span><span class="wx-key wx-key-c"></span><span class="wx-key wx-key-d"></span>
            <div class="wx-screen">
              <div class="wx-sb" aria-hidden="true">
                <b>9:41</b><span class="wx-island"></span>
                <span class="wx-sb-r"><svg viewBox="0 0 18 12"><rect x="0" y="8" width="3" height="4" rx="1"/><rect x="5" y="5.5" width="3" height="6.5" rx="1"/><rect x="10" y="3" width="3" height="9" rx="1"/><rect x="15" y="0" width="3" height="12" rx="1"/></svg><span class="wx-batt"><i></i></span></span>
              </div>
              <header class="wx-bar"><span>‹</span><b>刘看山 · 商机助手</b><span>···</span></header>
              <div class="wx-chat">
                <p class="wx-time">${freqTime()}</p>
                <div class="wx-msg"><span class="id-phone-ava"></span><div class="wx-bubble"></div></div>
              </div>
              <span class="wx-home" aria-hidden="true"></span>
            </div>
            <span class="wx-glare" aria-hidden="true"></span>
          </div>
          <p class="wx-cap">预览 · 你在微信里会收到这样的消息</p>
        </div>
      </div>
      ${juryNote}
      ${nav(true, '完成，看商机雷达', false)}`
    void isJury().then((j) => card.querySelector<HTMLElement>('.ag-jury')?.toggleAttribute('hidden', !j))
    const bubble = card.querySelector<HTMLElement>('.wx-bubble')!
    bubble.textContent = msg
    typeOut(bubble, { delay: 300, step: 14 })
    void mountCostume(card.querySelector<HTMLElement>('.id-phone-ava')!, costume)
    card.querySelectorAll<HTMLElement>('[data-freq]').forEach((b) =>
      b.addEventListener('click', () => {
        state.freq = b.dataset.freq!
        save()
        tick()
        card.querySelectorAll('[data-freq]').forEach((x) => x.classList.toggle('is-on', x === b))
        card.querySelector('.wx-time')!.textContent = freqTime()
      }),
    )
    // le vrai QR du compte de test WeChat, s'il est là
    const qr = card.querySelector<HTMLElement>('.id-qr')!
    const tryQr = (srcs: string[]) => {
      if (!srcs.length) return void (qr.querySelector('small')!.textContent = '二维码暂不可用')
      const img = new Image()
      img.alt = '微信二维码'
      img.draggable = false
      img.onload = () => {
        qr.replaceChildren(img)
        // sur téléphone (hors WeChat) : on ne peut pas scanner son propre écran → enregistrer le code, puis
        // « 扫一扫 » → « 相册 » dans WeChat
        if (onPhone && !inWeChat) {
          const dl = document.createElement('a')
          dl.className = 'ag-dl'
          dl.href = img.src
          dl.download = '刘看山-微信二维码.png'
          dl.textContent = '保存二维码到相册'
          qr.after(dl)
        }
      }
      img.onerror = () => tryQr(srcs.slice(1))
      img.src = srcs[0]
    }
    tryQr(['/wechat/qr.png', '/api/wechat/qr'])
    const saveBtn = card.querySelector<HTMLButtonElement>('.id-save')!
    // version publique : l'abonnement WeChat du 商机助手 est réservé au jury
    lockEl(saveBtn, '微信商机提醒是评委版功能。')
    // le vrai agent (POST /api/scout) : il cherche sur Zhihu et envoie son premier message sur WeChat ;
    // la bulle du téléphone affiche alors ce vrai message
    const startScout = () => {
      if (scoutSent) return
      scoutSent = true
      void fetch('/api/scout', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...request(), freq: state.freq }) })
        .then((r) => (r.ok ? (r.json() as Promise<{ ok: boolean; message?: string }>) : Promise.reject()))
        .then((j) => {
          if (!j.message || !card.contains(bubble)) return
          bubble.textContent = j.message
          typeOut(bubble, { step: 12 })
        })
        .catch(() => undefined)
    }
    saveBtn.addEventListener('click', () => {
      state.saved = true
      save()
      klack(0)
      saveBtn.classList.add('is-ok')
      saveBtn.innerHTML = `${I.check}已开启商机提醒`
      startScout()
    })
    onNav(() => {
      startScout()
      state.saved = true
      save()
      go(4)
    })
  }
}

/* ---------- 商机雷达 : ce que le 商机助手 a trouvé sur Zhihu (affiché ici, sans WeChat) ---------- */

/* ---------- 5. 商机雷达 : le tableau de bord des idées trouvées sur Zhihu (jury et public) ----------
   La recherche (POST /api/scout/preview : Zhihu, puis Claude trie les vrais besoins d'achat) prend quelques secondes ;
   elle part toute seule la première fois, pendant que Liu « scanne ». Les idées sont gardées sur l'appareil et
   s'additionnent : « 再找找 » en cherche d'autres sans effacer les premières. */
const RADAR = 'ideas-radar'
interface Radar {
  key: string
  at: string
  items: Find[]
  sample: boolean
  /** gardées (收藏) et jetées (回收站), par id, la plus récente d'abord */
  saved?: string[]
  trash?: string[]
}
const loadRadar = (): Radar | null => {
  try {
    return JSON.parse(localStorage.getItem(RADAR) ?? 'null') as Radar | null
  } catch {
    return null
  }
}
const saveRadar = (r: Radar) => {
  try {
    localStorage.setItem(RADAR, JSON.stringify(r))
  } catch {
    // stockage bloqué
  }
}
const ago = (iso: string) => {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000)
  return m < 1 ? '刚刚' : m < 60 ? `${m} 分钟前` : m < 60 * 24 ? `${Math.round(m / 60)} 小时前` : `${Math.round(m / 1440)} 天前`
}
/** la page du radar : les nouvelles idées, celles gardées, celles jetées */
type RView = 'new' | 'saved' | 'trash'
let rview: RView = 'new'
const radarNow = () => {
  const r = loadRadar()
  return r && r.key === nicheKey(state.interests, state.about) ? r : null
}

/** sous « 商机雷达 » dans la barre de gauche : 已收藏 (étoile) et 回收站 (corbeille), comme les chapitres du cours */
function paintRadarSub() {
  const sub = side.querySelector<HTMLElement>('.id-rsub')!
  if (Math.max(state.step, state.max ?? 0) < 4) return void (sub.hidden = true)
  const r = radarNow()
  const row = (v: RView, icon: string, label: string, n: number) =>
    `<a href="#" data-v="${v}" class="${state.step === 4 && rview === v ? 'is-on' : ''}"><i>${icon}</i><span>${label}</span>${n ? `<small>${n}</small>` : ''}</a>`
  sub.innerHTML = row('saved', I.star, '已收藏', r?.saved?.length ?? 0) + row('trash', I.trash, '回收站', r?.trash?.length ?? 0)
  sub.hidden = false
  sub.querySelectorAll<HTMLAnchorElement>('a').forEach((a) =>
    a.addEventListener('click', (e) => {
      e.preventDefault()
      side.classList.remove('is-open')
      rview = a.dataset.v as RView
      go(4)
    }),
  )
}

function stepRadar() {
  const key = nicheKey(state.interests, state.about)
  const where = hasNiche() ? `「${esc(nicheText())}」` : '你感兴趣的方向'
  const view = rview
  const TITLE: Record<RView, [string, string]> = {
    new: ['商机雷达', `刘看山围绕${where}在知乎上找到的真实需求。觉得不错就收藏，不行就丢掉。`],
    saved: ['已收藏', '你留下的商机。点中间的卡片去知乎看原帖，想好了就开始做生意。'],
    trash: ['回收站', '你丢掉的商机。改主意了，可以放回商机雷达。'],
  }
  app.querySelector('.id-crumb')!.textContent = view === 'new' ? '商机雷达' : `商机雷达 · ${TITLE[view][0]}`
  const BTNS: Record<RView, string> = {
    new: `<button type="button" class="rd-no">${I.x}<span>丢掉</span></button><button type="button" class="rd-yes">${I.star}<span>收藏</span></button>`,
    saved: `<button type="button" class="rd-no">${I.trash}<span>丢掉</span></button><button type="button" class="rd-yes">用这个做生意 ${I.arrow}</button>`,
    trash: `<button type="button" class="rd-yes is-soft">放回商机雷达</button>`,
  }
  card.innerHTML = `
    <div class="id-title">
      <h2>${TITLE[view][0]}</h2>
      <p>${TITLE[view][1]}</p>
    </div>
    <div class="rd">
      <p class="rd-meta"></p>
      <div class="rd-scan" hidden>
        <span class="rd-sweep" aria-hidden="true"><span class="rd-liu"><img src="/pet-scope/body.webp" alt="" draggable="false" /><img src="/pet-scope/eye-open.webp" alt="" draggable="false" /><img class="rd-blink" src="/pet-scope/eye-closed.webp" alt="" draggable="false" /></span></span>
        <b>刘看山正在知乎上找…</b>
        <small>看看大家在「求推荐」「为什么没有」里说了什么，通常十几秒</small>
      </div>
      <p class="rd-note" hidden></p>
      <div class="rd-show" hidden>
        <div class="nc-stage rd-stage" tabindex="0" aria-label="商机">
          <div class="nc-track"></div>
          <button type="button" class="nc-arrow is-prev" aria-label="上一个">${svg('<path d="m15 5-7 7 7 7"/>', 22)}</button>
          <button type="button" class="nc-arrow is-next" aria-label="下一个">${svg('<path d="m9 5 7 7-7 7"/>', 22)}</button>
        </div>
        <div class="rd-info">
          <p class="rd-facts"></p>
          <q class="rd-need"></q>
        </div>
        <div class="nc-dots"></div>
        <div class="rd-btns">${BTNS[view]}</div>
      </div>
    </div>
    ${nav(true, '回到首页')}`
  card.querySelector('.id-back')!.addEventListener('click', () => {
    if (view !== 'new') {
      rview = 'new'
      go(4)
    } else go(JURY ? 3 : 2)
  })
  // pas de « 回到首页 » ici : la barre de gauche l'a déjà, et un 2e bouton bleu gênait 收藏
  card.querySelector('.id-nav .id-next')?.remove()
  const meta = card.querySelector<HTMLElement>('.rd-meta')!
  const scan = card.querySelector<HTMLElement>('.rd-scan')!
  const note = card.querySelector<HTMLElement>('.rd-note')!
  const show = card.querySelector<HTMLElement>('.rd-show')!
  const stage = card.querySelector<HTMLElement>('.rd-stage')!
  const track = card.querySelector<HTMLElement>('.nc-track')!
  const dotsBox = card.querySelector<HTMLElement>('.nc-dots')!
  let radar = loadRadar()
  if (radar && radar.key !== key) radar = null
  let at = 0
  let fresh = new Set<string>()
  let busy = false
  // les idées de cette page : nouvelles (ni gardées ni jetées), gardées, ou jetées
  const items = (): Find[] => {
    if (!radar) return []
    const saved = new Set(radar.saved ?? [])
    const trash = new Set(radar.trash ?? [])
    const byId = new Map(radar.items.map((o) => [o.id, o]))
    if (view === 'saved') return (radar.saved ?? []).map((id) => byId.get(id)!).filter(Boolean)
    if (view === 'trash') return (radar.trash ?? []).map((id) => byId.get(id)!).filter(Boolean)
    return radar.items.filter((o) => !saved.has(o.id) && !trash.has(o.id))
  }
  const linkOf = (o: Find) => o.posts.find((x) => x.url)?.url ?? o.openQuestions[0]?.url ?? null

  const paintMeta = () => {
    const n = items().length
    if (view !== 'new') return void (meta.textContent = n ? `${n} 个商机` : '')
    const wx = JURY && state.saved ? ` · 微信提醒已开启（${freqTime()}）` : ''
    meta.innerHTML = radar
      ? `${n ? `还有 <b>${n}</b> 个没看` : '都看完了'} · 更新于 ${ago(radar.at)}${wx} · <button type="button" class="rd-more"${busy ? ' disabled' : ''}>${busy ? '正在找…' : '再找找'}</button>`
      : ''
    meta.querySelector('.rd-more')?.addEventListener('click', () => {
      klack(0)
      search()
    })
  }
  const empty = () => {
    const n = items().length
    show.hidden = !n
    if (n || busy) return
    note.innerHTML =
      view === 'saved'
        ? '还没有收藏的商机。去<a href="#" data-v="new">商机雷达</a>看看，觉得不错就点「收藏」。'
        : view === 'trash'
          ? '回收站是空的。'
          : radar?.items.length
            ? `这一批都看完了。点上面的「再找找」，或者去<a href="#" data-v="saved">已收藏</a>看看。`
            : note.textContent || ''
    note.hidden = !note.innerHTML
    note.querySelectorAll<HTMLAnchorElement>('a[data-v]').forEach((a) =>
      a.addEventListener('click', (e) => {
        e.preventDefault()
        rview = a.dataset.v as RView
        go(4)
      }),
    )
  }
  // les cartes : le nom du produit sur une tuile sobre ; celle du milieu mène au post Zhihu
  const build = () => {
    const list = items()
    track.innerHTML = list
      .map(
        (o, i) => `
        <a class="nc-item rd-item" data-i="${i}" style="--k:${i};--n:${Math.max(4, [...o.keyword].length)}"${linkOf(o) ? ` href="${esc(linkOf(o)!)}" target="_blank" rel="noopener"` : ''} draggable="false">
          <span class="nc-tile">${fresh.has(o.id) ? '<em>新</em>' : ''}<b>${esc(o.keyword)}</b><small>${o.people > 1 ? `${o.people} 条讨论` : '1 条讨论'}</small>${linkOf(o) ? '<i>去知乎看看 ↗</i>' : ''}</span>
        </a>`,
      )
      .join('')
    dotsBox.innerHTML = list.length > 1 ? list.map((_, i) => `<button type="button" data-i="${i}" aria-label="第 ${i + 1} 个"></button>`).join('') : ''
    dotsBox.querySelectorAll<HTMLButtonElement>('button').forEach((d) => d.addEventListener('click', () => move(Number(d.dataset.i))))
    track.querySelectorAll<HTMLAnchorElement>('.rd-item').forEach((el) =>
      el.addEventListener('click', (e) => {
        const i = Number(el.dataset.i)
        // une voisine : on l'amène au milieu ; celle du milieu ouvre Zhihu
        if (i !== at) {
          e.preventDefault()
          move(i)
        }
      }),
    )
    draw()
    empty()
    paintMeta()
    paintRadarSub()
  }
  const draw = () => {
    const list = items()
    if (!list.length) return
    at = Math.max(0, Math.min(list.length - 1, at))
    track.querySelectorAll<HTMLElement>('.rd-item').forEach((el, i) => {
      const x = i - at
      el.style.setProperty('--x', String(x))
      el.style.setProperty('--a', String(Math.abs(x)))
      el.classList.toggle('is-center', x === 0)
      el.tabIndex = x === 0 ? 0 : -1
    })
    dotsBox.querySelectorAll('button').forEach((d, i) => d.classList.toggle('is-at', i === at))
    card.querySelector<HTMLElement>('.rd-stage .is-prev')!.hidden = at === 0
    card.querySelector<HTMLElement>('.rd-stage .is-next')!.hidden = at === list.length - 1
    const o = list[at]
    card.querySelector('.rd-facts')!.innerHTML =
      `<span class="rd-kind is-${o.kind}">${KIND_TEXT[o.kind]}</span><span>${o.people > 1 ? `${o.people} 条讨论` : '1 条讨论'}</span>${o.weakAnswers ? '<span>好回答很少</span>' : ''}`
    card.querySelector('.rd-need')!.textContent = o.need
  }
  const move = (i: number) => {
    const n = Math.max(0, Math.min(items().length - 1, i))
    if (n !== at) tick()
    at = n
    draw()
  }
  // garder / jeter / remettre : la carte du milieu s'envole (vers le haut si gardée, vers le bas si jetée), puis la suivante arrive
  const sendTo = (to: 'saved' | 'trash' | 'new') => {
    const o = items()[at]
    if (!o || !radar) return
    const el = track.querySelector<HTMLElement>('.rd-item.is-center')
    el?.classList.add(to === 'trash' ? 'is-out-down' : 'is-out-up')
    radar.saved = (radar.saved ?? []).filter((id) => id !== o.id)
    radar.trash = (radar.trash ?? []).filter((id) => id !== o.id)
    if (to !== 'new') radar[to] = [o.id, ...(radar[to] ?? [])]
    saveRadar(radar)
    window.setTimeout(() => card.contains(track) && build(), 320)
  }
  card.querySelector('.rd-stage .is-prev')!.addEventListener('click', () => move(at - 1))
  card.querySelector('.rd-stage .is-next')!.addEventListener('click', () => move(at + 1))
  card.querySelector('.rd-no')?.addEventListener('click', () => {
    klack(0)
    sendTo('trash')
  })
  card.querySelector('.rd-yes')!.addEventListener('click', () => {
    klack(0)
    if (view === 'new') sendTo('saved')
    else if (view === 'trash') sendTo('new')
    else {
      const o = items()[at]
      if (o) startWith(pickFromFind(o))
    }
  })
  stage.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') move(at - 1)
    else if (e.key === 'ArrowRight') move(at + 1)
  })
  // glisser du doigt ou de la souris, comme pour les directions
  let x0: number | null = null
  let dragged = 0
  stage.addEventListener('pointerdown', (e) => {
    if ((e.target as HTMLElement).closest('.nc-arrow') || e.button > 0) return
    x0 = e.clientX
    dragged = 0
  })
  const onMove = (e: PointerEvent) => {
    if (x0 === null) return
    if (!stage.isConnected) return void cleanup()
    dragged = e.clientX - x0
    if (Math.abs(dragged) > 6) {
      stage.classList.add('is-dragging')
      const edge = (dragged > 0 && at === 0) || (dragged < 0 && at === items().length - 1)
      track.style.setProperty('--drag', `${edge ? dragged / 3 : dragged}px`)
    }
  }
  const onUp = () => {
    if (x0 === null) return
    x0 = null
    stage.classList.remove('is-dragging')
    track.style.setProperty('--drag', '0px')
    const n = Math.round(-dragged / ((track.querySelector<HTMLElement>('.rd-item')?.offsetWidth ?? 220) * 0.8))
    if (n) move(at + n)
  }
  const cleanup = () => {
    window.removeEventListener('pointermove', onMove)
    window.removeEventListener('pointerup', onUp)
    window.removeEventListener('pointercancel', onUp)
  }
  window.addEventListener('pointermove', onMove)
  window.addEventListener('pointerup', onUp)
  window.addEventListener('pointercancel', onUp)
  // après un glissé, le clic qui suit n'ouvre rien
  stage.addEventListener(
    'click',
    (e) => {
      if (Math.abs(dragged) > 6) {
        e.stopPropagation()
        e.preventDefault()
        dragged = 0
      }
    },
    true,
  )
  let wAcc = 0
  let wDone = false
  let wTimer = 0
  stage.addEventListener(
    'wheel',
    (e) => {
      if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return
      e.preventDefault()
      wAcc += e.deltaX
      window.clearTimeout(wTimer)
      wTimer = window.setTimeout(() => ((wAcc = 0), (wDone = false)), 220)
      if (!wDone && Math.abs(wAcc) > 30) {
        wDone = true
        move(at + Math.sign(wAcc))
      }
    },
    { passive: false },
  )

  const search = () => {
    busy = true
    paintMeta()
    show.hidden = true
    scan.hidden = false
    note.hidden = true
    const t0 = performance.now()
    fetchFinds(state.interests, state.about)
      .then(async (f) => {
        // le scan reste au moins 1,6 s : on voit Liu chercher
        await new Promise((r) => setTimeout(r, Math.max(0, 1600 - (performance.now() - t0))))
        if (!card.contains(track)) return
        const known = new Set(radar?.items.map((x) => x.id))
        const added = f.items.filter((x) => !known.has(x.id))
        fresh = new Set(radar?.items.length ? added.map((x) => x.id) : [])
        radar = { ...radar, key, at: new Date().toISOString(), sample: f.sample, items: [...added, ...(radar?.items ?? [])] }
        saveRadar(radar)
        at = 0
        if (!added.length) note.textContent = radar.items.length ? '这次没有新的需求，过一阵再来看看。' : '这次在知乎上没找到明显的需求，换个方向再试试。'
      })
      .catch(() => {
        if (card.contains(track)) note.textContent = '暂时连不上知乎，稍后再来看看。'
      })
      .finally(() => {
        busy = false
        scan.hidden = true
        if (!card.contains(track)) return
        build()
        if (note.textContent && view === 'new') note.hidden = false
      })
  }
  if (radar || view !== 'new') build()
  else {
    // les trouvailles déjà faites (ancienne version du parcours) servent de point de départ
    const old = loadFinds()
    if (old && old.key === key && old.items.length) {
      radar = { key, at: old.at, sample: old.sample, items: old.items }
      saveRadar(radar)
      build()
    } else search()
  }
}

// le jury (WeChat) ou le public : le public n'a pas l'étape WeChat, il va du cours au radar
const JURY = await isJury()
if (!JURY) side.querySelector<HTMLElement>('.st-nav > a[data-i="3"]')!.style.display = 'none'
// déjà connecté à Zhihu (depuis /login, /me, l'accueil…) : on ne redemande pas la connexion, on va à l'étape 2
if (!state.loggedIn && (await zhihuMe()).linked) {
  state.loggedIn = true
  state.step = Math.max(state.step, 1)
  save()
}
// on reprend où on en était (mais jamais après la connexion si on ne s'est pas connecté)
if (!state.loggedIn) state.step = 0
state.step = Math.min(state.step, STEPS.length - 1)
if (!JURY && state.step === 3) state.step = 4
// depuis 我的空间 : /ideas.html?view=saved (已收藏) ou ?view=new (商机雷达)
{
  const v = new URLSearchParams(location.search).get('view')
  if ((v === 'saved' || v === 'trash' || v === 'new') && (state.max ?? 0) >= 4) {
    rview = v
    state.step = 4
  }
}
render()
requestAnimationFrame(() => document.documentElement.classList.add('is-ready'))
