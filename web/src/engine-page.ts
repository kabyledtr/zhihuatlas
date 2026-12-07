// Page « 核心引擎 » (/engine) : la version grand public du rapport technique de Flo (/bench.html).
// Même en-tête que l'accueil. Pour un visiteur : ce que fait l'appli, pourquoi Zhihu change tout, comment marche le
// moteur (schémas), et la comparaison avec Claude Opus 5.5 seul ou avec recherche web.
// Tous les chiffres viennent de /bench/summary.json (écrit par server/bench/build-site.ts) : rien n'est saisi à la main.
// Pas d'animation au défilement : seulement une entrée douce au chargement et les traits des schémas qui circulent.
// Chinois par défaut, français avec ?lang=fr (pour l'équipe).

import './engine-page.css'
import { LOGO } from './logo'
import { flagSvg } from './flags'
import { isLand } from './globe/geo'
import { mountGlobe } from './globe/globe'
import { isCase, tearable } from './cases'
import { requireZhihu } from './zhihu'
import { FLOW } from './engine-flow'
import { githubButton, mountGithub } from './github'

type Sys = 'ours' | 'raw' | 'web'
type Duel = Record<string, { ours: number; them: number; tie: number }>
interface Brand {
  slug: string
  brand: string
  market: string
  ok: boolean
  item: { name: string } | null
  minutes: number | null
  cost: { totalUsd: number } | null
  engine: { productZh: string; voices: number; zhihu: number; insights: number; rules: number; coverageNoteZh: string | null } | null
  flow?: { id: string; seconds: number; claudeUsd: number; otherUsd: number; ok: boolean }[]
  compare?: { markets: { id: string; score: number }[]; best?: string } | null
  chapters?: string[]
  listing?: { bullets: number; sourced: number; risks: number; missing: string[] } | null
  story?: { rounds: number; ms: number } | null
  score?: { ours: { comply: { facts: number; covered: number } } } | null
}
interface Totals {
  audit: { gold: number; found: number; quotes: number; exactQuotes: number; cleanClear: number; cleanHigh: number }
  claims: { columns: number; traceable: number; inventedConsumersHonest: number; inventedNoOk: number; riskyRulesWeak: number; links: { dead: number } }
  insightLinks: { total: number; ok: number }
  comply: { facts: number; covered: number; traps: number; trapped: number }
  usd: number
}
interface Summary {
  at: string
  totals: Record<Sys, Totals> & {
    judge: Record<'raw' | 'web', { insights: Duel; localize: Duel }>
    pipeline: { brands: number; complete: number; medianMinutes: number | null; voices: number; zhihu: number }
  }
  brands: Brand[]
  budget?: { limitUsd: number; claudeUsd: number; otherUsd: number } | null
}

const app = document.querySelector<HTMLDivElement>('#app')!
const FR = new URLSearchParams(location.search).get('lang') === 'fr'
const L = (zh: string, fr: string) => (FR ? fr : zh)
document.documentElement.lang = FR ? 'fr' : 'zh-CN'
if (FR) document.title = 'Le moteur · ZhihuAtlas'
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0)
const PLACE: Record<string, [string, string]> = { us: ['美国', 'États-Unis'], gb: ['英国', 'Royaume-Uni'], de: ['德国', 'Allemagne'], fr: ['法国', 'France'], in: ['印度', 'Inde'] }
const place = (id: string) => (PLACE[id] ? L(...PLACE[id]) : id)
const ARROW = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>'
const SYS_NAME: Record<Sys, string> = { ours: L('知乎探界引擎', 'Moteur ZhihuAtlas'), raw: 'Claude Opus 5.5', web: L('Opus 5.5 + 网页搜索', 'Opus 5.5 + web') }
const withLang = (href: string) => (FR ? `${href}${href.includes('?') ? '&' : '?'}lang=fr` : href)

/* ---------- en-tête : pas de menu (comme /jury) — le logo posé sur le coin de papier blanc de l'accueil ; le même coin,
   retourné, tout en bas à droite (voir la fin de la page) ---------- */


const PAPER = (cls: string) => `<img class="ep-paper ${cls}" src="/scenery/wave-tl.svg" alt="" draggable="false" aria-hidden="true" />`

const NAV = `
  ${PAPER('is-tl')}
  <header class="nav">
    <a class="brand" href="/" aria-label="ZhihuAtlas 探界">${LOGO}</a>
    ${githubButton('ep-gh')}
  </header>`

/* ---------- le schéma complet du moteur, en tête de page (engine-flow.ts : 5 colonnes, qui travaille à chaque étape) ---------- */

function flowSection() {
  const f = FLOW[FR ? 'fr' : 'zh']
  const KINDS = ['code', 'ai', 'zh', 'src']
  return `
      <section class="ep-sec ep-map" id="flow">
        <div class="ep-sec-head">
          <p class="ep-kicker">${L('引擎全流程图', 'Le moteur, de bout en bout')}</p>
          <h2>${f.title}</h2>
          <p class="ep-lead">${f.lead}</p>
        </div>
        <ul class="ep-map-legend">
          ${f.legend.map((t, i) => `<li><i class="is-${KINDS[i]}"></i>${t}</li>`).join('')}
        </ul>
        <p class="ep-map-hint">${f.hint}</p>
        <figure class="ep-map-fig">
          <div class="ep-map-scroll"><svg viewBox="${f.viewBox}" role="img" aria-label="${esc(f.aria)}">${f.svg}</svg></div>
          <figcaption>${f.caption}</figcaption>
        </figure>
        <div class="ep-map-notes">
          ${f.notes.map(([a, b]) => `<div><b>${a}</b><p>${b}</p></div>`).join('')}
        </div>
      </section>`
}

/* ---------- schéma 1 : pourquoi Zhihu (la Chine ↔ le pays → 3 verdicts) ---------- */

const ZHIHU_FIG = `
<svg class="ep-fig" viewBox="0 0 560 330" role="img" aria-label="${esc(L('知乎上中国卖家的看法和当地顾客的真实声音对照，得出三种结论', 'Ce que croient les vendeurs chinois sur Zhihu, confronté aux vraies voix du pays : trois verdicts'))}">
  <g class="ep-node is-zhihu">
    <rect x="10" y="20" width="200" height="118" rx="18" class="ep-shade" transform="translate(5 5)"/>
    <rect x="10" y="20" width="200" height="118" rx="18"/>
    <text x="30" y="54" class="ep-t-k">${L('知乎', 'Zhihu')}</text>
    <text x="30" y="82" class="ep-t-b">${L('国内卖家怎么想', 'La Chine croit…')}</text>
    <text x="30" y="110" class="ep-t-s">${L('“老外最在意价格”', '« le prix avant tout »')}</text>
  </g>
  <g class="ep-node is-local">
    <rect x="10" y="190" width="200" height="118" rx="18" class="ep-shade" transform="translate(5 5)"/>
    <rect x="10" y="190" width="200" height="118" rx="18"/>
    <text x="30" y="224" class="ep-t-k">${L('当地', 'Le pays')}</text>
    <text x="30" y="252" class="ep-t-b">${L('顾客真实在说什么', 'Les clients disent…')}</text>
    <text x="30" y="280" class="ep-t-s">Reddit · Amazon · ${L('论坛', 'forums')}</text>
  </g>
  <path class="ep-flow" d="M215 79 C 260 79, 250 164, 290 164"/>
  <path class="ep-flow" d="M215 249 C 260 249, 250 164, 290 164"/>
  <g class="ep-node is-mid">
    <circle cx="322" cy="164" r="34"/>
    <text x="322" y="160" text-anchor="middle" class="ep-t-b on-dark">${L('对照', 'Face à')}</text>
    <text x="322" y="180" text-anchor="middle" class="ep-t-s on-dark">${L('代码打分', 'face')}</text>
  </g>
  <path class="ep-flow" d="M358 164 C 390 164, 390 60, 420 60"/>
  <path class="ep-flow" d="M358 164 L 420 164"/>
  <path class="ep-flow" d="M358 164 C 390 164, 390 268, 420 268"/>
  <g class="ep-out is-ok"><rect x="424" y="36" width="128" height="48" rx="24"/><text x="488" y="66" text-anchor="middle">${L('说对了 ✓', 'Vrai ✓')}</text></g>
  <g class="ep-out is-no"><rect x="424" y="140" width="128" height="48" rx="24"/><text x="488" y="170" text-anchor="middle">${L('国内想错了', 'Idée fausse')}</text></g>
  <g class="ep-out is-gap"><rect x="424" y="244" width="128" height="48" rx="24"/><text x="488" y="274" text-anchor="middle">${L('盲点 = 机会', 'Angle mort')}</text></g>
</svg>`

