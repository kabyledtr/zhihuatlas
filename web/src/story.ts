// Accueil : l'outil raconté en 6 chapitres, en plein écran, au rythme du défilement (façon ThreadPeak, demande
// d'Amir). Dès l'accueil, la molette ne fait plus descendre la page : elle fait avancer l'histoire.
// À gauche, le texte du chapitre (le mot clé surligné au pinceau bleu, comme le titre de l'accueil) ; à droite, une
// fenêtre sur une grande planche où toutes les scènes sont posées : la caméra glisse et zoome de l'une à l'autre,
// un curseur clique, le schéma se dessine, puis les vrais écrans de l'appli glissent en place.
// Le menu du haut reste affiché tout du long.
//
// Dessins : SVG en ligne. Un trait qui se dessine : classe « dr » (pathLength="1"), il commence à --s et dure --l
// (en fraction du schéma, --p de 0 à 1) ; un texte ou un remplissage qui apparaît : classe « fa », même réglage.

import './story.css'
import { soundReady, tok } from './sound'
import { mountIntroVideo } from './intro-video'

/** un trait qui se dessine */
const dr = (s: number, l: number, cls = '') => `class="dr${cls ? ` ${cls}` : ''}" pathLength="1" style="--s:${s};--l:${l}"`
/** un élément qui apparaît en fondu */
const fa = (s: number, l = 0.08, cls = '') => `class="fa${cls ? ` ${cls}` : ''}" style="--s:${s};--l:${l}"`
/** un texte du schéma */
const tx = (x: number, y: number, txt: string, s: number, size = 15, cls = '', anchor = 'start') =>
  `<text x="${x}" y="${y}" font-size="${size}" text-anchor="${anchor}" ${fa(s, 0.08, `t${cls ? ` ${cls}` : ''}`)}>${txt}</text>`
/** une carte : son ombre décalée (bleu pâle), puis le cadre qui se dessine */
const cardBox = (x: number, y: number, w: number, h: number, s: number, l = 0.12, r = 14, cls = '') =>
  `<rect x="${x + 6}" y="${y + 6}" width="${w}" height="${h}" rx="${r}" ${fa(s, l, 'shade')} /><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" ${dr(s, l, `card${cls ? ` ${cls}` : ''}`)} />`
const check = (x: number, y: number, s: number) =>
  `<circle cx="${x}" cy="${y}" r="9" ${fa(s, 0.05, 'dot-blue')} /><path d="M${x - 4} ${y}l3 3 5-6" ${dr(s + 0.03, 0.04, 'on-blue')} />`

/* ---------- les 5 schémas (cadre 560 × 440) ---------- */

/** 01 : un lien → Liu lit le site → une fiche entreprise ; ou des documents si on n'a pas de site */
const FIG_LINK = `
  ${cardBox(20, 112, 240, 178, 0)}
  <path d="M20 140h240" ${dr(0.08, 0.05, 'soft')} />
  <circle cx="38" cy="126" r="3.5" ${fa(0.1, 0.04, 'dot-soft')} /><circle cx="50" cy="126" r="3.5" ${fa(0.11, 0.04, 'dot-soft')} /><circle cx="62" cy="126" r="3.5" ${fa(0.12, 0.04, 'dot-soft')} />
  <rect x="36" y="154" width="208" height="34" rx="17" ${dr(0.12, 0.08, 'blue')} />
  <path d="M54 171a5 5 0 0 1 5-5h4M66 176h-4a5 5 0 0 1-5-5" ${dr(0.16, 0.04, 'blue')} />
  ${tx(74, 176, 'yourbrand.com', 0.18, 15)}
  ${[0, 1, 2].map((k) => `<rect x="${38 + k * 70}" y="204" width="58" height="44" rx="8" ${dr(0.2 + k * 0.03, 0.06, 'soft')} /><path d="M${38 + k * 70} 262h44" ${dr(0.24 + k * 0.03, 0.04, 'soft')} />`).join('')}
  <path d="M40 330h26l8 8v34H40z" ${dr(0.28, 0.06)} /><path d="M66 330v8h8M48 350h18M48 360h12" ${dr(0.32, 0.04, 'soft')} />
  ${tx(86, 350, '没有网站？', 0.32, 14, 'm')}${tx(86, 370, '上传介绍、价格表也行', 0.34, 14, 'm')}
  <path d="M232 352C292 352 300 300 334 290" ${dr(0.36, 0.1, 'dash')} />
  <path d="M266 200C292 176 312 178 330 192" ${dr(0.36, 0.08)} /><path d="M318 182l13 10-15 5" ${dr(0.42, 0.04)} />
  ${tx(298, 152, '刘看山读一遍', 0.4, 15, 'b', 'middle')}${tx(298, 170, '几秒钟', 0.42, 13, 'm', 'middle')}
  ${cardBox(340, 38, 200, 352, 0.44, 0.12, 16)}
  <rect x="358" y="58" width="42" height="42" rx="11" ${fa(0.54, 0.05, 'fill-pale')} /><rect x="358" y="58" width="42" height="42" rx="11" ${dr(0.54, 0.05, 'blue')} />
  ${tx(379, 86, '品', 0.56, 20, 'b', 'middle')}
  ${tx(412, 76, '你的品牌', 0.58, 17, 'h')}${tx(412, 95, '深圳 · 户外用品', 0.6, 12, 'm')}
  <path d="M358 118h164" ${dr(0.6, 0.04, 'soft')} />
  ${[
    ['行业', '户外用品'],
    ['商品', '约 120 款'],
    ['价格', '¥39–299'],
    ['城市', '深圳'],
  ]
    .map(([k, v], i) => `${tx(358, 152 + i * 40, k, 0.62 + i * 0.04, 13, 'm')}${tx(410, 152 + i * 40, v, 0.64 + i * 0.04, 15)}`)
    .join('')}
  <path d="M408 158h64M408 198h66M408 238h62M408 278h30" ${dr(0.8, 0.08, 'mark')} />
  ${check(368, 344, 0.88)}${tx(384, 349, '企业档案已生成', 0.9, 14, 'b')}
`

