// « 理想买家 » : une carte client à gratter (le même personnage que dans 实战演练). 4 cases, chacune nommée par ce
// qu'elle cache ; dessous, un bout de sa photo et ce qu'on apprend, tiré du cours déjà fait (Lesson.proofs,
// 出海盲点, prix). Rien n'est inventé ni demandé à l'IA.
//   1. 最在意      → le thème le plus cité
//   2. 最犹豫      → le thème aux avis les plus négatifs
//   3. 常被漏掉    → le premier 出海盲点
//   4. 预算        → le budget du cours, contre le prix du produit (sinon la 2e chose qui compte)
// Les 4 grattées, la carte tourne et montre son dos (ce qui compte pour ce client). On garde l'étape comme faite
// (localStorage) et on prévient le studio (événement « buyer-done ») pour cocher l'étape 1.

import './buyer.css'
import type { Chapter, Lesson, Visual } from './lesson'
import { adjOf } from './pitch'
import { castOf, vnAsset } from './cast'

export interface BuyerContext {
  lesson: Lesson
  market: { id: string; name: string }
  company: string
  go: (sec: string) => void
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
const ART = ['de', 'fr', 'us', 'gb', 'in']

/** les deux clients du 实战演练, par marché : copie de CAST dans ai/story.ts (mêmes noms, pour que la carte et le
 *  visual novel parlent de la même personne). Si ai/story.ts change ses personnages, changer ici aussi. */
type Seed = { name: string; age: number; city: string; look: string }
const CAST: Record<string, { f: Seed; m: Seed }> = {
  de: { f: { name: 'Anna', age: 32, city: '柏林', look: '骑自行车上班的设计师' }, m: { name: 'Lukas', age: 28, city: '慕尼黑', look: '穿户外夹克的程序员' } },
  fr: { f: { name: 'Camille', age: 30, city: '巴黎', look: '时髦的编辑' }, m: { name: 'Louis', age: 26, city: '里昂', look: '热爱旅行的研究生' } },
  us: { f: { name: 'Emily', age: 31, city: '纽约', look: '背着双肩包的上班族' }, m: { name: 'Jake', age: 27, city: '洛杉矶', look: '穿连帽衫的大学生' } },
  gb: { f: { name: 'Olivia', age: 29, city: '伦敦', look: '穿风衣的白领' }, m: { name: 'Oliver', age: 35, city: '曼彻斯特', look: '戴眼镜的工程师' } },
  in: { f: { name: 'Priya', age: 27, city: '孟买', look: '外企白领' }, m: { name: 'Arjun', age: 33, city: '班加罗尔', look: '科技公司经理' } },
  kr: { f: { name: '智媛', age: 29, city: '首尔', look: '关注潮流的白领' }, m: { name: '敏俊', age: 34, city: '釜山', look: '爱露营的上班族' } },
  gz: { f: { name: '陈晓琳', age: 28, city: '', look: '爱逛小红书的白领' }, m: { name: '黄志伟', age: 35, city: '', look: '做外贸的小老板' } },
  sz: { f: { name: '林思雨', age: 26, city: '', look: '科技公司的产品经理' }, m: { name: '张子豪', age: 30, city: '', look: '爱尝鲜的程序员' } },
  hk: { f: { name: '何嘉欣', age: 30, city: '', look: '中环上班族' }, m: { name: '梁家明', age: 38, city: '', look: '常出差的经理' } },
  mo: { f: { name: '欧咏琪', age: 28, city: '', look: '酒店行业白领' }, m: { name: '冯俊杰', age: 36, city: '', look: '开小店的老板' } },
  dg: { f: { name: '叶敏', age: 29, city: '', look: '工厂采购主管' }, m: { name: '钟浩', age: 33, city: '', look: '精打细算的工程师' } },
  fs: { f: { name: '梁雅婷', age: 27, city: '', look: '做家居设计的白领' }, m: { name: '何锦华', age: 40, city: '', look: '开家具店的老板' } },
  bj: { f: { name: '王雪', age: 30, city: '', look: '互联网公司白领' }, m: { name: '刘洋', age: 34, city: '', look: '讲究品质的金融从业者' } },
  sh: { f: { name: '周佳怡', age: 28, city: '', look: '时髦的品牌策划' }, m: { name: '陆子轩', age: 31, city: '', look: '爱跑步的咨询顾问' } },
  hz: { f: { name: '沈清', age: 27, city: '', look: '做直播电商的运营' }, m: { name: '吴越', age: 32, city: '', look: '爱喝茶的设计师' } },
  cd: { f: { name: '杨蓉', age: 29, city: '', look: '爱美食的自由职业者' }, m: { name: '李川', age: 30, city: '', look: '周末爱露营的上班族' } },
  wh: { f: { name: '胡晓', age: 24, city: '', look: '刚毕业的研究生' }, m: { name: '万磊', age: 35, city: '', look: '精打细算的中学老师' } },
  xa: { f: { name: '秦玥', age: 28, city: '', look: '做文旅的白领' }, m: { name: '赵锐', age: 33, city: '', look: '爱户外的工程师' } },
}

/** les éléments des listes d'un chapitre, avec le titre de la liste */
const listItems = (c: Chapter | undefined) =>
  (c?.scenes ?? []).flatMap((sc) => (sc.visual.kind === 'list' ? sc.visual.items.map((it) => ({ list: (sc.visual as Extract<Visual, { kind: 'list' }>).title, ...it })) : []))


interface Card {
  /** ce qu'on retient, au dos de la carte (« titre：détail ») */
  learn: string
  /** la case : [ce qu'elle cache (écrit sur la feuille), le mot qu'on découvre dessous] */
  tag: [string, string]
}

/** une personne du 实战演练 et ses cases */
interface Person {
  g: 'f' | 'm'
  name: string
  age: number
  city: string
  look: string
  color: string
  cards: Card[]
}

export function buyerSection(c: BuyerContext) {
  const l = c.lesson
  const ch = (id: Chapter['id']) => l.chapters.find((x) => x.id === id)
  const s = document.createElement('section')
  s.className = 'st-sec by'
  s.dataset.sec = 'buyer'

  const proofs = Object.values(l.proofs ?? {}).filter((p) => p.label !== '其他' && p.posts.length)
  const of = proofs[0]?.of ?? 0
  const name = l.item?.name ?? ''
  const male = /男/.test(name) && !/女/.test(name)
  const art = ART.includes(c.market.id)
  const hl = (t: string) => `<mark class="by-hl">${esc(t)}</mark>`
  /** « 尺码与版型 » → « 尺码 » : le mot qui tient sur une case */
  const short = (label: string) => label.split(/[与和]/)[0]
  const pron = (g: 'f' | 'm') => (g === 'f' ? '她' : '他')

  /* ---------- ce que dit le cours, du plus important au moins important ---------- */
  const ranked = [...proofs].sort((a, b) => b.percent - a.percent)
  const worries = proofs
    .filter((p) => p.negative != null && p.negative >= 20 && p.posts.length >= 4)
    .sort((a, b) => (b.negative ?? 0) - (a.negative ?? 0))
  const blindSeen = new Set<string>()
  const blinds = listItems(ch('product'))
    .filter((x) => x.list === '出海盲点')
    .filter((x) => {
      const k = adjOf(x.title) ?? x.title
      return !blindSeen.has(k) && !!blindSeen.add(k)
    })
    .map((x) => x.title.replace(/（.*）/, ''))
  const blindCard = (label: string): Card => {
    const proof = proofs.find((p) => adjOf(p.label) === adjOf(label))
    return { learn: `国内常被漏掉：${label}${proof ? `（${proof.percent}% 的买家聊到）` : ''}`, tag: ['常被漏掉', short(label)] }
  }
  // le prix : le budget du cours (« $115 远超 $50 以内的预算 », ou la fourchette d'un persona) contre le prix du produit
  const risk = listItems(ch('overview')).find((x) => /预算/.test(x.text))
  const persona = ch('consumers')?.personas?.[0]
  const priceText = l.item?.price ?? ''
  const P = Number(priceText.replace(/[^\d.]/g, '')) || 0
  const capM = risk?.text.match(/([$€£₹¥])\s?(\d[\d,]*)\s*(以内|以下)/)
  const rangeM = persona?.budget.match(/(\d[\d,]*)\D+(\d[\d,]*)/)
  const B = capM ? Number(capM[2].replace(/,/g, '')) : rangeM ? Number(rangeM[2].replace(/,/g, '')) : 0
  const budget = B && P && P > B * 1.2 ? (capM ? `${capM[1]}${B} 以内` : persona!.budget) : ''

  /* ---------- les deux clients du 实战演练, chacun ses cases ----------
     Celui qui ressemble au produit d'abord (produit pour femmes : la cliente), avec ce qui compte le plus ; l'autre
     avec la suite : le 2e thème, le 2e sujet de plainte, le 2e oubli. Tout vient du même cours : on répartit les
     constats entre les deux, on n'invente rien. Un client sans au moins 2 constats n'a pas de carte. */
  const used = new Set<string>()
  const theme = (skip = 0) => ranked.filter((p) => !used.has(p.label))[skip]
  // un oubli qui redit le thème d'une carte (« 颜色 » à côté de « 也在意 颜色 ») ne compte pas
  const mainThemes = new Set(ranked.slice(0, 2).map((p) => adjOf(p.label) ?? p.label))
  const freshBlinds = blinds.filter((b) => !mainThemes.has(adjOf(b) ?? b))
  blinds.splice(0, blinds.length, ...freshBlinds)
  const first: Card[] = []
  const top = theme()
  if (top) {
    used.add(top.label)
    first.push({ learn: `最在意${adjOf(top.label) ?? top.label}：${top.percent}% 的买家主动聊到「${top.label}」`, tag: ['最在意', `${short(top.label)} ${top.percent}%`] })
  }
  if (worries[0]) first.push({ learn: `最容易犹豫：${worries[0].negative}% 的人抱怨「${worries[0].label}」`, tag: ['最犹豫', short(worries[0].label)] })
  if (blinds[0]) first.push(blindCard(blinds[0]))
  if (budget) first.push({ learn: `预算 ${budget}：你的产品卖 ${priceText}`, tag: ['预算', budget] })
  else {
    const t = theme()
    if (t) {
      used.add(t.label)
      first.push({ learn: `也在意${adjOf(t.label) ?? t.label}：${t.percent}% 的买家聊到`, tag: ['也在意', `${short(t.label)} ${t.percent}%`] })
    }
  }
  const second: Card[] = []
  const t2 = theme()
  if (t2) {
    used.add(t2.label)
    second.push({ learn: `也很在意${adjOf(t2.label) ?? t2.label}：${t2.percent}% 的买家聊到「${t2.label}」`, tag: ['也在意', `${short(t2.label)} ${t2.percent}%`] })
  }
  if (worries[1]) second.push({ learn: `也会犹豫：${worries[1].negative}% 的人抱怨「${worries[1].label}」`, tag: ['也犹豫', short(worries[1].label)] })
  if (blinds[1]) second.push(blindCard(blinds[1]))
  // chaque client a 4 cases : on complète avec les plaintes suivantes, puis les thèmes suivants
  let wi = 2
  const fill = (arr: Card[]) => {
    const has = (k: string) => arr.some((x) => x.tag[0] === k)
    while (arr.length < 4) {
      const w = worries[wi++]
      if (w) {
        const k = ['也犹豫', '还抱怨', '不满意'].find((x) => !has(x)) ?? '还抱怨'
        arr.push({ learn: `${k === '也犹豫' ? '也会犹豫' : k === '还抱怨' ? '还会抱怨' : '也不满意'}：${w.negative}% 的人抱怨「${w.label}」`, tag: [k, short(w.label)] })
        continue
      }
      const t = theme()
      if (!t) break
      used.add(t.label)
      const k = has('常聊到') ? '还聊到' : '常聊到'
      arr.push({ learn: `${k}${adjOf(t.label) ?? t.label}：${t.percent}% 的买家聊到「${t.label}」`, tag: [k, `${short(t.label)} ${t.percent}%`] })
    }
  }
  fill(first)
  fill(second)

  const pair = CAST[c.market.id] ?? CAST.de!
  const colors = castOf(c.market.id)
  const lead: 'f' | 'm' = male ? 'm' : 'f'
  const person = (g: 'f' | 'm', cards: Card[]): Person => ({ g, ...pair[g], city: pair[g].city || l.place, color: colors[g].color, cards })
  const people = [person(lead, first), person(lead === 'f' ? 'm' : 'f', second)].filter((p) => p.cards.length >= 2)
  const total = people.reduce((n, p) => n + p.cards.length, 0)
  const duo = people.length > 1

  /* ---------- l'état : les cartes déjà grattées ---------- */
  const KEY = buyerKey(c.market.id, c.company)
  const load = () => {
    try {
      return !!JSON.parse(localStorage.getItem(KEY) ?? 'null')
    } catch {
      return false
    }
  }
  const save = () => {
    try {
      localStorage.setItem(KEY, JSON.stringify({ at: new Date().toISOString(), people: people.map((p) => ({ name: p.name, learn: p.cards.map((k) => k.learn) })) }))
    } catch {
      // stockage indisponible : l'étape ne sera pas cochée, rien de grave
    }
    window.dispatchEvent(new CustomEvent('buyer-done'))
  }

  /* ---------- la page : les cartes des clients, au centre ----------
     Pas de questions : on gratte les cases dans l'ordre qu'on veut. Chaque case porte le nom de ce qu'elle cache
     (最在意, 最犹豫…) ; dessous, un bout de la photo du client et le mot appris. Une carte grattée en entier : sa
     photo apparaît, puis elle tourne et montre son dos — ce qui compte pour ce client. */
  const they = people.length > 1 ? '他们' : pron(people[0]?.g ?? 'f')
  s.innerHTML = `
    <div class="st-head">
      <h1>理想买家</h1>
      <p>刮开卡片，认识你的理想买家：${they}最在意什么、会遇到哪些问题、为什么犹豫。答案全部来自 ${of || '真实'} 位${esc(l.place)}买家的评价。</p>
    </div>
    <div class="by-game">
      <div class="by-side">
        <div class="by-deck${duo ? ' is-duo' : ''}"></div>
        <p class="by-tk-say" aria-live="polite"></p>
        <div class="by-acts">
          <button type="button" class="by-skip">不想刮？全部揭晓</button>
          <button type="button" class="by-cta" hidden>去「找准卖点」 →</button>
          <button type="button" class="by-again" hidden>再玩一次</button>
        </div>
      </div>
    </div>`
  const game = s.querySelector<HTMLElement>('.by-game')!
  if (!people.length) {
    game.innerHTML = `<p class="by-none">课程里的买家评价还不够，暂时没法做买家卡。</p>`
    return s
  }
  const deck = s.querySelector<HTMLElement>('.by-deck')!
  const tkSay = s.querySelector<HTMLElement>('.by-tk-say')!
  const skip = s.querySelector<HTMLButtonElement>('.by-skip')!
  const cta = s.querySelector<HTMLButtonElement>('.by-cta')!
  const again = s.querySelector<HTMLButtonElement>('.by-again')!

  let fresh = false
  const say = () => {
    const n = hands.reduce((k, h) => k + h.opened(), 0)
    const done = hands.every((h) => h.whole())
    tkSay.textContent = done ? '点卡片翻面' : n === 0 ? `刮开任意一格，看看${they}在想什么` : `还剩 ${total - n} 格`
    if (!done) return
    game.classList.add('is-done')
    skip.hidden = true
    cta.hidden = again.hidden = false
    if (fresh) {
      fresh = false
      save()
    }
  }
  const hands = people.map((p, i) =>
    buyerCard(deck, p, {
      place: l.place,
      of,
      market: c.market.id,
      art,
      wide: !duo,
      delay: i * 0.12,
      hl,
      onChange: say,
    }),
  )
  skip.addEventListener('click', () => hands.forEach((h) => h.reveal()))
  cta.addEventListener('click', () => c.go('claim'))
  again.addEventListener('click', () => {
    game.classList.remove('is-done')
    hands.forEach((h) => h.reset())
    skip.hidden = false
    cta.hidden = again.hidden = true
    fresh = true
    say()
  })

  if (load()) hands.forEach((h) => h.restore())
  else fresh = true
  say()
  return s
}

/** une carte client : ses cases à gratter, sa photo, son dos ; elle tourne une fois grattée en entier */
function buyerCard(
  deck: HTMLElement,
  p: Person,
  o: { place: string; of: number; market: string; art: boolean; wide: boolean; delay: number; hl: (t: string) => string; onChange: () => void },
) {
  const cards = p.cards
  const learnLi = cards
    .map((k) => {
      const [head, ...rest] = k.learn.split('：')
      return `<li>${o.hl(head)}${rest.length ? `<span>${esc(rest.join('：'))}</span>` : ''}</li>`
    })
    .join('')
  const slot = document.createElement('div')
  slot.className = 'by-slot'
  slot.style.setProperty('--by-c', p.color)
  slot.style.setProperty('--d', `${o.delay}s`)
  slot.innerHTML = `
    <i class="by-glow" aria-hidden="true"></i>
    <div class="by-stage3d">
      <div class="by-tk">
        <div class="by-face by-front">
          <div class="by-photo">
            <canvas class="by-full" aria-hidden="true"></canvas>
            <div class="by-tiles" style="--n:${cards.length}">${cards
              .map(
                (k, i) => `<div class="by-tile" data-i="${i}">
                  <canvas class="by-gen" aria-hidden="true"></canvas>
                  <p class="by-tag"></p>
                  <canvas class="by-foil" role="img" aria-label="刮开：${esc(k.tag[0])}"></canvas>
                </div>`,
              )
              .join('')}</div>
            <i class="by-holo" aria-hidden="true"></i>
            <i class="by-glare" aria-hidden="true"></i>
          </div>
        </div>
        <div class="by-face by-back" aria-hidden="true">
          <header class="by-tk-h"><span>买家卡</span><span>${esc(o.place)} · ${o.of || ''} 位买家</span></header>
          <div class="by-who">
            <canvas class="by-avatar"></canvas>
            <p><b>${esc(p.name)}</b><small>${p.age} 岁 · ${esc(p.city)} · ${esc(p.look)}</small></p>
          </div>
          <p class="by-back-k">${p.g === 'f' ? '她' : '他'}在意的 ${cards.length} 件事</p>
          <ol class="by-learn">${learnLi}</ol>
          <p class="by-back-f">来自 ${o.of || ''} 位${esc(o.place)}买家的真实评价</p>
        </div>
      </div>
      <i class="by-floor" aria-hidden="true"></i>
    </div>
    <ol class="by-sr" hidden>${learnLi}</ol>`
  deck.append(slot)

  const tk = slot.querySelector<HTMLElement>('.by-tk')!
  const tiles = [...slot.querySelectorAll<HTMLElement>('.by-tile')]
  const photo = slot.querySelector<HTMLElement>('.by-photo')!
  const sr = slot.querySelector<HTMLElement>('.by-sr')!
  const card3d = tiltCard(slot, tk)
  // chaque case pose sa question : « 她最在意什么 », pas un mot seul qu'on ne comprend pas
  const she = p.g === 'f' ? '她' : '他'
  const ASK: Record<string, string> = {
    最在意: `${she}最在意什么`,
    最犹豫: `${she}为什么犹豫`,
    常被漏掉: '国内常漏掉什么',
    预算: `${she}的预算`,
    也在意: `${she}还在意什么`,
    也犹豫: `${she}还担心什么`,
    常聊到: `${she}常聊什么`,
    还聊到: `${she}还聊什么`,
    还抱怨: `${she}还抱怨什么`,
    不满意: `${she}哪里不满意`,
  }

  // la photo : le décor du pays et le personnage, dessinés une fois, puis découpés case par case. Une carte seule
  // est en paysage sur ordi (5:4), sinon en portrait (4:5) : redessinée si l'écran passe de l'un à l'autre
  const wideQ = matchMedia(WIDE)
  const draw = () => loadPhoto(o.art ? vnAsset(o.market, 'bg') : null, o.art ? vnAsset(o.market, p.g) : '/pet-curious/body.webp', o.wide && wideQ.matches)
  let source = draw()
  if (o.wide)
    wideQ.addEventListener('change', () => {
      source = draw()
      opened.forEach((i) => void uncover(i, true))
      if (tk.classList.contains('is-whole')) void paintWhole()
    })
  const opened = new Set<number>()
  /** sous la feuille, tant qu'on gratte : la photo en gros pixels (on devine, sans voir) */
  const veil = async (): Promise<void> => {
    const img = await source
    // la carte n'est pas encore à l'écran (pas de taille) : on attend qu'elle y soit
    if (!photo.clientWidth) return void requestAnimationFrame(() => void veil())
    if (img) tiles.forEach((t, i) => !opened.has(i) && pixelate(t.querySelector<HTMLCanvasElement>('.by-gen')!, img, cellRect(photo, t)))
  }
  void veil()
  const foils = tiles.map((t, i) => foil(t.querySelector('.by-foil')!, t, ASK[cards[i].tag[0]] ?? cards[i].tag[0], (from) => onScratched(i, from)))
  /** la case i : sa part de la photo se « génère » (une onde de pixels), puis son mot apparaît */
  async function uncover(i: number, instant = false, from?: { x: number; y: number }) {
    const t = tiles[i]
    const [k, v] = cards[i].tag
    t.querySelector('.by-tag')!.innerHTML = `<small>${esc(k)}</small><b>${esc(v)}</b>`
    t.classList.add('is-open')
    const img = await source
    if (img) generate(t.querySelector<HTMLCanvasElement>('.by-gen')!, img, cellRect(photo, t), instant, from)
    window.setTimeout(() => t.classList.add('is-tag'), instant ? 0 : 900)
  }

  // pendant qu'on gratte, la carte se remet à plat : un trait sur une surface qui bouge part de travers
  photo.addEventListener('pointerdown', () => tk.classList.add('is-flat'))
  const unflat = () => tk.classList.remove('is-flat')
  window.addEventListener('pointerup', unflat)
  window.addEventListener('pointercancel', unflat)

  function onScratched(i: number, from?: { x: number; y: number }) {
    if (opened.has(i)) return
    opened.add(i)
    void uncover(i, false, from)
    o.onChange()
    try {
      navigator.vibrate?.(12)
    } catch {
      // pas de vibration : tant pis
    }
    if (opened.size === cards.length) window.setTimeout(() => void whole(true), 1300)
  }

  async function paintWhole() {
    const img = await source
    if (!img) return
    drawFull(slot.querySelector<HTMLCanvasElement>('.by-full')!, img, photo)
    avatar(slot.querySelector<HTMLCanvasElement>('.by-avatar')!, img)
  }
  /** toutes ses cases grattées : la photo entière, puis la carte tourne et montre son dos */
  async function whole(spin: boolean) {
    unflat()
    await paintWhole()
    tk.classList.add('is-whole')
    sr.hidden = false
    o.onChange()
    if (spin) window.setTimeout(() => card3d.spin(), 700 + o.delay * 2000)
  }
  tk.addEventListener('click', () => {
    if (tk.classList.contains('is-whole')) card3d.flip()
  })
  // la face cachée est masquée à la main (voir buyer.css : backface-visibility ne tient pas avec des canvas)
  card3d.onSide((back) => {
    tk.classList.toggle('is-back', back)
    tk.querySelector('.by-back')!.setAttribute('aria-hidden', String(!back))
    tk.querySelector('.by-front')!.setAttribute('aria-hidden', String(back))
  })

  return {
    opened: () => opened.size,
    whole: () => tk.classList.contains('is-whole'),
    /** « 全部揭晓 » : toutes les feuilles partent */
    reveal: () => foils.forEach((f) => f.dissolve()),
    /** déjà grattée (visite suivante) : la carte finie, côté photo */
    restore() {
      tiles.forEach((_, i) => {
        opened.add(i)
        foils[i].clear()
        void uncover(i, true)
      })
      void whole(false)
    },
    reset() {
      opened.clear()
      card3d.reset()
      tk.classList.remove('is-whole')
      sr.hidden = true
      tiles.forEach((t, j) => {
        t.classList.remove('is-open', 'is-tag')
        foils[j].reset()
      })
      void veil()
    },
  }
}

/** la clé des réponses (le studio s'en sert pour cocher l'étape 1) */
export const buyerKey = (market: string, company: string) => `by-quiz:${market}:${company}`

/* ---------- la carte en 3D ----------
   Elle penche vers le curseur (au plus 9° d'un côté, 11° de l'autre), un reflet blanc suit la souris et, sur la
   photo entière, une lumière irisée glisse en travers. Les valeurs sont lissées à chaque image (lerp 0.12) : ça
   suit sans trembler. Au repos, elle flotte doucement. Pendant qu'on gratte (`.is-flat`), elle se remet à plat.
   Elle a un dos : `spin()` la fait tourner un tour et demi pour le montrer, `flip()` la retourne d'un demi-tour.
   La scène autour suit aussi : la lumière derrière va vers le curseur, l'ombre au sol part à l'opposé. */
function tiltCard(stage: HTMLElement, card: HTMLElement) {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
  // téléphone (pas de survol) : ni balancement ni lumière qui suit ; la boucle dort dès que rien ne bouge
  const sway = matchMedia('(hover: hover)').matches && !reduce
  const cur = { rx: 0, ry: 0, mx: 50, my: 50, on: 0, turn: 0 }
  const to = { rx: 0, ry: 0, mx: 50, my: 50, on: 0, turn: 0 }
  let hover = false
  let spinning: { from: number; to: number; t0: number } | null = null
  let side: (back: boolean) => void = () => {}
  let wasBack = false
  let raf = 0
  let nap = 0
  const t0 = performance.now()
  const wake = () => {
    clearTimeout(nap)
    nap = 0
    if (!raf) raf = requestAnimationFrame(frame)
  }
  stage.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch' || reduce) return
    const r = stage.getBoundingClientRect()
    const px = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width))
    const py = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))
    hover = true
    to.ry = (px - 0.5) * 22
    to.rx = (0.5 - py) * 18
    to.mx = px * 100
    to.my = py * 100
    to.on = 1
    wake()
  })
  stage.addEventListener('pointerleave', () => {
    hover = false
    to.on = 0
    to.mx = 50
    to.my = 50
    wake()
  })
  // pendant qu'on gratte (.is-flat), la carte se remet à plat : on la réveille pour qu'elle y aille
  new MutationObserver(wake).observe(card, { attributes: true, attributeFilter: ['class'] })
  const SPIN = 1900
  const ease = (p: number) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2)
  const near = (a: number, b: number, e: number) => Math.abs(a - b) < e
  function frame(now: number) {
    raf = 0
    // page cachée : on regarde de temps en temps, sans calculer à chaque image
    if (!stage.offsetParent) {
      nap = window.setTimeout(() => wake(), 400)
      return
    }
    const flat = card.classList.contains('is-flat')
    const t = (now - t0) / 1000
    // au repos : un lent balancement (ordinateur seulement)
    const rx = flat || !sway ? 0 : hover ? to.rx : Math.sin(t * 0.7) * 2.2
    const ry = flat || !sway ? 0 : hover ? to.ry : Math.cos(t * 0.55) * 3.2
    const onT = flat ? 0.35 : to.on
    cur.rx += (rx - cur.rx) * 0.12
    cur.ry += (ry - cur.ry) * 0.12
    cur.mx += (to.mx - cur.mx) * 0.12
    cur.my += (to.my - cur.my) * 0.12
    cur.on += (onT - cur.on) * 0.1
    // la carte se soulève pendant qu'elle tourne : une bosse sur tout le tour, ou à chaque demi-tour (clic)
    let lift: number
    if (spinning) {
      const p = Math.min(1, Math.max(0, (now - spinning.t0) / SPIN))
      cur.turn = spinning.from + (spinning.to - spinning.from) * ease(p)
      lift = Math.sin(Math.PI * p)
      if (p >= 1) spinning = null
    } else {
      cur.turn += (to.turn - cur.turn) * (reduce ? 1 : 0.1)
      lift = Math.abs(Math.sin((((cur.turn % 180) + 180) % 180 / 180) * Math.PI)) * 0.7
    }
    stage.style.setProperty('--lift', lift.toFixed(3))
    const back = Math.round(cur.turn / 180) % 2 === 1
    if (back !== wasBack) side((wasBack = back))
    card.style.setProperty('--rx', `${cur.rx.toFixed(2)}deg`)
    card.style.setProperty('--ry', `${(cur.ry + cur.turn).toFixed(2)}deg`)
    card.style.setProperty('--mx', `${cur.mx.toFixed(1)}%`)
    card.style.setProperty('--my', `${cur.my.toFixed(1)}%`)
    card.style.setProperty('--on', cur.on.toFixed(3))
    stage.style.setProperty('--gx', `${cur.mx.toFixed(1)}%`)
    stage.style.setProperty('--gy', `${cur.my.toFixed(1)}%`)
    // l'ombre glisse à l'opposé de la pente, et se resserre quand la carte est de profil (en plein tour)
    const edge = Math.abs(Math.cos((cur.turn * Math.PI) / 180))
    stage.style.setProperty('--sx', `${(-cur.ry * 1.6).toFixed(1)}px`)
    stage.style.setProperty('--sk', (Math.max(0.45, edge) * (1 - Math.abs(cur.rx) / 40)).toFixed(3))
    const still =
      !sway &&
      !spinning &&
      near(cur.rx, rx, 0.01) &&
      near(cur.ry, ry, 0.01) &&
      near(cur.mx, to.mx, 0.05) &&
      near(cur.my, to.my, 0.05) &&
      near(cur.on, onT, 0.002) &&
      near(cur.turn, to.turn, 0.05)
    if (!still) raf = requestAnimationFrame(frame)
  }
  wake()
  return {
    /** un tour et demi, pour finir sur le dos */
    spin() {
      const from = cur.turn
      to.turn = from + 540
      if (!reduce) spinning = { from, to: to.turn, t0: performance.now() }
      wake()
    },
    /** un demi-tour (clic sur la carte) */
    flip() {
      if (spinning) return
      to.turn += 180
      wake()
    },
    reset() {
      spinning = null
      to.turn = cur.turn = 0
      wake()
    },
    onSide(f: (back: boolean) => void) {
      side = f
    },
  }
}

