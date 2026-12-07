// La feuille de route : la conclusion du cours, présentée comme un petit jeu. Un monde qui défile de
// gauche à droite, décor du pays au fond ; chaque tâche est une dalle, Liu Kanshan se tient sur la
// dalle en cours et saute à la suivante. Après les étapes 1, 2 et 3, un coffre donne une pièce de la
// tenue du pays (chapeau, tenue, drapeau) ; au bout du chemin, le personnage du pays attend, grisé,
// jusqu'à ce que tout soit fini. À la première visite, un petit tuto fait défiler le chemin.
//
// L'avancement est gardé dans ce navigateur (localStorage), par marché et par entreprise.

import './roadmap.css'
import { mountCostume, type Costume } from './costume'
import { marketById } from './markets'

/** « 出海 » pour l'étranger, « 开拓 » pour une ville de Chine */
const goW = (l: Lesson) => (marketById(l.market)?.home ? '开拓' : '出海')
import type { CountryBasics, Lesson } from './lesson'
import { CURIOUS, mountMascot, type Mascot } from './mascot'
import { extraSvg, hatSvg } from './outfits'
import { flagWaving } from './flags'
import { klack, twinkle } from './sound'
import { typeOut } from './typewriter'

type Reward = 'hat' | 'outfit' | 'flag'

interface Task {
  id: string
  title: string
  text: string
  /** la section du studio où se fait cette étape (« 去做 → » l'ouvre ; l'utiliser coche l'étape) */
  tool?: string
  /** texte du bouton « 去做 » */
  cta?: string
  /** texte déjà écrit dans l'outil quand on l'ouvre depuis la feuille de route */
  prefill?: string
}

/** comment on sait qu'un outil a vraiment servi (voir watchUse) */
const USE: Record<string, 'go' | 'comply' | 'input' | 'click' | 'read'> = {
  claim: 'go',
  localize: 'go',
  audit: 'go',
  comply: 'comply',
  listing: 'click',
  practice: 'click',
  chat: 'click',
  wechat: 'click',
  radar: 'read',
  voices: 'read',
  company: 'read',
}

export interface Stage {
  title: string
  reward?: Reward
  tasks: Task[]
}

const REWARD_LABEL: Record<Reward, string> = { hat: '帽子', outfit: '衣服', flag: '国旗' }

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)

/** les étapes et les tâches, tirées du cours */
/**
 * Version publique : feuille de route « classique » tirée du 出海基础包 du pays (aucune donnée sur le produit).
 * 5 étapes comme la vraie (les coffres sont après les étapes 1, 3 et 5) ; les tâches n'envoient que vers des
 * outils ouverts au public (vidéo, 企业档案, 刘看山助手).
 */
function basicRoadmap(l: Lesson, b: CountryBasics): Stage[] {
  const place = l.place
  const join = (xs: { title: string; text: string }[]) => xs.map((x) => `${x.title}：${x.text}`).join('；')
  // les étapes classiques du pays ; sans elles, on les déduit des rubriques du paquet
  const steps: Task[] = (
    b.steps.length
      ? b.steps
      : [
          { title: '选一个主平台', text: b.platforms.map((p) => `${p.name}：${p.why}`).join('；') },
          { title: '想好怎么收款', text: join(b.payments) },
          { title: '安排物流和清关', text: join(b.shipping) },
        ]
  ).map((s, i) => ({ id: `b-step-${i}`, title: s.title, text: s.text }))
  // réparties dans l'ordre sur les étapes 2 à 5
  const per = Math.ceil(steps.length / 4)
  const chunk = (k: number) => steps.slice(k * per, (k + 1) * per)
  const must = b.rules.filter((r) => r.must).slice(0, 3)
  return [
    {
      title: '看懂市场',
      reward: 'hat',
      tasks: [
        { id: 'watch', title: `看完${place}${goW(l)}基础课`, text: '刘看山讲了这个市场的平台、收款、物流、规则和买家习惯。', tool: 'video', cta: '回看课程' },
        ...(b.habits.length ? [{ id: 'b-habits', title: `记住${place}买家的习惯`, text: join(b.habits) }] : []),
        { id: 'customer', title: '写清楚你的第一批顾客', text: '在企业档案的「客户与市场」里写清楚：你最先卖给谁、他们的预算是多少。', tool: 'company', cta: '打开企业档案' },
      ],
    },
    { title: '选好平台', tasks: chunk(0) },
    {
      title: '办好手续',
      reward: 'outfit',
      tasks: [...(must.length ? [{ id: 'b-rules', title: '办好必须的手续', text: `上架前一定要办：${join(must)}。具体要求以官方页面为准。` }] : []), ...chunk(1)],
    },
    { title: '上架开卖', tasks: chunk(2) },
    {
      title: '持续增长',
      reward: 'flag',
      tasks: [...chunk(3), { id: 'chat', title: '有问题就问刘看山', text: '平台规则、物流、收款，拿不准的地方直接问「刘看山助手」。', tool: 'chat', cta: '去提问' }],
    },
  ].map((s) => (s.tasks.length ? s : { ...s, tasks: [{ id: `b-empty-${s.title}`, title: s.title, text: '这一步按课程里讲的做就好。' }] })) as Stage[]
}

