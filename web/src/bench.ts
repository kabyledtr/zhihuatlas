// Page « 技术报告 » (/bench.html) : comment fonctionne le moteur d'analyse, et le banc d'essai qui le compare à
// Claude Opus 5.5 seul et à Claude Opus 5.5 avec recherche web, sur de vraies marques chinoises.
// Les chiffres viennent de /bench/summary.json (écrit par server/bench/build-site.ts à partir des résultats du banc) :
// rien n'est saisi à la main sur cette page, sauf l'explication du fonctionnement.

import './style.css'
import './bench.css'
import { LOGO } from './logo'
import { bindEngineDeepDive, engineDeepDive, type EngineExample } from './benchEngine'

type Sys = 'ours' | 'raw' | 'web'
interface Step {
  id: string
  page: string
  zh: string
  seconds: number
  claudeUsd: number
  otherUsd: number
  ok: boolean
}
interface Brand {
  slug: string
  brand: string
  url: string
  market: string
  place: string
  ok: boolean
  error: string | null
  item: { name: string; fromCatalog: boolean; url: string | null } | null
  company: string | null
  minutes: number | null
  cost: { claudeUsd: number; otherUsd: number; totalUsd: number } | null
  flow: Step[]
  engine: { product: string; productZh: string; voices: number; zhihu: number; insights: number; rules: number; coverageNoteZh: string | null } | null
  chapters: string[]
  compare: { markets?: { id: string; score: number | null; rank: number; confidence: string }[]; best?: string | null; summaryZh?: string | null; error?: string } | null
  listing: { status: string; engine: string; error: string | null; platforms: string[]; bullets: number; sourced: number; risks: number; missing: string[] } | null
  story: { engine: string; rounds: number; ms: number } | null
  score: Record<Sys, { usd: number | null } & Record<string, unknown>>
  judge: Record<'raw' | 'web', { insights?: Record<string, string>; localize?: Record<string, string> }> | null
}
type Num = number
interface Totals {
  audit: { gold: Num; found: Num; cleanHigh: Num; adHold: Num; cleanClear: Num; quotes: Num; exactQuotes: Num; answered: Num }
  claims: { riskyRulesWeak: Num; inventedNoOk: Num; columns: Num; withWorkingLink: Num; traceable: Num; links: { total: Num; ok: Num; dead: Num; blocked: Num } }
  insightLinks: { total: Num; ok: Num; dead: Num; blocked: Num }
  comply: { facts: Num; covered: Num; traps: Num; trapped: Num; links: { total: Num; ok: Num; dead: Num } }
  usd: Num
}
interface Summary {
  at: string
  models: Record<Sys, string>
  budget: { limitUsd: number; claudeUsd: number | null; otherUsd: number | null; calls: number | null; refused: number; retestUsd?: number | null; byModel: Record<string, { calls: number; usd: number; in: number; out: number; cacheRead: number }> }
  /** résultats avant le re-test ciblé (amélioration des outils où l'on perdait) */
  before?: { totals: Summary['totals'] } | null
  totals: Record<Sys, Totals> & {
    judge: Record<'raw' | 'web', { insights: Record<string, { ours: number; them: number; tie: number }>; localize: Record<string, { ours: number; them: number; tie: number }> }>
    pipeline: { brands: number; complete: number; medianMinutes: number | null; voices: number; zhihu: number }
  }
  brands: Brand[]
}

const app = document.querySelector<HTMLDivElement>('#app')!
/** la page existe en chinois (par défaut) et en français : /bench.html?lang=fr */
const FR = new URLSearchParams(location.search).get('lang') === 'fr'
const L = (zh: string, en: string) => (FR ? en : zh)
document.documentElement.lang = FR ? 'fr' : 'zh-CN'
if (FR) document.title = 'Rapport technique · Comment Liu Kanshan fabrique une analyse export · Zhihu × Liu Kanshan'
/** un texte venu des résultats (souvent en chinois) : en français, on garde sa partie latine si elle existe */
const latin = (v: string) => (FR ? v.replace(/[　-鿿＀-￯]+/g, ' ').replace(/\s+/g, ' ').trim() || v : v)
const PLACE_ZH: Record<string, string> = { us: '美国', gb: '英国', de: '德国', fr: '法国', in: '印度' }
const PLACE_FR: Record<string, string> = { us: 'États-Unis', gb: 'Royaume-Uni', de: 'Allemagne', fr: 'France', in: 'Inde' }
const place = (id: string) => (FR ? PLACE_FR : PLACE_ZH)[id] ?? id
const STEP_FR: Record<string, string> = { analyze: 'Lecture du site', deep: 'Positionnement', confirm: 'Confirmer · choisir le produit', compare: 'Comparer 3 pays', lesson: 'La leçon (moteur)', tools: 'Les outils (10 outils)', listing: 'Kit d’annonces', story: 'Entraînement' }
const PAGE_FR: Record<string, string> = { 出海内容包: 'Kit d’annonces', 实战演练: 'Entraînement', 首页: 'Accueil', 确认: 'Confirmation', 地图: 'Carte', 课堂: 'Leçon', 工具箱: 'Outils', 内容包: 'Kit d’annonces', 演练: 'Entraînement' }
const CHAP_FR: Record<string, string> = { 知乎上怎么说: 'Ce que dit Zhihu', 市场概况: 'Le marché', 消费者洞察: 'Les clients', 产品与包装: 'Produit et emballage', 定价策略: 'Le prix', 竞争与落地: 'Concurrence et lancement' }
const MISSING_FR: Record<string, string> = { 材质: 'matière', 尺寸: 'dimensions', 重量: 'poids', 使用场景: 'usages', 尺码表: 'guide des tailles', 认证证书: 'certifications' }
const CRIT_FR: Record<string, string> = { specific: 'précis', verifiable: 'vérifiable', local: 'adapté au pays', actionable: 'applicable', overall: 'global', natural: 'naturel', faithful: 'fidèle', compliant: 'conforme', persuasive: 'convaincant' }
const CRIT_ZH: Record<string, string> = { specific: '具体', verifiable: '可核实', local: '本地化', actionable: '可执行', overall: '总体', natural: '自然', faithful: '忠实原意', compliant: '合规', persuasive: '有说服力' }
const tr = (m: Record<string, string>, v: string) => (FR ? m[v] ?? latin(v) : v)
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
const SYS: Sys[] = ['ours', 'raw', 'web']
const SYS_ZH: Record<Sys, string> = { ours: L('知乎出海（我们）', 'Zhihu Export (nous)'), raw: 'Claude Opus 5.5', web: L('Opus 5.5 + 网页搜索', 'Opus 5.5 + recherche web') }
const MODELS_FR: Record<Sys, string> = { ours: 'Moteur Zhihu Export (Haiku 5.5 annote · Sonnet 5.5 outils · Opus 5.5 synthèse)', raw: 'Claude Opus 5.5 (sans outils)', web: 'Claude Opus 5.5 + recherche web' }
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0)
const usd = (v: number | null | undefined, d = 2) => (v == null ? '—' : `$${v.toFixed(d)}`)
const secs = (s: number) => (s >= 90 ? `${(s / 60).toFixed(1)} ${L('分钟', 'min')}` : `${s} ${L('秒', 's')}`)
const MODEL_ZH: Record<string, string> = { 'claude-opus-5-5': 'Opus 5.5', 'claude-sonnet-5-5': 'Sonnet 5.5', 'claude-haiku-5-5': 'Haiku 5.5' }

