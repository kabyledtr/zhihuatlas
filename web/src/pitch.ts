// « 找准卖点 » : remplace l'ancien « 卖点验证 ». Un petit jeu de portes : 3 salles, une par grand souci des acheteurs
// du marché (Lesson.proofs : les vrais pourcentages et une vraie phrase d'acheteur). Dans chaque salle, 3 portes :
//   - la bonne : un vrai point fort de la fiche produit qui répond à ce souci (CompanyProfile.productDetails) ;
//   - « vrai, mais hors sujet » : un autre point fort, juste, mais qui ne répond pas à ce souci (il devient une preuve) ;
//   - le piège : une formule risquée dans le pays (superlatif, promesse santé, certification sans preuve).
// Au bout : la « carte des arguments » (phrase clé, 3 arguments, preuves), gardée dans le navigateur ; finir le jeu
// ouvre le cadenas du 上架文案.
// Les salles viennent du moteur (GET /api/tools/:lessonJobId/pitch, server/src/routes/tools.ts) : la bonne porte est
// choisie pour n'importe quel produit, et le piège est une vraie règle du pays, avec son lien officiel. Si le moteur
// ne répond pas (cours pas prêt, IA indisponible…), on retombe sur le calcul d'ici, sans IA.

import './pitch.css'
import type { Lesson, Proof } from './lesson'
import type { ProductDetail } from '../../shared/types'
import { getCompany } from './analyze'
import type { Mascot } from './mascot'
import { chime, klack, notch, reveal, twinkle, whoosh } from './sound'

export interface PitchContext {
  lesson: Lesson
  market: { id: string; name: string }
  company: string
  /** l'id de la fiche entreprise (sinon celui de l'analyse du site) */
  profileId: string | null
  /** clé du navigateur où l'on garde la carte gagnée */
  key: string
  /** le jeu est fini (première fois, ou en rejouant) */
  onDone: () => void
  /** l'étape suivante (实战演练 : les étapes se font dans l'ordre) */
  goListing: () => void
  /** le cours fabriqué par le moteur (pour lui demander les salles) */
  lessonJobId?: () => string | null
}

/* ---------- les salles préparées par le moteur ---------- */
interface ServerDoor {
  kind: 'good' | 'meh' | 'trap' | 'gap'
  text: string
  why?: string
  instead?: string
  source?: { title: string; url: string | null }
}
interface ServerRoom {
  label: string
  adj: string
  pct: number
  negative: number | null
  authors: number
  of: number
  quote: { text: string; url: string | null; where: string } | null
  doors: ServerDoor[]
}
interface ServerPitch {
  rooms: ServerRoom[]
  roof: string
  proofs: string[]
}
const asked = new Map<string, Promise<ServerPitch | null>>()
/** demande les salles au moteur (une fois par cours ; la 1re fois prend ~8 s, on la lance dès 理想买家) */
export function fetchPitch(job: string | null | undefined): Promise<ServerPitch | null> {
  if (!job) return Promise.resolve(null)
  let p = asked.get(job)
  if (!p) {
    p = fetch(`/api/tools/${encodeURIComponent(job)}/pitch`)
      .then((r) => (r.ok ? (r.json() as Promise<ServerPitch>) : null))
      .then((x) => (x && Array.isArray(x.rooms) && x.rooms.length ? x : null))
      .catch(() => null)
    // un échec n'est pas gardé : on pourra redemander plus tard
    p.then((x) => {
      if (!x) asked.delete(job)
    })
    asked.set(job, p)
  }
  return p
}

export interface House {
  roof: string
  pillars: { adj: string; label: string; pct: number; text: string }[]
  proofs: string[]
  /** les vrais points forts qui ne répondaient pas aux soucis : à garder comme preuves */
  extras: string[]
  of: number
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)

/** la carte gagnée (null : jeu pas encore fini) */
export function pitchHouse(key: string): House | null {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as House) : null
  } catch {
    return null
  }
}

/* ---------- les thèmes des avis, et les mots qui y répondent dans une fiche produit ---------- */

interface Theme {
  re: RegExp
  /** l'adjectif de la phrase clé : « 一件合身、好看，又轻便的… » */
  adj: string
  kw: string[]
}
const THEMES: Theme[] = [
  { re: /尺码|版型|合身|尺寸|大小|size|fit/i, adj: '合身', kw: ['尺码', '码', '版型', '合身', '尺寸', '抽绳', '调节', '贴合', 'XXL', 'XL', 'size', 'fit'] },
  { re: /颜色|款式|外观|设计|好看|style|color/i, adj: '好看', kw: ['颜色', '色', '款式', '外观', '设计', '好看', '时尚', '配色'] },
  { re: /轻|便携|重量/, adj: '轻便', kw: ['轻', '克', 'g', '便携', '重量', '收纳'] },
  { re: /面料|厚薄|触感|舒适|材质/, adj: '舒服', kw: ['面料', '凉感', '透气', '网眼', '速干', '触感', '舒适', '柔软', '材质', '亲肤'] },
  { re: /做工|耐用|质量|品质/, adj: '耐穿', kw: ['抗撕裂', '耐用', '做工', '耐洗', '洗涤', '结实', '品质', '耐磨'] },
  { re: /价格|性价比|贵|便宜|价/, adj: '值这个价', kw: ['价格', '性价比', '划算', '美元', 'USD', '价'] },
  { re: /温度|凉|热|保暖/, adj: '凉快', kw: ['凉感', '透气', '散热', '保暖', '温度', '降温'] },
  { re: /防雨|防水/, adj: '防雨', kw: ['防水', '防雨', '泼水'] },
  { re: /防晒|UPF|紫外线/i, adj: '防晒', kw: ['UPF', '紫外线', '防晒'] },
  { re: /口袋|功能|细节/, adj: '实用', kw: ['口袋', '拉链', '帽兜', '拇指孔', '面罩', '抽绳', '收纳'] },
  { re: /场景|用途|使用|场合/, adj: '哪儿都能穿', kw: ['徒步', '骑行', '海边', '户外', '通勤', '日常', '旅行'] },
]
const themeOf = (label: string) => THEMES.find((t) => t.re.test(label)) ?? null

