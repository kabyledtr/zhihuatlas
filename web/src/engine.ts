// Accueil : « 核心引擎 », juste après l'histoire d'intro (et en premier dans le menu du haut).
// Même langage que l'histoire (story.ts) : à gauche le titre et le texte de l'étape (mot clé surligné au pinceau),
// à droite une fenêtre blanche sur une planche à pointillés où les 5 schémas sont posés ; la caméra glisse de l'un
// à l'autre (en reculant un peu entre deux), un curseur clique, le schéma se dessine au trait. La ligne bleue sous
// le menu se remplit pendant la rubrique, « 滚动向下 » en bas, et le même « toc » feutré au défilement.
// Exemple réel du banc de Flo (/bench.html) : 百雀羚 → France, sérum visage (249 textes : 129 locaux + 120 知乎 ;
// 8 constats + 7 règles en 4 min pour 2,11 $). Les étapes et leurs modèles sont ceux du banc.
//
// Dessins : un trait qui se dessine = « dr » ; un élément qui apparaît = « fa » ; tous deux suivent --p (0 → 1,
// l'avancée du schéma), à partir de --s et pendant --l (comme story.ts).

import './engine.css'
import { soundReady, tok } from './sound'

const dr = (s: number, l: number, cls = '') => `class="dr${cls ? ` ${cls}` : ''}" pathLength="1" style="--s:${s};--l:${l}"`
const fa = (s: number, l = 0.08, cls = '') => `class="fa${cls ? ` ${cls}` : ''}" style="--s:${s};--l:${l}"`
const tx = (x: number, y: number, t: string, s: number, size = 15, cls = '', anchor = 'start') =>
  `<text x="${x}" y="${y}" font-size="${size}" text-anchor="${anchor}" ${fa(s, 0.08, `t${cls ? ` ${cls}` : ''}`)}>${t}</text>`
/** une carte : son ombre bleu pâle décalée, puis le cadre qui se dessine */
const card = (x: number, y: number, w: number, h: number, s: number, l = 0.1, r = 14, cls = '') =>
  `<rect x="${x + 5}" y="${y + 5}" width="${w}" height="${h}" rx="${r}" ${fa(s, l, 'shade')} /><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" ${dr(s, l, `card${cls ? ` ${cls}` : ''}`)} />`
const check = (x: number, y: number, s: number) =>
  `<circle cx="${x}" cy="${y}" r="9" ${fa(s, 0.05, 'dot-blue')} /><path d="M${x - 4} ${y}l3 3 5-6" ${dr(s + 0.03, 0.04, 'on-dot')} />`
const cross = (x: number, y: number, s: number) =>
  `<circle cx="${x}" cy="${y}" r="9" ${fa(s, 0.05, 'dot-red')} /><path d="M${x - 3.5} ${y - 3.5}l7 7M${x + 3.5} ${y - 3.5}l-7 7" ${dr(s + 0.03, 0.04, 'on-dot')} />`
/** largeur approximative d'un texte (caractère chinois = 1 em, latin ≈ 0,56 em) */
const tw = (t: string, size: number) => [...t].reduce((a, ch) => a + (/[⺀-￯]/.test(ch) ? size : size * 0.56), 0)
/** un trait de surligneur sous un texte (couleur selon le sens : bleu, vert, orange) */
const hl = (x: number, y: number, t: string, size: number, s: number, kind = '') =>
  `<path d="M${x} ${y - size * 0.12}h${tw(t, size)}" ${dr(s, 0.06, `mark${kind ? ` ${kind}` : ''}`)} />`