/** 02 : les articles du site → on en choisit un → Liu le lit en détail */
const ITEMS: [string, string, string][] = [
  ['防晒伞', '¥129', 'M-30 4c4-26 56-26 60 0z M0 4v26c0 6 8 6 8 0'],
  ['遮阳帽', '¥89', 'M-24 10c0-30 48-30 48 0z M-34 10h68'],
  ['保温杯', '¥59', 'M-12-22h24v52a6 6 0 0 1-6 6h-12a6 6 0 0 1-6-6z M-14-22h28'],
  ['帐篷', '¥199', 'M-32 28L0-24 32 28z M0-24v52'],
]
const FIG_PICK = `
  ${ITEMS.map(
    ([name, price, d], i) => `
    ${cardBox(14 + i * 134, 40, 116, 168, i * 0.05, 0.1)}
    <g transform="translate(${72 + i * 134} 100)"><path d="${d}" ${dr(0.06 + i * 0.05, 0.08, i === 0 ? 'blue' : '')} /></g>
    ${tx(72 + i * 134, 166, name, 0.1 + i * 0.05, 15, i === 0 ? 'h' : '', 'middle')}
    ${tx(72 + i * 134, 188, price, 0.12 + i * 0.05, 13, 'm', 'middle')}`,
  ).join('')}
  <rect x="6" y="32" width="132" height="184" rx="20" ${dr(0.3, 0.1, 'pick')} />
  ${check(134, 36, 0.38)}
  <path d="M72 222c0 40 30 62 84 66" ${dr(0.42, 0.08)} /><path d="M146 280l12 8-13 7" ${dr(0.48, 0.04)} />
  ${tx(96, 262, '细读这一件', 0.46, 13, 'b')}
  ${cardBox(168, 244, 372, 168, 0.5, 0.1, 16)}
  ${tx(190, 278, '防晒伞 · 卖点', 0.58, 17, 'h')}
  ${(
    [
      ['UPF50+，晴天雨天都能用', 74],
      ['只有 230 克，放进包里', 62],
      ['一键开合，单手就能撑', 60],
    ] as [string, number][]
  )
    .map(
      ([t, w], i) =>
        `${check(198, 310 + i * 32, 0.64 + i * 0.07)}${tx(216, 315 + i * 32, t, 0.66 + i * 0.07, 15)}<path d="M216 ${321 + i * 32}h${w}" ${dr(0.86 + i * 0.03, 0.06, 'mark')} />`,
    )
    .join('')}
`

/** 03 : la carte → un marché → ce qu'en disent les gens sur 知乎 → les marchés comparés */
const PINS: [number, number, string][] = [
  [58, 150, '美国'],
  [138, 98, '英国'],
  [150, 170, '法国'],
  [196, 116, '德国'],
  [214, 270, '印度'],
]
const pin = (x: number, y: number, s: number, hot: boolean) =>
  `<path d="M${x} ${y}c-10-13-15-20-15-28a15 15 0 0 1 30 0c0 8-5 15-15 28z" ${dr(s, 0.05, hot ? 'pick' : '')} /><circle cx="${x}" cy="${y - 28}" r="4.5" ${fa(s + 0.03, 0.04, hot ? 'dot-blue' : 'dot-ink')} />`
const FIG_MAP = `
  <rect x="10" y="40" width="318" height="300" rx="24" ${dr(0, 0.1, 'soft')} />
  <path d="M10 226h318" ${dr(0.03, 0.08, 'dash soft-dash')} />
  <circle cx="276" cy="196" r="30" ${fa(0.05, 0.06, 'fill-pale')} /><circle cx="276" cy="196" r="30" ${dr(0.05, 0.06, 'pick')} />
  ${tx(276, 202, '中国', 0.08, 16, 'b', 'middle')}
  ${PINS.map(
    ([x, y, name], i) => `
    <path d="M250 ${184 - i * 3}C${(x + 250) / 2 + 16} ${Math.min(y, 184) - 60 + i * 10} ${x + 34} ${y - 64} ${x} ${y - 34}" ${dr(0.1 + i * 0.05, 0.08, 'dash')} />
    ${pin(x, y, 0.14 + i * 0.05, i === 0)}
    ${tx(x, y + 20, name, 0.16 + i * 0.05, 14, i === 0 ? 'b' : '', 'middle')}`,
  ).join('')}
  <path d="M74 120C150 30 300 40 344 70" ${dr(0.42, 0.08, 'dash')} />
  ${tx(352, 40, '知乎上，美国人在聊', 0.44, 13, 'm')}
  ${[
    ['“轻一点，背着不累”', '1.2k 赞同'],
    ['“价格别超过 50 美元”', '860 赞同'],
    ['“颜色要低调”', '430 赞同'],
  ]
    .map(
      ([q, k], i) =>
        `${cardBox(350, 54 + i * 62, 192, 50, 0.48 + i * 0.06, 0.08, 12)}${tx(364, 77 + i * 62, q, 0.52 + i * 0.06, 14)}${tx(364, 95 + i * 62, k, 0.54 + i * 0.06, 11, 'm')}`,
    )
    .join('')}
  ${tx(350, 268, '适合度', 0.68, 13, 'm')}
  ${(
    [
      ['美国', 118, 86],
      ['德国', 104, 78],
      ['英国', 96, 74],
    ] as [string, number, number][]
  )
    .map(
      ([c, w, k], i) =>
        `${tx(350, 300 + i * 34, c, 0.7 + i * 0.05, 14, i === 0 ? 'b' : '')}<path d="M392 ${295 + i * 34}h${w}" ${dr(0.72 + i * 0.05, 0.12, i === 0 ? 'bar' : 'bar soft-bar')} />${tx(392 + w + 10, 300 + i * 34, String(k), 0.8 + i * 0.05, 13, i === 0 ? 'b' : 'm')}`,
    )
    .join('')}
`