/** les mots qui montrent qu'une phrase répond à ce souci (pour vérifier une annonce, dans 上架文案) */
export function pillarWords(p: { adj: string; label: string }): string[] {
  const t = THEMES.find((x) => x.adj === p.adj) ?? themeOf(p.label)
  // une lettre latine seule (« g ») attraperait n'importe quoi
  return (t?.kw ?? []).filter((k) => /[^\x00-\x7f]/.test(k) || k.length > 2)
}
const scoreFor = (fact: string, t: Theme | null) => (t ? t.kw.reduce((n, k) => n + (fact.toLowerCase().includes(k.toLowerCase()) ? 1 : 0), 0) : 0)

/** l'adjectif d'un souci (« 尺码与版型 » → « 合身 »), pour la carte « 理想买家 » */
export const adjOf = (label: string) => themeOf(label)?.adj ?? null

/** une phrase de fiche, assez courte pour tenir sur une porte */
const short = (s: string) => {
  const t = s.replace(/\s+/g, ' ').trim()
  if (t.length <= 30) return t
  const parts = t.split(/[，,；;。]/).filter(Boolean)
  let out = parts[0]
  for (const p of parts.slice(1)) {
    if ((out + '，' + p).length > 30) break
    out += '，' + p
  }
  return out.length > 34 ? `${out.slice(0, 32)}…` : out
}
const plain = (s: string) => s.replace(/[（(][^）)]*[）)]/g, '').trim()

/** les vrais points forts du produit (sans doublon) */
function factsOf(d: ProductDetail): string[] {
  const out: string[] = []
  const add = (s: string | null | undefined) => {
    const x = s?.trim()
    if (!x) return
    const k = short(x)
    // deux phrases qui citent les mêmes chiffres (« UPF100+、99.7% » / « UPF100+ 面料，99.7% ») disent la même chose
    const nums = (z: string) => new Set(z.match(/\d+(?:\.\d+)?/g) ?? [])
    const same = (y: string) => [...nums(x)].filter((n) => nums(y).has(n)).length >= 2
    if (!out.some((y) => short(y) === k || y.includes(k) || k.includes(short(y)) || same(y))) out.push(x)
  }
  if (d.sizes.length > 1) add(`${d.sizes[0]} 到 ${d.sizes[d.sizes.length - 1]}，${d.sizes.length} 个尺码可选`)
  if (d.colors.length > 1) add(`${d.colors.length} 种颜色：${d.colors.map(plain).join('、')}`)
  d.sellingPoints.forEach(add)
  d.features.forEach(add)
  if (d.weight && !out.some((y) => y.includes(d.weight!))) add(`只有 ${d.weight}`)
  return out
}

/** une phrase d'acheteur, sans le titre répété au début (« Great. Great, I love… ») */
function buyerLine(p: Proof): string | null {
  const post = p.posts.find((x) => x.sentiment === 'negative') ?? p.posts[0]
  if (!post) return null
  let t = post.text.replace(/\s+/g, ' ').trim()
  const first = t.split(/(?<=[.!?。！？])\s/)[0] ?? ''
  const rest = t.slice(first.length).trim()
  if (first && rest.startsWith(first.replace(/[.!?。！？]$/, ''))) t = rest
  return t.length > 130 ? `${t.slice(0, 128)}…` : t
}

interface Door {
  kind: 'good' | 'meh' | 'trap' | 'gap'
  text: string
  /** pour le piège : pourquoi, et quoi dire à la place */
  why?: string
  instead?: string
  /** la règle du pays (lien officiel) ou le fait de la fiche */
  source?: { title: string; url: string | null }
}
interface Room {
  label: string
  /** le mot de la phrase clé (« 合身 ») */
  adj: string
  pct: number
  negative: number | null
  quote: string | null
  doors: Door[]
}

