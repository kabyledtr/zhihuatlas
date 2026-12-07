// Le cours vidéo d'un marché : chapitres → scènes (une scène = un tableau). Pour chaque scène :
// ce que le personnage dit (phrase par phrase) et ce qu'il montre au tableau. Les mêmes données
// remplissent les pages du studio (une page par chapitre, avec les « captures » de ses scènes).
//
// POUR L'INSTANT : contenu de test, tiré au hasard (mais toujours le même pour une même entreprise
// et un même marché). Plus tard, ce sera le travail de l'IA (Flo pour le serveur, Soso pour l'IA) :
// il suffira qu'une route renvoie un objet `Lesson` et de remplacer `loadLesson` en bas du fichier.
// L'IA devra trier : ne garder que ce qui aide vraiment l'entreprise à décider.

import type { Market } from './markets'

export type Visual =
  /** colonnes (ex. taille du marché par année) ; `highlight` = colonne mise en avant */
  | { kind: 'bars'; title: string; unit: string; labels: string[]; values: number[]; highlight: number; badge: string }
  /** barres horizontales (ex. critères d'achat, prix des concurrents) ; `mine` = l'entreprise */
  | { kind: 'hbars'; title: string; unit: string; items: { label: string; value: number; mine?: boolean }[] }
  /** conseils numérotés */
  | { kind: 'list'; title: string; items: { title: string; text: string }[] }
  /** gros chiffres */
  | { kind: 'stats'; items: { label: string; value: string; note: string }[] }
  /** profils de clients */
  | { kind: 'personas'; items: Persona[] }
  /** « 知乎说 vs 当地实际 » : ce que dit Zhihu, ce qu'on voit sur place, et le verdict */
  | {
      kind: 'versus'
      zhihu: string
      author: string | null
      place: string
      local: string
      verdict: 'yes' | 'half' | 'no' | 'unknown'
      verdictLabel: string
      /** la phrase exacte du 答主 sur Zhihu */
      zhihuQuote?: string | null
      /** la phrase d'un vrai client du marché (traduite), sa langue d'origine et où elle a été écrite */
      localQuote?: string | null
      localOriginal?: string | null
      localWhere?: string | null
      /** « 15% 的当地网友提到（6/39 位） » et le pourcentage seul, pour la jauge */
      share?: string | null
      sharePct?: number | null
    }
  /** l'article étudié : photo, nom exact, prix, caractéristiques (scène « 今天的主角 ») */
  | { kind: 'product'; name: string; image: string | null; price: string | null; category: string; specs: string[] }
  /** fin du cours : les 答主 à suivre et la question prête à poster sur Zhihu */
  | { kind: 'zhihu'; experts: ZhihuExpert[]; question: string }

export interface Persona {
  name: string
  /** part des acheteurs (%) */
  share: number
  age: string
  /** budget habituel pour ce type de produit */
  budget: string
  /** où et quand ils achètent */
  habits: string[]
  /** comment ils choisissent */
  behaviors: string[]
  /** ce qui les fait acheter */
  triggers: string[]
}

export interface Quote {
  user: string
  text: string
  votes: number
  /** lien vers la discussion d'origine (réponse Zhihu, fil Reddit…) */
  url?: string
}

/** un 答主 de Zhihu à suivre */
export interface ZhihuExpert {
  name: string
  votes: number
  title: string
  url: string
}

export interface Scene {
  title: string
  /** ce que le personnage dit, phrase par phrase (une phrase = un sous-titre) */
  lines: string[]
  visual: Visual
  /** petite note à droite du tableau */
  note: string
  /** points détaillés, pour la page du studio */
  points: string[]
}

export interface Chapter {
  id: 'zhihu' | 'overview' | 'consumers' | 'product' | 'pricing' | 'channels'
  title: string
  /** phrase sous le titre, au tableau */
  sub: string
  scenes: Scene[]
  kpis: { label: string; value: string; delta?: string }[]
  quotes: Quote[]
  /** profils de clients (chapitre « consommateurs ») */
  personas?: Persona[]
}

