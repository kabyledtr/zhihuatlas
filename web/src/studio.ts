// Page « Studio » : après la carte. Le personnage, en tenue du marché choisi, prépare le cours vidéo
// (environ 1 min 30) pendant que l'entreprise explore déjà son espace :
//   - 课程视频 : le cours, et en dessous ses parties (une page par chapitre, avec la « capture » de
//     chaque tableau, ce que dit le personnage et les points détaillés) ;
//   - 刘看山助手 : discuter avec l'assistant du marché (réponses d'exemple pour l'instant) ;
//   - 微信助手 : régler l'agent WeChat (nom, ton, rubriques, jour et heure du周报 hebdomadaire) avec un aperçu ;
//   - 原文出处 : les discussions de Zhihu retenues.
//
// La « fabrication » est simulée (une quinzaine de secondes, mémorisée dans l'onglet) ; le contenu
// vient de lesson.ts (contenu de test en attendant l'IA).

import './sync'
import { enterFullscreen, openPractice } from './practice'
import { vnAsset } from './cast'
import { buyerKey, buyerSection } from './buyer'
import { galaxySection } from './galaxy'
import { openProof, proofLine, proofOf } from './proof'
import './home.css'
import './studio.css'
import { neonBusy } from './neon'
import { renderBoard } from './board'
import { costumeOf, mountCostume } from './costume'
import { flagStatic } from './flags'
import { loadDraft } from './journey'
import { loadLesson, prepareLesson, type Chapter, type Lesson, type Persona, type Proof, type Quote, type Scene } from './lesson'
import { flagOf, goWord, isLive, marketById } from './markets'
import { burst, openClassroom } from './classroom'
import { buildRoadmap, mountRoadmap } from './roadmap'
import { frDeep, frOn, langSwitch } from './fr-hook'
import { complianceSection } from './tools'
import { adCheckSection } from './ads'
import { exportSection } from './export-cost'
import { logoUrl } from './analyze'
import { klack } from './sound'
import { attachMic } from './dictate'
import { typeOut } from './typewriter'
import { answerHtml } from './lesson-qa'
import { companySection } from './company'
import { mountMascot, WAVE } from './mascot'
import { listingSection } from './listing'
import { pitchHouse, pitchSection } from './pitch'
import { zhihuMe } from './zhihu'
import type { CompanyProfile } from '../../shared/types'
import { prepareDemo, showClaim } from './demo'
import { isCase } from './cases'
import { runGuide, type GuideStep } from './guide'
import { mountCompanion, type Tip } from './companion'
import { forgetProduction, getProduction, liteLimit, savedProduction, startProduction } from './production'
import { getAccess, liteBanner, lockPage } from './access'
import { LOGO } from './logo'
import { ESSAI_MS, ESSAI_START, isEssai } from './essai'
import './liquidToggle.css'

/** le jury : lui seul a le 微信助手, voir wechatLocked(). En ligne (version publique active), c'est le code
 *  d'invitation qui décide (access.ts, GET /api/access) ; en développement, le lien « ?jury=zhihu » comme avant. */
/** le cadenas d'une étape « 卖出去 » pas encore ouverte, et la bulle qui dit quoi faire avant (texte posé par refreshSteps) */
const STEP_LOCK = `<em class="st-lock" aria-hidden="true"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="10" rx="2.5"/><path class="st-lock-arc" d="M8 11V8a4 4 0 0 1 8 0v3"/></svg></em><small class="st-lock-tip" role="status"></small>`
const JURY_LOCAL = (() => {
  try {
    const q = new URLSearchParams(location.search).get('jury')
    if (q === '0') localStorage.removeItem('st-jury')
    else if (q === 'zhihu') localStorage.setItem('st-jury', '1')
    return localStorage.getItem('st-jury') === '1'
  } catch {
    return false
  }
})()
const ACCESS = await getAccess()
const JURY = ACCESS.lite ? ACCESS.jury : JURY_LOCAL
// version française pour l'équipe (développement seulement)
if (import.meta.env.DEV) void import('./devlang')

const app = document.querySelector<HTMLDivElement>('#app')
if (!app) throw new Error('#app introuvable')

// lien démo pour le jury (studio.html?demo=beneunder) : le cas déjà calculé est rangé dans l'onglet avant tout le reste
const demoCase = await prepareDemo()
const draft = loadDraft()
const demo = demoCase && draft?.analysisId === demoCase.analysisId ? demoCase : null
/** un des trois cas de l'accueil : le cours s'ouvre tout seul, comme pour un projet qui vient d'être prêt */
const showcase = isCase(demo?.slug)
// mode test (bouton « 测试 » de l'accueil) : aucun cours n'est fabriqué, le tableau de bord est tout de suite prêt avec le contenu de démo
const TEST_KEY = 'studio-test'
if (new URLSearchParams(location.search).has('test')) {
  try {
    sessionStorage.setItem(TEST_KEY, '1')
  } catch {
    // stockage bloqué : le mode test ne vaut que pour cette page
  }
}
const testMode = (() => {
  try {
    return new URLSearchParams(location.search).has('test') || sessionStorage.getItem(TEST_KEY) === '1'
  } catch {
    return new URLSearchParams(location.search).has('test')
  }
})()
const wanted = new URLSearchParams(location.search).get('m')
// seulement un marché qui a un vrai cours (les autres sont « bientôt » sur la carte)
const market = [marketById(wanted), ...(draft?.markets ?? []).map((id) => marketById(id)), marketById('us')].find((m) => isLive(m))!
const company = draft?.name?.trim() || '你的品牌'
// 找准卖点 : finir le jeu ouvre le cadenas du 上架文案 (la démo est toujours ouverte)
const PITCH_KEY = `pitch:${market.id}:${draft?.companyId ?? draft?.analysisId ?? company}`
let pitchOpen = !!demo || !!pitchHouse(PITCH_KEY)
const costume = costumeOf(market)
const flag = flagOf(market)
const project = `${market.name}市场${goWord(market)}项目`

document.title = `${project} · 知乎探界`

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
/** le logo WeChat : deux bulles pleines, avec leurs yeux. `bub` = la couleur des bulles, `eye` = celle des yeux */
const wechatLogo = (size: number, bub: string, eye: string) =>
  `<svg class="wx-logo" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true"><path fill="${bub}" d="M9.1 3.2C4.7 3.2 1.2 6.1 1.2 9.7c0 2 1.1 3.8 2.9 5l-.7 2.3 2.7-1.4c.9.3 1.9.4 3 .4h.4a5.6 5.6 0 0 1-.3-1.8c0-3.6 3.4-6.5 7.6-6.5h.4C16.5 4.9 13.1 3.2 9.1 3.2Z"/><circle cx="6.5" cy="8.2" r="1" fill="${eye}"/><circle cx="11.7" cy="8.2" r="1" fill="${eye}"/><path fill="${bub}" d="M16.8 9.1c-3.6 0-6.5 2.4-6.5 5.4s2.9 5.4 6.5 5.4c.8 0 1.5-.1 2.2-.3l2.2 1.2-.6-1.9c1.5-1 2.4-2.6 2.4-4.4 0-3-2.9-5.4-6.2-5.4Z"/><circle cx="14.6" cy="13.4" r=".85" fill="${eye}"/><circle cx="19" cy="13.4" r=".85" fill="${eye}"/></svg>`
const svg = (body: string, size = 18) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`
const I = {
  video: svg('<rect x="3" y="5" width="18" height="14" rx="3"/><path d="m10 9.5 5 2.5-5 2.5Z" fill="currentColor"/>'),
  chat: svg('<path d="M4 5h16v11H9l-5 4Z"/><circle cx="9" cy="10.5" r=".6" fill="currentColor"/><circle cx="12" cy="10.5" r=".6" fill="currentColor"/><circle cx="15" cy="10.5" r=".6" fill="currentColor"/>'),
  wechat: wechatLogo(18, '#07c160', '#fff'),
  zhihu: svg('<path d="M4 6h16v10H9l-5 4Z"/><path d="M8 10h8M8 13h5"/>'),
  back: svg('<path d="M19 12H5M11 6l-6 6 6 6"/>'),
  play: svg('<path d="m8 5 11 7-11 7Z" fill="currentColor"/>', 14),
  check: svg('<path d="m5 12.5 4.5 4.5L19 7.5"/>', 14),
  up: svg('<path d="M7 17 17 7M9 7h8v8"/>', 13),
  like: svg('<path d="M7 11v9H4v-9Zm0 0 4-7a2 2 0 0 1 3 2l-1 4h5.5a2 2 0 0 1 2 2.4l-1.3 6A2 2 0 0 1 17.2 20H7"/>', 14),
  send: svg('<path d="M4 12 20 4l-6 16-3-7Z"/>', 18),
  card: svg('<rect x="3.5" y="5" width="17" height="14" rx="2.5"/><circle cx="9" cy="11" r="2.2"/><path d="M5.8 16.2c.8-1.5 2-2.2 3.2-2.2s2.4.7 3.2 2.2M14 10h4M14 13.5h4"/>'),
  route: svg('<circle cx="6" cy="18" r="2.5"/><circle cx="18" cy="6" r="2.5"/><path d="M8.5 18H15a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h6.5"/>'),
  pen: svg('<path d="M4 20h4L19 9l-4-4L4 16Z"/><path d="m13.5 6.5 4 4"/>'),
  shield: svg('<path d="M12 3 5 6v5c0 4.5 3 8.3 7 10 4-1.7 7-5.5 7-10V6Z"/><path d="m9 12 2 2 4-4"/>'),
  image: svg('<rect x="3" y="4" width="18" height="16" rx="2.5"/><circle cx="9" cy="10" r="2"/><path d="m21 16-5-5-9 9"/>'),
  coins: svg('<ellipse cx="9" cy="7" rx="6" ry="3"/><path d="M3 7v4c0 1.7 2.7 3 6 3s6-1.3 6-3V7"/><path d="M9 14v3c0 1.7 2.7 3 6 3s6-1.3 6-3v-4c0-1.7-2.7-3-6-3"/>'),
  scan: svg('<path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3"/><path d="M8 12h8"/>'),
  radar: svg('<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><path d="M12 12 18 6"/>'),
  orbit: svg('<circle cx="12" cy="12" r="2.6" fill="currentColor"/><ellipse cx="12" cy="12" rx="9.5" ry="4" transform="rotate(-25 12 12)"/><circle cx="19.6" cy="8.4" r="1.4" fill="currentColor"/>'),
  folder: svg('<path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2.2h7a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2Z"/><path d="M12 11v5M9.5 13.5h5"/>'),
  star: svg('<path d="m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9Z"/>'),
  coin: svg('<circle cx="12" cy="12" r="8"/><path d="M14.5 9.5c-.5-.9-1.5-1.5-2.5-1.5-1.7 0-2.8 1-2.8 2.2 0 2.9 5.8 1.6 5.8 4.4 0 1.3-1.3 2.4-3 2.4-1.2 0-2.3-.6-2.8-1.6M12 6.5v11"/>'),
  deal: svg('<path d="M3 11.5 7 8l4 2 3-2 4 1 3 3.5"/><path d="m7 8-.5 5.5L10 17l3 .5 4-3"/><path d="M3 11.5 6.5 14M21 12.5 17 15"/>'),
  box: svg('<path d="M3.5 7.5 12 3l8.5 4.5v9L12 21l-8.5-4.5Z"/><path d="M3.5 7.5 12 12l8.5-4.5M12 12v9"/><path d="m7.8 5.3 8.5 4.5"/>'),
  mic: svg('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>', 14),
}

/* ---------- fabrication du cours (simulée) ---------- */

const BUILD_MS = 16000
const STEPS = [
  { label: '读取知乎上的真实讨论', say: `我先去知乎上翻翻大家对${market.name}市场的讨论……` },
  { label: '分析市场规模与趋势', say: '数据有了！我在算这几年的市场规模和增长。' },
  { label: '研究消费者画像', say: `${market.name}的消费者是谁、花多少钱、怎么买？我整理一下。` },
  { label: '撰写讲稿', say: '我在写讲稿，尽量讲得简单易懂。' },
  { label: '绘制黑板图表', say: '把图表画到黑板上，马上就好。' },
  { label: '录制讲解', say: '最后录一下讲解，清清嗓子……' },
]
// adresse de test du chargement (studio.html?chargement) : l'écran de chargement repart de zéro à chaque
// visite, sans rien demander au serveur, et on reste sur la carte du cours à la fin pour comparer
const loadDemo = new URLSearchParams(location.search).has('chargement')
// adresse de test de l'équipe (/map.html?essai, voir essai.ts) : chargement long simulé, puis le cours de test
const essai = isEssai()
const BUILD = essai ? ESSAI_MS : BUILD_MS
const buildKey = `studio-build:${market.id}:${company}`
function buildStart() {
  if (loadDemo) return Date.now()
  if (essai) {
    try {
      const v = Number(sessionStorage.getItem(ESSAI_START))
      if (v) return v
      sessionStorage.setItem(ESSAI_START, String(Date.now()))
    } catch {
      // stockage bloqué
    }
    return Date.now()
  }
  if (testMode) return Date.now() - BUILD_MS
  try {
    const v = Number(sessionStorage.getItem(buildKey))
    if (v) return v
    const now = Date.now()
    sessionStorage.setItem(buildKey, String(now))
    return now
  } catch {
    return Date.now()
  }
}
const t0 = buildStart()
// avancement réel de la fabrication sur le serveur (lancée depuis la carte) ; sans serveur, on simule
let serverProgress: number | null = null
const buildProgress = () => serverProgress ?? Math.min(1, (Date.now() - t0) / BUILD)
// le cours fabriqué par le moteur du serveur (null : marché non couvert, échec ou pas de serveur → contenu de test)
let gotLesson: (l: Lesson | null) => void = () => {}
const serverLesson = new Promise<Lesson | null>((r) => (gotLesson = r))
const giveUp = () => {
  serverProgress = null // on retombe sur l'avancée simulée, qui finit toute seule
  gotLesson(null)
}
// le début du cours (« 知乎上怎么说 »), jouable vers 1 min pendant que le reste se fabrique
let previewLesson: Lesson | null = null
let gotPreview = (l: Lesson) => {
  previewLesson = l
}
// le temps restant annoncé par le serveur avant le cours complet (et quand on l'a lu)
let serverEta: number | null = null
let etaAt = 0
let checkPreview = () => {}
// le cours complet est prêt (le cadenas s'ouvre au même moment)
let markReady: () => void = () => {}
const fullReady = new Promise<void>((r) => (markReady = r))
async function follow(misses = 0) {
  if (testMode || loadDemo || essai) return giveUp()
  const id = savedProduction(market.id, company, draft?.analysisId ?? null) ?? (await startProduction(market.id, company, draft?.analysisId ?? null, draft?.companyId ?? null))
  if (!id) {
    // version publique : plus de cours pour l'instant ; on le dit (le studio montre le contenu d'exemple)
    if (liteLimit) $('.st-top').after(liteBanner('limit', liteLimit))
    return giveUp()
  }
  const p = await getProduction(id)
  // le serveur a redémarré et ne connaît plus cette fabrication : on en relance une (le moteur repart de son
  // résultat gardé sur disque), au lieu de retomber sur le contenu de démo
  if (p === 'gone') {
    forgetProduction(market.id, company, draft?.analysisId ?? null)
    if (misses < 3) window.setTimeout(() => void follow(misses + 1), 300)
    else giveUp()
    return
  }
  if (!p) {
    // coupure passagère : on réessaie un peu avant d'abandonner
    if (misses < 5) window.setTimeout(() => void follow(misses + 1), 2000)
    else giveUp()
    return
  }
  if (p.status === 'failed') return giveUp()
  serverProgress = p.status === 'ready' ? 1 : p.progress
  serverEta = p.etaSec ?? null
  etaAt = Date.now()
  if (p.status === 'building' && p.preview && !previewLesson) gotPreview(prepareLesson(p.preview as Lesson))
  if (p.status === 'ready') gotLesson(p.lesson ? prepareLesson(p.lesson as Lesson) : null)
  else {
    checkPreview()
    window.setTimeout(() => void follow(), 1000)
  }
}
void follow()

/* ---------- squelette ---------- */

const others = (draft?.markets ?? []).map((id) => marketById(id)).filter((m) => m && m.id !== market.id && isLive(m))

app.innerHTML = `
  <div class="studio">
    <aside class="st-side">
      <a class="st-brand" href="#video" aria-label="回到课程视频">${LOGO}</a>
      <div class="st-project" title="${esc(project)}">
        <div class="st-project-top">
          <span class="st-project-logo" aria-hidden="true"></span>
          <b class="st-project-name">${esc(company)}</b>
          <span class="st-project-mk"><span class="st-project-flag" aria-hidden="true"></span>${esc(market.name)}</span>
          <a class="st-project-go" href="#" target="_blank" rel="noopener noreferrer" aria-label="打开官网" hidden><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17 17 7M9 7h8v8"/></svg></a>
        </div>
      </div>
      <button class="st-menu-btn" type="button" aria-label="目录" aria-expanded="false"><i></i><i></i><i></i></button>
      <div class="st-drawer">
      <nav class="st-nav" aria-label="目录">
        <a href="#video" data-sec="video" class="st-nav-main">${I.video}<span>课程视频</span><em class="st-badge"></em></a>
        <div class="st-nav-sub"></div>
        <p class="st-nav-h">卖出去，四步走</p>
        <a href="#buyer" data-sec="buyer" class="st-nav-main st-step-a"><i class="st-step" aria-hidden="true">1</i><span>理想买家</span></a>
        <a href="#claim" data-sec="claim" class="st-nav-main st-step-a"><i class="st-step" aria-hidden="true">2</i><span>找准卖点</span>${STEP_LOCK}</a>
        <a href="#practice" data-sec="practice" class="st-nav-main st-step-a"><i class="st-step" aria-hidden="true">3</i><span>实战演练</span>${STEP_LOCK}</a>
        <a href="#listing" data-sec="listing" class="st-nav-main st-step-a"><i class="st-step" aria-hidden="true">4</i><span>上架文案</span>${STEP_LOCK}</a>
        <p class="st-nav-h">你的助手</p>
        <a href="#projects" data-sec="projects" class="st-nav-main">${I.folder}<span>我的项目</span></a>
        <a href="#company" data-sec="company" class="st-nav-main">${I.card}<span>企业档案</span></a>
        <a href="#roadmap" data-sec="roadmap" class="st-nav-main is-locked" aria-disabled="true" title="课程做好后解锁">${I.route}<span>${goWord(market)}路线图</span><em class="st-lock" aria-hidden="true"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="10" rx="2.5"/><path class="st-lock-arc" d="M8 11V8a4 4 0 0 1 8 0v3"/></svg></em><small class="st-lock-tip" role="status">课程做好后解锁</small></a>
        <a href="#chat" data-sec="chat" class="st-nav-main">${I.chat}<span>刘看山助手</span></a>
        <a href="#wechat" data-sec="wechat" class="st-nav-main">${I.wechat}<span>微信助手</span>${JURY ? '' : '<small class="st-nav-soon">评委专享</small>'}</a>
        <a href="#voices" data-sec="voices" class="st-nav-main">${I.zhihu}<span>原文出处</span></a>
        <a href="#galaxy" data-sec="galaxy" class="st-nav-main">${I.orbit}<span>答主星系</span></a>
        <a href="#favorites" data-sec="favorites" class="st-nav-main">${I.star}<span>我的知乎收藏</span></a>
        <p class="st-nav-h">出海工具箱</p>
        <a href="#comply" data-sec="comply" class="st-nav-main">${I.shield}<span>合规清单</span></a>
        <a href="#adcheck" data-sec="adcheck" class="st-nav-main">${I.image}<span>广告熬制锅</span>${JURY ? '' : '<small class="st-nav-soon">评委专享</small>'}</a>
        <a href="#export" data-sec="export" class="st-nav-main">${I.coins}<span>出口成本与税费</span>${JURY ? '' : '<small class="st-nav-soon">评委专享</small>'}</a>
      </nav>
      ${
        others.length
          ? `<div class="st-others"><p class="st-nav-h">其他目标市场</p>${others
              .map((m) => `<a href="/studio.html?m=${m!.id}" data-flag="${flagOf(m!)}"><span>${m!.name}</span></a>`)
              .join('')}</div>`
          : ''
      }
      <a class="st-back" href="/map.html">${I.back}<span>返回地图</span></a>
      </div>
    </aside>

    <main class="st-main">
      <header class="st-top">
        <p class="st-crumb"><span>${esc(project)}</span><i>›</i><b class="st-crumb-now">课程视频</b></p>
        <div class="st-progress" role="status"><span class="st-ring" aria-hidden="true"><svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="21" /><circle class="st-ring-arc" cx="24" cy="24" r="21" pathLength="100" /></svg></span><b class="st-progress-pct">0%</b><span class="st-progress-txt">课程制作中</span></div>
      </header>
      <div class="st-sections"></div>
    </main>
  </div>