/* ---------- 1 · 汇集 : 知乎 + les sources du pays → le 原文库 ---------- */
const LOCAL: [string, string, string, string][] = [
  ['R', 'Reddit', '法国版块', '#ff4500'],
  ['Q', 'Quora', '当地问答', '#b92b27'],
  ['a', 'Amazon.fr', '法国站买家评价', '#f08c00'],
  ['论', 'Dealabs 等', '法国本地论坛', '#5d6a82'],
]
const FIG_GATHER = `
  ${card(20, 22, 300, 50, 0, 0.08, 12)}
  ${tx(38, 53, '百雀羚 · 面部精华液 → 法国', 0.04, 15)}
  <rect x="332" y="22" width="110" height="50" rx="12" ${fa(0.06, 0.06, 'dot-blue')} />
  ${tx(387, 53, '开始分析', 0.08, 15, 'w', 'middle')}
  ${tx(20, 100, 'Claude Opus 5.5 写搜索词：法语 + 中文', 0.2, 12.5, 'm')}
  ${card(20, 122, 236, 168, 0.22, 0.1, 18, 'pick')}
  <rect x="40" y="142" width="52" height="52" rx="14" ${fa(0.28, 0.06, 'dot-blue')} />
  ${tx(66, 177, '知', 0.3, 26, 'w hb', 'middle')}
  ${tx(106, 162, '知乎', 0.3, 20, 'h')}
  ${tx(106, 184, '国内的卖家和懂行的人', 0.32, 12.5, 'm')}
  ${tx(40, 232, '中国这边怎么看', 0.36, 15)}
  ${tx(40, 268, '120', 0.4, 30, 'num')}${tx(100, 268, '条讨论（本例）', 0.42, 13, 'm')}
  ${tx(300, 112, '法国那边，真实买家怎么说', 0.3, 12.5, 'm')}
  ${LOCAL.map(
    ([l, name, sub, col], i) => `
  ${card(300, 124 + i * 56, 240, 44, 0.32 + i * 0.05, 0.08, 12)}
  <circle cx="322" cy="${146 + i * 56}" r="11" ${fa(0.36 + i * 0.05, 0.05)} fill="${col}" />
  ${tx(322, 151 + i * 56, l, 0.37 + i * 0.05, 12, 'w hb', 'middle')}
  ${tx(342, 151 + i * 56, name, 0.38 + i * 0.05, 14, 'h')}
  ${tx(528, 151 + i * 56, sub, 0.4 + i * 0.05, 12, 'm', 'end')}`,
  ).join('')}
  <path d="M138 290C138 330 170 344 196 352" ${dr(0.58, 0.08, 'zh-line')} />
  <path d="M420 338C420 346 414 350 404 353" ${dr(0.6, 0.08, 'soft-line')} />
  ${card(150, 352, 260, 70, 0.66, 0.08, 14)}
  ${tx(170, 382, '原文库', 0.7, 16, 'h')}
  ${tx(170, 406, '只收原话和链接，一个字不改', 0.72, 12, 'm')}
  ${tx(392, 392, '249 条', 0.76, 22, 'num', 'end')}
  ${hl(392 - tw('249 条', 22), 392, '249 条', 22, 0.82)}`

/* ---------- 2 · 逐条读 : un avis, souligné et étiqueté ---------- */
const FIG_READ = `
  <rect x="${46}" y="${30}" width="480" height="210" rx="18" ${fa(0, 0.08, 'stack')} />
  ${card(30, 44, 480, 210, 0.02, 0.1, 18)}
  ${tx(54, 78, 'Amazon.fr · 法国买家评价 · 已购买', 0.1, 12.5, 'm')}
  ${hl(54, 128, '质地很舒服', 24, 0.5, 'pos')}
  ${hl(54 + tw('但这个价格，', 24), 166, '瓶子太小了', 24, 0.58, 'neg')}
  ${tx(54, 128, '“质地很舒服，', 0.14, 24, 'h')}
  ${tx(54, 166, '但这个价格，瓶子太小了。”', 0.18, 24, 'h')}
  ${tx(54, 206, 'La texture est agréable, mais le flacon est petit pour ce prix.', 0.24, 12, 'm fr')}
  ${tx(54, 232, '原文是法语，引擎保存原话，界面给你中文', 0.28, 11.5, 'm')}
  ${tx(30, 300, '每一条都标出三件事', 0.36, 13, 'm')}
  ${[
    ['质地', '夸', 'pos'],
    ['价格', '骂', 'neg'],
    ['真买过', '是', ''],
  ]
    .map(([k, v, c], i) => {
      const x = 30 + i * 170
      const s = 0.44 + i * 0.08
      return `${card(x, 314, 150, 52, s, 0.08, 12)}${tx(x + 18, 346, k, s + 0.03, 16, 'h')}${hl(x + 132 - tw(v, 16), 346, v, 16, s + 0.08, c)}${tx(x + 132, 346, v, s + 0.05, 16, `h ${c}`, 'end')}`
    })
    .join('')}
  ${['广告', '重复', '跑题']
    .map((k, i) => `${tx(30 + i * 62, 412, k, 0.66 + i * 0.03, 14, 'm')}<path d="M${26 + i * 62} 407h36" ${dr(0.74 + i * 0.03, 0.04, 'cut')} />`)
    .join('')}
  ${tx(220, 412, '这些由程序先剔除，不进入统计', 0.82, 13, 'm')}`

