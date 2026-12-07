// 合规清单 en mini-jeu, cousin de la feuille de route (roadmap.ts, dont il reprend les dalles, le chemin
// et le tuto) : trois «关 » (préparer le produit → avant d'ouvrir → en ligne), une couleur par 关.
// Différences avec la feuille de route : on coche dans l'ordre qu'on veut (pas de dalle verrouillée),
// Liu Kanshan à la longue-vue saute sur la dalle qu'on choisit, et chaque 关 terminée allume une étoile.
// Trois étoiles = la fête (celebrate, dans tools.ts).
//
// L'état (ce qui est coché) reste dans tools.ts : le jeu ne fait qu'afficher et prévenir.

import './roadmap.css'
import './comply-game.css'
import { mountMascot, SCOPE } from './mascot'
import { klack, pop, tick, twinkle } from './sound'
import { typeOut } from './typewriter'

export interface CgStep {
  key: string
  phase: number
  cat: string
  title: string
  text: string
  must: boolean
  sources?: { title: string; url: string }[]
  /** « 如适用 » : la règle ne vaut que dans ce cas (socle du serveur) */
  when?: string | null
  /** date de vérification des sources officielles */
  checked?: string
}

interface Opts {
  place: string
  phases: { t: string; why: string }[]
  steps: () => CgStep[]
  isDone: (key: string) => boolean
  /** coche / décoche une étape (tools.ts enregistre, compte et lance la fête) */
  toggle: (key: string) => void
  /** dalles des taxes (« 税务与关税 », « 关税与清关 », « 税务与经营 »…) : ouvre la carte 到岸成本 (landed.ts) */
  onLanded?: () => void
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
const STAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.6l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.4l-5.8 3.1 1.1-6.5L2.6 9.4l6.5-.9z"/></svg>'
const TUTO_KEY = 'comply:tuto'

/** « 问刘看山 » : comment s'y prendre, par type de règle (préparé dans le site : instantané, sans appel payant) */
const GUIDE: Record<string, { steps: string[]; time: string; who: string }> = {
  产品认证: {
    steps: ['把品类和材质发给认证机构，问清这款产品要做哪几项认证。', '找有资质的第三方实验室（如 SGS、TÜV、Intertek）送样检测。', '拿到报告后申请证书或做自我声明，证书编号存好。', '包装印上认证标志；平台要求时，上传证书。'],
    time: '4–8 周，越早开始越好',
    who: '第三方检测机构或认证代理',
  },
  标签与说明: {
    steps: ['列出{place}要求的标签内容：成分、产地、警示语、进口商信息。', '用当地语言重写标签和说明书，请母语者校对一遍。', '按规定的尺寸和位置打样，拍照存档。', '发货前让货代或进口商再核对一次。'],
    time: '1–2 周',
    who: '设计师 + 当地进口商',
  },
  税务与关税: {
    steps: ['查清产品的 HS 编码，算出要交的关税。', '在{place}登记税号（VAT、销售税或 GST）。', '和平台或会计确认：谁代扣代缴、多久申报一次。', '每批货都留好报关单和发票。'],
    time: '2–4 周',
    who: '跨境会计或报关行',
  },
  数据隐私: {
    steps: ['列出网站和店铺收集了哪些个人信息。', '写好隐私政策和 Cookie 提示，放在页面底部。', '只收必要的数据，给用户留一个删除数据的入口。', '用合规的支付和邮件工具，不自己保存银行卡信息。'],
    time: '大约 1 周',
    who: '网站开发者（或用现成的隐私政策模板）',
  },
  广告用语: {
    steps: ['把文案里的「最」「第一」「100%」圈出来。', '每个功效说法，都准备好检测报告或数据。', '拿不出证据的，改成具体说法，比如「UPF50+ 实测」。', '上线前用「文案风险检查」再查一遍。'],
    time: '1–2 天',
    who: '你自己 + 文案风险检查',
  },
  售后与退货: {
    steps: ['按{place}的法定期限写好退货规则。', '准备当地退货地址或海外仓，算好退货运费。', '在商品页和包装里写明退货流程和联系方式。', '准备几条常见问题的标准回复。'],
    time: '大约 1 周',
    who: '海外仓 + 客服',
  },
  环保义务: {
    steps: ['查清包装、电子产品或电池要不要做回收登记（如 EPR）。', '在当地完成登记，拿到登记号。', '每年按包装重量申报并缴费。', '把登记号填到平台后台。'],
    time: '2–4 周',
    who: 'EPR 代理服务商',
  },
}
const GUIDE_ANY = {
  steps: ['先读懂这条规定管的是什么：产品本身、包装，还是店铺。', '在知乎和官方网站上，找同类卖家是怎么做的。', '列出要准备的文件，找专业机构确认一遍。', '办好后把证明存档，平台或海关问起时能马上拿出来。'],
  time: '视情况而定',
  who: '当地律师或合规顾问',
}

export function mountComplyGame(host: HTMLElement, o: Opts) {
  host.classList.add('rm', 'rm-cg')
  host.innerHTML = `
    <div class="rm-world">
      <div class="cg-bg" aria-hidden="true"><i></i><i></i><i></i></div>
      <img class="rm-bg cg-hero" src="/comply/hero.webp" alt="" draggable="false" />
      <header class="rm-hud">
        <div class="rm-hud-l">
          <b>${esc(o.place)}合规路线</b>
          <span class="rm-bar"><i></i></span>
          <span class="rm-count"></span>
        </div>
        <div class="rm-wardrobe cg-stars" aria-label="已点亮的星星">
          ${o.phases.map((p, i) => `<span class="rm-slot cg-star" data-p="${i}" title="第 ${i + 1} 关：${esc(p.t)}">${STAR}</span>`).join('')}
        </div>
        <button type="button" class="rm-help">教程</button>
        <button type="button" class="rm-reset" title="全部取消勾选">重来</button>
      </header>
      <button type="button" class="rm-more rm-more-top" aria-label="回到上面"><b></b></button>
      <button type="button" class="rm-more rm-more-bot" aria-label="看终点"><b></b></button>
      <div class="rm-scroll"><div class="rm-track"></div></div>
      <aside class="rm-card">
        <div>
          <p class="rm-card-k"></p>
          <h3 class="rm-card-t"></h3>
          <p class="rm-card-x"></p>
          <p class="cg-src"></p>
          <button type="button" class="cg-landed" hidden>算一算到岸成本：关税、汇率、每件还剩多少 →</button>
        </div>
        <div class="rm-card-btns"><button type="button" class="cg-ask"><span class="cg-liu" aria-hidden="true"><img src="/pet-wave/body.webp" alt="" draggable="false" /><img src="/pet-wave/eye-open.webp" alt="" draggable="false" /></span>问刘看山</button><button type="button" class="rm-do"></button></div>
      </aside>
      <div class="cg-tip" role="dialog" aria-label="刘看山的建议" hidden></div>
    </div>`

  const $ = <T extends HTMLElement>(s: string) => host.querySelector<T>(s)!
  const world = $('.rm-world')
  const scroller = $('.rm-scroll')
  const track = $('.rm-track')
  const hero = $<HTMLImageElement>('.cg-hero')
  hero.onerror = () => hero.remove()

  let tasks: CgStep[] = []
  let nodes: HTMLButtonElement[] = []
  let pet: HTMLElement
  let goal: HTMLElement
  let lines: SVGSVGElement
  /** la dalle choisie (-1 : l'arrivée) */
  let selected = 0

  const phaseSteps = (pi: number) => tasks.filter((t) => t.phase === pi)
  const phaseDone = (pi: number) => {
    const m = phaseSteps(pi)
    return m.length > 0 && m.every((t) => o.isDone(t.key))
  }
  const allDone = () => tasks.length > 0 && tasks.every((t) => o.isDone(t.key))
  const firstTodo = () => Math.max(0, tasks.findIndex((t) => !o.isDone(t.key)))

  /** le chemin : un panneau par 关, puis ses dalles ; les obligatoires d'abord */
  function build() {
    const all = o.steps()
    tasks = o.phases.flatMap((_, pi) => all.filter((t) => t.phase === pi).sort((a, b) => Number(b.must) - Number(a.must)))
    let i = 0
    track.innerHTML = `
      <svg class="rm-lines" aria-hidden="true"></svg>
      ${o.phases
        .map((p, pi) => {
          const mine = phaseSteps(pi)
          if (!mine.length) return ''
          return `<section class="rm-stage" data-si="${pi}" data-p="${pi}">
            <div class="rm-sign"><em>第 ${pi + 1} 关</em><b>${esc(p.t)}</b></div>
            ${mine
              .map((t) => {
                const k = i++
                const x = [0, -1, 1][k % 3] * 100
                return `<button type="button" class="rm-node" data-i="${k}" data-p="${pi}" style="--x:${x}px"><span class="rm-tile"><i>${k + 1}</i></span><span class="rm-label">${esc(t.title)}</span></button>`
              })
              .join('')}
          </section>`
        })
        .join('')}
      <div class="rm-goal cg-goal" role="button" tabindex="0" aria-label="终点">
        <span class="cg-goal-stars">${o.phases.map((_, i) => `<i data-p="${i}">${STAR}</i>`).join('')}</span>
        <span class="cg-goal-seal"><b>合规</b><small>全部通过</small></span>
        <small class="rm-goal-name">终点</small>
      </div>
      <div class="rm-pet"><p class="rm-say"></p><span class="rm-shadow"></span><div class="rm-pet-body"></div></div>`
    nodes = [...track.querySelectorAll<HTMLButtonElement>('.rm-node')]
    pet = $('.rm-pet')
    goal = $('.cg-goal')
    lines = host.querySelector<SVGSVGElement>('.rm-lines')!
    mountMascot($('.rm-pet-body'), SCOPE)
    selected = Math.min(selected, tasks.length - 1)
  }

  const center = (el: Element) => {
    const pr = track.getBoundingClientRect()
    const r = el.getBoundingClientRect()
    return [r.left - pr.left + r.width / 2, r.top - pr.top + r.height / 2]
  }

  /** les pointillés entre les dalles : verts entre deux dalles cochées */
  function drawLines() {
    if (!nodes.length || !track.offsetWidth) return
    const stops = nodes.map((n) => center(n.querySelector('.rm-tile')!))
    stops.push(center(goal.querySelector('.cg-goal-seal')!))
    const ok = (i: number) => (i < tasks.length ? o.isDone(tasks[i].key) : allDone())
    lines.setAttribute('viewBox', `0 0 ${track.offsetWidth} ${track.scrollHeight}`)
    lines.style.height = `${track.scrollHeight}px`
    lines.innerHTML = stops
      .slice(1)
      .map(([x, y], i) => {
        const [px, py] = stops[i]
        const my = (py + y) / 2
        return `<path d="M${px} ${py} C${px} ${my} ${x} ${my} ${x} ${y}" class="${ok(i) && ok(i + 1) ? 'is-done' : ''}"/>`
      })
      .join('')
  }

  /** la bande visible entre la barre du haut et la carte du bas */
  const band = () => {
    const sr = scroller.getBoundingClientRect()
    const hud = $('.rm-hud').getBoundingClientRect()
    const card = $('.rm-card')
    const cr = getComputedStyle(card).opacity !== '0' ? card.getBoundingClientRect() : null
    const top = Math.max(0, hud.bottom - sr.top)
    const bottom = Math.min(sr.height, (cr?.top ?? sr.bottom) - sr.top)
    return bottom - top > 160 ? { top, bottom } : { top: 0, bottom: sr.height }
  }
  let camAnim = 0
  function panTo(el: Element, smooth = true) {
    const b = band()
    const sr = scroller.getBoundingClientRect()
    const r = el.getBoundingClientRect()
    const from = scroller.scrollTop
    const to = Math.max(0, Math.min(scroller.scrollHeight - scroller.clientHeight, from + r.top + r.height / 2 - sr.top - (b.top + (b.bottom - b.top) * 0.58)))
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
      if (t < 1) camAnim = requestAnimationFrame(frame)
    }
    camAnim = requestAnimationFrame(frame)
  }

