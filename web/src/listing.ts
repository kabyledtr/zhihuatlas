// « 上架文案 » (contrat : fil Agent Mail #225, types ListingKit… dans shared/types.ts) : après le cours, les
// annonces prêtes à publier (亚马逊 / TikTok / 独立站). Chaque phrase montre d'où elle vient (fiche produit, avis du
// marché, règle du pays) ; une phrase sans source est surlignée en orange, une phrase risquée soulignée en rouge.
// Les infos qui manquent dans la fiche s'affichent en champs à remplir (PATCH → kit refait).

import './listing.css'
import { nopic } from './nopic'
import { klack } from './sound'
import { pillarWords, pitchHouse, type House } from './pitch'
import { buildPack, packList, type Worry } from './listingPack'
import type { ClaimSource, ListingClaim, ListingDraft, ListingKit, ListingPlatform } from '../../shared/types'

export interface ListingContext {
  market: { id: string; name: string }
  company: string
  analysisId: string | null
  companyId: string | null
  /** l'id de fabrication du cours : les avis du marché entrent dans les annonces */
  lessonJobId: () => string | null
  /** où est rangée la carte gagnée dans 找准卖点 (les 3 soucis des acheteurs) */
  pitchKey: string
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)

/** les logos des plateformes, dessinés ici (pas de fichier à charger) */
const LOGO: Record<ListingPlatform, string> = {
  amazon:
    '<svg viewBox="0 0 24 24" fill="none" stroke="#ff9900" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 13.2c4.6 3.1 10.4 3.1 15 0"/><path d="M16.6 12.1l2.9 1.1-.7 3"/></svg>',
  tiktok: (() => {
    const d = 'M13.2 4h2.6c.3 1.9 1.6 3.2 3.4 3.4V10c-1.3 0-2.5-.4-3.4-1v5.6a4.6 4.6 0 1 1-4.6-4.6l.8.1v2.7a2 2 0 1 0 1.2 1.8Z'
    return `<svg viewBox="0 0 24 24"><path d="${d}" fill="#25f4ee" transform="translate(-.7 -.5)"/><path d="${d}" fill="#fe2c55" transform="translate(.7 .5)"/><path d="${d}" fill="#fff"/></svg>`
  })(),
  site: '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 9.5 6 5h12l1.5 4.5"/><path d="M4.5 9.5a2.5 2.5 0 0 0 5 0 2.5 2.5 0 0 0 5 0 2.5 2.5 0 0 0 5 0"/><path d="M5.5 11.5V19h13v-7.5"/><path d="M10 19v-4h4v4"/></svg>',
}
const PLATFORMS: { id: ListingPlatform; name: string; what: string; gets: string[] }[] = [
  { id: 'amazon', name: '亚马逊', what: '标题、五点描述、详情', gets: ['商品标题', '五点描述', '商品详情', '搜索关键词'] },
  { id: 'tiktok', name: 'TikTok Shop', what: '短视频脚本、商品描述', gets: ['视频标题', '分镜脚本', '商品描述'] },
  { id: 'site', name: '独立站', what: '商品页文案', gets: ['商品页标题', '卖点', '商品页正文'] },
]
const plat = (id: ListingPlatform) => PLATFORMS.find((p) => p.id === id)!
const logo = (id: ListingPlatform) => `<span class="ls-logo is-${id}" aria-hidden="true">${LOGO[id]}</span>`
const KIND: Record<ClaimSource['kind'], string> = { product: '商品资料', market: '当地买家评价', rule: '当地规则' }
const LANG: Record<string, string> = { en: '英语', de: '德语', fr: '法语', ja: '日语', ko: '韩语', es: '西班牙语', it: '意大利语', hi: '印地语', pt: '葡萄牙语', ar: '阿拉伯语', zh: '中文' }
/** l'attente, en 4 étapes (d'après l'avancement 0 → 1 donné par le serveur) */
const STEPS = ['读你的商品资料', '读当地买家的真实评价', '写各个平台的文案', '逐句核对依据和风险']

