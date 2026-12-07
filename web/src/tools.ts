// 出海工具箱 : les outils pratiques du studio, inspirés des projets voisins du hackathon, chacun
// branché sur Zhihu (chaque résultat renvoie vers les discussions Zhihu qui le justifient).
//
//   卖点验证   tester une promesse produit auprès de 3 publics (consommateurs, pros, règles)
//   改写产品介绍 adapter la présentation du produit au marché (avant / après, avec la raison)
//   合规清单   ce qu'il faut pour vendre légalement dans ce marché (à cocher)
//   文案风险检查   repérer les risques d'une pub ou d'une page (mots interdits, culture, géopolitique)
//   找产品改进点   les besoins non satisfaits repérés sur Zhihu, notés
//
// Les données viennent du moteur qui a fabriqué le cours (GET/POST /api/tools/:lessonJobId, voir server/src/routes/tools.ts) :
// vraies règles avec leurs sources, vrais besoins repérés, vrais prix locaux, et Claude pour les trois outils où l'on écrit.
// Chaque verdict montre une ou deux preuves (avis, discussions Zhihu, textes officiels) avec leur lien.
// Sans données du moteur (cours simulé, serveur injoignable, limite d'appels) : les règles locales ci-dessous prennent le relais.

import './tools.css'
import type { Lesson } from './lesson'
import type { Market } from './markets'
import { chime, klack } from './sound'
import { mountComplyGame, type CgStep } from './comply-game'
import { openLanded } from './landed'
import { typeOut } from './typewriter'
import { liquidSwitches } from './liquidToggle'
import './liquidToggle.css'

export interface ToolContext {
  lesson: Lesson
  market: Market
  company: string
  /** présentation de l'entreprise (fiche ou analyse du site) */
  about: string
  /** la fabrication du cours sur le serveur (donne accès aux données du moteur) ; null pour un cours simulé */
  lessonJobId?: () => string | null
}

/* ---------- les données du moteur ---------- */

interface Evidence {
  id: string
  platform: string
  title?: string
  url: string | null
  text: string
}
interface ToolSource {
  kind?: 'engine' | 'live' | 'rules'
  sample?: number
  zhihu?: number
  live?: number
}
interface ToolBase {
  available: boolean
  sample?: number
  zhihu?: number
  coverageNoteZh?: string
}

const bases = new Map<string, Promise<ToolBase>>()
const jobOf = (c: ToolContext) => c.lessonJobId?.() ?? null
/** le moteur a-t-il des données pour ce cours ? (demandé une fois par cours) */
function engine(c: ToolContext): Promise<ToolBase | null> {
  const job = jobOf(c)
  if (!job) return Promise.resolve(null)
  let p = bases.get(job)
  if (!p) {
    p = fetch(`/api/tools/${encodeURIComponent(job)}`)
      .then((r) => (r.ok ? (r.json() as Promise<ToolBase>) : { available: false }))
      .catch(() => ({ available: false }))
    bases.set(job, p)
  }
  return p.then((b) => (b.available ? b : null))
}
/** une réponse du moteur ; null → on garde la version locale. `error` : un message doux à montrer */
async function ask<T>(c: ToolContext, tool: string, text?: string): Promise<{ data: T | null; error: string }> {
  const job = jobOf(c)
  if (!job || !(await engine(c))) return { data: null, error: '' }
  try {
    const r = await fetch(`/api/tools/${encodeURIComponent(job)}/${tool}`, {
      method: text === undefined ? 'GET' : 'POST',
      headers: text === undefined ? undefined : { 'content-type': 'application/json' },
      body: text === undefined ? undefined : JSON.stringify({ text }),
      signal: AbortSignal.timeout(45000),
    })
    if (r.ok) return { data: (await r.json()) as T, error: '' }
    return {
      data: null,
      error: r.status === 429 ? '刘看山刚才查得太多了，先给你规则检查的结果，过几分钟再试试完整分析。' : r.status === 400 ? '内容太长了（最多 2000 字），先给你规则检查的结果。' : '暂时连不上分析引擎，先给你规则检查的结果。',
    }
  } catch {
    return { data: null, error: '暂时连不上分析引擎，先给你规则检查的结果。' }
  }
}

const PLATFORM: Record<string, string> = { amazon: '亚马逊评价', reddit: 'Reddit', zhihu: '知乎', quora: 'Quora', rule: '官方规定', insight: '引擎结论', tiktok: 'TikTok', youtube: 'YouTube' }
const short = (t: string, n = 90) => (t.length > n ? `${t.slice(0, n).trim()}…` : t)
/** 1 ou 2 preuves, avec leur lien */
function proofs(list: Evidence[] | undefined, n = 2) {
  const ev = (list ?? []).slice(0, n)
  if (!ev.length) return ''
  return `<ul class="tl-ev">${ev
    .map((e) => {
      const who = `<b>${esc(PLATFORM[e.platform] ?? e.platform)}</b>${e.title && e.platform !== 'insight' ? ` · ${esc(short(e.title, 40))}` : ''}`
      return `<li>${e.url ? `<a href="${esc(e.url)}" target="_blank" rel="noopener">${who}</a>` : `<span>${who}</span>`}<q>${esc(short(e.text))}</q></li>`
    })
    .join('')}</ul>`
}
/** d'où vient le résultat : du texte simple surligné, pas de pastille */
function sourceLine(src: ToolSource | null | undefined, base?: ToolBase | null) {
  const sample = src?.sample ?? base?.sample
  const zhihuN = src?.zhihu ?? base?.zhihu
  const parts = [src?.kind === 'live' || src?.live ? '实时知乎 + 引擎' : src?.kind === 'rules' ? '规则检查' : '分析引擎', sample ? `${sample} 条当地评价` : '', zhihuN ? `${zhihuN} 条知乎讨论` : ''].filter(Boolean)
  return `<p class="tl-src">依据：<mark>${esc(parts.join(' · '))}</mark></p>`
}
const waiting = (text = '刘看山正在查证据，大约 10 秒…') => `<div class="tl-wait"><span class="tl-spin" aria-hidden="true"></span><p>${text}</p></div>`
const softNote = (t: string) => (t ? `<p class="tl-soft">${esc(t)}</p>` : '')

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
const zhihu = (q: string) => `https://www.zhihu.com/search?type=content&q=${encodeURIComponent(q)}`
/** lien vers les discussions Zhihu sur un sujet */
const zh = (q: string) =>
  `<a class="tl-zh" href="${zhihu(q)}" target="_blank" rel="noopener"><span class="tl-zh-logo">知</span><span>在知乎看「${esc(q)}」的讨论</span></a>`