/** construit les 3 salles ; null s'il n'y a pas de quoi jouer */
function buildRooms(l: Lesson, d: ProductDetail): { rooms: Room[]; facts: string[]; of: number } | null {
  const proofs = Object.values(l.proofs ?? {})
    .filter((p) => p.label !== '其他' && p.authors > 0)
    .sort((a, b) => b.authors - a.authors)
  const facts = factsOf(d)
  if (!proofs.length || facts.length < 2) return null
  const used = new Set<string>()
  const cat = plain(d.category ?? '') || '产品'
  const place = l.place
  const healthy = /防晒|护肤|健康|保健|食品|母婴|儿童|运动|睡眠/.test(`${cat}${d.summary}`)
  const proofFact = facts.find((f) => /\d/.test(f) && /UPF|%|次|认证|测试|检测/i.test(f)) ?? facts[0]
  const traps = (i: number): Door => {
    const k = i % 3
    if (k === 0)
      return {
        kind: 'trap',
        text: `全${place}最好的${cat}，没有之一`,
        why: `「最好」「没有之一」证明不了，在${place}算夸大宣传，会被下架。`,
        instead: '换成一个具体的事实。',
      }
    if (k === 1)
      return healthy
        ? {
            kind: 'trap',
            text: /防晒/.test(cat + d.summary) ? '穿上就不会晒伤，还能预防皮肤癌' : '天天用，身体更健康，医生都推荐',
            why: '「预防」疾病是医疗宣称，普通商品不能写。',
            instead: `只说它做了什么：「${short(proofFact)}」。`,
          }
        : {
            kind: 'trap',
            text: '100% 满意，用了绝对不会出问题',
            why: '「100%」「绝对」保证不了，会被当成误导。',
            instead: '写清退换和保修。',
          }
    return {
      kind: 'trap',
      text: `通过${place}官方权威认证，品质有保障`,
      why: d.certifications.length
        ? `「官方权威认证」太含糊，写清是哪张证书。`
        : '你没有这张证书，写「认证」就是虚假宣传。',
      instead: '拿到检测报告，再写具体项目。',
    }
  }
  // d'abord la bonne porte de chaque salle (le point fort qui répond le mieux à ce souci)…
  const picked = proofs.slice(0, 3).map((p) => {
    const t = themeOf(p.label)
    const ranked = facts.filter((f) => !used.has(f)).map((f) => ({ f, s: scoreFor(f, t) })).sort((a, b) => b.s - a.s)
    const best = ranked[0]?.s ? ranked[0].f : null
    if (best) used.add(best)
    return { p, t, best }
  })
  // …puis « vrai mais hors sujet » : un point fort qui ne sert de bonne réponse nulle part et n'a rien à voir avec ce
  // souci (de préférence une preuve chiffrée), sans répéter le même d'une salle à l'autre
  const mehUsed = new Set<string>()
  const rooms: Room[] = picked.map(({ p, t, best }, n) => {
    const pool = facts.filter((f) => !used.has(f) && scoreFor(f, t) === 0)
    const fresh = pool.filter((f) => !mehUsed.has(f))
    const meh = fresh.find((f) => /\d/.test(f)) ?? fresh[0] ?? pool[0] ?? facts.find((f) => f !== best)!
    mehUsed.add(meh)
    const good: Door = best ? { kind: 'good', text: short(best) } : { kind: 'gap', text: `先补上「${p.label}」的资料，再写这一条` }
    // 2 portes : la bonne contre un piège (salles 1 et 3) ou contre « vrai mais hors sujet » (salle 2)
    const other: Door = n === 1 ? { kind: 'meh', text: short(meh) } : traps(n === 0 ? 0 : 1)
    const doors = [good, other]
    // la bonne porte change de côté d'une salle à l'autre
    const order = [[1, 0], [0, 1], [1, 0]][n]
    return { label: p.label, adj: t?.adj ?? p.label, pct: p.percent, negative: p.negative, quote: buyerLine(p), doors: order.map((i) => doors[i]) }
  })
  return { rooms, facts, of: proofs[0]?.of ?? 0 }
}

/** les salles du moteur, au rythme du jeu : 2 portes par salle — la bonne (ou « 先补资料 ») contre un piège
 *  (salles 1 et 3) ou contre « vrai mais hors sujet » (salle 2) ; la bonne change de côté d'une salle à l'autre */
function fromServer(p: ServerPitch): { rooms: Room[]; of: number } | null {
  const rooms: Room[] = []
  p.rooms.slice(0, 3).forEach((r, n) => {
    const good = r.doors.find((x) => x.kind === 'good' || x.kind === 'gap')
    const want = n === 1 ? 'meh' : 'trap'
    const other = r.doors.find((x) => x.kind === want) ?? r.doors.find((x) => x !== good && (x.kind === 'meh' || x.kind === 'trap'))
    if (!good || !other) return
    const doors: Door[] = [good, other].map((x) => ({ kind: x.kind, text: x.text, why: x.why, instead: x.instead, source: x.source }))
    const order = [[1, 0], [0, 1], [1, 0]][rooms.length]
    rooms.push({ label: r.label, adj: r.adj || r.label, pct: r.pct, negative: r.negative, quote: r.quote?.text ?? null, doors: order.map((i) => doors[i]) })
  })
  return rooms.length ? { rooms, of: p.rooms[0]?.of ?? 0 } : null
}

/** les adjectifs de la phrase clé : « 一件合身、好看，又轻便的… » */
const roofOf = (adjs: string[], cat: string) => {
  const a = adjs.filter(Boolean)
  if (!a.length) return `一件让${cat}说得清、信得过的产品`
  if (a.length === 1) return `一件${a[0]}的${cat}`
  return `一件${a.slice(0, -1).join('、')}，又${a[a.length - 1]}的${cat}`
}

/* ---------- l'écran ---------- */