`

const $ = <T extends HTMLElement>(s: string) => app.querySelector<T>(s)!
// version française de l'équipe (dev) : « 中文 | Français » en haut ; en passant au français, la page se recharge
// au même endroit, toute traduite (le cours, la feuille de route, le 实战演练 compris)
if (demo) {
  const crumb = app.querySelector('.st-crumb')!
  // les trois cas de l'accueil (« 实战案例 ») : pas de visite guidée, on vit le parcours comme un vrai responsable
  crumb.insertAdjacentHTML('beforeend', `<small class="st-demo-note">演示案例，与品牌无关</small>${showcase ? '' : '<button type="button" class="st-demo-again">演示导览</button>'}`)
  crumb.querySelector('.st-demo-again')?.addEventListener('click', () => startGuide())
}
{
  const sw = langSwitch(() => location.reload())
  if (sw) app.querySelector('.st-top')!.append(sw)
}
app.querySelectorAll<HTMLElement>('.st-others a').forEach((a) => a.prepend(flagStatic(a.dataset.flag!)))
const sections = $('.st-sections')
// la fiche entreprise est là tout de suite (elle n'attend pas que le cours soit fabriqué)
sections.append(companySection(draft))
// 我的知乎收藏 : un compartiment comme les autres ; la page ne se dessine (et n'appelle le serveur) qu'à la
// première ouverture
{
  const fav = document.createElement('section')
  fav.className = 'st-sec st-sec-favorites'
  fav.dataset.sec = 'favorites'
  sections.append(fav)
  let mounted = false
  const open = (id: string) => {
    if (id !== 'favorites' || mounted) return
    mounted = true
    void import('./favorites').then(({ mountFavorites }) => mountFavorites(fav, { embedded: true }))
  }
  window.addEventListener('st-section', (e) => open((e as CustomEvent<string>).detail))
  open(location.hash.slice(1))
}
// 我的项目 (projects.ts) : l'historique du compte + « 添加新产品 », dessiné à la première ouverture
{
  const pj = document.createElement('section')
  pj.className = 'st-sec st-sec-projects'
  pj.dataset.sec = 'projects'
  sections.append(pj)
  let mounted = false
  const open = (id: string) => {
    if (id !== 'projects' || mounted) return
    mounted = true
    void import('./projects').then(({ mountProjects }) => mountProjects(pj))
  }
  window.addEventListener('st-section', (e) => open((e as CustomEvent<string>).detail))
  open(location.hash.slice(1))
}
const badge = $('.st-badge')
const progressTxt = $('.st-progress-txt')
const progressPct = $('.st-progress-pct')
const progressArc = app!.querySelector<SVGCircleElement>('.st-ring-arc')!
const crumbNow = $('.st-crumb-now')
const navSub = $('.st-nav-sub')

/** le personnage en petit, rond (chat, WeChat) */
function avatar(cls = 'st-ava') {
  const a = document.createElement('span')
  a.className = cls
  const img = new Image()
  img.alt = ''
  img.draggable = false
  img.src = costume.src
  img.onerror = () => {
    img.onerror = null
    img.src = '/pet/body.webp'
  }
  a.append(img)
  return a
}

/** le contour de la barre, comme tracé d'un seul geste au feutre : un trait plein dont l'épaisseur varie
 *  (plus d'encre dans un coin, plus fin ailleurs), des bords qui ondulent un peu, et un bout qui dépasse
 *  à côté du départ là où la main referme le cadre */
function barInk(seed = 11): string {
  let r = seed
  const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647
  const L = 22, R = 978, T = 10, B = 90, ry = 34, rx = 30
  type Pt = [number, number, number, number, number]
  // les morceaux du cadre (côté droit, arrondi…), chacun donne un point et sa normale ; k = numéro du morceau
  const line = (x0: number, y0: number, x1: number, y1: number, nx: number, ny: number) => ({
    len: Math.hypot(x1 - x0, y1 - y0),
    at: (t: number): number[] => [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, nx, ny],
  })
  const arc = (cx: number, cy: number, a0: number) => ({
    len: (Math.PI / 2) * ((rx + ry) / 2),
    at: (t: number) => {
      const a = a0 + (Math.PI / 2) * t
      return [cx + rx * Math.cos(a), cy + ry * Math.sin(a), Math.cos(a), Math.sin(a)]
    },
  })
  const parts = [
    line(L + rx, T, R - rx, T, 0, -1),
    arc(R - rx, T + ry, -Math.PI / 2),
    line(R, T + ry, R, B - ry, 1, 0),
    arc(R - rx, B - ry, 0),
    line(R - rx, B, L + rx, B, 0, 1),
    arc(L + rx, B - ry, Math.PI / 2),
    line(L, B - ry, L, T + ry, -1, 0),
    arc(L + rx, T + ry, Math.PI),
  ]
  const total = parts.reduce((a, q) => a + q.len, 0)
  const at = (u: number): Pt => {
    let d = (((u % 1) + 1) % 1) * total
    for (let k = 0; k < parts.length; k++) {
      if (d <= parts[k].len || k === parts.length - 1) {
        const [x, y, nx, ny] = parts[k].at(Math.min(1, d / parts[k].len))
        return [x, y, nx, ny, k]
      }
      d -= parts[k].len
    }
    return [L, T, 0, -1, 0]
  }
  // la position (0 → 1) du milieu des coins bas-droite et haut-gauche
  const mid = (k: number) => (parts.slice(0, k).reduce((a, q) => a + q.len, 0) + parts[k].len / 2) / total
  const cBR = mid(3)
  const cTL = mid(7)
  const ph = Array.from({ length: 5 }, () => rnd() * Math.PI * 2)
  const u0 = 0.36 // le départ : en haut, vers la droite
  const lap = 1.045 // un peu plus d'un tour : le bout dépasse à côté du départ
  const N = 900
  const outer: string[] = []
  const inner: string[] = []
  const f = (n: number) => n.toFixed(1)
  for (let i = 0; i < N; i++) {
    const s = i / (N - 1)
    const u = u0 + lap * s
    const [x, y, nx, ny] = at(u)
    const tau = Math.PI * 2
    // la main ne suit pas une règle : le bord ondule doucement, et le bout qui referme part un peu à côté
    let off = 2.2 * Math.sin(tau * 2 * u + ph[0]) + 1.1 * Math.sin(tau * 5 * u + ph[1])
    if (s > 0.92) off += ((s - 0.92) / 0.08) * 3
    if (s < 0.06) off -= (1 - s / 0.06) * 1.5
    // l'épaisseur : le feutre appuie plus dans le coin en bas à droite, moins sur les longs côtés
    let w = 7 + 2 * Math.sin(tau * 3 * u + ph[2]) + 1.1 * Math.sin(tau * 8 * u + ph[3])
    // plus d'encre en arrivant dans le coin en bas à droite (et un peu en haut à gauche), sans à-coup
    const near = (c: number) => {
      const d = Math.abs((((u - c) % 1) + 1.5) % 1 - 0.5) * total
      return Math.exp(-((d / 70) ** 2))
    }
    w += 4 * near(cBR) + 1.6 * near(cTL)
    const ease = (t: number) => Math.sin((Math.min(1, t) * Math.PI) / 2)
    w *= 0.3 + 0.7 * ease(s / 0.025) * ease((1 - s) / 0.05)
    const cx = x + nx * off
    const cy = y + ny * off
    outer.push(`${f(cx + (nx * w) / 2)} ${f(cy + (ny * w) / 2)}`)
    inner.push(`${f(cx - (nx * w) / 2)} ${f(cy - (ny * w) / 2)}`)
  }
  return `M${outer.join(' L')} L${inner.reverse().join(' L')} Z`
}

/** le gribouillis de la barre de chargement : un zigzag au feutre, irrégulier, comme un enfant qui colorie
 *  (hauteur, écart et penchant des traits différents à chaque fois, deux passages qui ne se superposent pas) */
function scribble(): string {
  const pass = (seed: number, lean: number) => {
    let r = seed
    const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647
    // les sommets : en bas, puis en haut un peu plus loin (le trait monte en penchant), puis en bas un peu en
    // arrière de ce sommet : des boucles étroites et penchées, d'écart et de hauteur inégaux
    const v: [number, number][] = []
    let x = 20
    while (x < 960) {
      v.push([x, 86 + rnd() * 12])
      v.push([Math.min(975, x + lean * (0.8 + rnd() * 0.35)), 4 + rnd() * 12])
      x += 44 + rnd() * 30
    }
    // une courbe douce qui passe par chaque sommet (les pointes s'arrondissent sans perdre leur hauteur)
    const f = (n: number) => n.toFixed(1)
    let d = `M${f(v[0][0])} ${f(v[0][1])}`
    for (let i = 0; i < v.length - 1; i++) {
      const p0 = v[Math.max(0, i - 1)]
      const p1 = v[i]
      const p2 = v[i + 1]
      const p3 = v[Math.min(v.length - 1, i + 2)]
      d += ` C${f(p1[0] + (p2[0] - p0[0]) / 7)} ${f(p1[1] + (p2[1] - p0[1]) / 7)} ${f(p2[0] - (p3[0] - p1[0]) / 7)} ${f(p2[1] - (p3[1] - p1[1]) / 7)} ${f(p2[0])} ${f(p2[1])}`
    }
    return d
  }
  return `<path d="${pass(7, 92)}" />`
}

/* ---------- section « cours vidéo » ---------- */

const videoSec = document.createElement('section')
videoSec.className = 'st-sec st-sec-video'
videoSec.dataset.sec = 'video'
videoSec.innerHTML = `
  <div class="st-head">
    <h1>${esc(market.name)}市场速览</h1>
    <p>${esc(company)}专属的市场课程：刘看山换上${esc(costume.outfit)}，站在黑板前，把${esc(market.name)}市场讲给你听。</p>
  </div>
  <div class="st-video">
    <div class="st-making">
      <div class="mk-wb">
        <div class="mk-ink">
          <p class="mk-h">${[...'课程加载中'].map((c, k) => `<span style="--k:${k}">${c}</span>`).join('')}<span class="mk-dots" style="--k:5"><i>.</i><i>.</i><i>.</i></span></p>
          <svg class="mk-ul" viewBox="0 0 400 20" preserveAspectRatio="none" aria-hidden="true"><path pathLength="1" d="M4 15 C 90 6, 200 4, 396 9" /></svg>
          <p class="mk-say"></p>
          <svg class="mk-book" viewBox="0 0 120 70" aria-hidden="true">
            <path pathLength="1" d="M14 60 L22 16 C40 12 52 14 60 22 C68 14 80 12 98 16 L106 60 C86 56 70 58 60 64 C50 58 34 56 14 60 Z" />
            <path pathLength="1" d="M60 22 L60 62 M30 26 C38 25 44 26 50 29 M30 34 C38 33 44 34 50 37 M30 42 C38 41 44 42 50 45 M70 29 C76 26 82 25 90 26 M70 37 C76 34 82 33 90 34 M70 45 C76 42 82 41 90 42" />
            <path pathLength="1" class="mk-rays" d="M2 22 L8 26 M0 38 L8 38 M4 52 L10 48 M118 22 L112 26 M120 38 L112 38 M116 52 L110 48" />
          </svg>
          <div class="mk-row">
            <div class="mk-bar">
              <svg class="mk-fill" viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true">${scribble()}</svg>
              <svg class="mk-out" viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true"><path d="${barInk()}" /></svg>
            </div>
            <p class="mk-pct"><b>0</b>%</p>
          </div>
        </div>
        <div class="cr-pet is-writing mk-liu"></div>
        <p class="mk-hint">不用等：左边的每一部分已经可以先看了。</p>
      </div>
    </div>
    <div class="st-player" hidden></div>
  </div>
  <div class="st-chapters"></div>