const code = (m: Market) => (m.home ? 'cn' : m.id)
const EU = ['fr', 'de']

function section(id: string, title: string, sub: string, body: string) {
  const s = document.createElement('section')
  s.className = 'st-sec tl'
  s.dataset.sec = id
  s.innerHTML = `<div class="st-head"><h1>${title}</h1><p>${sub}</p></div>${body}`
  return s
}

/* ================================================================
   卖点验证 — tester une promesse produit (comme CrossPilot)
   ================================================================ */

type Verdict = 'ok' | 'part' | 'weak' | 'unknown'
const VERDICT: Record<Verdict, string> = { ok: '成立', part: '部分成立', weak: '站不住', unknown: '证据不足' }
interface ClaimAnswer {
  headline: string
  consumers: { verdict: Verdict; why: string; evidence?: Evidence[] }
  pros: { verdict: Verdict; why: string; evidence?: Evidence[] }
  rules: { verdict: Verdict; why: string; evidence?: Evidence[] }
  score: number | null
  better: string
  source?: ToolSource
}

function judgeClaim(claim: string, c: ToolContext) {
  const p = c.lesson.chapters.find((x) => x.id === 'consumers')!
  const factors = p.scenes.find((s) => s.visual.kind === 'hbars')
  const top = factors && factors.visual.kind === 'hbars' ? factors.visual.items.map((x) => x.label) : []
  const absolute = /最|第一|顶级|唯一|100%|永不|best|no\.?\s?1|perfect/i.test(claim)
  const green = /环保|绿色|天然|可降解|有机|零碳|eco|green|natural/i.test(claim)
  const health = /健康|治疗|抗菌|医用|安神|减肥|美白/i.test(claim)
  const quality = /耐用|品质|质量|结实|工艺|做工/i.test(claim)
  const design = /设计|好看|颜值|美|风格/i.test(claim)
  const price = /便宜|实惠|性价比|低价|划算/i.test(claim)
  const mentions = (k: string[]) => top.some((t) => k.some((w) => t.includes(w)))

  const consumers: { v: Verdict; why: string } =
    quality && mentions(['品质', '耐用'])
      ? { v: 'ok', why: `${c.lesson.place}消费者最看重「${top[0]}」，这个卖点正中需求。` }
      : design && mentions(['设计'])
        ? { v: 'ok', why: '「设计感」是讨论里的高频词，愿意为设计多付钱的人不少。' }
        : price
          ? { v: 'part', why: '价格敏感的人会被吸引，但平价区竞争最激烈，难以建立品牌。' }
          : quality || design || green
            ? { v: 'part', why: '有人关心，但不是讨论里最靠前的需求，需要配合更具体的证据。' }
            : { v: 'weak', why: '知乎讨论里很少有人提到这一点，看不出消费者是否在乎。' }

  const pros: { v: Verdict; why: string } = absolute
    ? { v: 'weak', why: '「最」「第一」这类说法，同行和买手都会要求拿出排名或检测报告。' }
    : green
      ? { v: 'part', why: '业内人士会追问：用了什么材料、有没有第三方认证？' }
      : { v: 'ok', why: '说法具体、不夸张，渠道商和买手容易接受。' }

  const rules: { v: Verdict; why: string } = absolute
    ? { v: 'weak', why: c.market.home ? '《广告法》禁止使用「最」「第一」等极限用语，可能被罚款。' : '当地广告规则禁止无法证明的绝对化说法（如欧盟不公平商业行为指令）。' }
    : health
      ? { v: 'weak', why: '涉及功效或健康的说法，需要检测报告或相关许可，否则不能写。' }
      : green
        ? { v: 'part', why: EU.includes(code(c.market)) ? '欧盟正在收紧「绿色声明」：必须有可核实的证据或认证标志。' : '环保说法要有依据（材料证明或认证），否则可能被认定为误导。' }
        : { v: 'ok', why: '没有发现违规用语。' }

  const score = [consumers, pros, rules].reduce((a, x) => a + (x.v === 'ok' ? 2 : x.v === 'part' ? 1 : 0), 0)
  const better = claim
    .replace(/全网/g, '')
    .replace(/最(便宜|低价|实惠)/g, '价格实惠')
    .replace(/最(好|强|棒|优)|第一|顶级|唯一/g, '更')
    .replace(/100%/g, '高达 95%')
    .replace(/环保/g, '采用可回收材料')
  return { consumers, pros, rules, score, better: better === claim ? '' : better, topic: `${c.lesson.place} ${top[0] ?? '消费者'}` }
}