export function pitchSection(c: PitchContext) {
  const s = document.createElement('section')
  s.className = 'st-sec mg'
  s.dataset.sec = 'claim'
  // pas d'en-tête ni de cadre : tout est dit dans la scène
  s.innerHTML = '<h1 class="mg-sr">找准卖点</h1><div class="mg-stage" aria-live="polite"></div>'
  const live = () => s.classList.contains('is-on')
  // on demande les salles au moteur dès qu'on arrive sur 理想买家 (ou ici) : elles seront prêtes au moment de jouer
  window.addEventListener('st-section', (e) => {
    const id = (e as CustomEvent<string>).detail
    if (id === 'buyer' || id === 'claim') void fetchPitch(c.lessonJobId?.())
  })
  const stage = s.querySelector<HTMLElement>('.mg-stage')!
  let detail: ProductDetail | null = null
  let loaded = false
  let liu: Mascot | null = null

  const loadProduct = async () => {
    if (loaded) return detail
    loaded = true
    if (!c.profileId) return null
    try {
      const p = await getCompany(c.profileId)
      detail = p.productDetails.find((x) => x.status === 'done' && x.detail)?.detail ?? null
    } catch {
      detail = null
    }
    return detail
  }

  /* --- la carte des arguments (fin du jeu, ou retour sur la page) --- */
  function renderHouse(h: House, fresh: boolean) {
    liu?.destroy()
    liu = null
    stage.innerHTML = `
      <div class="mg-house${fresh ? ' is-fresh' : ''}">
        <p class="mg-house-k">你的卖点地图 · ${esc(c.market.name)}</p>
        <div class="mg-roof"><small>一句话卖点</small><b>${esc(h.roof)}</b></div>
        <div class="mg-pillars">${h.pillars
          .map(
            (p, i) => `<div class="mg-pillar" style="--i:${i}">
              <span class="mg-pillar-n">${i + 1}</span>
              <b>${esc(p.adj)}</b>
              <p>${esc(p.text)}</p>
              <small><mark>${p.pct}%</mark> 的买家在聊「${esc(p.label)}」</small>
            </div>`,
          )
          .join('')}</div>
        <div class="mg-base"><small>依据</small>${[...h.proofs, `${h.of} 条${esc(c.market.name)}买家评价`].map((x) => `<span>${esc(x)}</span>`).join('')}</div>
        ${h.extras.length ? `<p class="mg-extra"><b>也是真的，放在详情里当证据：</b>${h.extras.map(esc).join('；')}</p>` : ''}
        <p class="mg-order"><small>说的顺序</small>${h.pillars.map((p, i) => `<span><i>${i + 1}</i>${esc(p.adj)}</span>`).join('<em aria-hidden="true">→</em>')}</p>
        <div class="mg-house-btns">
          <button type="button" class="mg-go">下一步：带着卖点去实战演练 →</button>
          <button type="button" class="mg-copy"><span aria-hidden="true">⧉</span>复制卖点</button>
          <button type="button" class="mg-again"><span aria-hidden="true">↻</span>重新推门</button>
          <span class="mg-copied" role="status"></span>
        </div>
      </div>`
    stage.querySelector('.mg-go')!.addEventListener('click', () => c.goListing())
    stage.querySelector('.mg-again')!.addEventListener('click', () => void play())
    stage.querySelector('.mg-copy')!.addEventListener('click', () => {
      const txt = [`一句话卖点：${h.roof}`, ...h.pillars.map((p, i) => `${i + 1}. ${p.adj}：${p.text}`), `依据：${h.proofs.join('、')}`].join('\n')
      const out = stage.querySelector<HTMLElement>('.mg-copied')!
      navigator.clipboard.writeText(txt).then(
        () => (out.textContent = '已复制'),
        () => (out.textContent = '复制失败'),
      )
    })
  }

  /* --- l'accueil --- */
  function renderIntro(msg = '') {
    stage.innerHTML = `
      <div class="mg-intro">
        <div class="mg-intro-doors" aria-hidden="true"><i></i><i></i></div>
        <b>每扇门后面，是一种卖法</b>
        <p>选对了，${esc(c.market.name)}买家会点头；选错了，刘看山告诉你为什么。全部来自你的商品资料和这节课里的真实评价。</p>
        ${msg ? `<p class="mg-msg">${esc(msg)}</p>` : '<button type="button" class="mg-start">推开第一扇门</button>'}
      </div>`
    stage.querySelector('.mg-start')?.addEventListener('click', () => void play())
  }

  /* --- le jeu --- */
  async function play() {
    stage.innerHTML = '<div class="mg-loading"><span class="mg-spin" aria-hidden="true"></span><b>刘看山正在布置房间…</b></div>'
    // d'abord le moteur (≤ 20 s), sinon le calcul d'ici
    const srv = await Promise.race([fetchPitch(c.lessonJobId?.()), new Promise<null>((ok) => window.setTimeout(() => ok(null), 20000))])
    const d = srv ? null : await loadProduct()
    const built = srv ? fromServer(srv) : d && buildRooms(c.lesson, d)
    if (!built) return renderIntro('还没有商品资料或买家评价：先在「企业档案」里分析一个商品，课程做好后再来。')
    const { rooms, of } = built
    const cat = d ? plain(d.category ?? '') || '产品' : '产品'
    const won: { room: Room; door: Door }[] = []
    const mehSeen = new Set<string>()
    let i = 0

    stage.innerHTML = `
      <div class="mg-game">
        <div class="mg-room">
          <div class="mg-hud">
            <span class="mg-hud-k">找准卖点</span>
            <span class="mg-steps">${rooms.map(() => '<i></i>').join('')}</span>
          </div>
          <div class="mg-bag" aria-label="卖点卡">${rooms.map(() => '<span class="mg-slot"></span>').join('')}</div>
          <div class="mg-sign"></div>
          <div class="mg-cam">
            <div class="mg-world">
              <div class="mg-wall-back" aria-hidden="true"></div>
              <div class="mg-wall-side is-l" aria-hidden="true"></div>
              <div class="mg-wall-side is-r" aria-hidden="true"></div>
              <div class="mg-floor" aria-hidden="true"><i class="mg-fx" data-k="0"></i><i class="mg-fx" data-k="1"></i><i class="mg-fx-hero"></i></div>
              <div class="mg-doors"></div>
              <div class="mg-hero" aria-hidden="true"><i class="mg-hero-shadow"></i><span class="mg-hero-in"></span></div>
            </div>
          </div>
          <div class="mg-say" role="status" hidden></div>
          <p class="mg-keys" aria-label="键盘：WASD 或方向键"><kbd data-k="w">W</kbd><kbd data-k="a">A</kbd><kbd data-k="s">S</kbd><kbd data-k="d">D</kbd></p>
          <div class="mg-stick" aria-label="摇杆：走到门前"><i></i></div>
        </div>
      </div>`
    const room = stage.querySelector<HTMLElement>('.mg-room')!
    const sayEl = stage.querySelector<HTMLElement>('.mg-say')!
    // Liu, de dos, au premier plan (image /pitch/liu-back.webp ; en attendant, le Liu habituel)
    const hero = stage.querySelector<HTMLElement>('.mg-hero')!
    const heroIn = stage.querySelector<HTMLElement>('.mg-hero-in')!
    liu?.destroy()
    liu = null
    // Liu de dos (vers les portes) ; de face quand il revient vers nous
    type Face = 'back' | 'front' | 'left' | 'right'
    heroIn.innerHTML = (['back', 'front', 'left', 'right'] as Face[]).map((f) => `<img class="mg-hero-img" data-f="${f}" src="/pitch/liu-${f}.webp" alt="">`).join('')
    const face = (f: Face) => {
      if (hero.dataset.face !== f) hero.dataset.face = f
    }
    face('back')
    // direction de marche → image : surtout de côté = profil, sinon dos (vers les portes) ou face (vers nous)
    const faceFor = (vx: number, vz: number): Face => (Math.abs(vx) > Math.abs(vz) * 0.9 ? (vx < 0 ? 'left' : 'right') : vz > 0 ? 'front' : 'back')
    const hop = () => {
      hero.classList.remove('is-hop')
      void hero.offsetWidth
      hero.classList.add('is-hop')
    }
    // la caméra suit doucement le curseur
    const cam = { x: 0, y: 0, tx: 0, ty: 0, raf: 0 }
    const step = () => {
      cam.x += (cam.tx - cam.x) * 0.08
      cam.y += (cam.ty - cam.y) * 0.08
      room.style.setProperty('--mx', cam.x.toFixed(4))
      room.style.setProperty('--my', cam.y.toFixed(4))
      cam.raf = Math.abs(cam.tx - cam.x) + Math.abs(cam.ty - cam.y) > 0.001 && room.isConnected ? requestAnimationFrame(step) : 0
    }
    const aim = (x: number, y: number) => {
      cam.tx = x
      cam.ty = y
      if (!cam.raf) cam.raf = requestAnimationFrame(step)
    }
    const say = (html: string, tone: 'good' | 'meh' | 'trap' | '' = '') => {
      sayEl.className = `mg-say${tone ? ` is-${tone}` : ''}`
      sayEl.innerHTML = html
      sayEl.hidden = false
      sayEl.classList.remove('is-in')
      void sayEl.offsetWidth
      sayEl.classList.add('is-in')
    }

    const showRoom = () => {
      const r = rooms[i]
      stage.querySelectorAll('.mg-steps i').forEach((x, k) => x.classList.toggle('is-on', k <= i))
      room.classList.remove('is-leaving')
      busy = false
      pos.x = 0
      pos.z = START_Z
      hero.style.transition = 'none'
      place()
      void hero.offsetWidth
      hero.style.transition = ''
      room.classList.remove('is-walking')
      // les ombres des portes : relancer leur fondu, une fois les portes posées
      stage.querySelectorAll<HTMLElement>('.mg-fx').forEach((x) => {
        x.classList.remove('is-good', 'is-in')
        void x.offsetWidth
        x.classList.add('is-in')
      })
      hero.style.removeProperty('--tx')
      room.classList.add('is-entering')
      window.setTimeout(() => room.classList.remove('is-entering'), 700)
      stage.querySelector('.mg-sign')!.innerHTML = `
        <p class="mg-sign-n">第 ${i + 1} 间</p>
        <p class="mg-sign-k"><b>${r.pct}%</b> 的${esc(c.market.name)}买家在聊</p>
        <h3>${esc(r.label)}</h3>
        ${r.negative != null && r.negative >= 25 ? `<p class="mg-sign-neg">其中 ${r.negative}% 是不满意的</p>` : ''}
`
      stage.querySelector('.mg-doors')!.innerHTML = r.doors
        .map(
          (dr, k) => `<button type="button" class="mg-door" data-k="${k}" style="--d:${k}">
            
            <i class="mg-niche" aria-hidden="true"></i>
            <span class="mg-pic" aria-hidden="true"><img class="mg-shut" src="/pitch/door${k ? '-b' : ''}.webp" alt=""><img class="mg-open" alt=""></span>
            <span class="mg-tag"><span class="mg-tag-t">${esc(dr.text)}</span></span>
          </button>`,
        )
        .join('')
      say(
        i === 0
          ? `买家最在意「${esc(r.label)}」。哪句话<b>说中了，又不违规</b>？带我走到那扇门${matchMedia('(hover: none), (max-width: 860px)').matches ? '（左下角摇杆）' : '（WASD 或摇杆）'}。`
          : `下一间：他们在意「${esc(r.label)}」，哪句说中了？`,
      )
      if (r.quote) sayEl.insertAdjacentHTML('beforeend', `<q class="mg-quote">买家说：“${esc(r.quote)}”</q>`)
      if (live()) whoosh(500, (x) => x, { up: true, volume: 0.004 })
    }

    const finish = () => {
      const h: House = {
        roof: srv?.roof || roofOf(won.map((w) => w.room.adj), cat),
        pillars: won.map((w) => ({ adj: w.room.adj, label: w.room.label, pct: w.room.pct, text: w.door.text })),
        proofs: srv
          ? srv.proofs.slice(0, 4)
          : (d?.specs ?? [])
              .filter((x) => /\d/.test(x.value))
              .slice(0, 4)
              .map((x) => `${x.label} ${x.value}`),
        extras: [...mehSeen].filter((x) => !won.some((w) => w.door.text === x)).slice(0, 3),
        of,
      }
      try {
        localStorage.setItem(c.key, JSON.stringify(h))
      } catch {
        // stockage bloqué : la carte reste affichée pour cette visite
      }
      twinkle()
      c.onDone()
      window.dispatchEvent(new CustomEvent('tool:used', { detail: 'claim' }))
      window.setTimeout(() => renderHouse(h, true), 400)
    }

    // une porte est choisie quand Liu arrive devant elle
    const choose = (btn: HTMLButtonElement) => {
      if (btn.disabled || room.classList.contains('is-leaving')) return
      const r = rooms[i]
      const dr = r.doors[Number(btn.dataset.k)]
      const openOn = (kind: 'good' | 'dark') => {
        btn.querySelector<HTMLImageElement>('.mg-open')!.src = `/pitch/door-${kind}${btn.dataset.k === '1' ? '-b' : ''}.webp`
      }
      klack(0)
      if (dr.kind === 'trap') {
        btn.classList.remove('is-slam')
        void btn.offsetWidth
        btn.classList.add('is-slam', 'is-trap')
        btn.disabled = true
        notch(0.6)
        hero.classList.remove('is-no')
        void hero.offsetWidth
        hero.classList.add('is-no')
        const law = dr.source?.url ? `<br><a class="mg-law" href="${esc(dr.source.url)}" target="_blank" rel="noopener">依据：${esc(dr.source.title)} ↗</a>` : ''
        say(`<b>违规！</b>${esc(dr.why ?? '')}<br><span class="mg-instead">改成：${esc(dr.instead ?? '')}</span>${law}`, 'trap')
        bounce()
        return
      }
      if (dr.kind === 'meh') {
        openOn('dark')
        btn.classList.add('is-open', 'is-meh')
        btn.disabled = true
        mehSeen.add(dr.text)
        tickSad()
        say(`是真的，但他们在聊「${esc(r.label)}」。<b>放详情里当证据</b>，试另一扇。`, 'meh')
        bounce()
        return
      }
      // la bonne porte (ou « 先补上资料 ») : elle s'ouvre sur la lumière, on gagne la carte et on entre
      openOn('good')
      btn.classList.add('is-open', 'is-good')
      stage.querySelector(`.mg-fx[data-k="${btn.dataset.k}"]`)?.classList.add('is-good')
      stage.querySelectorAll<HTMLButtonElement>('.mg-door').forEach((x) => (x.disabled = true))
      chime()
      hop()
      liu?.hop()
      won.push({ room: r, door: dr })
      say(
        dr.kind === 'gap'
          ? `对：资料里还没有「${esc(r.label)}」的答案，<b>先补资料</b>。`
          : `对！<b>${r.pct}%</b> 的人在聊「${esc(r.label)}」，正好答中。`,
        'good',
      )
      const slot = stage.querySelectorAll<HTMLElement>('.mg-slot')[i]
      slot.innerHTML = `<b>${esc(r.adj)}</b><small>${esc(dr.text)}</small>`
      slot.classList.add('is-won')
      // Liu passe la porte, puis la caméra la traverse
      busy = true
      window.setTimeout(() => {
        room.classList.add('is-walking')
        walkTo(doorX(btn), -40, 900)
      }, 700)
      window.setTimeout(() => {
        const rb = room.getBoundingClientRect()
        const db = btn.getBoundingClientRect()
        room.style.setProperty('--ox', `${db.left + db.width / 2 - rb.left}px`)
        room.style.setProperty('--oy', `${db.top + db.height * 0.55 - rb.top}px`)
        room.classList.add('is-leaving')
        reveal()
      }, 1900)
      window.setTimeout(() => {
        i++
        if (i < rooms.length) showRoom()
        else finish()
      }, 2750)
    }
    const tickSad = () => notch(0.85, 0.004)

    /* --- se déplacer : WASD ou flèches (claviers QWERTY), joystick sur téléphone. On marche jusqu'à une porte. --- */
    const START_Z = 190
    const ctl = new AbortController()
    const pos = { x: 0, z: START_Z }
    let busy = false
    const keys = new Set<string>()
    const stickV = { x: 0, y: 0 }
    const doorsEl = stage.querySelector<HTMLElement>('.mg-doors')!
    const doorX = (b: HTMLElement) => b.offsetLeft + b.offsetWidth / 2 - doorsEl.offsetWidth / 2
    // un clic sur une porte : Liu y marche, puis on l'ouvre
    doorsEl.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('.mg-door')
      if (!btn || busy || btn.disabled || room.classList.contains('is-leaving')) return
      busy = true
      keys.clear()
      stickV.x = stickV.y = 0
      walkTo(doorX(btn), 30, 600)
      window.setTimeout(() => {
        busy = false
        choose(btn)
      }, 620)
    })
    // la caméra suit Liu, et (téléphone) l'inclinaison de l'appareil
    const tilt = { x: 0, y: 0 }
    const clamp1 = (v: number) => Math.max(-1, Math.min(1, v))
    // la souris (ordi) : la scène pivote vers le curseur
    const mouse = { x: 0, y: 0 }
    const reaim = () => aim(clamp1(pos.x / 520 + mouse.x + tilt.x), clamp1((pos.z - START_Z) / 420 + mouse.y + tilt.y))
    window.addEventListener(
      'pointermove',
      (e) => {
        if (e.pointerType !== 'mouse' || !live() || stickId != null) return
        const r = room.getBoundingClientRect()
        mouse.x = clamp1(((e.clientX - r.left) / r.width) * 2 - 1)
        mouse.y = clamp1(((e.clientY - r.top) / r.height) * 2 - 1) * 0.8
        reaim()
      },
      { signal: ctl.signal },
    )
    room.addEventListener('pointerleave', () => {
      mouse.x = mouse.y = 0
      reaim()
    })
    const place = () => {
      room.style.setProperty('--lx', pos.x.toFixed(1))
      room.style.setProperty('--lz', pos.z.toFixed(1))
      reaim()
    }
    let tilt0: number | null = null
    window.addEventListener(
      'deviceorientation',
      (e) => {
        if (e.gamma == null || e.beta == null || !live()) return
        if (tilt0 == null) tilt0 = e.beta
        tilt.x = clamp1(e.gamma / 28) * 1.2
        tilt.y = clamp1((e.beta - tilt0) / 30) * 0.8
        reaim()
      },
      { signal: ctl.signal },
    )
    // iPhone : il faut demander la permission au premier geste
    const askTilt = () => {
      const D = window.DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> }
      if (typeof D?.requestPermission === 'function') void D.requestPermission().catch(() => undefined)
    }
    const walkTo = (x: number, z: number, ms: number) => {
      hero.style.transition = `transform ${ms}ms cubic-bezier(0.45, 0, 0.3, 1)`
      face(faceFor(x - pos.x, z - pos.z))
      pos.x = x
      pos.z = z
      place()
      window.setTimeout(() => (hero.style.transition = ''), ms)
    }
    // mauvaise porte : Liu recule un peu, pour aller essayer l'autre
    const bounce = () => {
      busy = true
      window.setTimeout(() => {
        walkTo(pos.x * 0.5, START_Z - 40, 500)
        window.setTimeout(() => (busy = false), 520)
      }, 450)
    }
    const MAP: Record<string, [number, number]> = { w: [0, -1], arrowup: [0, -1], s: [0, 1], arrowdown: [0, 1], a: [-1, 0], arrowleft: [-1, 0], d: [1, 0], arrowright: [1, 0] }
    const typing = (e: KeyboardEvent) => /input|textarea|select/i.test((e.target as HTMLElement).tagName)
    window.addEventListener(
      'keydown',
      (e) => {
        if (!room.isConnected) return ctl.abort()
        const k = e.key.toLowerCase()
        if (!MAP[k] || !live() || typing(e)) return
        e.preventDefault()
        keys.add(k)
        litKeys()
        loop()
      },
      { signal: ctl.signal },
    )
    const KEYCAP: Record<string, string> = { w: 'w', arrowup: 'w', a: 'a', arrowleft: 'a', s: 's', arrowdown: 's', d: 'd', arrowright: 'd' }
    const litKeys = () => {
      const on = new Set([...keys].map((k) => KEYCAP[k]))
      stage.querySelectorAll<HTMLElement>('.mg-keys kbd').forEach((x) => x.classList.toggle('is-on', on.has(x.dataset.k!)))
    }
    window.addEventListener(
      'keyup',
      (e) => {
        keys.delete(e.key.toLowerCase())
        litKeys()
      },
      { signal: ctl.signal },
    )
    window.addEventListener(
      'blur',
      () => {
        keys.clear()
        litKeys()
      },
      { signal: ctl.signal },
    )
    // le joystick (téléphone et ordi) : on attrape la boule, on la tire, elle revient au centre quand on lâche
    const stick = stage.querySelector<HTMLElement>('.mg-stick')!
    const knob = stick.querySelector<HTMLElement>('i')!
    let stickId: number | null = null
    const stickAt = (ev: PointerEvent) => {
      const b = stick.getBoundingClientRect()
      const R = b.width / 2
      let dx = (ev.clientX - (b.left + R)) / R
      let dy = (ev.clientY - (b.top + R)) / R
      const n = Math.hypot(dx, dy)
      if (n > 1) {
        dx /= n
        dy /= n
      }
      knob.style.translate = `${dx * R * 0.6}px ${dy * R * 0.6}px`
      // petite zone morte au centre, puis vitesse progressive
      const m = Math.min(1, n)
      const k = m < 0.15 ? 0 : (m - 0.15) / 0.85 / (m || 1)
      stickV.x = dx * k * Math.min(1, n)
      stickV.y = dy * k * Math.min(1, n)
      loop()
    }
    const stickEnd = (ev: PointerEvent) => {
      if (ev.pointerId !== stickId) return
      stickId = null
      stickV.x = stickV.y = 0
      stick.classList.remove('is-held')
      knob.style.translate = ''
    }
    stick.addEventListener('pointerdown', (e) => {
      if (stickId != null) return
      e.preventDefault()
      askTilt()
      stickId = e.pointerId
      stick.setPointerCapture(e.pointerId)
      stick.classList.add('is-held')
      stickAt(e)
    })
    stick.addEventListener('pointermove', (e) => {
      if (e.pointerId === stickId) stickAt(e)
    })
    stick.addEventListener('pointerup', stickEnd)
    stick.addEventListener('pointercancel', stickEnd)
    stick.addEventListener('lostpointercapture', stickEnd)
    let raf = 0
    let last = 0
    const loop = () => {
      if (raf) return
      last = performance.now()
      const tick = (t: number) => {
        const dt = Math.min(0.05, (t - last) / 1000)
        last = t
        let vx = stickV.x
        let vz = stickV.y
        keys.forEach((k) => {
          vx += MAP[k][0]
          vz += MAP[k][1]
        })
        const n = Math.hypot(vx, vz)
        const moving = n > 0.05 && !busy && room.isConnected && !room.classList.contains('is-leaving')
        hero.classList.toggle('is-moving', moving)
        if (!moving) {
          raf = 0
          if (stickId == null) knob.style.translate = ''
          if (hero.dataset.face === 'left' || hero.dataset.face === 'right') face('back')
          return
        }
        if (n > 1) {
          vx /= n
          vz /= n
        }
        if (stickId == null) {
          const r = stick.offsetWidth * 0.3
          knob.style.translate = keys.size ? `${vx * r}px ${vz * r}px` : ''
        }
        const speed = 300
        // les murs gauche/droite sont solides : Liu s'arrête contre eux (vérifié à l'écran, perspective comprise)
        face(faceFor(vx, vz))
        const px = pos.x
        pos.x += vx * speed * dt
        place()
        const rr = room.getBoundingClientRect()
        const hr = hero.querySelector<HTMLElement>('.mg-hero-in')!.getBoundingClientRect()
        // le mur latéral, à la profondeur de Liu : on agrandit le mur du fond du même facteur que Liu
        const wbEl = stage.querySelector<HTMLElement>('.mg-wall-back')
        let minX = rr.left + 6
        let maxX = rr.right - 6
        if (wbEl) {
          const wb = wbEl.getBoundingClientRect()
          const s0 = wb.width / wbEl.offsetWidth
          const s1 = hr.height / heroIn.offsetHeight
          const cx = (wb.left + wb.right) / 2
          const half = (wb.width / 2) * (s1 / s0)
          minX = Math.max(minX, cx - half + 4)
          maxX = Math.min(maxX, cx + half - 4)
        }
        // entre les portes extrêmes, jamais de mur : une porte reste toujours atteignable (même si la caméra a pivoté)
        const ds = [...stage.querySelectorAll<HTMLElement>('.mg-door')].map(doorX)
        const lo = ds.length ? Math.min(...ds) : 0
        const hi = ds.length ? Math.max(...ds) : 0
        const hitL = hr.left < minX && vx < 0 && pos.x < lo
        const hitR = hr.right > maxX && vx > 0 && pos.x > hi
        if (hitL || hitR) {
          pos.x = px
          if (!hero.classList.contains('is-bump')) {
            hero.classList.add('is-bump')
            hero.style.setProperty('--bump', hitR ? '-1' : '1')
            setTimeout(() => hero.classList.remove('is-bump'), 380)
          }
        }
        pos.z = Math.max(18, Math.min(420, pos.z + vz * speed * dt))
        place()
        // arrivé devant une porte ?
        if (pos.z < 34) {
          const near = [...stage.querySelectorAll<HTMLButtonElement>('.mg-door')].find((b) => Math.abs(doorX(b) - pos.x) < b.offsetWidth * 0.34)
          if (near && !near.disabled) {
            keys.clear()
            litKeys()
            knob.style.translate = ''
            stickV.x = stickV.y = 0
            raf = 0
            hero.classList.remove('is-moving')
            choose(near)
            return
          }
        }
        raf = requestAnimationFrame(tick)
      }
      raf = requestAnimationFrame(tick)
    }

    showRoom()
  }

  // pas d'écran d'accueil : la première salle est l'accueil
  const saved = pitchHouse(c.key)
  if (saved) renderHouse(saved, false)
  else void play()
  return s
}