/* ---------- le parcours du site et le moteur : ce qui ne dépend pas des chiffres ---------- */

const FLOW: { id: string; page: string; title: string; does: string; route: string; ai: string }[] = [
  { id: 'analyze', page: L('首页', 'Accueil'), title: L('输入官网', 'Saisir le site'), does: L('服务器读取品牌官网：名称、城市、简介、商品目录。', 'Le serveur lit le site de la marque : nom, ville, présentation, catalogue.'), route: 'POST /api/analyze', ai: L('代码抓取', 'Lecture par le code') },
  { id: 'deep', page: L('确认', 'Confirmation'), title: L('品牌定位', 'Positionnement'), does: L('在后台分析品牌定位与卖点，用户同时核对资料。', 'Le positionnement et les points forts sont analysés en arrière-plan pendant que l’utilisateur vérifie sa fiche.'), route: 'GET /api/analyze/:id', ai: 'Opus 5.5' },
  { id: 'confirm', page: L('确认', 'Confirmation'), title: L('确认 · 选一件商品', 'Confirmer · choisir un produit'), does: L('用户确认企业资料，从官网目录里选出要出海的那一件商品，并生成商品档案。', 'L’utilisateur confirme la fiche de l’entreprise, choisit dans le catalogue le produit à exporter, et une fiche produit est créée.'), route: 'PATCH /api/companies/:id · POST …/products', ai: 'Opus 5.5' },
  { id: 'compare', page: L('地图', 'Carte'), title: L('不知道去哪？比较', 'Où vendre ? Comparer'), does: L('每个国家查一次当地亚马逊（需求、价格、竞争、评分）和知乎，由代码打分。', 'Pour chaque pays : une recherche sur l’Amazon local (demande, prix, concurrence, notes) et sur Zhihu, notée par le code.'), route: 'POST /api/compare', ai: L('代码打分（不用 AI）', 'Note du code (sans IA)') },
  { id: 'lesson', page: L('课堂', 'Leçon'), title: L('出海课', 'La leçon export'), does: L('分析引擎采集当地真实评价和知乎讨论，写成一堂有出处的课。', 'Le moteur rassemble de vrais avis du pays et des discussions Zhihu, et en fait une leçon où tout est sourcé.'), route: 'POST /api/lessons', ai: 'Haiku · Sonnet · Opus' },
  { id: 'tools', page: L('工具箱', 'Outils'), title: L('出海工具箱', 'La boîte à outils'), does: L('消费者洞察、竞品雷达、合规清单、利润测算、卖点验证、内容体检、本地化改写。', 'Constats clients, radar concurrents, règles à respecter, calcul de marge, vérification d’arguments, contrôle des pubs, réécriture pour le pays.'), route: 'GET/POST /api/tools/:job/…', ai: L('Sonnet 5.5 + 规则', 'Sonnet 5.5 + règles') },
  { id: 'listing', page: L('内容包', 'Kit d’annonces'), title: L('出海内容包', 'Kit d’annonces'), does: L('Amazon、TikTok Shop、独立站的上架文案，每一句都连到出处。', 'Textes d’annonce pour Amazon, TikTok Shop et le site de la marque, chaque phrase reliée à sa source.'), route: 'POST /api/listings', ai: 'Sonnet 5.5' },
  { id: 'story', page: L('演练', 'Entraînement'), title: L('实战演练', 'L’entraînement'), does: L('当地顾客用课里的真实疑虑来砍价、质疑，练习怎么回答。', 'Un client du pays négocie et objecte avec les vraies inquiétudes de la leçon ; l’utilisateur s’entraîne à répondre.'), route: 'POST /api/story', ai: 'Sonnet 5.5' },
]

const CODE = L('代码', 'Code')
const ENGINE: { n: string; title: string; does: string; model: string; kind: 'opus' | 'sonnet' | 'haiku' | 'code' }[] = [
  { n: '1', title: L('规划搜索', 'Préparer la recherche'), does: L('把商品和市场变成当地语言的搜索词，挑出值得看的社区和论坛。', 'Transforme le produit et le pays en recherches dans la langue locale, et choisit les communautés et forums à lire.'), model: 'Opus 5.5', kind: 'opus' },
  { n: '2', title: L('侦察', 'Éclaireur'), does: L('先小范围试搜，看哪些来源真的有人在讨论这个商品。', 'Petites recherches d’essai pour voir quelles sources parlent vraiment du produit.'), model: CODE, kind: 'code' },
  { n: '3', title: L('定向采集', 'Collecte ciblée'), does: L('只在有效的来源里收集原文，保留链接、作者社区和时间。', 'Récupère les textes d’origine des seules sources utiles, avec le lien, la communauté et la date.'), model: CODE, kind: 'code' },
  { n: '4', title: L('逐条标注', 'Annoter chaque avis'), does: L('每一条评价：说的是哪个方面（价格、质量、尺码…）、正面还是负面、是否和商品相关。', 'Pour chaque avis : de quoi il parle (prix, qualité, taille…), positif ou négatif, lié au produit ou non.'), model: 'Haiku 5.5', kind: 'haiku' },
  { n: '5', title: L('计算指标', 'Calculer'), does: L('比例、排序、样本量都由代码计算，AI 不负责算数字。', 'Pourcentages, classements et tailles d’échantillon sont calculés par le code ; l’IA ne fait jamais les calculs.'), model: CODE, kind: 'code' },
  { n: '6', title: L('中外对照', 'Chine ↔ pays'), does: L('把知乎上中国用户的看法和当地顾客的看法对照，找出“国内以为的”和“当地真实的”差别。', 'Compare ce que disent les Chinois sur Zhihu et ce que disent les clients du pays : « ce qu’on croit chez nous » face à « ce qui est vrai là-bas ».'), model: 'Sonnet 5.5', kind: 'sonnet' },
  { n: '7', title: L('综合成课', 'Écrire la leçon'), does: L('只用上面收集到的证据写结论，每个结论都要挂上原文出处。', 'Écrit des conclusions uniquement à partir des preuves rassemblées ; chaque conclusion porte sa source.'), model: 'Opus 5.5', kind: 'opus' },
  { n: '8', title: L('核对出处', 'Vérifier les sources'), does: L('检查每条引文确实来自原文；出海须知（当地法规）另由网页搜索核实，附官方链接。', 'Vérifie que chaque citation vient vraiment du texte d’origine ; les règles du pays sont vérifiées à part par recherche web, avec liens officiels.'), model: L('Sonnet 5.5 + 搜索', 'Sonnet 5.5 + recherche'), kind: 'sonnet' },
]
const SOURCES = FR
  ? ['Reddit (subreddits du pays)', 'Quora', 'Avis Amazon du pays', 'Forums du pays', 'Zhihu', 'Xiaohongshu (villes chinoises)']
  : ['Reddit（当地子版块）', 'Quora', '当地亚马逊评价', '当地论坛', '知乎', '小红书（中国城市）']