/**
 * Preuve d'un chiffre (serveur) : les avis exacts comptés pour un thème (« 29 位网友提到耐用性 » → ces 29 avis).
 * Clé dans `Lesson.proofs` : le libellé tel qu'il s'affiche (barres « hbars », titres de « list »).
 */
export interface Proof {
  label: string
  /** personnes qui en parlent, sur `of` personnes de l'échantillon (soit `percent` %) */
  authors: number
  of: number
  percent: number
  /** part des avis négatifs (null : trop peu d'avis) */
  negative: number | null
  posts: { author: string | null; where: string; url: string | null; sentiment: 'positive' | 'negative' | 'neutral' | 'mixed'; detail: string | null; text: string }[]
}

/** « 出海须知 » : règles du marché trouvées dans des sources officielles (PAS la voix des consommateurs) */
export interface Rule {
  topic: string
  text: string
  action: string
  sources: { title: string; url: string }[]
}

/** « 出海基础包 » d'un marché (ai/basics/<market>.json, écrit une fois et relu) : le b.a.-ba du commerce là-bas */
export interface CountryBasics {
  market: string
  place: string
  updated: string
  intro: string
  platforms: { name: string; why: string; url: string | null }[]
  payments: { title: string; text: string }[]
  shipping: { title: string; text: string }[]
  rules: { title: string; text: string; must: boolean; url: string | null }[]
  habits: { title: string; text: string }[]
  /** les étapes classiques, dans l'ordre */
  steps: { title: string; text: string }[]
}

export interface Lesson {
  /** version publique : cours sans le moteur (pas de proofs ni de rules) */
  lite?: boolean
  /** version publique : le cours vient du « 出海基础包 » du pays (aucun appel à Claude) */
  basics?: CountryBasics | null
  market: string
  /** nom du lieu tel qu'on le dit (法国, 上海…) */
  place: string
  company: string
  title: string
  /** monument dessiné dans le coin du tableau (web/public/landmarks/<id>.webp) */
  landmark: string
  chapters: Chapter[]
  /** renvoi vers Zhihu (serveur) : 答主 à suivre, question à publier, croyances confrontées */
  zhihu?: {
    experts: ZhihuExpert[]
    question: string
    beliefs: { claim: string; verdict: string; reason: string; quote: string | null; author: string | null; votes: number; url: string | null }[]
  } | null
  /** preuves des chiffres, par libellé de thème */
  proofs?: Record<string, Proof>
  /** « 出海须知 » avec leurs sources */
  rules?: Rule[]
  /** l'article étudié (serveur) : montré en photo au tableau */
  item?: { name: string; image: string | null; price: string | null } | null
  /** contenu d'exemple (pas de cours fabriqué) : les chiffres ne sont pas réels */
  demo?: boolean
}

/**
 * Le serveur écrit « 知乎说 vs 当地实际 » et « 回到知乎继续聊 » comme de simples listes : on en fait
 * une carte versus et une fin « retour vers Zhihu » (答主 à suivre, question à poster).
 */
export function prepareLesson(l: Lesson): Lesson {
  for (const c of l.chapters)
    for (const sc of c.scenes) {
      const v = sc.visual
      if (v.kind !== 'list') continue
      if (sc.title === '知乎说 vs 当地实际' && v.items.length >= 2) {
        const mark = sc.note.trim().charAt(0)
        const verdict = mark === '✓' ? 'yes' : mark === '≈' ? 'half' : mark === '✗' ? 'no' : 'unknown'
        const author = sc.lines[0]?.match(/答主「([^」]+)」/)?.[1] ?? null
        const find = (start: string) => v.items.find((x) => x.title.startsWith(start))
        const quote = find('当地网友原话')
        const share = find('当地提到比例')?.text ?? null
        const pct = share?.match(/^(\d+(?:\.\d+)?)%/)?.[1]
        sc.visual = {
          kind: 'versus',
          zhihu: v.items[0].text,
          author,
          place: l.place,
          local: v.items[1].text.replace(/^[^。]{1,8}。/, ''),
          verdict,
          verdictLabel: sc.note.replace(/^[✓≈✗?]\s*/, ''),
          zhihuQuote: find('知乎原话')?.text ?? null,
          localQuote: quote?.text ?? null,
          localOriginal: find('当地网友原文')?.text ?? null,
          localWhere: quote?.title.split('·')[1] ?? null,
          share,
          sharePct: pct ? Number(pct) : null,
        }
      } else if (sc.title === '回到知乎继续聊' && l.zhihu) {
        sc.visual = { kind: 'zhihu', experts: l.zhihu.experts, question: l.zhihu.question }
      }
    }
  return l
}