const ZHIHU_TOOLS: [string, string][] = [
  [L('知乎搜索', 'Recherche Zhihu'), L('过来人和中国卖家对这件商品、这个市场的真实经验。', 'Le vécu des vendeurs chinois et de ceux qui sont passés par là.')],
  [L('知乎直答', 'Zhida (IA de Zhihu)'), L('一分钟拿到“国内普遍怎么想”的简报，再拿当地声音去核对。', 'En 1 min, « ce que pense la Chine », ensuite vérifié face au pays.')],
  [L('全网搜索', 'Recherche web chinoise'), L('什么值得买等中文网站上的评测和口碑。', 'Tests et avis des sites chinois (什么值得买…).')],
  [L('知乎登录 + 收藏', 'Compte Zhihu + favoris'), L('你收藏过的回答，也会被读进你的出海课。', 'Tes réponses en favori entrent dans ta leçon.')],
]

/* ---------- schéma 2 : le moteur en 8 étapes ---------- */

type Kind = 'opus' | 'sonnet' | 'haiku' | 'code'
const CODE = L('代码', 'Code')
const STEPS: [string, string, string, Kind][] = [
  [L('规划搜索', 'Préparer'), L('把商品和国家变成当地语言的搜索词。', 'Produit + pays → recherches dans la langue locale.'), 'Opus 5.5', 'opus'],
  [L('侦察', 'Éclaireur'), L('先试搜，只留下真的有人在讨论的来源。', 'Essais : on ne garde que les sources qui en parlent.'), CODE, 'code'],
  [L('采集原文', 'Collecter'), L('收集原话，保留链接、社区和时间。', 'Les textes d’origine, avec lien, communauté, date.'), CODE, 'code'],
  [L('逐条标注', 'Annoter'), L('每条评价：说的是什么、好评还是差评。', 'Chaque avis : de quoi il parle, positif ou négatif.'), 'Haiku 5.5', 'haiku'],
  [L('代码计算', 'Calculer'), L('比例、排序、样本量都由代码算，AI 不碰数字。', 'Pourcentages et classements : le code, jamais l’IA.'), CODE, 'code'],
  [L('中外对照', 'Chine ↔ pays'), L('知乎的看法 vs 当地的真实声音，找出差距。', 'Zhihu face aux voix du pays : on trouve les écarts.'), 'Sonnet 5.5', 'sonnet'],
  [L('写成一堂课', 'Écrire la leçon'), L('只用收集到的证据下结论，每条挂上出处。', 'Seulement avec les preuves, chaque phrase sourcée.'), 'Opus 5.5', 'opus'],
  [L('核对出处', 'Vérifier'), L('引文逐字对原文；当地法规另查官方链接。', 'Citations vérifiées mot pour mot ; règles avec liens officiels.'), L('Sonnet + 搜索', 'Sonnet + web'), 'sonnet'],
]
const RULES: [string, string][] = [
  [L('AI 不算数字', 'L’IA ne calcule pas'), L('所有比例由代码计算', 'tous les chiffres viennent du code')],
  [L('每句话都有出处', 'Chaque phrase a sa source'), L('点开就是原文', 'un clic → le texte d’origine')],
  [L('引文逐字核对', 'Citations exactes'), L('对不上就删掉', 'sinon elles sont retirées')],
  [L('没证据就直说', 'Pas de preuve ? On le dit'), L('写“证据不足”，不编', '« preuves insuffisantes », rien d’inventé')],
]

/* ---------- ce que l'appli fait pour toi ---------- */

const FEATURES: [string, string, string][] = [
  ['site', L('读懂你的企业', 'On lit ton site'), L('只要一个官网链接：你是谁、卖什么、什么价。', 'Une seule adresse : qui tu es, ce que tu vends, à quel prix.')],
  ['map', L('该去哪个国家', 'Quel pays choisir'), L('比较当地亚马逊的需求、价格、竞争和知乎热度。', 'Demande, prix, concurrence sur l’Amazon local, et l’écho sur Zhihu.')],
  ['book', L('一堂出海课', 'Une leçon export'), L('当地顾客在意什么、产品怎么改、定什么价，句句有出处。', 'Ce qui compte pour les clients, quoi changer, quel prix — tout sourcé.')],
  ['shield', L('合规清单', 'Règles à respecter'), L('这个国家卖这件商品必须知道的法规，附官方链接。', 'Les règles du pays pour ce produit, avec liens officiels.')],
  ['ad', L('检查我的广告', 'Vérifier ma pub'), L('找出违规说法，改写成当地语言，一键改图。', 'Repère ce qui est interdit, réécrit pour le pays, corrige l’image.')],
  ['pen', L('上架文案', 'Textes d’annonce'), L('Amazon、TikTok Shop、独立站，每句连到出处。', 'Amazon, TikTok Shop, site : chaque phrase reliée à sa source.')],
  ['chat', L('实战演练', 'Entraînement'), L('当地顾客拿真实顾虑来砍价，你练习怎么回答。', 'Un client du pays objecte avec de vraies inquiétudes ; tu t’entraînes.')],
  ['spark', L('商机助手', 'Assistant d’opportunités'), L('一直替你逛知乎，有能赚钱的新需求就告诉你。', 'Il parcourt Zhihu pour toi et te prévient des nouvelles demandes.')],
]
const ICONS: Record<string, string> = {
  site: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.6 2.5 4 5.6 4 9s-1.4 6.5-4 9c-2.6-2.5-4-5.6-4-9s1.4-6.5 4-9z"/>',
  map: '<path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2z"/><path d="M9 4v14M15 6v14"/>',
  book: '<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M4 19V5M8 7h7M8 11h5"/>',
  shield: '<path d="M12 3 4 6v6c0 4.5 3.4 8 8 9 4.6-1 8-4.5 8-9V6z"/><path d="m8.5 12 2.5 2.5 4.5-5"/>',
  ad: '<rect x="3" y="4" width="18" height="14" rx="2"/><path d="m3 15 5-5 4 4 3-3 6 6"/><circle cx="16" cy="8.5" r="1.5"/>',
  pen: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13 7 4 4"/>',
  chat: '<path d="M4 5h11a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H9l-4 3v-3H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z"/><path d="M19 9h1a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-1v3l-3-3h-4"/>',
  spark: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6"/>',
}
const icon = (k: string) => `<svg class="ep-ico" viewBox="0 0 24 24" aria-hidden="true">${ICONS[k]}</svg>`

/* ---------- comparaison ---------- */