  /** Liu saute sur la dalle choisie (ou sur l'arrivée) */
  function placePet(hop: boolean) {
    const target = selected < 0 ? goal.querySelector('.cg-goal-seal')! : nodes[selected]?.querySelector('.rm-tile')
    if (!target) return
    const [x, y] = center(target)
    pet.style.left = `${x}px`
    pet.style.top = `${y - (selected < 0 ? 34 : 0)}px`
    if (hop) {
      pet.classList.remove('is-hop')
      void pet.offsetWidth
      pet.classList.add('is-hop')
    }
    const sr = scroller.getBoundingClientRect()
    const tr = target.getBoundingClientRect()
    const mid = tr.top + tr.height / 2 - sr.top
    const b = band()
    if (!touring && (mid < b.top + (b.bottom - b.top) * 0.35 || mid > b.bottom - 40)) panTo(target, hop)
  }

  /** la couleur du fond suit la case choisie */
  const tone = () => {
    const t = tasks[selected]
    host.dataset.tone = !t ? 'goal' : o.isDone(t.key) ? 'done' : String(t.phase)
  }

  function render() {
    tone()
    nodes.forEach((n, i) => {
      n.classList.toggle('is-done', o.isDone(tasks[i].key))
      n.classList.toggle('is-selected', i === selected)
      n.classList.toggle('is-must', tasks[i].must)
    })
    host.querySelectorAll<HTMLElement>('.rm-stage').forEach((s) => s.classList.toggle('is-done', phaseDone(Number(s.dataset.p))))
    host.querySelectorAll<HTMLElement>('.cg-star, .cg-goal-stars i').forEach((s) => s.classList.toggle('is-on', phaseDone(Number(s.dataset.p))))
    goal.classList.toggle('is-on', allDone())
    goal.classList.toggle('is-selected', selected < 0)
    const n = tasks.filter((t) => o.isDone(t.key)).length
    $('.rm-count').textContent = `${n} / ${tasks.length}`
    $<HTMLElement>('.rm-bar i').style.width = `${tasks.length ? (n / tasks.length) * 100 : 0}%`
    showCard()
    drawLines()
  }