export function claimSection(c: ToolContext) {
  const s = section(
    'claim',
    '卖点验证',
    `写下你想对${esc(c.lesson.place)}消费者说的一句卖点，刘看山从三个角度检验：消费者买不买账、业内人士信不信、当地规则允不允许。证据不够时，他会直说。`,
    `<div class="tl-card">
      <label class="tl-label" for="tl-claim">你的卖点</label>
      <textarea id="tl-claim" class="tl-input" rows="2">${esc(`${c.company}的产品设计好看、品质耐用`)}</textarea>
      <div class="tl-chips">${['设计好看、品质耐用', '全网最便宜', '100% 环保材料', '采用可回收包装，做工经得起十年使用']
        .map((x) => `<button type="button" data-ex="${esc(x)}">${esc(x)}</button>`)
        .join('')}</div>
      <button class="tl-go" type="button">开始验证</button>
    </div>
    <div class="tl-result" hidden></div>`,
  )
  const input = s.querySelector<HTMLTextAreaElement>('#tl-claim')!
  const out = s.querySelector<HTMLElement>('.tl-result')!
  s.querySelector('.tl-chips')!.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-ex]')
    if (b) input.value = b.dataset.ex!
  })
  const go = s.querySelector<HTMLButtonElement>('.tl-go')!
  go.addEventListener('click', async () => {
    const claim = input.value.trim()
    if (!claim) return
    out.hidden = false
    go.disabled = true
    if (jobOf(c)) out.innerHTML = waiting()
    const { data: a, error } = await ask<ClaimAnswer>(c, 'claim', claim)
    go.disabled = false
    if (a) {
      const col = (t: string, x: ClaimAnswer['consumers']) =>
        `<div class="tl-col is-${x.verdict}"><small>${t}</small><b>${VERDICT[x.verdict] ?? x.verdict}</b><p>${esc(x.why)}</p>${proofs(x.evidence)}</div>`
      out.innerHTML = `
        <p class="tl-headline">${esc(a.headline)}</p>
        ${a.score === null ? '<div class="tl-score is-warn"><span>综合可信度</span><b>—</b><span>证据不足，先别用这句。</span></div>' : `<div class="tl-score"><span>综合可信度</span><b>${Math.round(a.score)}<i>分</i></b><span class="tl-meter"><i style="width:${Math.max(0, Math.min(100, a.score))}%"></i></span></div>`}
        <div class="tl-cols">${col(`${esc(c.lesson.place)}消费者`, a.consumers)}${col('业内人士', a.pros)}${col('当地规则', a.rules)}</div>
        ${a.better ? `<div class="tl-better"><small>更稳妥的说法</small><p>${esc(a.better)}</p></div>` : ''}
        ${sourceLine(a.source, await engine(c))}`
      klack(0)
      return
    }
    const r = judgeClaim(claim, c)
    const col = (t: string, x: { v: Verdict; why: string }) =>
      `<div class="tl-col is-${x.v}"><small>${t}</small><b>${VERDICT[x.v]}</b><p>${esc(x.why)}</p></div>`
    out.innerHTML = `${softNote(error)}
      <div class="tl-score"><span>综合可信度</span><b>${Math.round((r.score / 6) * 100)}<i>分</i></b><span class="tl-meter"><i style="width:${(r.score / 6) * 100}%"></i></span></div>
      <div class="tl-cols">${col(`${esc(c.lesson.place)}消费者`, r.consumers)}${col('业内人士', r.pros)}${col('当地规则', r.rules)}</div>
      ${r.better ? `<div class="tl-better"><small>更稳妥的说法</small><p>${esc(r.better)}</p></div>` : ''}
      <div class="tl-zhs">${zh(r.topic)}${zh(`${claim.slice(0, 12)}`)}</div>`
    klack(0)
  })
  return s
}

/* ================================================================
   改写产品介绍 — adapter la présentation au marché (comme 出海本地化洞察引擎)
   ================================================================ */

interface LocalizeAnswer {
  lang: string
  after: string
  afterZh: string
  changes: { what: string; why: string; evidence?: Evidence[] }[]
  source?: ToolSource
}
const LANG: Record<string, string> = { en: '英语', fr: '法语', de: '德语', zh: '中文', hi: '印地语', es: '西班牙语', ja: '日语' }

export function localizeSection(c: ToolContext) {
  const cons = c.lesson.chapters.find((x) => x.id === 'consumers')!
  const persona = cons.personas?.[0]
  const hb = cons.scenes.find((x) => x.visual.kind === 'hbars')?.visual
  const top = hb && hb.kind === 'hbars' ? hb.items.map((x) => x.label) : ['品质和耐用', '设计感']
  const base = c.about || `${c.company}专注于做好每一件产品，款式多、价格实惠，欢迎选购。`
  const s = section(
    'localize',
    '改写产品介绍',
    `把你现在的介绍，改成${esc(c.lesson.place)}消费者爱看的样子：先说他们最在意的，去掉会被误解的说法。每一处修改都附上知乎上的依据。`,
    `<div class="tl-card">
      <label class="tl-label" for="tl-about">你现在的产品介绍</label>
      <textarea id="tl-about" class="tl-input" rows="3">${esc(base)}</textarea>
      <button class="tl-go" type="button">生成本地化版本</button>
    </div>
    <div class="tl-result" hidden></div>`,
  )
  const go = s.querySelector<HTMLButtonElement>('.tl-go')!
  go.addEventListener('click', async () => {
    const before = s.querySelector<HTMLTextAreaElement>('#tl-about')!.value.trim()
    if (!before) return
    const out = s.querySelector<HTMLElement>('.tl-result')!
    out.hidden = false
    go.disabled = true
    if (jobOf(c)) out.innerHTML = waiting('刘看山正在按当地买家的评价改写，大约 10 秒…')
    const { data: a, error } = await ask<LocalizeAnswer>(c, 'localize', before)
    go.disabled = false
    if (a) {
      out.innerHTML = `
        <div class="tl-ba">
          <div><small>修改前</small><p class="tl-before">${esc(before)}</p></div>
          <div><small>${esc(c.lesson.place)}版本${a.lang ? `（${esc(LANG[a.lang] ?? a.lang)}）` : ''}</small><p class="tl-after">${esc(a.after)}</p>${a.afterZh && a.afterZh !== a.after ? `<p class="tl-after-zh">${esc(a.afterZh)}</p>` : ''}<button type="button" class="tl-copy">复制</button></div>
        </div>
        <ol class="tl-changes">${a.changes.map((x) => `<li><b>${esc(x.what)}</b><span>${esc(x.why)}</span>${proofs(x.evidence)}</li>`).join('')}</ol>
        ${sourceLine(a.source, await engine(c))}`
      out.querySelector('.tl-copy')!.addEventListener('click', (e) => {
        void navigator.clipboard?.writeText(a.after)
        ;(e.target as HTMLElement).textContent = '已复制 ✓'
      })
      klack(0)
      return
    }
    const name = c.company
    const after = `${name}｜为${persona?.name ?? '你'}设计。${top[0]}是我们的第一原则：每一件都经过反复测试，经得起日常使用。${top[1] ? `同时注重${top[1]}，` : ''}让好东西也好看。${c.market.home ? '七天无理由退换，售后有保障。' : '当地发货、本地语言客服，30 天内可退换。'}`
    const changes = [
      { what: `开头直接说「${top[0]}」`, why: `知乎讨论里，${c.lesson.place}消费者提到最多的就是${top[0]}。`, q: `${c.lesson.place} ${top[0]}` },
      { what: `点明目标人群「${persona?.name ?? '核心人群'}」`, why: persona ? `他们占买家的 ${persona.share}%，预算 ${persona.budget}。` : '让对的人一眼认出这是给自己的。', q: `${c.lesson.place} ${persona?.name ?? '消费者'} 购物习惯` },
      { what: '去掉「款式多、价格实惠」', why: '强调便宜会把你拉进平价竞争，也削弱品质感。', q: `${c.lesson.place} 中国品牌 价格` },
      { what: '补上退换和售后承诺', why: '「售后」「退货」是差评里最常见的原因，提前说清楚能打消顾虑。', q: `${c.lesson.place} 网购 退货 售后` },
    ]
    out.innerHTML = `${softNote(error)}
      <div class="tl-ba">
        <div><small>修改前</small><p class="tl-before">${esc(before)}</p></div>
        <div><small>${esc(c.lesson.place)}版本</small><p class="tl-after">${esc(after)}</p><button type="button" class="tl-copy">复制</button></div>
      </div>
      <ol class="tl-changes">${changes.map((x) => `<li><b>${esc(x.what)}</b><span>${esc(x.why)}</span>${zh(x.q)}</li>`).join('')}</ol>
      ${c.market.home ? '' : '<p class="tl-note">当地语言版本（英语、法语、德语……）将在接入 AI 后自动生成。</p>'}`
    typeOut(out.querySelector<HTMLElement>('.tl-after')!, { step: 18 })
    out.querySelector('.tl-copy')!.addEventListener('click', (e) => {
      void navigator.clipboard?.writeText(after)
      ;(e.target as HTMLElement).textContent = '已复制 ✓'
    })
  })
  return s
}