async function call(method: 'POST' | 'GET' | 'PATCH', path: string, body?: unknown): Promise<ListingKit> {
  const r = await fetch(`/api/listings${path}`, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  })
  const j = (await r.json().catch(() => ({}))) as ListingKit & { error?: string }
  if (!r.ok) throw Object.assign(new Error(j.error || `HTTP ${r.status}`), { status: r.status })
  return j
}

export function listingSection(c: ListingContext) {
  const s = document.createElement('section')
  s.className = 'st-sec ls'
  s.dataset.sec = 'listing'
  s.innerHTML = `
    <div class="st-head">
      <h1>上架文案</h1>
      <p>刘看山根据你的商品资料，和这节课里${esc(c.market.name)}买家的真实评价，写好各个平台的上架文案。每一句都标出依据；没有依据或有风险的句子，会提醒你改。</p>
    </div>
    <div class="ls-body"></div>`
  const body = s.querySelector<HTMLElement>('.ls-body')!
  const KEY = `listing:${c.market.id}:${c.companyId ?? c.analysisId ?? c.company}`
  let kit: ListingKit | null = null
  let tab: ListingPlatform = 'amazon'
  /** « 预览效果 » (la fiche comme sur la plateforme) ou « 逐句看依据 » */
  let view: 'preview' | 'proof' = 'preview'
  let chosen = new Set<ListingPlatform>(PLATFORMS.map((p) => p.id))
  let poll = 0
  let whiteTries = 0
  /** dans l'aperçu : surligner les phrases qui répondent aux soucis des acheteurs */
  let marks = false

  const save = (id: string | null) => {
    try {
      if (id) localStorage.setItem(KEY, id)
      else localStorage.removeItem(KEY)
    } catch {
      // stockage bloqué : le contenu ne sera pas retrouvé au rechargement
    }
  }

  /* --- avant : choisir les plateformes, lancer --- */
  function renderStart(error = '') {
    body.classList.remove('is-redo')
    body.innerHTML = `
      <div class="ls-card ls-start">
        <p class="ls-label">要上架到哪些平台？<small>可以多选，一次写完</small></p>
        <div class="ls-plats">${PLATFORMS.map(
          (p) => `<label class="ls-plat">
            <input type="checkbox" value="${p.id}"${chosen.has(p.id) ? ' checked' : ''} />
            <span class="ls-plat-top">${logo(p.id)}<b>${p.name}</b><i class="ls-tick" aria-hidden="true"></i></span>
            <span class="ls-gets">${p.gets.map((g) => `<em>${g}</em>`).join('')}</span>
          </label>`,
        ).join('')}</div>
        <div class="ls-from">
          <p>刘看山写的每一句，都来自这三种依据：</p>
          <ul>
            <li><mark class="is-product">商品资料</mark><span>你在企业档案里填的商品信息</span></li>
            <li><mark class="is-market">当地买家评价</mark><span>这节课里${esc(c.market.name)}买家的真实声音</span></li>
            <li><mark class="is-rule">当地规则</mark><span>平台和${esc(c.market.name)}的广告、认证规定</span></li>
          </ul>
        </div>
        ${error ? `<p class="ls-error" role="alert">${esc(error)}</p>` : ''}
        <div class="ls-go-row">
          <button class="ls-go" type="button">生成上架文案</button>
          <small>大约需要半分钟</small>
        </div>
      </div>`
    const go = body.querySelector<HTMLButtonElement>('.ls-go')!
    body.querySelectorAll<HTMLInputElement>('.ls-plat input').forEach((i) =>
      i.addEventListener('change', () => {
        klack(0)
        if (i.checked) chosen.add(i.value as ListingPlatform)
        else chosen.delete(i.value as ListingPlatform)
        go.disabled = chosen.size === 0
      }),
    )
    go.addEventListener('click', () => void start())
  }

  async function start() {
    if (!c.analysisId && !c.companyId) return renderStart('还没有企业档案：请先回到第一步填写你的企业和商品。')
    klack(0)
    renderWait(0)
    try {
      const k = await call('POST', '', {
        market: c.market.id,
        analysisId: c.analysisId ?? undefined,
        companyId: c.companyId ?? undefined,
        platforms: PLATFORMS.map((p) => p.id).filter((p) => chosen.has(p)),
        lessonJobId: c.lessonJobId() ?? undefined,
      })
      save(k.id)
      got(k)
    } catch (e) {
      const st = (e as { status?: number }).status
      renderStart(st === 409 ? '还没有分析过的商品：请先在「企业档案」里选一个商品。' : '生成失败了，请稍后再试。')
    }
  }

  function got(k: ListingKit) {
    kit = k
    clearTimeout(poll)
    if (k.status === 'failed') {
      save(null)
      return renderStart(k.error ? `生成失败：${k.error}` : '生成失败了，请再试一次。')
    }
    if (k.status === 'building') {
      renderWait(k.progress)
      poll = window.setTimeout(() => void refresh(), 1500)
      return
    }
    if (!k.drafts.some((d) => d.platform === tab)) tab = k.drafts[0]?.platform ?? 'amazon'
    renderKit()
    // la photo sur fond blanc se prépare après coup : on relit le kit une ou deux fois pour la montrer
    if (k.product.image && !k.images.some((im) => im.kind === 'white') && whiteTries < 2) {
      whiteTries++
      poll = window.setTimeout(() => void refresh(), 4000)
    }
  }

  async function refresh() {
    if (!kit) return
    try {
      got(await call('GET', `/${kit.id}`))
    } catch (e) {
      if ((e as { status?: number }).status === 404) {
        save(null)
        kit = null
        renderStart()
      } else poll = window.setTimeout(() => void refresh(), 3000)
    }
  }

  function renderWait(p: number) {
    const pct = Math.round(Math.min(1, Math.max(0, p)) * 100)
    let box = body.querySelector<HTMLElement>('.ls-wait')
    if (!box) {
      // un kit est déjà affiché (on vient de « 补充 ») : on le garde, grisé, avec l'attente par-dessus
      const redo = !!body.querySelector('.ls-product')
      const html = `<div class="ls-card ls-wait${redo ? ' is-over' : ''}" role="status">
        <b>${redo ? '刘看山正在根据你补充的信息重写…' : '刘看山正在写你的上架文案'}</b>
        <ol class="ls-steps">${STEPS.map((t) => `<li><i aria-hidden="true"></i>${t}</li>`).join('')}</ol>
        <span class="ls-bar"><i></i></span>
      </div>`
      if (redo) {
        body.classList.add('is-redo')
        body.insertAdjacentHTML('afterbegin', html)
      } else body.innerHTML = html
      box = body.querySelector<HTMLElement>('.ls-wait')!
    }
    box.querySelector<HTMLElement>('.ls-bar i')!.style.width = `${Math.max(6, pct)}%`
    const at = Math.min(STEPS.length - 1, Math.floor((pct / 100) * STEPS.length))
    box.querySelectorAll('.ls-steps li').forEach((li, i) => {
      li.classList.toggle('is-done', i < at)
      li.classList.toggle('is-now', i === at)
    })
  }

  /* --- le contenu --- */
  /** la citation de la source, sauf si c'est la phrase elle-même ; coupée si elle est longue */
  const quoteOf = (x: ListingClaim) => {
    const q = x.source?.quote.trim() ?? ''
    if (!q || q === x.text.trim() || q === x.textZh.trim()) return ''
    return ` 「${esc(q.length > 60 ? `${q.slice(0, 58)}…` : q)}」`
  }
  const claimHtml = (x: ListingClaim, lang: string, tag = 'p') => {
    const cls = ['ls-claim', !x.source ? 'is-nosrc' : '', x.risk ? `is-${x.risk.level}` : ''].filter(Boolean).join(' ')
    const src = x.source
      ? `<span class="ls-src">依据：<mark class="is-${x.source.kind}">${KIND[x.source.kind]}</mark>${quoteOf(x)}</span>`
      : `<span class="ls-src">依据：<mark class="is-none">没有依据</mark> 请补充依据，或删除这句</span>`
    const risk = x.risk ? `<span class="ls-risk">${x.risk.level === 'block' ? '不能直接用' : '注意'}：${esc(x.risk.why)}</span>` : ''
    const zh = lang !== 'zh' && x.textZh && x.textZh !== x.text ? `<span class="ls-zh">${esc(x.textZh)}</span>` : ''
    return `<${tag} class="${cls}"><span class="ls-text">${esc(x.text)}</span>${zh}${src}${risk}</${tag}>`
  }

  const allClaims = (d: ListingDraft) => [d.title, ...d.bullets, ...d.description, ...(d.script ?? []).map((x) => x.line)]

  /* --- « 说中了吗 » : les 3 soucis trouvés dans 找准卖点, cherchés dans le texte de chaque plateforme --- */
  const house = (): House | null => {
    const h = pitchHouse(c.pitchKey)
    return h?.pillars.length ? h : null
  }
  /** pour chaque souci : ses mots, et les faits précis de la réponse gagnée (« XXL », « 230g ») */
  const needles = (h: House) =>
    h.pillars.map((p) => ({
      words: pillarWords(p).map((w) => w.toLowerCase()),
      facts: (p.text.match(/[A-Za-z0-9][A-Za-z0-9.+%]+/g) ?? []).map((w) => w.toLowerCase()),
    }))
  /** une phrase répond à un souci si elle reprend un fait précis de la réponse gagnée, ou au moins 2 de ses mots */
  const hitsOf = (x: ListingClaim, ns: ReturnType<typeof needles>) => {
    const t = `${x.textZh} ${x.text}`.toLowerCase()
    return ns.flatMap((n, i) => {
      const score = n.words.filter((w) => t.includes(w)).length + 2 * n.facts.filter((w) => t.includes(w)).length
      return score >= 2 ? [i] : []
    })
  }
  /** les phrases d'une fiche, avec l'endroit où elles sont (« 标题 », « 五点第 2 条 »…) */
  const placesOf = (d: ListingDraft) => [
    { x: d.title, where: d.platform === 'tiktok' ? '视频标题' : '标题', first: true },
    ...d.bullets.map((x, i) => ({ x, where: `${d.platform === 'amazon' ? '五点' : '卖点'}第 ${i + 1} 条`, first: i === 0 })),
    ...(d.script ?? []).map((s, i) => ({ x: s.line, where: `脚本第 ${i + 1} 镜`, first: i === 0 })),
    ...d.description.map((x) => ({ x, where: '详情', first: false })),
  ]

  /** pour le pack : chaque souci des acheteurs, où il est écrit dans cette fiche */
  const worries = (d: ListingDraft): Worry[] => {
    const h = house()
    if (!h) return []
    const ns = needles(h)
    const places = placesOf(d)
    return h.pillars.map((p, i) => ({
      adj: p.adj,
      pct: p.pct,
      label: p.label,
      fix: p.text,
      at: [...new Set(places.filter((pl) => hitsOf(pl.x, ns).includes(i)).map((pl) => pl.where))],
    }))
  }

  function fitHtml(d: ListingDraft) {
    const h = house()
    if (!h)
      return `<div class="ls-card ls-fit is-empty">
        <p class="ls-label">这份文案，说中买家了吗？</p>
        <p class="ls-fit-none">先通关「找准卖点」，找到${esc(c.market.name)}买家最在意的 3 件事，刘看山就能逐条对照这里的文案。</p>
        <a class="ls-fit-go" href="#claim">去找准卖点</a>
      </div>`
    const ns = needles(h)
    const places = placesOf(d)
    const rows = h.pillars.map((p, i) => {
      const at = places.filter((pl) => hitsOf(pl.x, ns).includes(i))
      return { p, i, at }
    })
    const hit = rows.filter((r) => r.at.length).length
    // ordre : le souci n°1 doit arriver tout de suite (titre, 1er point, 1er plan du clip)
    const top = rows[0]
    const tip =
      top && top.at.length && !top.at.some((a) => a.first)
        ? d.platform === 'tiktok'
          ? `买家最在意「${esc(top.p.adj)}」，建议视频前 3 秒就讲它（现在在${esc(top.at[0].where)}）。`
          : `买家最在意「${esc(top.p.adj)}」，建议放到标题或第一条（现在在${esc(top.at[0].where)}）。`
        : ''
    return `<div class="ls-card ls-fit">
      <div class="ls-fit-head">
        <p class="ls-label">这份${plat(d.platform).name}文案，说中买家了吗？<small>对照你在「找准卖点」找到的 ${h.pillars.length} 件事</small></p>
        <p class="ls-fit-score"><b>${hit}</b> / ${h.pillars.length} 说中</p>
      </div>
      <ol class="ls-fit-list">${rows
        .map(
          (r) => `<li class="${r.at.length ? 'is-hit' : 'is-miss'}" data-p="${r.i}">
            <p class="ls-fit-k"><mark class="ls-hl" data-p="${r.i}">${esc(r.p.adj)}</mark><small>${r.p.pct}% 的买家在聊「${esc(r.p.label)}」</small></p>
            ${
              r.at.length
                ? `<p class="ls-fit-r"><i aria-hidden="true"></i>写进了${[...new Set(r.at.map((a) => a.where))].slice(0, 3).map(esc).join('、')}</p>
                   <p class="ls-fit-q">${esc(r.at[0].x.textZh || r.at[0].x.text)}</p>`
                : `<p class="ls-fit-r"><i aria-hidden="true"></i>还没写到</p>
                   <p class="ls-fit-q">可以补一句：「${esc(r.p.text)}」</p>
                   <button type="button" class="ls-fit-copy" data-t="${esc(r.p.text)}">复制这句</button>`
            }
          </li>`,
        )
        .join('')}</ol>
      ${tip ? `<p class="ls-fit-tip">${tip}</p>` : ''}
      ${view === 'preview' ? `<button type="button" class="ls-fit-show" aria-pressed="${marks}">${marks ? '不再标出' : '在预览里标出这些句子'}</button>` : ''}
    </div>`
  }

  /** vue « 逐句看依据 » : chaque phrase, sa traduction, sa source, son risque */
  function proofHtml(d: ListingDraft) {
    const lang = d.language
    const part = (title: string, html: string) => (html ? `<div class="ls-part"><h3>${title}</h3>${html}</div>` : '')
    return `
      <p class="ls-lang">文案语言：<b>${LANG[lang] ?? lang}</b>${lang !== 'zh' ? '，每句下面附中文意思' : ''}</p>
      ${part(d.platform === 'tiktok' ? '视频标题' : '商品标题', claimHtml(d.title, lang))}
      ${part(d.platform === 'amazon' ? '五点描述' : '卖点', d.bullets.length ? `<ul class="ls-list">${d.bullets.map((x) => claimHtml(x, lang, 'li')).join('')}</ul>` : '')}
      ${part(
        '短视频脚本',
        d.script?.length
          ? `<ol class="ls-list ls-script">${d.script.map((x) => `<li><span class="ls-shot">${esc(x.shot)}</span>${claimHtml(x.line, lang, 'div')}</li>`).join('')}</ol>`
          : '',
      )}
      ${part(d.platform === 'site' ? '商品页正文' : '商品详情', d.description.map((x) => claimHtml(x, lang)).join(''))}
      ${d.keywords.length ? `<p class="ls-kw"><b>搜索关键词</b>${d.keywords.map(esc).join(' · ')}</p>` : ''}`
  }

  /** une phrase dans l'aperçu : soulignée si elle est risquée ou sans source (survol : pourquoi) */
  const say = (x: ListingClaim) => {
    const flag = x.risk ? `is-${x.risk.level}` : !x.source ? 'is-nosrc' : ''
    const why = x.risk ? x.risk.why : !x.source ? '没有依据' : ''
    const out = flag ? `<span class="ls-flag ${flag}" title="${esc(why)}">${esc(x.text)}</span>` : esc(x.text)
    const h = marks ? house() : null
    const hit = h ? hitsOf(x, needles(h))[0] : undefined
    return hit != null ? `<mark class="ls-hl" data-p="${hit}">${out}</mark>` : out
  }

  /** vue « 预览效果 » : la fiche telle qu'elle apparaîtra sur la plateforme */
  function previewHtml(k: ListingKit, d: ListingDraft) {
    const pics = k.images.length ? k.images : k.product.image ? [{ kind: 'original' as const, url: k.product.image }] : []
    const main = pics.find((x) => x.kind === 'white') ?? pics[0]
    const img = (url: string, cls = '') => `<img class="${cls}" src="${esc(url)}" alt="" draggable="false" referrerpolicy="no-referrer" />`
    const brand = esc(c.company)
    if (d.platform === 'amazon')
      return `
        <div class="ls-pv ls-pv-amazon">
          <div class="ls-az-gal">
            <div class="ls-az-thumbs">${pics.map((p) => img(p.url)).join('')}</div>
            <div class="ls-az-main">${main ? img(main.url) : ''}</div>
          </div>
          <div class="ls-az-info">
            <h2>${say(d.title)}</h2>
            <a class="ls-az-brand">访问 ${brand} 品牌店铺</a>
            ${k.product.price ? `<p class="ls-az-price">${esc(k.product.price)}</p>` : ''}
            <h3>About this item</h3>
            <ul>${d.bullets.map((x) => `<li>${say(x)}</li>`).join('')}</ul>
          </div>
          ${d.description.length ? `<div class="ls-az-desc"><h3>Product description</h3>${d.description.map((x) => `<p>${say(x)}</p>`).join('')}</div>` : ''}
        </div>`
    if (d.platform === 'tiktok')
      return `
        <div class="ls-pv ls-pv-tiktok">
          <div class="ls-tt-phone">
            ${main ? img(main.url, 'ls-tt-bg') : ''}
            <div class="ls-tt-ui">
              <p class="ls-tt-user">@${brand.toLowerCase().replace(/\s+/g, '')}</p>
              <p class="ls-tt-cap">${say(d.title)}</p>
              <span class="ls-tt-shop">${LOGO.tiktok}<b>${esc(k.product.name)}</b>${k.product.price ? `<small>${esc(k.product.price)}</small>` : ''}</span>
            </div>
          </div>
          <div class="ls-tt-board">
            <h3>分镜脚本</h3>
            ${
              d.script?.length
                ? `<ol>${d.script.map((x, i) => `<li><span class="ls-tt-n">${i + 1}</span><div><small>${esc(x.shot)}</small><p>${say(x.line)}</p></div></li>`).join('')}</ol>`
                : '<p class="ls-tt-none">这次没有生成脚本。</p>'
            }
            ${d.description.length || d.bullets.length ? `<h3>商品描述</h3>${[...d.bullets, ...d.description].map((x) => `<p class="ls-tt-desc">${say(x)}</p>`).join('')}` : ''}
          </div>
        </div>`
    return `
      <div class="ls-pv ls-pv-site">
        <div class="ls-site-bar"><i></i><i></i><i></i><span>${brand.toLowerCase().replace(/\s+/g, '')}.com</span></div>
        <div class="ls-site-hero">
          <div class="ls-site-img">${main ? img(main.url) : ''}</div>
          <div>
            <p class="ls-site-brand">${brand}</p>
            <h2>${say(d.title)}</h2>
            ${k.product.price ? `<p class="ls-site-price">${esc(k.product.price)}</p>` : ''}
            <span class="ls-site-buy">Add to cart</span>
            <ul>${d.bullets.map((x) => `<li>${say(x)}</li>`).join('')}</ul>
          </div>
        </div>
        ${d.description.length ? `<div class="ls-site-desc">${d.description.map((x) => `<p>${say(x)}</p>`).join('')}</div>` : ''}
      </div>`
  }

  function textOf(d: ListingDraft) {
    const ok = (x: ListingClaim) => x.risk?.level !== 'block'
    const out: string[] = []
    if (ok(d.title)) out.push(d.title.text)
    const bullets = d.bullets.filter(ok)
    if (bullets.length) out.push(bullets.map((x) => `• ${x.text}`).join('\n'))
    const script = (d.script ?? []).filter((x) => ok(x.line))
    if (script.length) out.push(script.map((x, i) => `${i + 1}. [${x.shot}] ${x.line.text}`).join('\n'))
    const desc = d.description.filter(ok)
    if (desc.length) out.push(desc.map((x) => x.text).join('\n\n'))
    if (d.keywords.length) out.push(d.keywords.join(', '))
    return out.join('\n\n')
  }

  /** le cercle « phrases avec une source » */
  const ring = (n: number, of: number) => {
    const r = 22
    const len = 2 * Math.PI * r
    const f = of ? n / of : 0
    return `<svg class="ls-ring" viewBox="0 0 56 56" aria-hidden="true"><circle cx="28" cy="28" r="${r}" /><circle cx="28" cy="28" r="${r}" style="stroke-dasharray:${len};stroke-dashoffset:${len * (1 - f)}" /></svg>`
  }

  function renderKit() {
    if (!kit) return
    body.classList.remove('is-redo')
    const k = kit
    const d = k.drafts.find((x) => x.platform === tab) ?? k.drafts[0]
    const claims = k.drafts.flatMap(allClaims)
    const sourced = claims.filter((x) => x.source).length
    const risky = claims.filter((x) => x.risk || !x.source).length
    const mine = d ? allClaims(d) : []
    const blocked = mine.filter((x) => x.risk?.level === 'block').length
    const flagged = mine.filter((x) => x.risk || !x.source).length
    body.innerHTML = `
      <div class="ls-card ls-product">
        ${k.product.image ? `<img src="${esc(k.product.image)}" alt="" draggable="false" referrerpolicy="no-referrer" />` : nopic()}
        <div class="ls-prod-t">
          <b>${esc(k.product.name)}</b>
          <p>${k.product.price ? `${esc(k.product.price)} · ` : ''}目标市场：${esc(c.market.name)} · ${k.drafts.length} 个平台</p>
          ${k.engine === 'code' ? '<p class="ls-engine">这是规则生成的中文草稿；接入 AI 后，会改写成当地语言。</p>' : ''}
        </div>
        <div class="ls-stat">
          <span class="ls-stat-ring">${ring(sourced, claims.length)}<b>${claims.length ? Math.round((sourced / claims.length) * 100) : 0}%</b></span>
          <span><b>${sourced} / ${claims.length}</b> 句有依据<small>${risky ? `<mark class="is-none">${risky} 句需要你看一下</mark>` : '没有要改的句子'}</small></span>
        </div>
      </div>
      ${
        k.missing.length
          ? `<div class="ls-card ls-missing">
              <p class="ls-label">还差 ${k.missing.length} 项资料<small>补上以后，刘看山会自动重写，文案更完整、更可信</small></p>
              <div class="ls-asks">${k.missing
                .map(
                  (m, i) => `<form class="ls-ask" data-field="${esc(m.field)}">
                    <label for="ls-ask-${i}"><b>${esc(m.field)}</b><small>${esc(m.why)}</small></label>
                    <span class="ls-ask-row"><input id="ls-ask-${i}" class="ls-input" maxlength="200" autocomplete="off" placeholder="${esc(m.ask)}" /><button type="submit">补充</button></span>
                  </form>`,
                )
                .join('')}</div>
            </div>`
          : ''
      }
      <div class="ls-bar2">
        <div class="ls-tabs" role="tablist">${k.drafts
          .map((x) => `<button type="button" role="tab" data-tab="${x.platform}" aria-selected="${x.platform === tab}">${logo(x.platform)}${plat(x.platform).name}</button>`)
          .join('')}</div>
        <div class="ls-view" role="group" aria-label="显示方式">
          <button type="button" data-view="preview" aria-pressed="${view === 'preview'}">预览效果</button>
          <button type="button" data-view="proof" aria-pressed="${view === 'proof'}">逐句看依据${flagged ? `<em>${flagged}</em>` : ''}</button>
        </div>
      </div>
      ${d ? fitHtml(d) : ''}
      ${
        d
          ? `<div class="ls-card ls-draft is-${view}" role="tabpanel">
              ${view === 'preview' ? `${previewHtml(k, d)}${flagged ? `<p class="ls-hint"><span class="ls-flag is-warn">波浪线</span> 是需要你看一下的句子，点「逐句看依据」看原因。</p>` : ''}` : proofHtml(d)}
            </div>
            <div class="ls-actions">
              <button class="ls-copy" type="button">复制${plat(d.platform).name}文案</button>
              <button class="ls-zip" type="button">下载上架包<small>${packList(k).join(' · ')}</small></button>
              <span class="ls-copied" role="status"></span>
              <button class="ls-again" type="button">重新生成</button>
            </div>
            ${blocked ? `<p class="ls-note">复制时会去掉 ${blocked} 句「不能直接用」的句子。</p>` : ''}`
          : ''
      }`

    body.querySelectorAll<HTMLButtonElement>('.ls-tabs button').forEach((b) =>
      b.addEventListener('click', () => {
        tab = b.dataset.tab as ListingPlatform
        klack(0)
        renderKit()
      }),
    )
    body.querySelectorAll<HTMLButtonElement>('.ls-view button').forEach((b) =>
      b.addEventListener('click', () => {
        view = b.dataset.view as 'preview' | 'proof'
        klack(0)
        renderKit()
      }),
    )
    body.querySelector('.ls-fit-show')?.addEventListener('click', () => {
      marks = !marks
      klack(0)
      renderKit()
      if (marks) body.querySelector('.ls-draft')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    })
    body.querySelectorAll<HTMLButtonElement>('.ls-fit-copy').forEach((b) =>
      b.addEventListener('click', () => {
        navigator.clipboard
          .writeText(b.dataset.t ?? '')
          .then(() => (b.textContent = '已复制'))
          .catch(() => (b.textContent = '复制失败'))
      }),
    )
    body.querySelectorAll<HTMLFormElement>('.ls-ask').forEach((f) =>
      f.addEventListener('submit', (e) => {
        e.preventDefault()
        const input = f.querySelector<HTMLInputElement>('input')!
        const value = input.value.trim()
        if (!value) return input.focus()
        const btn = f.querySelector<HTMLButtonElement>('button')!
        btn.disabled = true
        btn.textContent = '更新中…'
        call('PATCH', `/${k.id}`, { field: f.dataset.field, value })
          .then((nk) => {
            klack(0)
            got(nk)
          })
          .catch(() => {
            btn.disabled = false
            btn.textContent = '再试一次'
          })
      }),
    )
    body.querySelector('.ls-copy')?.addEventListener('click', () => {
      if (!d) return
      const out = body.querySelector<HTMLElement>('.ls-copied')!
      navigator.clipboard
        .writeText(textOf(d))
        .then(() => (out.textContent = '已复制，可以直接粘贴到后台'))
        .catch(() => (out.textContent = '复制失败，请手动选择文字复制'))
    })
    body.querySelector<HTMLButtonElement>('.ls-zip')?.addEventListener('click', (e) => {
      const b = e.currentTarget as HTMLButtonElement
      const out = body.querySelector<HTMLElement>('.ls-copied')!
      b.disabled = true
      b.classList.add('is-busy')
      buildPack(k, { company: c.company, marketName: c.market.name, worries })
        .then(({ blob, name }) => {
          const a = document.createElement('a')
          a.href = URL.createObjectURL(blob)
          a.download = name
          document.body.append(a)
          a.click()
          a.remove()
          setTimeout(() => URL.revokeObjectURL(a.href), 4000)
          klack(0)
          out.textContent = '上架包已下载：先打开「先看我.txt」'
        })
        .catch(() => (out.textContent = '打包失败，请再试一次'))
        .finally(() => {
          b.disabled = false
          b.classList.remove('is-busy')
        })
    })
    body.querySelector('.ls-again')?.addEventListener('click', () => {
      save(null)
      kit = null
      chosen = new Set(k.drafts.map((x) => x.platform))
      renderStart()
    })
  }

  /* --- au chargement : on retrouve le contenu déjà fait --- */
  let old: string | null = null
  try {
    old = localStorage.getItem(KEY)
  } catch {
    old = null
  }
  if (old) {
    kit = { id: old } as ListingKit
    renderWait(0)
    void refresh()
  } else renderStart()

  return s
}
