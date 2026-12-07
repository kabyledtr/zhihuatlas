// « 答主星系 » : les comptes Zhihu à suivre dans la niche, montrés comme une galaxie en 3D.
// Toi (la planète de l'appli, sans l'avion) au centre ; les 答主 s'allument l'un après l'autre comme des planètes en
// orbite, une ligne part de toi vers chacun, un arc relie deux 答主 qui parlent du même sujet. Clic : zoom caméra.
//
// Rien n'est inventé ni demandé à l'IA : les 答主 viennent du cours déjà chargé —
//   - lesson.zhihu.experts   (答主 que le cours conseille de suivre, avec赞同 et lien)
//   - lesson.zhihu.beliefs   (les avis Zhihu confrontés au marché, avec auteur et lien)
//   - les citations « …（知乎） » des chapitres
//   - les « 原话：「…」——作者，N 赞同 » écrits dans les points des scènes
// On les regroupe par auteur, on les classe (赞同, nombre d'apparitions, lien) et on dit en une ligne pourquoi suivre.
// Les liens mènent vers la réponse ou l'article d'origine ; on n'a pas l'adresse du profil, donc on propose
// aussi une recherche Zhihu sur le nom (jamais un lien de profil deviné).

import './galaxy.css'
import type { Lesson } from './lesson'

export interface GalaxyContext {
  lesson: Lesson
  company: string
  market: { name: string }
  /** l'adresse du logo de l'entreprise (au centre de la galaxie) ; sinon son nom */
  logo?: string | null
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s)
const isZhihuUrl = (u: string | null | undefined) => !!u && /^https:\/\/([a-z]+\.)?zhihu\.com\//.test(u)

/* ---------- les 答主, à partir du cours ---------- */

type Kind = 'tip' | 'news' | 'data'
const KIND: Record<Kind, { label: string; lead: string }> = {
  tip: { label: '实用干货', lead: '常给实在的建议' },
  news: { label: '行业动态', lead: '关注品牌和市场动向' },
  data: { label: '硬核信息', lead: '讲标准、数据和规则' },
}

interface Piece {
  text: string
  votes: number
  url: string | null
  /** où le cours le cite (partie du cours) */
  ch: string
}

export interface Account {
  name: string
  votes: number
  pieces: Piece[]
  kind: Kind
  why: string
  /** la meilleure réponse / article (lien Zhihu) */
  url: string | null
  score: number
  /** les mots du sujet, pour relier deux 答主 */
  grams: Set<string>
  /** les parties du cours où il est cité */
  chs: Set<string>
}

const NOT_A_NAME = /^(知乎网友|知乎用户|匿名用户|网友|知乎)$/

export function zhihuAccounts(l: Lesson): Account[] {
  const map = new Map<string, Piece[]>()
  const add = (name: string | null | undefined, p: Piece) => {
    const n = name?.trim()
    if (!n || NOT_A_NAME.test(n) || n.length > 30) return
    const list = map.get(n) ?? []
    // la même phrase peut revenir dans plusieurs chapitres : on ne la garde qu'une fois
    const key = p.text.slice(0, 24)
    const same = list.find((x) => x.text.slice(0, 24) === key)
    if (same) {
      same.votes = Math.max(same.votes, p.votes)
      same.url ??= p.url
    } else list.push(p)
    map.set(n, list)
  }

  for (const e of l.zhihu?.experts ?? []) add(e.name, { text: e.title, votes: e.votes ?? 0, url: isZhihuUrl(e.url) ? e.url : null, ch: '课程推荐关注' })
  for (const b of l.zhihu?.beliefs ?? []) add(b.author, { text: b.quote || b.claim, votes: b.votes ?? 0, url: isZhihuUrl(b.url) ? b.url : null, ch: '知乎说 vs 当地实际' })
  for (const c of l.chapters) {
    for (const q of c.quotes) {
      const m = q.user.match(/^(.*?)[（(]知乎[）)]$/)
      if (m) add(m[1], { text: q.text, votes: q.votes ?? 0, url: isZhihuUrl(q.url) ? q.url! : null, ch: c.title })
    }
    for (const sc of c.scenes)
      for (const pt of sc.points) {
        // « 原话：「…」——作者，15 赞同）» ou « （「…」——作者）»
        const m = pt.match(/「([^」]{4,})」——([^，）)]+?)(?:，(\d+)\s*赞同)?[）)]/)
        if (m) add(m[2], { text: m[1], votes: Number(m[3] ?? 0), url: null, ch: c.title })
      }
  }

  const raw = [...map].map(([name, pieces]) => {
    pieces.sort((a, b) => Number(!!b.url) - Number(!!a.url) || b.votes - a.votes)
    const votes = pieces.reduce((t, p) => t + p.votes, 0)
    const all = pieces.map((p) => p.text).join(' ')
    return { name, pieces, votes, all, grams: gramsOf(all) }
  })
  // un mot présent chez presque tout le monde (« 防晒衣 ») ne dit rien sur qui parle de quoi
  const df = new Map<string, number>()
  raw.forEach((a) => a.grams.forEach((g) => df.set(g, (df.get(g) ?? 0) + 1)))
  const common = Math.max(2, Math.ceil(raw.length * 0.5))

  return raw
    .map((a) => {
      const grams = new Set([...a.grams].filter((g) => (df.get(g) ?? 0) < common))
      const kind = kindOf(a.all)
      const best = a.pieces.find((p) => p.url) ?? a.pieces[0]
      const top = [...a.pieces].sort((x, y) => y.votes - x.votes)[0]
      const why = `${KIND[kind].lead}：「${cut(top.text, 30)}」${a.votes ? `（${a.votes.toLocaleString('zh-CN')} 赞同）` : ''}`
      const score = Math.log10(1 + a.votes) * 2 + a.pieces.length * 0.8 + (best.url ? 0.6 : 0)
      return { name: a.name, votes: a.votes, pieces: a.pieces, kind, why, url: best.url, score, grams, chs: new Set(a.pieces.map((p) => p.ch)) }
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 12)
}

function kindOf(t: string): Kind {
  const s = {
    data: (t.match(/UPF|标准|认证|报告|数据|检测|合格|标注|法规|知识产权|专利|\d+%|测试|指标/g) ?? []).length,
    news: (t.match(/品牌|市场|行业|出海|一哥|欧美|美国|海外|趋势|销量|渠道|中高端|消费人群|亚马逊/g) ?? []).length,
    tip: (t.match(/推荐|怎么|如何|评测|测评|选|搞定|建议|注意|买|穿|洗|技巧|避坑|攻略/g) ?? []).length,
  }
  if (s.data > s.news && s.data >= s.tip) return 'data'
  if (s.news > s.tip) return 'news'
  return 'tip'
}

/** les mots d'un texte : morceaux de 2 à 4 caractères chinois, et mots latins (UPF, Columbia…) */
function gramsOf(t: string): Set<string> {
  const out = new Set<string>()
  for (const w of t.match(/[A-Za-z][A-Za-z0-9+]{2,}/g) ?? []) out.add(w.toUpperCase())
  for (const run of t.match(/[一-鿿]{2,}/g) ?? [])
    for (let n = 2; n <= 4; n++) for (let i = 0; i + n <= run.length; i++) out.add(run.slice(i, i + n))
  for (const g of [...out]) if (STOP.test(g)) out.delete(g)
  return out
}
const STOP = /^(我们|你们|他们|这个|那个|一个|就是|还是|可以|没有|不是|因为|所以|但是|如果|已经|非常|真的|自己|大家|什么|觉得|知道|现在|时候|这些|那些|比较|更多|一下|其实|而且|以及|还有|对于|这样|那样|看到|这种|进行|通过|能够|需要|只要|这是|有的|的|了|是)$|^[的了是在和与也都就还很]|[的了是在和与也都就还很]$/

