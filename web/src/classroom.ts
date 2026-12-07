// La salle de classe : le cours en plein écran, simple et interactif (pas un lecteur vidéo).
//
//   ┌ ☰ 市场概况 ▾ ──────────────────────────────── ⏸ 🔊━━ ✕ ┐
//   │                                    │ 1 市场概况          │
//   │   [ tableau ]                      │   texte dit, en direct│
//   │ (petit personnage)                 │ 2 消费者洞察         │
//   │            ← 上一步   下一步 →      │ [ poser une question ]│
//   └────────────────────────────────────┴─────────────────────┘
//
// À droite : la transcription s'écrit en temps réel, et chaque chapitre y apparaît quand on l'atteint.
// Un clic sur le tableau (un bloc, un mot surligné) pose la question à Liu Kanshan : la réponse
// arrive dans la même colonne, comme un chat. Le cours démarre tout seul ; pause, son, fermer.

import { openProof, proofLine, proofOf } from './proof'
import './classroom.css'
import { neonBusy } from './neon'
import { renderBoard } from './board'
import { writeBoard, type BoardWriter } from './board-write'
import { scribble } from './marker-sound'
import { chime } from './sound'
import { mountCostume, type Costume } from './costume'
import type { Lesson, Scene } from './lesson'
import { marketById } from './markets'
import { answerHtml } from './lesson-qa'
import { mountOrb } from './orb'
import { typeOut } from './typewriter'
import { azureReady, prefetch, say, setLiveVolume, type Speech } from './voice'
import { attachMic } from './dictate'
import { frDeep, frLoader, frOn, langSwitch } from './fr-hook'

export interface ClassroomOptions {
  lesson: Lesson
  costume: Costume
  flag: string
  project: string
  logo: string | null
  /** commencer à ce chapitre / cette scène */
  start?: { ci: number; si: number }
  /** liens du menu (sections du studio) */
  links: { label: string; href: string }[]
  onClose: () => void
  /** questions toutes prêtes de l'onglet « 问刘看山 » (sinon celles d'un cours de marché) */
  sugs?: string[]
  /** fin du cours : texte et bouton principal (sinon : la feuille de route) */
  end?: { text: string; done: string; onDone: () => void }
  /** fin du cours : un second bouton (ex. « 生成上架文案 » → #listing) */
  extra?: { label: string; href: string }
  /** aperçu : à la fin, on attend la suite (en montrant l'avancée) puis on enchaîne sans quitter le plein écran */
  then?: { text: string; progress: () => number; wait: Promise<unknown>; go: () => void }
}

interface Beat {
  ci: number
  si: number
  text: string
  /** ce que dit la voix : toujours la phrase chinoise d'origine (en français, seul le texte affiché change) */
  voice: string
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
const svg = (body: string, size = 20, fill = false) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="${fill ? 'currentColor' : 'none'}" stroke="${fill ? 'none' : 'currentColor'}" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`
const I = {
  play: svg('<path d="M8.6 5.4v13.2a1 1 0 0 0 1.53.85l10.2-6.6a1 1 0 0 0 0-1.7l-10.2-6.6a1 1 0 0 0-1.53.85Z" transform="translate(-1.4 0)"/>', 20, true),
  pause: svg('<rect x="6.5" y="5" width="4" height="14" rx="1.3"/><rect x="13.5" y="5" width="4" height="14" rx="1.3"/>', 20, true),
  sound: svg('<path d="M4 9.5v5h3.5L12 18V6L7.5 9.5Z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>'),
  mute: svg('<path d="M4 9.5v5h3.5L12 18V6L7.5 9.5Z"/><path d="m16 9.5 5 5M21 9.5l-5 5"/>'),
  close: svg('<path d="M6 6l12 12M18 6 6 18"/>'),
  menu: svg('<path d="M4 7h16M4 12h16M4 17h10"/>'),
  down: svg('<path d="m6 9 6 6 6-6"/>', 16),
  next: svg('<path d="M5 12h14M13 6l6 6-6 6"/>', 18),
  prev: svg('<path d="M19 12H5M11 6l-6 6 6 6"/>', 18),
  ask: svg('<path d="M4 5h16v11H9l-5 4Z"/>', 16),
  copy: svg('<rect x="8" y="8" width="12" height="12" rx="2.5"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>', 16),
  send: svg('<path d="M12 19V5M6 11l6-6 6 6"/>', 18),
  lock: svg('<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>', 13),
  full: svg('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>'),
  unfull: svg('<path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/>'),
  turn: svg('<rect x="7" y="3" width="10" height="18" rx="2"/><path d="M3 14a9 9 0 0 0 7 7M21 10a9 9 0 0 0-7-7"/>', 28),
}

/** mots-clés du cours : chiffres (prix, parts, tailles) et termes importants (profils, canaux…) */
function keywordMarker(lesson: Lesson) {
  const terms = new Set<string>([lesson.place])
  for (const c of lesson.chapters) {
    c.personas?.forEach((p) => terms.add(p.name))
    for (const s of c.scenes) {
      const v = s.visual
      if (v.kind === 'hbars') v.items.forEach((x) => x.label.length >= 2 && !x.mine && terms.add(x.label))
      if (v.kind === 'list') v.items.forEach((x) => x.title.length <= 8 && terms.add(x.title))
      if (v.kind === 'stats') v.items.forEach((x) => terms.add(x.label))
    }
  }
  const list = [...terms].filter((t) => t.length >= 2).sort((a, b) => b.length - a.length)
  const termRe = list.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')
  const numRe = '百分之[\\d.]+|[€$£¥]\\d[\\d,.]*(?:[–-][€$£¥]?\\d[\\d,.]*)?|\\d[\\d,.]*\\s?(?:%|亿[欧美英]?[元镑]?|个品牌|个月|岁)'
  const re = new RegExp(`(${termRe ? `${termRe}|` : ''}${numRe})`, 'g')
  /** découpe un texte en morceaux : [texte, est-ce un mot-clé ?] */
  const split = (text: string): [string, boolean][] => {
    const out: [string, boolean][] = []
    let last = 0
    for (const m of text.matchAll(re)) {
      if (m.index! > last) out.push([text.slice(last, m.index), false])
      out.push([m[0], true])
      last = m.index! + m[0].length
    }
    if (last < text.length) out.push([text.slice(last), false])
    return out
  }
  const mark = (text: string) => split(text).map(([t, k]) => (k ? `<mark class="kw" data-kw="${esc(t)}">${esc(t)}</mark>` : esc(t))).join('')
  return { split, mark }
}

/**
 * Ouvre la salle de classe. Version française de l'équipe (dev) : le cours est d'abord traduit en entier
 * (écran « Traduction… »), puis affiché en français ; Liu Kanshan continue de parler chinois.
 * Le choix « 中文 | Français » en haut rouvre le cours traduit là où on en était.
 */
export function openClassroom(o: ClassroomOptions) {
  let cur: ReturnType<typeof mountClassroom> | null = null
  let gone = false
  let stopWait: (() => void) | null = null
  const open = async (start = o.start) => {
    let lesson = o.lesson
    if (frOn()) {
      stopWait = frLoader('Traduction du cours en français…')
      lesson = await frDeep(o.lesson, `Cours vidéo de Liu Kanshan : vendre sur le marché « ${o.lesson.place} »`)
      stopWait()
      stopWait = null
    }
    if (gone) return
    cur = mountClassroom({ ...o, lesson, start }, o.lesson, (at) => {
      cur?.dispose()
      cur = null
      void open(at)
    })
  }
  void open()
  return {
    close: (chain = false) => {
      gone = true
      stopWait?.()
      if (cur) cur.close(chain)
      else o.onClose()
    },
  }
}

function mountClassroom(o: ClassroomOptions, spoken: Lesson, onSwitch: (at: { ci: number; si: number }) => void) {
  const { lesson, costume, flag } = o
  const kw = keywordMarker(lesson)
  const beats: Beat[] = []
  lesson.chapters.forEach((c, ci) =>
    c.scenes.forEach((s, si) => s.lines.forEach((text, li) => beats.push({ ci, si, text, voice: spoken.chapters[ci]?.scenes[si]?.lines[li] ?? text }))),
  )
  const scene = (b: Beat): Scene => lesson.chapters[b.ci].scenes[b.si]

  const root = document.createElement('div')
  root.className = 'cr'
  root.setAttribute('role', 'dialog')
  root.setAttribute('aria-label', lesson.title)
  root.innerHTML = `
    <header class="cr-top">
      <div class="cr-menu">
        <button class="cr-menu-btn" type="button" aria-expanded="false">${I.menu}<span class="cr-crumb"><b></b></span>${I.down}</button>
        <div class="cr-drop">
          <p class="cr-drop-h">本课路线</p>
          <ol class="cr-drop-list">${lesson.chapters
            .map(
              (c, ci) =>
                `<li data-ci="${ci}"><button type="button" data-ci="${ci}"><em>${ci + 1}</em><span>${esc(c.title)}</span><small>${c.scenes.map((s) => esc(s.title)).join(' · ')}</small></button></li>`,
            )
            .join('')}</ol>
          <p class="cr-drop-h">工作室</p>
          ${o.links.map((l) => `<a href="${l.href}">${esc(l.label)}</a>`).join('')}
        </div>
      </div>
      <div class="cr-ctrl">
        <button class="cr-btn cr-play" type="button" aria-label="暂停">${I.pause}</button>
        <div class="cr-vol"><button class="cr-btn cr-mute" type="button" aria-label="静音">${I.sound}</button><span class="cr-vol-pop"><input type="range" min="0" max="100" value="15" aria-label="音量" /><span class="cr-vol-n">15%</span></span></div>
        <button class="cr-btn cr-full" type="button" aria-label="横屏全屏">${I.full}</button>
        <button class="cr-btn cr-close" type="button" aria-label="退出课堂">${I.close}</button>
      </div>
    </header>