/** 04 : le cours au tableau (la vidéo), et à côté le chat « 问刘看山 » */
const FIG_CLASS = `
  <rect x="14" y="40" width="340" height="232" rx="10" ${dr(0, 0.1)} />
  <rect x="26" y="52" width="316" height="208" rx="6" ${dr(0.04, 0.08, 'soft')} />
  ${tx(46, 94, '美国市场速览', 0.12, 22, 'h')}
  <path d="M44 104c40 3 96 2 132-1" ${dr(0.18, 0.05, 'mark')} />
  ${[
    ['01', '市场规模：67 亿美元'],
    ['02', '谁会买：户外通勤族'],
    ['03', '怎么卖：先上亚马逊'],
  ]
    .map(
      ([k, t], i) =>
        `${tx(48, 142 + i * 36, k, 0.22 + i * 0.07, 15, 'b')}${tx(80, 142 + i * 36, `${t}<tspan class="sup" dx="3" dy="-7" font-size="10">出处</tspan>`, 0.24 + i * 0.07, 15)}`,
    )
    .join('')}
  <circle cx="34" cy="300" r="13" ${fa(0.36, 0.05, 'dot-blue')} /><path d="M30 293.5v13l10-6.5z" ${fa(0.38, 0.04, 'fill-white')} />
  <path d="M58 300h296" ${dr(0.36, 0.06, 'soft')} /><path d="M58 300h178" ${dr(0.38, 0.12, 'bar thin')} />
  ${tx(354, 324, '12:40 / 18:05', 0.42, 12, 'm', 'end')}
  ${cardBox(374, 40, 170, 300, 0.46, 0.1, 16)}
  ${tx(392, 70, '问刘看山', 0.52, 15, 'h')}
  <path d="M374 84h170" ${dr(0.52, 0.04, 'soft')} />
  <rect x="440" y="100" width="90" height="32" rx="14" ${fa(0.58, 0.05, 'dot-blue')} />${tx(485, 121, '怎么定价？', 0.6, 13, 'w', 'middle')}
  <rect x="388" y="146" width="136" height="74" rx="14" ${dr(0.66, 0.06, 'soft')} />
  ${tx(400, 170, '建议 $29–39：', 0.7, 13)}${tx(400, 190, '比同类便宜一点，', 0.72, 13)}${tx(400, 208, '依据见第 3 页', 0.74, 13, 'b')}
  <rect x="388" y="290" width="142" height="34" rx="17" ${dr(0.8, 0.06, 'blue')} />
  ${tx(402, 312, '输入问题…', 0.82, 12, 'm')}<circle cx="514" cy="307" r="11" ${fa(0.84, 0.04, 'dot-blue')} />
  <path d="M342 150C366 150 372 170 386 176" ${dr(0.86, 0.08, 'dash')} />
`

/** 05 : le poste de travail : quatre familles d'outils autour de toi, et la veille qui continue */
const GROUPS: [number, number, string, string, string[]][] = [
  [14, 22, '学', '接着学', ['出海路线图', '实战演练']],
  [346, 22, '写', '写好内容', ['上架文案', '改写产品介绍', '卖点验证']],
  [14, 296, '查', '查清风险', ['合规清单', '文案风险检查', '利润计算']],
  [346, 296, '问', '随时问', ['刘看山助手', '微信助手', '原文出处']],
]
const FIG_TOOLS = `
  ${GROUPS.map(([x, y], i) => `<path d="M280 210L${x + 100} ${y < 100 ? y + 122 : y}" ${dr(0.12 + i * 0.04, 0.08, 'soft')} />`).join('')}
  <rect x="186" y="180" width="188" height="60" rx="30" ${fa(0, 0.08, 'dot-blue')} />
  ${tx(280, 216, '你的出海工作台', 0.04, 17, 'w h', 'middle')}
  ${GROUPS.map(
    ([x, y, ch, title, items], i) => `
    ${cardBox(x, y, 200, 122, 0.22 + i * 0.1, 0.1, 16)}
    <circle cx="${x + 30}" cy="${y + 30}" r="15" ${fa(0.28 + i * 0.1, 0.05, 'fill-pale')} />${tx(x + 30, y + 36, ch, 0.28 + i * 0.1, 16, 'b', 'middle')}
    ${tx(x + 54, y + 36, title, 0.3 + i * 0.1, 16, 'h')}
    ${items.map((t, k) => `${tx(x + 22, y + 66 + k * 22, `· ${t}`, 0.32 + i * 0.1 + k * 0.02, 14)}`).join('')}`,
  ).join('')}
  <circle cx="208" cy="268" r="9" ${dr(0.72, 0.05, 'blue')} /><circle cx="208" cy="268" r="3" ${fa(0.74, 0.04, 'dot-blue')} /><path d="M208 268l6-6" ${dr(0.74, 0.03, 'blue')} />
  ${tx(224, 273, '报告之后，还一直帮你盯着', 0.76, 13, 'b')}
`

/** un écran de l'appli (capture), dans un petit cadre de fenêtre ; il glisse en place quand le schéma est fini */
const shot = (src: string, label: string, x: number, y: number, w: number, s: number, tilt = 0) =>
  `<figure class="story-shot" style="left:${x}px;top:${y}px;width:${w}px;--s:${s};--r:${tilt}deg"><span class="story-shot-bar"><i></i><i></i><i></i><em>${label}</em></span><img src="/story/${src}.jpg" alt="${label}" loading="lazy" decoding="async" draggable="false" /></figure>`

/** le schéma d'un chapitre, à gauche de sa scène */
const fig = (svg: string, name: string) =>
  `<svg class="story-svg" viewBox="0 0 560 440" role="img" aria-label="${name}"><g class="story-ink">${svg}</g></svg>`

/** scène 0 : les points de départ possibles */
const ENTRIES: [string, string, string, string][] = [
  ['有官网的工厂和品牌', '贴一个链接', '官网、店铺、商品页都行', 'M10 14a4 4 0 0 1 0-6l3-3a4 4 0 0 1 6 6l-1 1M14 10a4 4 0 0 1 0 6l-3 3a4 4 0 0 1-6-6l1-1'],
  ['没有网站的小生意', '上传资料', '介绍、价格表、产品图', 'M12 16V4M7 9l5-5 5 5M5 20h14'],
  ['还没有生意的人', '用知乎找机会', '看看大家在找什么', 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4'],
]
const SCENE_START = `
  <p class="story-start-h" style="--s:0">你现在是哪一种？</p>
  ${ENTRIES.map(
    ([who, act, hint, d], i) => `
    <div class="story-entry${i === 0 ? ' is-hot' : ''}" style="--s:${0.08 + i * 0.1}">
      <span class="story-entry-ic"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}" /></svg></span>
      <small>${who}</small>
      <b>${act}</b>
      <span>${hint}</span>
      <i class="story-entry-go" aria-hidden="true">→</i>
    </div>`,
  ).join('')}
  <p class="story-start-f" style="--s:0.5">国外市场、国内城市，都可以。</p>`