export function buildRoadmap(l: Lesson): Stage[] {
  if (l.basics) return basicRoadmap(l, l.basics)
  // chaque étape est une action concrète, faite dans un outil du studio quand c'est possible
  const ch = (id: string) => l.chapters.find((c) => c.id === id)
  const place = l.place
  const persona = ch('consumers')?.personas?.[0]
  // ce qui compte le plus pour les acheteurs du pays (barres du chapitre « consommateurs »)
  const hb = ch('consumers')?.scenes.find((s) => s.visual.kind === 'hbars')?.visual
  const cares = hb && hb.kind === 'hbars' ? [...hb.items].sort((a, b) => b.value - a.value).map((x) => x.label) : []
  // les obligations trouvées par le moteur (出海须知), les premières sont à faire avant la mise en vente
  const rules = (l.rules ?? []).filter((r) => r.action).slice(0, 2)
  // le plan sur un an (le serveur peut glisser d'autres scènes avant lui)
  const chan = ch('channels')
  const plan = chan?.scenes.find((s) => s.title === '一年落地计划') ?? chan?.scenes[1]
  const first = plan?.visual.kind === 'list' ? plan.visual.items[0] : undefined
  return [
    {
      title: '看懂市场',
      reward: 'hat',
      tasks: [
        { id: 'watch', title: `看完${place}市场速览`, text: '刘看山的课程讲完了市场规模、人群、产品、定价和渠道。', tool: 'video', cta: '回看课程' },
        {
          id: 'voices',
          title: '读 3 条知乎上的真实讨论',
          text: `打开「原文出处」，看看${place}的消费者和懂行的人怎么说。记下大家最常提的一个担心，等下写卖点时用得上。`,
          tool: 'voices',
          cta: '打开原文出处',
        },
        {
          id: 'customer',
          title: '确认你的第一批顾客',
          text: persona
            ? `课程里的第一目标人群是「${persona.name}」（${persona.age}，预算 ${persona.budget}）。在企业档案的「客户与市场」里核对一下，不对就改。`
            : '在企业档案的「客户与市场」里写清楚：你最先卖给谁、他们的预算是多少。',
          tool: 'company',
          cta: '打开企业档案',
        },
      ],
    },
    {
      title: '打磨产品',
      tasks: [
        {
          id: 'claim',
          title: '找到你的 3 个卖点',
          text: `${cares[0] ? `${place}买家最看重「${cares[0]}」。` : ''}去「找准卖点」：3 个房间，每间是一件买家在意的事，推开对的门，避开违规说法，拿到你的卖点地图。通关后，上架文案就会解锁。`,
          tool: 'claim',
          cta: '去推门',
        },
        {
          id: 'localize',
          title: `把产品介绍改成${place}版本`,
          text: `用「改写产品介绍」改写你现在的介绍${cares.length ? `：先讲「${cares.slice(0, 2).join('」和「')}」` : ''}。改好后点「复制」，上架时直接用。`,
          tool: 'localize',
          cta: '去改写介绍',
        },
        {
          id: 'comply',
          title: '完成合规清单的必须项',
          text: rules.length
            ? `上市前先办好这些：${rules.map((r) => r.action).join('；')}。在「合规清单」里把标着「必须」的项逐一勾上。`
            : '在「合规清单」里把标着「必须」的项逐一办好、勾上（认证、标签、退货、税务）。',
          tool: 'comply',
          cta: '打开合规清单',
        },
      ],
    },
    {
      title: '找准方向',
      reward: 'outfit',
      tasks: [
        {
          id: 'radar',
          title: '挑一个最值得改进的方向',
          text: `看「找产品改进点」：${place}买家抱怨最多、还没被满足的需求，按机会分排好了。挑分数最高、你做得到的一条。`,
          tool: 'radar',
          cta: '打开找产品改进点',
        },
      ],
    },
    {
      title: '上架开卖',
      tasks: [
        {
          id: 'listing',
          title: '生成上架用的上架文案',
          text: `一键生成${place}平台用的标题、卖点和详情页文案，已经按当地习惯写好。`,
          tool: 'listing',
          cta: '生成内容包',
        },
        {
          id: 'audit',
          title: '上架前给文案做一次体检',
          text: `把上架文案里的标题和描述贴进「文案风险检查」，改掉标红的说法，避免在${place}违规或被误解。`,
          tool: 'audit',
          cta: '去做体检',
        },
        {
          id: 'practice',
          title: `和${place}买家谈一单`,
          text: '在「实战演练」里，刘看山扮演当地买家，你来介绍产品、回答质疑、谈价格。',
          tool: 'practice',
          cta: '开始实战演练',
        },
        // le plan sur un an commence ici : « 第 1–3 个月 » seul ne dit pas quoi faire, on le dit
        ...(first ? [{ id: 'channel', title: `开出第一个渠道（${first.title}）`, text: first.text }] : []),
      ],
    },
    {
      title: '持续增长',
      reward: 'flag',
      tasks: [
        { id: 'wechat', title: '设置微信助手', text: '让刘看山每天把市场简报和新机会发到你的微信。', tool: 'wechat', cta: '去设置' },
        { id: 'chat', title: '有问题就问刘看山', text: '定价、物流、平台规则，拿不准的地方直接问「刘看山助手」。', tool: 'chat', cta: '去提问' },
        { id: 'review', title: '三个月后复盘', text: '看三件事：销量、用户评价、退货率，再决定下一步投入。' },
      ],
    },
  ]
}

/** « 去做 → » : ouvre la section de l'outil (et y écrit le texte préparé) */
function openTool(t: Task) {
  if (!t.tool) return
  location.hash = `#${t.tool}`
  if (!t.prefill) return
  const box = document.querySelector<HTMLTextAreaElement>(`.st-sec[data-sec="${t.tool}"] .tl-input`)
  if (box) box.value = t.prefill
}

/** prévient (événement « tool:used ») quand un outil du studio a vraiment servi */
let watching = false
function watchUse() {
  if (watching) return
  watching = true
  const used = (sec: string) => window.dispatchEvent(new CustomEvent('tool:used', { detail: sec }))
  const secOf = (el: EventTarget | null) => (el as HTMLElement | null)?.closest?.<HTMLElement>('.st-sec[data-sec]')?.dataset.sec ?? ''
  document.addEventListener(
    'click',
    (e) => {
      const el = e.target as HTMLElement
      if (el.closest('.gd-bar, .mg-gate')) return
      const sec = secOf(el)
      const how = USE[sec]
      if (how === 'go' && el.closest('.tl-go')) used(sec)
      else if (how === 'click' && el.closest('button, a[href]')) used(sec)
    },
    true,
  )
  document.addEventListener('input', (e) => {
    const sec = secOf(e.target)
    if (USE[sec] === 'input') used(sec)
  })
  // 合规清单 : fini quand tous les « 必须 » sont cochés (le compteur affiche « a / b »)
  document.addEventListener('change', (e) => {
    const sec = secOf(e.target)
    if (USE[sec] !== 'comply') return
    const [a, b] = (document.querySelector('.st-sec[data-sec="comply"] .tl-comply-n')?.textContent ?? '').split('/').map((x) => Number(x.trim()))
    if (b && a >= b) used(sec)
  })
  // les pages « à lire » : quelques secondes dessus suffisent
  let readTimer = 0
  window.addEventListener('st-section', (e) => {
    clearTimeout(readTimer)
    const sec = (e as CustomEvent<string>).detail
    if (USE[sec] === 'read') readTimer = window.setTimeout(() => used(sec), 6000)
  })
}