/* ================================================================
   合规清单 — ce qu'il faut pour vendre légalement (comme MSME 出海合规评估)
   ================================================================ */

interface Rule {
  cat: string
  title: string
  text: string
  must: boolean
}

function rulesFor(m: Market): Rule[] {
  // 香港、澳门、韩国 : leurs règles ne sont pas celles de la Chine continentale (le socle du serveur les remplace)
  const k = ['hk', 'mo', 'kr'].includes(m.id) ? m.id : code(m)
  const common: Rule[] = [
    { cat: '广告用语', title: '去掉极限用语和无法证明的说法', text: '「最」「第一」「100%」等说法需要证据，否则可能被认定为虚假宣传。', must: true },
    { cat: '售后与退货', title: '写清退换货规则和客服方式', text: '在商品页和包装里写明退货期限、流程和联系方式。', must: true },
  ]
  const byMarket: Record<string, Rule[]> = {
    cn: [
      { cat: '产品认证', title: '确认是否需要 3C 认证（CCC）', text: '电子电器、儿童用品等目录内产品必须通过 3C 认证才能销售。', must: true },
      { cat: '标签与说明', title: '中文标签：品名、厂名厂址、规格、生产日期', text: '按国家标准标注；进口商品需加贴中文标签。', must: true },
      { cat: '售后与退货', title: '支持七天无理由退货', text: '网购商品原则上须支持七天无理由退货（特殊商品除外）。', must: true },
      { cat: '数据隐私', title: '遵守《个人信息保护法》', text: '收集用户信息要告知用途并取得同意，敏感信息需单独同意。', must: true },
      { cat: '广告用语', title: '对照《广告法》检查文案', text: '禁止使用「国家级」「最高级」「最佳」等用语。', must: true },
    ],
    fr: [
      { cat: '产品认证', title: 'CE 标志与欧盟符合性声明', text: '电子、玩具、机械等产品进入欧盟必须加贴 CE 并保存技术文件。', must: true },
      { cat: '标签与说明', title: '法语标签和说明书', text: '法国要求面向消费者的标签、说明、保修条款使用法语。', must: true },
      { cat: '售后与退货', title: '14 天无理由撤销权 + 2 年法定保修', text: '欧盟网购消费者享有 14 天撤销权，商品享有 2 年合规保证。', must: true },
      { cat: '数据隐私', title: '符合 GDPR（Cookie 同意、隐私政策）', text: '网站需有 Cookie 同意弹窗、隐私政策和数据处理说明。', must: true },
      { cat: '环保义务', title: '生产者延伸责任（EPR）与 Triman 标志', text: '包装、电子产品等需注册 EPR 编号，包装上标注回收信息。', must: true },
      { cat: '税务与关税', title: '增值税（标准税率 20%）与 IOSS', text: '跨境电商小额包裹可通过 IOSS 一站式申报增值税。', must: false },
    ],
    de: [
      { cat: '产品认证', title: 'CE 标志与欧盟符合性声明', text: '电子、玩具、机械等产品进入欧盟必须加贴 CE 并保存技术文件。', must: true },
      { cat: '环保义务', title: '包装法 VerpackG：在 LUCID 注册', text: '向德国消费者销售带包装的商品前，必须在 LUCID 注册并加入回收系统。', must: true },
      { cat: '环保义务', title: '电子产品 WEEE 注册（如适用）', text: '电子电器需在 stiftung ear 注册。', must: false },
      { cat: '售后与退货', title: '14 天无理由撤销权 + 2 年法定保修', text: '欧盟网购消费者享有 14 天撤销权，商品享有 2 年合规保证。', must: true },
      { cat: '数据隐私', title: '符合 GDPR，网站有完整 Impressum', text: '德国网站必须有法律信息页（Impressum）和隐私政策。', must: true },
      { cat: '税务与关税', title: '增值税（标准税率 19%）与 IOSS', text: '跨境电商小额包裹可通过 IOSS 一站式申报增值税。', must: false },
    ],
    gb: [
      { cat: '产品认证', title: 'UKCA 或 CE 标志', text: '英国市场使用 UKCA 标志（多数品类目前仍接受 CE）。', must: true },
      { cat: '售后与退货', title: '14 天退货权（Consumer Contracts Regulations）', text: '网购消费者可在收货后 14 天内无理由退货。', must: true },
      { cat: '数据隐私', title: '符合 UK GDPR', text: '隐私政策、Cookie 同意和数据处理说明缺一不可。', must: true },
      { cat: '税务与关税', title: '增值税（20%），135 英镑以下包裹由卖家代收', text: '小额包裹在销售时就要收取并申报增值税。', must: true },
    ],
    us: [
      { cat: '产品认证', title: 'FCC（电子产品）/ CPSIA（儿童产品）', text: '无线和电子产品需 FCC 认证；儿童用品需第三方检测和 CPC 证书。', must: true },
      { cat: '广告用语', title: '遵守 FTC 广告规则', text: '「Made in USA」、环保、功效等说法必须真实且有依据。', must: true },
      { cat: '标签与说明', title: '加州 Prop 65 警示（如适用）', text: '产品含清单内化学物质时，向加州销售需加警示语。', must: false },
      { cat: '税务与关税', title: '各州销售税（经济关联规则）', text: '在某州销售额超过门槛后，需要在该州登记并代收销售税。', must: true },
    ],
    in: [
      { cat: '产品认证', title: 'BIS 强制认证（目录内产品）', text: '电子、玩具等目录内产品需取得 BIS 认证才能进口销售。', must: true },
      { cat: '标签与说明', title: '计量法标签（Legal Metrology）', text: '包装需标注进口商、最高零售价 MRP、净含量、原产国等。', must: true },
      { cat: '税务与关税', title: '商品及服务税 GST 登记', text: '在印度销售需登记 GST，税率按品类 5%–28% 不等。', must: true },
      { cat: '数据隐私', title: '《数字个人数据保护法》', text: '收集个人数据需告知并取得同意。', must: false },
    ],
  }
  return [...(byMarket[k] ?? []), ...common]
}