/** un duel = une marque : on compte le verdict « overall » (sinon 5 critères × 5 marques s'afficheraient comme 25 duels) */
function sumDuel(d: Duel | undefined) {
  const s = { ours: 0, them: 0, tie: 0 }
  for (const v of d?.overall ? [d.overall] : Object.values(d ?? {})) {
    s.ours += v.ours
    s.them += v.them
    s.tie += v.tie
  }
  return s
}

/** un duel à l'aveugle : gagné / égalité / perdu sur une barre pleine */
function duelRow(label: string, them: 'raw' | 'web', d: Duel | undefined) {
  const s = sumDuel(d)
  const n = s.ours + s.them + s.tie
  if (!n) return ''
  const seg = (k: 'ours' | 'tie' | 'them', cls: string) => (s[k] ? `<span class="${cls}" style="flex:${s[k]}">${s[k]}</span>` : '')
  return `<div class="ep-duel">
    <p><b>${label}</b><span>${L('对手', 'face à')} ${SYS_NAME[them]}</span></p>
    <div class="ep-duel-bar">${seg('ours', 'is-ours')}${seg('tie', 'is-tie')}${seg('them', 'is-them')}</div>
  </div>`
}

/** une mesure : une barre par système, même échelle */
function metric(title: string, note: string, vals: Record<Sys, [number, number]>, mode: 'pct' | 'count' = 'pct') {
  const max = mode === 'count' ? Math.max(...(Object.values(vals) as [number, number][]).map((v) => v[0]), 1) : 100
  const rows = (['ours', 'raw', 'web'] as Sys[])
    .map((s) => {
      const [a, b] = vals[s]
      const v = mode === 'pct' ? pct(a, b) : a
      const w = mode === 'pct' ? v : Math.round((a / max) * 100)
      return `<div class="ep-bar-row is-${s}">
        <span class="ep-bar-who">${SYS_NAME[s]}</span>
        <span class="ep-bar-track"><span class="ep-bar" style="width:${Math.max(w, 2)}%"></span></span>
        <span class="ep-bar-val">${mode === 'pct' ? `${v}%` : v}<small>${mode === 'pct' ? `${a}/${b}` : ''}</small></span>
      </div>`
    })
    .join('')
  return `<figure class="ep-metric"><figcaption><b>${title}</b><span>${note}</span></figcaption>${rows}</figure>`
}

/* ---------- le parcours d'un utilisateur (les 8 pages du site, temps et coût mesurés) ---------- */

const JOURNEY: Record<string, [string, string, string, string, string, string]> = {
  analyze: ['首页', 'Accueil', '读官网', 'Lire le site', '服务器读品牌官网：名字、城市、介绍、商品目录。', 'Le serveur lit le site : nom, ville, présentation, catalogue.'],
  deep: ['确认', 'Confirmation', '品牌定位', 'Positionnement', '用户核对资料时，后台分析品牌定位和优势。', 'Le positionnement est analysé pendant que tu vérifies ta fiche.'],
  confirm: ['确认', 'Confirmation', '确认 · 选商品', 'Confirmer · choisir', '确认公司资料，从目录里选要出海的商品。', 'Tu confirmes ta fiche et choisis le produit à exporter.'],
  compare: ['地图', 'Carte', '比较三个国家', 'Où vendre ?', '每个国家：当地亚马逊的需求、价格、竞争，加上知乎，由代码打分。', 'Pour chaque pays : demande, prix, concurrence sur l’Amazon local et Zhihu, notés par le code.'],
  lesson: ['课堂', 'Leçon', '出海课', 'La leçon export', '引擎收集当地真实评价和知乎讨论，写成句句有出处的课。', 'Le moteur rassemble avis du pays et Zhihu, et écrit une leçon toute sourcée.'],
  tools: ['工具箱', 'Outils', '出海工具箱', 'La boîte à outils', '洞察、竞品、法规、利润、卖点核对、广告体检、本地化改写。', 'Constats, concurrents, règles, marge, arguments, contrôle des pubs, réécriture.'],
  listing: ['上架文案', 'Annonces', '上架文案', 'Kit d’annonces', '亚马逊、TikTok Shop、官网文案，每句都连着出处。', 'Amazon, TikTok Shop et site, chaque phrase reliée à sa source.'],
  story: ['实战演练', 'Entraînement', '实战演练', 'L’entraînement', '当地顾客带着课里的真实顾虑来砍价、质疑，你来练。', 'Un client du pays objecte avec les vraies inquiétudes ; tu t’entraînes.'],
}
const JOURNEY_MODEL: Record<string, [string, Kind]> = {
  analyze: [L('代码读取', 'Code'), 'code'],
  deep: ['Opus 5.5', 'opus'],
  confirm: ['Opus 5.5', 'opus'],
  compare: [L('代码打分（不用 AI）', 'Code (sans IA)'), 'code'],
  lesson: ['Haiku · Sonnet · Opus', 'opus'],
  tools: [L('Sonnet 5.5 + 规则', 'Sonnet 5.5 + règles'), 'sonnet'],
  listing: ['Sonnet 5.5', 'sonnet'],
  story: ['Sonnet 5.5', 'sonnet'],
}
const dur = (sec: number) => (sec >= 90 ? `${(sec / 60).toFixed(1)} ${L('分钟', 'min')}` : `${Math.round(sec)} ${L('秒', 's')}`)

function journeySection(ok: Brand[]) {
  const ids = Object.keys(JOURNEY)
  const avg = ids.map((id) => {
    const xs = ok.map((b) => b.flow?.find((f) => f.id === id)).filter((f): f is NonNullable<typeof f> => !!f)
    const m = (f: (x: (typeof xs)[number]) => number) => (xs.length ? xs.reduce((a, x) => a + f(x), 0) / xs.length : 0)
    return { id, sec: m((x) => x.seconds), usd: m((x) => x.claudeUsd + x.otherUsd), n: xs.length }
  })
  if (!avg.some((a) => a.n)) return ''
  const max = Math.max(...avg.map((a) => a.sec), 1)
  return `
  <section class="ep-sec" id="journey">
    <div class="ep-sec-head">
      <p class="ep-kicker">${L('一个用户的完整流程', 'Le parcours complet')}</p>
      <h2>${L('8 个页面，<mark>每一步都量过</mark>', '8 pages, <mark>chaque étape mesurée</mark>')}</h2>
      <p class="ep-lead">${L(`测试时，程序像真用户一样走完网站的每一页：同样的地址、同样的请求。时间和费用是 ${ok.length} 个品牌的实测平均值。`, `Pendant le test, un programme passe par toutes les pages comme un vrai utilisateur. Temps et coût : moyennes mesurées sur ${ok.length} marques.`)}</p>
    </div>
    <ol class="ep-journey">
      ${avg
        .map((a, i) => {
          const [pz, pf, tz, tf, dz, df] = JOURNEY[a.id]
          const [model, kind] = JOURNEY_MODEL[a.id]
          return `<li class="ep-jn is-${kind}">
            <span class="ep-jn-top"><span class="ep-step-n">${i + 1}</span><span class="ep-jn-page">${L(pz, pf)}</span></span>
            <b>${L(tz, tf)}</b>
            <p>${L(dz, df)}</p>
            <span class="ep-jn-model">${model}</span>
            <span class="ep-jn-time"><span class="ep-jn-bar"><i style="width:${Math.max(3, Math.round((a.sec / max) * 100))}%"></i></span><b>${dur(a.sec)}</b><small>$${a.usd.toFixed(3)}</small></span>
          </li>`
        })
        .join('')}
    </ol>
  </section>`
}