`
sections.append(videoSec)

const making = videoSec.querySelector<HTMLElement>('.st-making')!
const playerHost = videoSec.querySelector<HTMLElement>('.st-player')!
const mkSay = videoSec.querySelector<HTMLElement>('.mk-say')!
// Liu écrit la barre de chargement : il tient un feutre bleu, la pointe au bout de ce qui est déjà rempli
const mkLiu = videoSec.querySelector<HTMLElement>('.mk-liu')!
const mkMarker = Object.assign(document.createElement('span'), { className: 'cr-marker is-blue' })
void mountCostume(mkLiu, costume).then(() => {
  ;(mkLiu.querySelector<HTMLElement>('.bob') ?? mkLiu).append(mkMarker)
  placeLiu(shown)
})
/** la pointe du feutre dans l'image de Liu (comme en classe, classroom.ts) */
const MK_TIP = { x: 0.852, y: 0.37 }
function placeLiu(p: number) {
  const wb = making.querySelector<HTMLElement>('.mk-wb')!
  const bar = making.querySelector<HTMLElement>('.mk-bar')!
  const W = wb.offsetWidth
  const w = mkLiu.offsetWidth
  const h = mkLiu.offsetHeight
  if (!W || !w || !h) return
  const x = bar.offsetLeft + bar.offsetWidth * Math.max(0.03, Math.min(0.98, p))
  const y = bar.offsetTop + bar.offsetHeight * 0.5
  mkLiu.style.left = `${x - MK_TIP.x * w}px`
  mkLiu.style.top = `${y - MK_TIP.y * h}px`
}
window.addEventListener('resize', () => placeLiu(shown))

// téléphone : la liste des chapitres s'arrête au-dessus du bas de l'écran (barre d'adresse comprise) ;
// s'il y en a trop (7, 8…), elle défile dans sa boîte, avec un fondu en bas tant qu'il en reste à voir
const chapList = videoSec.querySelector<HTMLElement>('.st-chapters')!
function fitChapters() {
  if (!matchMedia('(max-width: 860px)').matches) {
    chapList.style.maxHeight = ''
    chapList.classList.remove('is-more')
    return
  }
  const screenH = Math.min(innerHeight, visualViewport?.height ?? innerHeight)
  // mesuré depuis le haut de la page : la liste tient dans le premier écran, sans rien faire défiler
  const top = chapList.getBoundingClientRect().top + scrollY
  chapList.style.maxHeight = `${Math.max(150, Math.floor(screenH - top - 16))}px`
  moreChapters()
}
function moreChapters() {
  chapList.classList.toggle('is-more', chapList.scrollTop + chapList.clientHeight < chapList.scrollHeight - 4)
}
chapList.addEventListener('scroll', moreChapters, { passive: true })
window.addEventListener('resize', fitChapters)
visualViewport?.addEventListener('resize', fitChapters)

// l'aperçu arrive : il se lance tout seul, assez tard pour que la suite soit prête quand il se termine
// (dès que le temps restant ≤ sa durée + 10 s ; décidé une fois pour toutes)
const mkHint = videoSec.querySelector<HTMLElement>('.mk-hint')!
let previewSec = 0
let previewGo = false
gotPreview = (l: Lesson) => {
  if (previewLesson || isReady) return
  previewLesson = l
  previewSec = narrationSec(l)
  checkPreview()
}
checkPreview = () => {
  if (!previewLesson || previewGo || isReady) return
  const left = serverEta === null ? 0 : serverEta - (Date.now() - etaAt) / 1000
  if (left > previewSec + 10) {
    mkHint.classList.add('is-news')
    mkHint.textContent = `课程的开头已经准备好了，大约 ${Math.ceil((left - previewSec - 10) / 5) * 5} 秒后自动开始。`
    return
  }
  // on attend que l'élève regarde la page du cours
  if (!videoSec.classList.contains('is-on') || classOpen) return
  previewGo = true
  mkHint.textContent = '开始上课！'
  enterPreview()
}

/** durée approximative de la voix de Liu sur un cours (≈ 4,5 caractères par seconde, plus les pauses) */
function narrationSec(l: Lesson): number {
  let sec = 0
  l.chapters.forEach((c) =>
    c.scenes.forEach((sc) => {
      sec += 0.9
      sc.lines.forEach((t) => (sec += t.length / 4.5 + 0.35))
    }),
  )
  return sec
}

function enterPreview() {
  if (!previewLesson || classOpen) return
  if (isReady) return enterClass()
  classOpen = true
  void document.documentElement.requestFullscreen?.().catch(() => undefined)
  openClassroom({
    lesson: previewLesson,
    costume,
    flag,
    project,
    logo,
    links: [
      { label: '刘看山助手', href: '#chat' },
      { label: '返回工作室', href: '#video' },
    ],
    then: {
      text: '刘看山正在读当地网友的讨论…',
      progress: buildProgress,
      wait: fullReady,
      go: () => enterClass(afterPreview()),
    },
    onClose: () => (classOpen = false),
  })
}

/** où reprendre le cours complet après l'aperçu : la scène qui suit « 知乎上的看法 » */
function afterPreview(): { ci: number; si: number } | undefined {
  if (!lesson) return undefined
  const ci = lesson.chapters.findIndex((c) => c.id === 'zhihu')
  if (ci < 0) return undefined
  if (lesson.chapters[ci].scenes.length > 1) return { ci, si: 1 }
  return lesson.chapters[ci + 1] ? { ci: ci + 1, si: 0 } : { ci, si: 0 }
}

let classOpen = false
let roadmap: { refresh: () => void } | null = null
const logo = draft?.logo ?? (draft?.analysisId ? logoUrl(draft.analysisId) : null)
// le logo de l'entreprise en haut à gauche, à la place du nom : ses marges vides (blanches ou transparentes) sont
// coupées, pour qu'il s'affiche grand et net ; s'il n'y en a pas, le nom de la marque en texte
if (logo) {
  const img = new Image()
  img.alt = ''
  img.draggable = false
  img.onload = () => {
    const t = trimLogo(img)
    // un logo tout blanc ou vide : on garde le nom (sinon un vide, puis le trait et le drapeau)
    if (!t) return
    const box = $('.st-project-logo')
    box.replaceChildren(t)
    box.closest('.st-project')!.classList.add('has-logo')
  }
  img.src = logo
}
/** coupe les bords vides d'un logo (fond blanc ou transparent) ; renvoie l'image d'origine si impossible */
function trimLogo(img: HTMLImageElement): HTMLImageElement | null {
  try {
    const W = img.naturalWidth
    const H = img.naturalHeight
    const cv = document.createElement('canvas')
    cv.width = W
    cv.height = H
    const g = cv.getContext('2d', { willReadFrequently: true })!
    g.drawImage(img, 0, 0)
    const d = g.getImageData(0, 0, W, H).data
    const empty = (i: number) => d[i + 3] < 16 || (d[i] > 244 && d[i + 1] > 244 && d[i + 2] > 244)
    let x0 = W
    let y0 = H
    let x1 = -1
    let y1 = -1
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++)
        if (!empty((y * W + x) * 4)) {
          if (x < x0) x0 = x
          if (x > x1) x1 = x
          if (y < y0) y0 = y
          if (y > y1) y1 = y
        }
    if (x1 < 0) return null
    if (x1 - x0 > W * 0.97 && y1 - y0 > H * 0.97) return img
    const pad = 2
    x0 = Math.max(0, x0 - pad)
    y0 = Math.max(0, y0 - pad)
    x1 = Math.min(W - 1, x1 + pad)
    y1 = Math.min(H - 1, y1 + pad)
    const out = document.createElement('canvas')
    out.width = x1 - x0 + 1
    out.height = y1 - y0 + 1
    const og = out.getContext('2d')!
    og.drawImage(cv, x0, y0, out.width, out.height, 0, 0, out.width, out.height)
    // logo sur fond blanc : le blanc devient transparent (bords adoucis), pour qu'il se pose sur la plaque
    const px = og.getImageData(0, 0, out.width, out.height)
    const q = px.data
    const n = q.length / 4
    let white = 0
    let edge = 0
    for (let k = 0; k < n; k++) {
      const x = k % out.width
      const y = (k / out.width) | 0
      if (x > 0 && y > 0 && x < out.width - 1 && y < out.height - 1) continue
      edge++
      if (q[k * 4 + 3] > 200 && Math.min(q[k * 4], q[k * 4 + 1], q[k * 4 + 2]) > 235) white++
    }
    if (white > edge * 0.6) {
      for (let k = 0; k < n; k++) {
        const m = Math.min(q[k * 4], q[k * 4 + 1], q[k * 4 + 2])
        q[k * 4 + 3] = Math.min(q[k * 4 + 3], Math.max(0, Math.min(255, (255 - m) * 4)))
      }
      og.putImageData(px, 0, 0)
    }
    const t = new Image()
    t.alt = ''
    t.draggable = false
    t.src = out.toDataURL('image/png')
    return t
  } catch {
    return img
  }
}
$('.st-project-flag').append(flagStatic(flag))
/** le petit bouton flèche : ouvre le site de la marque (s'il y en a un) */
function setSite(url: string | null | undefined) {
  const a = $<HTMLAnchorElement>('.st-project-go')
  const u = url?.trim()
  a.hidden = !u
  if (u) a.href = /^https?:\/\//.test(u) ? u : `https://${u}`
}
setSite(draft?.url)

/** ouvre la salle de classe (plein écran), éventuellement à une partie précise */
function enterClass(start?: { ci: number; si: number }) {
  if (!lesson || classOpen) return
  classOpen = true
  // vrai plein écran si le navigateur l'accepte (après un clic)
  void document.documentElement.requestFullscreen?.().catch(() => undefined)
  openClassroom({
    lesson,
    costume,
    flag,
    project,
    logo,
    start,
    extra: { label: '生成上架文案', href: '#listing' },
    links: [
      { label: `${goWord(market)}路线图`, href: '#roadmap' },
      { label: '课程详细内容', href: '#overview' },
      { label: '实战演练：把产品卖出去', href: '#practice' },
      { label: '上架文案：一键写好各平台文案', href: '#listing' },
      { label: '刘看山助手', href: '#chat' },
      { label: '微信助手', href: '#wechat' },
      { label: '返回工作室', href: '#video' },
    ],
    onClose: () => (classOpen = false),
  })
}
let lesson: Lesson | null = null

/* ---------- une page par partie du cours ---------- */

/** une citation : « 答主（知乎） » → nom + plateforme ; avec un lien, la carte ouvre la discussion d'origine */
const quoteHtml = (q: Quote) => {
  const m = q.user.match(/^(.*?)[（(]([^）)]+)[）)]$/)
  // « 亚马逊买家评价 · www.amazon.com » : avis Amazon, sans nom d'auteur
  const amazon = /亚马逊|amazon/i.test(q.user)
  // forums locaux : « Mumsnet · mumsnet.com », « 网页 · dealabs.com » (sans nom d'auteur)
  const forum = !m && !amazon && / · /.test(q.user) ? q.user.split(' · ') : null
  const site = forum ? (forum[0] === '网页' ? forum[1] : forum[0]) : null
  const name = amazon ? '亚马逊买家' : site ? `${site} 网友` : m ? m[1] || m[2] : q.user
  const where = amazon ? '亚马逊' : site ? site : m ? m[2].split(' · ')[0] : '知乎'
  const zh = where === '知乎'
  const inner = `
    <figcaption><span class="st-avatar">${esc(name.slice(0, 1))}</span><b>${esc(name)}</b><small>${zh ? '知乎答主' : where === '小红书' ? '小红书博主' : esc(where)}</small></figcaption>
    <blockquote>${esc(q.text)}</blockquote>
    <span class="st-votes">${I.like}${q.votes.toLocaleString('zh-CN')} ${zh ? '赞同' : '赞'}${q.url ? `<em class="st-quote-go">${zh ? '在知乎查看' : where === '小红书' ? '在小红书查看' : '查看原文'} →</em>` : ''}</span>`
  return q.url
    ? `<a class="st-quote is-link" href="${esc(q.url)}" target="_blank" rel="noopener noreferrer">${inner}</a>`
    : `<figure class="st-quote">${inner}</figure>`
}