    <div class="cr-body">
      <main class="cr-stage">
        <div class="cr-board-wrap">
          <div class="cr-board"></div>
          <div class="cr-hello" hidden role="dialog" aria-label="欢迎">
            <b>欢迎来到课堂！</b>
            <p>黑板上的<em>数字</em>，点一下就能问我出处；有问题，就点<em>问刘看山</em>。</p>
          </div>
          <div class="cr-turn" aria-hidden="true">${I.turn}<span><b>横过来看更清楚</b><small>左边看课，右边看字幕和问答</small></span></div>
          <div class="cr-pet"><span class="cr-spark" aria-hidden="true"><i></i><i></i></span></div>
        </div>
        <nav class="cr-nav">
          <button class="cr-prev" type="button">${I.prev}<span>上一步</span></button>
          <button class="cr-next" type="button"><span></span>${I.next}</button>
        </nav>
      </main>
      <aside class="cr-side">
        <div class="cr-tabs" role="tablist">
          <button type="button" role="tab" data-tab="live" class="is-on" aria-selected="true"><i class="cr-rec" aria-hidden="true"></i>实时字幕</button>
          <button type="button" role="tab" data-tab="chat" aria-selected="false">${I.ask}问刘看山<i class="cr-tab-dot" aria-hidden="true"></i></button>
        </div>
        <section class="cr-pane cr-pane-live" data-pane="live">
          <div class="cr-feed" aria-live="polite"></div>
        </section>
        <section class="cr-pane cr-pane-chat" data-pane="chat" hidden>
          <div class="cr-chat"><div class="cr-chat-empty">
            <p>想问什么都可以，点一个问题试试：</p>
            <div class="cr-sugs">${(o.sugs ?? ['这一页讲的是什么？', `${o.lesson.place}的消费者预算是多少？`, '我应该先上哪个渠道？', '我的产品该怎么定价？'])
              .map((q) => `<button type="button" data-q="${esc(q)}">${esc(q)}</button>`)
              .join('')}</div>
            <small>也可以直接点黑板上的任何内容。</small>
          </div></div>
          <form class="cr-ask neon-bar"><input type="text" placeholder="输入问题…" aria-label="向刘看山提问" /><button type="submit" aria-label="提问">${I.send}</button></form>
        </section>
      </aside>
      <div class="cr-pop" hidden></div>
    </div>