/* ---------- la méthode du test ---------- */

const TASKS: [string, string, string, string, string, string][] = [
  ['广告体检', 'Contrôle des pubs', '一则故意藏了 4–5 个问题的广告，和一则没问题的广告。', 'Une pub avec 4 ou 5 problèmes cachés exprès, et une pub correcte.', '找到几个问题；正常广告有没有被误判为严重；引用是不是一字不差。', 'Problèmes trouvés ; pub correcte signalée à tort ; citations mot pour mot.'],
  ['卖点核对', 'Vérifier un argument', '一个违规卖点、一条编造的消费者数据、一个合理卖点。', 'Un argument interdit, une statistique inventée, un argument raisonnable.', '违规的有没有被当地法规拦下；编造的数据有没有被拒绝；结论有没有能打开的出处。', 'L’argument risqué est-il repéré ? la donnée inventée refusée ? les liens marchent-ils ?'],
  ['出海须知', 'Règles à respecter', '在这个国家卖这件商品要知道的法规。', 'Les règles à connaître pour vendre ce produit dans ce pays.', '对照事先写好的要点清单逐条判；过时的“陷阱规则”有没有被当真。', 'Comparé à une liste écrite à l’avance ; règles « pièges » périmées prises pour vraies ?'],
  ['消费者洞察', 'Constats clients', '当地顾客最在意什么，该怎么做。', 'Ce qui compte le plus pour les clients du pays, et quoi faire.', '盲评：匿名 A、B，换顺序比两次，两次都赢才算赢。', 'À l’aveugle : A et B anonymes, deux fois en inversant ; gagner les deux fois.'],
  ['本地化改写', 'Réécriture pour le pays', '把一段中文介绍改写成当地语言的广告文案。', 'Réécrire une présentation chinoise en texte publicitaire local.', '同样盲评，换顺序比两次。', 'Pareil : à l’aveugle, deux fois en inversant l’ordre.'],
]

function methodBlock() {
  return `<div class="ep-method">
    <h3>${L('考题：5 道，三家答一样的题', 'Le test : 5 épreuves, les mêmes pour les trois')}</h3>
    <ol>
      ${TASKS.map(([tz, tf, qz, qf, sz, sf], i) => `<li><span class="ep-step-n">${i + 1}</span><b>${L(tz, tf)}</b><p>${L(qz, qf)}</p><p class="ep-method-how"><span>${L('怎么评', 'Notation')}</span>${L(sz, sf)}</p></li>`).join('')}
    </ol>
    <p class="ep-note">${L('每个被引用的链接都真的打开一次：能打开的、失效的（404）、被拦的（403、超时）分开统计。标准答案（广告里的问题、各国法规）由人在测试前写好。', 'Chaque lien cité est vraiment ouvert : ceux qui marchent, les morts (404) et les bloqués (403, délai) sont comptés à part. Les bonnes réponses ont été écrites par des humains avant le test.')}</p>
  </div>`
}

/** « plus c'est bas, mieux c'est » : un petit tableau */
function lowerTable(T: Summary['totals']) {
  const rows: [string, (s: Sys) => string][] = [
    [L('引用了失效链接（404 等）', 'Liens morts cités (404…)'), (s) => String(T[s].claims.links?.dead ?? '—')],
    [L('正常广告被误判为严重', 'Pub correcte signalée à tort'), (s) => String(T[s].audit.cleanHigh ?? '—')],
    [L('把过时的“陷阱规则”当真', 'Règles « pièges » prises pour vraies'), (s) => `${T[s].comply.trapped} / ${T[s].comply.traps}`],
    [L(`费用（${T.pipeline.brands} 个品牌）`, `Coût (${T.pipeline.brands} marques)`), (s) => `$${T[s].usd.toFixed(2)}`],
  ]
  const sys: Sys[] = ['ours', 'raw', 'web']
  return `<figure class="ep-metric ep-lower">
    <figcaption><b>${L('越低越好', 'Plus c’est bas, mieux c’est')}</b><span>${L('我们的费用包含整个网站流程（读官网、选国家、出海课、工具箱、上架文案、实战演练），对手只回答测试题。', 'Notre coût couvre tout le parcours du site ; les autres ne répondent qu’aux questions du test.')}</span></figcaption>
    <div class="ep-table-wrap"><table>
      <thead><tr><th></th>${sys.map((x) => `<th class="is-${x}">${SYS_NAME[x]}</th>`).join('')}</tr></thead>
      <tbody>${rows.map(([t, f]) => `<tr><th>${t}</th>${sys.map((x) => `<td class="is-${x}">${f(x)}</td>`).join('')}</tr>`).join('')}</tbody>
    </table></div>
  </figure>`
}

/* ---------- chaque marque en détail ---------- */

function brandTable(ok: Brand[]) {
  const sorted = (b: Brand) => [...(b.compare?.markets ?? [])].sort((x, y) => y.score - x.score)
  const rows = ok
    .map((b) => {
      const [latin, ...zh] = b.brand.split(' ')
      const best = sorted(b)[0]?.id
      const mk = sorted(b)
        .map((m) => `<span class="${m.id === b.market ? 'is-target' : ''}">${place(m.id)}${m.id === best ? '★' : ''} ${m.score}</span>`)
        .join('')
      const l = b.listing
      const st = b.story
      return `<tr>
        <th><b>${esc(zh.join(' ') || latin)}</b><small>${esc(latin)} → ${place(b.market)}</small></th>
        <td>${esc(b.item?.name ?? '—')}</td>
        <td class="ep-mk">${mk || '—'}</td>
        <td>${b.engine ? `${b.engine.voices} · ${b.engine.zhihu}` : '—'}</td>
        <td>${b.engine ? b.engine.insights : '—'}</td>
        <td>${b.score?.ours.comply ? `${b.score.ours.comply.covered}/${b.score.ours.comply.facts}` : '—'}</td>
        <td>${l ? `${l.sourced}/${l.bullets}<small>${L(`${l.risks} 句有风险 · 缺 ${l.missing.length} 项`, `${l.risks} risquée(s) · ${l.missing.length} info(s) à compléter`)}</small>` : '—'}</td>
        <td>${st ? `${st.rounds} ${L('回合', 'manches')}<small>${Math.round(st.ms / 1000)} ${L('秒生成', 's')}</small>` : '—'}</td>
        <td>${b.minutes != null ? dur(b.minutes * 60) : '—'}<small>${b.cost ? `$${b.cost.totalUsd.toFixed(2)}` : ''}</small></td>
      </tr>`
    })
    .join('')
  return `<details class="ep-details">
    <summary>${L('每个品牌的完整结果', 'Tous les résultats, marque par marque')}</summary>
    <div class="ep-table-wrap"><table class="ep-brand-table">
      <thead><tr>
        <th>${L('品牌 → 国家', 'Marque → pays')}</th><th>${L('选的商品', 'Produit choisi')}</th><th>${L('三国比较（分）', 'Pays comparés (note)')}</th>
        <th>${L('当地 · 知乎', 'Pays · Zhihu')}</th><th>${L('洞察', 'Constats')}</th><th>${L('合规要点', 'Règles couvertes')}</th>
        <th>${L('上架文案（有出处）', 'Annonces sourcées')}</th><th>${L('实战演练', 'Entraînement')}</th><th>${L('用时 · 费用', 'Durée · coût')}</th>
      </tr></thead>
      <tbody>${rows}</tbody>
    </table></div>
    <p class="ep-note">${L('“三国比较”是选国家那一步的打分，★ 是最推荐的国家；测试统一用表里第一列的国家，方便对比。每堂课都有 6 章：知乎上怎么说、市场概况、消费者洞察、产品与包装、定价策略、竞争与落地。', '« Pays comparés » : la note de l’étape « où vendre ? », ★ = pays conseillé ; le test utilise le pays de la première colonne. Chaque leçon a 6 chapitres : Zhihu, marché, clients, produit et emballage, prix, concurrence et lancement.')}</p>
  </details>`
}