interface ComplyAnswer {
  items: { id: string; cat: string; title: string; text: string; sources: { title: string; url: string }[] }[]
  openQuestions: { title: string; url: string }[]
  /** le socle du pays (sources officielles, vérifiées à la date baseChecked) : remplace la liste fixe rulesFor() */
  base?: { id: string; cat: string; title: string; text: string; sources: { title: string; url: string }[]; when: string | null }[]
  baseChecked?: string
  source?: ToolSource
}
/** des questions posées sur Zhihu que personne n'a encore bien tranchées : l'occasion d'y répondre */
const openQs = (list: { title: string; url: string }[] | undefined, title = '知乎上还没讲清楚的问题（去回答，顺便让买家认识你）') =>
  list?.length
    ? `<div class="tl-open"><p class="tl-group-h">${title}</p><ul>${list
        .slice(0, 4)
        .map((q) => `<li><a href="${esc(q.url)}" target="_blank" rel="noopener"><span class="tl-zh-logo">知</span>${esc(q.title)}</a></li>`)
        .join('')}</ul></div>`
    : ''

/** les étapes de la feuille de route 合规 : dans l'ordre où il vaut mieux s'y prendre */
const PHASES = [
  { t: '先把产品准备好', why: '认证和标签最花时间，越早开始越好。', re: /认证|标准|检测|标签|说明|包装|环保|EPR|安全|阻燃|certif|label/i },
  { t: '开店之前办好', why: '税务登记和网站隐私，上线前就要准备好。', re: /税|关税|增值|GST|VAT|隐私|数据|GDPR|Cookie|注册|登记/i },
  { t: '上线推广时注意', why: '广告怎么说、出了问题怎么退，开卖后天天用得上。', re: /广告|宣传|用语|退货|退换|售后|保修|客服/i },
]
const phaseOf = (cat: string, title: string) => {
  const i = PHASES.findIndex((p) => p.re.test(cat) || p.re.test(title))
  return i < 0 ? 1 : i
}

type ComplyStep = CgStep

const STAR_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.6l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.4l-5.8 3.1 1.1-6.5L2.6 9.4l6.5-.9z"/></svg>'
const FW = ['#ffd23f', '#ff7aa8', '#7cc4ff', '#9bf29b', '#c9a6ff']
const firework = (x: number, y: number, delay: number, color: string, n = 18) =>
  `<span class="tl-fw" style="left:${x}%;top:${y}%;--c:${color}">${Array.from(
    { length: n },
    (_, i) => `<i style="--a:${Math.round((360 / n) * i)}deg;--r:${90 + ((i * 37) % 60)}px;animation-delay:${delay}s"></i>`,
  ).join('')}</span>`