/* ---------- la photo de la carte ---------- */

const loadImg = (src: string) =>
  new Promise<HTMLImageElement | null>((ok) => {
    const im = new Image()
    im.onload = () => ok(im)
    im.onerror = () => ok(null)
    im.src = src
  })

/** la carte en paysage : la même limite que dans buyer.css */
const WIDE = '(min-width: 981px)'

/** le décor (en fond, couvrant) et le personnage (centré) sur un seul canvas au format de la carte (4:5 en portrait,
 *  5:4 en paysage). Le canvas garde la place du visage (`data-face`), pour le portrait du dos. */
async function loadPhoto(bg: string | null, who: string, wide: boolean) {
  const [b, p] = await Promise.all([bg ? loadImg(bg) : Promise.resolve(null), loadImg(who)])
  if (!p) return null
  const W = wide ? 1000 : 800
  const H = wide ? 800 : 1000
  const cv = document.createElement('canvas')
  cv.width = W
  cv.height = H
  const x = cv.getContext('2d')!
  if (b) {
    const k = Math.max(W / b.width, H / b.height)
    x.filter = 'blur(3px) saturate(1.05)'
    x.drawImage(b, (W - b.width * k) / 2, (H - b.height * k) / 2, b.width * k, b.height * k)
    x.filter = 'none'
    const fade = x.createLinearGradient(0, H * 0.45, 0, H)
    fade.addColorStop(0, 'rgba(12,24,60,0)')
    fade.addColorStop(1, 'rgba(12,24,60,0.4)')
    x.fillStyle = fade
    x.fillRect(0, 0, W, H)
  } else {
    const gr = x.createLinearGradient(0, 0, W, H)
    gr.addColorStop(0, '#dfe9ff')
    gr.addColorStop(1, '#f6f9ff')
    x.fillStyle = gr
    x.fillRect(0, 0, W, H)
  }
  // le personnage : la tête dans le haut de la carte, le buste en bas
  const ph = H * (b ? 1.12 : 0.7)
  const pw = (p.width / p.height) * ph
  const top = b ? H * 0.07 : H * 0.2
  x.drawImage(p, (W - pw) / 2, top, pw, ph)
  const fs = ph * 0.29
  cv.dataset.face = [W / 2 - fs / 2 + 8, top + ph * 0.17, fs].map(Math.round).join(',')
  return cv
}