  function showCard() {
    const btn = $<HTMLButtonElement>('.rm-do')
    const src = $('.cg-src')
    const t = tasks[selected]
    $('.cg-landed').hidden = !(t && /关税|税务/.test(t.cat) && o.onLanded)
    if (!t) {
      const left = tasks.filter((x) => !o.isDone(x.key)).length
      const card = $('.rm-card')
      card.dataset.p = ''
      $('.rm-card-k').textContent = '终点'
      $('.rm-card-t').textContent = left ? `还差 ${left} 件事` : `${o.place}上市前的事，全部办好了！`
      $('.rm-card-x').textContent = '每打通一关，点亮一颗星。仅供参考，正式上市前请向专业人士确认。'
      src.innerHTML = ''
      btn.hidden = !left
      btn.disabled = false
      btn.classList.remove('is-soft')
      btn.textContent = '去下一件 →'
      $('.cg-ask').hidden = true
      return
    }
    $('.rm-card').dataset.p = String(t.phase)
    $('.rm-card-k').innerHTML = `第 ${t.phase + 1} 关 · ${esc(o.phases[t.phase].t)}<span>${esc(t.cat)} · <mark class="${t.must ? 'is-must' : ''}">${t.when ? '如适用' : t.must ? '必须' : '建议'}</mark></span>`
    $('.rm-card-t').textContent = t.title
    $('.rm-card-x').textContent = t.when ? `${t.text}（适用于：${t.when}）` : t.text
    src.innerHTML = t.sources?.length
      ? `来源：${t.sources.map((y) => `<a href="${esc(y.url)}" target="_blank" rel="noopener">${esc(y.title)}</a>`).join('；')}${t.checked ? ` · 核对于 ${esc(t.checked)}` : ''}`
      : ''
    const ok = o.isDone(t.key)
    $('.cg-ask').hidden = false
    btn.hidden = false
    btn.disabled = false
    btn.classList.toggle('is-soft', ok)
    btn.textContent = ok ? '取消打勾' : '办好了，打勾 ✓'
  }