/** tout est coché : trois étoiles, feux d'artifice et confettis au milieu de l'écran, le reste flouté */
function celebrate(place: string) {
  const el = document.createElement('div')
  el.className = 'tl-win'
  el.setAttribute('role', 'dialog')
  el.setAttribute('aria-label', '合规清单全部完成')
  el.innerHTML = `${firework(50, 40, 0.1, FW[0], 22)}${firework(24, 28, 0.35, FW[1])}${firework(76, 28, 0.55, FW[2])}${firework(34, 64, 0.8, FW[3], 14)}${firework(66, 62, 1, FW[4], 14)}
    <div class="tl-win-c">
      <span class="tl-win-stars">${[0, 1, 2].map((i) => `<i style="--d:${i}">${STAR_SVG}</i>`).join('')}</span>
      <b>太棒了！</b>
      <p>${esc(place)}上市前要准备的事，你已经全部完成。</p>
      <button type="button">继续</button>
    </div>`
  document.body.append(el)
  chime()
  void import('./classroom').then(({ burst }) => {
    burst(innerWidth / 2, innerHeight * 0.42)
    window.setTimeout(() => burst(innerWidth * 0.3, innerHeight * 0.5), 260)
    window.setTimeout(() => burst(innerWidth * 0.7, innerHeight * 0.5), 480)
  })
  const close = () => {
    el.classList.add('is-out')
    window.setTimeout(() => el.remove(), 320)
    document.removeEventListener('keydown', onKey)
  }
  const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close()
  document.addEventListener('keydown', onKey)
  el.addEventListener('click', (e) => {
    if (e.target === el || (e.target as HTMLElement).closest('button')) close()
  })
  el.querySelector('button')!.focus()
}

export function complianceSection(c: ToolContext) {
  const key = `comply:${c.market.id}:${c.company}`
  // les étapes cochées ; les anciennes sauvegardes (numéros) deviennent « r:numéro »
  let done = new Set<string>()
  try {
    done = new Set((JSON.parse(localStorage.getItem(key) ?? '[]') as (number | string)[]).map((x) => (typeof x === 'number' ? `r:${x}` : x)))
  } catch {
    // rien d'enregistré
  }
  const base: ComplyStep[] = rulesFor(c.market).map((r, i) => ({ key: `r:${i}`, phase: phaseOf(r.cat, r.title), cat: r.cat, title: r.title, text: r.text, must: r.must }))
  let steps = base
  const s = section(
    'comply',
    '合规清单',
    `在${esc(c.lesson.place)}合法销售要准备的事，排成了三关的小路线。`,
    `<div class="tl-cg"></div>
     <span class="tl-comply-n" hidden>0 / 0</span>`,
  )
  s.classList.add('tl-sec-comply')

  const save = () => {
    try {
      localStorage.setItem(key, JSON.stringify([...done]))
    } catch {
      // stockage indisponible
    }
  }
  /** « .tl-comply-n » : les obligatoires cochés, que la feuille de route du studio lit */
  const count = () => {
    const must = steps.filter((x) => x.must)
    s.querySelector('.tl-comply-n')!.textContent = `${must.filter((x) => done.has(x.key)).length} / ${must.length}`
  }

  const game = mountComplyGame(s.querySelector<HTMLElement>('.tl-cg')!, {
    place: c.lesson.place,
    phases: PHASES,
    steps: () => steps,
    isDone: (k) => done.has(k),
    onLanded: () => openLanded(jobOf(c), c.lesson.place),
    toggle: (k) => {
      const was = steps.length > 0 && steps.every((x) => done.has(x.key))
      if (done.has(k)) done.delete(k)
      else done.add(k)
      save()
      count()
      // la feuille de route écoute « change » dans la section pour cocher son étape 合规
      s.dispatchEvent(new Event('change', { bubbles: true }))
      if (!was && steps.every((x) => done.has(x.key))) window.setTimeout(() => celebrate(c.lesson.place), 700)
    },
  })
  count()

  // les vraies règles trouvées par le moteur (avec leurs sources officielles) deviennent des étapes de la route
  void ask<ComplyAnswer>(c, 'comply').then(({ data: a }) => {
    if (!a?.items.length && !a?.base?.length) return
    const found: ComplyStep[] = a.items.map((r) => ({ key: `a:${r.id}`, phase: phaseOf(r.cat, r.title), cat: r.cat, title: r.title, text: r.text, must: true, sources: r.sources }))
    // le socle du serveur (« 如适用 » quand il ne vaut que pour certains produits) remplace la liste fixe
    const socle: ComplyStep[] | null = a.base?.length
      ? a.base.map((r) => ({ key: `b:${r.id}`, phase: phaseOf(r.cat, r.title), cat: r.cat, title: r.title, text: r.text, must: !r.when, when: r.when, sources: r.sources, checked: a.baseChecked }))
      : null
    steps = [...found, ...(socle ?? base)]
    count()
    game.rebuild()
  })
  return s
}

/* ================================================================
   文案风险检查 — risques d'une pub ou d'une page (comme ClearRun, Vietnam)
   ================================================================ */

interface Risk {
  re: RegExp
  level: 'high' | 'mid'
  type: string
  why: string
  fix?: string
}

function risksFor(m: Market): Risk[] {
  const k = code(m)
  const list: Risk[] = [
    { re: /最(好|强|棒|优|佳|低|便宜)|第一|顶级|唯一|国家级|全网最/g, level: 'high', type: '极限用语', why: '无法证明的绝对化说法，多数市场都会被认定为虚假宣传。', fix: '更' },
    { re: /100%|百分百|永不|绝对/g, level: 'high', type: '绝对承诺', why: '承诺过满，一旦出现问题就会被投诉或处罚。', fix: '高达 95%' },
    { re: /治疗|治愈|抗癌|医用级|药用/g, level: 'high', type: '功效声明', why: '涉及医疗功效，需要许可或检测报告。', fix: '舒缓' },
    { re: /环保|绿色|零污染|零碳|天然无害/g, level: 'mid', type: '绿色声明', why: '需要材料证明或第三方认证，否则可能被认定为「漂绿」。', fix: '采用可回收材料' },
    { re: /台湾国|中华民国|西藏国|一国两制/g, level: 'high', type: '政治与地图', why: '涉及主权和地图表述的内容极其敏感，请删除。', fix: '' },
    { re: /便宜货|山寨|仿(款|品)/g, level: 'mid', type: '品牌形象', why: '会让人联想到低质或侵权，损害品牌。', fix: '高性价比' },
  ]
  if (k === 'in') list.push({ re: /牛皮|牛肉/g, level: 'mid', type: '文化禁忌', why: '印度大量消费者忌讳牛相关产品，宣传时要谨慎。' })
  if (k === 'cn' || k === 'gb' || k === 'us') list.push({ re: /四件套|4 ?件|送钟/g, level: 'mid', type: '文化禁忌', why: '「四」「送钟」在华人文化里不吉利，礼品文案要避开。' })
  if (EU.includes(k)) list.push({ re: /纳粹|卐/g, level: 'high', type: '文化禁忌', why: '在欧洲（尤其德国）属于违法或极其敏感的内容。' })
  return list
}