    <div class="cr-end" hidden>
      <div class="cr-end-card">
        <b>这节课讲完啦！</b>
        <p>${o.end ? esc(o.end.text) : `我把整节课变成了一张${marketById(o.lesson.market)?.home ? '开拓' : '出海'}路线图：一步一步完成，每过一关，我就解锁一件装扮！`}</p>
        <div><button type="button" class="cr-again">再听一遍</button><button type="button" class="cr-done">${o.end ? esc(o.end.done) : `查看我的${marketById(o.lesson.market)?.home ? '开拓' : '出海'}路线图`}</button>${o.extra ? `<a class="cr-extra" href="${esc(o.extra.href)}">${esc(o.extra.label)}</a>` : ''}</div>
      </div>
    </div>`
  document.body.append(root)
  document.documentElement.classList.add('cr-open')
  requestAnimationFrame(() => root.classList.add('is-on'))

  const $ = <T extends HTMLElement>(s: string) => root.querySelector<T>(s)!
  const boardHost = $('.cr-board')
  const pet = $('.cr-pet')
  const feed = $('.cr-feed')
  const chat = $('.cr-chat')
  const pop = $('.cr-pop')
  const volN = $('.cr-vol-n')
  /* --- les deux onglets de droite --- */
  let tab = 'live'
  const setTab = (t: string) => {
    tab = t
    root.querySelectorAll<HTMLElement>('.cr-tabs button').forEach((b) => {
      const on = b.dataset.tab === t
      b.classList.toggle('is-on', on)
      b.setAttribute('aria-selected', String(on))
      if (on) b.classList.remove('has-new')
    })
    root.querySelectorAll<HTMLElement>('[data-pane]').forEach((p) => (p.hidden = p.dataset.pane !== t))
    if (t === 'live') feed.scrollTop = feed.scrollHeight
  }
  root.querySelector('.cr-tabs')!.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-tab]')
    if (b) setTab(b.dataset.tab!)
  })
  const playBtn = $<HTMLButtonElement>('.cr-play')
  const muteBtn = $<HTMLButtonElement>('.cr-mute')
  const volIn = $<HTMLInputElement>('.cr-vol input')
  void mountCostume(pet, costume)
  // pour écrire : le même corps sans la baguette (le feutre passe derrière ses doigts)
  if (['fr', 'de', 'us', 'gb', 'in'].includes(costume.code)) {
    const body = pet.querySelector('.part-body')
    const bare = document.createElement('img')
    bare.className = 'part part-full part-body-write'
    bare.src = `/pet-country/${costume.code}/body-write.webp`
    bare.alt = ''
    bare.decoding = 'async'
    bare.draggable = false
    body?.after(bare)
  }

  let idx = 0
  let playing = false
  let shown = ''
  let reached = -1
  let volume = 0.15
  let muted = false
  let speech: Speech | null = null
  let token = 0
  let chars: HTMLElement[] = []
  // les lignes déjà écrites dans la colonne (une par phrase), et les chapitres déjà ouverts
  const lines = new Map<number, HTMLElement>()
  const cats = new Set<number>()
  // on suit le bas de la colonne, sauf si l'utilisateur remonte lire
  let stick = true
  feed.addEventListener('scroll', () => (stick = feed.scrollHeight - feed.scrollTop - feed.clientHeight < 40), { passive: true })
  const toBottom = () => stick && feed.scrollTo({ top: feed.scrollHeight, behavior: 'smooth' })
  let nextTimer = 0

  /* --- Liu écrit le tableau, debout sur une échelle à roulettes ---
     Il tient le feutre dans sa main ; la pointe est là où la lettre se dessine. L'échelle (fixe, grande) roule le long
     du tableau sous lui, et il monte ou descend les barreaux selon la ligne. En écrivant une ligne, l'échelle glisse
     doucement avec lui ; il ne se retourne qu'en changeant de bloc. */
  /* Le feutre, tenu dans son poing à la place de la baguette dessinée (effacée : body-write.webp, une par tenue).
     GRIP : là où la baguette entrait dans le poing (fraction de l'image, tourné vers la droite) et son angle
     (degrés depuis la verticale, vers la droite) — mesurés sur chaque image. Le feutre pivote autour de ce point :
     sa pointe va exactement sur la lettre (plus haut, plus bas) sans que Liu bouge pour quelques pixels. */
  const GRIPS: Record<string, { x: number; y: number; a: number }> = {
    fr: { x: 0.7513, y: 0.4225, a: 42.9 },
    de: { x: 0.7456, y: 0.4415, a: 42 },
    us: { x: 0.7627, y: 0.4544, a: 42.1 },
    gb: { x: 0.745, y: 0.4369, a: 42.1 },
    in: { x: 0.8128, y: 0.4779, a: 34.3 },
  }
  const GRIP = GRIPS[costume.code] ?? GRIPS.fr
  /** distance de la prise à la pointe, en fraction de la largeur de Liu (voir .cr-marker : longueur 22 %, tenu par le bout, à 86 %) */
  const REACH = 0.22 * 0.86
  /** angles permis : presque vertical (vers le haut) jusqu'à pointe en bas */
  const A_MIN = 6
  const A_MAX = 165
  let writer: BoardWriter | null = null
  const wrap = root.querySelector<HTMLElement>('.cr-board-wrap')!
  const marker = document.createElement('span')
  marker.className = 'cr-marker'
  marker.setAttribute('aria-hidden', 'true')
  marker.style.setProperty('--gx', String(GRIP.x))
  marker.style.setProperty('--gy', String(GRIP.y))
  marker.style.setProperty('--a', `${GRIP.a}deg`)
  // le marchepied à roulettes (images d'Amir, web/public/scenery/stool-1…5.webp : 1 à 5 marches, détourées).
  // On prend celui dont la marche du haut tombe sous ses pieds, à la bonne taille ; quand Liu monte ou descend,
  // on passe au marchepied d'une marche de plus ou de moins (fondu).
  // aspect = hauteur / largeur ; foot = hauteur de la marche du haut (là où il pose les pieds) / largeur ;
  // footX = milieu de cette marche / largeur
  const STOOLS = [
    { aspect: 1.1349, foot: 0.642, footX: 0.4738 },
    { aspect: 1.137, foot: 0.7633, footX: 0.5121 },
    { aspect: 1.4189, foot: 1.068, footX: 0.5443 },
    { aspect: 1.4199, foot: 1.1168, footX: 0.5614 },
    { aspect: 1.4592, foot: 1.1994, footX: 0.5393 },
  ]
  const ladder = document.createElement('div')
  ladder.className = 'cr-ladder'
  ladder.setAttribute('aria-hidden', 'true')
  // une ombre de contact sous chaque roue (positions mesurées sur les images : x et hauteur du bas de la roue,
  // en fraction de la largeur ; les roues arrière sont plus haut, plus loin)
  const WHEELS = [
    [0.078, 0.025],
    [0.293, 0.155],
    [0.7, 0.003],
    [0.922, 0.147],
  ]
  ladder.innerHTML = `<i class="cr-ladder-floor"></i>${WHEELS.map(([x, b], k) => `<i class="cr-wheel-shade${k % 2 ? ' is-back' : ''}" style="left:${x * 100}%;--b:${b}"></i>`).join('')}${STOOLS.map((_, k) => `<img src="/scenery/stool-${k + 1}.webp?v=2" alt="" decoding="async" draggable="false">`).join('')}`
  const stoolImgs = [...ladder.querySelectorAll('img')]
  /** le marchepied pour monter de `need` px (null : pas besoin, il reste au sol) ; lw0 = sa largeur normale.
   *  Toutes les hauteurs ont un marchepied (avant, certaines n'en avaient aucun : Liu flottait), et on garde celui
   *  qui est déjà là tant qu'il convient (avant, à hauteur presque égale, il changeait d'image à chaque lettre) */
  let stoolK = -1
  function pickStool(need: number, lw0: number) {
    const fits = (k: number, lo: number, hi: number) => {
      const sc = need / (STOOLS[k].foot * lw0)
      return sc >= (k === 0 ? 0.84 : lo) && sc <= (k === 4 ? Infinity : hi)
    }
    if (stoolK >= 0 && fits(stoolK, 0.72, 1.3)) return { k: stoolK }
    let best = -1
    let bestD = Infinity
    STOOLS.forEach((st, k) => {
      if (!fits(k, 0.8, 1.2)) return
      const d = Math.abs(Math.log(need / (st.foot * lw0)))
      if (d < bestD) {
        best = k
        bestD = d
      }
    })
    if (best < 0) best = need > STOOLS[4].foot * lw0 ? 4 : 0
    return { k: best }
  }
  let ladderHide = 0
  let lastTop: number | null = null
  let faceLeft = false
  /* Le mouvement : calculé à chaque image (plus de transitions CSS relancées à chaque lettre, qui prenaient du
     retard et laissaient le feutre loin derrière l'écriture). Chaque déplacement part de là où il est vraiment. */
  type Pose = { left: number; top: number; a: number; ladder: number }
  let cur: Pose | null = null
  let move: { from: Pose; to: Pose; t0: number; ms: number; ease: (t: number) => number } | null = null
  let raf = 0
  const smooth = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2)
  const lerp = (a: number, b: number, t: number) => a + (b - a) * t
  function draw(q: Pose) {
    pet.style.left = `${q.left}px`
    pet.style.top = `${q.top}px`
    marker.style.setProperty('--a', `${q.a}deg`)
    if (ladder.classList.contains('is-on')) ladder.style.left = `${q.ladder}px`
  }
  function frame(now: number) {
    raf = 0
    if (!move || !cur) return
    const t = move.ms > 0 ? Math.min(1, (now - move.t0) / move.ms) : 1
    const k = move.ease(t)
    const f = move.from
    const to = move.to
    cur = { left: lerp(f.left, to.left, k), top: lerp(f.top, to.top, k), a: lerp(f.a, to.a, k), ladder: lerp(f.ladder, to.ladder, k) }
    draw(cur)
    if (t < 1) raf = requestAnimationFrame(frame)
    else move = null
  }
  function poseTo(to: Pose, ms: number, travel: boolean) {
    if (!cur || ms <= 0) {
      cur = to
      move = null
      draw(to)
      return
    }
    move = { from: cur, to, t0: performance.now(), ms, ease: travel ? smooth : (t) => t }
    if (!raf) raf = requestAnimationFrame(frame)
  }

  function penAt(p: { x: number; y: number } | null, ms = 0, travel = false, ink: 'blue' | 'black' = 'black') {
    const r = wrap.getBoundingClientRect()
    const bob = pet.querySelector<HTMLElement>('.bob') ?? pet
    const rig = pet.querySelector<HTMLElement>('.rig') ?? bob
    if (!p || !r.width) {
      // fini : il range le feutre, descend de l'échelle et revient à sa place, tourné vers la classe
      cancelAnimationFrame(raf)
      raf = 0
      move = null
      cur = null
      pet.classList.remove('is-writing', 'is-face-left', 'is-climbing')
      for (const k of ['left', 'top', 'bottom', 'transition']) pet.style.removeProperty(k)
      marker.remove()
      window.clearTimeout(ladderHide)
      ladder.classList.remove('is-on')
      stoolK = -1
      lastTop = null
      return
    }
    if (marker.parentElement !== rig) rig.prepend(marker)
    // le feutre qu'il tient : bleu quand il écrit en bleu, noir quand il écrit en noir
    marker.classList.toggle('is-blue', ink === 'blue')
    if (ladder.parentElement !== wrap) wrap.append(ladder)
    // le bruit du feutre, pendant qu'il trace (pas quand il se déplace feutre levé)
    if (!travel) scribble(ms, muted ? 0 : volume)
    const W = r.width
    const H = r.height
    // jamais hors du tableau : la pointe reste dans la surface d'écriture
    const px = Math.max(0.03 * W, Math.min(0.97 * W, p.x - r.left))
    const py = Math.max(0.05 * H, Math.min(0.95 * H, p.y - r.top))
    const x = px / W
    // il se tient à droite de ce qu'il écrit (tourné vers la gauche), sauf vers le bord droit ; décidé au début d'un bloc
    if (!pet.classList.contains('is-writing') || travel) faceLeft = x < 0.7
    pet.classList.add('is-writing')
    pet.classList.toggle('is-face-left', faceLeft)
    pet.style.transition = 'none'
    pet.style.bottom = 'auto'
    const w = bob.offsetWidth
    const h = bob.offsetHeight
    const e = REACH * w
    const gy = GRIP.y * h
    // ses pieds : sur le marchepied (jamais plus bas que le sol, un peu sous le bas du tableau)
    // sur téléphone, le tableau est collé aux boutons : le sol est le bas du tableau
    const small = W < 700
    const floor = H * (small ? 0.985 : 1.1)
    const ground = floor - h * 0.965
    /** de combien la pointe manque la lettre si Liu se tient à cette hauteur (0 : le feutre l'atteint en pivotant) */
    const cosMin = Math.cos((A_MAX * Math.PI) / 180)
    const miss = (top: number) => {
      const c = -(py - (top + gy)) / e
      return c > 1 ? (c - 1) * e : c < cosMin ? (cosMin - c) * e : 0
    }
    // la hauteur idéale : le feutre à son angle naturel (celui de la baguette dans l'image)
    // pour les dernières lignes, le sol est trop haut (surtout sur téléphone, où c'est le bas du tableau) : même feutre
    // pointé vers le bas, la pointe restait une ligne au-dessus. Il descend alors juste assez pour l'atteindre
    const lowest = Math.max(ground, py - gy + e * cosMin * 0.97)
    let top = Math.min(py - (gy - e * Math.cos((GRIP.a * Math.PI) / 180)), lowest)
    // juste un peu au-dessus du sol : au sol ou sur le plus petit marchepied (jamais de « bébé » marchepied) ;
    // on prend celui d'où le feutre atteint la lettre, sinon le plus proche
    const minStep = STOOLS[0].foot * w * (small ? 0.95 : 1.05) * 0.85
    // au sol, il peut aussi reculer d'un petit pas (ses pieds un peu plus haut, toujours sous le tableau) : de quoi
    // atteindre une lettre juste trop haute pour lui sans marchepied. Avant, ni le sol ni le plus petit marchepied
    // n'atteignaient ces lignes-là, et la pointe restait à ~20 px de la lettre (pas sur téléphone : le sol y est le
    // bas du tableau)
    const slack = small ? 0 : Math.max(0, floor - H * 1.02)
    if (ground - top > 0 && ground - top < minStep) {
      const a = Math.max(ground - slack, Math.min(ground, py - gy + e * 0.97))
      const b = ground - minStep
      top = miss(a) <= miss(b) ? a : b
    }
    // pendant une ligne, il ne monte ni ne descend tant que le feutre atteint les lettres en pivotant
    if (!travel && lastTop !== null && Math.abs(top - lastTop) < h * 0.25 && miss(lastTop) === 0) top = lastTop
    lastTop = top
    // l'angle du feutre pour que la pointe tombe sur la lettre
    const c = Math.max(cosMin, Math.min(1, -(py - (top + gy)) / e))
    const a = Math.max(A_MIN, (Math.acos(c) * 180) / Math.PI)
    const reachX = GRIP.x * w + e * Math.sin((a * Math.PI) / 180)
    const left = px - (faceLeft ? w - reachX : reachX)
    // le marchepied : posé au sol, la marche du haut sous ses pieds ; il roule avec lui
    const need = ground - top
    const lw0 = w * (small ? 0.95 : 1.05)
    const climbing = need > slack + 0.5
    window.clearTimeout(ladderHide)
    let ladderLeft = cur?.ladder ?? 0
    if (climbing) {
      const k = pickStool(need, lw0).k
      stoolK = k
      const st = STOOLS[k]
      const lw = need / st.foot
      const lh = lw * st.aspect
      stoolImgs.forEach((im, j) => im.classList.toggle('is-on', j === k))
      ladderLeft = left + w * (faceLeft ? 0.56 : 0.44) - lw * st.footX
      // il vient d'apparaître : posé directement au bon endroit (pas de glissement depuis l'ancienne place)
      const appearing = !ladder.classList.contains('is-on')
      ladder.style.transition = appearing ? 'none' : `top ${ms}ms ease, width ${ms}ms ease, height ${ms}ms ease, opacity 0.15s`
      ladder.style.width = `${lw}px`
      ladder.style.setProperty('--lw', `${lw}px`)
      ladder.style.height = `${lh}px`
      ladder.style.top = `${floor - lh}px`
      if (appearing) {
        ladder.style.left = `${ladderLeft}px`
        if (cur) cur = { ...cur, ladder: ladderLeft }
      }
      ladder.classList.add('is-on')
    } else if (ladder.classList.contains('is-on')) {
      // il redescend au sol : le marchepied reste là jusqu'à ce qu'il soit arrivé en bas (sinon il flotte un instant)
      stoolK = -1
      ladderHide = window.setTimeout(() => ladder.classList.remove('is-on'), ms)
    }
    // sur le marchepied : pas d'ombre au sol sous ses pieds
    pet.classList.toggle('is-climbing', climbing)
    poseTo({ left, top, a, ladder: ladderLeft }, ms, travel)
  }

  /* --- tableau et étapes --- */
  /** combien de temps Liu va parler sur ce tableau (à partir de la phrase en cours) : le tableau s'écrit pendant ce temps
   *  (estimé d'après le texte : ~4,3 caractères chinois par seconde, ~15 lettres latines par seconde, plus les respirations) */
  function sceneVoiceMs(ci: number, si: number) {
    let from = beats.findIndex((b) => b.ci === ci && b.si === si)
    if (beats[idx]?.ci === ci && beats[idx]?.si === si) from = idx
    let ms = 0
    for (let k = from; k >= 0 && k < beats.length && beats[k].ci === ci && beats[k].si === si; k++) {
      const v = beats[k].voice
      const cjk = (v.match(/[\u3400-\u9fff]/g) ?? []).length
      ms += cjk * 230 + (v.length - cjk) * 65 + 350
    }
    // fini un peu avant la fin de la voix, et jamais en moins de 4 s
    return Math.max(4000, ms * 0.95 - 450)
  }

  let holdWriting = false
  let heldBoard: { bd: HTMLElement; ci: number; si: number } | null = null
  function showScene(ci: number, si: number) {
    const key = `${ci}.${si}`
    if (key === shown) return
    shown = key
    writer?.finish()
    const bd = renderBoard(lesson, ci, si, flag, true, { mark: kw.mark, handwrite: true })
    boardHost.replaceChildren(bd)
    // Liu écrit le tableau au feutre : il se place près de ce qu'il écrit, tourné vers le tableau, et le feutre suit
    // pendant l'accueil : le tableau est là, vide ; Liu commence à écrire quand le cours démarre
    if (holdWriting) {
      bd.classList.add('is-held')
      heldBoard = { bd, ci, si }
    } else writer = writeBoard(bd, penAt, { ms: sceneVoiceMs(ci, si) })
    if (ci > reached) reached = ci
    const c = lesson.chapters[ci]
    $('.cr-crumb b').textContent = c.title
    root.querySelectorAll<HTMLElement>('.cr-drop-list li').forEach((li) => {
      const i = Number(li.dataset.ci)
      li.classList.toggle('is-on', i === ci)
      li.classList.toggle('is-reached', i <= reached)
    })
    const nextC = lesson.chapters[ci + 1]
    $('.cr-next span').textContent = nextC ? `下一步：${nextC.title}` : '结束课程'
    $<HTMLButtonElement>('.cr-prev').disabled = ci === 0 && si === 0
  }

  /* --- la colonne : un chapitre apparaît quand on l'atteint, puis ses phrases s'écrivent en direct --- */
  // chaque chapitre est un bloc, comme les chapitres d'une vidéo : numéro, titre, puis ses phrases
  const chapBodies = new Map<number, HTMLElement>()
  function addCat(ci: number): HTMLElement {
    const known = chapBodies.get(ci)
    if (known) return known
    cats.add(ci)
    const c = lesson.chapters[ci]
    const sec = document.createElement('section')
    sec.className = 'cr-chap'
    sec.dataset.ci = String(ci)
    sec.innerHTML = `
      <button type="button" class="cr-chap-h" data-ci="${ci}">
        <em>${String(ci + 1).padStart(2, '0')}</em>
        <span><b>${esc(c.title)}</b><small>${esc(c.scenes.map((x) => x.title).join(' · '))}</small></span>
      </button>
      <div class="cr-chap-b"></div>`
    // les chapitres restent dans l'ordre, même si on saute en avant puis en arrière
    const after = [...feed.querySelectorAll<HTMLElement>('.cr-chap')].find((x) => Number(x.dataset.ci) > ci)
    feed.insertBefore(sec, after ?? null)
    const body = sec.querySelector<HTMLElement>('.cr-chap-b')!
    chapBodies.set(ci, body)
    return body
  }
  feed.addEventListener('click', (e) => {
    const h = (e.target as HTMLElement).closest<HTMLElement>('.cr-chap-h')
    if (h) goTo(Number(h.dataset.ci))
  })
  function setLive(i: number, text: string) {
    const body = addCat(beats[i].ci)
    feed.querySelectorAll('.cr-chap').forEach((x) => x.classList.toggle('is-now', Number((x as HTMLElement).dataset.ci) === beats[i].ci))
    feed.querySelectorAll('.cr-line.is-now').forEach((x) => x.classList.remove('is-now'))
    let line = lines.get(i)
    if (!line) {
      line = document.createElement('p')
      line.className = 'cr-line'
      // dans l'ordre des phrases du chapitre
      const after = [...body.querySelectorAll<HTMLElement>('.cr-line')].find((x) => Number(x.dataset.i) > i)
      line.dataset.i = String(i)
      body.insertBefore(line, after ?? null)
      lines.set(i, line)
    }
    line.classList.add('is-now')
    line.replaceChildren()
    chars = []
    for (const [t, isKw] of kw.split(text)) {
      const holder: HTMLElement = isKw ? document.createElement('mark') : line
      if (isKw) {
        holder.className = 'kw'
        holder.dataset.kw = t
        line.append(holder)
      }
      for (const ch of Array.from(t)) {
        const sp = document.createElement('span')
        sp.textContent = ch
        holder.append(sp)
        chars.push(sp)
      }
    }
    toBottom()
  }
  const progressTo = (p: number) => {
    const n = Math.ceil(p * chars.length)
    chars.forEach((c, i) => c.classList.toggle('on', i < n))
  }

  /* --- déroulé --- */
  function run(i: number) {
    stopSpeech()
    const my = ++token
    idx = i
    const b = beats[i]
    showScene(b.ci, b.si)
    setLive(i, b.text)
    progressTo(0)
    // la phrase suivante se prépare pendant que celle-ci est dite (pas de blanc)
    if (beats[i + 1]) void prefetch(beats[i + 1].voice)
    pet.classList.add('is-talking')
    speech = say(b.voice, {
      volume: muted ? 0 : volume,
      onProgress: (p) => my === token && progressTo(p),
      onEnd: () => {
        if (my !== token) return
        pet.classList.remove('is-talking')
        progressTo(1)
        const nb = beats[i + 1]
        if (!nb) return finish()
        // un petit temps de respiration, un peu plus long quand le tableau change
        const sceneChange = nb.si !== b.si || nb.ci !== b.ci
        const pauseMs = sceneChange ? 900 : 350
        const go = () => (nextTimer = window.setTimeout(() => my === token && playing && run(i + 1), pauseMs))
        // le tableau change : on laisse Liu finir d'écrire (au plus 6 s), pour ne jamais couper son écriture
        if (sceneChange && writer) {
          const w = writer
          void Promise.race([w.done, new Promise((r) => window.setTimeout(r, 6000))]).then(() => my === token && go())
        } else go()
      },
    })
  }
  function stopSpeech() {
    window.clearTimeout(nextTimer)
    speech?.stop()
    speech = null
    pet.classList.remove('is-talking')
  }
  /**
   * Plus de voile « 开始上课 » (demande d'Amir) : le cours démarre tout de suite. Si le navigateur bloque encore le son
   * (aucun toucher sur la page), la phrase avance sans voix ; au premier toucher, on la reprend avec la voix.
   */
  function soundOnTouch() {
    root.addEventListener('pointerdown', () => playing && window.setTimeout(() => playing && run(idx), 0), { once: true, capture: true })
  }
  function play() {
    chat.querySelectorAll('.cr-resume').forEach((x) => x.remove())
    closePop()
    $('.cr-end').hidden = true
    playing = true
    playBtn.innerHTML = I.pause
    playBtn.setAttribute('aria-label', '暂停')
    root.classList.remove('is-paused')
    writer?.resume()
    run(idx)
  }
  function pause() {
    playing = false
    token++
    stopSpeech()
    // tout s'arrête, pas seulement la voix : l'écriture au tableau aussi (Liu reste où il est)
    writer?.pause()
    playBtn.innerHTML = I.play
    playBtn.setAttribute('aria-label', '继续')
    root.classList.add('is-paused')
  }
  function finish() {
    playing = false
    playBtn.innerHTML = I.play
    if (o.then) return waitForNext(o.then)
    $('.cr-end').hidden = false
  }
  // l'aperçu est fini : on attend le cours complet, puis on y passe directement
  function waitForNext(t: NonNullable<ClassroomOptions['then']>) {
    const card = $('.cr-end-card')
    card.classList.add('is-wait')
    card.innerHTML = `<span class="cr-wait-spin" aria-hidden="true"></span><b>${esc(t.text)}</b><span class="cr-wait-bar"><i></i></span><p class="cr-wait-pct"></p>`
    $('.cr-end').hidden = false
    const bar = card.querySelector<HTMLElement>('.cr-wait-bar i')!
    const pct = card.querySelector<HTMLElement>('.cr-wait-pct')!
    let done = false
    const tickBar = () => {
      if (done) return
      const p = Math.round(Math.min(1, t.progress()) * 100)
      bar.style.width = `${p}%`
      pct.textContent = `课程制作中 · ${p}%`
      window.setTimeout(tickBar, 300)
    }
    tickBar()
    void t.wait.then(() => {
      done = true
      bar.style.width = '100%'
      pct.textContent = '好了，我们继续！'
      window.setTimeout(() => {
        close(true)
        t.go()
      }, 700)
    })
  }
  const goTo = (ci: number, si = 0) => {
    const i = beats.findIndex((b) => b.ci === ci && b.si === si)
    if (i < 0) return
    token++
    stopSpeech()
    idx = i
    play()
  }

  /* --- questions : un clic sur le tableau ou un mot, ou tapées ; réponse dans la colonne --- */
  const answerHtmlFor = (q: string, sc?: Scene) =>
    sc ? `<p>${kw.mark(sc.note)}</p><ul>${sc.points.map((x) => `<li>${kw.mark(x)}</li>`).join('')}</ul>` : answerHtml(lesson, q)
  /** pose une question ; `into` : la zone de réponse de la bulle (sinon, on montre l'onglet chat) */
  // les questions toutes prêtes de l'onglet chat (« 这一页讲的是什么？ » parle de la scène affichée)
  chat.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('.cr-sugs button')
    if (!b) return
    const q = b.dataset.q ?? b.textContent ?? ''
    ask(q, q === '这一页讲的是什么？' ? scene(beats[idx]) : undefined)
  })
  function ask(q: string, sc?: Scene, into?: HTMLElement) {
    if (playing) pause()
    chat.querySelector('.cr-chat-empty')?.remove()
    chat.querySelectorAll('.cr-resume').forEach((x) => x.remove())
    const me = document.createElement('div')
    me.className = 'cr-msg is-me'
    me.textContent = q
    const liu = document.createElement('div')
    liu.className = 'cr-msg is-liu'
    // pendant que Liu réfléchit : la petite boule animée (thinking orb)
    const thinking = (box: HTMLElement) => {
      box.innerHTML = '<span class="cr-think"><span class="cr-orb"></span><span>刘看山正在思考…</span></span>'
      return mountOrb(box.querySelector<HTMLElement>('.cr-orb')!, 'searching', 20)
    }
    const stops = [thinking(liu)]
    chat.append(me, liu)
    if (into) {
      into.hidden = false
      stops.push(thinking(into))
      if (tab !== 'chat') root.querySelector('[data-tab=chat]')!.classList.add('has-new')
    } else setTab('chat')
    chat.scrollTo({ top: chat.scrollHeight, behavior: 'smooth' })
    const my = ++token
    // la barre d'où part la question : l'orbe à la place de la flèche pendant que Liu réfléchit puis écrit
    const bar = into ? pop.querySelector<HTMLElement>('.cr-pop-form') : root.querySelector<HTMLElement>('.cr-ask')
    neonBusy(bar, true)
    window.setTimeout(() => {
      stops.forEach((stop) => stop())
      if (my !== token) return neonBusy(bar, false)
      const html = answerHtmlFor(q, sc)
      liu.innerHTML = html
      const shown = into ?? liu
      if (into) into.innerHTML = html
      typeOut(shown, { step: 18, sound: false })
      window.setTimeout(() => neonBusy(bar, false), Math.min(6000, (shown.textContent ?? '').length * 18 + 300))
      const resume = document.createElement('button')
      resume.type = 'button'
      resume.className = 'cr-resume'
      resume.innerHTML = `${I.play}<span>继续上课</span>`
      resume.addEventListener('click', play)
      ;(into ? into : chat).append(resume)
      chat.scrollTo({ top: chat.scrollHeight, behavior: 'smooth' })
      pet.classList.add('is-talking')
      // en français (équipe), la voix chinoise ne lit pas la réponse traduite : elle se tait
      speech = say(liu.textContent ?? '', { volume: muted || frOn() ? 0 : volume, onEnd: () => pet.classList.remove('is-talking') })
    }, 1400)
  }

  /* --- un clic sur un élément : une petite bulle avec « 问刘看山 » ; ailleurs : pause / lecture --- */
  function closePop() {
    pop.hidden = true
    pop.classList.remove('is-in')
    root.querySelectorAll('.is-picked').forEach((x) => x.classList.remove('is-picked'))
  }
  /** la bulle : ce qu'on a cliqué, une question suggérée, un petit champ pour demander à Liu */
  function openPop(target: HTMLElement, label: string, suggestion: string, sc?: Scene) {
    closePop()
    const proof = target.dataset.proof ? proofOf(lesson, target.dataset.proof) : null
    target.classList.add('is-picked')
    pop.innerHTML = `
      <div class="cr-pop-head"><b>${esc(label.slice(0, 40))}${label.length > 40 ? '…' : ''}</b><button type="button" class="cr-pop-x" aria-label="关闭">${I.close}</button></div>
      ${proof ? `<button type="button" class="cr-pop-proof"><b>查看依据</b><span>${esc(proofLine(proof))}</span></button>` : ''}
      <button type="button" class="cr-pop-sug">${esc(suggestion)}</button>
      <div class="cr-pop-a" hidden></div>
      <form class="cr-pop-form neon-bar is-mini"><input type="text" placeholder="或者问点别的…" aria-label="问刘看山" /><button type="submit" aria-label="提问">${I.send}</button></form>`
    pop.hidden = false
    placePop(target)
    void pop.offsetWidth
    pop.classList.add('is-in')
    const a = pop.querySelector<HTMLElement>('.cr-pop-a')!
    const send = (q: string, withScene: boolean) => {
      ask(q, withScene ? sc : undefined, a)
      pop.querySelector('.cr-pop-sug')?.remove()
      placePop(target)
    }
    const popForm = pop.querySelector<HTMLFormElement>('.cr-pop-form')!
    attachMic(popForm, popForm.querySelector('input')!, { onStart: () => playing && pause() })
    pop.querySelector('.cr-pop-x')!.addEventListener('click', closePop)
    pop.querySelector('.cr-pop-proof')?.addEventListener('click', () => {
      if (playing) pause()
      openProof(proof!)
    })
    pop.querySelector('.cr-pop-sug')!.addEventListener('click', () => send(suggestion, true))
    pop.querySelector('.cr-pop-form')!.addEventListener('submit', (e) => {
      e.preventDefault()
      const input = pop.querySelector<HTMLInputElement>('.cr-pop-form input')!
      const q = input.value.trim()
      if (!q) return
      input.value = ''
      send(`关于「${label}」：${q}`, false)
    })
  }
  /** place la bulle au-dessus de l'élément (sans le cacher), la pointe vers lui ; en bas de l'écran au téléphone */
  function placePop(target: HTMLElement) {
    if (matchMedia('(max-width: 760px)').matches) {
      pop.classList.add('is-sheet')
      pop.style.left = ''
      pop.style.top = ''
      pop.style.bottom = ''
      return
    }
    pop.classList.remove('is-sheet')
    // la partie visible de l'élément (pour une colonne : la barre et son chiffre, pas toute la hauteur)
    const vis = target.matches('.viz-col') ? target.querySelector<HTMLElement>('b') ?? target : target
    const r = vis.getBoundingClientRect()
    const rr = root.getBoundingClientRect()
    const pw = pop.offsetWidth
    const ph = pop.offsetHeight
    const gap = 16
    const above = r.top - rr.top - ph - gap > 64
    pop.classList.toggle('is-below', !above)
    const cx = r.left - rr.left + r.width / 2
    const left = Math.max(12, Math.min(rr.width - pw - 12, cx - pw / 2))
    pop.style.left = `${left}px`
    // au-dessus : on l'accroche par le bas, pour qu'en grandissant (la réponse) elle monte au lieu de
    // recouvrir l'élément
    if (above) {
      pop.style.top = 'auto'
      pop.style.bottom = `${rr.bottom - r.top + gap}px`
    } else {
      pop.style.bottom = 'auto'
      pop.style.top = `${target.getBoundingClientRect().bottom - rr.top + gap}px`
    }
    pop.style.setProperty('--tip', `${Math.max(18, Math.min(pw - 18, cx - left))}px`)
  }
  /** un libellé lisible pour l'élément cliqué (pas « 85 2025 ») */
  function labelOf(block: HTMLElement): [string, string] {
    const txt = (sel: string) => block.querySelector(sel)?.textContent?.trim() ?? ''
    const unit = (block.closest('.viz')?.querySelector('.viz-title')?.textContent?.match(/[（(]([^）)]+)[）)]/)?.[1] ?? '').trim()
    if (block.matches('.viz-col')) {
      const v = txt('b')
      return [`${txt('span')}：${v}${unit && !v.endsWith('%') && !unit.includes('%') ? ` ${unit}` : ''}`, `${txt('span')}的数字说明了什么？`]
    }
    if (block.matches('.viz-row')) return [`${txt('span')}：${txt('b')}`, `为什么「${txt('span')}」是这个数字？`]
    if (block.matches('.viz-stat')) return [`${txt('span')}：${txt('b')}`, `「${txt('span')}」意味着什么？`]
    if (block.matches('.viz-persona')) return [txt('.viz-persona-top b'), `怎么打动「${txt('.viz-persona-top b')}」？`]
    if (block.matches('.viz-list li')) return [txt('b'), `「${txt('b')}」具体怎么做？`]
    return ['刘看山的解读', '再讲详细一点']
  }
  const BLOCKS = '.viz-col, .viz-row, .viz-list li, .viz-stat, .viz-persona, .bd-note'
  $('.cr-stage').addEventListener('click', (e) => {
    const t = e.target as HTMLElement
    if (t.closest('.cr-nav')) return
    const word = t.closest<HTMLElement>('.cr-board mark.kw')
    const block = word ? null : t.closest<HTMLElement>(`.cr-board :is(${BLOCKS})`)
    if (word) return openPop(word, word.dataset.kw ?? '', `「${word.dataset.kw}」是什么意思？`)
    if (block) {
      const [label, sug] = labelOf(block)
      return openPop(block, label, sug, scene(beats[idx]))
    }
    // un clic ailleurs : la bulle se ferme ; s'il n'y en avait pas, pause / reprise
    if (!pop.hidden) return closePop()
    ;(playing ? pause : play)()
  })
  // un mot surligné dans les sous-titres : même bulle
  feed.addEventListener('click', (e) => {
    const word = (e.target as HTMLElement).closest<HTMLElement>('mark.kw')
    if (word) openPop(word, word.dataset.kw ?? '', `「${word.dataset.kw}」是什么意思？`)
  })
  root.addEventListener('click', (e) => {
    const t = e.target as HTMLElement
    if (!t.closest('.cr-menu')) setMenu(false)
    // (le chemin du clic, car le bouton cliqué peut avoir déjà disparu de la bulle)
    const inside = e.composedPath().some((n) => n instanceof HTMLElement && n.matches('.cr-pop, .cr-stage, .cr-feed'))
    if (!inside) closePop()
  })
  // dictée : Liu se tait pendant qu'on lui parle
  attachMic($<HTMLFormElement>('.cr-ask'), $<HTMLInputElement>('.cr-ask input'), { onStart: () => playing && pause() })
  $('.cr-ask').addEventListener('submit', (e) => {
    e.preventDefault()
    const input = $<HTMLInputElement>('.cr-ask input')
    const q = input.value.trim()
    if (!q) return
    input.value = ''
    ask(q)
  })

  /* --- commandes --- */
  playBtn.addEventListener('click', () => (playing ? pause() : play()))
  $('.cr-next').addEventListener('click', () => {
    const ci = beats[idx].ci + 1
    if (ci >= lesson.chapters.length) finish()
    else goTo(ci)
  })
  $('.cr-prev').addEventListener('click', () => {
    const b = beats[idx]
    if (b.si > 0) goTo(b.ci, 0)
    else goTo(Math.max(0, b.ci - 1))
  })
  root.querySelectorAll('.cr-drop-list').forEach((list) =>
    list.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-ci]')
      if (!b || !b.closest('li.is-reached')) return
      setMenu(false)
      goTo(Number(b.dataset.ci))
    }),
  )
  const setVolume = (v: number) => {
    volume = v
    muted = v === 0 ? true : muted
    volIn.value = String(Math.round(v * 100))
    volIn.style.setProperty('--v', `${v * 100}%`)
    volN.textContent = muted ? '静音' : `${Math.round(v * 100)}%`
    muteBtn.innerHTML = muted || v === 0 ? I.mute : I.sound
    setLiveVolume(muted ? 0 : v)
  }
  volIn.addEventListener('input', () => {
    muted = false
    setVolume(Number(volIn.value) / 100)
  })
  // téléphone : le bouton du son ouvre un petit réglage juste en dessous (on peut descendre à 0), au lieu de couper net
  const smallVol = matchMedia('(max-width: 760px)')
  const volBox = $('.cr-vol')
  const setPop = (on: boolean) => {
    volBox.classList.toggle('is-pop', on)
    muteBtn.setAttribute('aria-expanded', String(on))
  }
  muteBtn.addEventListener('click', (e) => {
    if (smallVol.matches) {
      e.stopPropagation()
      setPop(!volBox.classList.contains('is-pop'))
      return
    }
    muted = !muted
    setVolume(volume || 0.15)
  })
  document.addEventListener('pointerdown', (e) => {
    if (volBox.classList.contains('is-pop') && !volBox.contains(e.target as Node)) setPop(false)
  })
  setVolume(volume)

  const menuBtn = $<HTMLButtonElement>('.cr-menu-btn')
  const setMenu = (open: boolean) => {
    $('.cr-menu').classList.toggle('is-open', open)
    menuBtn.setAttribute('aria-expanded', String(open))
  }
  menuBtn.addEventListener('click', (e) => {
    e.stopPropagation()
    setMenu(!$('.cr-menu').classList.contains('is-open'))
  })
  root.querySelectorAll<HTMLAnchorElement>('.cr-drop a').forEach((a) => a.addEventListener('click', () => close()))

  $('.cr-again').addEventListener('click', () => goTo(0))
  root.querySelector('.cr-extra')?.addEventListener('click', () => close())
  $('.cr-done').addEventListener('click', () => {
    close()
    if (o.end) o.end.onDone()
    else location.hash = 'roadmap'
  })
  $('.cr-close').addEventListener('click', () => close())
  /* téléphone : plein écran à l'horizontale (le cours à gauche, sous-titres et chat à droite, classroom.css).
     Android : vrai plein écran et écran tourné tout seul ; iPhone : on demande de tourner le téléphone. */
  const fullBtn = $('.cr-full')
  const setFull = (on: boolean) => {
    root.classList.toggle('is-full', on)
    fullBtn.innerHTML = on ? I.unfull : I.full
    fullBtn.setAttribute('aria-label', on ? '退出全屏' : '横屏全屏')
  }
  // « tourne ton téléphone » : une petite bulle qui apparaît 2 secondes puis s'en va (jamais un voile qui bloque)
  const portrait = matchMedia('(max-width: 900px) and (orientation: portrait)')
  let turnTimer = 0
  const hintTurn = () => {
    if (!portrait.matches) return
    const t = $('.cr-turn')
    t.classList.remove('is-on')
    void t.offsetWidth
    t.classList.add('is-on')
    window.clearTimeout(turnTimer)
    turnTimer = window.setTimeout(() => t.classList.remove('is-on'), 2200)
  }
  // une fois à l'ouverture du cours, quand Liu a fini de dire bonjour
  window.setTimeout(hintTurn, 4200)
  fullBtn.addEventListener('click', () => {
    const on = !root.classList.contains('is-full')
    setFull(on)
    if (on) hintTurn()
    const scr = screen as Screen & { orientation?: ScreenOrientation & { lock?: (o: string) => Promise<void> } }
    if (on) {
      void root
        .requestFullscreen?.()
        .then(() => scr.orientation?.lock?.('landscape'))
        .catch(() => undefined)
    } else {
      scr.orientation?.unlock?.()
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined)
    }
  })
  document.addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement && root.classList.contains('is-full') && root.isConnected) setFull(false)
  })
  const onKey = (e: KeyboardEvent) => {
    if ((e.target as HTMLElement).closest('input')) return
    if (e.key === 'Escape') close()
    if (e.key === ' ') {
      e.preventDefault()
      ;(playing ? pause : play)()
    }
    if (e.key === 'ArrowRight') $<HTMLButtonElement>('.cr-next').click()
    if (e.key === 'ArrowLeft') $<HTMLButtonElement>('.cr-prev').click()
  }
  document.addEventListener('keydown', onKey)

  // version française de l'équipe : on rouvre le cours traduit à la scène en cours
  const sw = langSwitch(() => onSwitch({ ci: beats[idx].ci, si: beats[idx].si }))
  if (sw) $('.cr-ctrl').prepend(sw)
  function dispose() {
    writer?.finish()
    token++
    stopSpeech()
    document.removeEventListener('keydown', onKey)
    root.remove()
  }

  function close(chain = false) {
    writer?.finish()
    token++
    stopSpeech()
    document.removeEventListener('keydown', onKey)
    root.classList.remove('is-on')
    if (!chain) document.documentElement.classList.remove('cr-open')
    if (!chain && document.fullscreenElement) void document.exitFullscreen().catch(() => undefined)
    window.setTimeout(() => root.remove(), 300)
    o.onClose()
  }

  // démarrage : tout de suite si le navigateur laisse jouer le son, sinon au premier clic
  if (o.start) idx = Math.max(0, beats.findIndex((b) => b.ci === o.start!.ci && b.si === o.start!.si))
  // au tout début du cours : Liu accueille d'abord (bulle, confettis, petit carillon), le cours démarre au clic
  if (!o.start) {
    const hello = $('.cr-hello')
    hello.hidden = false
    holdWriting = true
    showScene(beats[idx].ci, beats[idx].si)
    holdWriting = false
    // la bulle à côté de sa tête (elle part de lui : c'est lui qui parle)
    const place = () => {
      const wr = wrap.getBoundingClientRect()
      const pr = pet.getBoundingClientRect()
      if (!wr.width || !pr.width) return
      hello.style.left = `${Math.max(8, pr.right - wr.left - pr.width * 0.12)}px`
      hello.style.bottom = `${wr.bottom - (pr.top + pr.height * 0.32)}px`
    }
    place()
    window.addEventListener('resize', place)
    requestAnimationFrame(() => {
      place()
      hello.classList.add('is-on')
      pet.classList.add('is-talking')
      chime(muted ? 0 : 0.004)
      const hr = hello.getBoundingClientRect()
      burst(hr.left + 10, hr.bottom - 26)
    })
    // la bulle reste environ 3 secondes, puis le cours démarre tout seul (demande d'Amir)
    let started = false
    const go = () => {
      if (started || !root.isConnected) return
      started = true
      window.removeEventListener('resize', place)
      hello.classList.remove('is-on')
      pet.classList.remove('is-talking')
      window.setTimeout(() => (hello.hidden = true), 400)
      if (heldBoard) {
        const { bd, ci, si } = heldBoard
        heldBoard = null
        bd.classList.remove('is-held')
        writer = writeBoard(bd, penAt, { ms: sceneVoiceMs(ci, si) })
      }
      void azureReady().then(() => {
        // si le navigateur bloque le son (aucun clic encore sur la page), on attend un clic pour lancer la voix
        const activated = (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation?.hasBeenActive ?? true
        play()
        if (!activated) soundOnTouch()
      })
    }
    window.setTimeout(go, 3000)
    return { close, dispose }
  }
  showScene(beats[idx].ci, beats[idx].si)
  void azureReady().then(() => {
    const activated = (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation?.hasBeenActive ?? true
    play()
    if (!activated) soundOnTouch()
  })

  return { close, dispose }
}

/** une petite explosion de confettis depuis un point (x, y de l'écran) : courte, propre, une seule fois */
export function burst(x: number, y: number) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const box = document.createElement('div')
  box.className = 'cr-burst'
  box.setAttribute('aria-hidden', 'true')
  box.style.left = `${x}px`
  box.style.top = `${y}px`
  const colors = ['#1f56d0', '#4d7cf0', '#9db6f7', '#f5b83d', '#ff8a65']
  const n = 26
  for (let k = 0; k < n; k++) {
    const i = document.createElement('i')
    const a = (k / n) * Math.PI * 2 + Math.random() * 0.3
    const d = 50 + Math.random() * 70
    i.style.background = colors[k % colors.length]
    i.style.setProperty('--x', `${Math.cos(a) * d}px`)
    i.style.setProperty('--y', `${Math.sin(a) * d + 20}px`)
    i.style.setProperty('--r', `${(Math.random() * 2 - 1) * 360}deg`)
    i.style.animationDelay = `${Math.random() * 0.06}s`
    if (k % 3 === 0) {
      i.style.width = '6px'
      i.style.height = '6px'
      i.style.borderRadius = '50%'
    }
    box.append(i)
  }
  document.body.append(box)
  window.setTimeout(() => box.remove(), 1300)
}