/* ---------- 3 · 算数字 : le code compte, avec la marge d'erreur ---------- */
const bar = (y: number, label: string, pct: number, err: number, s: number) => `
  ${tx(30, y + 6, label, s, 16, 'h')}
  <path d="M100 ${y}h350" ${dr(s, 0.06, 'bar track')} />
  <path d="M100 ${y}h${pct * 7}" ${dr(s + 0.04, 0.16, 'bar')} />
  <path d="M${100 + (pct - err) * 7} ${y}h${err * 14}M${100 + (pct - err) * 7} ${y - 9}v18M${100 + (pct + err) * 7} ${y - 9}v18" ${dr(s + 0.2, 0.06, 'err')} />
  ${tx(530, y + 7, `${pct}%`, s + 0.18, 20, 'num', 'end')}
  ${tx(530, y + 27, `误差 ±${err}%`, s + 0.24, 11.5, 'm', 'end')}`
const FIG_COUNT = `
  ${tx(30, 52, '法国买家的差评，都在说什么？', 0.02, 18, 'h')}
  ${tx(530, 52, '示意数字', 0.04, 12, 'm', 'end')}
  ${bar(112, '价格', 46, 6, 0.08)}
  ${bar(182, '质地', 18, 5, 0.22)}
  ${tx(30, 258, '包装', 0.38, 16, 'h')}
  ${tx(100, 258, '只有 3 个人提到 →', 0.4, 15, 'm')}
  ${hl(100 + tw('只有 3 个人提到 → ', 15), 258, '证据不足，不下结论', 15, 0.5, 'warn')}
  ${tx(100 + tw('只有 3 个人提到 → ', 15), 258, '证据不足，不下结论', 0.44, 15, 'h warn')}
  <path d="M30 296h500" ${dr(0.56, 0.06, 'soft')} />
  ${check(42, 336, 0.6)}${tx(62, 341, '一个人说十遍，只算一次', 0.62, 15)}
  ${check(42, 376, 0.68)}${tx(62, 381, '百分比由程序计算，AI 不碰数字', 0.7, 15)}
  ${check(42, 416, 0.76)}${tx(62, 421, '横线是误差范围，样本少就画得长', 0.78, 15)}`

/* ---------- 4 · 交叉比对 : 知乎 ↔ le pays ---------- */
const ROWS: [string, string, string, string][] = [
  ['主打成分就够了', '先问质地和用后感', '误会', 'neg'],
  ['价格低就有优势', '嫌瓶子小、不划算', '误会', 'neg'],
  ['包装要有中国风', '几乎没人提', '证据不足', 'warn'],
]
const FIG_CROSS = `
  <rect x="20" y="30" width="216" height="44" rx="12" ${fa(0, 0.06, 'dot-blue')} />
  ${tx(128, 58, '知乎上，国内以为', 0.03, 15, 'w hb', 'middle')}
  ${card(324, 30, 216, 44, 0.05, 0.06, 12)}
  ${tx(432, 58, '法国买家，实际在说', 0.08, 15, 'h', 'middle')}
  ${ROWS.map(([a, b, v, k], i) => {
    const y = 104 + i * 86
    const s = 0.16 + i * 0.14
    return `
  ${card(20, y, 216, 58, s, 0.08, 12, 'zh-card')}${tx(38, y + 35, a, s + 0.03, 15)}
  ${card(324, y, 216, 58, s + 0.04, 0.08, 12)}${tx(342, y + 35, b, s + 0.07, 15)}
  <path d="M236 ${y + 29}H324" ${dr(s + 0.08, 0.06, `link ${k}`)} />
  <rect x="${280 - tw(v, 13) / 2 - 8}" y="${y + 17}" width="${tw(v, 13) + 16}" height="24" rx="6" ${fa(s + 0.1, 0.04, 'fill-white')} />
  ${tx(280, y + 34, v, s + 0.11, 13, `h ${k}`, 'middle')}`
  }).join('')}
  ${tx(280, 402, '只有同时读懂知乎和当地，才看得出这些差别', 0.66, 14, '', 'middle')}
  ${tx(280, 426, '示意：百雀羚 → 法国', 0.7, 12, 'm', 'middle')}`