const personaHtml = (p: Persona, i: number) => `
  <article class="st-persona" style="--i:${i}">
    <header><b>${esc(p.name)}</b><span>${esc(p.age)}</span><em>${p.share}%</em></header>
    <span class="st-share"><i style="width:${p.share}%"></i></span>
    <dl>
      <dt>预算</dt><dd>${esc(p.budget)}</dd>
      <dt>购买习惯</dt><dd>${p.habits.map(esc).join('<br>')}</dd>
      <dt>决策方式</dt><dd>${p.behaviors.map(esc).join('<br>')}</dd>
      <dt>打动他们</dt><dd>${p.triggers.map((x) => `<span class="st-tag">${esc(x)}</span>`).join('')}</dd>
    </dl>
  </article>`

function chapterSection(l: Lesson, c: Chapter, ci: number) {
  const s = document.createElement('section')
  s.className = 'st-sec'
  s.dataset.sec = c.id
  s.innerHTML = `
    <div class="st-head">
      <h1><span class="st-num">${ci + 1}</span>${esc(market.name)}${esc(c.title)}</h1>
      <p>${esc(c.sub)}</p>
      <button class="st-watch" type="button" data-ci="${ci}" data-si="0">${I.play}<span>在课程中观看这一节</span></button>
    </div>
    <div class="st-kpis">
      ${c.kpis
        .map(
          (k, j) => `<div class="st-kpi" style="--i:${j}"><small>${esc(k.label)}</small><b>${esc(k.value)}</b>${k.delta ? `<em>${I.up}${esc(k.delta)}</em>` : ''}</div>`,
        )
        .join('')}
    </div>
    <div class="st-parts"></div>
    ${c.personas ? `<p class="st-card-h st-block-h">人群画像（详细）</p><div class="st-personas">${c.personas.map(personaHtml).join('')}</div>` : ''}
    <p class="st-card-h st-block-h">知乎上的真实讨论</p>
    <div class="st-quotes">${c.quotes.map(quoteHtml).join('')}</div>
  `
  // chaque scène : la capture du tableau, ce que dit le personnage, les points détaillés
  const parts = s.querySelector('.st-parts')!
  c.scenes.forEach((sc, si) => {
    const part = document.createElement('article')
    part.className = 'st-part'
    part.style.setProperty('--i', String(si))
    part.innerHTML = `
      <button class="st-cap" type="button" data-ci="${ci}" data-si="${si}" aria-label="从这里播放">
        <span class="st-cap-play">${I.play}</span>
      </button>
      <div class="st-part-txt">
        <p class="st-part-n">${ci + 1}.${si + 1}</p>
        <h2>${esc(sc.title)}</h2>
        <blockquote class="st-said">${I.mic}<span>${sc.lines.map(esc).join('')}</span></blockquote>
        <ul class="st-points">${sc.points.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
        ${proofsHtml(l, sc)}
        ${/须知/.test(sc.title) ? rulesHtml(l) : ''}
      </div>`
    part.querySelector('.st-cap')!.prepend(renderBoard(l, ci, si, flag))
    parts.append(part)
  })
  return s
}

/** sous une scène : les chiffres qui ont leurs preuves (« 查看依据 ») */
function proofsHtml(l: Lesson, sc: Scene) {
  const v = sc.visual
  const labels = v.kind === 'hbars' ? v.items.map((x) => x.label) : v.kind === 'list' ? v.items.map((x) => x.title) : []
  const found = labels.map((x) => proofOf(l, x)).filter((p): p is Proof => !!p)
  if (!found.length) return ''
  return `<div class="st-proofs"><small>数据依据</small>${found
    .map((p) => `<button type="button" class="st-proof" data-proof="${esc(p.label)}"><b>${esc(p.label)}</b><span>${esc(proofLine(p))}</span><em>查看 →</em></button>`)
    .join('')}</div>`
}

/** « 出海须知 » : chaque règle avec ses sources officielles */
function rulesHtml(l: Lesson) {
  if (!l.rules?.length) return ''
  return `<div class="st-rules"><p class="st-rules-h">${I.shield}<b>规则与来源</b><small>公开资料，非网友原声</small></p>${l.rules
    .map(
      (r) => `
      <div class="st-rule">
        <b>${esc(r.topic)}</b>
        <p>${esc(r.text)}</p>
        ${r.action ? `<p class="st-rule-do">→ ${esc(r.action)}</p>` : ''}
        ${r.sources.length ? `<p class="st-rule-src">${r.sources.map((x) => `<a href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">${esc(x.title || hostOf(x.url))}</a>`).join('')}</p>` : ''}
      </div>`,
    )
    .join('')}</div>`
}
const hostOf = (u: string) => {
  try {
    return new URL(u).hostname.replace(/^www\./, '')
  } catch {
    return u
  }
}

/* ---------- 实战演练 : le visual novel de vente ---------- */

function practiceSection(l: Lesson) {
  const s = document.createElement('section')
  s.className = 'st-sec'
  s.dataset.sec = 'practice'
  // aperçu flouté du visual novel : le décor du pays, un client et Liu derrière la table
  const hasArt = ['de', 'fr', 'us', 'gb', 'in'].includes(market.id)
  s.innerHTML = `
    <div class="st-head">
      <h1>实战演练</h1>
      <p>${l.basics ? `课程学完了，来${esc(market.name)}试试身手：当地顾客会问你规则、物流、付款这些基本功，选对回答，就能成交。` : l.lite ? `课程学完了，来${esc(market.name)}试试身手：当地顾客会拿课程里讲到的顾虑来问你，选对回答，就能成交。` : `课程学完了，来${esc(market.name)}试试身手：当地顾客会拿课程里的真实顾虑来问你，选对回答，就能成交。`}</p>
    </div>
    <div class="st-vnp-wrap">
      <span class="st-vnp-liu" aria-hidden="true"><img src="/pet-wave/body.webp" alt="" draggable="false" /><img class="st-vnp-eye" src="/pet-wave/eye-open.webp" alt="" draggable="false" /><img class="st-vnp-shut" src="/pet-wave/eye-closed.webp" alt="" draggable="false" /></span>
      <button type="button" class="st-vnp${hasArt ? ' has-art' : ''}" aria-label="开始演练">
        <span class="st-vnp-scene" aria-hidden="true">
          ${hasArt ? `<img class="st-vnp-bg" src="${vnAsset(market.id, 'bg')}" alt="" draggable="false" /><img class="st-vnp-who" src="${vnAsset(market.id, 'f')}" alt="" draggable="false" />` : ''}
          <img class="st-vnp-me" src="/pet-curious/body.webp" alt="" draggable="false" />
          <span class="st-vnp-box"><i></i><i></i></span>
        </span>
        <span class="st-vnp-c">
          <span class="st-vnp-play">${I.play}</span>
          <b>开始演练</b>
          <small><mark>约 3 分钟 · 2 位顾客 · 4 个问题</mark></small>
        </span>
      </button>
    </div>
    <p class="st-vnp-note">${l.basics ? `把产品卖给${esc(market.name)}的顾客：问题来自${esc(market.name)}出海基础包，刘看山在旁边给你点评，还会拿出官方依据。` : l.lite ? `把产品卖给${esc(market.name)}的顾客：问题根据这份课程现场生成，刘看山在旁边给你点评。` : `把产品卖给${esc(market.name)}的顾客：每位顾客的问题都来自课程里统计过的真实评价，刘看山在旁边给你点评，还会拿出依据。`}</p>`
  s.querySelector('.st-vnp')!.addEventListener('click', () => {
    klack(0)
    enterFullscreen()
    const lessonId = savedProduction(market.id, company, draft?.analysisId ?? null)
    void serverLesson.then((fromServer) =>
      openPractice({ lesson: l, costume, lessonId: fromServer ? lessonId : null, companyId: draft?.companyId ?? null }),
    )
  })
  return s
}

/** d'où vient une citation : Zhihu, Amazon, un forum local… (même lecture que `quoteHtml`) */
function quoteSource(q: Quote) {
  const m = q.user.match(/^(.*?)[（(]([^）)]+)[）)]$/)
  const amazon = /亚马逊|amazon/i.test(q.user)
  const forum = !m && !amazon && / · /.test(q.user) ? q.user.split(' · ') : null
  const site = forum ? (forum[0] === '网页' ? forum[1] : forum[0]) : null
  const name = amazon ? '亚马逊买家' : site ? `${site} 网友` : m ? m[1] || m[2] : q.user
  const where = amazon ? '亚马逊' : site ? site : m ? m[2].split(' · ')[0] : '知乎'
  return { name, where }
}

/** la marque d'une source : son logo en SVG (dessiné ici, pas de fichier à charger) ; un globe pour les autres sites */
const SOURCE_LOGO: Record<string, { bg: string; svg: string }> = {
  // le logo de l'appli 知乎 : « 知乎 » en blanc, très gras, sur bleu
  知乎: {
    bg: '#0066ff',
    svg: '<svg viewBox="0 0 24 24"><text x="12" y="15.4" text-anchor="middle" font-size="8.6" font-weight="900" letter-spacing="-0.3" fill="#fff" font-family="PingFang SC, Hiragino Sans GB, Microsoft YaHei, sans-serif">知乎</text></svg>',
  },
  // Amazon : le sourire-flèche orange sur fond bleu nuit
  亚马逊: {
    bg: '#232f3e',
    svg: '<svg viewBox="0 0 24 24" fill="none" stroke="#ff9900" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 13.2c4.6 3.1 10.4 3.1 15 0"/><path d="M16.6 12.1l2.9 1.1-.7 3"/></svg>',
  },
  // Reddit : la tête de Snoo blanche sur rond orange
  Reddit: {
    bg: '#ff4500',
    svg: '<svg viewBox="0 0 24 24"><path d="M12 9.3l1.2-4.4 3.2.8" fill="none" stroke="#fff" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="17.2" cy="6" r="1.4" fill="#fff"/><circle cx="6" cy="11.6" r="1.8" fill="#fff"/><circle cx="18" cy="11.6" r="1.8" fill="#fff"/><ellipse cx="12" cy="14.2" rx="7" ry="5" fill="#fff"/><circle cx="9.4" cy="13.4" r="1.15" fill="#ff4500"/><circle cx="14.6" cy="13.4" r="1.15" fill="#ff4500"/><path d="M9.6 16.2c1.4 1 3.4 1 4.8 0" fill="none" stroke="#ff4500" stroke-width="1" stroke-linecap="round"/></svg>',
  },
  // 小红书 : le mot en blanc sur rouge
  小红书: {
    bg: '#ff2442',
    svg: '<svg viewBox="0 0 24 24"><text x="12" y="14.6" text-anchor="middle" font-size="6.4" font-weight="800" fill="#fff" font-family="PingFang SC, Microsoft YaHei, sans-serif">小红书</text></svg>',
  },
  // Mumsnet : la bulle de discussion
  Mumsnet: {
    bg: '#3c8dbc',
    svg: '<svg viewBox="0 0 24 24" fill="#fff"><path d="M5 7.5A2.5 2.5 0 0 1 7.5 5h9A2.5 2.5 0 0 1 19 7.5v6a2.5 2.5 0 0 1-2.5 2.5H11l-3.6 3v-3h0A2.4 2.4 0 0 1 5 13.5Z"/></svg>',
  },
}
const GLOBE =
  '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="1.6" stroke-linecap="round"><circle cx="12" cy="12" r="7"/><path d="M5 12h14M12 5c2 2 2.8 4.4 2.8 7S14 17 12 19c-2-2-2.8-4.4-2.8-7S10 7 12 5Z"/></svg>'
const sourceMark = (where: string) => {
  const logo = SOURCE_LOGO[where]
  return `<span class="vo-mark" style="--tint:${logo?.bg ?? '#64748b'}" title="${esc(where)}" aria-hidden="true">${logo?.svg ?? GLOBE}</span>`
}

/* ---------- 原文出处 : les sources du cours, triées par source et par sujet ---------- */