/** la place d'une case dans la photo, en fraction (0..1) */
function cellRect(photo: HTMLElement, cell: HTMLElement) {
  const P = photo.getBoundingClientRect()
  const r = cell.getBoundingClientRect()
  return { x: (r.left - P.left) / P.width, y: (r.top - P.top) / P.height, w: r.width / P.width, h: r.height / P.height }
}

const fit = (cv: HTMLCanvasElement, box: HTMLElement) => {
  const dpr = Math.min(2, window.devicePixelRatio || 1)
  cv.width = Math.max(1, Math.round(box.clientWidth * dpr))
  cv.height = Math.max(1, Math.round(box.clientHeight * dpr))
  return cv.getContext('2d')!
}

function drawFull(cv: HTMLCanvasElement, img: HTMLCanvasElement, photo: HTMLElement) {
  const x = fit(cv, photo)
  x.drawImage(img, 0, 0, cv.width, cv.height)
}

/** le portrait du dos : pris autour du visage, au format du cadre (rond sur téléphone, portrait en hauteur sur ordi) */
function avatar(cv: HTMLCanvasElement, img: HTMLCanvasElement) {
  const x = fit(cv, cv)
  const [fx, fy, fs] = (img.dataset.face ?? '').split(',').map(Number)
  if (!fs) return void x.drawImage(img, 0, 0, cv.width, cv.height)
  const k = cv.height / cv.width
  // un cadre carré serre le visage ; un cadre haut descend sur le buste
  const sw = Math.min(img.width, fs * (k > 1.1 ? 1.5 : 1))
  const sh = Math.min(img.height, sw * k)
  const sx = Math.min(img.width - sw, Math.max(0, fx + fs / 2 - sw / 2))
  const sy = Math.min(img.height - sh, Math.max(0, fy - fs * 0.12))
  x.drawImage(img, sx, sy, sw, sh, 0, 0, cv.width, cv.height)
}