/* ---------- 5 · 写课 + 核对出处 ---------- */
const LESSON: [string, 'ok' | 'mod' | 'dead' | 'law'][] = [
  ['法国买家先问质地和用后感', 'ok'],
  ['嫌瓶子小，觉得不划算', 'ok'],
  ['“用一周，皮肤明显变白”', 'mod'],
  ['标签必须有法语', 'law'],
  ['Dealabs 上的一条热帖', 'dead'],
]
const FIG_CHECK = `
  ${card(20, 22, 330, 400, 0, 0.1, 18)}
  ${tx(44, 62, '法国市场课', 0.06, 20, 'h')}
  ${tx(326, 62, '百雀羚', 0.08, 12.5, 'm', 'end')}
  <path d="M44 80h282" ${dr(0.08, 0.05, 'soft')} />
  ${LESSON.map(([t, k], i) => {
    const y = 120 + i * 46
    const s = 0.12 + i * 0.06
    const gone = k === 'mod' || k === 'dead'
    return `
  ${tx(44, y, t, s, 14.5, gone ? 'gone' : '')}
  ${tx(326, y, k === 'law' ? '官方链接' : '原文', s + 0.03, 12.5, 'b', 'end')}
  ${gone ? `<path d="M40 ${y - 5}h290" ${dr(0.66 + (k === 'dead' ? 0.06 : 0), 0.05, 'cut')} />${tx(326, y + 18, k === 'mod' ? '引用被改过 → 删除' : '链接打不开（404）→ 删除', 0.7 + (k === 'dead' ? 0.06 : 0), 11.5, 'bad', 'end')}` : ''}`
  }).join('')}
  <path d="M44 372h282" ${dr(0.42, 0.05, 'soft')} />
  ${tx(44, 402, '8 条结论 + 7 条法规', 0.44, 14, 'h')}
  ${tx(326, 402, '4 分钟 · $2.11', 0.46, 14, 'b', 'end')}
  <path d="M332 114C352 114 360 96 376 92" ${dr(0.5, 0.05, 'dash')} />
  ${card(376, 40, 168, 170, 0.52, 0.08, 14)}
  ${tx(392, 66, '原文 · Amazon.fr', 0.56, 12, 'm')}
  ${tx(392, 92, 'La texture est', 0.58, 13, 'fr')}
  ${tx(392, 112, 'agréable, mais le', 0.59, 13, 'fr')}
  ${tx(392, 132, 'flacon est petit…', 0.6, 13, 'fr')}
  ${check(400, 160, 0.62)}${tx(416, 165, '一字不差', 0.63, 13.5)}
  ${check(400, 188, 0.66)}${tx(416, 193, '链接能打开', 0.67, 13.5)}
  ${tx(376, 252, '高可信的标准', 0.74, 13, 'm')}
  ${check(388, 282, 0.78)}${tx(404, 287, '2 个讨论串', 0.79, 14)}
  ${check(388, 312, 0.82)}${tx(404, 317, '4 条以上证据', 0.83, 14)}
  ${cross(388, 352, 0.86)}${tx(404, 357, '改过、打不开：删', 0.87, 14)}`