function zhihuSection(l: Lesson) {
  const s = document.createElement('section')
  s.className = 'st-sec st-sec-voices'
  s.dataset.sec = 'voices'
  // toutes les citations du cours, sans doublon (la même phrase revient parfois dans plusieurs chapitres)
  const seen = new Set<string>()
  const all = l.chapters
    .flatMap((c, ci) => c.quotes.map((q) => ({ q, ci, src: quoteSource(q) })))
    .filter(({ q }) => {
      const k = q.text.trim()
      if (seen.has(k)) return false
      seen.add(k)
      return true
    })
  // les sources : Zhihu d'abord, puis de la plus citée à la moins citée
  const sources = [...new Set(all.map((x) => x.src.where))]
    .map((w) => ({ w, n: all.filter((x) => x.src.where === w).length }))
    .sort((a, b) => Number(b.w === '知乎') - Number(a.w === '知乎') || b.n - a.n)
  const chapters = l.chapters.map((c, ci) => ({ c, ci, n: all.filter((x) => x.ci === ci).length })).filter((x) => x.n)
  const votes = all.reduce((t, x) => t + x.q.votes, 0)

  s.innerHTML = `
    <header class="vo-hero">
      <span class="vo-liu" aria-hidden="true"><img src="/pet-scope/body.webp" alt="" draggable="false" /><img src="/pet-scope/eye-open.webp" alt="" draggable="false" /></span>
      <h1>原文出处</h1>
      <p>这门课的每一个结论，都有出处。这里是刘看山读过的真实讨论：知乎回答、电商评价、${esc(market.name)}本地论坛。点开任何一条，都能看到原文。</p>
      <p class="vo-stats"><span><b>${all.length}</b> 条讨论</span><span><b>${sources.length}</b> 个来源</span><span><b>${votes.toLocaleString('zh-CN')}</b> 个赞同</span></p>
    </header>
    <div class="vo-sources" role="group" aria-label="按来源筛选">
      ${sources
        .map(
          ({ w, n }) =>
            `<button type="button" class="vo-src" data-src="${esc(w)}" aria-pressed="false">${sourceMark(w)}<span><b>${esc(w)}</b><small>${n} 条</small></span></button>`,
        )
        .join('')}
    </div>
    <nav class="vo-tabs" aria-label="按话题筛选">
      <button type="button" class="vo-tab is-on" data-ci="">全部<small>${all.length}</small></button>
      ${chapters.map(({ c, ci, n }) => `<button type="button" class="vo-tab" data-ci="${ci}">${esc(c.title)}<small>${n}</small></button>`).join('')}
    </nav>
    <div class="vo-list" aria-live="polite"></div>
    <p class="vo-note">示例内容：接入真实数据后，这里会显示刘看山为你的课程实际读到的讨论。</p>`

  const list = s.querySelector<HTMLElement>('.vo-list')!
  let src: string | null = null
  let topic: number | null = null

  const card = ({ q, src: o }: (typeof all)[number], i: number) => {
    const zh = o.where === '知乎'
    const inner = `
      <p class="vo-text">${esc(q.text)}</p>
      <footer>
        ${sourceMark(o.where)}
        <span class="vo-who"><b>${esc(o.name)}</b><small>${zh ? '知乎答主' : esc(o.where)}</small></span>
        ${q.votes ? `<span class="vo-votes">${I.like}${q.votes.toLocaleString('zh-CN')}</span>` : ''}
        ${q.url ? `<span class="vo-go" aria-hidden="true">${zh ? '看原文' : '原文'} ↗</span>` : ''}
      </footer>`
    return q.url
      ? `<a class="vo-card" style="--i:${i}" href="${esc(q.url)}" target="_blank" rel="noopener noreferrer">${inner}</a>`
      : `<figure class="vo-card" style="--i:${i}">${inner}</figure>`
  }

  function draw() {
    const pick = all.filter((x) => (src === null || x.src.where === src) && (topic === null || x.ci === topic))
    if (!pick.length) {
      list.innerHTML = '<p class="vo-empty">这个话题下没有这个来源的讨论。</p>'
      return
    }
    // par sujet (dans l'ordre du cours), et dans chaque sujet : Zhihu d'abord, puis les plus approuvées
    const groups = chapters
      .map(({ c, ci }) => ({ c, items: pick.filter((x) => x.ci === ci).sort((a, b) => Number(b.src.where === '知乎') - Number(a.src.where === '知乎') || b.q.votes - a.q.votes) }))
      .filter((g) => g.items.length)
    let i = 0
    list.innerHTML = groups
      .map(
        (g) => `<section class="vo-group">
          <h2>${esc(g.c.title)}<small>${g.items.length}</small></h2>
          <div class="vo-grid">${g.items.map((x) => card(x, i++)).join('')}</div>
        </section>`,
      )
      .join('')
  }

  s.querySelector('.vo-sources')!.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('.vo-src')
    if (!b) return
    src = src === b.dataset.src ? null : b.dataset.src!
    s.querySelectorAll<HTMLButtonElement>('.vo-src').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.src === src)))
    draw()
  })
  s.querySelector('.vo-tabs')!.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('.vo-tab')
    if (!b) return
    topic = b.dataset.ci ? Number(b.dataset.ci) : null
    s.querySelectorAll('.vo-tab').forEach((x) => x.classList.toggle('is-on', x === b))
    b.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' })
    draw()
  })
  draw()
  return s
}

/* ---------- 刘看山助手 : discussion (réponses d'exemple) ---------- */

/** une réponse du moteur à une question du chat (POST /api/tools/:lessonJobId/ask, server/src/lib/tools.ts) */
interface ChatAnswer {
  answer: string
  points: { text: string; evidence: { id: string; platform: string; title: string; url: string | null; text: string }[] }[]
  followUps: string[]
  grounded: boolean
  source: { kind: 'engine' | 'live' | 'rules'; sample: number; zhihu: number; live: number }
}
const CH_PLATFORM: Record<string, string> = { amazon: '亚马逊评价', reddit: 'Reddit', zhihu: '知乎', quora: 'Quora', rule: '官方规定', insight: '引擎结论', tiktok: 'TikTok', youtube: 'YouTube', xiaohongshu: '小红书' }

function chatSection(l: Lesson, jobOf: () => string | null = () => null) {
  const s = document.createElement('section')
  s.className = 'st-sec st-sec-chat'
  s.dataset.sec = 'chat'
  const asks = [`${market.name}消费者的预算是多少？`, '我应该先上哪个渠道？', '我的产品该怎么定价？', `帮我写一句面向${market.name}市场的广告语`]
  const docs = l.chapters.reduce((a, c) => a + c.scenes.length, 0)
  // façon ChatGPT : au début, l'orbe et la question au milieu de l'écran, le champ juste dessous ;
  // dès la première question, la conversation prend la place et le champ glisse en bas
  s.innerHTML = `
    <div class="st-head ch-head"><h1>刘看山助手</h1></div>
    <div class="ch is-empty">
      <div class="ch-hero">
        <span class="ch-pet" aria-hidden="true"></span>
        <h2>${esc(market.name)}市场，想问点什么？</h2>
        <p>刘看山读完了${esc(market.name)}市场的 ${docs} 份资料，数据、消费者、渠道都可以问。</p>
      </div>
      <div class="ch-list" aria-live="polite"><div class="ch-col"></div></div>
      <div class="ch-dock">
        <form class="ch-form neon-bar is-big"><input type="text" placeholder="问问${esc(market.name)}市场的任何问题…" /><button type="submit" aria-label="发送">${I.send}</button></form>
        <div class="ch-asks">${asks.map((a, i) => `<button type="button" style="--i:${i}">${esc(a)}</button>`).join('')}</div>
        <p class="ch-hint">回答来自分析引擎：当地评价、知乎讨论和官方规定，每条都附出处。</p>
      </div>
    </div>`
  const ch = s.querySelector<HTMLElement>('.ch')!
  const list = s.querySelector<HTMLElement>('.ch-list')!
  const col = s.querySelector<HTMLElement>('.ch-col')!
  const dock = s.querySelector<HTMLElement>('.ch-dock')!
  const form = s.querySelector<HTMLFormElement>('.ch-form')!
  const input = form.querySelector('input')!
  attachMic(form, input)
  // Liu (le blanc habituel, qui salue) en grand au milieu tant qu'on n'a rien demandé ; la peluche reste en petit devant chaque réponse
  const heroPet = mountMascot(s.querySelector<HTMLElement>('.ch-pet')!, WAVE)

  const add = (who: 'me' | 'bot', html: string, type = false) => {
    const m = document.createElement('div')
    m.className = `ch-msg is-${who}`
    const b = document.createElement('div')
    b.className = 'ch-bubble'
    b.innerHTML = html
    let pet: { think: (on: boolean) => void } | null = null
    if (who === 'bot') {
      const ava = document.createElement('span')
      ava.className = 'ch-ava'
      ava.setAttribute('aria-hidden', 'true')
      m.append(ava)
      mountMascot(ava, WAVE)
      pet = { think: (on) => ava.classList.toggle('is-thinking', on) }
    }
    m.append(b)
    col.append(m)
    list.scrollTo({ top: list.scrollHeight, behavior: 'smooth' })
    if (type) typeOut(b, { step: 22 })
    return { m, b, pet }
  }

  /** première question : le champ glisse du milieu vers le bas (animation FLIP) */
  function leaveEmpty() {
    if (!ch.classList.contains('is-empty')) return
    heroPet.destroy()
    const from = dock.getBoundingClientRect().top
    ch.classList.remove('is-empty')
    const dy = from - dock.getBoundingClientRect().top
    if (dy && !matchMedia('(prefers-reduced-motion: reduce)').matches)
      dock.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 520, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' })
  }

  /** la réponse du moteur, en HTML ; null → réponse d'exemple tirée du cours (cours simulé, serveur injoignable, limite) */
  async function engineAnswer(q: string): Promise<string | null> {
    const job = jobOf()
    if (!job) return null
    try {
      const r = await fetch(`/api/tools/${encodeURIComponent(job)}/ask`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ text: q.slice(0, 500) }),
        signal: AbortSignal.timeout(60000),
      })
      if (!r.ok) return null
      const d = (await r.json()) as ChatAnswer
      if (!d.answer) return null
      const label = (e: ChatAnswer['points'][number]['evidence'][number]) =>
        `${CH_PLATFORM[e.platform] ?? e.platform}${e.title && e.platform !== 'insight' ? ` · ${e.title.length > 16 ? `${e.title.slice(0, 16)}…` : e.title}` : ''}`
      const points = d.points
        .map(
          (x) =>
            `<li>${esc(x.text)}${
              x.evidence.length
                ? `<span class="ch-ev">${x.evidence.map((e) => (e.url ? `<a href="${esc(e.url)}" target="_blank" rel="noopener">${esc(label(e))}</a>` : `<span>${esc(label(e))}</span>`)).join('')}</span>`
                : '<span class="ch-none">证据不足</span>'
            }</li>`,
        )
        .join('')
      const src = [d.source.kind === 'live' || d.source.live ? '实时知乎 + 分析引擎' : '分析引擎', d.source.sample ? `${d.source.sample} 条当地评价` : '', d.source.zhihu ? `${d.source.zhihu} 条知乎讨论` : '']
        .filter(Boolean)
        .join(' · ')
      return `<p>${esc(d.answer)}</p>${points ? `<ul class="ch-points">${points}</ul>` : ''}<p class="ch-src">依据：<mark>${esc(src)}</mark></p>${
        d.followUps.length ? `<div class="ch-follow">${d.followUps.map((f) => `<button type="button">${esc(f)}</button>`).join('')}</div>` : ''
      }`
    } catch {
      return null
    }
  }

  let busyChat = false
  async function ask(q: string) {
    if (!q.trim() || busyChat) return
    busyChat = true
    leaveEmpty()
    add('me', esc(q))
    // pendant qu'il « réfléchit », Liu sautille ; puis la réponse s'écrit à côté de lui
    const { b, pet } = add('bot', '<span class="ch-think">刘看山正在翻当地评价和知乎讨论…</span>')
    pet?.think(true)
    ch.classList.add('is-busy')
    neonBusy(form, true)
    const html = await engineAnswer(q)
    if (!html) await new Promise((r) => window.setTimeout(r, 900))
    ch.classList.remove('is-busy')
    pet?.think(false)
    b.innerHTML = html ?? `${answerHtml(l, q)}<p class="ch-src">示例回答：根据课程内容整理${jobOf() ? '（分析引擎暂时没有回应）' : ''}</p>`
    // les questions suivantes arrivent une fois la réponse écrite (sinon des boutons vides pendant la frappe)
    const follow = b.querySelector('.ch-follow')
    follow?.remove()
    typeOut(b, { step: 22 })
    const typing = Math.min(6000, (b.textContent ?? '').length * 22 + 300)
    // l'orbe reste tant que la réponse s'écrit
    window.setTimeout(() => {
      neonBusy(form, false)
      if (follow) {
        b.append(follow)
        list.scrollTo({ top: list.scrollHeight, behavior: 'smooth' })
      }
    }, typing)
    busyChat = false
  }
  form.addEventListener('submit', (e) => {
    e.preventDefault()
    const q = input.value
    input.value = ''
    void ask(q)
  })
  s.querySelector('.ch-asks')!.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('button')
    if (b) void ask(b.textContent ?? '')
  })
  // les questions suivantes proposées sous une réponse
  col.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('.ch-follow button')
    if (b) void ask(b.textContent ?? '')
  })
  return s
}

/* ---------- 微信助手 : réglages + aperçu ----------
   Réservé au jury : le compte WeChat de test est commun, un 周报 part chez tout le monde en même temps. Le jury
   ouvre le studio avec « ?jury=zhihu » (retenu ensuite dans ce navigateur, « ?jury=0 » pour l'oublier) ; les
   autres voient la rubrique, mais la page dit « 评委专享 · 开发中 ». */

function wechatLocked() {
  const s = document.createElement('section')
  s.className = 'st-sec st-sec-wechat'
  s.dataset.sec = 'wechat'
  s.innerHTML = `
    <div class="st-head"><h1>微信助手</h1><p>每周把${esc(market.name)}市场的新规则、对手动态和知乎热议，直接发到你的微信。</p></div>
    <div class="wx-lock">
      <span class="wx-lock-i">${wechatLogo(34, '#fff', '#07c160')}</span>
      <p class="wx-lock-k">评委专享 · 开发中</p>
      <h2>内测中，暂时只对评审团开放</h2>
      <p>现在所有人共用同一个微信测试号：一份周报发出去，每个人会同时收到。等每家公司都能绑定自己的微信，我们就向所有人开放。</p>
      <button type="button" class="wx-lock-go">先去看${esc(goWord(market))}路线图</button>
    </div>`
  s.querySelector('.wx-lock-go')!.addEventListener('click', () => show('roadmap'))
  return s
}