/* ---------- hasard reproductible ---------- */

function seeded(text: string) {
  let h = 1779033703
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 3432918353)
  let a = h >>> 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const CURRENCY: Record<string, { size: string; price: string; sym: string; rate: number }> = {
  us: { size: '亿美元', price: '美元', sym: '$', rate: 1 },
  fr: { size: '亿欧元', price: '欧元', sym: '€', rate: 0.92 },
  de: { size: '亿欧元', price: '欧元', sym: '€', rate: 0.92 },
  gb: { size: '亿英镑', price: '英镑', sym: '£', rate: 0.79 },
  in: { size: '亿美元', price: '美元', sym: '$', rate: 1 },
  cn: { size: '亿元', price: '元', sym: '¥', rate: 7.2 },
}

const USERS = ['旅法设计师小周', '跨境电商老王', '在德留学的Lily', '品牌策划阿哲', '伦敦买手Mia', '深圳硬件人', '消费研究员K', '海外仓运营大鹏', '纽约产品经理', '孟买创业者Ravi', '上海白领Coco', '杭州电商运营']

/** contenu de test pour `m` et l'entreprise `company` */
export function mockLesson(m: Market, company: string): Lesson {
  const r = seeded(`${m.id}|${company}`)
  const pick = <T,>(arr: T[]) => arr[Math.floor(r() * arr.length)]
  const shuffle = <T,>(arr: T[]) => [...arr].sort(() => r() - 0.5)
  const n = (min: number, max: number, d = 0) => Number((min + r() * (max - min)).toFixed(d))
  const quotes = (texts: string[]): Quote[] => texts.map((text) => ({ user: pick(USERS), text, votes: n(120, 4800) }))

  const cur = CURRENCY[m.home ? 'cn' : m.id] ?? CURRENCY.us
  const place = m.name
  const brand = company || '你的品牌'
  const money = (v: number) => `${cur.sym}${Math.round(v * cur.rate)}`

  /* 1. vue d'ensemble */
  const v0 = n(18, 60)
  const growth = n(3.5, 11, 1)
  const sizes = [0, 1, 2, 3, 4].map((i) => Math.round(v0 * (1 + growth / 100) ** i * (0.96 + r() * 0.08)))
  const online = n(32, 61)
  const drivers = shuffle([
    { title: '线上渗透加快', text: `线上购买占比已到 ${online}%，每年还在提升。` },
    { title: '年轻人接棒', text: '25–34 岁人群成为增长主力，愿意尝试新品牌。' },
    { title: '重视可持续', text: '环保材料和可回收包装成为加分项。' },
    { title: '礼品场景多', text: '节日和送礼带动了中高端产品的销量。' },
  ]).slice(0, 3)

  /* 2. consommateurs */
  const PERSONAS = m.home
    ? [
        { name: '都市白领', age: '26–35 岁', habits: ['工作日晚上刷手机下单', '常逛小红书和天猫'], behaviors: ['先看测评再买', '重视颜值和口碑'], triggers: ['朋友推荐', '限时优惠'] },
        { name: '精致宝妈', age: '30–40 岁', habits: ['周末集中采购', '习惯在京东囤货'], behaviors: ['在意安全和材质', '复购率高'], triggers: ['权威认证', '真实用户评价'] },
        { name: 'Z 世代学生', age: '18–24 岁', habits: ['刷抖音直播间下单', '喜欢联名款'], behaviors: ['冲动消费多', '爱分享晒单'], triggers: ['新奇设计', '达人种草'] },
      ]
    : [
        { name: '城市年轻职场人', age: '25–34 岁', habits: ['手机下单为主', '通勤时浏览社交媒体'], behaviors: ['先看评价和评分', '愿意为设计付溢价'], triggers: ['社交媒体种草', '免运费'] },
        { name: '注重品质的家庭', age: '35–50 岁', habits: ['周末集中购物', '常去大型零售商'], behaviors: ['看重耐用和售后', '忠诚度高'], triggers: ['质保承诺', '本地口碑'] },
        { name: '环保意识买家', age: '22–40 岁', habits: ['关注品牌官网和独立店', '会比较材料信息'], behaviors: ['会查品牌背景', '拒绝过度包装'], triggers: ['环保认证', '品牌故事'] },
      ]
  const shares = [n(34, 46), n(24, 32)]
  shares.push(100 - shares[0] - shares[1])
  const personas: Persona[] = PERSONAS.map((p, i) => {
    const lo = n(15, 40) * (i === 1 ? 1.5 : 1)
    return { ...p, share: shares[i], budget: `${money(lo)}–${money(lo * n(2, 3, 1))}` }
  })
  const factors = shuffle(['品质和耐用', '设计感', '性价比', '环保材料', '品牌故事', '售后服务', '配送速度']).slice(0, 5)
  const factorVals = factors.map(() => n(28, 82)).sort((a, b) => b - a)
  const payMore = n(41, 68)
  const mobile = n(58, 81)
  const research = n(3, 9)

  /* 3. produit */
  const productTips = shuffle([
    { title: '包装本地化', text: `用${place}本地语言写清卖点，包装简洁有质感。` },
    { title: '突出材料', text: '在详情页讲清材料和工艺，这是被问得最多的问题。' },
    { title: '做一款入门款', text: '用价格更低的入门款吸引第一次购买的客户。' },
    { title: '认证先行', text: '提前准备当地需要的安全和环保认证。' },
    { title: '礼盒装', text: '节日礼盒的转化率明显更高，适合送礼场景。' },
  ])
  const tops = productTips.slice(0, 3)

  /* 4. prix */
  const lo = Math.round(n(15, 40) * cur.rate)
  const hi = Math.round(lo * n(2.2, 3.4, 1))
  const mine = Math.round(((lo + hi) / 2) * n(0.9, 1.1, 2))
  const prices: { label: string; value: number; mine?: boolean }[] = shuffle(['平价品牌 A', '本土品牌 B', '国际品牌 C', '设计师品牌 D']).map((label, i) => ({ label, value: Math.round(lo + ((hi - lo) * (i + 0.3)) / 3.6) }))
  prices.push({ label: brand, value: mine, mine: true })
  prices.sort((a, b) => a.value - b.value)
  const margin = n(38, 62)

  /* 5. canaux */
  const channels = shuffle(m.home ? ['天猫', '抖音', '小红书', '京东', '线下门店'] : ['亚马逊', '独立站', 'TikTok Shop', '线下零售', '当地电商平台'])
  const chanVals = channels.map(() => n(8, 40)).sort((a, b) => b - a)
  const total = chanVals.reduce((a, b) => a + b, 0)
  const chanPct = chanVals.map((v) => Math.round((v / total) * 100))

  const chapters: Chapter[] = [
    {
      id: 'overview',
      title: '市场概况',
      sub: `先从整体上了解${place}市场的规模与增长趋势。`,
      scenes: [
        {
          title: '市场规模',
          lines: [`大家好，我是刘看山，今天带你快速看懂${place}市场。`, `过去五年，这个市场从${sizes[0]}${cur.size}涨到了${sizes[4]}${cur.size}，年均增长约百分之${growth}。`],
          visual: { kind: 'bars', title: `市场规模（${cur.size}）`, unit: cur.size, labels: ['2021', '2022', '2023', '2024', '2025'], values: sizes, highlight: 4, badge: `年均增长 +${growth}%` },
          note: `${place}市场规模稳定增长，2025 年约为 ${sizes[4]} ${cur.size}。`,
          points: [`五年增长 ${Math.round((sizes[4] / sizes[0] - 1) * 100)}%，增速高于整体消费水平。`, '头部品牌集中度不高，新进入者仍有空间。'],
        },
        {
          title: '增长动力',
          lines: [`增长主要来自三点：${drivers.map((d) => d.title).join('、')}。`, '现在进入，正是时候。'],
          visual: { kind: 'list', title: '三个增长动力', items: drivers },
          note: `线上购买占比 ${online}%，仍在提升。`,
          points: drivers.map((d) => `${d.title}：${d.text}`),
        },
      ],
      kpis: [
        { label: '市场规模', value: `${sizes[4]} ${cur.size}`, delta: `+${growth}%` },
        { label: '近五年增长', value: `${Math.round((sizes[4] / sizes[0] - 1) * 100)}%` },
        { label: '线上占比', value: `${online}%`, delta: `+${n(2, 6)}%` },
        { label: '竞争程度', value: pick(['中等', '较高', '中等偏低']) },
      ],
      quotes: quotes([`在${place}待了三年，感觉大家越来越愿意尝试新品牌了。`, `${place}的消费者其实很看重细节，做得用心就有人买单。`]),
    },
    {
      id: 'consumers',
      title: '消费者洞察',
      sub: `谁在买、花多少钱、怎么买：${place}消费者全解析。`,
      scenes: [
        {
          title: '三类核心人群',
          lines: [`${place}的买家主要分三类：${personas.map((p) => p.name).join('、')}。`, `其中${personas[0].name}占了百分之${personas[0].share}，是你最该先抓住的人。`],
          visual: { kind: 'personas', items: personas },
          note: `${personas[0].name}是第一目标：人数最多，也最愿意尝新。`,
          points: personas.map((p) => `${p.name}（${p.share}%，${p.age}）：预算 ${p.budget}，${p.behaviors[0]}。`),
        },
        {
          title: '预算与购买习惯',
          lines: [`他们一般愿意花${personas[0].budget}，百分之${mobile}的订单来自手机。`, `买之前平均会比较${research}个品牌。`],
          visual: {
            kind: 'stats',
            items: [
              { label: '常见预算', value: personas[0].budget, note: personas[0].name },
              { label: '手机下单', value: `${mobile}%`, note: '移动端为主' },
              { label: '购买前比较', value: `${research} 个品牌`, note: '决策周期' },
            ],
          },
          note: `详情页要在手机上好看、好懂：${mobile}% 的订单来自手机。`,
          points: [`${personas[0].name}：${personas[0].habits.join('，')}。`, `${personas[1].name}：${personas[1].habits.join('，')}。`, `${personas[2].name}：${personas[2].habits.join('，')}。`],
        },
        {
          title: '他们怎么做决定',
          lines: [`在知乎的讨论里，大家最看重${factors[0]}和${factors[1]}。`, `还有百分之${payMore}的人愿意为更好的设计多付一点钱。`],
          visual: { kind: 'hbars', title: '购买时最看重的因素（提及率 %）', unit: '%', items: factors.map((label, i) => ({ label, value: factorVals[i] })) },
          note: `${payMore}% 的消费者愿意为设计和品质支付溢价。`,
          points: [`${factors[0]}是讨论中出现最多的关键词。`, ...personas.map((p) => `${p.name}被${p.triggers.join('和')}打动。`)],
        },
      ],
      kpis: [
        { label: '核心人群', value: personas[0].name },
        { label: '常见预算', value: personas[0].budget },
        { label: '手机下单', value: `${mobile}%` },
        { label: '愿意多付钱', value: `${payMore}%` },
      ],
      quotes: quotes([`买东西第一看${factors[0]}，其次才是价格。`, `${factors[1]}做得好的品牌，我会主动推荐给朋友。`, '说明和售后一定要有当地语言，这点很多中国品牌没做好。']),
      personas,
    },
    {
      id: 'product',
      title: '产品与包装',
      sub: '让产品更符合当地人的习惯和审美。',
      scenes: [
        {
          title: '三条产品建议',
          lines: ['产品方面，我建议你做三件事。', `第一，${tops[0].title}；第二，${tops[1].title}；第三，${tops[2].title}。`],
          visual: { kind: 'list', title: '三条产品建议', items: tops },
          note: '先改包装和说明，成本最低、见效最快。',
          points: tops.map((x) => `${x.title}：${x.text}`),
        },
      ],
      kpis: [
        { label: '建议优先级', value: tops[0].title },
        { label: '需要的认证', value: m.home ? '无特殊要求' : pick(['CE', 'FCC', 'UKCA', 'BIS']) },
        { label: '包装语言', value: m.home ? '中文' : pick(['当地语言 + 英语', '当地语言']) },
        { label: '礼品需求', value: pick(['高', '中', '较高']) },
      ],
      quotes: quotes(['包装好看真的会让我多看一眼，尤其是送礼的时候。', '最怕买到说明全是机翻的产品。']),
    },
    {
      id: 'pricing',
      title: '定价策略',
      sub: `看看${place}同类产品都卖多少钱。`,
      scenes: [
        {
          title: '同类产品价格',
          lines: [`${place}同类产品的主流价格在${lo}到${hi}${cur.price}之间。`, `建议你定在${mine}${cur.price}左右，比平价品牌略高，突出品质。`],
          visual: { kind: 'hbars', title: `同类产品价格（${cur.price}）`, unit: cur.sym, items: prices },
          note: `建议价格 ${cur.sym}${mine}，处在中高端区间。`,
          points: ['不建议打价格战，平价区间竞争最激烈。', '首单用小额赠品代替直接降价。', `套装和礼盒能把客单价提高约 ${n(15, 30)}%。`],
        },
      ],
      kpis: [
        { label: '主流价格', value: `${cur.sym}${lo}–${hi}` },
        { label: '建议价格', value: `${cur.sym}${mine}` },
        { label: '毛利空间', value: `${margin}%` },
        { label: '促销敏感度', value: pick(['中', '低', '较高']) },
      ],
      quotes: quotes(['质量好的话，贵一点我完全可以接受。', '经常打折的品牌，反而让人觉得不值这个价。']),
    },
    {
      id: 'channels',
      title: '落地与渠道',
      sub: '从哪里开始卖，怎么一步步做起来。',
      scenes: [
        {
          title: '渠道选择',
          lines: [`渠道方面，${channels[0]}占了约百分之${chanPct[0]}的销量，是你的第一站。`],
          visual: { kind: 'stats', items: channels.slice(0, 3).map((c, i) => ({ label: c, value: `${chanPct[i]}%`, note: ['第一站', '第二步', '之后拓展'][i] })) },
          note: `${channels[0]}门槛最低、流量最大，适合先试水。`,
          points: channels.slice(0, 3).map((c, i) => `${c}：约 ${chanPct[i]}% 的销量。`),
        },
        {
          title: '一年落地计划',
          lines: ['先在线上试水三个月，验证需求以后，再慢慢拓展。', `好啦，这就是${place}市场的速览，祝${brand}出海顺利！`],
          visual: {
            kind: 'list',
            title: '一年落地计划',
            items: [
              { title: '第 1–3 个月', text: `在${channels[0]}上线，测试三款主力产品。` },
              { title: '第 4–6 个月', text: `进入${channels[1]}，用内容带动销量。` },
              { title: '第 7–12 个月', text: `评估${channels[2]}，寻找本地合作伙伴。` },
            ],
          },
          note: '先线上、后线下：三个月验证需求，再扩大投入。',
          points: ['每个阶段结束都复盘一次：销量、评价、退货率。', '本地化客服比广告更重要，口碑要慢慢积累。'],
        },
      ],
      kpis: channels.slice(0, 4).map((c, i) => ({ label: c, value: `${chanPct[i]}%` })),
      quotes: quotes([`刚开始做${place}市场，建议先从${channels[0]}开始，门槛最低。`, '本地化客服比广告更重要，口碑是慢慢积累的。']),
    },
  ]

  return { market: m.id, place, company: brand, title: `${place}市场速览`, landmark: m.id, chapters, demo: true }
}

/** le cours d'un marché (aujourd'hui : contenu de test ; demain : la route du serveur) */
export async function loadLesson(m: Market, company: string): Promise<Lesson> {
  return mockLesson(m, company)
}