/** `ready` : les étapes déjà construites (ex. traduites en français pour l'équipe) ; sinon tirées du cours */
export function mountRoadmap(host: HTMLElement, l: Lesson, costume: Costume, flag: string, key: string, ready?: Stage[]) {
  const stages = ready ?? buildRoadmap(l)
  const tasks = stages.flatMap((s, si) => s.tasks.map((t) => ({ ...t, si })))
  let done = new Set<string>()
  try {
    done = new Set(JSON.parse(localStorage.getItem(key) ?? '[]') as string[])
  } catch {
    // pas d'avancement enregistré
  }
  done.add('watch') // le cours est vu : la première tâche est faite
  const save = () => {
    try {
      localStorage.setItem(key, JSON.stringify([...done]))
    } catch {
      // stockage indisponible : l'avancement reste pour cette visite
    }
  }
  const stageDone = (si: number) => stages[si].tasks.every((t) => done.has(t.id))
  const unlocked = (r: Reward) => stages.some((s, si) => s.reward === r && stageDone(si))
  const currentIndex = () => {
    const i = tasks.findIndex((t) => !done.has(t.id))
    return i < 0 ? tasks.length : i
  }
  const piece = (r: Reward) => `/pet-country/${costume.code}/${r === 'outfit' ? 'outfit' : r}.webp`
  const PIECES: Reward[] = ['hat', 'outfit', 'flag']

  host.classList.add('rm')
  host.innerHTML = `
    <div class="rm-world">
      <div class="rm-sky" aria-hidden="true"><i></i><i></i><i></i></div>
      <img class="rm-bg" src="/landmarks/${esc(l.landmark)}.webp" alt="" draggable="false" />
      <div class="rm-ground" aria-hidden="true"></div>
      <header class="rm-hud">
        <div class="rm-hud-l">
          <b>${esc(l.place)}${goW(l)}路线图</b>
          <span class="rm-bar"><i></i></span>
          <span class="rm-count"></span>
        </div>
        <div class="rm-wardrobe" aria-label="刘看山的装扮">
          ${PIECES.map((r) => `<span class="rm-slot" data-r="${r}" title="${REWARD_LABEL[r]}"><img src="${piece(r)}" alt="" draggable="false" /></span>`).join('')}
        </div>
        <button type="button" class="rm-help">教程</button>
        <button type="button" class="rm-reset" title="重新开始路线图">重来</button>
      </header>
      <button type="button" class="rm-more rm-more-top" aria-label="回到当前位置"><b></b></button>
      <button type="button" class="rm-more rm-more-bot" aria-label="看终点"><b></b></button>
      <div class="rm-scroll">
        <div class="rm-track">
          <svg class="rm-lines" aria-hidden="true"></svg>
          ${stages
            .map(
              (s, si) => `
            <section class="rm-stage" data-si="${si}" style="--side:${si % 2 ? -1 : 1}">
              <div class="rm-sign"><em>第 ${si + 1} 关</em><b>${esc(s.title)}</b></div>
              ${s.tasks
                .map((t) => {
                  const i = tasks.findIndex((x) => x.id === t.id)
                  // disposition : centre, puis en bas à gauche, en bas à droite, de nouveau au centre…
                  const x = [0, -1, 1][i % 3] * 100
                  return `<button type="button" class="rm-node" data-i="${i}" style="--x:${x}px"><span class="rm-tile"><i>${i + 1}</i></span><span class="rm-label">${esc(t.title)}</span></button>`
                })
                .join('')}
              ${
                s.reward
                  ? `<div class="rm-chest" data-r="${s.reward}"><span class="rm-chest-glow"></span><img src="${piece(s.reward)}" alt="" draggable="false" /><span class="rm-lock" aria-hidden="true"></span><small>解锁${REWARD_LABEL[s.reward]}</small></div>`
                  : ''
              }
            </section>`,
            )
            .join('')}
          <div class="rm-goal">
            <span class="rm-pole"><span class="rm-pole-flag"></span></span>
            <div class="rm-goal-pet"></div>
            <span class="rm-goal-lock" aria-hidden="true"></span>
            <span class="rm-goal-base"></span>
            <small class="rm-goal-name">终点</small>
          </div>
          <div class="rm-dim" aria-hidden="true"></div>
          <div class="rm-pet"><p class="rm-say"></p><span class="rm-shadow"></span><div class="rm-pet-body"></div></div>
        </div>
      </div>
      <aside class="rm-card">
        <div>
          <p class="rm-card-k"></p>
          <h3 class="rm-card-t"></h3>
          <p class="rm-card-x"></p>
        </div>
        <div class="rm-card-btns">
          <button type="button" class="rm-go"></button>
          <button type="button" class="rm-do">完成这一步 ✓</button>
        </div>
      </aside>
    </div>`

  const $ = <T extends HTMLElement>(s: string) => host.querySelector<T>(s)!
  const world = $('.rm-world')
  const scroller = $('.rm-scroll')
  const path = $('.rm-track')
  const petEl = $('.rm-pet-body')
  const pet = $('.rm-pet')
  const bg = $<HTMLImageElement>('.rm-bg')
  const lines = host.querySelector<SVGSVGElement>('.rm-lines')!
  const nodes = [...host.querySelectorAll<HTMLButtonElement>('.rm-node')]
  const goal = $('.rm-goal')
  let selected = currentIndex()

  bg.onerror = () => bg.remove()
  $('.rm-pole-flag').append(flagWaving(flag))
  // une pièce de tenue sans image : on la dessine
  host.querySelectorAll<HTMLImageElement>('.rm-slot img, .rm-chest img').forEach((img) => {
    img.onerror = () => {
      const r = (img.closest('[data-r]') as HTMLElement).dataset.r as Reward
      const box = document.createElement('span')
      box.className = 'rm-piece'
      if (r === 'flag') box.append(flagWaving(flag))
      else box.innerHTML = r === 'hat' ? hatSvg(costume.code) : extraSvg(costume.code)
      img.replaceWith(box)
    }
  })
  // au bout du chemin : le personnage du pays, grisé tant que tout n'est pas fini
  // (posé plus bas, une fois showLook défini)

  // le personnage : normal au départ, en tenue complète quand tout est fini
  // il s'habille au fil du chemin : chapeau, puis la tenue, puis (à l'arrivée) le drapeau.
  // Images « étape par étape », même pose et même cadre : web/public/pet-country/<code>/look-<pièce>.webp.
  // Une image manque : on prend l'étape d'avant ; à défaut, la tenue complète ou le personnage curieux.
  // un seul personnage à la fois par emplacement : quand il change de tenue, l'ancien est retiré proprement
  // (ses clignements et son regard qui suit la souris s'arrêtent), et une image encore en chargement
  // pour une tenue précédente ne vient jamais remplacer la nouvelle.
  const live = new WeakMap<HTMLElement, { token: number; mascot: Mascot | null }>()
  const clear = (host: HTMLElement) => {
    const cur = live.get(host) ?? { token: 0, mascot: null }
    cur.mascot?.destroy()
    const next = { token: cur.token + 1, mascot: null as Mascot | null }
    live.set(host, next)
    host.replaceChildren()
    host.classList.remove('is-loaded', 'is-missing')
    return next
  }
  const mountCurious = (host: HTMLElement, slot: { mascot: Mascot | null }) => {
    host.replaceChildren()
    slot.mascot = mountMascot(host, CURIOUS)
  }
  const showLook = (host: HTMLElement, names: string[], fallback: (slot: { mascot: Mascot | null }) => void) => {
    const slot = clear(host)
    const mine = () => live.get(host) === slot
    const next = (k: number) => {
      if (!mine()) return
      if (k >= names.length) return fallback(slot)
      const img = new Image()
      img.className = 'costume-img is-look'
      img.alt = ''
      img.draggable = false
      img.onload = () => mine() && host.replaceChildren(img)
      img.onerror = () => next(k + 1)
      img.src = `/pet-country/${costume.code}/look-${names[k]}.webp`
    }
    next(0)
  }
  const dress = () => {
    if (unlocked('flag')) showLook(petEl, ['flag', 'outfit'], () => void mountCostume(petEl, costume))
    else if (unlocked('outfit')) showLook(petEl, ['outfit'], () => void mountCostume(petEl, costume))
    else if (unlocked('hat')) showLook(petEl, ['hat'], (slot) => mountCurious(petEl, slot))
    else mountCurious(petEl, clear(petEl))
  }
  dress()
  showLook($('.rm-goal-pet'), ['flag', 'outfit'], () => void mountCostume($('.rm-goal-pet'), costume))

  const center = (el: Element) => {
    const pr = path.getBoundingClientRect()
    const r = el.getBoundingClientRect()
    const t = el as HTMLElement
    // on retire le petit décalage de survol / d'appui de la dalle
    const dy = parseFloat(getComputedStyle(t).translate.split(' ')[1] ?? '0') || 0
    return [r.left - pr.left + r.width / 2, r.top - pr.top + r.height / 2 - dy]
  }

  /** le chemin en pointillés qui relie les dalles : vert jusqu'où on est arrivé */
  function drawLines() {
    // les dalles et les récompenses, dans l'ordre du chemin : le trait passe au centre de chaque objet à
    // récupérer. « rang » : i pour la dalle i, i + 0,5 pour une récompense posée après elle.
    let last = -1
    const stops = [...path.querySelectorAll<HTMLElement>('.rm-node, .rm-chest')].map((el) => {
      if (el.classList.contains('rm-node')) return { at: center(el.querySelector('.rm-tile')!), rank: (last = Number(el.dataset.i)) }
      return { at: center(el.querySelector('.rm-chest-glow') ?? el), rank: last + 0.5 }
    })
    stops.push({ at: center(goal.querySelector('.rm-goal-base')!), rank: nodes.length })
    const pts = stops.map((x) => x.at)
    lines.setAttribute('viewBox', `0 0 ${path.offsetWidth} ${path.scrollHeight}`)
    lines.style.height = `${path.scrollHeight}px`
    const cur = currentIndex()
    lines.innerHTML = pts
      .slice(1)
      .map(([x, y], i) => {
        const [px, py] = pts[i]
        const my = (py + y) / 2
        return `<path d="M${px} ${py} C${px} ${my} ${x} ${my} ${x} ${y}" class="${Math.ceil(stops[i + 1].rank) <= cur ? 'is-done' : ''}"/>`
      })
      .join('')
  }

  /** la bande vraiment visible de la carte : sous la barre du haut, au-dessus de la carte de la tâche
   *  (sur un écran peu haut, elles prennent beaucoup de place : on vise le milieu de ce qui reste) */
  const band = () => {
    const sr = scroller.getBoundingClientRect()
    const w = scroller.closest('.rm-world') ?? scroller
    const hud = w.querySelector('.rm-hud')?.getBoundingClientRect()
    const card = w.querySelector<HTMLElement>('.rm-card')
    const cr = card && getComputedStyle(card).opacity !== '0' ? card.getBoundingClientRect() : null
    const top = Math.max(0, (hud?.bottom ?? sr.top) - sr.top)
    const bottom = Math.min(sr.height, (cr?.top ?? sr.bottom) - sr.top)
    return bottom - top > 160 ? { top, bottom } : { top: 0, bottom: sr.height }
  }
  /** où poser la dalle en cours : un peu sous le milieu de la bande (le personnage, debout dessus, dépasse vers le haut) */
  const focusY = () => {
    const b = band()
    return b.top + (b.bottom - b.top) * 0.62
  }

  /** la caméra : glisse vers un élément (rapide, adoucie, un léger flou pendant le mouvement) */
  let camAnim = 0
  function panTo(el: Element, smooth = true) {
    const sr = scroller.getBoundingClientRect()
    const r = el.getBoundingClientRect()
    const from = scroller.scrollTop
    const to = Math.max(0, Math.min(scroller.scrollHeight - scroller.clientHeight, from + r.top + r.height / 2 - sr.top - focusY()))
    cancelAnimationFrame(camAnim)
    if (!smooth || Math.abs(to - from) < 4 || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      scroller.scrollTop = to
      return
    }
    const dur = Math.min(820, 420 + Math.abs(to - from) * 0.35)
    const t0 = performance.now()
    const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2)
    const frame = (now: number) => {
      const t = Math.min(1, (now - t0) / dur)
      scroller.scrollTop = from + (to - from) * ease(t)
      // le flou suit la vitesse : nul au départ et à l'arrivée, léger au milieu
      const speed = Math.sin(Math.PI * t)
      path.style.filter = t < 1 ? `blur(${(speed * Math.min(2.2, Math.abs(to - from) / 220)).toFixed(2)}px)` : ''
      if (t < 1) camAnim = requestAnimationFrame(frame)
      else camAnim = 0
    }
    camAnim = requestAnimationFrame(frame)
  }

  /** pose le personnage debout sur la dalle en cours (avec un petit saut) */
  function placePet(hop: boolean) {
    const i = Math.min(currentIndex(), nodes.length - 1)
    const [x, y] = center(nodes[i].querySelector('.rm-tile')!)
    pet.style.left = `${x}px`
    pet.style.top = `${y}px`
    if (hop) {
      pet.classList.remove('is-hop')
      void pet.offsetWidth
      pet.classList.add('is-hop')
    }
    // la caméra ne suit que si le personnage sort du centre de l'écran
    const sr = scroller.getBoundingClientRect()
    const pr = nodes[i].getBoundingClientRect()
    const mid = pr.top + pr.height / 2 - sr.top
    const b = band()
    if (!touring && (mid < b.top + (b.bottom - b.top) * 0.4 || mid > b.bottom - 40)) panTo(nodes[i], hop)
  }

  function render() {
    const cur = currentIndex()
    // le personnage est sur la première dalle d'une étape : le panneau de l'étape, juste au-dessus, se retire
    // (sinon il passe derrière sa tête ; le nom de l'étape reste écrit dans la carte du bas)
    const here = nodes[Math.min(cur, nodes.length - 1)]
    const hereStage = here?.closest('.rm-stage')
    host.querySelectorAll('.rm-stage').forEach((st) => st.classList.toggle('is-here-first', st === hereStage && st.querySelector('.rm-node') === here))
    nodes.forEach((n, i) => {
      n.classList.toggle('is-done', done.has(tasks[i].id))
      n.classList.toggle('is-current', i === cur)
      n.classList.toggle('is-locked', i > cur)
      n.classList.toggle('is-selected', i === selected)
    })
    host.querySelectorAll<HTMLElement>('.rm-stage').forEach((s, si) => s.classList.toggle('is-done', stageDone(si)))
    host.querySelectorAll<HTMLElement>('[data-r]').forEach((s) => s.classList.toggle('is-on', unlocked(s.dataset.r as Reward)))
    goal.classList.toggle('is-on', unlocked('flag'))
    const n = tasks.filter((t) => done.has(t.id)).length
    $('.rm-count').textContent = `${n} / ${tasks.length}`
    $<HTMLElement>('.rm-bar i').style.width = `${(n / tasks.length) * 100}%`
    showCard()
    drawLines()
  }

  function showCard() {
    const t = tasks[selected]
    const btn = $<HTMLButtonElement>('.rm-do')
    if (!t) {
      $('.rm-card-k').textContent = '全部完成'
      $('.rm-card-t').textContent = `你已经准备好进入${l.place}市场了`
      $('.rm-card-x').textContent = '刘看山会继续在微信里给你发市场简报。'
      btn.hidden = true
      return
    }
    const s = stages[t.si]
    $('.rm-card-k').textContent = `第 ${t.si + 1} 关 · ${s.title}`
    $('.rm-card-t').textContent = t.title
    $('.rm-card-x').textContent = t.text
    // l'étape se fait dans un outil : « 去做 → » en premier, « 完成 » devient un bouton discret
    const go = $<HTMLButtonElement>('.rm-go')
    go.hidden = !t.tool
    go.textContent = `${t.cta ?? '去做'} →`
    go.classList.toggle('is-soft', done.has(t.id))
    btn.classList.toggle('is-soft', !!t.tool)
    btn.hidden = false
    btn.disabled = done.has(t.id) || selected > currentIndex()
    btn.textContent = done.has(t.id) ? '已完成 ✓' : selected > currentIndex() ? '先完成前面的步骤' : t.tool ? '我已完成' : '完成这一步 ✓'
    $('.rm-card-x').dataset.auto = t.tool && !done.has(t.id) ? '用过这个工具，这一步会自动打勾。' : ''
  }

  let sayTimer = 0
  function say(text: string) {
    const p = $('.rm-say')
    p.textContent = text
    p.classList.add('is-on')
    // la bulle reste dans l'écran (le personnage peut être près d'un bord) : on la décale si besoin
    p.style.setProperty('--dx', '0px')
    const r = p.getBoundingClientRect()
    const box = host.getBoundingClientRect()
    const left = Math.max(box.left, 0) + 8
    const right = Math.min(box.right, window.innerWidth) - 8
    const dx = r.left < left ? left - r.left : r.right > right ? right - r.right : 0
    p.style.setProperty('--dx', `${Math.round(dx)}px`)
    typeOut(p, { step: 24 })
    // la bulle disparaît d'elle-même pour garder le chemin dégagé
    window.clearTimeout(sayTimer)
    sayTimer = window.setTimeout(() => p.classList.remove('is-on'), 2600 + text.length * 70)
  }

  // les « ··· » en haut et en bas indiquent qu'il reste des étapes à voir en défilant
  const moreTop = $('.rm-more-top')
  const moreBot = $('.rm-more-bot')
  // la flèche du bas se pose juste au-dessus de la boîte du bas (sa hauteur change avec le texte)
  const liftBot = () => {
    const c = world.querySelector<HTMLElement>('.rm-card')
    const lift = c && c.offsetHeight ? world.getBoundingClientRect().bottom - c.getBoundingClientRect().top : 0
    moreBot.style.bottom = lift > 0 ? `${lift + 4}px` : ''
  }
  const cardBox = world.querySelector<HTMLElement>('.rm-card')
  if (cardBox) new ResizeObserver(liftBot).observe(cardBox)
  window.addEventListener('resize', liftBot)
  const hints = () => {
    moreTop.classList.toggle('is-on', scroller.scrollTop > 8)
    moreBot.classList.toggle('is-on', scroller.scrollTop + scroller.clientHeight < scroller.scrollHeight - 8)
    bg.style.translate = `0 ${-scroller.scrollTop * 0.08}px`
  }
  scroller.addEventListener('scroll', hints, { passive: true })
  // les flèches : un glissement de caméra jusqu'en bas (l'arrivée) ou jusqu'en haut
  ;[moreTop, moreBot].forEach((b) => b.addEventListener('mousedown', (e) => e.preventDefault()))
  moreBot.addEventListener('click', () => panTo(goal))
  moreTop.addEventListener('click', () => panTo(nodes[Math.min(currentIndex(), nodes.length - 1)]))
  // cliquer une dalle ne fait pas défiler le chemin (pas de mise au point qui déplace la vue)
  scroller.addEventListener('mousedown', (e) => {
    if ((e.target as HTMLElement).closest('.rm-node')) e.preventDefault()
  })

  host.addEventListener('click', (e) => {
    const node = (e.target as HTMLElement).closest<HTMLElement>('.rm-node')
    if (node && !touring) {
      selected = Number(node.dataset.i)
      klack(0, 0.0025)
      ripple(e)
      // choisir une dalle ne change que la sélection : le chemin ne bouge pas
      nodes.forEach((n, i) => n.classList.toggle('is-selected', i === selected))
      showCard()
    }
  })

  // une pièce gagnée pendant qu'on était dans un outil : le coffre s'ouvre au retour sur la feuille de route
  let chestLater: Reward | null = null
  const visible = () => !!host.offsetWidth

  /** coche une étape (à la main, ou toute seule quand l'outil a servi) */
  function complete(id: string) {
    if (done.has(id)) return
    const before = { hat: unlocked('hat'), outfit: unlocked('outfit'), flag: unlocked('flag') }
    done.add(id)
    save()
    selected = currentIndex()
    bar()
    if (!visible()) {
      chestLater = (['hat', 'outfit', 'flag'] as Reward[]).find((r) => unlocked(r) && !before[r]) ?? chestLater
      return
    }
    render()
    placePet(true)
    // une étape finie : il gagne une pièce de sa tenue
    const got = (['hat', 'outfit', 'flag'] as Reward[]).find((r) => unlocked(r) && !before[r])
    if (got) {
      // la pièce n'apparaît qu'une fois le coffre ouvert
      host.querySelectorAll<HTMLElement>(`[data-r=${got}]`).forEach((el) => el.classList.remove('is-on'))
      goal.classList.remove('is-on')
      window.setTimeout(() => openChest(got), 650)
    } else if (currentIndex() >= tasks.length) {
      say('路线图全部完成！')
    } else {
      say(['做得好！下一步在等你。', '又前进了一步！', '很好，继续保持！'][done.size % 3])
    }
  }

  $('.rm-do').addEventListener('click', () => {
    const t = tasks[selected]
    if (!t || done.has(t.id) || selected > currentIndex()) return
    complete(t.id)
  })
  $('.rm-go').addEventListener('click', () => {
    const t = tasks[selected]
    if (!t?.tool) return
    guided = t.id
    openTool(t)
    bar()
  })

  // un outil a servi : ses étapes se cochent toutes seules
  watchUse()
  window.addEventListener('tool:used', (e) => {
    const sec = (e as CustomEvent<string>).detail
    tasks.filter((t) => t.tool === sec && !done.has(t.id)).forEach((t) => complete(t.id))
  })

  /* ---------- le bandeau guidé, en haut des autres pages du studio ----------
     « 路线图 · 第 5/16 步 » + ce qu'il faut faire ici ; une fois fait : « 下一步 → » ouvre l'outil suivant. */
  let guided: string | null = null
  let here = location.hash.slice(1)
  document.querySelectorAll('.gd-bar').forEach((b) => b.remove()) // feuille de route remontée (ex. traduite)
  const gd = document.createElement('div')
  gd.className = 'gd-bar'
  gd.hidden = true
  gd.innerHTML = `
    <span class="gd-k"></span>
    <div class="gd-main"><b class="gd-t"></b><small class="gd-x"></small></div>
    <div class="gd-btns">
      <button type="button" class="gd-done">我已完成</button>
      <button type="button" class="gd-next"></button>
      <button type="button" class="gd-back">路线图</button>
      <button type="button" class="gd-close" aria-label="关闭提示">×</button>
    </div>`
  const top = document.querySelector('.st-main .st-top')
  if (top) top.after(gd)
  const gq = <T extends HTMLElement>(s: string) => gd.querySelector<T>(s)!
  /** l'étape que le bandeau suit : celle ouverte avec « 去做 », sinon l'étape en cours si elle se fait ici */
  const followed = () => {
    const g = tasks.find((t) => t.id === guided)
    if (g && g.tool === here) return g
    const cur = tasks[currentIndex()]
    return cur?.tool === here ? cur : null
  }
  function bar() {
    const t = here && here !== 'roadmap' ? followed() : null
    gd.hidden = !t
    if (!t) return
    const i = tasks.indexOf(t)
    const ok = done.has(t.id)
    const next = tasks[currentIndex()]
    gd.classList.toggle('is-ok', ok)
    gq('.gd-k').textContent = `${goW(l)}路线图 · 第 ${i + 1}/${tasks.length} 步`
    gq('.gd-t').textContent = ok ? `做好了：${t.title} ✓` : t.title
    gq('.gd-x').textContent = ok ? (next ? `下一步：${next.title}` : '路线图全部完成！') : t.text
    gq<HTMLButtonElement>('.gd-done').hidden = ok
    const nb = gq<HTMLButtonElement>('.gd-next')
    nb.hidden = !ok || !next
    nb.textContent = next?.tool ? `${next.cta ?? '去做'} →` : '下一步 →'
  }
  gd.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('button')
    if (!b) return
    const t = followed()
    if (b.classList.contains('gd-done') && t) complete(t.id)
    else if (b.classList.contains('gd-next')) {
      const next = tasks[currentIndex()]
      if (next?.tool) {
        guided = next.id
        openTool(next)
      } else location.hash = '#roadmap'
    } else if (b.classList.contains('gd-back')) location.hash = '#roadmap'
    else if (b.classList.contains('gd-close')) {
      guided = null
      gd.hidden = true
    }
  })
  window.addEventListener('st-section', (e) => {
    here = (e as CustomEvent<string>).detail
    bar()
  })
  bar()

  /** une onde qui se propage depuis le point cliqué */
  function ripple(e: MouseEvent) {
    const wr = world.getBoundingClientRect()
    const r = document.createElement('span')
    r.className = 'rm-ripple'
    r.style.left = `${e.clientX - wr.left}px`
    r.style.top = `${e.clientY - wr.top}px`
    world.append(r)
    r.addEventListener('animationend', () => r.remove())
  }
  host.addEventListener('click', (e) => {
    if ((e.target as HTMLElement).closest('.rm-do, .rm-more b, .rm-help, .rm-reset')) ripple(e)
  })

  /** le coffre : il apparaît, on clique, il s'ouvre, la pièce s'envole jusqu'à Liu */
  function openChest(r: Reward) {
    const box = document.createElement('div')
    box.className = 'rm-box'
    box.innerHTML = `
      <button type="button" class="rm-box-chest" aria-label="打开宝箱">
        <img class="rm-box-closed" src="/scenery/chest-closed.webp" alt="" draggable="false" />
        <img class="rm-box-open" src="/scenery/chest-open.webp" alt="" draggable="false" />
      </button>
      <p>点击打开宝箱</p>`
    document.body.append(box) // par-dessus toute la page (barre latérale comprise), floutée derrière
    const btn = box.querySelector<HTMLButtonElement>('.rm-box-chest')!
    btn.addEventListener(
      'click',
      (e) => {
        ripple(e)
        twinkle()
        box.classList.add('is-open')
        // la pièce sort du coffre…
        const src = host.querySelector<HTMLImageElement>(`.rm-slot[data-r=${r}] img`)?.src
        const item = document.createElement('div')
        item.className = 'rm-box-item'
        if (src) item.innerHTML = `<img src="${src}" alt="" draggable="false" />`
        else item.append(r === 'flag' ? flagWaving(flag) : Object.assign(document.createElement('span'), { innerHTML: r === 'hat' ? hatSvg(costume.code) : extraSvg(costume.code) }))
        const cr = btn.getBoundingClientRect()
        item.style.left = `${cr.left + cr.width / 2}px`
        item.style.top = `${cr.top + cr.height * 0.3}px`
        document.body.append(item)
        fireworks(1, 'center')
        // …puis elle s'envole jusqu'à Liu, pendant que le coffre s'efface et que la page redevient
        // nette en douceur (fondu, le flou se dissipe)
        window.setTimeout(() => {
          const pr = petEl.getBoundingClientRect()
          item.style.transition = 'left 1.1s cubic-bezier(0.45, 0, 0.25, 1), top 1.1s cubic-bezier(0.45, -0.35, 0.25, 1), scale 1.1s, opacity 0.35s 0.95s'
          item.style.left = `${pr.left + pr.width / 2}px`
          item.style.top = `${pr.top + pr.height * 0.25}px`
          item.style.scale = '0.45'
          item.style.opacity = '0'
          box.classList.add('is-gone')
        }, 1600)
        window.setTimeout(() => {
          item.remove()
          box.remove()
          pet.classList.remove('is-hop')
          void pet.offsetWidth
          pet.classList.add('is-hop', 'is-glow')
          window.setTimeout(() => pet.classList.remove('is-glow'), 900)
          host.querySelectorAll<HTMLElement>(`[data-r=${r}]`).forEach((el) => {
            el.classList.add('is-on')
            el.classList.remove('is-new')
            void el.offsetWidth
            el.classList.add('is-new')
          })
          // il enfile sa nouvelle pièce (petit éclat, puis la nouvelle tenue)
          pet.classList.add('is-morph')
          window.setTimeout(() => {
            dress()
            pet.classList.remove('is-morph')
          }, 380)
          if (r === 'flag') {
            goal.classList.add('is-on')
            goal.classList.remove('is-new')
            void goal.offsetWidth
            goal.classList.add('is-new')
            say(`到达终点！我插上了${costume.country}国旗，正式成为你的${costume.country}市场伙伴！`)
          } else say(`太棒了！我戴上了「${REWARD_LABEL[r]}」，继续前进！`)
          // la fête continue un peu autour, une fois le coffre parti
          fireworks(5, 'edges')
        }, 2750)
      },
      { once: true },
    )
  }

  /** quelques petits feux d'artifice discrets (des points qui s'écartent puis s'effacent) */
  function fireworks(n: number, where: 'center' | 'edges') {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const colors = ['#ffcf5a', '#7fa6ff', '#ff8fa3', '#7fd69c']
    // « edges » : dans les coins et sur les bords de l'écran, au hasard ; « center » : près du coffre
    const spots = [
      [8, 14],
      [82, 12],
      [86, 70],
      [10, 72],
      [50, 10],
      [70, 40],
      [24, 40],
    ].sort(() => Math.random() - 0.5)
    for (let b = 0; b < n; b++) {
      window.setTimeout(() => {
        const burst = document.createElement('div')
        burst.className = 'rm-fw'
        const [x, y] = where === 'center' ? [40 + Math.random() * 20, 22 + Math.random() * 10] : spots[b % spots.length]
        burst.style.left = `${x + Math.random() * 6 - 3}vw`
        burst.style.top = `${y + Math.random() * 6 - 3}vh`
        const col = colors[b % colors.length]
        for (let k = 0; k < 12; k++) {
          const d = document.createElement('i')
          const a = (Math.PI * 2 * k) / 12
          d.style.setProperty('--dx', `${Math.cos(a) * 46}px`)
          d.style.setProperty('--dy', `${Math.sin(a) * 46}px`)
          d.style.background = col
          burst.append(d)
        }
        document.body.append(burst)
        window.setTimeout(() => burst.remove(), 1100)
      }, b * 320 + Math.random() * 120)
    }
  }

  // --- le petit tuto : le monde défile vers chaque récompense, puis jusqu'au personnage du pays ---
  // La carte du tuto est posée sur la page (en bas de l'écran, toujours visible, même sur téléphone) ;
  // tout le reste est flouté, sauf ce qu'on montre. Toucher n'importe où passe à l'étape suivante.
  const TUTO_KEY = 'roadmap:tuto'
  let touring = false
  let step = 0
  const chest = (r: Reward) => host.querySelector<HTMLElement>(`.rm-chest[data-r=${r}]`)
  const tour: { el: () => Element | null; title: string; text: string }[] = [
    { el: () => pet, title: '这是你的路线图', text: `我把整节课变成了 ${tasks.length} 个小任务，一块石板就是一项。按顺序一步一步做，我一直陪着你。` },
    { el: () => chest('hat'), title: '第一份奖励', text: `完成第 1 关「${stages[0].title}」，打开这个宝箱：${costume.country}帽子，我马上戴上。` },
    { el: () => chest('outfit'), title: '第二份奖励', text: `走完第 3 关「${stages[2].title}」，解锁一整套${costume.country}衣服。` },
    { el: () => chest('flag'), title: '最后的奖励', text: `完成最后一关「${stages[4].title}」，拿到${costume.country}国旗。` },
    { el: () => goal, title: '终点', text: `走到这里，我就变成${costume.country}刘看山，正式成为你在${l.place}的市场伙伴！` },
    { el: () => pet, title: '怎么玩', text: '点一块石板，看这一步要做什么，再点「去做 →」：我直接帮你打开对应的工具。用过工具，这一步就自动打勾，我往前走一格。出发吧！' },
  ]
  const tuto = document.createElement('div')
  tuto.className = 'rm-tuto'
  tuto.setAttribute('role', 'dialog')
  tuto.setAttribute('aria-label', '路线图教程')
  tuto.innerHTML = `
    <div class="rm-tuto-card">
      <div class="rm-tuto-top"><b class="rm-tuto-h"></b><span class="rm-tuto-dots">${tour.map(() => '<i></i>').join('')}</span></div>
      <p class="rm-tuto-t"></p>
      <div class="rm-tuto-btns"><button type="button" class="rm-tuto-skip">跳过教程</button><small>点任意处继续</small><button type="button" class="rm-tuto-next">下一步</button></div>
    </div>`
  const tutoT = tuto.querySelector<HTMLElement>('.rm-tuto-t')!
  const tutoH = tuto.querySelector<HTMLElement>('.rm-tuto-h')!
  const tutoNext = tuto.querySelector<HTMLButtonElement>('.rm-tuto-next')!
  function tourStep() {
    host.querySelectorAll('.is-spot').forEach((el) => el.classList.remove('is-spot'))
    const s = tour[step]
    const el = s.el()
    if (el) {
      el.classList.add('is-spot')
      panTo(el)
    }
    tutoH.textContent = s.title
    tutoT.textContent = s.text
    typeOut(tutoT, { step: 18 })
    tuto.querySelectorAll('.rm-tuto-dots i').forEach((d, i) => d.classList.toggle('is-on', i === step))
    tutoNext.textContent = step === tour.length - 1 ? '开始 ✓' : '下一步'
    const card = tuto.querySelector<HTMLElement>('.rm-tuto-card')!
    card.classList.remove('is-swap')
    void card.offsetWidth
    card.classList.add('is-swap')
  }
  function nextStep() {
    if (step >= tour.length - 1) endTour()
    else {
      step++
      tourStep()
    }
  }
  function startTour() {
    // la section a été quittée entre-temps : pas de tutoriel par-dessus une autre page
    if (touring || !host.offsetWidth) return
    touring = true
    step = 0
    world.classList.add('is-tour')
    document.documentElement.classList.add('rm-touring')
    document.body.append(tuto)
    // sur téléphone : la carte du jeu remonte dans l'écran
    if (host.getBoundingClientRect().top < 0 || host.getBoundingClientRect().bottom > innerHeight + 40) host.scrollIntoView({ behavior: 'smooth', block: 'start' })
    tourStep()
  }
  function endTour(remember = true) {
    if (!touring) return
    touring = false
    world.classList.remove('is-tour')
    document.documentElement.classList.remove('rm-touring')
    tuto.classList.add('is-out')
    window.setTimeout(() => {
      tuto.remove()
      tuto.classList.remove('is-out')
    }, 260)
    host.querySelectorAll('.is-spot').forEach((el) => el.classList.remove('is-spot'))
    if (remember)
      try {
        localStorage.setItem(TUTO_KEY, '1')
      } catch {
        // stockage indisponible
      }
    placePet(false)
    panTo(nodes[Math.min(currentIndex(), nodes.length - 1)])
  }
  // toucher n'importe où (sauf « 跳过 ») : étape suivante
  tuto.addEventListener('click', (e) => {
    if ((e.target as HTMLElement).closest('.rm-tuto-skip')) endTour()
    else nextStep()
  })
  // on change de section pendant le tutoriel : il se ferme (sans être noté comme vu, il reviendra)
  window.addEventListener('st-section', (e) => {
    if (touring && (e as CustomEvent<string>).detail !== 'roadmap') endTour(false)
  })
  document.addEventListener('keydown', (e) => {
    if (!touring) return
    if (e.key === 'Escape') endTour()
    else if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowRight') {
      e.preventDefault()
      nextStep()
    }
  })
  $('.rm-help').addEventListener('click', startTour)
  // bouton de test : on repart de la première étape
  $('.rm-reset').addEventListener('click', () => {
    done = new Set(['watch'])
    save()
    selected = currentIndex()
    dress()
    render()
    placePet(true)
    panTo(nodes[selected])
  })
  const seen = () => {
    try {
      return localStorage.getItem(TUTO_KEY) === '1'
    } catch {
      return true
    }
  }

  // premier affichage : les dalles apparaissent l'une après l'autre
  host.classList.add('is-intro')
  window.setTimeout(() => host.classList.remove('is-intro'), 2200)
  let shown = false
  const onShow = () => {
    render()
    placePet(false)
    hints()
    // une pièce gagnée dans un outil : le coffre s'ouvre maintenant qu'on voit Liu
    if (chestLater) {
      const r = chestLater
      chestLater = null
      host.querySelectorAll<HTMLElement>(`[data-r=${r}]`).forEach((el) => el.classList.remove('is-on'))
      if (r === 'flag') goal.classList.remove('is-on')
      window.setTimeout(() => openChest(r), 650)
    }
    if (shown) return
    shown = true
    // Liu n'apparaît qu'une fois sa dalle posée : il tombe dessus en douceur, avec son ombre
    const si = tasks[Math.min(currentIndex(), tasks.length - 1)].si
    const wait = host.classList.contains('is-intro') ? 650 + si * 250 : 150
    pet.classList.add('is-waiting')
    window.setTimeout(() => {
      pet.classList.remove('is-waiting')
      pet.classList.add('is-spawn')
      window.setTimeout(() => pet.classList.remove('is-spawn'), 900)
      window.setTimeout(() => {
        // pendant la visite de 刘看山 (guide.ts), pas de tuto : il reviendra à la prochaine vraie visite
        if (document.documentElement.classList.contains('lg-on')) shown = false
        else if (!seen()) startTour()
        else say(`这是我为你准备的${l.place}${goW(l)}路线图：一共 ${tasks.length} 步，每完成一关，我就解锁一件装扮！`)
      }, 700)
    }, wait)
  }
  window.addEventListener('resize', () => {
    drawLines()
    placePet(false)
    hints()
  })
  requestAnimationFrame(() => {
    if (host.offsetWidth) onShow()
  })

  return {
    /** à appeler quand la section devient visible (les positions dépendent de l'affichage) */
    refresh: onShow,
  }
}