interface Beat {
  label: string
  model: string
  take: string
  sub: string
  big: string
  bigSub: string
  name: string
  what: string
  fig: string
  /** où le curseur clique dans le schéma (coordonnées 560 × 440) */
  click: [number, number]
}
const H = (t: string) => `<span class="highlight">${t}</span>`
const BEATS: Beat[] = [
  {
    label: '01 · 汇集',
    model: 'Claude Opus 5.5 写搜索词 · 程序侦察和采集',
    take: `知乎 + 当地，${H('两边一起听')}。`,
    sub: '一边是知乎：国内卖家和懂行的人怎么看。一边是目标国家的真实买家：Reddit、Quora、亚马逊当地站的评价、当地论坛。只收原话和链接，不编一个字。',
    big: '249',
    bigSub: '条原文：129 条来自法国，120 条来自知乎（百雀羚面部精华液 → 法国）',
    name: '汇集',
    what: '知乎 + 目标国家的真实买家',
    fig: FIG_GATHER,
    click: [387, 47],
  },
  {
    label: '02 · 逐条读',
    model: 'Claude Haiku 5.5',
    take: `每一条，${H('都认真读过')}。`,
    sub: '逐条标注：在聊什么（价格、质地、包装……）、是夸还是骂、是不是真买过。广告、重复、跑题的内容，程序先剔除。',
    big: '550',
    bigSub: '条当地买家的真实评价，在 5 个品牌的测试里被逐条读过',
    name: '逐条读',
    what: '每条评价标出：话题、夸还是骂、是否真买过',
    fig: FIG_READ,
    click: [116, 340],
  },
  {
    label: '03 · 算数字',
    model: '程序计算，不用 AI',
    take: `数字，${H('交给程序算')}。`,
    sub: '百分比带误差范围；一个人说十遍，只算一次；提到的人太少，就直说“证据不足”，绝不硬下结论。',
    big: '0',
    bigSub: '个数字是 AI 编的：所有百分比和排名，都由程序计算',
    name: '算数字',
    what: '程序计算，带误差范围',
    fig: FIG_COUNT,
    click: [422, 112],
  },
  {
    label: '04 · 交叉比对',
    model: 'Claude Sonnet 5.5',
    take: `国内以为的，和${H('当地真实的')}。`,
    sub: '把知乎上的判断和法国买家的原话放在一起比：哪些说对了，哪些是误会，哪些证据不足。只有同时读懂知乎和当地，才做得到。',
    big: '知乎 × 当地',
    bigSub: '每一个结论，都对照两边的原话',
    name: '交叉比对',
    what: '知乎上的判断 ↔ 当地买家的原话',
    fig: FIG_CROSS,
    click: [128, 132],
  },
  {
    label: '05 · 写课，再逐句核对',
    model: 'Claude Opus 5.5 写课 · Sonnet 5.5 联网核对',
    take: `每一句，${H('都能找到原话')}。`,
    sub: '写成市场课，每条结论都挂着出处。再逐句核对：引用必须和原文一字不差，链接必须打得开；引用被改过、链接失效，直接删除。',
    big: '96%',
    bigSub: '的结论能追溯到原文；Claude Opus 5.5 单独作答只有 47%',
    name: '写课 + 核对出处',
    what: '8 条结论 + 7 条法规，4 分钟，$2.11（本例）',
    fig: FIG_CHECK,
    click: [318, 115],
  },
]
const N = BEATS.length

/** où chaque schéma est posé sur la planche : un zigzag, comme l'histoire */
const SPOT: [number, number][] = [
  [0, 0],
  [1000, 0],
  [1000, 760],
  [0, 760],
  [0, 1520],
]
/** le schéma (560 × 440) est dessiné à cette échelle sur la planche */
const K = 1.3
const SW = 560 * K
const SHH = 440 * K

/* ---------------- les chiffres du banc d'essai ---------------- */
const VS: { k: string; what: string; ours: number; opus: number; web: number }[] = [
  { k: '结论能追溯到原文', what: '每个判断都连到一段真实原文：能打开的链接，或引擎保存的评价、法规', ours: 96, opus: 47, web: 31 },
  { k: '当地法规覆盖', what: '事先写好的必知法规，答案里提到了多少', ours: 100, opus: 70, web: 70 },
]