  let sayTimer = 0
  function say(text: string) {
    const p = host.querySelector<HTMLElement>('.rm-say')
    if (!p) return
    p.textContent = text
    p.classList.add('is-on')
    p.style.setProperty('--dx', '0px')
    const r = p.getBoundingClientRect()
    const box = host.getBoundingClientRect()
    const left = Math.max(box.left, 0) + 8
    const right = Math.min(box.right, window.innerWidth) - 8
    const dx = r.left < left ? left - r.left : r.right > right ? right - r.right : 0
    p.style.setProperty('--dx', `${Math.round(dx)}px`)
    typeOut(p, { step: 24 })
    window.clearTimeout(sayTimer)
    sayTimer = window.setTimeout(() => p.classList.remove('is-on'), 2600 + text.length * 70)
  }

  function ripple(e: MouseEvent) {
    const wr = world.getBoundingClientRect()
    const r = document.createElement('span')
    r.className = 'rm-ripple'
    r.style.left = `${e.clientX - wr.left}px`
    r.style.top = `${e.clientY - wr.top}px`
    world.append(r)
    r.addEventListener('animationend', () => r.remove())
  }

  /** une 关 terminée : son étoile s'allume (petit éclat autour) */
  function starPop(pi: number) {
    host.querySelectorAll<HTMLElement>(`.cg-star[data-p="${pi}"], .cg-goal-stars i[data-p="${pi}"]`).forEach((el) => {
      el.classList.remove('is-new')
      void el.offsetWidth
      el.classList.add('is-new')
    })
    const star = host.querySelector(`.cg-star[data-p="${pi}"]`)
    if (!star || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const r = star.getBoundingClientRect()
    const burst = document.createElement('div')
    burst.className = 'rm-fw'
    burst.style.left = `${r.left + r.width / 2}px`
    burst.style.top = `${r.top + r.height / 2}px`
    for (let k = 0; k < 12; k++) {
      const d = document.createElement('i')
      const a = (Math.PI * 2 * k) / 12
      d.style.setProperty('--dx', `${Math.cos(a) * 40}px`)
      d.style.setProperty('--dy', `${Math.sin(a) * 40}px`)
      d.style.background = ['#ffb02e', '#8b6cf0', '#f0677f'][pi % 3]
      burst.append(d)
    }
    document.body.append(burst)
    window.setTimeout(() => burst.remove(), 1100)
  }

  function select(i: number, hop = true) {
    if (i !== selected) closeTip()
    selected = i
    tone()
    nodes.forEach((n, k) => n.classList.toggle('is-selected', k === selected))
    goal.classList.toggle('is-selected', selected < 0)
    showCard()
    placePet(hop)
  }

  /* ---------- « 问刘看山 » : une bulle qui éclot au-dessus de la boîte du bas ---------- */
  const tipBox = $('.cg-tip')
  let tipFor = ''
  let thinkTimer = 0
  function closeTip() {
    if (tipBox.hidden) return
    window.clearTimeout(thinkTimer)
    tipFor = ''
    tipBox.classList.add('is-out')
    window.setTimeout(() => {
      tipBox.hidden = true
      tipBox.classList.remove('is-out')
    }, 220)
  }
  function openTip() {
    const t = tasks[selected]
    if (!t) return
    tipFor = t.key
    const g = GUIDE[t.cat] ?? GUIDE_ANY
    const fill = (x: string) => x.replace('{place}', o.place)
    tipBox.innerHTML = `
      <div class="cg-tip-h"><span class="cg-liu" aria-hidden="true"><img src="/pet-wave/body.webp" alt="" draggable="false" /><img src="/pet-wave/eye-open.webp" alt="" draggable="false" /></span><b>刘看山的建议</b><small>${esc(t.title)}</small><button type="button" class="cg-tip-x" aria-label="关闭">×</button></div>
      <p class="cg-tip-think"><i></i><i></i><i></i></p>
      <div class="cg-tip-body" hidden>
        <ol>${g.steps.map((x, i) => `<li style="--i:${i}">${esc(fill(x))}</li>`).join('')}</ol>
        <p class="cg-tip-meta"><span>大概要多久：<b>${esc(g.time)}</b></span><span>可以找谁：<b>${esc(g.who)}</b></span></p>
        ${t.sources?.length ? `<p class="cg-tip-src">官方依据：${t.sources.map((y) => `<a href="${esc(y.url)}" target="_blank" rel="noopener">${esc(y.title)}</a>`).join('；')}${t.checked ? ` · 核对于 ${esc(t.checked)}` : ''}</p>` : ''}
        <p class="cg-tip-note">仅供参考，正式上市前请向专业人士确认。</p>
      </div>`
    tipBox.querySelector('.cg-tip-x')!.addEventListener('click', closeTip)
    tipBox.hidden = false
    // posée juste au-dessus de la boîte du bas, la pointe vers le bouton « 问刘看山 »
    const wr = world.getBoundingClientRect()
    const cr = $('.rm-card').getBoundingClientRect()
    const ar = $('.cg-ask').getBoundingClientRect()
    tipBox.style.bottom = `${Math.round(wr.bottom - cr.top + 14)}px`
    const tr = tipBox.getBoundingClientRect()
    tipBox.style.setProperty('--ax', `${Math.round(Math.min(tr.width - 28, Math.max(28, ar.left + ar.width / 2 - tr.left)))}px`)
    tipBox.classList.remove('is-in')
    void tipBox.offsetWidth
    tipBox.classList.add('is-in')
    pop()
    // Liu « réfléchit » un instant, puis les étapes apparaissent l'une après l'autre
    window.clearTimeout(thinkTimer)
    thinkTimer = window.setTimeout(() => {
      tipBox.querySelector<HTMLElement>('.cg-tip-think')!.remove()
      tipBox.querySelector<HTMLElement>('.cg-tip-body')!.hidden = false
    }, 650)
  }
  $('.cg-landed').addEventListener('click', () => {
    closeTip()
    o.onLanded?.()
  })
  $('.cg-ask').addEventListener('click', () => (tipFor && tipFor === tasks[selected]?.key ? closeTip() : openTip()))
  document.addEventListener('keydown', (e) => e.key === 'Escape' && closeTip())

  host.addEventListener('click', (e) => {
    if (touring) return
    const el = e.target as HTMLElement
    const node = el.closest<HTMLElement>('.rm-node')
    if (node) {
      klack(0, 0.0025)
      ripple(e)
      select(Number(node.dataset.i))
      return
    }
    if (el.closest('.cg-goal')) {
      ripple(e)
      select(-1)
      return
    }
    if (el.closest('.rm-do, .rm-more b, .rm-help, .rm-reset')) ripple(e)
  })
  host.addEventListener('keydown', (e) => {
    if ((e.target as HTMLElement).closest('.cg-goal') && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault()
      select(-1)
    }
  })
  scroller.addEventListener('mousedown', (e) => {
    if ((e.target as HTMLElement).closest('.rm-node')) e.preventDefault()
  })

  $('.rm-do').addEventListener('click', () => {
    const t = tasks[selected]
    if (!t) {
      // depuis l'arrivée : on file à la prochaine chose à faire
      select(firstTodo())
      return
    }
    const was = o.isDone(t.key)
    const before = phaseDone(t.phase)
    o.toggle(t.key)
    tick(was ? 0.9 : 1.15)
    render()
    if (was) return
    if (allDone()) {
      starPop(t.phase)
      selected = -1
      placePet(true)
      render()
      return
    }
    if (!before && phaseDone(t.phase)) {
      twinkle()
      starPop(t.phase)
      say(`第 ${t.phase + 1} 关打通了！点亮一颗星 ⭐`)
    } else say(['办好一件！', '又少了一件事。', '很好，继续！'][tasks.filter((x) => o.isDone(x.key)).length % 3])
    // Liu saute à la prochaine chose pas encore faite dans la même 关 (sinon la suivante)
    const sameNext = tasks.findIndex((x, i) => i > selected && x.phase === t.phase && !o.isDone(x.key))
    const next = sameNext >= 0 ? sameNext : tasks.findIndex((x) => !o.isDone(x.key))
    if (next >= 0) window.setTimeout(() => select(next), 650)
  })

  // les « ··· » qui indiquent qu'il y a encore à voir en haut / en bas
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
    hero.style.translate = `0 ${-scroller.scrollTop * 0.06}px`
  }
  scroller.addEventListener('scroll', hints, { passive: true })
  ;[moreTop, moreBot].forEach((b) => b.addEventListener('mousedown', (e) => e.preventDefault()))
  moreBot.addEventListener('click', () => panTo(goal))
  moreTop.addEventListener('click', () => panTo(nodes[0]))