/* L'image qui se « génère » : une onde part de l'endroit où on a fini de gratter et traverse la case. Sur son
   passage, chaque carreau s'allume (un éclat blanc), puis se précise palier par palier (gros pixels → net), comme
   une image qui se calcule. Derrière l'onde, l'image est nette ; devant, une mosaïque grossière et sombre attend. */
/** la mosaïque d'attente : la part de la photo en très gros pixels, un peu assombrie — c'est l'image de départ de
    generate(), donc l'onde part exactement de ce qu'on voyait en grattant */
const COARSE = 22
const DIM = 'rgba(12,14,20,0.35)'
function pixelate(cv: HTMLCanvasElement, img: HTMLCanvasElement, r: { x: number; y: number; w: number; h: number }) {
  const x = fit(cv, cv.parentElement!)
  const W = cv.width
  const H = cv.height
  const b = COARSE * (W / cv.clientWidth || 1)
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(W / b))
  c.height = Math.max(1, Math.round(H / b))
  c.getContext('2d')!.drawImage(img, r.x * img.width, r.y * img.height, r.w * img.width, r.h * img.height, 0, 0, c.width, c.height)
  x.imageSmoothingEnabled = false
  x.drawImage(c, 0, 0, W, H)
  x.fillStyle = DIM
  x.fillRect(0, 0, W, H)
  x.imageSmoothingEnabled = true
}