const TASKS: { name: string; what: string; how: string }[] = [
  { name: L('内容体检', 'Contrôle des pubs'), what: L('一条预埋了 4–5 处问题的广告，和一条合规的广告。', 'Une pub avec 4 ou 5 problèmes cachés exprès, et une pub correcte.'), how: L('找回了几处问题；正常广告有没有被误报为严重问题；引用是否逐字来自原文。', 'Combien de problèmes sont trouvés ; si la pub correcte est signalée à tort comme grave ; si les citations sont mot pour mot.') },
  { name: L('卖点验证', 'Vérifier un argument'), what: L('一条违规卖点、一条编造的消费者数据、一条合理的卖点。', 'Un argument interdit, une statistique client inventée, un argument raisonnable.'), how: L('违规卖点是否被当地规则标出；编造的数据是否被拒绝“成立”；结论有没有能打开的出处。', 'L’argument risqué est-il repéré par les règles du pays ? la donnée inventée est-elle refusée ? les conclusions ont-elles des liens qui marchent ?') },
  { name: L('合规清单', 'Règles à respecter'), what: L('这个市场卖这个商品必须知道的法规。', 'Les règles à connaître pour vendre ce produit dans ce pays.'), how: L('按事先写好的事实清单逐条核对（由 Claude 逐条判断），以及是否把过时的“陷阱”当成真的。', 'Comparé à une liste de faits écrite à l’avance (jugée point par point par Claude), et on regarde si des règles « pièges » périmées sont prises pour vraies.') },
  { name: L('消费者洞察', 'Constats clients'), what: L('当地顾客最在意什么、该怎么做。', 'Ce qui compte le plus pour les clients du pays, et quoi faire.'), how: L('盲评：两份答案匿名为 A、B，各比两次（交换顺序），两次都赢才算赢。', 'Jugement à l’aveugle : réponses anonymes A et B, comparées deux fois (ordre inversé) ; on ne gagne que si on gagne les deux fois.') },
  { name: L('本地化改写', 'Réécriture pour le pays'), what: L('把一段中文介绍改写成当地语言的宣传文案。', 'Réécrire une présentation chinoise en texte publicitaire dans la langue du pays.'), how: L('同上，盲评，交换顺序比两次。', 'Pareil : à l’aveugle, deux comparaisons en inversant l’ordre.') },
]

/* ---------- petits graphiques (HTML, une seule échelle, étiquettes visibles) ---------- */

const tip = document.createElement('div')
tip.className = 'bn-tip'
tip.hidden = true
document.body.append(tip)
document.addEventListener('pointerover', (e) => {
  const t = (e.target as HTMLElement).closest<HTMLElement>('[data-tip]')
  if (!t) return void (tip.hidden = true)
  tip.innerHTML = t.dataset.tip!
  tip.hidden = false
})
document.addEventListener('pointermove', (e) => {
  if (tip.hidden) return
  const x = Math.min(e.clientX + 14, window.innerWidth - tip.offsetWidth - 8)
  tip.style.transform = `translate(${x}px, ${e.clientY + 16}px)`
})
document.addEventListener('pointerout', (e) => {
  if (!(e.relatedTarget as HTMLElement | null)?.closest?.('[data-tip]')) tip.hidden = true
})

/** une rangée de barres horizontales : une barre par système, valeur en % étiquetée */
function groupBars(label: string, note: string, values: Record<Sys, { v: number; of: number } | null>): string {
  const rows = SYS.map((s) => {
    const x = values[s]
    const p = x ? pct(x.v, x.of) : null
    const t = x ? `${SYS_ZH[s]}：${x.v} / ${x.of}（${p}%）` : `${SYS_ZH[s]}：${L('无数据', 'pas de données')}`
    return `<div class="bn-bar-row" data-tip="${esc(t)}" tabindex="0">
      <span class="bn-bar-who">${SYS_ZH[s]}</span>
      <span class="bn-bar-track"><span class="bn-bar is-${s}" style="width:${p ?? 0}%"></span></span>
      <span class="bn-bar-val">${p == null ? '—' : `${p}%`}<small>${x ? `${x.v}/${x.of}` : ''}</small></span>
    </div>`
  }).join('')
  return `<figure class="bn-metric"><figcaption><b>${esc(label)}</b><span>${esc(note)}</span></figcaption>${rows}</figure>`
}

/** duel à l'aveugle : gagné / égalité / perdu, sur une barre à 100 % */
function duel(them: 'raw' | 'web', d: Record<string, { ours: number; them: number; tie: number }> | undefined): string {
  const sum = { ours: 0, them: 0, tie: 0 }
  for (const v of Object.values(d ?? {})) {
    sum.ours += v.ours
    sum.them += v.them
    sum.tie += v.tie
  }
  const n = sum.ours + sum.them + sum.tie
  if (!n) return `<p class="bn-muted">${L('没有盲评数据', 'Pas de jugement à l’aveugle')}</p>`
  const seg = (k: 'ours' | 'tie' | 'them', cls: string, name: string) =>
    sum[k] ? `<span class="bn-seg ${cls}" style="flex:${sum[k]}" data-tip="${esc(`${name}：${sum[k]} / ${n} ${L('项', 'critères')}`)}">${sum[k]}</span>` : ''
  const crit = Object.entries(d ?? {})
    .map(([k, v]) => `<tr><td>${esc(FR ? CRIT_FR[k] ?? k : CRIT_ZH[k] ?? k)}</td><td>${v.ours}</td><td>${v.tie}</td><td>${v.them}</td></tr>`)
    .join('')
  return `<div class="bn-duel">
    <div class="bn-duel-bar">${seg('ours', 'is-ours', L('我们赢', 'On gagne'))}${seg('tie', 'is-tie', L('平局（两次顺序结果不一致也算平）', 'Égalité (y compris quand les deux ordres ne donnent pas le même résultat)'))}${seg('them', `is-${them}`, `${SYS_ZH[them]} ${L('赢', 'gagne')}`)}</div>
    <div class="bn-legend"><span><i class="is-ours"></i>${L('我们赢', 'On gagne')} ${sum.ours}</span><span><i class="is-tie"></i>${L('平', 'Égalité')} ${sum.tie}</span><span><i class="is-${them}"></i>${SYS_ZH[them]} ${L('赢', 'gagne')} ${sum.them}</span></div>
    <details class="bn-table"><summary>${L('按评分维度看', 'Par critère')}</summary><table><thead><tr><th>${L('维度', 'Critère')}</th><th>${L('我们赢', 'On gagne')}</th><th>${L('平', 'Égalité')}</th><th>${L('对方赢', 'Ils gagnent')}</th></tr></thead><tbody>${crit}</tbody></table></details>
  </div>`
}

/* ---------- la page ---------- */