interface Link {
  a: number
  b: number
  /** ce qu'ils ont en commun, pour l'étiquette (« 都聊「UPF」 ») */
  word: string
}

/** relie deux 答主 qui parlent de la même chose (au plus 2 liens par 答主, les plus nets) */
function linksOf(acc: Account[]): Link[] {
  const cands: (Link & { w: number })[] = []
  for (let i = 0; i < acc.length; i++)
    for (let j = i + 1; j < acc.length; j++) {
      const shared = [...acc[i].grams].filter((g) => acc[j].grams.has(g))
      const w = shared.filter((g) => g.length >= 3 || /^[A-Z]/.test(g)).length + shared.length * 0.35
      if (shared.length && w >= 0.7) {
        // le mot le plus « parlant » : un mot latin d'abord, sinon le plus long
        const word = shared.sort((x, y) => Number(/^[A-Z]/.test(y)) - Number(/^[A-Z]/.test(x)) || y.length - x.length)[0]
        cands.push({ a: i, b: j, word: `都聊「${word}」`, w: w + 1 })
        continue
      }
      // sinon : cités dans la même partie du cours
      const ch = [...acc[i].chs].find((c) => acc[j].chs.has(c))
      if (ch) cands.push({ a: i, b: j, word: `同在「${cut(ch, 10)}」`, w: 0.5 })
    }
  cands.sort((x, y) => y.w - x.w)
  const deg = new Array(acc.length).fill(0)
  const out: Link[] = []
  for (const c of cands) {
    if (deg[c.a] >= 2 || deg[c.b] >= 2 || out.length >= Math.round(acc.length * 1.1)) continue
    deg[c.a]++
    deg[c.b]++
    out.push({ a: c.a, b: c.b, word: c.word })
  }
  return out
}

/* ---------- la scène 3D ---------- */
// Un seul canvas, une petite caméra maison (pas de bibliothèque) : monde en Y vers le haut, la galaxie dans le plan XZ.
// La caméra tourne autour d'une cible (lacet, tangage, distance) ; tout ce qui s'éloigne pâlit vers le blanc de la page.
// Entrée : la caméra descend de haut et de loin pendant que la poussière se met en spirale, puis les planètes
// s'allument une par une et leurs lignes se tracent. Clic sur une planète : la caméra glisse jusqu'à elle (zoom),
// une petite fiche apparaît ; clic à côté, Échap ou × : la caméra recule.

const ARROW = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17 17 7M9 7h8v8"/></svg>'