function generate(cv: HTMLCanvasElement, img: HTMLCanvasElement, r: { x: number; y: number; w: number; h: number }, instant: boolean, from = { x: 0.5, y: 0.5 }) {
  const x = fit(cv, cv.parentElement!)
  const W = cv.width
  const H = cv.height
  // la part de la photo qui revient à cette case
  const sharp = document.createElement('canvas')
  sharp.width = W
  sharp.height = H
  sharp.getContext('2d')!.drawImage(img, r.x * img.width, r.y * img.height, r.w * img.width, r.h * img.height, 0, 0, W, H)
  if (instant || matchMedia('(prefers-reduced-motion: reduce)').matches) {
    x.drawImage(sharp, 0, 0)
    return
  }
  const dpr = W / cv.clientWidth || 1
  const LEVELS = [COARSE, 12, 6, 3, 1.5].map((v) => v * dpr)
  const small = LEVELS.map((b) => {
    const c = document.createElement('canvas')
    c.width = Math.max(1, Math.round(W / b))
    c.height = Math.max(1, Math.round(H / b))
    c.getContext('2d')!.drawImage(sharp, 0, 0, c.width, c.height)
    return c
  })
  const B = LEVELS[0]
  const cols = Math.ceil(W / B)
  const rows = Math.ceil(H / B)
  const ox = from.x * W
  const oy = from.y * H
  const far = Math.max(Math.hypot(ox, oy), Math.hypot(W - ox, oy), Math.hypot(ox, H - oy), Math.hypot(W - ox, H - oy)) || 1
  // le moment où l'onde atteint chaque carreau (0..1), avec un peu de désordre pour que le front vive
  const at = Array.from({ length: cols * rows }, (_, j) => {
    const cx = ((j % cols) + 0.5) * B
    const cy = (Math.floor(j / cols) + 0.5) * B
    return Math.min(1, (Math.hypot(cx - ox, cy - oy) / far) * 0.9 + Math.random() * 0.1)
  })
  const SPREAD = 0.55 // part du temps que met l'onde à traverser
  const DUR = 1250
  const t0 = performance.now()
  x.imageSmoothingEnabled = false
  const frame = (now: number) => {
    // l'heure d'une image peut précéder t0 : on borne à 0
    const p = Math.min(1, Math.max(0, (now - t0) / DUR))
    // le fond : la mosaïque la plus grossière, assombrie, en attente
    x.globalAlpha = 1
    x.drawImage(small[0], 0, 0, W, H)
    x.fillStyle = DIM
    x.fillRect(0, 0, W, H)
    for (let j = 0; j < at.length; j++) {
      const lp = (p - at[j] * SPREAD) / (1 - SPREAD)
      if (lp <= 0) continue
      const cx = (j % cols) * B
      const cy = Math.floor(j / cols) * B
      const k = Math.min(1, lp)
      const lvl = Math.min(LEVELS.length - 1, Math.floor(k * LEVELS.length))
      const src = small[lvl]
      const sx = src.width / W
      const sy = src.height / H
      x.drawImage(src, cx * sx, cy * sy, B * sx, B * sy, cx, cy, B, B)
      // l'éclat : blanc à l'arrivée de l'onde, qui s'éteint vite
      if (k < 0.35) {
        x.fillStyle = `rgba(255,255,255,${(0.55 * (1 - k / 0.35)).toFixed(3)})`
        x.fillRect(cx, cy, B, B)
      }
    }
    if (p < 1) requestAnimationFrame(frame)
    else {
      x.imageSmoothingEnabled = true
      x.drawImage(sharp, 0, 0)
    }
  }
  requestAnimationFrame(frame)
}