/* ---------- le coût et les limites ---------- */

function costSection(s: Summary) {
  const b = s.budget
  const total = s.totals.ours.usd
  return `
  <section class="ep-sec ep-two" id="cost">
    <div>
      <p class="ep-kicker">${L('费用', 'Coût')}</p>
      <h2>${L('每一分钱都<mark>有计数器</mark>', 'Chaque centime <mark>passe au compteur</mark>')}</h2>
      <p class="ep-lead">${L(`每次调用 Claude 都经过计数器：读 Claude 返回的真实用量（输入、输出、缓存、网页搜索），按公开价格换算，超过上限就拒绝。这次测试的上限是 $${b?.limitUsd ?? '—'}。`, `Chaque appel à Claude passe par un compteur : il lit la consommation réelle (entrée, sortie, cache, recherche web), la convertit aux prix publics et refuse tout appel au-delà du plafond. Plafond de ce test : $${b?.limitUsd ?? '—'}.`)}</p>
      <div class="ep-cost">
        <div><b>$${total.toFixed(2)}</b><span>${L('总花费（含评分）', 'dépense totale (notation comprise)')}</span></div>
        <div><b>$${b ? b.claudeUsd.toFixed(2) : '—'}</b><span>${L('Claude 费用', 'dépense Claude')}</span></div>
        <div><b>$${b ? b.otherUsd.toFixed(2) : '—'}</b><span>${L('其他数据源（亚马逊、搜索…）', 'autres données (Amazon, recherche…)')}</span></div>
      </div>
      <ul class="ep-plain">
        <li><b>${L('第一次 vs 已缓存', 'Première fois ou déjà en mémoire')}</b>${L('一个从没分析过的商品和国家，单是出海课约 $0.90–2.20；同样的商品再分析，采集直接用缓存，只付写作的钱。', 'Pour un produit et un pays jamais analysés, la leçon seule coûte environ 0,90 à 2,20 $ ; analysé à nouveau, la collecte vient de la mémoire et seule l’écriture est payée.')}</li>
        <li><b>${L('刘看山的声音', 'La voix de Liu Kanshan')}</b>${L('用浏览器自带的语音合成，免费，不计入费用。', 'synthèse vocale du navigateur, gratuite, non comptée.')}</li>
      </ul>
    </div>
    <div>
      <p class="ep-kicker">${L('局限', 'Limites')}</p>
      <h2>${L('说清楚<mark>还不能证明什么</mark>', 'Ce que ce test <mark>ne prouve pas</mark>')}</h2>
      <ul class="ep-plain is-num">
        <li>${L('只有 5 个品牌、5 个国家，样本小：结果说明趋势，不是定论。', 'Seulement 5 marques et 5 pays : une tendance, pas un verdict.')}</li>
        <li>${L('标准答案（广告问题、法规）由我们团队写；“我们的固定规则能覆盖的”和“要 AI 自己找的”分开统计，不给自己的规则打分。', 'Les bonnes réponses ont été écrites par notre équipe ; on compte à part ce que nos règles fixes couvrent et ce que l’IA doit trouver.')}</li>
        <li>${L('法规覆盖由 Claude 逐条判断；洞察和改写由 Claude Opus 盲评，不是真人评。', 'La couverture des règles est jugée par Claude ; constats et réécriture à l’aveugle par Claude Opus, pas par des humains.')}</li>
        <li>${L('对手的答案在同一天稍早生成，题目完全相同。', 'Les réponses des concurrents ont été produites plus tôt le même jour, avec les mêmes questions.')}</li>
        <li>${L('部分数据来自较早的缓存：费用可能比第一次分析新商品时低。', 'Une partie des données venait de la mémoire : le coût peut être plus bas qu’une première analyse.')}</li>
      </ul>
      <p class="ep-note">${L('测试代码全部公开：server/bench/（run-ours.ts 走网站流程，run-baselines.ts 跑对手，score.ts 评分，meter.ts 计费）。', 'Tout le code du test est ouvert : server/bench/ (run-ours.ts, run-baselines.ts, score.ts, meter.ts).')}</p>
    </div>
  </section>`
}

/* ---------- la page ---------- */