function wechatSection(l: Lesson) {
  if (!JURY) return wechatLocked()
  const s = document.createElement('section')
  s.className = 'st-sec st-sec-wechat'
  s.dataset.sec = 'wechat'
  const KEY = `wechat-agent:${market.id}`
  // le周报 hebdomadaire (ai/watch.ts, envoyé par le serveur) : 4 rubriques, un jour et une heure
  const FEEDS = [
    { id: 'rules', label: '规则变化', icon: '📜', text: '关税、认证、退货等规定的调整' },
    { id: 'competitors', label: '竞争对手', icon: '🏪', text: '对手的新品、降价和新动作' },
    { id: 'news', label: '行业动态', icon: '📰', text: '市场新闻和消费新趋势' },
    { id: 'zhihu', label: '知乎热议', icon: '💬', text: '和你的产品相关的新讨论' },
  ]
  const DAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']
  const defaults = { name: `${market.name}市场助手`, tone: 'friendly', day: 1, time: '08:00', topics: FEEDS.map((f) => f.id) }
  let cfg = defaults
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<typeof defaults> & { feeds?: unknown }
    // anciens réglages (« feeds » quotidiens) : on garde le nom, le ton et l'heure, les rubriques repartent de zéro
    cfg = { ...defaults, ...saved, topics: Array.isArray(saved.topics) ? saved.topics.filter((t) => FEEDS.some((f) => f.id === t)) : defaults.topics }
    delete (cfg as { feeds?: unknown }).feeds
  } catch {
    // réglages illisibles : valeurs par défaut
  }
  const TONES = [
    { id: 'pro', label: '专业' },
    { id: 'friendly', label: '亲切' },
    { id: 'fun', label: '幽默' },
  ]
  // QR code d'exemple (motif décoratif, pas un vrai code)
  const qr = (() => {
    let cells = ''
    let seed = 7
    for (let y = 0; y < 21; y++)
      for (let x = 0; x < 21; x++) {
        seed = (seed * 9301 + 49297) % 233280
        const finder = (x < 8 && y < 8) || (x > 12 && y < 8) || (x < 8 && y > 12)
        if (!finder && seed / 233280 > 0.52) cells += `<rect x="${x}" y="${y}" width="1" height="1"/>`
      }
    const f = (x: number, y: number) =>
      `<path d="M${x} ${y}h7v7h-7Z M${x + 1} ${y + 1}v5h5v-5Z" fill-rule="evenodd"/><rect x="${x + 2}" y="${y + 2}" width="3" height="3"/>`
    return `<svg viewBox="0 0 21 21" fill="currentColor" shape-rendering="crispEdges">${cells}${f(0, 0)}${f(14, 0)}${f(0, 14)}</svg>`
  })()

  s.innerHTML = `
    <div class="st-head">
      <h1>接上你的微信助手</h1>
      <p>把刘看山带进微信：它每周替你盯着${esc(market.name)}市场，把规则变化、对手动作和新讨论整理成一份周报发给你。</p>
    </div>
    <div class="wx wx2">
      <form class="wx-form">
        <ol class="wx2-steps">
          <li>
            <span class="wx2-n">1</span>
            <div class="wx2-body"><b>周报里看什么？</b>
              <div class="wx2-chips wx2-topics">${FEEDS.map((f) => `<label class="wx2-chip wx2-topic"><input type="checkbox" value="${f.id}" />${f.label}</label>`).join('')}</div>
              <small>可以多选，手机预览会跟着变。</small>
            </div>
          </li>
          <li>
            <span class="wx2-n">2</span>
            <div class="wx2-body"><b>它怎么跟你说话？</b>
              <div class="wx2-chips wx2-tones">${TONES.map((x) => `<button type="button" class="wx2-chip" data-tone="${x.id}">${x.label}</button>`).join('')}</div>
            </div>
          </li>
          <li>
            <span class="wx2-n">3</span>
            <div class="wx2-body"><b>每周什么时候发？</b>
              <div class="wx2-when">
                <select name="day" aria-label="推送日">${DAYS.map((d, i) => `<option value="${i}">${d}</option>`).join('')}</select>
                <select name="time" aria-label="推送时间">${['08:00', '09:00', '12:00', '18:00', '21:00'].map((t) => `<option>${t}</option>`).join('')}</select>
              </div>
              <small class="wx-next" aria-live="polite"></small>
            </div>
          </li>
          <li>
            <span class="wx2-n">4</span>
            <div class="wx2-body"><b>用微信扫码，关注刘看山</b>
              <small>打开微信 → 右上角「＋」→「扫一扫」，扫下面的码，点「关注」。</small>
              <span class="wx-qr wx2-qr">${qr}</span>
              <em class="wx-status">正在连接微信…</em>
            </div>
          </li>
          <li>
            <span class="wx2-n">5</span>
            <div class="wx2-body"><b>开启每周周报</b>
              <small>刘看山会按你选的时间，把周报发到你的微信。</small>
              <div class="wx2-btns">
                <button class="wx2-go" type="submit">${wechatLogo(18, '#fff', '#056de8')}开启每周周报</button>
                <button class="wx-send wx2-try" type="button">先发一条试试</button>
              </div>
              <p class="wx-saved" aria-live="polite"></p>
            </div>
          </li>
        </ol>
      </form>
      <div class="wx-stage">
        <div class="wx-phone" aria-label="微信预览">
          <span class="wx-key wx-key-a"></span><span class="wx-key wx-key-b"></span><span class="wx-key wx-key-c"></span><span class="wx-key wx-key-d"></span>
          <div class="wx-screen">
            <div class="wx-sb" aria-hidden="true">
              <b>9:41</b><span class="wx-island"></span>
              <span class="wx-sb-r"><svg viewBox="0 0 18 12"><rect x="0" y="8" width="3" height="4" rx="1"/><rect x="5" y="5.5" width="3" height="6.5" rx="1"/><rect x="10" y="3" width="3" height="9" rx="1"/><rect x="15" y="0" width="3" height="12" rx="1"/></svg><svg viewBox="0 0 16 12"><path d="M8 2.2c2.3 0 4.4.9 6 2.4l1.3-1.4A10.4 10.4 0 0 0 8 .3 10.4 10.4 0 0 0 .7 3.2L2 4.6a8.5 8.5 0 0 1 6-2.4Zm0 3.8c1.3 0 2.5.5 3.4 1.3l1.3-1.4A6.8 6.8 0 0 0 8 4.1a6.8 6.8 0 0 0-4.7 1.8l1.3 1.4C5.5 6.5 6.7 6 8 6Zm0 3.6-2-2a2.9 2.9 0 0 1 4 0l-2 2Z"/></svg><span class="wx-batt"><i></i></span></span>
            </div>
            <header class="wx-bar"><span>‹</span><b class="wx-name"></b><span>···</span></header>
            <div class="wx-chat">
              <p class="wx-time"></p>
              <div class="wx-msg"><span class="wx-ava"></span><div class="wx-bubble"></div></div>
            </div>
            <form class="wx-input wx-talk"><input type="text" placeholder="给刘看山发消息…" aria-label="给微信助手发消息" enterkeyhint="send" /><button type="submit" class="wx-go" aria-label="发送">发送</button></form>
            <span class="wx-home" aria-hidden="true"></span>
          </div>
          <span class="wx-glare" aria-hidden="true"></span>
        </div>
        <p class="wx-cap">实时预览 · 可以直接在手机里问刘看山</p>
      </div>
    </div>
    <p class="wx2-beta"><mark>测试版</mark>　接的是微信官方测试号：最多 20 人关注；48 小时内没在测试号里发过消息，只能收到一条简短提醒。</p>`

  s.querySelector('.wx-ava')!.append(avatar('st-ava'))
  const form = s.querySelector<HTMLFormElement>('.wx-form')!
  const timeIn = form.querySelector<HTMLSelectElement>('[name=time]')!
  const dayIn = form.querySelector<HTMLSelectElement>('[name=day]')!
  const nextEl = form.querySelector<HTMLElement>('.wx-next')!
  timeIn.value = cfg.time
  dayIn.value = String(cfg.day)

  const preview = () => {
    s.querySelector('.wx-name')!.textContent = cfg.name || '市场助手'
    s.querySelector('.wx-time')!.textContent = `${DAYS[cfg.day]} ${cfg.time}`
    s.querySelectorAll<HTMLButtonElement>('[data-tone]').forEach((b) => b.classList.toggle('is-on', b.dataset.tone === cfg.tone))
    form.querySelectorAll<HTMLInputElement>('.wx2-topic input').forEach((i) => (i.checked = cfg.topics.includes(i.value)))
    // mêmes ouvertures que le vrai周报 (ai/watch.ts)
    const hellos: Record<string, string> = {
      pro: `您好，本周${market.name}市场情报如下：`,
      friendly: `老板好呀～这周我一直帮你盯着${market.name}市场，挑出最值得看的几条👇`,
      fun: `叮！周报来啦📮 这周我在${market.name}市场跑断了腿👇`,
    }
    const items = FEEDS.filter((f) => cfg.topics.includes(f.id)).map((f) => `<li><b>${f.icon} ${f.label}</b>${f.text}</li>`)
    s.querySelector('.wx-bubble')!.innerHTML = `<p><b>【${esc(cfg.name || '市场助手')}·周报】</b></p><p>${esc(hellos[cfg.tone] ?? hellos.friendly)}</p>${items.length ? `<ul>${items.join('')}</ul>` : '<p class="wx-empty">（还没有选择周报内容）</p>'}<p>下次汇报：${DAYS[cfg.day]} ${esc(cfg.time)}</p>`
  }
  preview()

  timeIn.addEventListener('change', () => {
    cfg = { ...cfg, time: timeIn.value }
    preview()
  })
  dayIn.addEventListener('change', () => {
    cfg = { ...cfg, day: Number(dayIn.value) }
    preview()
  })
  s.querySelector('.wx2-tones')!.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-tone]')
    if (!b) return
    cfg = { ...cfg, tone: b.dataset.tone! }
    preview()
  })
  form.querySelector('.wx2-topics')!.addEventListener('change', () => {
    cfg = { ...cfg, topics: [...form.querySelectorAll<HTMLInputElement>('.wx2-topic input:checked')].map((i) => i.value) }
    preview()
  })
  // ce que le serveur reçoit pour le周报 (fil Agent Mail #177) : même corps pour l'abonnement et le message d'essai
  const body = () => ({ company, companyId: draft?.companyId ?? null, market: market.id, marketName: market.name, name: cfg.name, tone: cfg.tone, topics: cfg.topics, day: cfg.day, time: cfg.time })
  const showNext = (label: string | null) => (nextEl.textContent = label ? `已开启 · 下次推送：${label}` : '')
  // abonnement déjà enregistré sur le serveur pour cette entreprise et ce marché
  void fetch('/api/wechat/subscribe')
    .then((r) => (r.ok ? r.json() : null))
    .then((j: { sub: { company: string; market: string } | null; nextLabel: string | null } | null) => {
      if (j?.sub && j.sub.company === company && j.sub.market === market.id) showNext(j.nextLabel)
    })
    .catch(() => {})
  form.addEventListener('submit', async (e) => {
    e.preventDefault()
    klack(0)
    try {
      localStorage.setItem(KEY, JSON.stringify(cfg))
    } catch {
      // stockage indisponible : les réglages restent pour cette visite
    }
    const savedEl = form.querySelector<HTMLElement>('.wx-saved')!
    if (!cfg.topics.length) {
      savedEl.textContent = '至少选一项周报内容。'
      return
    }
    try {
      const r = await fetch('/api/wechat/subscribe', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body()) })
      if (!r.ok) throw new Error(String(r.status))
      const j = (await r.json()) as { nextLabel: string }
      showNext(j.nextLabel)
      savedEl.textContent = `已保存 ✓ 每周${j.nextLabel}，刘看山会把周报发到你的微信。`
    } catch {
      savedEl.textContent = '已保存在本机，但服务器暂时连不上：自动推送还没开启。'
    }
  })

  /* --- le vrai WeChat (compte de test) : état, QR code, envoi d'un message d'essai --- */
  const statusEl = s.querySelector<HTMLElement>('.wx-status')!
  const said = s.querySelector<HTMLElement>('.wx-saved')!
  let ready = false
  void fetch('/api/wechat/status')
    .then((r) => (r.ok ? r.json() : { ready: false }))
    .then((j: { ready?: boolean; followers?: number }) => {
      ready = Boolean(j.ready)
      statusEl.textContent = ready ? `已连接测试号 · ${j.followers ?? 0} 位关注者` : '微信未配置'
      statusEl.classList.toggle('is-ok', ready)
    })
    .catch(() => (statusEl.textContent = '微信未配置'))
  // le vrai QR du compte de test : une image fournie (web/public/wechat/qr.png), sinon le serveur ;
  // sinon on garde le motif d'exemple
  const qrBox = s.querySelector<HTMLElement>('.wx-qr')!
  const tryQr = (srcs: string[]) => {
    if (!srcs.length) return
    const img = new Image()
    img.alt = '微信测试号二维码'
    img.draggable = false
    img.onload = () => {
      qrBox.replaceChildren(img)
      qrBox.classList.add('is-real')
    }
    img.onerror = () => tryQr(srcs.slice(1))
    img.src = srcs[0]
  }
  tryQr(['/wechat/qr.png', '/api/wechat/qr'])

  // le téléphone d'aperçu est un vrai chat : on écrit (ou on dicte) et l'agent répond
  const talk = s.querySelector<HTMLFormElement>('.wx-talk')!
  const talkIn = talk.querySelector('input')!
  attachMic(talk, talkIn)
  let talking = false
  const bubble = (who: 'me' | 'bot', html: string) => {
    const chatBox = s.querySelector<HTMLElement>('.wx-chat')!
    const msg = document.createElement('div')
    msg.className = `wx-msg is-real${who === 'me' ? ' is-me' : ''}`
    const b = document.createElement('div')
    b.className = 'wx-bubble'
    b.innerHTML = html
    if (who === 'bot') {
      const ava = document.createElement('span')
      ava.className = 'wx-ava'
      ava.append(avatar('st-ava'))
      msg.append(ava)
    }
    msg.append(b)
    chatBox.append(msg)
    chatBox.scrollTo({ top: chatBox.scrollHeight, behavior: 'smooth' })
    return msg
  }
  talk.addEventListener('submit', async (e) => {
    e.preventDefault()
    const q = talkIn.value.trim()
    if (!q || talking) return
    talking = true
    talkIn.value = ''
    bubble('me', esc(q))
    const wait = bubble('bot', '<span class="ch-dots"><i></i><i></i><i></i></span>')
    await new Promise((r) => window.setTimeout(r, 800))
    wait.remove()
    bubble('bot', answerHtml(l, q))
    talking = false
  })

  const sendBtn = s.querySelector<HTMLButtonElement>('.wx-send')!
  const showSent = (text: string, delivered: boolean) => {
    const chatBox = s.querySelector<HTMLElement>('.wx-chat')!
    chatBox.querySelector('.wx-msg.is-real')?.remove()
    chatBox.querySelector('.wx-time.is-real')?.remove()
    const time = document.createElement('p')
    time.className = 'wx-time is-real'
    time.textContent = delivered ? '刚刚 · 已发送到微信' : '刚刚 · 未送达（预览）'
    const msg = document.createElement('div')
    msg.className = 'wx-msg is-real'
    const ava = document.createElement('span')
    ava.className = 'wx-ava'
    ava.append(avatar('st-ava'))
    const bubble = document.createElement('div')
    bubble.className = 'wx-bubble'
    bubble.textContent = text
    msg.append(ava, bubble)
    chatBox.append(time, msg)
    chatBox.scrollTo({ top: chatBox.scrollHeight, behavior: 'smooth' })
  }
  sendBtn.addEventListener('click', async () => {
    klack(0)
    if (!ready) {
      said.textContent = '微信未配置：测试号还没有接上服务器。'
      return
    }
    sendBtn.disabled = true
    sendBtn.textContent = '发送中…'
    said.textContent = ''
    // le周报 de la semaine, tout de suite (recherches faites par le serveur : ça peut prendre une minute)
    sendBtn.textContent = '正在搜集本周资料…'
    try {
      const r = await fetch('/api/wechat/send', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body()),
      })
      if (!r.ok) throw new Error(String(r.status))
      const j = (await r.json()) as { sent: number; failed: { openid: string; errcode: number }[]; text?: string }
      // le vrai message envoyé apparaît dans le téléphone d'aperçu, comme une nouvelle bulle
      if (j.text) showSent(j.text, j.sent > 0)
      if (j.sent > 0) said.textContent = `已发送给 ${j.sent} 位关注者 ✓ 打开微信看看吧！`
      else if (j.failed.some((f) => f.errcode === 45015)) said.textContent = '先在微信里给测试号发一句话，再点一次「发送测试消息」。'
      else if (!j.failed.length) said.textContent = '还没有人关注测试号：先用微信扫上面的二维码。'
      else said.textContent = '微信没有收下这条消息，请稍后再试。'
    } catch {
      said.textContent = '暂时发不出去：请确认服务器在运行，稍后再试。'
    } finally {
      sendBtn.disabled = false
      sendBtn.textContent = '发送测试消息'
    }
  })
  return s
}

