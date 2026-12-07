// « 实战演练 » : après le cours, l'entreprise se retrouve dans le pays visé et doit vendre son produit.
// Un visual novel : Liu Kanshan d'un côté, un client du pays de l'autre, une boîte de dialogue en bas.
// Chaque client oppose une vraie objection tirée du cours (avis négatifs comptés, prix, règles) ;
// on choisit sa réponse parmi 3, le client réagit, Liu commente avec la preuve. À la fin : score + leçons.
//
// L'histoire vient du serveur (POST /api/story, écrite par ai/story.ts). L'exemple de Soso (un sac en Allemagne) ne
// sert que pour le cours d'exemple : pour un vrai cours, si le serveur échoue, on le dit et on propose de réessayer,
// plutôt que de faire vendre en silence le produit de quelqu'un d'autre.

import { frDeep, frLoader, frOn, langSwitch } from './fr-hook'
import './practice.css'
import type { Mood, Story, StoryChoice, StoryCustomer, StoryLine } from '../../ai/story'
import sample from '../../ai/story.sample.json'
import type { Costume } from './costume'
import { castOf, LIU_COLOR, ME_COLOR, tableY, vnAsset, type CastMember } from './cast'
import type { Lesson } from './lesson'
import { openProof, proofOf } from './proof'
import { blip, chime, klack, tick } from './sound'