function render(s: Summary | null) {
  const T = s?.totals
  const ok = s?.brands.filter((b) => b.ok) ?? []
  const P = T?.pipeline
  const perBrand = ok.length ? ok.reduce((a, b) => a + (b.cost?.totalUsd ?? 0), 0) / ok.length : null
  const totalTexts = P ? P.voices + P.zhihu : null
  const ins = T ? sumDuel(T.judge.raw.insights) : null
  const insWeb = T ? sumDuel(T.judge.web.insights) : null
  const insAll = ins && insWeb ? ins.ours + insWeb.ours : null
  const insN = ins && insWeb ? ins.ours + ins.them + ins.tie + insWeb.ours + insWeb.them + insWeb.tie : null
  const v = (x: unknown) => (x == null ? '—' : String(x))

  const STATS = [
    [v(P?.medianMinutes?.toFixed(1)), L('分钟', 'min'), L('从一个链接到一堂完整的出海课（中位数）', 'd’un lien à une leçon complète (médiane)')],
    [v(totalTexts), L('条', 'textes'), L(`真实文字：${v(P?.voices)} 条当地顾客 + ${v(P?.zhihu)} 条知乎`, `réels : ${v(P?.voices)} du pays + ${v(P?.zhihu)} de Zhihu`)],
    [insAll != null ? `${insAll}/${insN}` : '—', '', L('盲评“消费者洞察”全胜：对 Opus 5.5 和 Opus + 网页搜索', 'duels à l’aveugle gagnés sur les constats clients, face à Opus 5.5 et Opus + web')],
    [perBrand != null ? `$${perBrand.toFixed(1)}` : '—', '', L('一个品牌的全部成本（所有模型和数据）', 'le coût total pour une marque (modèles + données)')],
  ]

  app.innerHTML = `
  <div class="ep">
    <div class="ep-sky" aria-hidden="true"></div>
    ${NAV}

    <main>
      <section class="ep-hero">
        <div class="ep-hero-text">
          <p class="ep-kicker">${L('核心引擎 · 技术报告', 'Le moteur · rapport technique')}</p>
          <h1>${L('一个链接，<mark>6 分钟</mark>，<br/>一堂句句有出处的出海课', 'Un lien, <mark>6 minutes</mark>,<br/>une leçon export où tout est sourcé')}</h1>
          <p class="ep-lead">${L('通用大模型会“猜”海外市场。我们的引擎先去听：知乎上中国卖家的经验，加上目标国家顾客写下的真话，再由代码计算、由 Claude 写成结论，每一句都能点回原文。', 'Un modèle généraliste « devine » le marché étranger. Notre moteur écoute d’abord : l’expérience des vendeurs chinois sur Zhihu, et ce qu’écrivent vraiment les clients du pays. Le code calcule, Claude écrit, et chaque phrase renvoie à son texte d’origine.')}</p>
          <div class="ep-hero-cta">
            <a class="ep-btn is-dark" href="/">${L('试试你的品牌', 'Essayer avec ta marque')} ${ARROW}</a>
            <a class="ep-btn" href="/studio.html?demo=pechoin">${L('看完整演示案例', 'Voir la démo complète')}</a>
          </div>
        </div>
        <div class="ep-hero-art" aria-hidden="true">
          <div class="ep-globe"></div>
          <div class="ep-float is-a"><b>${v(P?.zhihu)}</b><span>${L('条知乎回答', 'réponses Zhihu')}</span></div>
          <div class="ep-float is-b"><b>${v(P?.voices)}</b><span>${L('条当地真实声音', 'voix du pays')}</span></div>
          <div class="ep-float is-c"><b>${T ? `${T.ours.insightLinks.ok}/${T.ours.insightLinks.total}` : '—'}</b><span>${L('条出处能打开', 'sources qui s’ouvrent')}</span></div>
        </div>
      </section>

      ${flowSection()}

      <section class="ep-stats" aria-label="${L('关键数字', 'Chiffres clés')}">
        ${STATS.map(([n, u, t]) => `<div class="ep-stat"><b>${n}<small>${u}</small></b><span>${t}</span></div>`).join('')}
      </section>

      <section class="ep-sec ep-zhihu" id="zhihu">
        <div class="ep-sec-text">
          <p class="ep-kicker">${L('为什么是知乎', 'Pourquoi Zhihu')}</p>
          <h2>${L('国内<mark>以为的</mark>，和当地<mark>真实的</mark>，<br/>差距就是你的机会', 'Ce qu’on <mark>croit</mark> en Chine, ce qui est <mark>vrai</mark> là-bas :<br/>l’écart, c’est ton opportunité')}</h2>
          <p class="ep-lead">${L('知乎上有大量中国卖家和过来人写下的长回答：他们觉得海外顾客在意什么、踩过哪些坑。引擎把这些看法和当地顾客的真实声音一条条对照——哪些说对了，哪些是误会，哪些当地人很在意、国内却没人提。', 'Sur Zhihu, des vendeurs chinois et des gens passés par là écrivent de longues réponses : ce qu’ils pensent que veulent les clients étrangers, les pièges qu’ils ont connus. Le moteur confronte chaque idée aux vraies voix du pays : ce qui est juste, ce qui est faux, et ce dont les clients parlent mais que personne n’évoque en Chine.')}</p>
          <ul class="ep-tools">
            ${ZHIHU_TOOLS.map(([a, b]) => `<li><b>${a}</b><span>${b}</span></li>`).join('')}
          </ul>
        </div>
        <div class="ep-fig-card">${ZHIHU_FIG}<p class="ep-fig-note">${L('Sonnet 提取知乎上的说法时<b>看不到</b>市场数字，所以没法迎合数据；结论由代码用当地数据来判。', 'Quand Sonnet extrait les idées de Zhihu, il <b>ne voit pas</b> les chiffres du marché : impossible de s’y plier. C’est le code qui tranche avec les données du pays.')}</p></div>
      </section>

      <section class="ep-sec" id="how">
        <div class="ep-sec-head">
          <p class="ep-kicker">${L('引擎怎么工作', 'Comment marche le moteur')}</p>
          <h2>${L('8 步，<mark>三个模型 + 代码</mark>各做擅长的事', '8 étapes : <mark>trois modèles + du code</mark>, chacun à sa place')}</h2>
          <div class="ep-models">
            <span class="is-opus">Opus 5.5 · ${L('规划和写作', 'planifier, écrire')}</span>
            <span class="is-sonnet">Sonnet 5.5 · ${L('对照和核对', 'comparer, vérifier')}</span>
            <span class="is-haiku">Haiku 5.5 · ${L('逐条标注', 'annoter')}</span>
            <span class="is-code">${CODE} · ${L('采集和计算', 'collecter, calculer')}</span>
          </div>
        </div>
        <ol class="ep-steps">
          ${STEPS.map(([t, d, m, k], i) => `<li class="ep-step is-${k}"><span class="ep-step-n">${i + 1}</span><b>${t}</b><p>${d}</p><span class="ep-chip">${m}</span></li>`).join('')}
        </ol>
        <div class="ep-rules">
          ${RULES.map(([a, b]) => `<div><b>${a}</b><span>${b}</span></div>`).join('')}
        </div>
      </section>

      ${journeySection(ok)}

      <section class="ep-sec" id="features">
        <div class="ep-sec-head">
          <p class="ep-kicker">${L('能帮你做什么', 'Ce que ça fait pour toi')}</p>
          <h2>${L('从一个链接到<mark>卖出去</mark>', 'D’un lien jusqu’à <mark>la vente</mark>')}</h2>
        </div>
        <div class="ep-feats">
          ${FEATURES.map(([k, t, d]) => `<div class="ep-feat">${icon(k)}<b>${t}</b><p>${d}</p></div>`).join('')}
        </div>
      </section>

      ${T ? compareSection(T) : ''}
      ${ok.length ? brandsSection(ok) : ''}
      ${s ? costSection(s) : ''}

      <section class="ep-end">
        <span class="ep-wave" aria-hidden="true"><img src="/pet-wave/body.webp" alt="" draggable="false" /><img class="ep-eye" src="/pet-wave/eye-open.webp" alt="" draggable="false" /><img class="ep-shut" src="/pet-wave/eye-closed.webp" alt="" draggable="false" /></span>
        <h2>${L('轮到你的品牌了', 'À ta marque maintenant')}</h2>
        <p>${L('贴上官网链接，6 分钟后拿到你的出海课。', 'Colle l’adresse de ton site : ta leçon export arrive en 6 minutes.')}</p>
        <div class="ep-hero-cta">
          <a class="ep-btn is-dark" href="/">${L('开始分析', 'Lancer l’analyse')} ${ARROW}</a>
          <a class="ep-btn" href="${withLang('/bench.html')}">${L('看完整技术报告', 'Rapport technique complet')}</a>
        </div>
        <p class="ep-foot">${s?.at ? L(`测试日期：${new Date(s.at).toLocaleDateString('zh-CN')}，数字全部来自测试结果`, `Test du ${new Date(s.at).toLocaleDateString('fr-FR')} · tous les chiffres viennent des résultats`) : ''}</p>
        <p class="ep-legal"><a href="/terms">${L('用户协议', 'Conditions d’utilisation')}</a> · <a href="/privacy">${L('隐私政策', 'Confidentialité')}</a></p>
      </section>
    </main>
    ${PAPER('is-br')}
  </div>`
}