// la fiche entreprise modifiée (企业档案) : le nom et l'initiale de la barre latérale suivent
window.addEventListener('company:updated', (e) => {
  const p = (e as CustomEvent<CompanyProfile>).detail
  const name = p.identity.name.trim()
  if (!name) return
  app!.querySelector('.st-project-name')!.textContent = name
  setSite(p.identity.website)
})

/* ---------- navigation entre les sections ---------- */

/** les chapitres du cours, nommés pour qu'on comprenne tout de suite ce qu'on y apprend */
const CHAPTER_NAMES: Record<string, string> = {
  zhihu: '知乎网友怎么看',
  overview: '市场有多大',
  consumers: '谁会买、为什么买',
  product: '产品要改哪里',
  pricing: '该卖多少钱',
  channels: '对手和销售渠道',
}
const LABELS: Record<string, string> = { buyer: '理想买家', claim: '找准卖点', localize: '改写产品介绍', comply: '合规清单', audit: '文案风险检查', radar: '找产品改进点', video: '课程视频', company: '企业档案', roadmap: `${goWord(market)}路线图`, practice: '实战演练', chat: '刘看山助手', wechat: '微信助手', voices: '原文出处', galaxy: '答主星系', listing: '上架文案', favorites: '我的知乎收藏', projects: '我的项目', adcheck: '广告熬制锅', export: '出口成本与税费' }

// la feuille de route reste fermée (cadenas) tant que le cours se fabrique
const rmLink = $<HTMLAnchorElement>('.st-nav a[data-sec="roadmap"]')
let tipTimer = 0
let wantRoadmap = false
function refuseRoadmap() {
  rmLink.classList.remove('is-shake', 'is-tip')
  void rmLink.offsetWidth
  rmLink.classList.add('is-shake', 'is-tip')
  clearTimeout(tipTimer)
  tipTimer = window.setTimeout(() => rmLink.classList.remove('is-tip'), 2200)
}

// 上架文案 fermé tant que 找准卖点 n'est pas fini : on peut l'ouvrir, mais la page dit d'abord quoi faire
let listingSecEl: HTMLElement | null = null
function gateListing(sec: HTMLElement) {
  listingSecEl = sec
  const gate = document.createElement('div')
  gate.className = 'mg-gate'
  gate.innerHTML = `
    <span class="mg-gate-lock" aria-hidden="true"><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="10" rx="2.5"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg></span>
    <b>先通关「找准卖点」</b>
    <p>上架文案会用你在「找准卖点」里选出的 3 个卖点来写。先花两分钟打开 3 扇门，这里就会解锁。</p>
    <button type="button" class="mg-start">去找准卖点 →</button>`
  gate.querySelector('button')!.addEventListener('click', () => show('claim'))
  sec.querySelector('.st-head')?.after(gate)
  sec.classList.toggle('is-gated', !pitchOpen)
}
function openListing() {
  if (pitchOpen) return
  pitchOpen = true
  listingSecEl?.classList.remove('is-gated')
  refreshSteps()
}

function show(id: string, push = true) {
  // les 4 étapes se font dans l'ordre : une étape fermée renvoie vers celle qu'il faut finir avant
  const need = stepNeeds(id)
  if (need) {
    if (push) return refuseStep(id)
    id = need
  }
  if (id === 'roadmap' && !isReady) {
    if (push) return refuseRoadmap()
    // page rechargée sur la feuille de route : on y revient dès que le cours est prêt
    wantRoadmap = true
    id = 'video'
  }
  if (!sections.querySelector(`.st-sec[data-sec="${id}"]`)) id = 'video'
  display(id, push)
}

/** ouvre une partie, sans vérifier les cadenas (la visite de 刘看山) ; false si elle n'existe pas encore */
function peek(id: string) {
  if (!sections.querySelector(`.st-sec[data-sec="${id}"]`)) return false
  display(id, true)
  return true
}

function display(id: string, push: boolean) {
  app!.querySelectorAll<HTMLElement>('.st-nav a').forEach((a) => a.classList.toggle('is-on', a.dataset.sec === id))
  sections.querySelectorAll<HTMLElement>('.st-sec').forEach((s) => s.classList.toggle('is-on', s.dataset.sec === id))
  if (id === 'roadmap') requestAnimationFrame(() => roadmap?.refresh())
  if (id === 'video') requestAnimationFrame(fitChapters)
  // prévient les sections (ex. le tutoriel de la feuille de route, qui se ferme si on la quitte)
  window.dispatchEvent(new CustomEvent('st-section', { detail: id }))
  crumbNow.textContent = LABELS[id] ?? lesson?.chapters.find((c) => c.id === id)?.title ?? ''
  if (push) history.replaceState(null, '', `${location.pathname}${location.search}#${id}`)
  if (window.innerWidth < 860) app!.querySelector('.st-main')!.scrollIntoView({ behavior: 'smooth', block: 'start' })
  else window.scrollTo({ top: 0, behavior: 'smooth' })
}

window.addEventListener('hashchange', () => show(location.hash.slice(1), false))

/* ---------- les « ! » de la barre latérale : là où quelque chose attend la personne ----------
   实战演练 tant que le jeu n'a pas été fini ; la feuille de route tant qu'on ne l'a jamais ouverte (une fois le
   cours prêt) ; 微信助手 quand un周报 est parti depuis la dernière visite ; 我的知乎收藏 quand un nouveau
   produit a été trouvé dans les favoris. Ouvrir le compartiment enlève le « ! » (sauf le jeu : il faut le finir). */
const alertKey = (id: string) => `st-alert:${market.id}:${company}:${id}`
const seenAt = (id: string) => {
  try {
    return localStorage.getItem(alertKey(id))
  } catch {
    return null
  }
}
const markSeen = (id: string, when = new Date().toISOString()) => {
  try {
    localStorage.setItem(alertKey(id), when)
  } catch {
    // stockage indisponible : le « ! » reviendra à la prochaine visite
  }
}
function setAlert(id: string, on: boolean) {
  const a = app!.querySelector<HTMLElement>(`.st-nav a[data-sec="${id}"]`)
  if (!a) return
  const em = a.querySelector('.st-alert')
  if (on && !em) a.insertAdjacentHTML('beforeend', '<em class="st-alert" role="img" aria-label="有待处理">!</em>')
  if (!on) em?.remove()
  // téléphone : le bouton du menu porte aussi le signal quand un « ! » est caché dedans
  app!.querySelector('.st-menu-btn')?.classList.toggle('has-alert', !!app!.querySelector('.st-nav .st-alert'))
}
/** les 4 étapes « 卖出去 », dans l'ordre : chacune s'ouvre quand la précédente est faite (une coche verte) ;
 *  avant, un cadenas, et un clic dessus dit laquelle finir d'abord */
const SELL_STEPS = ['buyer', 'claim', 'practice', 'listing'] as const
let stepDone: Record<string, boolean> = {}
/** l'étape à finir avant de pouvoir ouvrir `id` (rien si `id` est ouverte, ou n'est pas une étape) */
function stepNeeds(id: string): string | null {
  const i = SELL_STEPS.indexOf(id as (typeof SELL_STEPS)[number])
  if (i <= 0) return null
  // cours public (lite) : 实战演练 est la seule étape ouverte, elle n'attend pas les deux premières (fermées)
  if (id === 'practice' && lesson?.lite) return null
  return SELL_STEPS.slice(0, i).find((s) => !stepDone[s]) ?? null
}
const stepLink = (id: string) => app!.querySelector<HTMLAnchorElement>(`.st-nav a[data-sec="${id}"]`)
let stepTipTimer = 0
function refuseStep(id: string) {
  const a = stepLink(id)
  if (!a) return
  a.classList.remove('is-shake', 'is-tip')
  void a.offsetWidth
  a.classList.add('is-shake', 'is-tip')
  clearTimeout(stepTipTimer)
  stepTipTimer = window.setTimeout(() => a.classList.remove('is-tip'), 2400)
}
function refreshSteps() {
  let listed = false
  try {
    listed = !!localStorage.getItem(`listing:${market.id}:${draft?.companyId ?? draft?.analysisId ?? company}`)
  } catch {
    listed = false
  }
  let quiz = false
  try {
    quiz = !!localStorage.getItem(buyerKey(market.id, company))
  } catch {
    quiz = false
  }
  stepDone = { buyer: quiz, claim: !!pitchHouse(PITCH_KEY), practice: !!seenAt('practice'), listing: listed }
  for (const id of SELL_STEPS) {
    const a = stepLink(id)
    if (!a) continue
    const need = stepNeeds(id)
    const ok = !need && stepDone[id]
    a.classList.toggle('is-done', ok)
    a.querySelector('.st-step')?.setAttribute('aria-label', ok ? '已完成' : '')
    const was = a.classList.contains('is-locked') && !a.classList.contains('is-unlocking')
    if (need) {
      const tip = `先完成「${LABELS[need]}」`
      a.classList.add('is-locked')
      a.classList.remove('is-unlocking')
      a.setAttribute('aria-disabled', 'true')
      a.title = tip
      a.querySelector('.st-lock-tip')!.textContent = tip
    } else if (was) {
      // elle vient de s'ouvrir : l'anse se lève, le cadenas s'efface
      a.removeAttribute('aria-disabled')
      a.removeAttribute('title')
      a.classList.add('is-unlocking')
      window.setTimeout(() => a.classList.remove('is-locked', 'is-unlocking'), 900)
    }
  }
  // le « ! » du jeu n'a de sens qu'une fois le jeu ouvert
  setAlert('practice', !seenAt('practice') && !stepNeeds('practice'))
}
refreshSteps()
window.addEventListener('buyer-done', () => refreshSteps())
window.addEventListener('vn-done', () => {
  markSeen('practice')
  setAlert('practice', false)
  refreshSteps()
})
window.addEventListener('st-section', (e) => {
  const id = (e as CustomEvent<string>).detail
  if (id === 'roadmap' || id === 'wechat' || id === 'favorites' || id === 'chat') {
    markSeen(id)
    setAlert(id, false)
  }
  refreshSteps()
})
// 刘看山助手 : « ! » tant qu'on ne lui a jamais parlé
setAlert('chat', !seenAt('chat') && location.hash.slice(1) !== 'chat')
/** 周报 envoyé, nouveaux produits dans les favoris : on regarde au chargement, puis toutes les 2 minutes */
async function checkAlerts() {
  const here = location.hash.slice(1)
  try {
    if (!JURY) throw new Error('réservé au jury')
    const w = (await fetch('/api/wechat/subscribe').then((r) => (r.ok ? r.json() : null))) as { sub: { company: string; market: string; sentAt?: string | null } | null } | null
    const sent = w?.sub && w.sub.company === company && w.sub.market === market.id ? w.sub.sentAt : null
    if (here !== 'wechat') setAlert('wechat', !!sent && sent > (seenAt('wechat') ?? ''))
  } catch {
    // serveur injoignable : pas de signal
  }
  try {
    // seulement si le compte Zhihu est relié (sinon /api/bookmarks répond 403 : une erreur rouge dans la console)
    if (!(await zhihuMe()).linked) return
    const r = await fetch('/api/bookmarks')
    if (r.ok) {
      const j = (await r.json()) as { items: { status: string; detectedAt: string }[] }
      const since = seenAt('favorites') ?? ''
      if (here !== 'favorites') setAlert('favorites', j.items.some((i) => i.status === 'started' && i.detectedAt > since))
    }
  } catch {
    // pas relié à Zhihu, ou serveur injoignable
  }
}
void checkAlerts()
window.setInterval(() => void checkAlerts(), 120_000)

// téléphone : les catégories sont dans un menu déroulant, ouvert par le bouton en haut à droite
const side = $('.st-side')
const menuBtn = $<HTMLButtonElement>('.st-menu-btn')
const setMenu = (open: boolean) => {
  side.classList.toggle('is-open', open)
  menuBtn.setAttribute('aria-expanded', String(open))
}
menuBtn.addEventListener('click', () => setMenu(!side.classList.contains('is-open')))
document.addEventListener('click', (e) => {
  if (!side.contains(e.target as Node)) setMenu(false)
})
document.addEventListener('keydown', (e) => e.key === 'Escape' && setMenu(false))
side.querySelector('.st-drawer')!.addEventListener('click', (e) => {
  const a = (e.target as HTMLElement).closest('a')
  if (a && !a.classList.contains('is-locked')) setMenu(false)
})

app.querySelector('.st-nav')!.addEventListener('click', (e) => {
  const a = (e.target as HTMLElement).closest<HTMLAnchorElement>('a[data-sec]')
  if (!a) return
  e.preventDefault()
  show(a.dataset.sec!)
})

// « 查看依据 » : les avis comptés derrière un chiffre
sections.addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>('.st-proof')
  const p = b && proofOf(lesson, b.dataset.proof ?? '')
  if (p) openProof(p)
})

// « regarder cette partie » : on passe au lecteur, à la bonne scène
sections.addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>('.st-watch, .st-chapter, .st-cap')
  if (!b) return
  enterClass({ ci: Number(b.dataset.ci), si: Number(b.dataset.si ?? 0) })
})

/* ---------- fabrication → lecteur ---------- */

let lastStep = -1
// l'écran de chargement a été vu en train d'avancer (sinon, cours déjà prêt : pas de confettis, le lecteur tout de suite)
let sawBuilding = false
// ce que montre la barre : Liu avance par à-coups (un bon morceau à la fois, en douceur), pas pourcent par pourcent
let shown = 0
let anim = 0
let animDone: (() => void) | null = null
function drawShown(v: number) {
  making.querySelector<SVGElement>('.mk-fill')!.style.clipPath = `inset(-20% ${(1 - v) * 100}% -20% 0)`
  making.querySelector('.mk-pct b')!.textContent = String(Math.round(v * 100))
  // l'anneau en haut suit exactement le tableau (même valeur, au même moment)
  progressPct.textContent = `${Math.round(v * 100)}%`
  progressArc.style.strokeDashoffset = String(100 - v * 100)
  placeLiu(v)
}
function advance(to: number): Promise<void> {
  cancelAnimationFrame(anim)
  animDone?.()
  const from = shown
  const ms = Math.max(1300, Math.min(2800, 900 + (to - from) * 6000))
  const start = performance.now()
  making.classList.add('is-moving')
  return new Promise((done) => {
    animDone = done
    const tick = (now: number) => {
      const k = Math.min(1, (now - start) / ms)
      const e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2
      shown = from + (to - from) * e
      drawShown(shown)
      if (k < 1) anim = requestAnimationFrame(tick)
      else {
        anim = 0
        animDone = null
        making.classList.remove('is-moving')
        done()
      }
    }
    anim = requestAnimationFrame(tick)
  })
}
function renderBuild() {
  const p = buildProgress()
  const pct = Math.round(p * 100)
  const step = Math.min(STEPS.length - 1, Math.floor(p * STEPS.length))
  if (p < 1) sawBuilding = true
  making.style.setProperty('--p', String(p))
  if (!anim && p < 1 && p - shown >= 0.12) void advance(p)
  if (step !== lastStep && p < 1) {
    lastStep = step
    mkSay.textContent = STEPS[step].say
    typeOut(mkSay, { delay: 150, sound: false })
  }
  badge.textContent = p >= 1 ? '已完成' : `制作中 ${pct}%`
  badge.classList.toggle('is-done', p >= 1)
  progressTxt.textContent = p >= 1 ? '课程已完成' : '课程制作中'
  app!.querySelector('.st-progress')!.classList.toggle('is-done', p >= 1)
  return p
}