const COLOR: Record<Kind, [number, number, number]> = {
  tip: [64, 128, 255],
  news: [255, 150, 70],
  data: [150, 104, 255],
}
const rgb = (c: number[], a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`
const mix = (c: number[], d: number[], k: number) => c.map((v, i) => v + (d[i] - v) * k)
const WHITE = [255, 255, 255]
const DEEP = [12, 30, 90]
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))
const ease = (t: number) => 1 - (1 - clamp(t, 0, 1)) ** 3
const back = (t: number) => {
  const x = clamp(t, 0, 1) - 1
  return 1 + 2.4 * x ** 3 + 1.4 * x ** 2
}

/* ---------- les surfaces des planètes (dessinées une fois, au hasard mais toujours pareil pour un même 答主) ---------- */

/** une carte de la surface, dépliée (longitude en x, latitude en y), répétée 2 fois en largeur pour tourner sans couture */
function makeTex(kind: Kind, base: number[], seed0: number): HTMLCanvasElement {
  const TW = 384
  const TH = 192
  const c = document.createElement('canvas')
  c.width = TW * 2
  c.height = TH
  const x = c.getContext('2d')!
  let sd = seed0 % 2147483646 || 7
  const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647)
  const f1 = 5 + r() * 7
  const f2 = 15 + r() * 18
  const p1 = r() * 6.28
  const p2 = r() * 6.28
  const k1 = 1 + Math.floor(r() * 3)
  const k2 = 2 + Math.floor(r() * 4)
  const amp = 0.5 + r() * 0.9
  const dark = mix(base, DEEP, 0.38)
  const lite = mix(base, WHITE, 0.62)
  const alt = kind === 'news' ? mix(base, [255, 226, 180], 0.55) : kind === 'tip' ? mix(base, [140, 230, 255], 0.5) : mix(base, [255, 190, 235], 0.4)
  const img = x.createImageData(TW, TH)
  const d = img.data
  for (let yy = 0; yy < TH; yy++) {
    const v = yy / TH
    for (let xx = 0; xx < TW; xx++) {
      const th = (xx / TW) * Math.PI * 2
      let col: number[]
      if (kind === 'data') {
        // roche : grandes plaques douces
        const n = 0.5 + 0.22 * Math.sin(th * k1 + v * 7 + p1) + 0.14 * Math.sin(th * k2 * 2 - v * 13 + p2) + 0.08 * Math.sin(th * 7 + v * 31) + 0.06 * Math.sin(th * 13 - v * 47 + p1)
        col = n < 0.5 ? mix(dark, base, n * 2) : mix(base, lite, (n - 0.5) * 2)
        if (n > 0.72) col = mix(col, alt, (n - 0.72) * 2.5)
      } else {
        // gaz : bandes qui ondulent
        const w = Math.sin(v * f1 * Math.PI + Math.sin(th * k1 + p1) * amp + Math.sin(th * k2 + p2) * 0.35)
        const w2 = Math.sin(v * f2 * Math.PI + p2 + Math.sin(th * k2 - p1) * 0.8)
        const t = 0.5 + 0.34 * w + 0.16 * w2
        col = t < 0.5 ? mix(dark, base, t * 2) : mix(base, lite, (t - 0.5) * 2)
        if (w2 > 0.55) col = mix(col, alt, (w2 - 0.55) * 1.6)
      }
      // pôles plus clairs
      const pole = Math.max(0, Math.abs(v - 0.5) - 0.38) * 6
      if (pole > 0) col = mix(col, WHITE, Math.min(0.7, pole))
      const i = (yy * TW + xx) * 4
      d[i] = col[0]
      d[i + 1] = col[1]
      d[i + 2] = col[2]
      d[i + 3] = 255
    }
  }
  x.putImageData(img, 0, 0)
  // détails dessinés par-dessus (2 fois en x, pour la couture)
  const both = (fn: (dx: number) => void) => [0, TW, -TW].forEach(fn)
  if (kind === 'data') {
    // cratères : creux sombre, bord clair
    const n = 9 + Math.floor(r() * 8)
    for (let i = 0; i < n; i++) {
      const cx = r() * TW
      const cy = TH * (0.18 + r() * 0.64)
      const rr = 3 + r() ** 2 * 16
      both((dx) => {
        // creux doux (plus sombre en haut à gauche), bord à peine plus clair
        const gr = x.createRadialGradient(cx + dx - rr * 0.25, cy - rr * 0.25, rr * 0.1, cx + dx, cy, rr * 1.25)
        gr.addColorStop(0, rgb(dark, 0.42))
        gr.addColorStop(0.7, rgb(dark, 0.16))
        gr.addColorStop(0.86, rgb(lite, 0.3))
        gr.addColorStop(1, rgb(lite, 0))
        x.fillStyle = gr
        x.beginPath()
        x.ellipse(cx + dx, cy, rr * 1.3, rr * 1.15, 0, 0, Math.PI * 2)
        x.fill()
      })
    }
  } else if (kind === 'news') {
    // une grande tempête ovale
    const cx = r() * TW
    const cy = TH * (0.38 + r() * 0.24)
    const rx = 22 + r() * 14
    both((dx) => {
      const gr = x.createRadialGradient(cx + dx, cy, 1, cx + dx, cy, rx)
      gr.addColorStop(0, rgb(lite, 0.95))
      gr.addColorStop(0.45, rgb(alt, 0.85))
      gr.addColorStop(0.8, rgb(dark, 0.45))
      gr.addColorStop(1, rgb(dark, 0))
      x.fillStyle = gr
      x.beginPath()
      x.ellipse(cx + dx, cy, rx, rx * 0.45, 0, 0, Math.PI * 2)
      x.fill()
    })
  } else {
    // nuages étirés
    for (let i = 0; i < 16; i++) {
      const cx = r() * TW
      const cy = TH * (0.12 + r() * 0.76)
      const w = 20 + r() * 60
      both((dx) => {
        const gr = x.createRadialGradient(cx + dx, cy, 0, cx + dx, cy, w)
        gr.addColorStop(0, 'rgba(255,255,255,0.55)')
        gr.addColorStop(1, 'rgba(255,255,255,0)')
        x.fillStyle = gr
        x.beginPath()
        x.ellipse(cx + dx, cy, w, w * 0.14, 0, 0, Math.PI * 2)
        x.fill()
      })
    }
  }
  x.drawImage(c, 0, 0, TW, TH, TW, 0, TW, TH)
  return c
}

/** coupe les bords vides d'un logo (fond blanc ou transparent) */
function trimmed(img: HTMLImageElement): HTMLCanvasElement | HTMLImageElement {
  try {
    const W = img.naturalWidth
    const H = img.naturalHeight
    const cv = document.createElement('canvas')
    cv.width = W
    cv.height = H
    const g = cv.getContext('2d', { willReadFrequently: true })!
    g.drawImage(img, 0, 0)
    const d = g.getImageData(0, 0, W, H).data
    let x0 = W
    let y0 = H
    let x1 = -1
    let y1 = -1
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const i = (y * W + x) * 4
        if (d[i + 3] < 16 || (d[i] > 244 && d[i + 1] > 244 && d[i + 2] > 244)) continue
        if (x < x0) x0 = x
        if (x > x1) x1 = x
        if (y < y0) y0 = y
        if (y > y1) y1 = y
      }
    if (x1 < 0) return img
    const out = document.createElement('canvas')
    out.width = x1 - x0 + 1
    out.height = y1 - y0 + 1
    const o = out.getContext('2d')!
    o.drawImage(cv, x0, y0, out.width, out.height, 0, 0, out.width, out.height)
    // le fond blanc du logo devient transparent (sinon un rectangle blanc se voit sur la planète)
    const px = o.getImageData(0, 0, out.width, out.height)
    const q = px.data
    for (let i = 0; i < q.length; i += 4) {
      const m = Math.min(q[i], q[i + 1], q[i + 2])
      if (m > 225) q[i + 3] = Math.round(q[i + 3] * clamp((255 - m) / 30, 0, 1))
    }
    o.putImageData(px, 0, 0)
    return out
  } catch {
    return img
  }
}

export function galaxySection(ctx: GalaxyContext): HTMLElement {
  const s = document.createElement('section')
  s.className = 'st-sec st-sec-galaxy'
  s.dataset.sec = 'galaxy'
  const l = ctx.lesson
  const acc = l.demo ? [] : zhihuAccounts(l)

  if (!acc.length) {
    s.innerHTML = `
      <div class="st-head gx-head"><h1>答主星系</h1></div>
      <div class="gx-empty"><b>${l.demo ? '课程做好后，这里会出现值得你关注的知乎答主' : '这节课里还没有可以推荐的知乎答主'}</b><p>${
        l.demo
          ? '现在看到的是示例课程，里面的名字不是真实的知乎用户，所以这里先不显示。'
          : '刘看山读到的讨论里没有署名的知乎答主。我们不会编造账号，等有了真实来源再来看看。'
      }</p></div>`
    return s
  }

  const links = linksOf(acc)
  s.innerHTML = `
    <div class="gx-world">
      <canvas class="gx-cv" aria-hidden="true"></canvas>
      <header class="gx-title">
        <h1>答主星系</h1>
        <p><b>${acc.length} 位知乎答主</b><span> · </span><span>点一颗星球</span></p>
      </header>
      <div class="gx-sr" role="list" aria-label="答主">${acc
        .map((a, i) => `<button type="button" role="listitem" class="gx-pick" data-i="${i}">${esc(a.name)}，${KIND[a.kind].label}</button>`)
        .join('')}</div>
      <aside class="gx-card" aria-live="polite" hidden></aside>
    </div>`

  const world = s.querySelector<HTMLElement>('.gx-world')!
  const cv = s.querySelector<HTMLCanvasElement>('.gx-cv')!
  const card = s.querySelector<HTMLElement>('.gx-card')!
  const g = cv.getContext('2d')!
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches

  /* ----- le monde ----- */
  let seed = 11
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  const gauss = () => (rnd() + rnd() + rnd() - 1.5) / 1.5

  const planets = acc.map((a, i) => ({
    a,
    r: 3 + i * 0.82 + rnd() * 0.3,
    ang: i * 2.39996 + 0.6,
    tiltY: (rnd() - 0.5) * 0.4,
    // chaque orbite a son propre plan : certaines planètes passent au-dessus, d'autres en dessous
    incl: (i % 2 ? -1 : 1) * (0.14 + rnd() * 0.36),
    node: rnd() * Math.PI * 2,
    phase: rnd(),
    size: i < 3 ? 0.5 - i * 0.04 : 0.32 - Math.min(i, 11) * 0.006,
    color: COLOR[a.kind],
    ring: i < 3,
    tex: makeTex(a.kind, mix(COLOR[a.kind], [rnd() * 255, rnd() * 255, rnd() * 255], 0.18), Math.floor(rnd() * 1e9)),
    spin: 0.025 + rnd() * 0.035,
    ringTilt: -0.15 - rnd() * 0.4,
    bands: [
      [1.35, 1.5, 0.35],
      [1.56, 1.86, 0.62],
      [1.93, 2.02, 0.4],
      [2.08, 2.3, 0.22],
    ] as [number, number, number][],
    born: 0.9 + i * 0.24,
    pos: [0, 0, 0] as [number, number, number],
    sx: 0,
    sy: 0,
    sr: 0,
    depth: 0,
    alpha: 0,
  }))
  const outer = planets[planets.length - 1].r + 1.4

  // la poussière : 3 bras en spirale
  const N = matchMedia('(max-width: 600px)').matches ? 520 : 900
  const dust = Array.from({ length: N }, () => {
    const t = rnd() ** 0.8
    const arm = Math.floor(rnd() * 3)
    const rr = 0.9 + t * outer
    return {
      r: rr,
      a: (arm * Math.PI * 2) / 3 + t * 3.4 + gauss() * 0.35,
      y: gauss() * 0.18 * (1.2 - t),
      size: 0.6 + rnd() * 1.4,
      c: rnd() < 0.7 ? [120 + rnd() * 60, 150 + rnd() * 60, 255] : [190 + rnd() * 40, 150 + rnd() * 40, 255],
      tw: rnd() * 6.28,
    }
  })

  // d'autres galaxies, plus loin : en dessous, au-dessus, derrière, chacune penchée à sa façon
  const FAR = [
    { c: [-16, -3.5, -9], rx: 0.9, ry: 0.4, size: 4.2, tint: [110, 140, 255] },
    { c: [17, -4.5, 2], rx: -0.5, ry: 1.9, size: 4.6, tint: [160, 120, 255] },
    { c: [-3, -5, -19], rx: 0.25, ry: 2.6, size: 5.5, tint: [100, 150, 255] },
    { c: [-13, 5, 11], rx: -1.1, ry: 0.8, size: 3.4, tint: [190, 130, 240] },
    { c: [12, 4.5, -15], rx: 1.3, ry: -0.6, size: 3.2, tint: [120, 160, 255] },
  ].map((G) => {
    const n = matchMedia('(max-width: 600px)').matches ? 110 : 220
    const cx = Math.cos(G.rx)
    const sx = Math.sin(G.rx)
    const cy = Math.cos(G.ry)
    const sy = Math.sin(G.ry)
    const pts = Array.from({ length: n }, () => {
      const t = rnd() ** 0.7
      const arm = Math.floor(rnd() * 2)
      const a = arm * Math.PI + t * 4 + gauss() * 0.3
      const r = t * G.size
      let x = Math.cos(a) * r
      let y = gauss() * 0.12 * (1.1 - t) * G.size * 0.3
      let z = Math.sin(a) * r
      // penche le disque (autour de x puis de y)
      const y1 = y * cx - z * sx
      z = y * sx + z * cx
      y = y1
      const x1 = x * cy + z * sy
      z = -x * sy + z * cy
      x = x1
      return {
        p: [G.c[0] + x, G.c[1] + y, G.c[2] + z],
        size: 0.5 + rnd() * 1.2,
        c: mix(G.tint, [255, 255, 255], rnd() * 0.4),
        tw: rnd() * 6.28,
      }
    })
    return { c: G.c, size: G.size, tint: G.tint, pts }
  })

  /* ----- la caméra ----- */
  const cam = { yaw: 0, pitch: 0.5, dist: 15, tx: 0, ty: 0, tz: 0, ox: 0, oy: 0 }
  const want = { ...cam }
  let W = 0
  let H = 0
  let dpr = 1
  let f = 1
  let phone = false

  function size() {
    // téléphone : la scène passe sous la ligne du haut ; on mesure cette ligne et le milieu de la mention démo
    const top = s.closest('.st-main')?.querySelector<HTMLElement>(':scope > .st-top')
    const note = top?.querySelector<HTMLElement>('.st-demo-note')
    if (top && window.innerWidth < 700) {
      const tr = top.getBoundingClientRect()
      const bar = tr.height < 8 ? 0 : Math.round(tr.height)
      const nr = note && note.offsetParent ? note.getBoundingClientRect() : tr
      s.style.setProperty('--gx-bar', `${bar}px`)
      s.style.setProperty('--gx-mid', bar ? `${Math.round(nr.top + nr.height / 2 - tr.top)}px` : '14px')
      s.style.setProperty('--gx-tt', `${bar ? bar + 2 : 30}px`)
    }
    // la scène descend jusqu'en bas de l'écran
    const top0 = world.getBoundingClientRect().top + window.scrollY
    if (world.getBoundingClientRect().width) world.style.height = `${Math.max(420, Math.round(window.innerHeight - top0))}px`
    const r = world.getBoundingClientRect()
    if (!r.width) return
    W = r.width
    H = r.height
    phone = W < 700
    dpr = Math.min(2, window.devicePixelRatio || 1)
    cv.width = Math.round(W * dpr)
    cv.height = Math.round(H * dpr)
    g.setTransform(dpr, 0, 0, dpr, 0, 0)
    f = Math.min(W * (phone ? 1.55 : 1.05), H * 1.25)
  }

  // téléphone, vue d'ensemble : la galaxie s'étire en hauteur pour remplir l'écran (les planètes restent rondes)
  const ST = { x: 1, y: 1 }
  /** monde → écran : [x, y, échelle, profondeur] */
  const P = [0, 0, 0, 0]
  function project(x: number, y: number, z: number) {
    const dx = x - cam.tx
    const dy = y - cam.ty
    const dz = z - cam.tz
    const cy = Math.cos(cam.yaw)
    const sy = Math.sin(cam.yaw)
    const x1 = dx * cy - dz * sy
    const z1 = dx * sy + dz * cy
    const cp = Math.cos(cam.pitch)
    const sp = Math.sin(cam.pitch)
    const y2 = dy * cp + z1 * sp
    const z2 = -dy * sp + z1 * cp + cam.dist
    const zz = Math.max(0.3, z2)
    const k = f / zz
    P[0] = W / 2 + cam.ox + x1 * k * ST.x
    P[1] = H / 2 + cam.oy - y2 * k * ST.y
    P[2] = k
    P[3] = zz
    return P
  }
  // plus c'est loin, plus ça se fond dans le blanc
  const fog = (z: number) => clamp(1 - Math.max(0, z - cam.dist + 2) / 20, 0.16, 1)

  /* ----- état ----- */
  let t0 = 0
  let clock = 0
  let speed = 1
  let sel = -1
  let hover = -1
  let raf = 0
  let last = 0
  let visible = false
  let dragging = false
  let moved = 0
  let vyaw = 0
  let vpitch = 0
  // tourner à la main : en vue d'ensemble (upitch), et autour de la planète regardée (fyaw, fpitch)
  let upitch = 0.52
  let fyaw = 0
  let fpitch = 0
  let px = 0
  const par = { x: 0, y: 0, tx: 0, ty: 0 }
  let py = 0

  function planetPos(p: (typeof planets)[number], time: number) {
    const a = p.ang + time * (0.16 / Math.sqrt(p.r))
    // sur téléphone, les orbites se resserrent : tout tient dans l'écran étroit, en plus grand
    const pr = phone ? 1.6 + (p.r - 3) * 0.3 : p.r
    const x0 = Math.cos(a) * pr
    const z0 = Math.sin(a) * pr
    const cn = Math.cos(p.node)
    const sn = Math.sin(p.node)
    const along = x0 * cn + z0 * sn
    const perp = -x0 * sn + z0 * cn
    const ph = perp * Math.cos(p.incl)
    p.pos[0] = along * cn - ph * sn
    p.pos[2] = along * sn + ph * cn
    p.pos[1] = perp * Math.sin(p.incl) + Math.sin(a + p.phase) * p.tiltY
  }

  /* ----- dessin ----- */

  // toi, au centre : le logo de ton entreprise, seul, comme une petite plaque découpée en 3D (bord blanc fin,
  // tranche, reflet qui glisse). Il flotte face à la caméra avec un léger balancement et suit sa perspective.
  // Pas de logo : le nom de l'entreprise, écrit pareil.
  let plate: { face: HTMLCanvasElement; edge: HTMLCanvasElement; sheen: HTMLCanvasElement } | null = null

  function buildPlate(src: CanvasImageSource, sw: number, sh: number) {
    const k = Math.min(560 / sw, 240 / sh, 6)
    const w = Math.max(1, Math.round(sw * k))
    const h = Math.max(1, Math.round(sh * k))
    const pad = 18
    const PW = w + pad * 2
    const PH = h + pad * 2
    const mk = () => {
      const c = document.createElement('canvas')
      c.width = PW
      c.height = PH
      return c
    }
    // la silhouette du logo, élargie de r pixels, d'une seule couleur
    const sil = (r: number, color: string) => {
      const c = mk()
      const x = c.getContext('2d')!
      for (let i = 0; i < 28; i++) {
        const an = (i / 28) * Math.PI * 2
        x.drawImage(src, pad + Math.cos(an) * r, pad + Math.sin(an) * r, w, h)
      }
      x.drawImage(src, pad, pad, w, h)
      x.globalCompositeOperation = 'source-in'
      x.fillStyle = color
      x.fillRect(0, 0, PW, PH)
      return c
    }
    const face = mk()
    const f = face.getContext('2d')!
    f.drawImage(sil(pad * 0.8, '#c3d0ef'), 0, 0)
    f.drawImage(sil(pad * 0.62, '#ffffff'), 0, 0)
    f.drawImage(src, pad, pad, w, h)
    plate = { face, edge: sil(pad * 0.8, '#97a8d4'), sheen: mk() }
  }

  if (ctx.logo) {
    const im = new Image()
    im.crossOrigin = 'anonymous'
    im.onload = () => {
      const t = trimmed(im)
      buildPlate(t, t.width, t.height)
    }
    im.onerror = () => nameLogo()
    im.src = ctx.logo
  } else nameLogo()

  function nameLogo() {
    const name = cut(ctx.company || '你', 10)
    const c = document.createElement('canvas')
    const x = c.getContext('2d')!
    const font = '900 120px "PingFang SC", "Microsoft YaHei", system-ui, sans-serif'
    x.font = font
    c.width = Math.ceil(x.measureText(name).width) + 8
    c.height = 150
    x.font = font
    x.fillStyle = '#1f3f8f'
    x.textBaseline = 'middle'
    x.fillText(name, 4, 78)
    buildPlate(c, c.width, c.height)
  }

  function drawCore(x: number, y: number, R: number, time: number, intro0: number) {
    // le logo ne s'étire pas
    const sx0 = ST.x
    const sy0 = ST.y
    ST.x = ST.y = 1
    try {
      drawCore0(x, y, R, time, intro0)
    } finally {
      ST.x = sx0
      ST.y = sy0
    }
  }
  function drawCore0(x: number, y: number, R: number, time: number, intro0: number) {
    // quand on regarde une planète, le centre s'efface un peu
    const intro = intro0 * (sel >= 0 ? 0.45 : 1)
    // sa lumière (c'est elle qui éclaire les planètes)
    const halo = g.createRadialGradient(x, y, R * 0.3, x, y, R * 2.8)
    halo.addColorStop(0, `rgba(90,140,255,${0.3 * intro})`)
    halo.addColorStop(1, 'rgba(90,140,255,0)')
    g.fillStyle = halo
    g.beginPath()
    g.arc(x, y, R * 2.8, 0, Math.PI * 2)
    g.fill()
    if (!plate || intro <= 0.01) return
    const { face, edge, sheen } = plate
    // l'orientation : face à la caméra, penchée à moitié comme elle, avec un balancement lent
    const toCam = Math.atan2(-Math.sin(cam.yaw), -Math.cos(cam.yaw))
    const psi = toCam + (still ? 0 : Math.sin(time * 0.45) * 0.42)
    const th = cam.pitch * 0.5
    const n = [Math.sin(psi) * Math.cos(th), Math.sin(th), Math.cos(psi) * Math.cos(th)]
    const u = [-Math.cos(psi), 0, Math.sin(psi)]
    const v = [-Math.sin(psi) * Math.sin(th), Math.cos(th), -Math.cos(psi) * Math.sin(th)]
    const widthW = Math.min(3.1, (1.5 * face.width) / face.height)
    const s = widthW / face.width
    const thick = 0.16
    const layer = (img: HTMLCanvasElement, d: number) => {
      const c = [-n[0] * d, -n[1] * d, -n[2] * d]
      const p0 = project(c[0], c[1], c[2]).slice()
      const pu = project(c[0] + u[0], c[1] + u[1], c[2] + u[2]).slice()
      const pv = project(c[0] + v[0], c[1] + v[1], c[2] + v[2]).slice()
      g.setTransform(dpr * (pu[0] - p0[0]) * s, dpr * (pu[1] - p0[1]) * s, -dpr * (pv[0] - p0[0]) * s, -dpr * (pv[1] - p0[1]) * s, dpr * p0[0], dpr * p0[1])
      g.drawImage(img, -img.width / 2, -img.height / 2)
    }
    g.save()
    g.globalAlpha = intro
    // la tranche : des couches de l'arrière vers l'avant, plus sombres au fond
    const N = 12
    for (let i = N; i >= 1; i--) {
      g.globalAlpha = intro * (0.55 + 0.45 * (1 - i / N))
      layer(edge, (thick * i) / N)
    }
    // la face, avec un reflet qui glisse quand elle tourne
    const sx = sheen.getContext('2d')!
    sx.globalCompositeOperation = 'copy'
    sx.drawImage(face, 0, 0)
    sx.globalCompositeOperation = 'source-atop'
    const pos = 0.5 + Math.sin(psi - toCam) * 1.1 + Math.sin(th) * 0.3
    const gx = sheen.width * pos
    const gr = sx.createLinearGradient(gx - sheen.width * 0.35, 0, gx + sheen.width * 0.35, sheen.height)
    gr.addColorStop(0, 'rgba(255,255,255,0)')
    gr.addColorStop(0.5, 'rgba(255,255,255,0.55)')
    gr.addColorStop(1, 'rgba(255,255,255,0)')
    sx.fillStyle = gr
    sx.fillRect(0, 0, sheen.width, sheen.height)
    g.globalAlpha = intro
    layer(sheen, 0)
    g.restore()
    g.setTransform(dpr, 0, 0, dpr, 0, 0)
  }

  /** une planète : sa surface (tournée en tranches pour l'effet de sphère), éclairée par toi (le centre) */
  function drawPlanet(p: (typeof planets)[number], x: number, y: number, R: number, a: number, focus: number, lx: number, ly: number, time: number) {
    const light = mix(p.color, WHITE, 0.45)
    // halo
    const glow = g.createRadialGradient(x, y, R * 0.9, x, y, R * (1.9 + focus * 0.7))
    glow.addColorStop(0, rgb(light, (0.35 + focus * 0.3) * a))
    glow.addColorStop(1, rgb(light, 0))
    g.fillStyle = glow
    g.beginPath()
    g.arc(x, y, R * (1.9 + focus * 0.7), 0, Math.PI * 2)
    g.fill()
    if (p.ring) ringHalf(p, x, y, R, a, true)
    g.save()
    // la surface est posée opaque (les tranches se chevauchent : en transparence, leurs bords feraient des rayures) ;
    // le lointain est ensuite pâli vers le blanc de la page
    g.globalAlpha = 1
    g.beginPath()
    g.arc(x, y, R, 0, Math.PI * 2)
    g.clip()
    // la surface : tranches verticales, la longitude suit l'arc de la sphère (bords serrés, centre étiré)
    const tex = p.tex
    const TW = tex.width / 2
    const TH = tex.height
    const spin = (time * p.spin + p.phase) % 1
    const n = R > 40 ? 28 : R > 14 ? 16 : 8
    // tranches posées sur des pixels entiers, qui se chevauchent d'un pixel : pas de fines rayures entre elles
    const X0 = Math.floor(x - R)
    const X1 = Math.ceil(x + R)
    const step = Math.max(1, Math.ceil((X1 - X0) / n))
    for (let px0 = X0; px0 < X1; px0 += step) {
      const px1 = Math.min(X1, px0 + step)
      const s0 = clamp((px0 - x) / R, -1, 1)
      const s1 = clamp((px1 - x) / R, -1, 1)
      const l0 = Math.asin(s0)
      const l1 = Math.asin(s1)
      const u0 = (((l0 / (Math.PI * 2) + spin) % 1) + 1) % 1
      const sw = ((l1 - l0) / (Math.PI * 2)) * TW
      g.drawImage(tex, u0 * TW, 0, Math.max(0.5, sw), TH, px0, Math.floor(y - R), px1 - px0 + 1, Math.ceil(R * 2) + 1)
    }
    // jour et nuit : la lumière vient de toi
    const sh = g.createRadialGradient(x + lx * R * 0.55, y + ly * R * 0.55, R * 0.15, x + lx * R * 0.2, y + ly * R * 0.2, R * 1.5)
    sh.addColorStop(0, 'rgba(255,255,255,0.28)')
    sh.addColorStop(0.42, 'rgba(255,255,255,0)')
    sh.addColorStop(0.78, 'rgba(14,22,60,0.38)')
    sh.addColorStop(1, 'rgba(14,22,60,0.62)')
    g.fillStyle = sh
    g.fillRect(x - R, y - R, R * 2, R * 2)
    // brume : plus c'est loin, plus ça se fond dans le blanc
    if (a < 0.98) {
      g.fillStyle = `rgba(255,255,255,${Math.min(1, (1 - a) * 0.9)})`
      g.fillRect(x - R, y - R, R * 2, R * 2)
    }
    g.restore()
    // l'atmosphère : un liseré clair côté lumière
    g.save()
    g.globalAlpha = a
    const rim = g.createLinearGradient(x + lx * R, y + ly * R, x - lx * R, y - ly * R)
    rim.addColorStop(0, rgb(mix(p.color, WHITE, 0.6), 0.95))
    rim.addColorStop(0.6, rgb(light, 0.15))
    rim.addColorStop(1, rgb(light, 0))
    g.strokeStyle = rim
    g.lineWidth = Math.max(1, R * 0.07)
    g.beginPath()
    g.arc(x, y, R * 0.985, 0, Math.PI * 2)
    g.stroke()
    g.restore()
    if (p.ring) ringHalf(p, x, y, R, a, false)
  }

  // l'anneau, en plusieurs bandes avec des vides : moitié arrière avant la sphère, moitié avant après
  function ringHalf(p: (typeof planets)[number], x: number, y: number, R: number, a: number, behind: boolean) {
    const tilt = Math.max(0.12, Math.abs(Math.sin(cam.pitch + 0.25)) * 0.85)
    const c = mix(p.color, WHITE, 0.5)
    for (const [r0, r1, al] of p.bands) {
      g.strokeStyle = rgb(c, al * a)
      g.lineWidth = Math.max(0.6, (r1 - r0) * R)
      const rr = ((r0 + r1) / 2) * R
      g.beginPath()
      g.ellipse(x, y, rr, rr * tilt, p.ringTilt, behind ? Math.PI : 0, behind ? Math.PI * 2 : Math.PI)
      g.stroke()
    }
  }

  function frame(now: number) {
    raf = 0
    if (!visible || document.hidden) return
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 0
    last = now
    const T = (now - t0) / 1000
    const intro = still ? 1 : ease(T / 2.6)

    // le temps ralentit quand on regarde une planète
    speed += ((sel >= 0 ? 0.08 : 1) - speed) * (1 - Math.exp(-dt * 3))
    clock += dt * speed * (still ? 0 : 1)

    // la caméra
    if (!dragging) {
      // l'élan, après avoir lâché
      if (Math.abs(vyaw) > 0.0005 || Math.abs(vpitch) > 0.0005) {
        turn(vyaw, vpitch)
        vyaw *= 0.94
        vpitch *= 0.94
      } else if (sel < 0 && !still) want.yaw += dt * 0.035
    }
    planets.forEach((p) => planetPos(p, clock))
    if (sel >= 0) {
      const p = planets[sel]
      want.tx = p.pos[0]
      want.ty = p.pos[1]
      want.tz = p.pos[2]
      want.dist = 2.2 + p.size * 5
      want.pitch = 0.3 + fpitch
      // la caméra se place à l'extérieur de l'orbite : le centre reste derrière la planète, un peu sur le côté
      const yaw = Math.atan2(-p.pos[0], -p.pos[2]) + (phone ? 0.5 : 0.6) + fyaw
      want.yaw = cam.yaw + Math.atan2(Math.sin(yaw - cam.yaw), Math.cos(yaw - cam.yaw))
      want.ox = phone ? 0 : -W * 0.17
      want.oy = phone ? -H * 0.17 : 0
    } else {
      want.tx = want.ty = want.tz = 0
      want.dist = phone ? 11 : 21
      // téléphone : on regarde plus du dessus, la galaxie s'arrondit et remplit l'écran en hauteur
      want.pitch = clamp(upitch + (phone ? 0.82 : 0), -1.45, 1.45)
      want.ox = 0
      want.oy = phone ? H * 0.02 : -H * 0.01
    }
    const k = still ? 1 : 1 - Math.exp(-dt * 3.2)
    for (const key of ['yaw', 'pitch', 'dist', 'tx', 'ty', 'tz', 'ox', 'oy'] as const) cam[key] += (want[key] - cam[key]) * k
    const wantSx = phone && sel < 0 ? 0.9 : 1
    const wantSy = phone && sel < 0 ? 1.7 : 1
    ST.x += (wantSx - ST.x) * k
    ST.y += (wantSy - ST.y) * k
    // l'arrivée : de haut et de loin, en tournant
    const camDist = cam.dist + (1 - intro) * 32
    // la scène suit un peu le curseur
    const kp = 1 - Math.exp(-dt * 2.5)
    par.x += (par.tx - par.x) * kp
    par.y += (par.ty - par.y) * kp
    const camPitch = cam.pitch + (1 - intro) * 0.75 + par.y * 0.07
    const camYaw = cam.yaw - (1 - intro) * 1.3 + par.x * 0.12
    const save = [cam.dist, cam.pitch, cam.yaw]
    cam.dist = camDist
    cam.pitch = camPitch
    cam.yaw = camYaw

    g.clearRect(0, 0, W, H)

    // la poussière
    const spin = clock * 0.03
    const spread = 0.35 + intro * 0.65
    for (const d of dust) {
      const a = d.a + spin / Math.sqrt(d.r * 0.3 + 0.4)
      const rr = d.r * spread * (phone ? 0.42 : 1)
      const q = project(Math.cos(a) * rr, d.y, Math.sin(a) * rr)
      if (q[3] < 0.4) continue
      const al = fog(q[3]) * (0.55 + 0.45 * Math.sin(d.tw + T * 1.3)) * intro * (sel >= 0 ? 0.6 : 1)
      if (al < 0.03) continue
      const sz = Math.min(2.4, Math.max(0.6, d.size * q[2] * 0.012))
      g.fillStyle = rgb(d.c, al * 0.8)
      g.fillRect(q[0] - sz / 2, q[1] - sz / 2, sz, sz)
    }

    // les galaxies lointaines : un cœur qui luit, puis leurs étoiles
    for (const G of FAR) {
      const q = project(G.c[0], G.c[1], G.c[2])
      if (q[3] < 0.6) continue
      const al = Math.max(0.45, fog(q[3])) * intro * (sel >= 0 ? 0.55 : 1)
      const R = Math.max(8, G.size * q[2] * 0.3)
      const hg = g.createRadialGradient(q[0], q[1], 0, q[0], q[1], R)
      hg.addColorStop(0, rgb(mix(G.tint, [255, 255, 255], 0.35), 0.75 * al))
      hg.addColorStop(0.25, rgb(G.tint, 0.22 * al))
      hg.addColorStop(1, rgb(G.tint, 0))
      g.fillStyle = hg
      g.fillRect(q[0] - R, q[1] - R, R * 2, R * 2)
      for (const d of G.pts) {
        const s2 = project(d.p[0], d.p[1], d.p[2])
        if (s2[3] < 0.4) continue
        const a2 = Math.max(0.45, fog(s2[3])) * (0.6 + 0.4 * Math.sin(d.tw + T)) * intro * (sel >= 0 ? 0.55 : 1)
        if (a2 < 0.03) continue
        const sz = Math.min(2.4, Math.max(0.9, d.size * s2[2] * 0.016))
        g.fillStyle = rgb(d.c, a2 * 0.75)
        g.fillRect(s2[0] - sz / 2, s2[1] - sz / 2, sz, sz)
      }
    }

    // les corps : position écran, profondeur
    const core = project(0, 0, 0)
    const coreX = core[0]
    const coreY = core[1]
    const coreR = 1.3 * core[2]
    const coreZ = core[3]
    planets.forEach((p, i) => {
      const q = project(p.pos[0], p.pos[1], p.pos[2])
      const age = still ? 1 : (T - p.born) / 0.8
      p.sx = q[0]
      p.sy = q[1]
      p.sr = p.size * q[2] * (age <= 0 ? 0 : back(age))
      p.depth = q[3]
      const dim = sel >= 0 && sel !== i && !linked(sel, i) ? 0.28 : sel >= 0 && sel !== i ? 0.55 : 1
      p.alpha = fog(q[3]) * dim * clamp(age * 2, 0, 1)
    })

    // les lignes : toi → chaque 答主
    planets.forEach((p, i) => {
      const k2 = still ? 1 : ease((T - p.born - 0.15) / 0.7)
      if (k2 <= 0) return
      const on = sel < 0 || sel === i ? 1 : 0.2
      const x = coreX + (p.sx - coreX) * k2
      const y = coreY + (p.sy - coreY) * k2
      const grad = g.createLinearGradient(coreX, coreY, p.sx, p.sy)
      grad.addColorStop(0, `rgba(60,120,255,${0.5 * on * p.alpha})`)
      grad.addColorStop(1, rgb(p.color, 0.45 * on * p.alpha))
      g.strokeStyle = grad
      g.lineWidth = sel === i ? 1.8 : 1
      g.beginPath()
      g.moveTo(coreX, coreY)
      g.lineTo(x, y)
      g.stroke()
      if (k2 >= 1 && !still && on === 1) {
        const u = (T * 0.35 + i * 0.23) % 1
        g.fillStyle = rgb(p.color, 0.8 * p.alpha)
        g.beginPath()
        g.arc(coreX + (p.sx - coreX) * u, coreY + (p.sy - coreY) * u, 1.6, 0, Math.PI * 2)
        g.fill()
      }
    })
    // entre deux 答主 qui parlent de la même chose : un arc
    for (const ln of links) {
      const A = planets[ln.a]
      const B = planets[ln.b]
      const k2 = still ? 1 : ease((T - Math.max(A.born, B.born) - 0.5) / 0.9)
      if (k2 <= 0) continue
      const on = sel < 0 ? 0.55 : sel === ln.a || sel === ln.b ? 1 : 0.1
      const mx = (A.sx + B.sx) / 2
      const my = (A.sy + B.sy) / 2 - Math.hypot(B.sx - A.sx, B.sy - A.sy) * 0.22
      g.strokeStyle = `rgba(255,150,70,${on * Math.min(A.alpha, B.alpha) * 0.9})`
      g.lineWidth = 1.2
      g.setLineDash([3, 5])
      g.lineDashOffset = still ? 0 : -T * 14
      g.beginPath()
      g.moveTo(A.sx, A.sy)
      // tracé partiel : on coupe la courbe à k2
      const steps = 24
      for (let j = 1; j <= Math.round(steps * k2); j++) {
        const u = j / steps
        const x = (1 - u) ** 2 * A.sx + 2 * (1 - u) * u * mx + u * u * B.sx
        const y = (1 - u) ** 2 * A.sy + 2 * (1 - u) * u * my + u * u * B.sy
        g.lineTo(x, y)
      }
      g.stroke()
      g.setLineDash([])
    }

    // les corps, du plus loin au plus proche
    const order = planets.map((_, i) => i).sort((a, b) => planets[b].depth - planets[a].depth)
    let coreDrawn = false
    for (const i of order) {
      const p = planets[i]
      if (!coreDrawn && p.depth < coreZ) {
        drawCore(coreX, coreY, coreR, T, intro)
        coreDrawn = true
      }
      if (p.sr <= 0.3) continue
      const focus = sel === i ? 1 : hover === i ? 0.6 : 0
      // la lumière vient de toi (le centre) : direction à l'écran, plus un peu de face si tu es devant
      let lx = coreX - p.sx
      let ly = coreY - p.sy
      const ll = Math.hypot(lx, ly) || 1
      const front = clamp((p.depth - coreZ) / 6, -1, 1)
      const k3 = 1 - Math.max(0, front) * 0.6
      lx = (lx / ll) * k3
      ly = (ly / ll) * k3
      drawPlanet(p, p.sx, p.sy, p.sr, p.alpha, focus, lx, ly, T)
    }
    if (!coreDrawn) drawCore(coreX, coreY, coreR, T, intro)

    // les noms (rien d'autre) ; cachés quand on regarde une planète (la fiche le dit)
    g.textAlign = 'center'
    g.font = `600 ${phone ? 11 : 12}px "PingFang SC", "Microsoft YaHei", system-ui, sans-serif`
    const nameA = 1 - clamp((cam.dist < 8 ? 1 : 0) + (sel >= 0 ? 1 : 0), 0, 1)
    planets.forEach((p, i) => {
      if (p.sr <= 1) return
      // caché derrière toi : pas de nom par-dessus
      if (p.depth > coreZ && Math.hypot(p.sx - coreX, p.sy - coreY) < coreR + 12) return
      const a = p.alpha * (hover === i ? 1 : 0.85) * (sel >= 0 ? 0 : nameA)
      if (a < 0.05) return
      g.fillStyle = `rgba(28,42,74,${a})`
      g.fillText(cut(p.a.name, 10), p.sx, p.sy + p.sr + (p.ring ? 20 : 16))
    })
    if (sel < 0) {
      g.fillStyle = `rgba(31,79,209,${0.9 * intro})`
      g.font = `800 ${phone ? 12 : 13}px "PingFang SC", "Microsoft YaHei", system-ui, sans-serif`
      g.fillText('你', coreX, coreY + core[2] * 0.5 + 18)
    }

    cam.dist = save[0]
    cam.pitch = save[1]
    cam.yaw = save[2]
    // la fiche suit la planète (bureau) : collée à sa droite
    if (sel >= 0 && !phone) {
      const p = planets[sel]
      card.style.setProperty('--x', `${Math.round(p.sx + p.sr * 2.4 + 24)}px`)
      card.style.setProperty('--y', `${Math.round(p.sy)}px`)
    }
    raf = requestAnimationFrame(frame)
  }

  const linked = (a: number, b: number) => links.some((ln) => (ln.a === a && ln.b === b) || (ln.a === b && ln.b === a))

  function kick() {
    if (!raf && visible) {
      last = 0
      raf = requestAnimationFrame(frame)
    }
  }

  /* ----- la fiche ----- */
  let closeTimer = 0
  function pick(i: number) {
    if (i === sel) return
    clearTimeout(closeTimer)
    sel = i
    vyaw = vpitch = 0
    fyaw = fpitch = 0
    world.classList.toggle('is-focus', i >= 0)
    if (i < 0) {
      card.classList.remove('is-in')
      closeTimer = window.setTimeout(() => (card.hidden = true), 380)
      return
    }
    const a = acc[i]
    const top = [...a.pieces].sort((x, y) => y.votes - x.votes)[0]
    const peers = links.filter((ln) => ln.a === i || ln.b === i).map((ln) => acc[ln.a === i ? ln.b : ln.a].name)
    const search = `https://www.zhihu.com/search?type=people&q=${encodeURIComponent(a.name)}`
    card.style.setProperty('--k', rgb(COLOR[a.kind]))
    card.innerHTML = `
      <button type="button" class="gx-x" aria-label="返回星系">×</button>
      <h2>${esc(a.name)}</h2>
      <p class="gx-kind"><mark>${KIND[a.kind].label}</mark>${a.votes ? `<span>${a.votes.toLocaleString('zh-CN')} 赞同</span>` : ''}</p>
      <p class="gx-quote">「${esc(cut(top.text, 46))}」</p>
      ${peers.length ? `<p class="gx-peers">也聊这个：${peers.map(esc).join('、')}</p>` : ''}
      <div class="gx-acts">
        ${a.url ? `<a class="gx-go" href="${esc(a.url)}" target="_blank" rel="noopener noreferrer">看TA的回答 ${ARROW}</a>` : ''}
        <a class="gx-go${a.url ? ' is-soft' : ''}" href="${esc(search)}" target="_blank" rel="noopener noreferrer">在知乎找TA ${ARROW}</a>
      </div>`
    card.hidden = false
    card.classList.remove('is-in')
    void card.offsetWidth
    // la fiche arrive quand la caméra a presque fini son voyage
    window.setTimeout(() => sel === i && card.classList.add('is-in'), still ? 0 : 420)
    card.querySelector('.gx-x')!.addEventListener('click', () => pick(-1))
  }

  /* ----- souris, doigt, clavier ----- */
  function hit(x: number, y: number) {
    let best = -1
    let bd = Infinity
    planets.forEach((p, i) => {
      if (p.sr <= 0.5 || p.alpha < 0.1) return
      const d = Math.hypot(p.sx - x, p.sy - y)
      if (d < Math.max(p.sr * 1.6, 18) && d < bd) {
        bd = d
        best = i
      }
    })
    return best
  }
  /** tourner : de gauche à droite autour de l'axe, de haut en bas par-dessus ou par-dessous la galaxie */
  function turn(dyaw: number, dpitch: number) {
    if (sel >= 0) {
      fyaw += dyaw
      fpitch = clamp(fpitch + dpitch, -1.5, 1.15)
    } else {
      want.yaw += dyaw
      upitch = clamp(upitch + dpitch, -2.07, 1.45)
    }
  }
  cv.addEventListener('pointerdown', (e) => {
    dragging = true
    moved = 0
    px = e.clientX
    py = e.clientY
    vyaw = vpitch = 0
    try {
      cv.setPointerCapture(e.pointerId)
    } catch {
      /* rien */
    }
  })
  window.addEventListener('pointermove', (e) => {
    if (dragging) {
      const dx = e.clientX - px
      const dy = e.clientY - py
      moved += Math.abs(dx) + Math.abs(dy)
      px = e.clientX
      py = e.clientY
      if (moved > 6) {
        vyaw = dx * 0.006
        vpitch = dy * 0.005
        turn(vyaw, vpitch)
      }
      return
    }
    if (e.pointerType !== 'mouse') return
    const r = cv.getBoundingClientRect()
    if (r.width) {
      par.tx = clamp(((e.clientX - r.left) / r.width) * 2 - 1, -1, 1)
      par.ty = clamp(((e.clientY - r.top) / r.height) * 2 - 1, -1, 1)
    }
    if (e.target !== cv) return
    hover = hit(e.clientX - r.left, e.clientY - r.top)
    cv.style.cursor = hover >= 0 ? 'pointer' : 'grab'
  })
  window.addEventListener('pointerup', (e) => {
    if (!dragging) return
    dragging = false
    if (moved > 6 || e.target !== cv) return
    const r = cv.getBoundingClientRect()
    const i = hit(e.clientX - r.left, e.clientY - r.top)
    pick(i === sel ? -1 : i)
  })
  s.querySelector('.gx-sr')!.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('.gx-pick')
    if (b) pick(Number(b.dataset.i))
  })
  s.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && sel >= 0) pick(-1)
  })

  /* ----- seulement quand la rubrique est à l'écran ; l'entrée rejoue à chaque visite ----- */
  window.addEventListener('st-section', (e) => {
    const on = (e as CustomEvent<string>).detail === 'galaxy'
    if (on && !visible) {
      visible = true
      requestAnimationFrame(() => {
        size()
        pick(-1)
        card.hidden = true
        t0 = performance.now()
        upitch = 0.52
        Object.assign(cam, { yaw: 0, pitch: upitch + (phone ? 0.82 : 0), dist: phone ? 11 : 21, tx: 0, ty: 0, tz: 0, ox: 0, oy: 0 })
        Object.assign(want, cam)
        world.classList.remove('is-in')
        void world.offsetWidth
        world.classList.add('is-in')
        kick()
      })
    } else if (!on) visible = false
  })
  document.addEventListener('visibilitychange', kick)
  new ResizeObserver(() => {
    if (!visible) return
    size()
    kick()
  }).observe(world)
  window.addEventListener('resize', () => {
    if (!visible) return
    size()
    kick()
  })

  return s
}