/** scène « 怎么用 » : tout le parcours, dans l'ordre, avant le détail des chapitres suivants */
const HOW: [string, string, string, string][] = [
  ['你的商品', '读官网或手填', '有链接，就自动读', 'M10 14a4 4 0 0 1 0-6l3-3a4 4 0 0 1 6 6l-1 1M14 10a4 4 0 0 1 0 6l-3 3a4 4 0 0 1-6-6l1-1'],
  ['选出口国家', '想卖到哪里', '美国、法国、印度…', 'M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21zM12 12.5a3 3 0 1 0 0-6 3 3 0 0 0 0 6z'],
  ['刘看山去查', '知乎和外网', '讨论、价格、规则', 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4'],
  ['核心引擎', '交叉比对数据', '每个结论都附出处', 'M4 7h10M4 17h6M14 17h6M18 7h2M14 4v6M10 14v6'],
  ['生成报告', '一整堂出海课', '路线图、上架文案、合规清单', 'M6 3h9l4 4v14H6zM9 12h7M9 16h5'],
]
const SCENE_HOW = `
  <p class="story-start-h" style="--s:0">从你的商品，到一堂出海课</p>
  ${HOW.map(
    ([who, act, hint, d], i) => `
    <div class="story-entry story-step" style="--s:${0.08 + i * 0.1}">
      <span class="story-step-top"><span class="story-entry-ic"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}" /></svg></span><span class="story-how-n">0${i + 1}</span></span>
      <small>${who}</small>
      <b>${act}</b>
      <span>${hint}</span>
      ${i < HOW.length - 1 ? '<i class="story-step-go" aria-hidden="true">→</i>' : ''}
    </div>`,
  ).join('')}
  <p class="story-start-f" style="--s:0.62">往下看，每一步都演示给你看。</p>`

interface Step {
  label: string
  take: string
  sub: string
  you: string
  liu: string
  name: string
  what: string
  /** la scène, en pixels de la grande planche (1200 × 700) */
  scene: string
  /** sous le texte du chapitre (ex. le bouton de la vidéo) */
  more?: string
  /** où le curseur clique, dans la scène */
  click: [number, number]
}

/** le schéma (560 × 440) est dessiné à 720 px de large dans la scène : 1 unité = 1,2857 px, décalé de 40 px */
const K = 720 / 560
const at = (x: number, y: number): [number, number] => [Math.round(x * K), Math.round(40 + y * K)]

const STEPS: Step[] = [
  {
    label: '适合谁',
    take: '有没有官网、有没有生意，<span class="highlight">都能用</span>',
    sub: '工厂和品牌贴官网链接；没有网站的小生意上传资料；还没想好卖什么，先用知乎找机会。',
    you: '我这种情况，也能用吗？',
    liu: '能！选一个最像你的，剩下的交给我。',
    name: '三种人，三种开始',
    what: '有官网、没网站、还没有生意。',
    scene: `<div class="story-start">${SCENE_START}</div>`,
    click: [200, 400],
  },
  {
    label: '怎么用',
    take: '从商品到<span class="highlight">出海课</span>，五步',
    sub: '先读懂你的商品（有官网就自动读，没有就自己填），再选出口国家。刘看山去知乎和当地网站查资料，核心引擎交叉比对，最后生成报告和一整堂课。',
    more: `<button type="button" class="story-play"><span class="story-play-ic" aria-hidden="true"><svg viewBox="0 0 16 16"><path d="M5.6 3.4v9.2L13 8z" /></svg></span><span class="story-play-t">看 74 秒介绍视频</span><svg class="story-play-go" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8h10M9 4l4 4-4 4" /></svg></button>`,
    you: '具体是怎么做的？',
    liu: '五步，我边做边给你看。',
    name: '五步走',
    what: '商品 → 国家 → 查资料 → 比对 → 报告。',
    scene: `<div class="story-start story-how">${SCENE_HOW}</div>`,
    click: [120, 330],
  },
  {
    label: '第 1 步 · 读懂你的商品',
    take: '贴个链接，<span class="highlight">企业档案</span>就整理好了',
    sub: '有官网，刘看山几秒钟读出品牌、商品、价格、城市；没有官网，就自己填。你随时可以改。',
    you: '我们在深圳做户外用品，官网在这儿。',
    liu: '收到！我把你的网站读一遍。',
    name: '企业档案',
    what: '生意的样子，一页看清。',
    scene: fig(FIG_LINK, '企业档案') + shot('company', '企业档案', 640, 330, 540, 0.72, 2),
    click: at(140, 171),
  },
  {
    label: '第 1 步 · 挑主推商品',
    take: '选一件<span class="highlight">主推商品</span>，卖点先理清。',
    sub: '材质、做工、价格、亮点，后面的课程和文案都从这里出发。',
    you: '先把这款防晒伞卖出去。',
    liu: '好，它的卖点我一条条记下。',
    name: '商品细读',
    what: '选一件，就细读一件。',
    scene: fig(FIG_PICK, '商品细读'),
    click: at(72, 110),
  },
  {
    label: '第 2–4 步 · 选国家，查资料',
    take: '看清<span class="highlight">哪里的人</span>会买单。',
    sub: '选一个出口国家。刘看山去知乎和当地网站查真实讨论、价格和规则，核心引擎交叉比对，每个判断都附出处。',
    you: '哪里的人会喜欢它？',
    liu: '我去知乎和当地网站听听大家怎么说。',
    name: '市场地图 · 原文出处',
    what: '每个判断，都有真实讨论做依据。',
    scene: fig(FIG_MAP, '市场地图') + shot('map', '选择目标市场', 700, -20, 500, 0.62, -2) + shot('voices', '原文出处', 640, 330, 520, 0.76, 2),
    click: at(58, 116),
  },
  {
    label: '第 5 步 · 报告和出海课',
    take: '一堂讲给你听的<span class="highlight">出海课</span>。',
    sub: '刘看山换上当地的衣服，在黑板前边写边讲。每个数字都能点开看出处，听不懂随时问。',
    you: '能讲给我听吗？',
    liu: '坐好，我们开始上课！',
    name: '课程视频 · 问刘看山',
    what: '边看边问，答案就在旁边。',
    scene: fig(FIG_CLASS, '课程视频') + shot('chat', '刘看山助手', 700, 380, 480, 0.74, 2),
    click: at(34, 300),
  },
  {
    label: '课后 · 一步步做',
    take: '课后，<span class="highlight">每一步</span>都有工具。',
    sub: '实战演练、路线图小游戏、内容包、合规清单……报告之后，刘看山还一直帮你盯着。',
    you: '学完了，下一步做什么？',
    liu: '工具都备好了，我们一样一样来。',
    name: '出海工作台',
    what: '学、写、查、问，都在一个地方。',
    scene: fig(FIG_TOOLS, '出海工作台') + shot('vn', '实战演练', 690, -10, 500, 0.6, -2) + shot('roadmap', '出海路线图', 720, 340, 470, 0.72, 2),
    click: at(60, 88),
  },
]