let isReady = false
function ready() {
  if (!lesson || isReady) return
  isReady = true
  markReady()
  // la feuille de route s'ouvre : « ! » tant qu'on n'y est jamais allé
  setAlert('roadmap', !seenAt('roadmap'))
  app!.classList.remove('is-building')
  buddy.done({ label: '进入课堂', run: () => enterClass() })
  // le cours est prêt : le cadenas de la feuille de route s'ouvre
  rmLink.classList.remove('is-tip', 'is-shake')
  rmLink.classList.add('is-unlocking')
  rmLink.removeAttribute('aria-disabled')
  rmLink.removeAttribute('title')
  window.setTimeout(() => rmLink.classList.remove('is-locked', 'is-unlocking'), 900)
  // carte d'entrée : un aperçu du tableau, et le bouton « 进入课堂 »
  playerHost.innerHTML = `
    <button class="st-enter" type="button">
      <span class="st-enter-board"></span>
      <span class="st-enter-pet"></span>
      <span class="st-enter-cta"><i>${I.play}</i><b>进入课堂</b><small>约 1 分半 · 可随时提问</small></span>
    </button>`
  playerHost.querySelector('.st-enter-board')!.append(renderBoard(lesson, 0, 0, flag, false, { company: lesson.company, logo }))
  void mountCostume(playerHost.querySelector<HTMLElement>('.st-enter-pet')!, costume)
  playerHost.querySelector('.st-enter')!.addEventListener('click', () => enterClass())
  playerHost.hidden = false
  // la fin du chargement : la barre est pleine, une petite explosion de confettis au bout, puis le tableau de
  // chargement s'efface et laisse voir le lecteur, exactement à la même place (pas de saut, pas de vide)
  const finale = sawBuilding && !matchMedia('(prefers-reduced-motion: reduce)').matches
  making.classList.add('is-over')
  if (finale) {
    // Liu finit de remplir la barre, puis les confettis, puis le lecteur
    void advance(1).then(() => {
      mkSay.textContent = '课程做好了！'
      typeOut(mkSay, { delay: 0, sound: false })
      making.classList.add('is-done')
      const r = making.querySelector<HTMLElement>('.mk-bar')!.getBoundingClientRect()
      if (r.width) burst(r.right - 6, r.top + r.height / 2)
      window.setTimeout(() => making.classList.add('is-gone'), 1100)
      window.setTimeout(() => (making.hidden = true), 1600)
    })
  } else making.hidden = true
  // le cours se lance tout seul, une fois, dès qu'il est prêt (si on regarde la page du cours)
  const autoKey = `classroom-auto:${market.id}:${company}`
  let seen = false
  try {
    seen = sessionStorage.getItem(autoKey) === '1'
    sessionStorage.setItem(autoKey, '1')
  } catch {
    // stockage bloqué : on ne relance pas automatiquement
    seen = true
  }
  if (wantRoadmap && videoSec.classList.contains('is-on')) {
    wantRoadmap = false
    show('roadmap', false)
    return
  }
  // lien démo : pas de cours lancé tout seul (la visite guidée reste dans « 演示导览 », en haut, si on la veut)
  if (demo && !showcase) return
  // en mode test, on reste sur le tableau de bord
  if (!seen && !testMode && !loadDemo && videoSec.classList.contains('is-on')) window.setTimeout(() => enterClass(), finale ? 4400 : 700)
}

function loop() {
  const p = renderBuild()
  if (p >= 1 && lesson) ready()
  else window.setTimeout(loop, 200)
}

// les catégories du cours restent cachées jusqu'à ce qu'il soit prêt
if (buildProgress() < 1) app!.classList.add('is-building')

// l'écran de fabrication s'affiche tout de suite ; le cours (vrai ou de test) arrive quand il est prêt
/* ---------- 刘看山, en bas à droite pendant la fabrication du cours (companion.ts) ---------- */
const goSec = (id: string) => () => (location.hash = `#${id}`)
const nextTo = (id: string): Tip['act'] => ({ label: `下一步：${LABELS[id] ?? id} →`, run: goSec(id) })
function tipFor(sec: string): Tip | null {
  const place = lesson?.place ?? market.name
  const TIPS: Record<string, Tip> = {
    video: isReady
      ? { text: `${place}市场课已经做好了！点「进入课堂」，我来给你讲。`, act: { label: '进入课堂', run: () => enterClass() } }
      : { text: `我正在为你做${place}市场课，好了马上叫你。等的时候，先看看我对你们公司的了解？`, act: nextTo('company') },
    company: { text: '这是我对你们公司的了解。有不对的地方，直接改就好。', act: nextTo('video') },
    roadmap: { text: '我把整节课变成了一条路线。点一块石板，看这一步要做什么。' },
    practice: { text: `来练练手：${place}的顾客会问你真实的问题，你来回答，我当场点评。`, act: { label: '开始演练', run: () => document.querySelector<HTMLElement>('.st-vnp')?.click() } },
    chat: { text: '关于市场、价格、渠道，有任何问题都可以直接问我。', act: nextTo('wechat') },
    wechat: { text: JURY ? '把我加到微信，我每天给你发市场简报和新机会。' : '微信助手还在内测，目前只对评委开放。', act: nextTo('roadmap') },
    voices: { text: '这节课用到的知乎讨论和真实评价都在这里。点上面的来源，可以只看那一家。', act: nextTo('practice') },
    galaxy: { text: '这些知乎答主都在聊你的话题。点一颗星球，看看为什么值得关注TA。', act: nextTo('voices') },
    favorites: { text: '你在知乎收藏的好东西，我会读一遍，找出能出海卖的产品。' },
    listing: { text: '上架文案都写好了。有风险的句子我标出来了，用之前先核实一下。', act: nextTo('comply') },
    buyer: { text: `这就是最可能买你产品的${place}人。刮开 4 格，看看TA在意什么、担心什么，1 分钟。`, act: nextTo('claim') },
    claim: { text: '写一句你的产品卖点，我帮你看消费者、行家和规则三方面信不信。', act: nextTo('practice') },
    comply: { text: '上市前要办的事都排在路线上。办好一件勾一件，不用按顺序。', act: nextTo('listing') },
  }
  if (TIPS[sec]) return TIPS[sec]
  if (lesson?.chapters.some((c) => c.id === sec)) return { text: '这一章的要点都在这里。每个数字都能点开，看它来自哪条知乎讨论。', act: nextTo('roadmap') }
  return null
}
// pendant que le cours se fabrique : Liu, petit, en bas à droite, dit quoi faire en attendant
const buddy = mountCompanion({ tip: tipFor, here: () => location.hash.slice(1) || 'video' })
if (app!.classList.contains('is-building')) buddy.start()

/* ---------- 刘看山 fait le tour du studio (guide.ts) : pendant l'attente du cours, et « 演示导览 » du lien démo ---------- */
function guideSteps(): GuideStep[] {
  const place = lesson?.place ?? market.name
  const wait = !isReady
  return [
    wait
      ? { sec: 'video', title: '你的市场课正在生成', text: `我正在为「${company}」做${place}市场课，要等几分钟。趁这会儿，我带你逛一圈，看看接下来能做什么！` }
      : { sec: 'video', title: '一节为你定制的市场课', text: `这是我为「${company}」做的${place}市场课：市场规模、消费人群、价格和渠道。每个数字都能点开，看它来自哪条知乎讨论。`, act: { label: '进入课堂', run: () => enterClass() } },
    { sec: 'roadmap', title: `${goWord(market)}路线图`, text: `整节课会变成一条路线：一块石板就是一件要做的事。每过一关，我就解锁一件${costume.country}装扮。` },
    { sec: 'buyer', title: '第 1 步 · 理想买家', text: `刮开 4 格，看看最可能买你产品的${place}人在意什么、担心什么。1 分钟就够。` },
    { sec: 'claim', title: '第 2 步 · 找准卖点', text: '走进 3 个房间，每间选对一扇门：找出买家最在意的 3 个卖点，躲开会被下架的说法。' },
    { sec: 'practice', title: '第 3 步 · 实战演练', text: `${place}的顾客当面问你真实的问题，你来回答，我在旁边当场点评，还会拿出依据。` },
    { sec: 'listing', title: '第 4 步 · 上架文案', text: 'Amazon、TikTok、独立站的文案一次写好，每一句都标出依据。有风险的说法，我会先标出来。', enter: demo ? showClaim : undefined },
    { sec: 'chat', title: '刘看山助手', text: '关于市场、价格、渠道，有任何问题都可以直接问我。每个回答都带着知乎和真实评价的依据。' },
    { sec: 'wechat', title: '微信助手', text: '把我加到微信，我每周把规则变化、对手动作和知乎新讨论整理成周报发给你。' },
    { sec: 'galaxy', title: '答主星系', text: '这些知乎答主都在聊你的话题。点一颗星球，看看为什么值得关注TA。' },
    { sec: 'comply', title: '合规清单', text: '上市前要办的事都排在这里，办好一件勾一件。逛完了，我们回到课程！' },
  ]
}
function startGuide() {
  runGuide({
    steps: guideSteps(),
    peek,
    link: (id) => app!.querySelector<HTMLElement>(`.st-nav a[data-sec="${id}"]`),
    home: () => show('video'),
  })
}
// le cours se fabrique : la visite démarre toute seule, une fois par cours (le temps d'attente devient une découverte)
{
  const key = `guide-seen:${market.id}:${company}`
  let seenGuide = true
  try {
    seenGuide = sessionStorage.getItem(key) === '1' || localStorage.getItem(key) === '1'
  } catch {
    seenGuide = true
  }
  if (app!.classList.contains('is-building') && !seenGuide && !testMode)
    window.setTimeout(() => {
      if (isReady || !app!.classList.contains('is-building')) return
      try {
        localStorage.setItem(key, '1')
      } catch {
        // stockage bloqué : la visite pourra revenir
      }
      startGuide()
    }, 2600)
}

show('video', false)
loop()

void serverLesson.then((l) => l ?? loadLesson(market, company)).then((l) => {
  lesson = l
  // version publique : le cours a été écrit par Claude seul, on le dit en haut de chaque page
  if (l?.lite && !app!.querySelector('.ja-band')) $('.st-top').after(l.basics ? liteBanner('basic', `${l.place}${goWord(market)}通用常识`) : liteBanner('lite'))
  // les titres des chapitres, dits comme une question qu'on se pose (« 市场概况 » → « 市场有多大 »)
  l?.chapters.forEach((c) => (c.title = CHAPTER_NAMES[c.id] ?? c.title))
  // les parties du cours : sous le lecteur et dans la barre de gauche, sous « 课程视频 »
  videoSec.querySelector('.st-chapters')!.innerHTML = l.chapters
    .map(
      (c, i) =>
        `<button class="st-chapter" type="button" data-ci="${i}" style="--i:${i}"><em>${i + 1}</em><b>${esc(c.title)}</b><span>${c.scenes.map((sc) => esc(sc.title)).join(' · ')}</span></button>`,
    )
    .join('')
  requestAnimationFrame(fitChapters)
  navSub.innerHTML = l.chapters
    .map((c, i) => `<a href="#${c.id}" data-sec="${c.id}"><i>${i + 1}</i><span>${esc(c.title)}</span><small>${c.scenes.length}</small></a>`)
    .join('')
  l.chapters.forEach((c, i) => sections.append(chapterSection(l, c, i)))
  // la feuille de route (conclusion du cours, façon jeu)
  const rmSec = document.createElement('section')
  rmSec.className = 'st-sec'
  rmSec.dataset.sec = 'roadmap'
  rmSec.innerHTML = `<div class="st-head"><h1>${goWord(market)}路线图</h1><p>刘看山把整节课变成了一张路线图：一步一步完成，每过一关，他就解锁一件${esc(market.name)}装扮。</p></div><div class="st-rm"></div>`
  const ctx = { lesson: l, market, company, about: draft?.about ?? '', lessonJobId: () => savedProduction(market.id, company, draft?.analysisId ?? null) }
  const pitchSec = pitchSection({ lesson: l, market, company, profileId: draft?.companyId ?? draft?.analysisId ?? null, key: PITCH_KEY, onDone: openListing, goListing: () => show('practice'), lessonJobId: l.lite ? () => null : ctx.lessonJobId })
  const listingSec = listingSection({ market, company, analysisId: draft?.analysisId ?? null, companyId: draft?.companyId ?? null, lessonJobId: () => savedProduction(market.id, company, draft?.analysisId ?? null), pitchKey: PITCH_KEY })
  gateListing(listingSec)
  const buyerSec = buyerSection({ lesson: l, market, company, go: (id) => show(id) })
  const practiceSec = practiceSection(l)
  // version publique : 3 des 4 étapes « 卖出去 » ont besoin des vraies données (avis, règles) → voile « 评委版功能 »
  if (l.lite) {
    const why = '这一步要用当地真实评价和官方规则来练，只有评委版接入了分析引擎。'
    lockPage(buyerSec, '理想买家', why)
    lockPage(pitchSec, '找准卖点', why)
    // 实战演练 reste ouvert au public : ses manches sont écrites à partir du cours lui-même (ai/story.ts, Haiku)
    lockPage(listingSec, '上架文案', why)
  }
  refreshSteps()
  sections.append(rmSec, buyerSec, practiceSec, chatSection(l, ctx.lessonJobId), wechatSection(l), zhihuSection(l), galaxySection({ lesson: l, company, market, logo }), listingSec, pitchSec, complianceSection(ctx), adCheckSection(ctx), exportSection(ctx))
  const rmHost = rmSec.querySelector<HTMLElement>('.st-rm')!
  const rmKey = `roadmap:${market.id}:${company}`
  // version française de l'équipe (dev) : les étapes sont traduites avant d'être affichées
  // (et le cours est traduit tout de suite, en arrière-plan : il s'ouvrira sans attendre)
  if (frOn()) void frDeep(l, `Cours vidéo de Liu Kanshan : vendre sur le marché « ${l.place} »`)
  if (frOn()) void frDeep(buildRoadmap(l), `Feuille de route du marché « ${l.place} »`).then((st) => (roadmap = mountRoadmap(rmHost, l, costume, flag, rmKey, st)))
  else roadmap = mountRoadmap(rmHost, l, costume, flag, rmKey)
  show(location.hash.slice(1) || 'video', false)
})