  $('.rm-reset').addEventListener('click', () => {
    tasks.filter((t) => o.isDone(t.key)).forEach((t) => o.toggle(t.key))
    select(0)
    render()
  })

  // --- le tuto : les trois 关 l'une après l'autre, puis les étoiles et l'arrivée ---
  let touring = false
  let step = 0
  const sign = (pi: number) => host.querySelector<HTMLElement>(`.rm-stage[data-p="${pi}"] .rm-sign`)
  const tour: { el: () => Element | null; title: string; text: () => string }[] = [
    { el: () => pet, title: '这是你的合规路线', text: () => `在${o.place}合法卖货，一共要办 ${tasks.length} 件事。我按先后分成了 3 关，一块石板就是一件事。` },
    ...o.phases.map((p, pi) => ({ el: () => sign(pi), title: `第 ${pi + 1} 关 · ${p.t}`, text: () => `${p.why}（这一关有 ${phaseSteps(pi).length} 件事）` })),
    { el: () => $('.cg-stars'), title: '三颗星', text: () => '每打通一关，就点亮一颗星。三颗星全亮，就可以放心上线了！' },
    { el: () => pet, title: '怎么玩', text: () => '点任意一块石板，看这件事要怎么办；办好了就点「打勾 ✓」。不用按顺序，哪件先办好就先勾哪件。' },
  ]
  const tuto = document.createElement('div')
  tuto.className = 'rm-tuto cg-tuto'
  tuto.setAttribute('role', 'dialog')
  tuto.setAttribute('aria-label', '合规路线教程')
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
      if (!el.closest('.rm-hud')) panTo(el)
    }
    tutoH.textContent = s.title
    tutoT.textContent = s.text()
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
    if (touring || !host.offsetWidth || !tasks.length) return
    touring = true
    step = 0
    world.classList.add('is-tour')
    document.documentElement.classList.add('rm-touring')
    document.body.append(tuto)
    if (host.getBoundingClientRect().top < 0) host.scrollIntoView({ behavior: 'smooth', block: 'start' })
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
    if (pendingRebuild) rebuild()
    else placePet(false)
    if (nodes[selected]) panTo(nodes[selected])
  }
  tuto.addEventListener('click', (e) => {
    if ((e.target as HTMLElement).closest('.rm-tuto-skip')) endTour()
    else nextStep()
  })
  window.addEventListener('st-section', (e) => {
    const sec = (e as CustomEvent<string>).detail
    if (touring && sec !== 'comply') endTour(false)
    if (sec === 'comply') requestAnimationFrame(onShow)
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
  const seen = () => {
    try {
      return localStorage.getItem(TUTO_KEY) === '1'
    } catch {
      return true
    }
  }

  // --- affichage ---
  let shown = false
  function onShow() {
    if (!host.offsetWidth) return
    render()
    placePet(false)
    hints()
    if (shown) return
    shown = true
    host.classList.add('is-intro')
    window.setTimeout(() => host.classList.remove('is-intro'), 2200)
    pet.classList.add('is-waiting')
    window.setTimeout(() => {
      pet.classList.remove('is-waiting')
      pet.classList.add('is-spawn')
      window.setTimeout(() => pet.classList.remove('is-spawn'), 900)
      window.setTimeout(() => {
        if (!seen()) startTour()
        else if (!allDone()) say(`还有 ${tasks.filter((t) => !o.isDone(t.key)).length} 件事要办，想先办哪件都可以！`)
      }, 700)
    }, 700)
  }

  /** les étapes ont changé (règles du moteur arrivées) : on refait le chemin */
  let pendingRebuild = false
  function rebuild() {
    if (touring) {
      pendingRebuild = true
      return
    }
    pendingRebuild = false
    const key = tasks[selected]?.key
    build()
    const k = key ? tasks.findIndex((t) => t.key === key) : -1
    selected = k >= 0 ? k : firstTodo()
    if (host.offsetWidth) {
      render()
      placePet(false)
      hints()
    }
  }

  build()
  selected = firstTodo()
  window.addEventListener('resize', () => {
    if (!host.offsetWidth) return
    drawLines()
    placePet(false)
    hints()
  })
  requestAnimationFrame(onShow)

  return { rebuild, refresh: () => host.offsetWidth && render() }
}