/** où chaque scène est posée sur la grande planche : un chemin en zigzag */
const SPOT: [number, number][] = [
  [0, 0],
  [1500, 0],
  [3000, 0],
  [3000, 950],
  [1500, 950],
  [0, 950],
  [0, 1900],
]
const SH = 700
/** ce que la caméra cadre dans chaque scène (en x) : le schéma, puis les écrans de l'appli */
const FOCUS: [number, number][][] = [
  [[0, 1200]],
  [[-50, 740], [460, 1250]],
  [[0, 720], [620, 1200]],
  [[0, 720]],
  [[0, 720], [620, 1210]],
  [[0, 720], [640, 1190]],
  [[0, 720], [600, 1200]],
]

/** l'avatar de Liu : le corps et ses yeux (ce sont deux images : sans la seconde, il n'a pas d'yeux) */
const LIU = `<span class="story-ava" aria-hidden="true"><img src="/pet-wave/body.webp" alt="" draggable="false" /><img src="/pet-wave/eye-open.webp" alt="" draggable="false" /></span>`

/** les arrêts du clavier et du bouton « 下一步 » : le schéma fini, dans chaque chapitre */
const STOPS = (n: number) => [0, ...Array.from({ length: n }, (_, i) => 1 + i + 0.88), n + 1]

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2)
const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v))

/**
 * L'histoire, en plein écran par-dessus l'accueil (sous le menu, qui reste en haut). Dès l'accueil, le défilement
 * est « bloqué » : la molette, le doigt ou les flèches font avancer l'histoire.
 * Une seule grande planche où toutes les scènes sont posées ; une « caméra » glisse de l'une à l'autre (en
 * reculant un peu entre deux, comme un dézoom), un curseur se déplace et clique, le schéma se dessine, puis les
 * vrais écrans de l'appli glissent en place. À gauche, le texte du chapitre change en douceur.
 *   0 → 1 : l'accueil s'efface, la planche arrive de loin ;
 *   1 → 7 : les 6 chapitres ;
 *   au bout : on continue à faire défiler → la page reprend normalement.
 * `host` : la place de « comment ça marche » dans la page (ancre #how) ; `landing` : ce qui s'efface (premier écran).
 */