interface AuditAnswer {
  verdict: 'clear' | 'recheck' | 'hold'
  risks: { quote: string; severity: 'high' | 'medium' | 'low'; type: string; why: string; fix: string; by: 'rule' | 'ai'; evidence?: Evidence[] }[]
  rewrite: string
  toneTips: string[]
  source?: ToolSource
}
const STAMP = { clear: { t: '放行', cls: 'is-ok', say: '没有发现明显问题，可以发布。' }, recheck: { t: '补检', cls: 'is-warn', say: '有几处要补证据或改一改，再发布。' }, hold: { t: '扣关', cls: 'is-bad', say: '有高风险的说法，不改不能发。' } }
/** surligne chaque passage risqué (les plus longs d'abord, sans chevauchement) */
function markQuotes(text: string, risks: AuditAnswer['risks']) {
  const rank = { high: 3, medium: 2, low: 1 }
  const spans: { a: number; b: number; sev: string }[] = []
  for (const r of [...risks].sort((x, y) => y.quote.length - x.quote.length)) {
    if (!r.quote) continue
    const a = text.indexOf(r.quote)
    if (a < 0) continue
    const b = a + r.quote.length
    const hit = spans.find((x) => a < x.b && b > x.a)
    if (hit) {
      if (rank[r.severity] > rank[hit.sev as keyof typeof rank]) hit.sev = r.severity
      continue
    }
    spans.push({ a, b, sev: r.severity })
  }
  spans.sort((x, y) => x.a - y.a)
  let out = ''
  let at = 0
  for (const x of spans) {
    out += esc(text.slice(at, x.a)) + `<mark class="tl-hit is-${x.sev === 'high' ? 'high' : 'mid'}">${esc(text.slice(x.a, x.b))}</mark>`
    at = x.b
  }
  return out + esc(text.slice(at))
}

export function auditSection(c: ToolContext) {
  const s = section(
    'audit',
    '文案风险检查',
    `把广告文案、商品详情页或海报文字贴进来，刘看山帮你找出在${esc(c.lesson.place)}可能惹麻烦的地方：违规用语、文化禁忌、敏感表述，并给出修改后的版本。`,
    `<div class="tl-card">
      <label class="tl-label" for="tl-ad">要检查的内容</label>
      <textarea id="tl-ad" class="tl-input" rows="4">全网最便宜！${esc(c.company)}的新品 100% 环保，绝对是你送礼的第一选择。</textarea>
      <button class="tl-go" type="button">开始体检</button>
    </div>
    <div class="tl-result" hidden></div>`,
  )
  const go = s.querySelector<HTMLButtonElement>('.tl-go')!
  go.addEventListener('click', async () => {
    const text = s.querySelector<HTMLTextAreaElement>('#tl-ad')!.value
    if (!text.trim()) return
    const out = s.querySelector<HTMLElement>('.tl-result')!
    out.hidden = false
    go.disabled = true
    if (jobOf(c)) out.innerHTML = waiting('刘看山正在逐句体检，大约 10 秒…')
    const { data: a, error } = await ask<AuditAnswer>(c, 'audit', text)
    go.disabled = false
    if (a) {
      const st = STAMP[a.verdict] ?? STAMP.recheck
      const SEV = { high: '高风险', medium: '注意', low: '提醒' }
      out.innerHTML = `
        <div class="tl-score ${st.cls}"><span>体检结论</span><b class="tl-stamp">${st.t}</b><span>${a.risks.length ? `${a.risks.length} 处风险。` : ''}${st.say}</span></div>
        <p class="tl-marked">${markQuotes(text, a.risks)}</p>
        ${a.risks.length ? `<ul class="tl-risks">${a.risks.map((r) => `<li class="is-${r.severity === 'high' ? 'high' : 'mid'}"><em>${SEV[r.severity] ?? '注意'}</em><b>「${esc(r.quote)}」· ${esc(r.type)}</b><span>${esc(r.why)}</span>${r.fix ? `<span class="tl-fix">怎么改：${esc(r.fix)}</span>` : ''}${proofs(r.evidence, 1)}</li>`).join('')}</ul>` : ''}
        ${a.rewrite ? `<div class="tl-better"><small>修改后的版本</small><p>${esc(a.rewrite)}</p></div>` : ''}
        ${a.toneTips?.length ? `<div class="tl-tips"><small>语气建议</small><ul>${a.toneTips.map((t) => `<li>${esc(t)}</li>`).join('')}</ul></div>` : ''}
        ${sourceLine(a.source, await engine(c))}`
      klack(0)
      return
    }
    const found: { r: Risk; word: string }[] = []
    let marked = esc(text)
    let fixed = text
    for (const r of risksFor(c.market)) {
      const words = [...new Set(text.match(r.re) ?? [])]
      for (const w of words) {
        found.push({ r, word: w })
        marked = marked.split(esc(w)).join(`<mark class="tl-hit is-${r.level}">${esc(w)}</mark>`)
        if (r.fix !== undefined) fixed = fixed.split(w).join(r.fix)
      }
    }
    const high = found.filter((f) => f.r.level === 'high').length
    out.innerHTML = softNote(error) + (found.length
      ? `<div class="tl-score ${high ? 'is-bad' : 'is-warn'}"><span>风险</span><b>${found.length}<i>处</i></b><span>${high ? `其中 ${high} 处高风险，建议修改后再发布` : '建议优化后再发布'}</span></div>
         <p class="tl-marked">${marked}</p>
         <ul class="tl-risks">${found.map((f) => `<li class="is-${f.r.level}"><em>${f.r.level === 'high' ? '高风险' : '注意'}</em><b>「${esc(f.word)}」· ${esc(f.r.type)}</b><span>${esc(f.r.why)}</span></li>`).join('')}</ul>
         <div class="tl-better"><small>修改后的版本</small><p>${esc(fixed)}</p></div>
         <label class="tl-watch"><input type="checkbox" /><i></i><span>每周自动复查这段内容，有新规则时通过微信助手提醒我</span></label>
         <div class="tl-zhs">${zh(`${c.lesson.place} 广告 违规`)}${zh(`${c.lesson.place} 文化禁忌 营销`)}</div>`
      : `<div class="tl-score is-ok"><span>风险</span><b>0<i>处</i></b><span>没有发现明显问题，可以放心发布。</span></div>${zh(`${c.lesson.place} 广告 文案`)}`)
    liquidSwitches(out, '.tl-watch')
    klack(0)
  })
  return s
}