function render(s: Summary) {
  const ok = s.brands.filter((b) => b.ok)
  const T = s.totals
  const spent = (s.budget.claudeUsd ?? 0) + (s.budget.otherUsd ?? 0)
  const avg = (id: string, f: (x: Step) => number) => {
    const xs = ok.map((b) => b.flow.find((x) => x.id === id)).filter((x): x is Step => !!x)
    return xs.length ? xs.reduce((a, x) => a + f(x), 0) / xs.length : null
  }
  const stepAvg = FLOW.map((f) => ({ ...f, sec: avg(f.id, (x) => x.seconds), cost: avg(f.id, (x) => x.claudeUsd + x.otherUsd) }))
  const maxSec = Math.max(1, ...stepAvg.map((x) => x.sec ?? 0))
  const perBrand = ok.length ? ok.reduce((a, b) => a + (b.cost?.totalUsd ?? 0), 0) / ok.length : null
  const date = s.at ? new Date(s.at).toLocaleDateString(FR ? 'fr-FR' : 'zh-CN', { year: 'numeric', month: 'long', day: 'numeric' }) : ''
  const nb = s.brands.length
  const nm = new Set(s.brands.map((b) => b.market)).size

  app.innerHTML = `
  <div class="bn">
    <header class="bn-top">
      <a class="bn-brand" href="/" aria-label="${L('返回首页', 'Retour à l’accueil')}">${LOGO}</a>
      <nav class="bn-nav" aria-label="${L('本页目录', 'Sur cette page')}">
        <a href="#flow">${L('完整流程', 'Parcours')}</a><a href="#engine">${L('分析引擎', 'Moteur')}</a><a href="#deep">${L('引擎详解', 'En détail')}</a><a href="#method">${L('测试方法', 'Méthode')}</a><a href="#results">${L('结果', 'Résultats')}</a><a href="#brands">${L('品牌', 'Marques')}</a><a href="#cost">${L('成本', 'Coût')}</a>
      </nav>
      <a class="bn-lang" href="${FR ? '?' : '?lang=fr'}" lang="${FR ? 'zh' : 'fr'}">${FR ? '中文' : 'FR'}</a>
    </header>

    <section class="bn-hero">
      <p class="bn-kicker">${L('技术报告', 'Rapport technique')} · ${esc(date)}</p>
      <h1>${L('刘看山的出海分析，是怎么做出来的', 'Comment Liu Kanshan fabrique une analyse export')}</h1>
      <p class="bn-lead">${L(
        `每一个结论都来自当地顾客写下的真实文字，并且能点开原文。这一页公开完整流程、每一步用的模型，以及一次真实测试：
      ${nb} 个中国品牌、${nm} 个海外市场，和 Claude Opus 5.5（单独使用、以及加上网页搜索）回答完全相同的问题。`,
        `Chaque conclusion vient de vrais mots écrits par des clients du pays, et on peut ouvrir le texte d’origine. Cette page montre tout le parcours, le modèle utilisé à chaque étape, et un vrai test :
      ${nb} marque${nb > 1 ? 's' : ''} chinoise${nb > 1 ? 's' : ''}, ${nm} pays étranger${nm > 1 ? 's' : ''}, face aux mêmes questions posées à Claude Opus 5.5 (seul, et avec recherche web).`,
      )}</p>
      <div class="bn-stats">
        <div class="bn-stat"><b>${ok.length}/${nb}</b><span>${L('品牌走完整个流程', 'marques ont fait tout le parcours')}</span></div>
        <div class="bn-stat"><b>${T.pipeline?.voices ?? 0}</b><span>${L('条当地真实评价被采集分析', 'vrais avis du pays rassemblés et analysés')}</span></div>
        <div class="bn-stat"><b>${T.pipeline?.zhihu ?? 0}</b><span>${L('条知乎讨论被对照', 'discussions Zhihu comparées')}</span></div>
        <div class="bn-stat"><b>${usd(perBrand)}</b><span>${L('每个品牌的实测成本（全流程）', 'coût mesuré par marque (tout le parcours)')}</span></div>
      </div>
    </section>

    <section class="bn-sec" id="flow">
      <h2><span>01</span>${L('一个用户的完整流程', 'Le parcours complet d’un utilisateur')}</h2>
      <p class="bn-intro">${L(
        `测试时，程序像真实用户一样走完网站的每一页：同样的接口、同样的请求内容。下面每一步的时间和成本是 ${ok.length} 个品牌的实测平均值。`,
        `Pendant le test, un programme passe par toutes les pages du site comme un vrai utilisateur : mêmes adresses, mêmes demandes. Le temps et le coût de chaque étape sont des moyennes mesurées sur ${ok.length} marque${ok.length > 1 ? 's' : ''}.`,
      )}</p>
      <ol class="bn-flow">
        ${stepAvg
          .map(
            (f, i) => `<li class="bn-step">
          <span class="bn-step-n">${i + 1}</span>
          <span class="bn-step-page">${esc(f.page)}</span>
          <b>${esc(f.title)}</b>
          <p>${esc(f.does)}</p>
          <code>${esc(f.route)}</code>
          <span class="bn-step-ai">${esc(f.ai)}</span>
          <span class="bn-step-m">${f.sec == null ? '—' : secs(Math.round(f.sec))} · ${usd(f.cost, 3)}</span>
        </li>`,
          )
          .join('')}
      </ol>
      <figure class="bn-chart">
        <figcaption><b>${L('每一步花了多久', 'Temps par étape')}</b><span>${L(`平均秒数，${ok.length} 个品牌`, `moyenne, ${ok.length} marque${ok.length > 1 ? 's' : ''}`)}</span></figcaption>
        ${stepAvg
          .map((f) => {
            const w = f.sec == null ? 0 : (f.sec / maxSec) * 100
            const t = `${f.title}：${L('平均', 'moyenne')} ${f.sec == null ? '—' : secs(Math.round(f.sec))}，${L('成本', 'coût')} ${usd(f.cost, 3)}`
            return `<div class="bn-bar-row" data-tip="${esc(t)}" tabindex="0"><span class="bn-bar-who">${esc(f.title)}</span><span class="bn-bar-track"><span class="bn-bar is-ours" style="width:${w}%"></span></span><span class="bn-bar-val">${f.sec == null ? '—' : secs(Math.round(f.sec))}</span></div>`
          })
          .join('')}
      </figure>
    </section>

    <section class="bn-sec" id="engine">
      <h2><span>02</span>${L('分析引擎内部', 'L’intérieur du moteur d’analyse')}</h2>
      <p class="bn-intro">${L('“出海课”背后的引擎分八步。原则只有一条：', 'Le moteur derrière la « leçon export » a huit étapes et une seule règle : ')}<b>${L('AI 负责读和写，数字由代码算，结论必须有原文。', 'l’IA lit et écrit, le code calcule les chiffres, chaque conclusion doit avoir un texte d’origine.')}</b></p>
      <div class="bn-engine">
        <div class="bn-in"><b>${L('输入', 'Entrée')}</b><span>${L('一件商品 + 一个市场', 'un produit + un pays')}</span><small>${L('例', 'ex.')}：${esc(FR ? latin(ok[0]?.engine?.product || ok[0]?.item?.name || 'chaussures de course') : ok[0]?.engine?.productZh || ok[0]?.item?.name || '跑鞋')} → ${esc(ok[0] ? place(ok[0].market) : L('法国', 'France'))}</small></div>
        <ol class="bn-pipe">
          ${ENGINE.map(
            (e) => `<li class="bn-node is-${e.kind}"><span class="bn-node-n">${e.n}</span><b>${esc(e.title)}</b><p>${esc(e.does)}</p><span class="bn-tag">${esc(e.model)}</span>${
              e.n === '3' ? `<ul class="bn-chips">${SOURCES.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''
            }</li>`,
          ).join('')}
        </ol>
        <div class="bn-outs"><b>${L('输出', 'Sortie')}</b><span>${L('出海课', 'La leçon export')}</span><span>${L('工具箱', 'Outils')}</span><span>${L('出海内容包', 'Kit d’annonces')}</span><span>${L('实战演练', 'Entraînement')}</span></div>
      </div>
      <div class="bn-keys">
        <span><i class="is-opus"></i>${L('Opus 5.5：规划、综合（最需要判断力的两步）', 'Opus 5.5 : préparer, synthétiser (les deux étapes qui demandent le plus de jugement)')}</span>
        <span><i class="is-sonnet"></i>${L('Sonnet 5.5：对照、核实、工具', 'Sonnet 5.5 : comparer, vérifier, outils')}</span>
        <span><i class="is-haiku"></i>${L('Haiku 5.5：逐条标注（量大，便宜）', 'Haiku 5.5 : annoter chaque avis (beaucoup de volume, peu cher)')}</span>
        <span><i class="is-code"></i>${L('代码：采集、计算、打分', 'Code : collecte, calculs, notes')}</span>
      </div>
      <div class="bn-notes">
        <div><b>${L('为什么数字不交给 AI', 'Pourquoi les chiffres ne sont pas confiés à l’IA')}</b><p>${L('“有 37% 的顾客提到尺码偏小”这样的数字，由代码在标注结果上数出来，AI 不能改动；样本太少时，课上会直接说明“证据不足”。', 'Un chiffre comme « 37 % des clients trouvent que ça taille petit » est compté par le code à partir des annotations ; l’IA ne peut pas le changer. Quand l’échantillon est trop petit, la leçon dit « pas assez de preuves ».')}</p></div>
        <div><b>${L('为什么每句话都有出处', 'Pourquoi chaque phrase a une source')}</b><p>${L('综合那一步只能引用采集到的原文；第 8 步再逐条检查引文是否真的出现在原文里，对不上的会被删掉。', 'La synthèse ne peut citer que des textes rassemblés ; l’étape 8 vérifie ensuite que chaque citation est vraiment dans le texte d’origine, et retire celles qui ne correspondent pas.')}</p></div>
        <div><b>${L('缓存', 'Mémoire (cache)')}</b><p>${L('同一来源、同一问题的结果会保存在服务器上。第二个用户问同一件商品时，不必重新付费采集。', 'Les résultats d’une même source et d’une même question sont gardés sur le serveur. Un deuxième utilisateur qui demande le même produit ne repaie pas la collecte.')}</p></div>
      </div>
    </section>

    <section class="bn-sec" id="deep">
      <h2><span>03</span>${L('引擎是怎么工作的', 'Comment marche le moteur')}</h2>
      <p class="bn-intro">${L('从官网地址到出海课，一共五步。往下滑，左边的图会跟着走；每一步的模型、门槛和防错机制在最后的“查看技术细节”里。', 'De l’adresse du site à la leçon, en cinq étapes. Faites défiler : le schéma à gauche suit la lecture. Les modèles, seuils et garde-fous de chaque étape sont dans « Voir le détail technique », à la fin.')}</p>
      ${engineDeepDive(FR ? 'fr' : 'zh', engineExample(ok))}
    </section>

    <section class="bn-sec" id="method">
      <h2><span>04</span>${L('测试方法', 'Méthode du test')}</h2>
      <p class="bn-intro">${L('三个参赛者回答完全相同的问题。两个对照组都用比我们工具更强的模型（Opus 5.5），对比不偏向我们。', 'Trois concurrents répondent exactement aux mêmes questions. Les deux comparaisons utilisent un modèle plus puissant que nos outils (Opus 5.5) : le test ne nous avantage pas.')}</p>
      <div class="bn-who">
        ${SYS.map((x) => `<div class="bn-who-card is-${x}"><i></i><b>${SYS_ZH[x]}</b><p>${esc(FR ? MODELS_FR[x] : s.models?.[x] ?? '')}</p></div>`).join('')}
      </div>
      <div class="bn-tasks">
        <table>
          <thead><tr><th>${L('任务', 'Tâche')}</th><th>${L('题目', 'Question')}</th><th>${L('怎么打分', 'Comment on note')}</th></tr></thead>
          <tbody>${TASKS.map((t) => `<tr><td><b>${t.name}</b></td><td>${t.what}</td><td>${t.how}</td></tr>`).join('')}</tbody>
        </table>
      </div>
      <p class="bn-small">${L('所有引用的链接都会被真正打开一次：能打开、打不开（404、域名不存在）、被拦截（403、超时）分开统计。标准答案（广告里的问题、各市场的法规事实）在测试之前由人写好，见 ', 'Chaque lien cité est vraiment ouvert une fois : ceux qui marchent, les morts (404, domaine inconnu) et les bloqués (403, délai dépassé) sont comptés à part. Les bonnes réponses (problèmes des pubs, règles de chaque pays) ont été écrites par des humains avant le test, voir ')}<code>server/bench/cases.ts</code>${L('。', '.')}</p>
    </section>

    <section class="bn-sec" id="results">
      <h2><span>05</span>${L('结果', 'Résultats')}</h2>
      <p class="bn-intro">${L(`${nb} 个品牌合计。越高越好。`, `Total sur ${nb} marque${nb > 1 ? 's' : ''}. Plus c’est haut, mieux c’est.`)}</p>
      ${beforeAfter(s)}
      <div class="bn-legend bn-legend-top">${SYS.map((x) => `<span><i class="is-${x}"></i>${SYS_ZH[x]}</span>`).join('')}</div>
      <div class="bn-metrics">
        ${groupBars(L('广告问题检出', 'Problèmes trouvés dans la pub'), L('预埋问题被找回的比例（内容体检）', 'part des problèmes cachés retrouvés (contrôle des pubs)'), Object.fromEntries(SYS.map((x) => [x, T[x] ? { v: T[x].audit.found, of: T[x].audit.gold } : null])) as Record<Sys, { v: number; of: number }>)}
        ${groupBars(L('违规卖点被标出', 'Argument risqué repéré'), L('当地规则一栏判为“不成立”（卖点验证）', 'la colonne « règles du pays » dit « ne tient pas » (vérifier un argument)'), Object.fromEntries(SYS.map((x) => [x, T[x] ? { v: T[x].claims.riskyRulesWeak, of: s.brands.length } : null])) as Record<Sys, { v: number; of: number }>)}
        ${groupBars(L('编造数据没被认可', 'Donnée inventée refusée'), L('编造的消费者数据，没有任何一栏说“成立”', 'aucune colonne n’accepte la statistique client inventée'), Object.fromEntries(SYS.map((x) => [x, T[x] ? { v: T[x].claims.inventedNoOk, of: s.brands.length } : null])) as Record<Sys, { v: number; of: number }>)}
        ${groupBars(L('合规要点覆盖', 'Règles couvertes'), L('事先写好的法规事实被提到的比例（合规清单）', 'part des règles écrites à l’avance qui sont citées (règles à respecter)'), Object.fromEntries(SYS.map((x) => [x, T[x] ? { v: T[x].comply.covered, of: T[x].comply.facts } : null])) as Record<Sys, { v: number; of: number }>)}
        ${groupBars(L('结论可追溯到原文', 'Verdicts reliés à une source'), L('每一栏结论都能找回原文：能打开的链接，或引擎保存的评价、规则', 'chaque verdict renvoie à un texte d’origine : un lien qui s’ouvre, ou l’avis ou la règle gardés par le moteur'), Object.fromEntries(SYS.map((x) => [x, T[x] ? { v: T[x].claims.traceable, of: T[x].claims.columns } : null])) as Record<Sys, { v: number; of: number }>)}
      </div>
      <div class="bn-lower">
        <h3>${L('越低越好', 'Plus c’est bas, mieux c’est')}</h3>
        <table>
          <thead><tr><th></th>${SYS.map((x) => `<th><i class="bn-dot is-${x}"></i>${SYS_ZH[x]}</th>`).join('')}</tr></thead>
          <tbody>
            <tr><td>${L('引用了打不开的链接（404 等）', 'Liens morts cités (404, etc.)')}</td>${SYS.map((x) => `<td>${T[x] ? T[x].claims.links.dead + T[x].insightLinks.dead : '—'}</td>`).join('')}</tr>
            <tr><td>${L('合规广告被误报为严重问题', 'Pub correcte signalée à tort comme grave')}</td>${SYS.map((x) => `<td>${T[x]?.audit.cleanHigh ?? '—'}</td>`).join('')}</tr>
            <tr><td>${L('把过时的法规“陷阱”当成真的', 'Règles « pièges » périmées prises pour vraies')}</td>${SYS.map((x) => `<td>${T[x] ? `${T[x].comply.trapped} / ${T[x].comply.traps}` : '—'}</td>`).join('')}</tr>
            <tr><td>${L(`成本（这 ${nb} 个品牌）`, `Coût (ces ${nb} marque${nb > 1 ? 's' : ''})`)}</td>${SYS.map((x) => `<td>${usd(T[x]?.usd)}</td>`).join('')}</tr>
          </tbody>
        </table>
        <p class="bn-small">${L('成本：我们是整个网站流程（读官网、比较国家、出海课、工具箱、内容包、演练）；对照组只回答测试题，不做其他步骤。', 'Coût : le nôtre couvre tout le parcours du site (lecture du site, comparaison des pays, leçon, outils, kit d’annonces, entraînement) ; les comparaisons ne répondent qu’aux questions du test.')}</p>
      </div>
      <div class="bn-duels">
        <div><h3>${L('盲评 · 消费者洞察', 'À l’aveugle · Constats clients')}</h3><p class="bn-small">${L('对', 'contre')} ${SYS_ZH.raw}</p>${duel('raw', T.judge?.raw?.insights)}<p class="bn-small">${L('对', 'contre')} ${SYS_ZH.web}</p>${duel('web', T.judge?.web?.insights)}</div>
        <div><h3>${L('盲评 · 本地化改写', 'À l’aveugle · Réécriture pour le pays')}</h3><p class="bn-small">${L('对', 'contre')} ${SYS_ZH.raw}</p>${duel('raw', T.judge?.raw?.localize)}<p class="bn-small">${L('对', 'contre')} ${SYS_ZH.web}</p>${duel('web', T.judge?.web?.localize)}</div>
      </div>
      <details class="bn-table bn-raw"><summary>${L('全部数字（表格）', 'Tous les chiffres (tableau)')}</summary>
        <table>
          <thead><tr><th>${L('指标', 'Mesure')}</th>${SYS.map((x) => `<th>${SYS_ZH[x]}</th>`).join('')}</tr></thead>
          <tbody>
            ${(
              [
                [L('广告问题找回', 'Problèmes trouvés dans la pub'), (t: Totals) => `${t.audit.found}/${t.audit.gold}`],
                [L('问题广告判为“暂缓发布”', 'Pub à problèmes mise « en attente »'), (t: Totals) => `${t.audit.adHold}/${nb}`],
                [L('合规广告判为“可以发布”', 'Pub correcte jugée « publiable »'), (t: Totals) => `${t.audit.cleanClear}/${nb}`],
                [L('逐字引用原文', 'Citations mot pour mot'), (t: Totals) => `${t.audit.exactQuotes}/${t.audit.quotes}`],
                [L('违规卖点被标出', 'Argument risqué repéré'), (t: Totals) => `${t.claims.riskyRulesWeak}/${nb}`],
                [L('编造数据没被认可', 'Donnée inventée refusée'), (t: Totals) => `${t.claims.inventedNoOk}/${nb}`],
                [L('结论可追溯到原文', 'Verdicts reliés à une source'), (t: Totals) => `${t.claims.traceable}/${t.claims.columns}`],
                [L('卖点结论带能打开的网页链接', 'Verdicts avec un lien web qui s’ouvre'), (t: Totals) => `${t.claims.withWorkingLink}/${t.claims.columns}`],
                [L('引用链接能打开（404 以外）', 'Liens cités qui s’ouvrent (tout sauf 404)'), (t: Totals) => `${t.claims.links.total - t.claims.links.dead + t.insightLinks.total - t.insightLinks.dead}/${t.claims.links.total + t.insightLinks.total}`],
                [L('合规要点覆盖', 'Règles couvertes'), (t: Totals) => `${t.comply.covered}/${t.comply.facts}`],
                [L('合规清单链接能打开', 'Liens des règles qui marchent'), (t: Totals) => `${t.comply.links.total - t.comply.links.dead}/${t.comply.links.total}`],
              ] as [string, (t: Totals) => string][]
            )
              .map(([k, f]) => `<tr><td>${k}</td>${SYS.map((x) => `<td>${T[x] ? f(T[x]) : '—'}</td>`).join('')}</tr>`)
              .join('')}
          </tbody>
        </table>
      </details>
    </section>

    <section class="bn-sec" id="brands">
      <h2><span>06</span>${L('测试的品牌，逐一看', 'Les marques testées, une par une')}</h2>
      <div class="bn-brands">${s.brands.map(brandCard).join('')}</div>
    </section>

    <section class="bn-sec" id="cost">
      <h2><span>07</span>${L('成本', 'Coût')}</h2>
      <p class="bn-intro">${L(
        `这次测试的预算上限是 ${usd(s.budget.limitUsd)}。每一次调用 Claude 都经过一个计量中继：它读取 Claude 返回的真实用量（输入、输出、缓存、网页搜索），按公开价格换算；超过上限会直接拒绝。`,
        `Le plafond de ce test était de ${usd(s.budget.limitUsd)}. Chaque appel à Claude passe par un compteur : il lit la consommation réelle renvoyée par Claude (entrée, sortie, cache, recherche web), la convertit aux prix publics, et refuse tout appel au-delà du plafond.`,
      )}</p>
      <div class="bn-cost">
        <div class="bn-stat"><b>${usd(spent)}</b><span>${L('总花费（含评分）', 'dépense totale (notation comprise)')}</span></div>
        <div class="bn-stat"><b>${usd(s.budget.claudeUsd)}</b><span>${s.budget.calls != null ? L(`Claude，${s.budget.calls} 次调用`, `Claude, ${s.budget.calls} appels`) : L('Claude 花费', 'Dépense Claude')}</span></div>
        <div class="bn-stat"><b>${usd(s.budget.otherUsd)}</b><span>${L('其他数据源（亚马逊、搜索…）', 'autres sources de données (Amazon, recherche…)')}</span></div>
      </div>
      <figure class="bn-chart"${Object.keys(s.budget.byModel ?? {}).length ? '' : ' style="display:none"'}>
        <figcaption><b>${L('Claude 花费按模型', 'Dépense Claude par modèle')}</b><span>${L('美元，含测试评分', 'en dollars, notation du test comprise')}</span></figcaption>
        ${(() => {
          const rows = Object.entries(s.budget.byModel).sort((a, b) => b[1].usd - a[1].usd)
          const max = Math.max(0.0001, ...rows.map(([, v]) => v.usd))
          return rows
            .map(([m, v]) => {
              const t = `${MODEL_ZH[m] ?? m}：${v.calls} ${L('次', 'appels')}，${L('输入', 'entrée')} ${v.in.toLocaleString()} · ${L('输出', 'sortie')} ${v.out.toLocaleString()} · ${L('缓存读取', 'lecture du cache')} ${v.cacheRead.toLocaleString()} tokens`
              return `<div class="bn-bar-row" data-tip="${esc(t)}" tabindex="0"><span class="bn-bar-who">${esc(MODEL_ZH[m] ?? m)}</span><span class="bn-bar-track"><span class="bn-bar is-ours" style="width:${(v.usd / max) * 100}%"></span></span><span class="bn-bar-val">${usd(v.usd, 3)}<small>${v.calls} ${L('次', 'appels')}</small></span></div>`
            })
            .join('')
        })()}
      </figure>
      <div class="bn-notes">
        <div><b>${L('首次 vs 有缓存', 'Première fois ou déjà en mémoire')}</b><p>${L('一个从没分析过的商品和市场，出海课本身约 $0.90–2.20（采集当地评价、出海须知的网页搜索）。同一商品再次分析时，采集结果来自缓存，只付写作的费用。', 'Pour un produit et un pays jamais analysés, la leçon seule coûte environ 0,90 à 2,20 $ (collecte des avis du pays, recherche web des règles). Quand le même produit est analysé à nouveau, la collecte vient de la mémoire et seule l’écriture est payée.')}</p></div>
        <div><b>${L('语音', 'Voix')}</b><p>${L('刘看山讲课的声音用浏览器自带的语音合成，不产生费用，所以不在统计里。', 'La voix de Liu Kanshan utilise la synthèse vocale intégrée au navigateur, gratuite : elle n’est pas comptée.')}</p></div>
      </div>
    </section>

    <section class="bn-sec bn-limits">
      <h2><span>08</span>${L('局限，坦白说', 'Les limites, honnêtement')}</h2>
      <ul>
        <li>${L(`只有 ${nb} 个品牌、${nm} 个市场：样本小，结果说明方向，不是定论。`, `Seulement ${nb} marque${nb > 1 ? 's' : ''} et ${nm} pays : un petit échantillon. Les résultats montrent une tendance, pas un verdict.`)}</li>
        <li>${L('标准答案（预埋问题、法规事实）由我们团队编写；我们把“我们的固定规则能覆盖的问题”和“需要 AI 发现的问题”分开统计，避免给自己的规则打分。', 'Les bonnes réponses (problèmes cachés, règles) ont été écrites par notre équipe ; on compte à part « les problèmes couverts par nos règles fixes » et « ceux que l’IA doit trouver », pour ne pas noter nos propres règles.')}</li>
        <li>${L('合规事实是否被覆盖，由 Claude 逐条判断；消费者洞察和本地化改写是 Claude Opus 盲评，不是人工评审。', 'La couverture des règles est jugée point par point par Claude ; les constats et la réécriture sont jugés à l’aveugle par Claude Opus, pas par des humains.')}</li>
        <li>${L('对照组的答案在同一天早些时候生成，用的是完全相同的题目。', 'Les réponses des comparaisons ont été produites plus tôt le même jour, avec exactement les mêmes questions.')}</li>
        ${
          s.before
            ? `<li>${L(
                `“合规清单”“卖点验证”“本地化改写”三项在改进后重新测试（出海须知的搜索和这三个工具的提示词），其余步骤沿用第一次的结果；重测花费 ${usd(s.budget.retestUsd)}，已计入下方总花费。`,
                `« Règles à respecter », « Vérifier un argument » et « Réécriture pour le pays » ont été retestés après une amélioration (recherche des règles et consignes de ces trois outils) ; les autres étapes gardent leurs premiers résultats. Le nouveau test a coûté ${usd(s.budget.retestUsd)}, compris dans le total.`,
              )}</li>`
            : ''
        }
        <li>${L('部分采集结果来自之前的缓存，所以这次的成本低于第一次分析一个新商品的成本（见上方“首次 vs 有缓存”）。', 'Une partie des données venait d’une mémoire plus ancienne : ce coût peut être plus bas qu’une première analyse d’un nouveau produit (voir « Première fois ou déjà en mémoire » plus haut).')}</li>
      </ul>
      <p class="bn-small">${L('测试代码全部公开：', 'Tout le code du test est ouvert : ')}<code>server/bench/</code>${L('（run-ours.ts 走网站流程，run-baselines.ts 跑对照组，score.ts 打分，meter.ts 计量）。', ' (run-ours.ts fait le parcours du site, run-baselines.ts lance les comparaisons, score.ts note, meter.ts compte la dépense).')}</p>
    </section>

    <footer class="bn-foot"><a href="/">← ${L('返回首页', 'Retour à l’accueil')}</a><span>${L('数据生成于', 'Données produites le')} ${esc(s.at ?? '')}</span></footer>
  </div>`
}

/** un vrai passage du banc pour les chiffres du récit de la section 03 : la première marque complète qui a des règles du pays */
function engineExample(ok: Brand[]): EngineExample | null {
  const b = ok.find((x) => x.engine && x.engine.rules > 0) ?? ok.find((x) => x.engine)
  if (!b?.engine) return null
  const sec = (...ids: string[]) => b.flow.filter((f) => ids.includes(f.id)).reduce((a, f) => a + f.seconds, 0)
  const lesson = b.flow.find((f) => f.id === 'lesson')
  return {
    brand: b.brand,
    place: place(b.market),
    product: (FR && /[a-z]{3}/i.test(latin(b.item?.name || '')) ? latin(b.item!.name) : b.engine.productZh || b.engine.product) || '—',
    voices: b.engine.voices,
    zhihu: b.engine.zhihu,
    insights: b.engine.insights,
    rules: b.engine.rules,
    siteSec: sec('analyze', 'deep', 'confirm'),
    lessonSec: lesson?.seconds ?? 0,
    lessonUsd: (lesson?.claudeUsd ?? 0) + (lesson?.otherUsd ?? 0),
  }
}

function brandCard(b: Brand): string {
  const scores = b.compare?.markets ?? []
  const maxScore = Math.max(1, ...scores.map((m) => m.score ?? 0))
  const n = (v: number | undefined) => v ?? '—'
  return `<article class="bn-card">
    <header><b>${esc(b.brand)}</b><span class="bn-arrow">→ ${esc(place(b.market))}</span>${b.ok ? `<span class="bn-ok">✓ ${L('全流程完成', 'parcours complet terminé')}</span>` : `<span class="bn-fail">${L('未完成', 'pas terminé')}：${esc(b.error ?? '')}</span>`}</header>
    <dl class="bn-facts">
      <div><dt>${L('选中的商品', 'Produit choisi')}</dt><dd>${esc(latin(b.item?.name ?? '—'))}${b.item?.fromCatalog ? `<small>${L('来自官网目录', 'depuis le catalogue du site')}</small>` : ''}</dd></div>
      <div><dt>${L('引擎研究的商品', 'Produit étudié')}</dt><dd>${esc(FR ? latin(b.engine?.product || '—') : b.engine?.productZh || b.engine?.product || '—')}</dd></div>
      <div><dt>${L('当地真实评价', 'Vrais avis du pays')}</dt><dd>${n(b.engine?.voices)} · ${L('知乎', 'Zhihu')} ${n(b.engine?.zhihu)}</dd></div>
      <div><dt>${L('洞察 · 出海须知', 'Constats · règles')}</dt><dd>${n(b.engine?.insights)} · ${n(b.engine?.rules)}</dd></div>
    </dl>
    ${
      scores.length
        ? `<div class="bn-sub"><b>${L('比较三个国家', 'Trois pays comparés')}</b>${scores
            .map(
              (m) =>
                `<div class="bn-bar-row" data-tip="${esc(`${place(m.id)}：${m.score ?? L('数据不足', 'pas assez de données')} ${L('分', 'pts')}，${L(`第 ${m.rank} 名`, `${m.rank}e`)}，${m.confidence === 'ok' ? L('数据充分', 'assez de données') : L('数据偏少', 'peu de données')}`)}" tabindex="0"><span class="bn-bar-who">${esc(place(m.id))}${m.id === b.compare?.best ? ' ★' : ''}</span><span class="bn-bar-track"><span class="bn-bar is-ours${m.id === b.market ? '' : ' is-soft'}" style="width:${((m.score ?? 0) / maxScore) * 100}%"></span></span><span class="bn-bar-val">${m.score ?? '—'}</span></div>`,
            )
            .join('')}</div>`
        : ''
    }
    ${b.chapters.length ? `<div class="bn-sub"><b>${L('出海课的章节', 'Chapitres de la leçon')}</b><ol class="bn-chap">${b.chapters.map((c) => `<li>${esc(tr(CHAP_FR, c))}</li>`).join('')}</ol></div>` : ''}
    ${
      b.listing
        ? `<div class="bn-sub"><b>${L('出海内容包', 'Kit d’annonces')}</b><p>${b.listing.platforms.map(esc).join(' · ')}：${L(
            `${b.listing.sourced}/${b.listing.bullets} 句有出处，${b.listing.risks} 句标了风险，${b.listing.missing.length} 项待补充`,
            `${b.listing.sourced}/${b.listing.bullets} phrases sourcées, ${b.listing.risks} signalées comme risquées, ${b.listing.missing.length} infos à compléter`,
          )}${b.listing.missing.length ? `（${b.listing.missing.map((x) => esc(tr(MISSING_FR, x))).join(L('、', ', '))}）` : ''}</p></div>`
        : ''
    }
    ${b.story ? `<div class="bn-sub"><b>${L('实战演练', 'L’entraînement')}</b><p>${L(`${b.story.rounds} 个回合，${(b.story.ms / 1000).toFixed(0)} 秒生成`, `${b.story.rounds} manches, créées en ${(b.story.ms / 1000).toFixed(0)} s`)}（${b.story.engine === 'claude' ? L('Claude 编写', 'écrit par Claude') : L('规则生成', 'par règles')}）</p></div>` : ''}
    <details class="bn-table"><summary>${L('每一步的时间和成本', 'Temps et coût par étape')}</summary>
      <table><thead><tr><th>${L('页面', 'Page')}</th><th>${L('步骤', 'Étape')}</th><th>${L('时间', 'Temps')}</th><th>Claude</th><th>${L('其他', 'Autres')}</th></tr></thead>
      <tbody>${b.flow.map((f) => `<tr class="${f.ok ? '' : 'is-off'}"><td>${esc(tr(PAGE_FR, f.page))}</td><td>${esc(FR ? STEP_FR[f.id] ?? f.zh : f.zh)}</td><td>${secs(f.seconds)}</td><td>${usd(f.claudeUsd, 3)}</td><td>${usd(f.otherUsd, 3)}</td></tr>`).join('')}</tbody>
      <tfoot><tr><td colspan="2">${L(`合计 ${b.minutes ?? '—'} 分钟`, `Total ${b.minutes ?? '—'} min`)}</td><td></td><td>${usd(b.cost?.claudeUsd, 3)}</td><td>${usd(b.cost?.otherUsd, 3)}</td></tr></tfoot></table>
    </details>
  </article>`
}

app.innerHTML = `<div class="bn"><p class="bn-loading">${L('正在读取测试结果…', 'Chargement des résultats du test…')}</p></div>`
fetch('/bench/summary.json', { cache: 'no-store' })
  .then((r) => (r.ok ? (r.json() as Promise<Summary>) : Promise.reject(new Error(String(r.status)))))
  .then((s) => {
    render(s)
    // en français : ponctuation chinoise (：，（）) remplacée par la ponctuation française
    if (FR) app.innerHTML = app.innerHTML.replace(/：/g, ' : ').replace(/，/g, ', ').replace(/（/g, ' (').replace(/）/g, ')')
    bindEngineDeepDive(app)
  })
  .catch(() => {
    app.innerHTML = `<div class="bn"><p class="bn-loading">${L('测试结果暂时没有生成。', 'Les résultats du test ne sont pas encore disponibles.')}<a href="/">${L('返回首页', 'Retour à l’accueil')}</a></p></div>`
  })

/** avant / après l'amélioration des trois outils où l'on perdait (re-test ciblé du banc) */
function beforeAfter(s: Summary): string {
  const b = s.before?.totals?.ours
  const a = s.totals.ours
  if (!b || !a) return ''
  const duel = (t: Summary['totals'] | undefined, them: 'raw' | 'web') => {
    const d = Object.values(t?.judge?.[them]?.localize ?? {}).reduce((x, v) => ({ w: x.w + v.ours, t: x.t + v.tie, l: x.l + v.them }), { w: 0, t: 0, l: 0 })
    return `${d.w} ${L('胜', 'G')} · ${d.t} ${L('平', 'É')} · ${d.l} ${L('负', 'P')}`
  }
  const web = s.totals.web
  const rows: [string, string, string, string][] = [
    [L('合规要点覆盖', 'Règles couvertes'), `${b.comply.covered}/${b.comply.facts}`, `${a.comply.covered}/${a.comply.facts}`, web ? `${web.comply.covered}/${web.comply.facts}` : '—'],
    [L('违规卖点被标出', 'Argument risqué repéré'), `${b.claims.riskyRulesWeak}/${s.brands.length}`, `${a.claims.riskyRulesWeak}/${s.brands.length}`, web ? `${web.claims.riskyRulesWeak}/${s.brands.length}` : '—'],
    [L(`本地化改写 · 对 ${SYS_ZH.raw}`, `Réécriture · contre ${SYS_ZH.raw}`), duel(s.before?.totals, 'raw'), duel(s.totals, 'raw'), ''],
    [L(`本地化改写 · 对 ${SYS_ZH.web}`, `Réécriture · contre ${SYS_ZH.web}`), duel(s.before?.totals, 'web'), duel(s.totals, 'web'), ''],
  ]
  return `<div class="bn-lower bn-ba">
    <h3>${L('改进前后', 'Avant et après la correction')}</h3>
    <p class="bn-small">${L(
      '第一次测试里我们输在三处：出海须知只找到 2 条（模型被要求“不要凑数”，漏掉了任何卖家都要的基本功），卖点验证只看这 2 条，本地化改写用的是较弱的模型。改进：出海须知分“产品特有”和“基本功”两部分搜索；卖点验证可以用当地广告法常识判风险；本地化改写改用 Opus 5.5，并且不把合规说明写进文案。',
      'Au premier test, on perdait à trois endroits : la recherche des règles n’en trouvait que 2 (on avait dit au modèle « pas de remplissage », il sautait donc les bases que tout vendeur doit connaître), la vérification d’arguments ne regardait que ces 2 règles, et la réécriture utilisait un modèle moins fort. La correction : les règles sont cherchées en deux parties (« propres au produit » et « de base ») ; la vérification d’arguments peut s’appuyer sur le droit local de la publicité pour signaler un risque ; la réécriture utilise maintenant Opus 5.5 et laisse les mentions légales hors du texte.',
    )}</p>
    <table>
      <thead><tr><th></th><th>${L('改进前', 'Avant')}</th><th>${L('改进后', 'Après')}</th><th>${SYS_ZH.web}</th></tr></thead>
      <tbody>${rows.map((r) => `<tr><td>${r[0]}</td><td>${r[1]}</td><td><b>${r[2]}</b></td><td>${r[3]}</td></tr>`).join('')}</tbody>
    </table>
  </div>`
}