export function mountStory(host: HTMLElement, landing: HTMLElement[], parts: { els: HTMLElement[]; lift?: boolean }[] = []) {
  const n = STEPS.length
  const END = n + 1
  const root = document.documentElement

  // le menu du haut reste affiché tout du long (une cale garde sa place dans l'accueil)
  const nav = document.querySelector<HTMLElement>('.page > .nav')
  if (nav) {
    const space = document.createElement('div')
    space.className = 'nav-space'
    space.setAttribute('aria-hidden', 'true')
    const fit = () => {
      const h = nav.getBoundingClientRect().height
      space.style.height = `${h}px`
      root.style.setProperty('--nav-h', `${h}px`)
    }
    fit()
    nav.before(space)
    root.classList.add('nav-pin')
    addEventListener('resize', fit)
  }

  const ov = document.createElement('section')
  ov.className = 'story'
  ov.setAttribute('aria-label', '看懂探界')
  ov.innerHTML = `
    <div class="story-left">
      <header class="story-head">
        <p class="story-kicker">刘看山 · 你的 AI 出海顾问</p>
        <h2 class="story-title">读懂知乎上的真实讨论，告诉你<span class="highlight">卖到哪、怎么卖</span>。</h2>
      </header>
      <div class="story-main">
      <div class="story-copies">
        ${STEPS.map(
          (s, i) => `
        <article class="story-copy" data-i="${i}">
          <p class="story-label">${s.label}</p>
          <h3>${s.take}</h3>
          <p class="story-sub">${s.sub}</p>
          ${s.more ?? ''}
          <div class="story-chat">
            <p class="story-me"><i>你</i><span>${s.you}</span></p>
            <p class="story-liu">${LIU}<span>${s.liu}</span></p>
          </div>
        </article>`,
        ).join('')}
      </div>
      </div>
    </div>
    <div class="story-win">
      <div class="story-view">
        <div class="story-board">
          ${STEPS.map((s, i) => `<section class="story-scene${s.scene.includes('story-start') ? ' is-cards' : ''}" data-i="${i}" style="left:${SPOT[i][0]}px;top:${SPOT[i][1]}px;--p:0">${s.scene}</section>`).join('')}
        </div>
        <svg class="story-cursor" viewBox="0 0 28 28" aria-hidden="true"><path d="M5 3l17 9.5-7.4 1.8L11 21z" /></svg>
        <span class="story-click" aria-hidden="true"></span>
      </div>
      <p class="story-cap"><b></b><span></span></p>
    </div>
    <div class="story-foot">
      <button type="button" class="story-next"><span class="story-mouse" aria-hidden="true"></span><span class="is-mid"><b>滚动向下</b><small>或点这里，看下一步</small></span><span class="is-last"><b>继续向下</b><small>看看背后的引擎</small></span></button>
    </div>
    <button type="button" class="story-skip">跳过介绍</button>`
  document.body.append(ov)
  // « 怎么用 » : le bouton ouvre la vidéo de présentation (74 s), dans le même lecteur que l'accueil
  const play = ov.querySelector<HTMLElement>('.story-play')
  if (play) mountIntroVideo(play)

  // la ligne de progression sous le menu (comme une page qui charge : pleine = l'histoire est finie)
  const prog = document.createElement('div')
  prog.className = 'story-progress'
  prog.setAttribute('aria-hidden', 'true')
  document.body.append(prog)

  const copies = [...ov.querySelectorAll<HTMLElement>('.story-copy')]
  const scenes = [...ov.querySelectorAll<HTMLElement>('.story-scene')]
  const view = ov.querySelector<HTMLElement>('.story-view')!
  const board = ov.querySelector<HTMLElement>('.story-board')!
  const cursor = ov.querySelector<SVGElement>('.story-cursor')!
  const ring = ov.querySelector<HTMLElement>('.story-click')!
  const capB = ov.querySelector<HTMLElement>('.story-cap b')!
  const capS = ov.querySelector<HTMLElement>('.story-cap span')!
  const still = window.matchMedia('(prefers-reduced-motion: reduce)')
  const stops = STOPS(n)
  const phone = window.matchMedia('(max-width: 900px)')

  let vw = 0
  let vh = 0
  new ResizeObserver(() => {
    vw = view.clientWidth
    vh = view.clientHeight
    apply(pos)
  }).observe(view)

  /** le haut et le bas des écrans de l'appli d'une scène (en pixels de la planche) ; toute la scène s'il n'y en a pas */
  const shotsBox: ([number, number] | undefined)[] = []
  function shotsY(i: number): [number, number] {
    const shots = [...scenes[i].querySelectorAll<HTMLElement>('.story-shot')]
    if (!shots.length || !shots[0].offsetHeight) return [0, SH]
    return (shotsBox[i] ??= [Math.min(...shots.map((f) => f.offsetTop)) - 10, Math.max(...shots.map((f) => f.offsetTop + f.offsetHeight)) + 10])
  }

  /**
   * Le cadre de la caméra dans la scène `i`, à l'instant `h` du chapitre (0 → 1). Sur un écran large, toute la
   * scène ; sur un écran en hauteur (téléphone), d'abord le schéma, puis la caméra glisse vers les écrans de l'appli.
   */
  /**
   * Téléphone : la bande libre de la fenêtre pour la scène `i` (en pixels de la fenêtre) : sous le texte du chapitre
   * (la fenêtre passe derrière lui, story.css) et au-dessus de la conversation. Toute la hauteur libre sert.
   */
  function band(i: number) {
    const vr = view.getBoundingClientRect()
    const k = vr.height ? vh / vr.height : 1
    const copy = copies[i]
    // le bas du texte (titre, phrase, et le bouton vidéo s'il y en a un), pas la conversation
    const parts = copy ? [...copy.children].filter((e) => !e.classList.contains('story-chat')) : []
    const bottom = parts.length ? Math.max(...parts.map((e) => e.getBoundingClientRect().bottom)) : 0
    const top = parts.length ? Math.max(0, (bottom - vr.top) * k + 16) : vh * 0.08
    const chat = copy?.querySelector<HTMLElement>('.story-chat')
    const low = chat ? Math.max(0, (vr.bottom - chat.getBoundingClientRect().top) * k + 10) : Math.min(120, vh * 0.22)
    return { top, low }
  }

  function frameOf(i: number, h: number) {
    const r = FOCUS[i]
    // téléphone : les scènes en cartes (适合谁, 怎么用) passent en colonne (story.css) ; la caméra cadre la colonne
    // entière, à sa vraie hauteur, au-dessus de la conversation : tout l'écran sert, rien n'est coupé
    if (phone.matches && scenes[i].classList.contains('is-cards')) {
      const w = scenes[i].offsetWidth
      const hh = scenes[i].offsetHeight
      // entre le texte du chapitre (en haut) et la conversation (en bas)
      const { top, low } = band(i)
      const sc = Math.min(vw / (w + 24), (vh - low - top) / (hh + 12))
      const y = top + (vh - low - top) / 2
      return { cx: SPOT[i][0] + w / 2, cy: SPOT[i][1] + hh / 2 - (y - vh / 2) / sc, s: sc }
    }
    // les 5 étapes de « 怎么用 » : sur ordinateur, toujours toutes ensemble (même dans une fenêtre étroite)
    const tall = vw < vh * 1.15 && STEPS[i].label !== '怎么用'
    let x0: number
    let x1: number
    let y0 = 0
    let y1 = SH
    if (!tall || r.length < 2) {
      x0 = Math.min(...r.map((k) => k[0]))
      x1 = Math.max(...r.map((k) => k[1]))
    } else {
      const t = ease(clamp((h - 0.6) / 0.25))
      x0 = r[0][0] + (r[1][0] - r[0][0]) * t
      x1 = r[0][1] + (r[1][1] - r[0][1]) * t
      // et en hauteur : la caméra se resserre sur les écrans de l'appli (plus de bande vide au-dessus d'eux)
      const [s0, s1] = shotsY(i)
      y0 = s0 * t
      y1 = SH + (s1 - SH) * t
    }
    const w = x1 - x0
    const hh = y1 - y0
    // téléphone : la scène remplit la bande libre entre le texte du chapitre et la conversation
    if (phone.matches) {
      const { top, low } = band(i)
      const free = Math.max(80, vh - top - low)
      const sc = Math.min(vw / (w + 24), free / (hh + 16))
      const y = top + free / 2
      return { cx: SPOT[i][0] + (x0 + x1) / 2, cy: SPOT[i][1] + (y0 + y1) / 2 - (y - vh / 2) / sc, s: sc }
    }
    const low = tall ? Math.min(120, vh * 0.22) : 0
    const sc = Math.min(vw / (w + 40), (vh - low) / (hh + 40))
    return { cx: SPOT[i][0] + (x0 + x1) / 2, cy: SPOT[i][1] + (y0 + y1) / 2 + low / 2 / sc, s: sc }
  }

  /** où on en est (0 : accueil … END : fin de l'histoire) ; `pos` suit `target` en douceur */
  let target = 0
  let pos = 0
  let locked = false
  /** ce qu'on a encore fait défiler une fois au bout (pour ne pas relâcher sur un simple reste d'élan) */
  let push = 0
  let raf = 0
  let shown = -1
  /** les petits sons : seulement quand l'histoire avance sous le doigt / la molette (pas aux sauts du code) */
  let moving = false
  /** le dernier cran entendu (12 crans par chapitre, comme une molette crantée) et quand */
  let lastNotch = -1
  let notchAt = 0

  // le fond du menu n'apparaît qu'une fois l'histoire à moitié là (pas au premier petit coup de molette)
  const solid = () => root.classList.toggle('nav-solid', (locked && pos > 0.5) || window.scrollY > 8)

  /** dans un chapitre : 0 → 0,15 la caméra arrive, 0,15 → 0,88 on reste (clic, dessin, écrans), puis on repart */
  const HOLD_A = 0.15
  const HOLD_B = 0.88

  function camera(v: number) {
    if (v <= 1 + HOLD_A) {
      // l'arrivée : la planche vient de loin, puis la caméra se pose sur la première scène
      const t = ease(clamp((v - 0.2) / (0.95 + HOLD_A - 0.2)))
      const f = frameOf(0, 0)
      return { cx: f.cx + (1 - t) * 900, cy: f.cy + (1 - t) * 500, s: f.s * (0.42 + 0.58 * t) }
    }
    const c = v - 1
    const i = Math.min(n - 1, Math.floor(c))
    const q = c - i
    if (q < HOLD_A && i > 0) return travel(i - 1, i, (q + 1 - HOLD_B) / (1 - HOLD_B + HOLD_A))
    if (q > HOLD_B && i < n - 1) return travel(i, i + 1, (q - HOLD_B) / (1 - HOLD_B + HOLD_A))
    // pendant le chapitre : un très léger rapprochement
    const h = clamp((q - HOLD_A) / (HOLD_B - HOLD_A))
    const f = frameOf(i, h)
    return { ...f, s: f.s * (1 + 0.04 * h) }
  }
  function travel(a: number, b: number, u: number) {
    const t = ease(clamp(u))
    const A = frameOf(a, 1)
    const B = frameOf(b, 0)
    // on recule au milieu du trajet (on voit les scènes voisines), puis on se rapproche
    const dip = Math.sin(Math.PI * t)
    const s = A.s * 1.04 + (B.s - A.s * 1.04) * t
    return { cx: A.cx + (B.cx - A.cx) * t, cy: A.cy + (B.cy - A.cy) * t, s: s * (1 - 0.42 * dip) }
  }

  /** le chapitre « courant » (celui dont on lit le texte) et sa progression */
  function chapter(v: number) {
    const c = v - 1
    if (c < 0) return { i: 0, q: 0 }
    if (c >= n) return { i: n - 1, q: 1 }
    const i = Math.floor(c)
    const q = c - i
    // le texte change au milieu du trajet de la caméra
    if (q > HOLD_B + (1 - HOLD_B + HOLD_A) / 2 && i < n - 1) return { i: i + 1, q: 0 }
    return { i, q }
  }

  const rest = landing.filter((el) => !parts.some((g) => g.els.includes(el)))
  /** l'accueil qui part, morceau par morceau (chacun monte un peu et se floute) ; tout revient en remontant */
  function leave(f: number) {
    parts.forEach((g, k) => {
      // départ vif (ease-out) et serré : tout l'accueil est parti à mi-chemin, sans temps mort au début
      const t = 1 - (1 - clamp((f - k * 0.04) / 0.22)) ** 3
      for (const el of g.els) {
        if (t <= 0) {
          el.style.removeProperty('opacity')
          el.style.removeProperty('filter')
          if (g.lift) el.style.removeProperty('translate')
          continue
        }
        // « important » : passe devant les animations d'entrée de l'accueil
        el.style.setProperty('opacity', (1 - t).toFixed(3), 'important')
        el.style.setProperty('filter', `blur(${(t * 7).toFixed(2)}px)`, 'important')
        if (g.lift) el.style.setProperty('translate', `0 ${(-t * 34).toFixed(1)}px`, 'important')
      }
    })
    // ce qui reste (les grands blocs) s'efface à la toute fin
    for (const el of rest) {
      el.style.opacity = String(parts.length ? clamp(1 - (f - 0.45) * 2.5) : clamp(1 - f * 1.8))
      el.style.translate = parts.length ? '' : `0 ${-f * 60}px`
    }
  }

  function apply(v: number) {
    const f = clamp(v)
    leave(f)
    ov.style.setProperty('--in', String(f))
    ov.classList.toggle('is-in', f > 0.04)
    ov.classList.toggle('is-end', v > END - 0.05)
    prog.style.setProperty('--prog', clamp((v - 0.5) / (END - 0.5)).toFixed(4))
    prog.classList.toggle('is-on', f > 0.5)
    solid()
    if (!vw) return

    const cam = camera(v)
    board.style.transform = `translate(${vw / 2 - cam.cx * cam.s}px, ${vh / 2 - cam.cy * cam.s}px) scale(${cam.s})`

    // chaque scène : le schéma se dessine (--p) une fois le clic fait
    const c = v - 1
    scenes.forEach((el, i) => {
      const q = c < i ? 0 : c >= i + 1 ? 1 : c - i
      el.style.setProperty('--p', clamp((q - 0.22) / 0.56).toFixed(4))
    })

    const { i, q } = chapter(v)
    // téléphone : le haut de la fenêtre s'efface sous le texte du chapitre (story.css, --top)
    if (phone.matches) view.style.setProperty('--top', `${Math.round(band(i).top - 8)}px`)
    // le défilement fait tourner un engrenage feutré : un « toum » grave et doux à chaque cran (jamais plus de ~16 par seconde)
    const tooth = Math.floor(v * 12)
    if (tooth !== lastNotch) {
      const now = performance.now()
      if (moving && lastNotch >= 0 && now - notchAt > 60 && soundReady()) {
        tok(0.94 + Math.random() * 0.12, 0.00175)
        notchAt = now
      }
      lastNotch = tooth
    }
    if (i !== shown) {
      shown = i
      copies.forEach((el, k) => el.classList.toggle('is-on', k === i))
      capB.textContent = STEPS[i].name
      capS.textContent = STEPS[i].what
    }

    // le curseur : du clic précédent au suivant pendant le trajet, puis il clique
    const lc = clamp(c, 0, n - 0.0001)
    const ci = Math.floor(lc)
    const cq = lc - ci
    const pt = (k: number): [number, number] => {
      // téléphone, scène en cartes : le curseur va sur la première carte de la colonne
      const first = phone.matches && scenes[k].classList.contains('is-cards') ? scenes[k].querySelector<HTMLElement>('.story-entry') : null
      if (first) return [SPOT[k][0] + first.offsetLeft + first.offsetWidth * 0.62, SPOT[k][1] + first.offsetTop + first.offsetHeight * 0.55]
      return [SPOT[k][0] + STEPS[k].click[0], SPOT[k][1] + STEPS[k].click[1]]
    }
    let [bx, by] = pt(ci)
    if (cq > HOLD_B && ci < n - 1) {
      const t = ease((cq - HOLD_B) / (1 - HOLD_B))
      const [nx, ny] = pt(ci + 1)
      bx += (nx - bx) * t
      by += (ny - by) * t
    } else if (cq < 0.18) {
      // juste arrivé : il glisse les derniers pixels jusqu'au bouton
      const t = ease(cq / 0.18)
      by += (1 - t) * 40
      bx += (1 - t) * 30
    }
    const sx = vw / 2 + (bx - cam.cx) * cam.s
    const sy = vh / 2 + (by - cam.cy) * cam.s
    cursor.style.translate = `${sx}px ${sy}px`
    ring.style.translate = `${sx}px ${sy}px`
    const press = v > 1 && cq > 0.18 && cq < 0.3
    cursor.classList.toggle('is-press', press)
    ring.classList.toggle('is-on', press)
    cursor.classList.toggle('is-hidden', v < 0.6)
    ov.style.setProperty('--q', q.toFixed(3))
  }
  function frame() {
    raf = 0
    moving = locked
    pos = still.matches ? target : pos + (target - pos) * 0.12
    if (Math.abs(target - pos) < 0.0008) pos = target
    apply(pos)
    moving = false
    if (pos !== target) raf = requestAnimationFrame(frame)
  }
  const kick = () => {
    if (!raf) raf = requestAnimationFrame(frame)
  }

  /** où reprend la page après l'histoire (le haut de la partie suivante, sous le menu) */
  const resumeY = () => {
    const next = host.nextElementSibling as HTMLElement | null
    const navH = nav?.getBoundingClientRect().height ?? 0
    // un peu d'air au-dessus du titre de la partie suivante
    return Math.max(0, (next ?? host).getBoundingClientRect().top + window.scrollY - navH - 28)
  }

  /** l'histoire prend la main (page tout en haut, défilement bloqué) */
  function lock(at: number) {
    locked = true
    lift(0)
    root.classList.add('story-lock')
    window.scrollTo({ top: 0, behavior: 'instant' })
    ov.classList.remove('is-out')
    target = pos = at
    apply(pos)
  }
  /** fin de l'histoire : la page reprend, juste après (la partie suivante en haut de l'écran) */
  function release() {
    locked = false
    lift(0)
    root.classList.remove('story-lock')
    ov.classList.add('is-out')
    leave(1)
    window.scrollTo({ top: resumeY(), behavior: 'instant' })
    solid()
  }
  /** au bout : ce qu'on pousse encore fait déjà remonter l'histoire un peu (on sent que la suite arrive) */
  function lift(p: number) {
    push = Math.max(0, p)
    ov.style.setProperty('--lift', clamp(push / 220).toFixed(3))
  }
  /** aller à l'arrêt suivant (ou précédent) */
  function hop(dir: 1 | -1) {
    if (dir > 0 && target >= END - 0.001) return release()
    const next = dir > 0 ? stops.find((t) => t > target + 0.02) : [...stops].reverse().find((t) => t < target - 0.02)
    target = next ?? (dir > 0 ? END : 0)
    kick()
  }

  /**
   * Entre l'accueil (0) et le début de l'histoire (1), l'accueil est déjà effacé alors que l'histoire n'est pas
   * encore là : l'écran serait presque blanc. Si la molette ou le doigt s'arrête dans cette zone, on finit le
   * geste tout seul : vers l'histoire si on descendait (assez loin), sinon retour à l'accueil.
   */
  let settleT = 0
  let touching = false
  let lastD = 0
  function settleSoon(d: number) {
    lastD = d
    clearTimeout(settleT)
    settleT = window.setTimeout(() => {
      if (!locked || touching || target <= 0 || target >= 1) return
      target = d > 0 && target >= 0.1 ? 1 : 0
      kick()
    }, 180)
  }

  /** avancer (ou reculer) de `d` pixels de défilement */
  function move(d: number) {
    if (locked) {
      if (target >= END && d > 0) {
        lift(push + d)
        if (push > 220) release()
        return
      }
      lift(0)
      // un chapitre ≈ 1000 px de molette
      target = clamp(target + d / 1000, 0, END)
      kick()
      settleSoon(d)
      return
    }
    // dans la suite de la page, tout en haut, on remonte : on revient dans l'histoire (à la fin)
    if (d < 0 && window.scrollY <= resumeY() + 8) lock(END)
  }

  const typing = (t: EventTarget | null) => t instanceof HTMLElement && !!t.closest('input, textarea, select, [contenteditable]')
  const inside = (t: EventTarget | null) => t instanceof HTMLElement && !!t.closest('.zg, dialog, [role="dialog"], .resume')

  addEventListener(
    'wheel',
    (e) => {
      if (e.ctrlKey || inside(e.target)) return
      const d = e.deltaY * (e.deltaMode === 1 ? 40 : e.deltaMode === 2 ? innerHeight : 1)
      if (locked || (d < 0 && window.scrollY <= resumeY() + 8)) {
        e.preventDefault()
        move(d)
      }
    },
    { passive: false },
  )
  let ty: number | null = null
  addEventListener(
    'touchstart',
    (e) => {
      ty = e.touches[0]?.clientY ?? null
      touching = true
    },
    { passive: true },
  )
  // doigt levé : on termine le geste s'il s'est arrêté entre l'accueil et l'histoire
  const lifted = () => {
    touching = false
    if (locked && target > 0 && target < 1) settleSoon(lastD)
  }
  addEventListener('touchend', lifted, { passive: true })
  addEventListener('touchcancel', lifted, { passive: true })
  addEventListener(
    'touchmove',
    (e) => {
      const y = e.touches[0]?.clientY
      if (ty === null || y === undefined || inside(e.target)) return
      const d = (ty - y) * 2.4
      ty = y
      if (locked || (d < 0 && window.scrollY <= resumeY() + 8)) {
        e.preventDefault()
        move(d)
      }
    },
    { passive: false },
  )
  addEventListener('keydown', (e) => {
    if (!locked || typing(e.target) || e.metaKey || e.ctrlKey || e.altKey) return
    const down = ['ArrowDown', 'PageDown', ' ', 'Spacebar'].includes(e.key)
    const up = ['ArrowUp', 'PageUp'].includes(e.key)
    if (!down && !up) return
    e.preventDefault()
    hop(down ? 1 : -1)
  })
  ov.querySelector('.story-next')!.addEventListener('click', () => hop(1))
  ov.querySelector('.story-skip')!.addEventListener('click', () => {
    if (locked) release()
  })
  // barre de défilement tirée à la main au-dessus de la suite : retour dans l'histoire
  addEventListener(
    'scroll',
    () => {
      if (!locked && window.scrollY < resumeY() - 40) lock(END)
      solid()
    },
    { passive: true },
  )

  // liens du menu : « 怎么用 » (#how) et « 适合谁 » (#start) ouvrent l'histoire ; les autres parties relâchent et y vont
  document.addEventListener('click', (e) => {
    const a = (e.target as HTMLElement).closest<HTMLAnchorElement>('a[href^="#"]')
    if (!a) return
    const id = a.getAttribute('href')!.slice(1)
    if (!id) return
    e.preventDefault()
    // « 怎么用 » (#how) : l'histoire, au chapitre « 三步走 », fini ; « 适合谁 » (#start) : au chapitre « 三种人，三种开始 »
    if (id === host.id || id === 'start') {
      if (!locked) lock(0)
      target = id === 'start' ? stops[1] : stops[2]
      kick()
      return
    }
    const el = document.getElementById(id)
    if (!el) return
    if (locked) release()
    const navH = nav?.getBoundingClientRect().height ?? 0
    window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - navH, behavior: 'smooth' })
  })

  // arrivée : en haut de page → l'histoire prend la main ; déjà plus bas (retour en arrière, lien #…) → page normale
  if (window.scrollY < 10 && !location.hash) lock(0)
  else ov.classList.add('is-out')
  solid()
}