export const ENGINE_HTML = `
<section class="eg" id="engine" aria-label="核心引擎">
  <div class="eg-run" style="--n:${N}">
    <div class="eg-pin">
      <div class="eg-left">
        <header class="eg-head">
          <p class="eg-kicker">核心引擎</p>
          <h2 class="eg-title">以知乎为中心，${H('交叉比对真实买家')}的引擎。</h2>
        </header>
        <div class="eg-main">
          <div class="eg-copies">
            ${BEATS.map(
              (b, i) => `
            <article class="eg-copy${i ? '' : ' is-on'}">
              <p class="eg-label">${b.label}<span>${b.model}</span></p>
              <h3>${b.take}</h3>
              <p class="eg-sub">${b.sub}</p>
              <p class="eg-big"><b>${b.big}</b><span>${b.bigSub}</span></p>
            </article>`,
            ).join('')}
          </div>
        </div>
      </div>
      <div class="eg-win">
        <div class="eg-view">
          <div class="eg-board">
            ${BEATS.map(
              (b, i) =>
                `<svg class="eg-svg" viewBox="0 0 560 440" style="left:${SPOT[i][0]}px;top:${SPOT[i][1]}px;width:${SW}px;height:${SHH}px;--p:0" role="img" aria-label="${b.name}"><g class="eg-ink">${b.fig}</g></svg>`,
            ).join('')}
          </div>
          <svg class="eg-cursor" viewBox="0 0 28 28" aria-hidden="true"><path d="M5 3l17 9.5-7.4 1.8L11 21z" /></svg>
          <span class="eg-click" aria-hidden="true"></span>
        </div>
      </div>
      <div class="eg-foot">
        <button type="button" class="eg-next"><span class="eg-mouse" aria-hidden="true"></span><span class="is-mid"><b>滚动向下</b><small>或点这里，看下一步</small></span><span class="is-last"><b>继续向下</b><small>看看测试结果</small></span></button>
      </div>
    </div>
  </div>
  <div class="eg-proof">
    <header class="eg-proof-h io">
      <p class="kicker">测试结果</p>
      <h3>同样的问题，${H('我们 vs Claude Opus 5.5')}</h3>
      <p>5 个中国品牌、5 个目标国家，同一套题。对手用的是比我们工具更强的模型（单独作答，和联网搜索版），测试并不偏向我们。</p>
    </header>
    <div class="eg-vs">
      ${VS.map(
        (v, i) => `
      <div class="eg-vs-row io" style="--d:${i}">
        <p class="eg-vs-k"><b>${v.k}</b><span>${v.what}</span></p>
        <ul>
          <li class="is-ours"><span>刘看山引擎</span><i style="--w:${v.ours}"></i><b data-n="${v.ours}">0%</b></li>
          <li><span>Claude Opus 5.5</span><i style="--w:${v.opus}"></i><b data-n="${v.opus}">0%</b></li>
          <li><span>Opus 5.5 + 联网搜索</span><i style="--w:${v.web}"></i><b data-n="${v.web}">0%</b></li>
        </ul>
      </div>`,
      ).join('')}
    </div>
    <ul class="eg-stats">
      <li class="io" style="--d:0"><b>25 : 0</b><span>盲评买家洞察：两个对手各比 25 次，我们 25 次全胜（交换顺序再比一次，两次都赢才算）</span></li>
      <li class="io" style="--d:1"><b>600</b><span>条知乎讨论，和 550 条当地买家的原话逐条对照</span></li>
      <li class="io" style="--d:2"><b>0</b><span>条失效链接、0 条过时“陷阱法规”被当真</span></li>
      <li class="io" style="--d:3"><b>$3.19</b><span>每个品牌走完全程的实测花费；一次分析 3 到 8 分钟</span></li>
    </ul>
    <p class="eg-more io"><a href="/engine">看核心引擎详解：每一步用了什么模型、和通用大模型怎么比 →</a></p>
  </div>
</section>`

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x))
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2)

/** dans une étape : 0 → 0,12 la caméra se pose, 0,12 → 0,86 on reste (clic, dessin), puis elle repart */
const HOLD_A = 0.12
const HOLD_B = 0.86
/** avance « en amont » : le premier schéma commence à se dessiner pendant que la rubrique monte à l'écran */
const LEAD = 0.45