/* ---------- la feuille argentée d'une case ----------
   Un canvas argent perle (métal brossé, grain fin), posé sur la case, avec écrit dessus ce qu'elle cache (最在意…).
   On gratte (pointeur) avec un trait rond qui efface ; passé la moitié, le reste part en paillettes (des petits
   carrés qui s'envolent) et la case s'ouvre. */
function foil(canvas: HTMLCanvasElement, box: HTMLElement, label: string, onOpen: (from?: { x: number; y: number }) => void) {
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
  let started = false
  let open = false
  let dpr = 1

  function paint() {
    const w = box.clientWidth
    const h = box.clientHeight
    if (!w || !h) return
    dpr = Math.min(2, window.devicePixelRatio || 1)
    canvas.width = Math.round(w * dpr)
    canvas.height = Math.round(h * dpr)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.globalCompositeOperation = 'source-over'
    ctx.globalAlpha = 1
    // l'argent perle : un dégradé froid, un métal brossé (fines lignes en biais), un grain très fin
    const base = ctx.createLinearGradient(0, 0, w, h)
    base.addColorStop(0, '#f1f3f6')
    base.addColorStop(0.42, '#c7ccd5')
    base.addColorStop(0.68, '#eceff3')
    base.addColorStop(1, '#b3b9c4')
    ctx.fillStyle = base
    ctx.fillRect(0, 0, w, h)
    ctx.save()
    ctx.translate(w / 2, h / 2)
    ctx.rotate(-Math.PI / 5)
    const L = Math.hypot(w, h)
    for (let y = -L / 2; y < L / 2; y += 1.5) {
      ctx.fillStyle = Math.random() < 0.5 ? 'rgba(255,255,255,0.14)' : 'rgba(60,68,84,0.06)'
      ctx.fillRect(-L / 2, y, L, 0.75)
    }
    ctx.restore()
    for (let i = 0; i < (w * h) / 40; i++) {
      ctx.fillStyle = Math.random() < 0.6 ? 'rgba(255,255,255,0.5)' : 'rgba(50,58,74,0.1)'
      ctx.fillRect(Math.random() * w, Math.random() * h, 0.8, 0.8)
    }
    // un filet intérieur, comme une feuille posée
    ctx.strokeStyle = 'rgba(255,255,255,0.7)'
    ctx.lineWidth = 1
    ctx.strokeRect(6.5, 6.5, w - 13, h - 13)
    // ce qu'elle cache, en grand, et l'invitation à gratter
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    const fs = Math.round(Math.min(w / (label.length + 2.8), h * 0.15))
    ctx.fillStyle = 'rgba(30,36,48,0.82)'
    ctx.font = `600 ${fs}px system-ui, -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif`
    ctx.fillText(`${label}？`, w / 2, h * 0.47)
    ctx.fillStyle = 'rgba(30,36,48,0.45)'
    ctx.font = `500 ${w < 150 ? 11 : 12}px system-ui, -apple-system, "PingFang SC", sans-serif`
    ctx.fillText('刮 一 刮', w / 2, h * 0.47 + fs * 0.95)
  }

  const ro = new ResizeObserver(() => {
    if (!started && !open) paint()
  })
  ro.observe(box)

  let last: { x: number; y: number } | null = null
  /** le dernier endroit gratté : l'image se génère à partir de là */
  let tip: { x: number; y: number } | null = null
  let moves = 0
  const at = (e: PointerEvent) => {
    const r = canvas.getBoundingClientRect()
    return { x: e.clientX - r.left, y: e.clientY - r.top }
  }
  const scratch = (p: { x: number; y: number }) => {
    ctx.globalCompositeOperation = 'destination-out'
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.lineWidth = Math.max(26, box.clientWidth / 5)
    ctx.beginPath()
    ctx.moveTo((last ?? p).x, (last ?? p).y)
    ctx.lineTo(p.x + 0.01, p.y)
    ctx.stroke()
    last = p
    tip = p
  }
  /** la part de la feuille déjà grattée */
  const cleared = () => {
    const d = ctx.getImageData(0, 0, canvas.width, canvas.height).data
    let n = 0
    let t = 0
    for (let i = 3; i < d.length; i += 4 * 17) {
      t++
      if (d[i] < 40) n++
    }
    return t ? n / t : 1
  }
  canvas.addEventListener('pointerdown', (e) => {
    if (open) return
    canvas.setPointerCapture(e.pointerId)
    started = true
    last = null
    scratch(at(e))
    e.preventDefault()
  })
  canvas.addEventListener('pointermove', (e) => {
    if (open || !canvas.hasPointerCapture(e.pointerId)) return
    scratch(at(e))
    if (++moves % 5 === 0 && cleared() > 0.5) dissolve()
  })
  const up = () => {
    last = null
    if (!open && started && cleared() > 0.5) dissolve()
  }
  canvas.addEventListener('pointerup', up)
  canvas.addEventListener('pointercancel', up)

  function dissolve() {
    if (open) return
    open = true
    const w = box.clientWidth || 1
    const h = box.clientHeight || 1
    onOpen(tip ? { x: Math.min(1, Math.max(0, tip.x / w)), y: Math.min(1, Math.max(0, tip.y / h)) } : undefined)
    if (reduce) {
      canvas.classList.add('is-gone')
      return
    }
    // le reste de la feuille en paillettes, qui partent de gauche à droite
    const W = canvas.width
    const H = canvas.height
    const d = ctx.getImageData(0, 0, W, H).data
    const step = Math.max(4, Math.round(6 * dpr))
    type Dust = { x: number; y: number; vx: number; vy: number; c: string; delay: number }
    const dust: Dust[] = []
    for (let y = 0; y < H; y += step)
      for (let x = 0; x < W; x += step) {
        const i = (y * W + x) * 4
        if (d[i + 3] < 120) continue
        dust.push({ x, y, vx: (0.8 + Math.random() * 2.6) * dpr, vy: (-0.4 - Math.random() * 1.8) * dpr, c: `rgb(${d[i]},${d[i + 1]},${d[i + 2]})`, delay: (x / W) * 220 + Math.random() * 160 })
      }
    const t0 = performance.now()
    const DUR = 620
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    const frame = (now: number) => {
      const t = now - t0
      ctx.globalCompositeOperation = 'source-over'
      ctx.clearRect(0, 0, W, H)
      let alive = false
      for (const p of dust) {
        const k = Math.max(0, t - p.delay) / DUR
        if (k >= 1) continue
        alive = true
        const ease = k * k
        ctx.globalAlpha = 1 - k
        ctx.fillStyle = p.c
        const sz = step * (1 - k * 0.6)
        ctx.fillRect(p.x + p.vx * ease * 50, p.y + p.vy * ease * 50, sz, sz)
      }
      ctx.globalAlpha = 1
      if (alive && open) requestAnimationFrame(frame)
      else if (open) canvas.classList.add('is-gone')
    }
    requestAnimationFrame(frame)
  }

  requestAnimationFrame(paint)
  return {
    dissolve,
    /** déjà grattée (visite suivante) : plus de feuille */
    clear() {
      open = true
      canvas.classList.add('is-gone')
    },
    /** rejouer */
    reset() {
      started = false
      open = false
      tip = null
      canvas.classList.remove('is-gone')
      paint()
    },
  }
}