export interface PracticeOptions {
  lesson: Lesson | null
  costume: Costume
  /** identifiant de la fabrication du cours (le serveur retrouve le cours avec) */
  lessonId?: string | null
  companyId?: string | null
  onClose?: () => void
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
const svg = (body: string, size = 20) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`
const I = {
  close: svg('<path d="M6 6l12 12M18 6 6 18"/>'),
  next: svg('<path d="m9 6 6 6-6 6"/>', 18),
  again: svg('<path d="M4 12a8 8 0 1 0 2.3-5.6M4 4v4h4"/>', 18),
}

/* ---------- l'histoire ---------- */

const cache = new Map<string, Promise<Story>>()
export function loadStory(o: PracticeOptions): Promise<Story> {
  const key = o.lessonId ?? o.lesson?.title ?? 'sample'
  let p = cache.get(key)
  if (!p) {
    p = fetch('/api/story', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ lessonId: o.lessonId ?? undefined, lesson: o.lessonId ? undefined : (o.lesson ?? undefined), companyId: o.companyId ?? undefined }),
      signal: AbortSignal.timeout(50000),
    })
      .then((r) => (r.ok ? (r.json() as Promise<Story>) : Promise.reject()))
      .then((s) => (s?.schema === 1 && s.rounds?.length ? s : Promise.reject()))
    if (!o.lessonId) p = p.catch(() => sample as Story)
    // un échec n'est pas gardé : « 再试一次 » redemande vraiment
    else p.catch(() => cache.delete(key))
    cache.set(key, p)
  }
  return p
}

/* ---------- les clients : un petit portrait dessiné (genre, âge, humeur) ---------- */

const SHIRTS = ['#3d6bd8', '#d9644a', '#2f9d7e', '#8a5cd0', '#d79a2b', '#3a4a63']
const SKINS = ['#f3d2b8', '#e8bf9e', '#d9a982', '#f6dcc8']
const HAIRS = ['#3a2a1f', '#7a4b2a', '#c9a15a', '#1e1e24', '#a0522d']
const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7)

function face(mood: Mood) {
  const eyes =
    mood === 'happy'
      ? '<path d="M83 104q6-6 12 0M125 104q6-6 12 0" stroke="#2b2420" stroke-width="3.2" fill="none" stroke-linecap="round"/>'
      : '<circle cx="89" cy="104" r="4.2" fill="#2b2420"/><circle cx="131" cy="104" r="4.2" fill="#2b2420"/>'
  const brows = {
    happy: '<path d="M80 90q9-5 18 0M122 90q9-5 18 0"/>',
    neutral: '<path d="M80 90h18M122 90h18"/>',
    doubt: '<path d="M80 92q9-2 18 0M122 85q9-4 18 3"/>',
    angry: '<path d="M80 86l18 6M140 86l-18 6"/>',
  }[mood]
  const mouth = {
    happy: '<path d="M95 128q15 14 30 0" fill="#fff" stroke="#8a3b2e" stroke-width="3"/>',
    neutral: '<path d="M98 131h24" stroke="#8a3b2e" stroke-width="3.2"/>',
    doubt: '<path d="M97 133q10-5 26 1" stroke="#8a3b2e" stroke-width="3.2" fill="none"/>',
    angry: '<path d="M96 136q14-12 28 0" stroke="#8a3b2e" stroke-width="3.2" fill="none"/>',
  }[mood]
  return `<g class="vn-face" stroke-linecap="round">${eyes}<g stroke="#2b2420" stroke-width="3.4" fill="none">${brows}</g>${mouth}</g>`
}

function portrait(c: StoryCustomer, mood: Mood) {
  const h = hash(c.name + c.city)
  const shirt = SHIRTS[h % SHIRTS.length]
  const skin = SKINS[(h >>> 3) % SKINS.length]
  const hair = c.age >= 50 ? '#b9b4ad' : HAIRS[(h >>> 5) % HAIRS.length]
  // cheveux longs derrière la tête (femmes), puis la frange par-dessus le front
  const hairBack = c.gender === 'f' ? `<path d="M54 112Q52 38 110 36Q168 38 166 112V196Q146 206 134 192V140H86V192Q74 206 54 196Z" fill="${hair}"/>` : ''
  const hairTop =
    c.gender === 'f'
      ? `<path d="M60 104Q58 44 110 42Q162 44 160 104Q152 74 130 68Q112 82 84 72Q66 82 60 104Z" fill="${hair}"/>`
      : `<path d="M62 98Q58 42 110 40Q162 42 158 98Q152 72 134 66Q112 76 88 66Q70 74 62 98Z" fill="${hair}"/>`
  const glasses = /程序员|会计|学生|教师|老师|医生/.test(c.look)
    ? '<g fill="none" stroke="#2b2420" stroke-width="2.6"><circle cx="89" cy="104" r="11"/><circle cx="131" cy="104" r="11"/><path d="M100 104h20"/></g>'
    : ''
  return `<svg class="vn-person" viewBox="0 0 220 300" aria-hidden="true">
    ${hairBack}
    <path d="M30 300q4-86 80-92 76 6 80 92Z" fill="${shirt}"/>
    <path d="M94 196h32v22q-16 10-32 0Z" fill="${skin}"/>
    <ellipse cx="110" cy="108" rx="48" ry="56" fill="${skin}"/>
    <ellipse cx="62" cy="112" rx="8" ry="12" fill="${skin}"/><ellipse cx="158" cy="112" rx="8" ry="12" fill="${skin}"/>
    ${hairTop}
    <ellipse cx="80" cy="122" rx="9" ry="5" fill="#f19a8a" opacity=".35"/><ellipse cx="140" cy="122" rx="9" ry="5" fill="#f19a8a" opacity=".35"/>
    ${face(mood)}
    ${glasses}
  </svg>`
}

/* ---------- l'écran ---------- */

/** charge une image ; null si elle n'existe pas (encore) */
const tryImg = (src: string) =>
  new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image()
    img.alt = ''
    img.draggable = false
    img.decoding = 'async'
    img.onload = () => resolve(img)
    img.onerror = () => resolve(null)
    img.src = src
  })

/** le petit signe au-dessus de la tête, selon l'humeur */
const EMOTE: Record<Mood, string> = { happy: '♪', neutral: '', doubt: '?', angry: '!' }

/** Liu, toujours sans costume, tourné vers la droite (corps + œil ouvert + œil fermé pour cligner) */
export const liuHtml = () =>
  `<span class="vn-liu-pet"><img src="/pet-curious/body.webp" alt="" draggable="false" /><img src="/pet-curious/eye-closed.webp" class="vn-eye-shut" alt="" draggable="false" /><img class="vn-eye" src="/pet-curious/eye-open.webp" alt="" draggable="false" /></span>`

/** la couleur moyenne du bas du décor (le devant de la table), pour prolonger l'image sur téléphone */
function floorColor(img: HTMLImageElement, from = 0.9, k = 0.85): string {
  try {
    const c = document.createElement('canvas')
    c.width = 48
    c.height = 8
    const g = c.getContext('2d')!
    g.drawImage(img, 0, img.naturalHeight * from, img.naturalWidth, img.naturalHeight * 0.1, 0, 0, 48, 8)
    const d = g.getImageData(0, 0, 48, 8).data
    let r = 0
    let gr = 0
    let b = 0
    for (let i = 0; i < d.length; i += 4) {
      r += d[i]
      gr += d[i + 1]
      b += d[i + 2]
    }
    const n = d.length / 4
    // un peu plus sombre que l'image, comme le flou du bas
    return `rgb(${Math.round((r / n) * k)} ${Math.round((gr / n) * k)} ${Math.round((b / n) * k)})`
  } catch {
    return '#2c2430'
  }
}

/** le jeu passe en vrai plein écran (ordinateur, téléphone, tablette) : barres du navigateur cachées.
 *  À appeler pendant le clic qui ouvre le jeu. Sans effet là où le navigateur refuse (iPhone). */
let wentFullscreen = false
export function enterFullscreen() {
  const el = document.documentElement
  if (document.fullscreenElement || !el.requestFullscreen) return
  el.requestFullscreen({ navigationUI: 'hide' })
    .then(() => (wentFullscreen = true))
    .catch(() => {})
}
function leaveFullscreen() {
  if (wentFullscreen && document.fullscreenElement) void document.exitFullscreen().catch(() => {})
  wentFullscreen = false
}

export function openPractice(o: PracticeOptions) {
  enterFullscreen()
  const root = document.createElement('div')
  root.className = 'vn'
  root.setAttribute('role', 'dialog')
  root.setAttribute('aria-label', '实战演练')
  root.innerHTML = `
    <div class="vn-bg"></div>
    <header class="vn-top">
      <div class="vn-title"><small>实战演练</small><b>把产品卖出去</b></div>
      <ol class="vn-pips"></ol>
      <span class="vn-score"><b>0</b><small>分</small></span>
      <span class="vn-lang"></span>
      <button type="button" class="vn-x" aria-label="离开">${I.close}</button>
      <button type="button" class="vn-menu" aria-label="目录"><i></i><i></i><i></i></button>
    </header>
    <div class="vn-stage">
      <div class="vn-liu"><span class="vn-emote vn-spark" aria-hidden="true"><i></i><i></i><i></i></span>${liuHtml()}</div>
      <div class="vn-cust" hidden><span class="vn-cust-art"><span class="vn-cust-img"></span><span class="vn-emote" aria-hidden="true"></span></span></div>
    </div>
    <div class="vn-fg" aria-hidden="true"></div>
    <div class="vn-floor" aria-hidden="true"></div>
    <div class="vn-haze" aria-hidden="true"></div>
    <div class="vn-ui">
      <div class="vn-box">
        <span class="vn-name"></span>
        <p class="vn-text"></p>
        <span class="vn-go" aria-hidden="true">${I.next}</span>
      </div>
      <div class="vn-choices" hidden></div>
    </div>
    <div class="vn-load"><span></span><p>刘看山正在安排你的第一位顾客…</p></div>`
  document.body.append(root)
  document.documentElement.classList.add('vn-open')
  requestAnimationFrame(() => root.classList.add('is-on'))

  const $ = <T extends HTMLElement>(s: string) => root.querySelector<T>(s)!
  const box = $('.vn-box')
  const nameEl = $('.vn-name')
  const text = $('.vn-text')
  const choicesEl = $('.vn-choices')
  const cust = $('.vn-cust')
  const liu = $('.vn-liu')
  const emote = cust.querySelector<HTMLElement>('.vn-emote')!
  // téléphone : la boîte et les réponses prennent beaucoup de hauteur ; les personnages remontent
  // juste au-dessus, pour que leur visage reste visible (sur ordinateur, ils restent assis à la table)
  const ui = root.querySelector<HTMLElement>('.vn-ui')!
  const seat = () => {
    if (!matchMedia('(max-width: 640px)').matches) return root.style.removeProperty('--vn-seat')
    const h = ui.offsetHeight - box.offsetHeight * 0.45
    root.style.setProperty('--vn-seat', `${Math.max(h, innerHeight * 0.3)}px`)
  }
  const ro = new ResizeObserver(seat)
  ro.observe(ui)

  let story: Story
  let score = 0
  let closed = false
  let market = 'de'
  // les illustrations du pays (si elles existent) : le personnage féminin et le masculin
  const art: { f: HTMLImageElement | null; m: HTMLImageElement | null } = { f: null, m: null }
  const member = (c: StoryCustomer): CastMember => castOf(market)[c.gender]

  /* --- la boîte de dialogue : le texte s'écrit ; un clic l'affiche en entier, un second passe à la suite --- */
  let typing = 0
  let full = ''
  let waiter: (() => void) | null = null
  const finishTyping = () => {
    clearInterval(typing)
    typing = 0
    text.innerHTML = marked(full)
    box.classList.add('is-ready')
  }
  /** surligne les mots importants : les citations 「…」 / “…”, les sites (www.…), les chiffres et pourcentages */
  const marked = (t: string) =>
    esc(t).replace(/「[^」]*」?|“[^”]*”?|«[^»]*»?|(?:www\.)?[a-z0-9-]+\.(?:com|de|fr|co\.uk|in|cn)(?:\.[a-z]{2})?\b|\d+(?:\.\d+)?\s*(?:%|％|折|元|欧元|美元|英镑|天|个月|年)?/gi, (m) => `<mark class="vn-hl">${m}</mark>`)
  type Speaker = StoryLine['who'] | 'me'
  function show(line: StoryLine, as: Speaker = line.who): Promise<void> {
    full = line.text
    box.classList.remove('is-ready')
    // la boîte « rebondit » quand quelqu'un d'autre prend la parole
    if (box.dataset.who !== as) {
      box.classList.remove('is-pop')
      void box.offsetWidth
      box.classList.add('is-pop')
    }
    box.dataset.who = as
    liu.classList.toggle('is-talking', as === 'liu')
    cust.classList.toggle('is-talking', as === 'customer')
    const m = current ? member(current) : null
    const label = as === 'liu' ? '刘看山' : as === 'customer' ? (m?.name ?? '顾客') : as === 'me' ? '你' : ''
    nameEl.textContent = label
    nameEl.hidden = !label
    root.style.setProperty('--vn-who', as === 'liu' ? LIU_COLOR : as === 'customer' ? (m?.color ?? '#8a63c9') : as === 'me' ? ME_COLOR : '#94a3b8')
    if (as === 'customer' && line.mood) setMood(line.mood)
    text.textContent = ''
    let i = 0
    clearInterval(typing)
    typing = window.setInterval(() => {
      i++
      text.innerHTML = marked(full.slice(0, i))
      if (i % 4 === 0) blip(0.0004)
      if (i >= full.length) finishTyping()
    }, 28)
    return new Promise((r) => (waiter = r))
  }
  const advance = () => {
    if (!choicesEl.hidden) return
    if (typing) return finishTyping()
    const w = waiter
    waiter = null
    w?.()
  }
  box.addEventListener('click', advance)
  $('.vn-stage').addEventListener('click', advance)
  const onKey = (e: KeyboardEvent) => {
    if (document.querySelector('.pf')) return
    if (e.key === 'Escape') return close()
    if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowRight') {
      e.preventDefault()
      advance()
    }
  }
  document.addEventListener('keydown', onKey)
  async function say(lines: StoryLine[]) {
    for (const l of lines) {
      if (closed) return
      await show(l)
    }
  }

  /* --- le client --- */
  let current: StoryCustomer | null = null
  function setMood(m: Mood) {
    if (!current) return
    cust.dataset.mood = m
    emote.textContent = EMOTE[m]
    emote.classList.remove('is-in')
    void emote.offsetWidth
    if (EMOTE[m]) emote.classList.add('is-in')
    // sans illustration : le portrait dessiné change d'expression
    if (!art[current.gender]) $('.vn-cust-img').innerHTML = portrait(current, m)
  }
  function enter(c: StoryCustomer) {
    const same = current?.gender === c.gender
    current = c
    root.style.setProperty('--vn-cust', member(c).color)
    const host = $('.vn-cust-img')
    const img = art[c.gender]
    if (img) host.replaceChildren(img)
    cust.classList.toggle('has-art', !!img)
    setMood(c.mood)
    if (same && !cust.hidden) return
    cust.hidden = false
    root.querySelector('.vn-fg')!.classList.add('has-cust')
    cust.classList.remove('is-in')
    void cust.offsetWidth
    cust.classList.add('is-in')
    klack(0)
  }

  /* --- un choix : les réponses en pilules sous la boîte --- */
  function ask(choices: StoryChoice[]): Promise<StoryChoice> {
    return new Promise((resolve) => {
      choicesEl.innerHTML = choices.map((c, i) => `<button type="button" data-i="${i}" style="--i:${i}"><span>${marked(c.text)}</span></button>`).join('')
      choicesEl.hidden = false
      root.classList.add('is-asking')
      let picked = false
      choicesEl.querySelectorAll<HTMLButtonElement>('button').forEach((b) =>
        b.addEventListener('click', (e) => {
          if (picked) return
          picked = true
          tick()
          // l'onde part du doigt, le bouton choisi s'illumine, les autres s'effacent
          const r = b.getBoundingClientRect()
          const dot = document.createElement('i')
          dot.className = 'vn-ripple'
          dot.style.left = `${(e.clientX || r.left + r.width / 2) - r.left}px`
          dot.style.top = `${(e.clientY || r.top + r.height / 2) - r.top}px`
          b.append(dot)
          b.classList.add('is-picked')
          choicesEl.classList.add('is-done')
          window.setTimeout(() => {
            choicesEl.hidden = true
            choicesEl.classList.remove('is-done')
            root.classList.remove('is-asking')
            resolve(choices[Number(b.dataset.i)])
          }, 520)
        }),
      )
    })
  }

  /* --- le commentaire de Liu, avec la note et la preuve --- */
  const VERDICT = {
    good: { label: '太棒了！', stars: 3 },
    ok: { label: '还可以', stars: 2 },
    bad: { label: '差一点', stars: 1 },
  } as const
  const STAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.6l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.4l-5.8 3.1 1.1-6.5L2.6 9.4l6.5-.9z"/></svg>'
  const FW_COLORS = ['#ffd23f', '#ff7aa8', '#7cc4ff', '#9bf29b', '#c9a6ff']
  /** un feu d'artifice : des étincelles qui partent en étoile depuis un point */
  const firework = (x: number, y: number, delay: number, color: string, n = 18) =>
    `<span class="vn-fw" style="left:${x}%;top:${y}%;--c:${color};animation-delay:${delay}s">${Array.from(
      { length: n },
      (_, i) => `<i style="--a:${Math.round((360 / n) * i)}deg;--r:${90 + ((i * 37) % 60)}px;animation-delay:${delay}s"></i>`,
    ).join('')}</span>`
  /** la note au centre de l'écran (étoiles, mot, points, feux d'artifice), puis Liu explique dans la bulle */
  async function verdict(c: StoryChoice): Promise<void> {
    const v = VERDICT[c.quality]
    const fx =
      c.quality === 'good'
        ? firework(50, 42, 0.1, FW_COLORS[0], 22) + firework(26, 30, 0.35, FW_COLORS[1]) + firework(74, 30, 0.55, FW_COLORS[2]) + firework(36, 62, 0.8, FW_COLORS[3], 14) + firework(66, 60, 1, FW_COLORS[4], 14)
        : c.quality === 'ok'
          ? firework(50, 42, 0.15, FW_COLORS[0], 14)
          : ''
    const el = document.createElement('div')
    el.className = `vn-burst is-${c.quality}`
    el.innerHTML = `${fx}
      <div class="vn-burst-c">
        <span class="vn-stars" aria-label="${v.stars} / 3">${[0, 1, 2].map((i) => `<i class="${i < v.stars ? 'is-on' : ''}" style="--d:${i}">${STAR}</i>`).join('')}</span>
        <b>${v.label}</b>
        <em>+${c.points} 分</em>
      </div>`
    root.append(el)
    root.classList.add('is-burst')
    if (c.quality === 'good') chime()
    await new Promise<void>((r) => {
      const t = window.setTimeout(r, c.quality === 'good' ? 2200 : 1600)
      el.addEventListener('click', () => (clearTimeout(t), r()), { once: true })
    })
    el.classList.add('is-out')
    root.classList.remove('is-burst')
    window.setTimeout(() => el.remove(), 300)
    if (closed) return
    // Liu explique, puis montre la preuve (la vraie phrase d'un client, tirée du cours)
    await show({ who: 'liu', text: c.tip })
    const proof = c.proof
    if (proof && !closed) {
      const panel = proofOf(o.lesson, proof.label)
      const shown = show({ who: 'liu', text: `依据${proof.where ? `（${proof.where}）` : ''}：「${proof.text}」` })
      let go: HTMLButtonElement | null = null
      if (panel) {
        go = document.createElement('button')
        go.type = 'button'
        go.className = 'vn-proof-go'
        go.textContent = '查看依据 →'
        go.addEventListener('click', (e) => (e.stopPropagation(), openProof(panel)))
        box.append(go)
      }
      await shown
      go?.remove()
    }
  }

  /* --- la barre du haut : une pastille par client --- */
  const pips = $('.vn-pips')
  const scoreEl = $('.vn-score b')
  function paintPips(at: number, results: StoryChoice['quality'][]) {
    pips.innerHTML = story.rounds.map((_, i) => `<li class="${results[i] ? `is-${results[i]}` : i === at ? 'is-now' : ''}"></li>`).join('')
  }

  /* --- le déroulé --- */
  async function run() {
    score = 0
    scoreEl.textContent = '0'
    const results: StoryChoice['quality'][] = []
    root.classList.remove('is-end')
    root.querySelector('.vn-end')?.remove()
    current = null
    cust.hidden = true
    root.querySelector('.vn-fg')!.classList.remove('has-cust')
    paintPips(0, results)
    await say(story.opening)
    for (const [i, r] of story.rounds.entries()) {
      if (closed) return
      paintPips(i, results)
      const c = story.customers.find((x) => x.id === r.customerId) ?? story.customers[0]
      enter(c)
      await say(r.intro)
      await show(r.objection)
      if (closed) return
      const pick = await ask(r.choices)
      await show({ who: 'narrator', text: pick.text }, 'me')
      await say(pick.reaction)
      if (closed) return
      score += pick.points
      scoreEl.textContent = String(score)
      const sc = root.querySelector<HTMLElement>('.vn-score')!
      sc.classList.remove('is-bump')
      void sc.offsetWidth
      sc.classList.add('is-bump')
      results[i] = pick.quality
      paintPips(i + 1, results)
      await verdict(pick)
    }
    if (!closed) end()
  }

  function end() {
    const ending = [...story.endings].sort((a, b) => b.min - a.min).find((e) => score >= e.min) ?? story.endings[0]
    liu.classList.remove('is-talking')
    cust.hidden = true
    root.querySelector('.vn-fg')!.classList.remove('has-cust')
    root.classList.add('is-end')
    const card = document.createElement('div')
    card.className = 'vn-end'
    card.innerHTML = `
      <div class="vn-end-card">
        <small>实战演练 · ${esc(story.place)}</small>
        <p class="vn-end-score"><b>${score}</b><span>/ ${story.maxScore}</span></p>
        <h2>${esc(ending?.title ?? '演练结束')}</h2>
        <p>${esc(ending?.text ?? '')}</p>
        ${story.takeaways.length ? `<ol class="vn-take">${story.takeaways.map((t) => `<li>${esc(t)}</li>`).join('')}</ol>` : ''}
        <div class="vn-end-go"><button type="button" class="vn-again">${I.again}再练一次</button><button type="button" class="vn-leave">完成</button></div>
      </div>`
    root.append(card)
    chime()
    // le studio enlève le « ! » de 实战演练 dans la barre latérale
    window.dispatchEvent(new CustomEvent('vn-done'))
    card.querySelector('.vn-again')!.addEventListener('click', () => void run())
    card.querySelector('.vn-leave')!.addEventListener('click', close)
  }

  function close() {
    if (closed) return
    closed = true
    clearInterval(typing)
    waiter?.()
    document.removeEventListener('keydown', onKey)
    ro.disconnect()
    root.classList.remove('is-on')
    document.documentElement.classList.remove('vn-open')
    leaveFullscreen()
    window.setTimeout(() => root.remove(), 350)
    o.onClose?.()
  }
  $('.vn-x').addEventListener('click', close)
  // téléphone : le bouton menu en haut à droite quitte l'exercice et ouvre le menu du projet
  $('.vn-menu').addEventListener('click', () => {
    close()
    window.setTimeout(() => document.querySelector<HTMLButtonElement>('.st-menu-btn')?.click(), 60)
  })

  /** les personnages ont un prénom fixe par pays : on remplace ceux de l'histoire partout */
  function renameCast(s: Story): Story {
    const cast = castOf(s.market)
    const map = new Map(s.customers.map((c) => [c.name, cast[c.gender].name]))
    const fix = (t: string) => [...map].reduce((acc, [from, to]) => (from && from !== to ? acc.split(from).join(to) : acc), t)
    const line = (l: StoryLine): StoryLine => ({ ...l, text: fix(l.text) })
    return {
      ...s,
      customers: s.customers.map((c) => ({ ...c, name: cast[c.gender].name })),
      opening: s.opening.map(line),
      rounds: s.rounds.map((r) => ({
        ...r,
        intro: r.intro.map(line),
        objection: line(r.objection),
        choices: r.choices.map((c) => ({ ...c, text: fix(c.text), tip: fix(c.tip), reaction: c.reaction.map(line) })),
      })),
    }
  }

  // version française de l'équipe (dev) : toute l'histoire est traduite avant de commencer.
  // Passer en français en cours de partie relance l'exercice depuis le début, traduit.
  const sw = langSwitch(() => {
    close()
    window.setTimeout(() => openPractice(o), 320)
  })
  if (sw) $('.vn-lang').append(sw)

  // l'histoire n'a pas pu être préparée : on le dit, avec « 再试一次 » (pas d'histoire d'un autre produit)
  const fail = () => {
    if (closed) return
    const load = $('.vn-load')
    load.classList.add('is-fail')
    load.innerHTML = `
      <b>这次没能准备好你的顾客</b>
      <p>服务器暂时没有回应，你的产品和市场都没变，再试一次就好。</p>
      <div class="vn-load-btns"><button type="button" class="vn-retry">再试一次</button><button type="button" class="vn-leave">先离开</button></div>`
    load.querySelector('.vn-retry')!.addEventListener('click', () => {
      close()
      window.setTimeout(() => openPractice(o), 320)
    })
    load.querySelector('.vn-leave')!.addEventListener('click', () => close())
    load.querySelector<HTMLButtonElement>('.vn-retry')!.focus({ preventScroll: true })
  }

  void loadStory(o).then(async (raw) => {
    if (closed) return
    market = raw.market
    story = renameCast(raw)
    if (frOn()) {
      const stop = frLoader('Traduction de l’histoire en français…', root)
      story = await frDeep(story, `Jeu de rôle de vente : Liu Kanshan aide le joueur à vendre ${story.product || 'son produit'} à des clients (${story.place})`)
      stop()
      if (closed) return
    }
    // le décor et les deux personnages du pays ; à défaut, le monument et un portrait dessiné
    // le décor existe en deux tailles : 1536 px de large, et 3072 px (agrandi) pour les grands écrans
    // et les écrans très fins. On ne télécharge la grande que si l'écran en a vraiment besoin.
    const sceneW = (innerWidth <= 640 ? 1.5 * innerWidth : Math.max(innerWidth, 1.5 * innerHeight)) * (devicePixelRatio || 1)
    const bgBig = sceneW > 1700 ? tryImg(vnAsset(market, 'bg').replace(/\.webp$/, '@2x.webp')) : Promise.resolve(null)
    const [bg, f, m] = await Promise.all([bgBig.then((b) => b ?? tryImg(vnAsset(market, 'bg'))), tryImg(vnAsset(market, 'f')), tryImg(vnAsset(market, 'm'))])
    art.f = f
    art.m = m
    const bgHost = $('.vn-bg')
    if (bg) {
      bgHost.classList.add('has-art')
      bgHost.append(bg)
      // la même image, nette, ne garde que la table et la tasse : elle repasse devant les personnages,
      // qui ont l'air assis derrière (le reste du décor est flouté, comme une photo)
      const fg = bg.cloneNode() as HTMLImageElement
      const fgBlur = bg.cloneNode() as HTMLImageElement
      fgBlur.className = 'vn-fg-blur'
      $('.vn-fg').append(fg, fgBlur)
      root.style.setProperty('--vn-t', `${(tableY(market) / 1024) * 100}%`)
      root.style.setProperty('--vn-tn', String(tableY(market) / 1024))
      // au centre (la vue par la fenêtre), le décor reste presque net ; le flou monte vers les bords
      const sharp = bg.cloneNode() as HTMLImageElement
      sharp.className = 'vn-bg-sharp'
      bgHost.append(sharp)
      root.style.setProperty('--vn-floor', floorColor(bg))
      root.style.setProperty('--vn-sky', floorColor(bg, 0, 0.8))
      root.classList.add('has-scene')
    } else {
      const lm = await tryImg(`/landmarks/${market}.webp`)
      if (lm) bgHost.append(lm)
    }
    root.querySelector('.vn-title b')!.textContent = frOn()
      ? `Vendre ${story.product || 'ton produit'} · ${story.place}${/示例|exemple/i.test(story.title) ? ' (exemple)' : ''}`
      : `在${story.place}卖${story.product || '你的产品'}${/示例/.test(story.title) ? '（示例）' : ''}`
    $('.vn-load').classList.add('is-gone')
    void run()
  }, fail)

  return { close }
}