export function mountEngine(root: HTMLElement) {
  const run = root.querySelector<HTMLElement>('.eg-run')!
  const pin = root.querySelector<HTMLElement>('.eg-pin')!
  const view = root.querySelector<HTMLElement>('.eg-view')!
  const board = root.querySelector<HTMLElement>('.eg-board')!
  const figs = [...root.querySelectorAll<SVGSVGElement>('.eg-svg')]
  const copies = [...root.querySelectorAll<HTMLElement>('.eg-copy')]
  const cursor = root.querySelector<SVGElement>('.eg-cursor')!
  const ring = root.querySelector<HTMLElement>('.eg-click')!
  const still = matchMedia('(prefers-reduced-motion: reduce)')

  // la ligne bleue sous le menu : elle part de 0 en arrivant sur la rubrique et se remplit jusqu'au bout
  const prog = document.createElement('div')
  prog.className = 'eg-progress'
  prog.setAttribute('aria-hidden', 'true')
  document.body.append(prog)

  let vw = 0
  let vh = 0
  new ResizeObserver(() => {
    vw = view.clientWidth
    vh = view.clientHeight
    paint()
  }).observe(view)

  const frameOf = (i: number) => {
    // téléphone : le schéma prend toute la largeur
    const m = vw < 600 ? 12 : 60
    const s = Math.min(vw / (SW + m), vh / (SHH + m))
    return { cx: SPOT[i][0] + SW / 2, cy: SPOT[i][1] + SHH / 2, s }
  }
  function camera(v: number) {
    const i = Math.min(N - 1, Math.floor(v))
    const q = v - i
    if (q < HOLD_A && i > 0) return travel(i - 1, i, (q + 1 - HOLD_B) / (1 - HOLD_B + HOLD_A))
    if (q > HOLD_B && i < N - 1) return travel(i, i + 1, (q - HOLD_B) / (1 - HOLD_B + HOLD_A))
    const f = frameOf(i)
    return { ...f, s: f.s * (1 + 0.03 * clamp((q - HOLD_A) / (HOLD_B - HOLD_A))) }
  }
  function travel(a: number, b: number, u: number) {
    const t = ease(clamp(u))
    const A = frameOf(a)
    const B = frameOf(b)
    // on recule au milieu du trajet (on voit les schémas voisins), puis on se rapproche
    const dip = Math.sin(Math.PI * t)
    const s = A.s * 1.03 + (B.s - A.s * 1.03) * t
    return { cx: A.cx + (B.cx - A.cx) * t, cy: A.cy + (B.cy - A.cy) * t, s: s * (1 - 0.36 * dip) }
  }
  /** l'étape dont on lit le texte : elle change au milieu du trajet de la caméra */
  function chapter(v: number) {
    const i = Math.min(N - 1, Math.floor(v))
    const q = v - i
    if (q > HOLD_B + (1 - HOLD_B + HOLD_A) / 2 && i < N - 1) return { i: i + 1, q: 0 }
    return { i, q }
  }

  /** v (0 → N) pour une position de défilement donnée ; et l'inverse (pour le bouton « 下一步 ») */
  // en vrais pixels d'écran (la rubrique peut être agrandie par le zoom de l'accueil)
  const span = () => Math.max(1, run.getBoundingClientRect().height - pin.getBoundingClientRect().height)
  const lead = () => LEAD * innerHeight
  const top0 = () => run.getBoundingClientRect().top + scrollY - (parseFloat(getComputedStyle(pin).top) || 0) * (run.getBoundingClientRect().height / (run.offsetHeight || 1))
  const vOf = () => clamp(((scrollY - top0() + lead()) / (span() + lead())) * N, 0, N - 0.0001)
  const yOf = (v: number) => top0() + (v / N) * (span() + lead()) - lead()

  let target = 0
  let pos = -1
  let raf = 0
  let shown = -1
  let lastTooth = -1
  let toothAt = 0
  let scrolling = false

  function paint() {
    const v = pos < 0 ? target : pos
    const r = run.getBoundingClientRect()
    const navH = parseFloat(getComputedStyle(pin).top) || 0
    prog.style.setProperty('--prog', clamp(v / (N - 0.0001)).toFixed(4))
    prog.classList.toggle('is-on', r.top <= navH + 2 && r.bottom > innerHeight * 0.6)
    root.classList.toggle('is-end', v > N - 0.25)
    if (!vw) return

    const cam = camera(v)
    board.style.transform = `translate(${(vw / 2 - cam.cx * cam.s).toFixed(2)}px, ${(vh / 2 - cam.cy * cam.s).toFixed(2)}px) scale(${cam.s.toFixed(4)})`

    // chaque schéma se dessine (--p) une fois le clic fait
    figs.forEach((el, i) => {
      const q = v < i ? 0 : v >= i + 1 ? 1 : v - i
      const p = still.matches ? (v >= i ? 1 : 0) : clamp((q - 0.16) / 0.6)
      el.style.setProperty('--p', p.toFixed(4))
    })

    const { i, q } = chapter(v)
    if (i !== shown) {
      shown = i
      copies.forEach((el, k) => el.classList.toggle('is-on', k === i))
    }
    pin.style.setProperty('--q', q.toFixed(3))

    // le même engrenage feutré que l'histoire : un « toc » doux à chaque cran (12 par étape)
    const tooth = Math.floor(v * 12)
    if (tooth !== lastTooth) {
      const now = performance.now()
      if (scrolling && lastTooth >= 0 && now - toothAt > 60 && soundReady()) {
        tok(0.94 + Math.random() * 0.12, 0.00175)
        toothAt = now
      }
      lastTooth = tooth
    }

    // le curseur : du clic précédent au suivant pendant le trajet, puis il clique
    const ci = Math.min(N - 1, Math.floor(v))
    const cq = v - ci
    const pt = (k: number): [number, number] => [SPOT[k][0] + BEATS[k].click[0] * K, SPOT[k][1] + BEATS[k].click[1] * K]
    let [bx, by] = pt(ci)
    if (cq > HOLD_B && ci < N - 1) {
      const t = ease((cq - HOLD_B) / (1 - HOLD_B))
      const [nx, ny] = pt(ci + 1)
      bx += (nx - bx) * t
      by += (ny - by) * t
    } else if (cq < 0.2) {
      const t = ease(cq / 0.2)
      bx += (1 - t) * 40
      by += (1 - t) * 50
    }
    const sx = vw / 2 + (bx - cam.cx) * cam.s
    const sy = vh / 2 + (by - cam.cy) * cam.s
    cursor.style.translate = `${sx.toFixed(1)}px ${sy.toFixed(1)}px`
    ring.style.translate = `${sx.toFixed(1)}px ${sy.toFixed(1)}px`
    const press = cq > 0.2 && cq < 0.3
    cursor.classList.toggle('is-press', press)
    ring.classList.toggle('is-on', press)
  }

  function frame() {
    raf = 0
    pos = pos < 0 || still.matches ? target : pos + (target - pos) * 0.14
    if (Math.abs(target - pos) < 0.0008) pos = target
    paint()
    scrolling = false
    if (pos !== target) raf = requestAnimationFrame(frame)
  }
  const kick = () => {
    if (!raf) raf = requestAnimationFrame(frame)
  }
  const onScroll = () => {
    const r = run.getBoundingClientRect()
    if (r.top > innerHeight * 1.5 || r.bottom < -innerHeight) {
      prog.classList.remove('is-on')
      return
    }
    target = vOf()
    scrolling = true
    kick()
  }
  addEventListener('scroll', onScroll, { passive: true })
  addEventListener('resize', onScroll)
  target = vOf()
  pos = target
  paint()

  // téléphone : quand le doigt lâche, la page se pose en douceur sur l'étape (suivante ou précédente, selon le
  // sens du geste) ; rien au-delà de la première et de la dernière étape, pour entrer et sortir librement
  const touch = matchMedia('(pointer: coarse)')
  const REST = 0.55
  let v0 = -1
  let settle = 0
  let snapping = false
  addEventListener('touchstart', () => (v0 = vOf()), { passive: true })
  const snap = () => {
    if (!touch.matches || still.matches || snapping || v0 < 0) return
    const r = run.getBoundingClientRect()
    const navH = parseFloat(getComputedStyle(pin).top) || 0
    if (r.top > navH + 2 || r.bottom < innerHeight - 2) return
    const v = vOf()
    const d = v - v0
    let k = Math.round(v - REST)
    if (d > 0.1) k = Math.ceil(v0 - REST + 0.02)
    else if (d < -0.1) k = Math.floor(v0 - REST - 0.02)
    v0 = -1
    if (k < 0 || k > N - 1) return
    const y = yOf(k + REST)
    if (Math.abs(y - scrollY) < 4) return
    snapping = true
    scrollTo({ top: y, behavior: 'smooth' })
    setTimeout(() => (snapping = false), 700)
  }
  if ('onscrollend' in window) addEventListener('scrollend', snap)
  else
    addEventListener(
      'scroll',
      () => {
        clearTimeout(settle)
        settle = window.setTimeout(snap, 160)
      },
      { passive: true },
    )

  // « 滚动向下 » : l'étape suivante ; au bout, les résultats du test
  root.querySelector('.eg-next')!.addEventListener('click', () => {
    const v = vOf()
    if (v > N - 0.25) {
      const el = root.querySelector<HTMLElement>('.eg-proof')!
      const navH = parseFloat(getComputedStyle(pin).top) || 0
      scrollTo({ top: el.getBoundingClientRect().top + scrollY - navH - 20, behavior: 'smooth' })
      return
    }
    scrollTo({ top: yOf(Math.floor(v + 0.15) + 1 + 0.55), behavior: 'smooth' })
  })

  // les barres « nous vs Claude » : elles se remplissent et les chiffres montent quand elles arrivent à l'écran
  const io = new IntersectionObserver(
    (es) =>
      es.forEach((e) => {
        if (!e.isIntersecting) return
        io.unobserve(e.target)
        e.target.classList.add('is-run')
        e.target.querySelectorAll<HTMLElement>('b[data-n]').forEach((b) => {
          const to = Number(b.dataset.n)
          if (still.matches) return void (b.textContent = `${to}%`)
          const t0 = performance.now()
          const step = (now: number) => {
            const k = Math.min(1, (now - t0) / 1200)
            b.textContent = `${Math.round(to * (1 - (1 - k) ** 3))}%`
            if (k < 1) requestAnimationFrame(step)
          }
          requestAnimationFrame(step)
        })
      }),
    { rootMargin: '0px 0px -15% 0px' },
  )
  root.querySelectorAll('.eg-vs-row').forEach((el) => io.observe(el))
}