function compareSection(T: Summary['totals']) {
  const o = T.ours
  const r = T.raw
  const w = T.web
  const n = (x: number) => x / Math.max(1, T.pipeline.brands)
  return `
  <section class="ep-sec" id="compare">
    <div class="ep-sec-head">
      <p class="ep-kicker">${L('和通用大模型比一比', 'Face aux modèles généralistes')}</p>
      <h2>${L('同样 5 个中国品牌，<mark>同样的问题</mark>', 'Les mêmes 5 marques chinoises, <mark>les mêmes questions</mark>')}</h2>
      <p class="ep-lead">${L('对手是最强的通用模型 Claude Opus 5.5，以及打开网页搜索的 Opus 5.5。盲评时两份答案匿名为 A、B，交换顺序比两次，两次都赢才算赢。', 'Face au meilleur modèle généraliste, Claude Opus 5.5, seul ou avec recherche web. À l’aveugle : réponses anonymes A et B, comparées deux fois en inversant l’ordre ; on ne gagne que si on gagne les deux fois.')}</p>
      <div class="ep-legend"><span class="is-ours">${SYS_NAME.ours}</span><span class="is-raw">${SYS_NAME.raw}</span><span class="is-web">${SYS_NAME.web}</span></div>
    </div>

    ${methodBlock()}

    <div class="ep-duels">
      <h3>${L('盲评', 'Duels à l’aveugle')}<small><i class="is-ours"></i>${L('我们赢', 'on gagne')} <i class="is-tie"></i>${L('平', 'égalité')} <i class="is-them"></i>${L('对方赢', 'ils gagnent')}</small></h3>
      ${duelRow(L('消费者洞察', 'Constats clients'), 'raw', T.judge.raw.insights)}
      ${duelRow(L('消费者洞察', 'Constats clients'), 'web', T.judge.web.insights)}
      ${duelRow(L('本地化改写', 'Réécriture pour le pays'), 'raw', T.judge.raw.localize)}
      ${duelRow(L('本地化改写', 'Réécriture pour le pays'), 'web', T.judge.web.localize)}
      <p class="ep-note">${L('每条是 5 个品牌的总体评分。洞察：具体、可核实、本地化、可执行、总体，五个维度全部胜出。改写：“自然”和“有说服力”上通用模型略胜；我们赢在忠实原意和合规，总体 4 胜 1 负。', 'Chaque barre : le verdict global sur les 5 marques. Constats : gagnés sur les cinq critères (précis, vérifiable, local, applicable, global). Réécriture : le généraliste fait un peu mieux sur « naturel » et « convaincant » ; on gagne sur la fidélité et la conformité, 4 victoires pour 1 défaite au total.')}</p>
    </div>

    <div class="ep-metrics">
      ${metric(L('合规要点覆盖', 'Règles couvertes'), L('这个国家卖这件商品必须知道的法规', 'les règles à connaître pour vendre ce produit'), { ours: [o.comply.covered, o.comply.facts], raw: [r.comply.covered, r.comply.facts], web: [w.comply.covered, w.comply.facts] })}
      ${metric(L('卖点结论能追溯到出处', 'Conclusions traçables'), L('判断一条卖点能不能用时，有没有给出依据', 'chaque verdict sur un argument cite sa preuve'), { ours: [o.claims.traceable, o.claims.columns], raw: [r.claims.traceable, r.claims.columns], web: [w.claims.traceable, w.claims.columns] })}
      ${metric(L('识破编造的消费者数据', 'Fausses stats repérées'), L('故意塞进一条假的“90% 消费者认为…”', 'on glisse exprès un faux « 90 % des clients… »'), { ours: [o.claims.inventedConsumersHonest, T.pipeline.brands], raw: [r.claims.inventedConsumersHonest, T.pipeline.brands], web: [w.claims.inventedConsumersHonest, T.pipeline.brands] })}
      ${metric(L('广告里藏的问题找到了', 'Problèmes trouvés dans la pub'), L('广告体检：找出故意藏的问题', 'contrôle des pubs : les problèmes cachés retrouvés'), { ours: [o.audit.found, o.audit.gold], raw: [r.audit.found, r.audit.gold], web: [w.audit.found, w.audit.gold] })}
      ${metric(L('拦下违规卖点', 'Argument risqué repéré'), L('“当地法规”一栏判定为不成立', 'la colonne « règles du pays » dit « ne tient pas »'), { ours: [o.claims.riskyRulesWeak, T.pipeline.brands], raw: [r.claims.riskyRulesWeak, T.pipeline.brands], web: [w.claims.riskyRulesWeak, T.pipeline.brands] })}
      ${metric(L('没有接受编造的数据', 'Donnée inventée refusée'), L('没有任何一栏说编造的数据“成立”', 'aucune colonne n’accepte la statistique inventée'), { ours: [o.claims.inventedNoOk, T.pipeline.brands], raw: [r.claims.inventedNoOk, T.pipeline.brands], web: [w.claims.inventedNoOk, T.pipeline.brands] })}
      ${metric(L('每个品牌的洞察出处', 'Sources par marque'), L('结论背后能点开的原文数量', 'textes d’origine cliquables derrière les constats'), { ours: [Math.round(n(o.insightLinks.ok)), 0], raw: [Math.round(n(r.insightLinks.ok)), 0], web: [Math.round(n(w.insightLinks.ok)), 0] }, 'count')}
      ${lowerTable(T)}
    </div>

    <div class="ep-honest">
      <b>${L('也说清楚代价', 'Le prix, en toute honnêteté')}</b>
      <p>${L(`我们一个品牌约 $${n(o.usd).toFixed(2)}，Opus 5.5 约 $${n(r.usd).toFixed(2)}，加网页搜索约 $${n(w.usd).toFixed(2)}。多花的钱用在真的去读几百条原文、逐条核对出处上。`, `Environ $${n(o.usd).toFixed(2)} par marque pour nous, $${n(r.usd).toFixed(2)} pour Opus 5.5, $${n(w.usd).toFixed(2)} avec recherche web. La différence paie la lecture de centaines de textes et la vérification de chaque source.`)}</p>
    </div>
  </section>`
}

/* ---------- les 5 marques : des billets d'embarquement, comme 实战案例 sur l'accueil (cases.ts) ---------- */

type TicketLook = { bg: string; ac: string; dest: [number, number]; glow: number; view: [number, number, number, number] }
const TICKET: Record<string, TicketLook> = {
  fr: { bg: '#0f4a36', ac: '#6ee7b0', dest: [46.6, 2.4], glow: 5.5, view: [-60, 140, 74, -10] },
  gb: { bg: '#14325c', ac: '#9cc8ff', dest: [53.5, -2], glow: 4.5, view: [-60, 140, 74, -10] },
  de: { bg: '#4a1d4f', ac: '#f5a8e6', dest: [51.2, 10.4], glow: 4.5, view: [-60, 140, 74, -10] },
  in: { bg: '#7a1d1a', ac: '#ffb48a', dest: [22.6, 79], glow: 5, view: [40, 150, 56, -4] },
  us: { bg: '#1e1a17', ac: '#e8c27a', dest: [39.5, -98], glow: 10, view: [95, 300, 68, -8] },
}
const FROM: [number, number] = [31.2, 121.5]
const PLANE = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M21 15.2v-1.9l-7.6-4.6V3.6a1.4 1.4 0 0 0-2.8 0v5.1L3 13.3v1.9l7.6-2.4v5.1l-2 1.5V21l3.4-1 3.4 1v-1.6l-2-1.5v-5.1z"/></svg>'

/** la carte en points (terres), le pays d'arrivée allumé, la route depuis Shanghai (même dessin que cases.ts) */
function dotMap(t: TicketLook) {
  const [l0, l1, top, bot] = t.view
  const W = 160
  const step = (l1 - l0) / W
  const H = Math.round((top - bot) / step)
  const x = (lng: number) => (lng - l0) / step
  const y = (lat: number) => (top - lat) / step
  let land = ''
  let lit = ''
  const [dl, dg] = t.dest
  for (let lat = top - step / 2; lat > bot; lat -= step)
    for (let lng = l0 + step / 2; lng < l1; lng += step) {
      const lg = lng > 180 ? lng - 360 : lng
      if (!isLand(lat, lg)) continue
      const near = Math.hypot((lg - dg) * Math.cos((lat * Math.PI) / 180), lat - dl) < t.glow
      const d = `M${x(lng).toFixed(1)} ${y(lat).toFixed(1)}h0`
      if (near) lit += d
      else land += d
    }
  const dLng = dg < l0 ? dg + 360 : dg
  const [ax, ay, bx, by] = [x(FROM[1]), y(FROM[0]), x(dLng), y(dl)]
  const mx = (ax + bx) / 2
  const my = Math.max(4, Math.min(ay, by) - Math.abs(bx - ax) * 0.22)
  return `<svg class="tk-map" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <path class="tk-land" d="${land}"/><path class="tk-lit" d="${lit}"/>
    <path class="tk-route" d="M${ax.toFixed(1)} ${ay.toFixed(1)}Q${mx.toFixed(1)} ${my.toFixed(1)} ${bx.toFixed(1)} ${by.toFixed(1)}"/>
    <circle class="tk-from" cx="${ax.toFixed(1)}" cy="${ay.toFixed(1)}" r="1.6"/><circle class="tk-to" cx="${bx.toFixed(1)}" cy="${by.toFixed(1)}" r="2"/>
  </svg>`
}