/* ================================================================
   找产品改进点 — besoins non satisfaits repérés sur Zhihu (comme 知海找产品改进点)
   ================================================================ */

interface RadarAnswer {
  ideas: { need: string; heat: number; pain: number; score: number; authors: number; fragile: boolean; pains: { text: string; url: string; platform: string }[]; action: string; zhihuQuery: string }[]
  coverageNoteZh?: string
  openQuestions?: { title: string; url: string }[]
  source?: ToolSource
}

export function radarSection(c: ToolContext) {
  const place = c.lesson.place
  const persona = c.lesson.chapters.find((x) => x.id === 'consumers')!.personas?.[0]
  const ideas = [
    { need: '小户型也能用的收纳和家居', pain: '房子小、东西多，市面上的产品尺寸都偏大。', heat: 86, comp: 42 },
    { need: '有设计感的平价礼品', pain: '想送礼又不想太贵，好看的选择太少。', heat: 78, comp: 55 },
    { need: '说明清楚、售后靠谱的小家电', pain: '买过的中国小家电说明是机翻，坏了找不到人。', heat: 74, comp: 38 },
    { need: '环保材料的日用品', pain: '想买环保的，但不知道哪些是真的环保。', heat: 69, comp: 61 },
    { need: `适合${persona?.name ?? '年轻人'}的入门款`, pain: '第一次尝试新品牌，希望先买个便宜的试试。', heat: 64, comp: 33 },
  ]
    .map((x) => ({ ...x, score: Math.round(x.heat * 0.6 + (100 - x.comp) * 0.4) }))
    .sort((a, b) => b.score - a.score)
  const s = section(
    'radar',
    '找产品改进点',
    `刘看山在知乎上找${esc(place)}消费者的抱怨和没被满足的需求，按「讨论热度」和「竞争程度」打分，帮你找到最值得做的方向。（示例数据）`,
    `<div class="tl-radar">${ideas
      .map(
        (x, i) => `
      <article class="tl-idea" style="--i:${i}">
        <span class="tl-rank">${i + 1}</span>
        <div class="tl-idea-main">
          <b>${esc(x.need)}</b>
          <p>「${esc(x.pain)}」</p>
          <div class="tl-bars"><span>讨论热度<i style="--w:${x.heat}%"></i><em>${x.heat}</em></span><span>竞争程度<i class="is-comp" style="--w:${x.comp}%"></i><em>${x.comp}</em></span></div>
          ${zh(`${place} ${x.need.slice(0, 8)}`)}
        </div>
        <div class="tl-idea-score"><b>${x.score}</b><small>机会分</small></div>
      </article>`,
      )
      .join('')}</div>`,
  )
  // les vrais besoins repérés par le moteur dans les avis et les discussions : ils remplacent les exemples
  void ask<RadarAnswer>(c, 'radar').then(async ({ data: a }) => {
    if (!a?.ideas.length) return
    const sub = s.querySelector('.st-head p')!
    sub.textContent = `刘看山在${place}买家的评价和知乎讨论里，找出大家最常抱怨、还没被满足的需求，按「讨论热度」和「不满程度」打分，帮你找到最值得改进的方向。`
    s.querySelector('.tl-radar')!.innerHTML = [...a.ideas]
      .sort((x, y) => y.score - x.score)
      .map(
        (x, i) => `
      <article class="tl-idea" style="--i:${i}">
        <span class="tl-rank">${i + 1}</span>
        <div class="tl-idea-main">
          <b>${esc(x.need)}${x.fragile ? ' <mark class="tl-thin">样本少</mark>' : ''}</b>
          ${x.pains.length ? `<ul class="tl-pains">${x.pains.slice(0, 2).map((p) => `<li><a href="${esc(p.url)}" target="_blank" rel="noopener">${esc(PLATFORM[p.platform] ?? p.platform)}</a>「${esc(short(p.text, 70))}」</li>`).join('')}</ul>` : ''}
          <div class="tl-bars"><span>讨论热度<i style="--w:${x.heat}%"></i><em>${x.heat}</em></span><span>不满程度<i class="is-comp" style="--w:${x.pain}%"></i><em>${x.pain}</em></span></div>
          ${x.action ? `<p class="tl-action"><small>可以这样做</small>${esc(x.action)}</p>` : ''}
          ${zh(x.zhihuQuery)}
        </div>
        <div class="tl-idea-score"><b>${x.score}</b><small>机会分</small></div>
      </article>`,
      )
      .join('')
    s.insertAdjacentHTML('beforeend', `${a.coverageNoteZh ? `<p class="tl-note">${esc(a.coverageNoteZh)}</p>` : ''}${openQs(a.openQuestions)}${sourceLine(a.source, await engine(c))}`)
  })
  return s
}


/* ---------- partagés avec la rubrique « 出海广告 » (ads.ts) ---------- */
export type { Evidence, ToolSource, AuditAnswer, LocalizeAnswer }
export { engine, jobOf, proofs, sourceLine, section, STAMP, markQuotes, LANG, esc as escHtml }
