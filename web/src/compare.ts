// « 不知道去哪？帮我比较 » (carte des marchés) : comparatif rapide de toutes les destinations, et la recommandation
// de Liu. Le serveur mesure chaque pays (avis et prix Amazon, concurrence, discussions Zhihu) et note sur 100 :
// voir server/src/routes/compare.ts. Chaque chiffre est cliquable vers sa source. « 选这个市场 » choisit le pays.

import './compare.css'
import { flagStatic } from './flags'
import { CURIOUS, mountMascot } from './mascot'
import { flagOf, marketById } from './markets'
import { isEssai } from './essai'

interface CmpMarket {
  id: string
  nameZh: string
  score: number | null
  rank: number
  confidence: 'ok' | 'low'
  demand: { reviews: number; products: number; query: string; url: string } | null
  price: { median: number; low: number; high: number; currency: string; n: number } | null
  top3Share: number | null
  lowRated: number | null
  zhihu: { votes: number; count: number; items: { title: string; url: string; votes: number }[] } | null
  pros: string[]
  cons: string[]
}
interface CmpResult {
  product: string
  mine: { price: number; currency: string } | null
  markets: CmpMarket[]
  best: string | null
  summaryZh: string
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
const SYM: Record<string, string> = { USD: '$', EUR: '€', GBP: '£', INR: '₹', CNY: '¥' }
const money = (v: number, cur: string) => `${SYM[cur] ?? `${cur} `}${v >= 100 ? Math.round(v) : v.toFixed(2).replace(/\.00$/, '')}`
const big = (n: number) => (n >= 10_000 ? `${(n / 10_000).toFixed(1).replace(/\.0$/, '')} 万` : String(n))
const pct = (x: number) => `${Math.round(x * 100)}%`

export interface CompareOpts {
  /** la fiche de l'entreprise (analyse du site ou formulaire) */
  analysisId: string | null
  companyId: string | null
  company: string
  /** les pays comparés (identifiants de la carte) */
  markets: string[]
  /** « 选这个市场 » */
  onPick: (id: string) => void
}

/** ouvre le comparatif par-dessus la carte */
export function openCompare(o: CompareOpts) {
  const box = document.createElement('div')
  box.className = 'cmp'
  box.setAttribute('role', 'dialog')
  box.setAttribute('aria-label', '目标市场比较')
  box.innerHTML = `
    <div class="cmp-card">
      <button type="button" class="cmp-x" aria-label="关闭">×</button>
      <div class="cmp-head">
        <div class="cmp-liu"></div>
        <div class="cmp-say">
          <small>刘看山帮你比较</small>
          <p class="cmp-sum">我在 ${o.markets.length} 个国家的亚马逊和知乎上查一查你的同类商品：有多少人买、卖什么价、竞争激不激烈。大约 1 分钟。</p>
          <span class="cmp-bar"><i></i></span>
        </div>
      </div>
      <div class="cmp-list"></div>
      <p class="cmp-foot">分数 = 需求 35% · 新品牌空间 20% · 价格匹配 20% · 买家不满意度 10% · 知乎经验 15%。数字都来自亚马逊搜索和知乎，点开可查看。</p>
    </div>`
  document.body.append(box)
  mountMascot(box.querySelector<HTMLElement>('.cmp-liu')!, CURIOUS)
  const close = () => {
    box.classList.add('is-out')
    window.setTimeout(() => box.remove(), 220)
    document.removeEventListener('keydown', onKey)
  }
  const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close()
  document.addEventListener('keydown', onKey)
  box.addEventListener('click', (e) => {
    const el = e.target as HTMLElement
    if (el === box || el.closest('.cmp-x')) close()
    const pick = el.closest<HTMLElement>('[data-pick]')
    if (pick) {
      close()
      o.onPick(pick.dataset.pick!)
    }
  })
  const bar = box.querySelector<HTMLElement>('.cmp-bar i')!
  const sum = box.querySelector<HTMLElement>('.cmp-sum')!
  const list = box.querySelector<HTMLElement>('.cmp-list')!
  // en attendant : une ligne grisée par pays
  list.innerHTML = o.markets.map((id) => `<div class="cmp-row is-wait"><span class="cmp-flag" data-flag="${id}"></span><b>${esc(marketById(id)?.name ?? id)}</b><span class="cmp-dots"><i></i><i></i><i></i></span></div>`).join('')
  list.querySelectorAll<HTMLElement>('[data-flag]').forEach((f) => {
    const m = marketById(f.dataset.flag!)
    if (m) f.append(flagStatic(flagOf(m), 'flag'))
  })

  // pas de comparatif : une petite carte centrée (Liu, le message, et un bouton s'il y a quelque chose à faire)
  const fail = (msg: string, action?: { label: string; href: string }) => {
    box.querySelector('.cmp-card')!.classList.add('is-fail')
    sum.textContent = msg
    bar.parentElement!.hidden = true
    list.innerHTML = ''
    if (action) sum.insertAdjacentHTML('afterend', `<a class="cmp-go" href="${esc(action.href)}">${esc(action.label)} <span aria-hidden="true">→</span></a>`)
  }
  // mode essai (/map.html?essai) : pas de comparatif, il ferait travailler l'IA
  if (isEssai()) {
    fail('测试模式：这里不做比较（会产生费用）。直接在地图上选一个市场吧。')
    return
  }
  void (async () => {
    try {
      const r = await fetch('/api/compare', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ analysisId: o.analysisId, companyId: o.companyId, company: o.company, markets: o.markets }),
      })
      if (r.status === 400) return fail('还不知道你卖什么。先在首页输入你的公司或网站，刘看山再帮你比较。', { label: '去首页输入', href: '/' })
      if (!r.ok) return fail('暂时没法比较，请稍后再试。')
      const { id } = (await r.json()) as { id: string }
      for (let i = 0; i < 120 && box.isConnected; i++) {
        const s = (await (await fetch(`/api/compare/${id}`)).json()) as { status: string; progress: number; result?: CmpResult; error?: string }
        bar.style.width = `${Math.round(Math.max(0.06, s.progress) * 100)}%`
        if (s.status === 'done' && s.result) return show(s.result)
        if (s.status === 'error') return fail(s.error ?? '暂时没法比较，请稍后再试。')
        await new Promise((ok) => setTimeout(ok, 1500))
      }
    } catch {
      fail('暂时连不上服务器，请稍后再试。')
    }
  })()

  function show(res: CmpResult) {
    bar.style.width = '100%'
    window.setTimeout(() => (bar.parentElement!.hidden = true), 400)
    sum.textContent = res.summaryZh
    box.querySelector('.cmp-say small')!.textContent = `「${res.product}」· ${res.markets.length} 个国家比较结果`
    list.innerHTML = res.markets.map((m, k) => row(m, k, res)).join('')
    list.querySelectorAll<HTMLElement>('[data-flag]').forEach((f) => {
      const m = marketById(f.dataset.flag!)
      if (m) f.append(flagStatic(flagOf(m), 'flag'))
    })
  }

  function row(m: CmpMarket, k: number, res: CmpResult) {
    const best = m.id === res.best
    const facts = [
      m.demand && `<a href="${esc(m.demand.url)}" target="_blank" rel="noopener"><b>${big(m.demand.reviews)}</b><small>亚马逊评价（前 ${m.demand.products} 个商品）</small></a>`,
      m.price && `<span><b>${money(m.price.median, m.price.currency)}</b><small>当地中位价（${money(m.price.low, m.price.currency)}–${money(m.price.high, m.price.currency)}）</small></span>`,
      m.top3Share != null && `<span><b>${pct(m.top3Share)}</b><small>头部 3 个商品占的评价</small></span>`,
      m.lowRated != null && `<span><b>${pct(m.lowRated)}</b><small>评分低于 4.2 星的商品</small></span>`,
    ].filter(Boolean)
    const zh = m.zhihu?.items.length
      ? `<p class="cmp-zh">知乎：${m.zhihu.items
          .slice(0, 2)
          .map((x) => `<a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.title.length > 26 ? `${x.title.slice(0, 26)}…` : x.title)}</a>`)
          .join('　')}</p>`
      : ''
    return `
      <article class="cmp-row ${best ? 'is-best' : ''}" style="--k:${k}">
        <div class="cmp-top">
          <span class="cmp-rank">${m.rank}</span>
          <span class="cmp-flag" data-flag="${m.id}"></span>
          <b class="cmp-name">${esc(m.nameZh)}</b>
          ${best ? '<em class="cmp-tag">刘看山推荐</em>' : ''}
          <span class="cmp-score">${m.score == null ? '<small>数据不足</small>' : `<b>${m.score}</b><small>/100</small>`}</span>
          <button type="button" class="cmp-pick ${best ? 'is-main' : ''}" data-pick="${m.id}">选这个市场</button>
        </div>
        ${m.score != null ? `<span class="cmp-meter"><i style="width:${m.score}%"></i></span>` : ''}
        ${facts.length ? `<div class="cmp-facts">${facts.join('')}</div>` : ''}
        ${m.pros.length || m.cons.length ? `<ul class="cmp-why">${m.pros.map((x) => `<li class="is-pro">${esc(x)}</li>`).join('')}${m.cons.map((x) => `<li class="is-con">${esc(x)}</li>`).join('')}</ul>` : ''}
        ${zh}
      </article>`
  }
}