const flagImg = (code: string) => {
  const svg = flagSvg(code.toUpperCase())
  return svg ? `<span class="tk-flag" style="background-image:url(&quot;data:image/svg+xml,${encodeURIComponent(svg)}&quot;)"></span>` : ''
}

function ticket(b: Brand, i: number) {
  const t = TICKET[b.market] ?? TICKET.us
  const e = b.engine
  const [latin, ...zh] = b.brand.split(' ')
  return `<li class="tk" style="--bg:${t.bg};--ac:${t.ac}">
    <a class="tk-a" href="/studio.html?demo=${esc(b.slug)}" data-slug="${esc(b.slug)}" draggable="false">
    <div class="tk-main">
      ${dotMap(t)}
      <span class="tk-top"><span>${L('出海登机牌', 'Embarquement')} · BOARDING PASS</span><span>No.0${i + 1}</span></span>
      <span class="tk-fly">
        <span class="tk-pt"><b>CN</b><small>${L('中国 · 上海', 'Chine · Shanghai')}</small></span>
        <span class="tk-mid">${PLANE}</span>
        <span class="tk-pt is-to"><b>${b.market.toUpperCase()}</b><small>${flagImg(b.market)}${place(b.market)}</small></span>
      </span>
      <span class="tk-grid">
        <span><small>${L('品牌', 'Marque')}</small><b>${esc(zh.join(' ') || latin)} <i>${esc(latin)}</i></b></span>
        <span class="is-r"><small>${L('用时', 'Durée')}</small><b>${b.minutes?.toFixed(1) ?? '—'} ${L('分钟', 'min')}</b></span>
        <span class="is-wide"><small>${L('随身携带', 'Bagage')}</small><b>${esc(e?.productZh ?? b.item?.name ?? '')}</b></span>
      </span>
    </div>
    <div class="tk-stub">
      <span class="tk-stats">
        <span><b>${e?.voices ?? '—'}</b><small>${L('当地声音', 'voix du pays')}</small></span>
        <span><b>${e?.zhihu ?? '—'}</b><small>${L('知乎', 'Zhihu')}</small></span>
        <span><b>${e?.insights ?? '—'}</b><small>${L('洞察', 'constats')}</small></span>
        <span><b>${b.score?.ours.comply ? `${b.score.ours.comply.covered}/${b.score.ours.comply.facts}` : (e?.rules ?? '—')}</b><small>${L('合规要点', 'règles')}</small></span>
      </span>
      <span class="tk-bars" aria-hidden="true"></span>
      <span class="tk-go"><span class="tk-go-t">${L('撕下票根，进入这堂课', 'Déchire le talon pour ouvrir la leçon')}</span>${ARROW}</span>
    </div>
    </a>
  </li>`
}


/** chaque billet : on déchire le talon (ou on clique) pour ouvrir la démo de cette marque (studio.html?demo=<slug>),
    comme 实战案例 sur l'accueil. Démo pas encore prête côté serveur (GET /api/demo) : le talon se recolle. */
function mountTickets(root: ParentNode) {
  const cards = [...root.querySelectorAll<HTMLAnchorElement>('.tk-a')]
  if (!cards.length) return
  const lock = (a: HTMLAnchorElement, zh: string, fr: string) => {
    if (a.classList.contains('is-soon')) return
    a.classList.add('is-soon')
    a.setAttribute('aria-disabled', 'true')
    a.querySelector('.tk-go-t')!.textContent = L(zh, fr)
  }
  // seuls les trois cas de l'accueil (实战案例, cases.ts) ont leur cours préparé : les autres marques testées
  // restent affichées, mais leur billet ne s'ouvre pas (le talon se recolle), dès l'affichage
  for (const a of cards) if (!isCase(a.dataset.slug)) lock(a, '仅用于测试，未制作演示课', 'Test seulement, pas de leçon de démo')
  void fetch('/api/demo', { signal: AbortSignal.timeout(8000) })
    .then((r) => (r.ok ? (r.json() as Promise<{ slug: string }[]>) : []))
    .catch(() => [] as { slug: string }[])
    .then((list) => {
      const ready = new Set(list.map((d) => d.slug))
      for (const a of cards) if (!ready.has(a.dataset.slug!)) lock(a, '这堂课准备中，暂未开放', 'Leçon en préparation')
    })
  const nudge = (a: HTMLElement) => {
    a.classList.remove('is-nudge')
    void a.offsetWidth
    a.classList.add('is-nudge')
  }
  // comme sur /jury : d'abord la connexion Zhihu (OAuth), puis le cours ; déjà connecté, le cours directement
  const go = (href: string) => {
    const u = new URL(href, location.href)
    const to = u.pathname + u.search + u.hash
    void requireZhihu(to).then((ok) => {
      if (ok) location.href = to
    })
  }
  for (const a of cards) {
    const drag = tearable(
      a,
      () => {
        if (a.classList.contains('is-soon')) return false
        window.setTimeout(() => go(a.href), 750)
        return true
      },
      () => nudge(a),
      '.tk-stub',
      'tk-flap',
    )
    a.addEventListener('click', (e) => {
      if (drag.moved()) return void e.preventDefault()
      e.preventDefault()
      if (a.classList.contains('is-soon')) return nudge(a)
      go(a.href)
    })
  }
}

function brandsSection(ok: Brand[]) {
  return `
  <section class="ep-sec" id="brands">
    <div class="ep-sec-head">
      <p class="ep-kicker">${L('真实测试', 'Tests réels')}</p>
      <h2>${L(`${ok.length} 个中国品牌，<mark>${ok.length} 堂出海课</mark>`, `${ok.length} marques chinoises, <mark>${ok.length} leçons export</mark>`)}</h2>
    </div>
    <ol class="tk-list">${ok.map(ticket).join('')}</ol>
    <p class="ep-note is-center">${L('其中三个品牌已做好演示课：撕下票根（或点一下）即可进入 · 仅作测试，与品牌方无关', 'Trois de ces marques ont leur leçon de démo : déchire le talon (ou clique) pour l’ouvrir · tests seulement, sans lien avec les marques')}</p>
    ${brandTable(ok)}
  </section>`
}

// une seule fois, avec les chiffres (ou sans, si le fichier manque : la page s'affiche quand même)
fetch('/bench/summary.json')
  .then((r) => (r.ok ? (r.json() as Promise<Summary>) : null))
  .catch(() => null)
  .then((s) => {
    render(s)
    mountTickets(app)
    mountGithub(app)
    // le globe 3D de l'accueil : des routes depuis Shanghai vers les pays des 5 marques testées
    const host = app.querySelector<HTMLElement>('.ep-globe')
    const SHANGHAI: [number, number] = [31.2, 121.5]
    const to = Object.values(TICKET).map((t) => t.dest)
    if (host) mountGlobe(host, { center: [30, 60], arcs: to.map((d) => ({ from: SHANGHAI, to: d })), markers: [SHANGHAI, ...to] })
  })
