// « 企业档案 » dans le studio : la fiche entreprise (shared/types.ts → CompanyProfile), entièrement
// modifiable. Chaque modification est enregistrée toute seule (après une courte pause) et devient le
// nouveau « contexte » : le nom affiché, les réponses de Liu (lesson-qa.ts), le message WeChat…
//
// Rubriques : identité · positionnement · produits · gammes · clients / atouts / risques / concurrents /
// mots-clés · marchés choisis.

import './company.css'
import { nopic } from './nopic'
import type { CompanyProfile, CompanyProfileUpdate, OfferEdit, PositioningEdit, ProductAnalysis, ProductItem } from '../../shared/types'
import { addProducts, getCompany, removeProduct, updateCompany } from './analyze'
import { mountProductPicker } from './products'
import type { CompanyDraft } from './journey'
import { saveDraft, PICK_MAX } from './journey'
import { bigImage, cleanImage } from './cutout'

/* --- le contexte partagé : la dernière version de la fiche, pour le reste du studio --- */
let current: CompanyProfile | null = null
export const companyProfile = () => current
const setProfile = (p: CompanyProfile) => {
  current = p
  window.dispatchEvent(new CustomEvent<CompanyProfile>('company:updated', { detail: p }))
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
const TIERS = ['平价', '中端', '中高端', '高端'] as const
const CURRENCIES = ['CNY', 'USD', 'EUR', 'GBP', 'HKD', 'JPY']
const SOURCE: Record<string, string> = { user: '你填写的', site: '来自官网', ai: 'AI 推断', domain: '根据网址推测' }

/** les listes de mots modifiables (une « étiquette » par élément) */
const TAGS: { key: keyof PositioningEdit; label: string; hint: string }[] = [
  { key: 'targetCustomers', label: '目标客户', hint: '例如：一线城市年轻家庭' },
  { key: 'valueProps', label: '核心卖点', hint: '例如：静音、小巧' },
  { key: 'strengths', label: '优势', hint: '例如：供应链成本低' },
  { key: 'risks', label: '风险', hint: '例如：品牌知名度低' },
  { key: 'competitors', label: '竞争对手', hint: '例如：小米' },
  { key: 'keywords', label: '关键词', hint: '例如：性价比' },
]

export function companySection(draft: CompanyDraft | null): HTMLElement {
  const s = document.createElement('section')
  s.className = 'st-sec st-sec-company'
  s.dataset.sec = 'company'
  s.innerHTML = `
    <div class="st-head co-head">
      <div>
        <h1>企业档案</h1>
        <p>刘看山对你企业的了解，全部可以直接修改。改动会自动保存，课程助手、微信助手和工具箱都会用上新的信息。</p>
      </div>
      <span class="co-status" aria-live="polite"></span>
    </div>
    <div class="co-body"><p class="co-empty">正在读取企业档案…</p></div>`
  const id = draft?.companyId ?? draft?.analysisId ?? null
  const body = s.querySelector<HTMLElement>('.co-body')!
  if (!id) {
    body.innerHTML = `<p class="co-empty">还没有企业档案。<a href="/profile.html">填写企业信息</a>，刘看山就能更了解你。</p>`
    return s
  }
  getCompany(id)
    .then((p) => {
      setProfile(p)
      render(s, body, p, draft)
    })
    .catch(() => (body.innerHTML = `<p class="co-empty">企业档案暂时读不到（服务器没有响应）。稍后再试。</p>`))
  return s
}

function render(s: HTMLElement, body: HTMLElement, p: CompanyProfile, draft: CompanyDraft | null) {
  const pos = p.positioning
  const src = (k: keyof CompanyProfile['provenance']) => {
    const v = p.provenance[k]
    return v ? `<em class="co-src is-${v}">${SOURCE[v]}</em>` : ''
  }
  const edited = (path: string) => (p.edited.includes(path) ? `<em class="co-src is-user">已修改</em>` : '')
  // l'en-tête : le logo de l'entreprise à côté du titre
  const logoHtml = p.identity.logoUrl ? `<img src="${esc(p.identity.logoUrl)}" alt="" draggable="false" />` : `<span>${esc((p.identity.name || '?').slice(0, 1))}</span>`
  const head = s.querySelector<HTMLElement>('.co-head')!
  head.querySelector('.co-brand')?.remove()
  head.insertAdjacentHTML('afterbegin', `<div class="co-brand">${logoHtml}</div>`)
  head.querySelectorAll('img').forEach((img) => (img.onerror = () => img.replaceWith(Object.assign(document.createElement('span'), { textContent: (p.identity.name || '?').slice(0, 1) }))))

  const tagCard = (key: string) => {
    const t = TAGS.find((x) => x.key === key)!
    return `
      <article class="co-card co-tagcard">
        <h2>${t.label} ${edited(`positioning.${t.key}`)}</h2>
        <div class="co-tags" data-tags="${t.key}"></div>
        <input class="co-tag-in" data-tags-in="${t.key}" placeholder="${t.hint}，按回车添加" maxlength="120" />
      </article>`
  }
  body.innerHTML = `
    <div class="co-layout">
      <div class="co-panels">
        <div class="co-panel co-hero" data-panel="show">
          <div class="co-show"></div>
          <button type="button" class="co-down" aria-label="往下看">${IC.down}</button>
          <article class="co-card co-wide co-allprod">
            <h2>在售商品 <small>${p.offer.productCount != null ? `网站约 ${p.offer.productCount} 款` : ''}</small> ${edited('offer.products')}</h2>
            <div class="co-products"></div>
            <button type="button" class="co-add" data-add="product">＋ 添加商品</button>
          </article>
        </div>

        <div class="co-compart"></div>

        <div class="co-panel" data-panel="id">
          <article class="co-card co-id">
            <h2>基本信息</h2>
            <label class="co-f"><span>企业名称 ${src('name')}</span><input data-id="name" value="${esc(p.identity.name)}" maxlength="100" /></label>
            <div class="co-row">
              <label class="co-f"><span>城市 ${src('city')}</span><input data-id="city" value="${esc(p.identity.city ?? '')}" placeholder="例如：深圳" maxlength="40" /></label>
              <label class="co-f"><span>国家 / 地区 ${src('country')}</span><input data-id="country" value="${esc(p.identity.country ?? '')}" placeholder="例如：中国" maxlength="40" /></label>
            </div>
            <label class="co-f"><span>企业介绍 ${src('about')}</span><textarea data-id="about" rows="5" maxlength="4000">${esc(p.identity.about)}</textarea></label>
          </article>
        </div>

        <div class="co-panel" data-panel="pos" hidden>
          <article class="co-card co-pos">
            <h2>品牌定位 ${edited('positioning.summary')}</h2>
            <label class="co-f"><span>一句话定位</span><textarea data-pos="summary" rows="4" maxlength="1000" placeholder="卖什么、卖给谁、凭什么">${esc(pos?.summary ?? '')}</textarea></label>
            <div class="co-row">
              <label class="co-f"><span>行业 / 品类</span><input data-offer="category" value="${esc(p.offer.category ?? '')}" maxlength="60" /></label>
              <label class="co-f"><span>品牌调性</span><input data-pos="tone" value="${esc(pos?.tone ?? '')}" maxlength="120" /></label>
            </div>
            <div class="co-f co-tier"><span>价格档次</span>
              <div class="co-seg">${TIERS.map((t) => `<button type="button" data-tier="${t}" class="${p.offer.priceTier === t ? 'is-on' : ''}">${t}</button>`).join('')}</div>
            </div>
          </article>
        </div>

        <div class="co-panel" data-panel="lines" hidden>
          <article class="co-card">
            <h2>产品线 ${edited('offer.productLines')}</h2>
            <div class="co-lines"></div>
            <button type="button" class="co-add" data-add="line">＋ 添加产品线</button>
          </article>
        </div>

        <div class="co-panel" data-panel="more" hidden>

          <div class="co-pair">${TAGS.map((t) => tagCard(t.key)).join('')}</div>
        </div>
      </div>
    </div>`

  // les compartiments : un seul ouvert à la fois, choisi au centre
  const compart = body.querySelector<HTMLElement>('.co-compart')!
  // la barre d'onglets : une bande blanche en pilule (façon « category nav »), icône + nom, texte noir ;
  // l'onglet choisi en gras, les autres en gris ; une pastille claire glisse sous l'onglet choisi
  const TABS = [
    { value: 'id', label: '基本信息', icon: IC.building },
    { value: 'pos', label: '品牌定位', icon: IC.target },
    // pas d'onglet 产品线 : on travaille sur un seul produit ; la gamme reste connue de 刘看山 (données gardées)
    { value: 'more', label: '客户与市场', icon: IC.users },
  ]
  compart.innerHTML = `<nav class="co-tabs" role="tablist" aria-label="企业档案"><span class="co-tab-pill" aria-hidden="true"></span>${TABS.map(
    (t, i) => `<button type="button" role="tab" class="co-tab${i ? '' : ' is-on'}" aria-selected="${!i}" data-tab="${t.value}"><span class="co-tab-ic" aria-hidden="true">${t.icon}</span>${t.label}</button>`,
  ).join('')}</nav>`
  const tabsNav = compart.querySelector<HTMLElement>('.co-tabs')!
  const pill = compart.querySelector<HTMLElement>('.co-tab-pill')!
  const placePill = (instant = false) => {
    const on = tabsNav.querySelector<HTMLElement>('.co-tab.is-on')
    if (!on) return
    if (instant) pill.style.transition = 'none'
    pill.style.width = `${on.offsetWidth}px`
    pill.style.translate = `${on.offsetLeft}px 0`
    if (instant) requestAnimationFrame(() => (pill.style.transition = ''))
  }
  tabsNav.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('.co-tab')
    if (!b) return
    tabsNav.querySelectorAll('.co-tab').forEach((x) => {
      x.classList.toggle('is-on', x === b)
      x.setAttribute('aria-selected', String(x === b))
    })
    placePill()
    body.querySelectorAll<HTMLElement>('.co-panel:not(.co-hero)').forEach((x) => (x.hidden = x.dataset.panel !== b.dataset.tab))
  })
  requestAnimationFrame(() => placePill(true))
  new ResizeObserver(() => placePill(true)).observe(tabsNav)


  // le petit rond flèche : il reste en bas de l'écran pendant qu'on défile, descend d'un cran à chaque clic
  // (d'abord jusqu'aux compartiments), et disparaît une fois en bas de la page
  // posée directement sur la page (un bloc animé au-dessus la ferait défiler avec lui) ; une seule à la fois
  const down = body.querySelector<HTMLButtonElement>('.co-down')!
  document.querySelectorAll('body > .co-down').forEach((x) => x.remove())
  document.body.append(down)
  down.addEventListener('click', () => {
    if (compart.getBoundingClientRect().top > innerHeight * 0.3) compart.scrollIntoView({ behavior: 'smooth', block: 'start' })
    else window.scrollBy({ top: innerHeight * 0.7, behavior: 'smooth' })
  })
  const syncDown = () => {
    if (!down.isConnected) return
    if (!body.isConnected) return down.remove()
    const end = document.documentElement.scrollHeight - innerHeight - scrollY < 80
    // seulement quand la fiche entreprise est la partie affichée
    down.classList.toggle('is-gone', end || !s.offsetParent || !body.offsetParent)
  }
  window.addEventListener('scroll', syncDown, { passive: true })
  window.addEventListener('resize', syncDown)
  window.addEventListener('hashchange', () => window.setTimeout(syncDown, 60))
  document.addEventListener('click', () => window.setTimeout(syncDown, 60))
  window.setTimeout(syncDown, 300)

  /* --- 商品展示 : l'article au centre, détouré en grand, ses infos à côté --- */
  const show = body.querySelector<HTMLElement>('.co-show')!
  let pollTimer = 0
  let showI = 0
  const canPick = !!p.identity.website
  const drawDeep = (np: CompanyProfile) => {
    const list = np.productDetails.slice(0, PICK_MAX)
    showI = Math.min(showI, Math.max(0, list.length - 1))
    const pa = list[showI]
    show.innerHTML = pa
      ? showcaseHtml(pa, showI, list.length, canPick && list.length < PICK_MAX)
      : `<div class="cs-empty"><p>还没有选择商品。${canPick ? '从官网挑一件要深入分析的商品，它会在这里展示。' : '没有官网时，可以在下面的「在售商品」里手动添加。'}</p>${canPick ? '<button type="button" class="co-go cs-add">从官网选择商品</button>' : ''}</div>`
    // la photo : détourée, en grande taille (la photo d'origine s'affiche en attendant)
    const img = show.querySelector<HTMLImageElement>('.cs-photo img')
    if (img && pa?.image) {
      img.onerror = () => img.closest('.cs-photo')?.classList.add('is-none')
      void cleanImage(bigImage(pa.image, 2048), 1600).then((u) => {
        if (img.isConnected) {
          img.src = u
          img.closest('.cs-photo')?.classList.add('is-clean')
        }
      })
    }
    // ton produit choisi est là : la liste de tous les articles du site est cachée, on ne montre que lui
    body.querySelector<HTMLElement>('.co-allprod')!.hidden = list.length > 0
    // tant qu'une analyse tourne, on rafraîchit
    window.clearTimeout(pollTimer)
    if (np.productDetails.some((x) => x.status === 'pending' || x.status === 'running'))
      pollTimer = window.setTimeout(
        () =>
          void getCompany(np.id)
            .then((fresh) => {
              setProfile(fresh)
              drawDeep(fresh)
            })
            .catch(() => undefined),
        3000,
      )
  }
  drawDeep(p)
  const openPicker = () => {
    const modal = document.createElement('div')
    modal.className = 'co-modal'
    modal.innerHTML = `
      <div class="co-modal-in" role="dialog" aria-label="选择商品">
        <div class="co-modal-h"><b>从官网选择商品</b><button type="button" class="co-x" aria-label="关闭">×</button></div>
        <div class="co-modal-pick"></div>
        <div class="co-modal-f"><button type="button" class="co-go" disabled>开始分析</button></div>
      </div>`
    document.body.append(modal)
    const go = modal.querySelector<HTMLButtonElement>('.co-go')!
    const already = (current ?? p).productDetails
    const picker = mountProductPicker(modal.querySelector<HTMLElement>('.co-modal-pick')!, p.id, {
      exclude: already,
      max: Math.max(0, PICK_MAX - already.length),
      onChange: (n) => {
        go.disabled = n === 0
        go.textContent = n ? `开始分析 ${n} 件商品` : '开始分析'
      },
    })
    const close = () => modal.remove()
    modal.addEventListener('click', (e) => {
      if (e.target === modal || (e.target as HTMLElement).closest('.co-modal-h .co-x')) close()
    })
    go.addEventListener('click', async () => {
      go.disabled = true
      go.textContent = '正在提交…'
      const np = await addProducts(p.id, picker.selected()).catch(() => null)
      close()
      if (np) {
        setProfile(np)
        showI = np.productDetails.length - 1
        drawDeep(np)
      }
    })
  }
  show.addEventListener('click', async (e) => {
    const t = e.target as HTMLElement
    const now = current ?? p
    const n = Math.min(PICK_MAX, now.productDetails.length)
    if (t.closest('.cs-prev') || t.closest('.cs-next')) {
      showI = (showI + (t.closest('.cs-prev') ? n - 1 : 1)) % Math.max(1, n)
      drawDeep(now)
    } else if (t.closest('.cs-add')) openPicker()
    else if (t.closest('.cs-remove')) {
      const pa = now.productDetails[showI]
      if (!pa) return
      show.style.opacity = '0.5'
      const np = await removeProduct(p.id, pa.url, pa.name).catch(() => null)
      show.style.opacity = ''
      if (np) {
        setProfile(np)
        drawDeep(np)
      }
    }
  })

  /* --- l'état modifiable --- */
  let products: ProductItem[] = p.offer.products.map((x) => ({ ...x }))
  let lines = p.offer.productLines.map((x) => ({ ...x }))
  const tags: Record<string, string[]> = Object.fromEntries(TAGS.map((t) => [t.key, [...((pos?.[t.key as keyof NonNullable<typeof pos>] as string[] | undefined) ?? [])]]))

  /* --- enregistrement automatique (une courte pause après la dernière frappe) --- */
  const status = s.querySelector<HTMLElement>('.co-status')!
  let pending: CompanyProfileUpdate = {}
  let timer = 0
  const queue = (change: CompanyProfileUpdate) => {
    pending = {
      ...pending,
      ...change,
      offer: change.offer || pending.offer ? { ...pending.offer, ...change.offer } : undefined,
      positioning: change.positioning || pending.positioning ? { ...pending.positioning, ...change.positioning } : undefined,
    }
    status.textContent = '正在保存…'
    status.className = 'co-status is-saving'
    window.clearTimeout(timer)
    timer = window.setTimeout(flush, 700)
  }
  const flush = async () => {
    const change = pending
    pending = {}
    try {
      const np = await updateCompany(p.id, change)
      setProfile(np)
      // le brouillon du parcours suit (nom, ville, présentation)
      if (draft) {
        draft.name = np.identity.name || draft.name
        draft.city = np.identity.city
        draft.about = np.identity.about
        saveDraft(draft)
      }
      status.textContent = '已保存 ✓'
      status.className = 'co-status is-ok'
    } catch {
      status.textContent = '保存失败，稍后会再试'
      status.className = 'co-status is-err'
      pending = { ...change, ...pending }
      timer = window.setTimeout(flush, 3000)
    }
  }

  // identité
  body.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('[data-id]').forEach((el) =>
    el.addEventListener('input', () => {
      const v = el.value.trim()
      const k = el.dataset.id as 'name' | 'website' | 'city' | 'country' | 'about'
      queue({ [k]: k === 'about' || k === 'name' ? v : v || null } as CompanyProfileUpdate)
    }),
  )
  // positionnement (textes) et offre (secteur)
  body.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('[data-pos]').forEach((el) =>
    el.addEventListener('input', () => queue({ positioning: { [el.dataset.pos!]: el.value.trim() } as PositioningEdit })),
  )
  body.querySelectorAll<HTMLInputElement>('[data-offer]').forEach((el) =>
    el.addEventListener('input', () => queue({ offer: { [el.dataset.offer!]: el.value.trim() || null } as OfferEdit })),
  )
  body.querySelector('.co-seg')!.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-tier]')
    if (!b) return
    const on = !b.classList.contains('is-on')
    body.querySelectorAll('[data-tier]').forEach((x) => x.classList.toggle('is-on', on && x === b))
    queue({ offer: { priceTier: on ? (b.dataset.tier as OfferEdit['priceTier']) : null } })
  })

  // produits : une ligne par produit (image, nom, prix, monnaie, supprimer)
  const prodBox = body.querySelector<HTMLElement>('.co-products')!
  const drawProducts = () => {
    prodBox.innerHTML = products.length
      ? products
          .map(
            (x, i) => `
        <div class="co-prod" data-i="${i}">
          <span class="co-prod-img">${x.image ? `<img src="${esc(x.image)}" alt="" loading="lazy" draggable="false" referrerpolicy="no-referrer" />` : nopic(true)}</span>
          <input class="co-prod-name" data-k="name" value="${esc(x.name)}" placeholder="商品名称" maxlength="80" />
          <input class="co-prod-price" data-k="price" type="number" min="0" step="0.01" value="${x.price ?? ''}" placeholder="价格" />
          <select data-k="currency">${CURRENCIES.map((c) => `<option ${(x.currency ?? 'CNY') === c ? 'selected' : ''}>${c}</option>`).join('')}</select>
          <button type="button" class="co-x" aria-label="删除">×</button>
        </div>`,
          )
          .join('')
      : '<p class="co-muted">还没有商品，点下面添加。</p>'
    prodBox.querySelectorAll('img').forEach((img) => (img.onerror = () => img.remove()))
  }
  drawProducts()
  const saveProducts = () => queue({ offer: { products: products.filter((x) => x.name.trim()) } })
  prodBox.addEventListener('input', (e) => {
    const el = e.target as HTMLInputElement | HTMLSelectElement
    const row = el.closest<HTMLElement>('.co-prod')
    if (!row) return
    const x = products[Number(row.dataset.i)]
    if (el.dataset.k === 'name') x.name = el.value
    if (el.dataset.k === 'price') x.price = Number(el.value) > 0 ? Number(el.value) : null
    if (el.dataset.k === 'currency') x.currency = el.value
    saveProducts()
  })
  prodBox.addEventListener('click', (e) => {
    const row = (e.target as HTMLElement).closest('.co-x')?.closest<HTMLElement>('.co-prod')
    if (!row) return
    products.splice(Number(row.dataset.i), 1)
    drawProducts()
    saveProducts()
  })

  // gammes de produits
  const lineBox = body.querySelector<HTMLElement>('.co-lines')!
  const drawLines = () => {
    lineBox.innerHTML = lines.length
      ? lines
          .map(
            (l, i) => `
        <div class="co-line" data-i="${i}">
          <input data-k="name" value="${esc(l.name)}" placeholder="产品线" maxlength="40" />
          <input data-k="priceRange" value="${esc(l.priceRange)}" placeholder="价格区间，如 ¥199–399" maxlength="40" />
          <input data-k="note" value="${esc(l.note)}" placeholder="备注，如 主打款" maxlength="80" />
          <button type="button" class="co-x" aria-label="删除">×</button>
        </div>`,
          )
          .join('')
      : '<p class="co-muted">还没有产品线。</p>'
  }
  drawLines()
  const saveLines = () => queue({ offer: { productLines: lines.filter((l) => l.name.trim()) } })
  lineBox.addEventListener('input', (e) => {
    const el = e.target as HTMLInputElement
    const row = el.closest<HTMLElement>('.co-line')
    if (!row) return
    ;(lines[Number(row.dataset.i)] as Record<string, string>)[el.dataset.k!] = el.value
    saveLines()
  })
  lineBox.addEventListener('click', (e) => {
    const row = (e.target as HTMLElement).closest('.co-x')?.closest<HTMLElement>('.co-line')
    if (!row) return
    lines.splice(Number(row.dataset.i), 1)
    drawLines()
    saveLines()
  })

  body.querySelectorAll<HTMLButtonElement>('[data-add]').forEach((b) =>
    b.addEventListener('click', () => {
      if (b.dataset.add === 'product') {
        products = [...products, { name: '', price: null, currency: products[0]?.currency ?? 'CNY', url: null, image: null }]
        drawProducts()
        prodBox.querySelector<HTMLInputElement>('.co-prod:last-child .co-prod-name')?.focus()
      } else {
        lines = [...lines, { name: '', priceRange: '', note: '' }]
        drawLines()
        lineBox.querySelector<HTMLInputElement>('.co-line:last-child input')?.focus()
      }
    }),
  )

  // listes de mots : une étiquette par élément, × pour retirer, Entrée pour ajouter
  const drawTags = (key: string) => {
    const box = body.querySelector<HTMLElement>(`[data-tags="${key}"]`)!
    box.innerHTML = tags[key].length
      ? tags[key].map((t, i) => `<span class="co-tag">${esc(t)}<button type="button" data-rm="${i}" aria-label="删除">×</button></span>`).join('')
      : '<em class="co-muted">暂无</em>'
  }
  TAGS.forEach((t) => drawTags(t.key))
  body.querySelectorAll<HTMLElement>('[data-tags]').forEach((box) =>
    box.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-rm]')
      if (!b) return
      const key = box.dataset.tags!
      tags[key].splice(Number(b.dataset.rm), 1)
      drawTags(key)
      queue({ positioning: { [key]: [...tags[key]] } as PositioningEdit })
    }),
  )
  body.querySelectorAll<HTMLInputElement>('[data-tags-in]').forEach((input) =>
    input.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || e.isComposing) return
      e.preventDefault()
      const v = input.value.trim()
      if (!v) return
      const key = input.dataset.tagsIn!
      tags[key] = [...tags[key], v]
      input.value = ''
      drawTags(key)
      queue({ positioning: { [key]: [...tags[key]] } as PositioningEdit })
    }),
  )
}

/* --- petites icônes (trait fin, couleur du texte) --- */
const svg = (d: string) => `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`
const IC = {
  box: svg('<path d="M3.5 7.5 12 3l8.5 4.5v9L12 21l-8.5-4.5z"/><path d="m3.5 7.5 8.5 4.5 8.5-4.5M12 12v9"/>'),
  building: svg('<rect x="4" y="3" width="11" height="18" rx="1.5"/><path d="M15 9h4.5a.5.5 0 0 1 .5.5V21M8 7h3M8 11h3M8 15h3M3 21h18"/>'),
  target: svg('<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1"/>'),
  layers: svg('<path d="m12 3 9 5-9 5-9-5z"/><path d="m3 13 9 5 9-5"/>'),
  users: svg('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.6-3.6 3.2-5.5 6.5-5.5s5.9 1.9 6.5 5.5"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.8c2 .7 3.2 2.4 3.5 5.2"/>'),
  scale: svg('<path d="M12 3v18M7 21h10M5 7h14M5 7l-3 7a3 3 0 0 0 6 0zM19 7l-3 7a3 3 0 0 0 6 0z"/>'),
  flag: svg('<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>'),
  globe: svg('<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.6 3.7 5.6 3.7 9s-1.2 6.4-3.7 9c-2.5-2.6-3.7-5.6-3.7-9S9.5 5.6 12 3z"/>'),
  weight: svg('<path d="M6.5 8h11l2.5 12H4z"/><circle cx="12" cy="5.5" r="2.5"/>'),
  shield: svg('<path d="M12 3 4.5 6v5.5c0 4.6 3.1 8.2 7.5 9.5 4.4-1.3 7.5-4.9 7.5-9.5V6z"/>'),
  size: svg('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>'),
  palette: svg('<path d="M12 3a9 9 0 0 0 0 18c1.4 0 2-1 1.6-2.1-.4-1.2.4-2.4 1.7-2.4H18a3 3 0 0 0 3-3c0-5.6-4-10.5-9-10.5z"/><circle cx="7.5" cy="11" r="1"/><circle cx="10" cy="7" r="1"/><circle cx="14.5" cy="7" r="1"/>'),
  fabric: svg('<path d="M4 6c2.7-2 5.3 2 8 0s5.3 2 8 0M4 12c2.7-2 5.3 2 8 0s5.3 2 8 0M4 18c2.7-2 5.3 2 8 0s5.3 2 8 0"/>'),
  pin: svg('<path d="M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/>'),
  ruler: svg('<rect x="2.5" y="8" width="19" height="8" rx="1.5"/><path d="M7 8v3M11 8v4M15 8v3M19 8v4"/>'),
  spark: svg('<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6"/>'),
  left: svg('<path d="M15 5l-7 7 7 7"/>'),
  right: svg('<path d="m9 5 7 7-7 7"/>'),
  down: svg('<path d="M12 5v14M6 13l6 6 6-6"/>'),
  link: svg('<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>'),
  plus: svg('<path d="M12 5v14M5 12h14"/>'),
  trash: svg('<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>'),
}

/** les noms de couleur (chinois ou anglais) → une pastille ; null si on ne reconnaît pas la couleur */
const SWATCH: [RegExp, string][] = [
  [/藏青|海军|navy|midnight/i, '#26345c'],
  [/酒红|burgundy|wine|maroon/i, '#7d1f32'],
  [/墨绿|olive|forest/i, '#4b5d3a'],
  [/卡其|khaki|sand|beige|米|杏|oat|cream|奶/i, '#e3d3b4'],
  [/咖啡|棕|brown|coffee|mocha|choc/i, '#7b5236'],
  [/粉|pink|rose/i, '#f2a9c4'],
  [/紫|purple|violet|lilac|lavender/i, '#c8b6ef'],
  [/蓝|blue|sky/i, '#78a2ea'],
  [/绿|green|mint/i, '#7cc49a'],
  [/黄|yellow|lemon/i, '#f6d65a'],
  [/橙|orange/i, '#f4a259'],
  [/红|red/i, '#e05a5a'],
  [/银|silver/i, '#c9ced6'],
  [/金|gold/i, '#d8b45a'],
  [/灰|grey|gray|charcoal|slate/i, '#9aa1ab'],
  [/黑|black|noir/i, '#24262b'],
  [/白|white|ivory/i, '#ffffff'],
]
const swatch = (name: string) => SWATCH.find(([re]) => re.test(name))?.[1] ?? null

/** la vitrine de l'article (un seul) : la photo détourée, seule, au centre ; à côté, nom, prix et l'essentiel */
function showcaseHtml(pa: ProductAnalysis, _i: number, _n: number, _canAdd: boolean): string {
  const d = pa.detail
  const name = d?.name ?? pa.name
  const sym: Record<string, string> = { USD: '$', CNY: '¥', EUR: '€', GBP: '£', JPY: '¥', HKD: 'HK$' }
  const price = pa.price != null ? `${sym[pa.currency ?? 'USD'] ?? `${pa.currency} `}${pa.price}` : ''
  const photo = `<div class="cs-photo${pa.image ? '' : ' is-none'}">${pa.image ? `<img src="${esc(pa.image)}" alt="${esc(name)}" draggable="false" referrerpolicy="no-referrer" />` : nopic()}<i class="cs-floor" aria-hidden="true"></i></div>`
  const link = pa.url ? `<a class="cs-link" href="${esc(pa.url)}" target="_blank" rel="noopener noreferrer">${IC.link}<span>官网页面</span></a>` : ''
  if (pa.status === 'pending' || pa.status === 'running' || pa.status === 'failed' || !d) {
    const msg =
      pa.status === 'failed' || (!d && pa.status === 'done')
        ? `<p class="pd-wait is-err">没能读取这件商品：${esc(pa.error ?? '页面没有响应')}</p>`
        : `<p class="pd-wait"><span class="pp-spin"></span>${pa.status === 'running' ? '刘看山正在仔细阅读这件商品…' : '排队中…'}</p>`
    return `<div class="cs">${photo}<div class="cs-info"><h2 class="cs-name">${esc(name)}</h2>${price ? `<p class="cs-price">${price}</p>` : ''}${msg}${link}</div></div>`
  }
  // l'essentiel seulement : 4 lignes au plus
  const rows: { icon: string; label: string; html: string }[] = []
  const add = (icon: string, label: string, v: string | null | undefined) => {
    if (v && rows.length < 4 && !rows.some((r) => r.label === label)) rows.push({ icon, label, html: esc(v) })
  }
  add(IC.weight, '重量', d.weight)
  const grade = d.specs.find((sp) => /防晒|防护|等级/.test(sp.label))
  if (grade) add(IC.shield, grade.label, grade.value)
  if (d.sizes.length && rows.length < 4) rows.push({ icon: IC.size, label: '尺码', html: esc(d.sizes.join(', ')) })
  if (d.colors.length && rows.length < 4) {
    const dots = d.colors.map((c) => ({ c, hex: swatch(c) }))
    rows.push({
      icon: IC.palette,
      label: '颜色',
      html: dots.every((x) => x.hex)
        ? `<span class="cs-dots">${dots.map((x) => `<i style="--c:${x.hex}" title="${esc(x.c)}" aria-label="${esc(x.c)}"></i>`).join('')}</span>`
        : esc(d.colors.join('、')),
    })
  }
  add(IC.fabric, '材质', d.materials.join('、'))
  add(IC.ruler, '尺寸', d.dimensions)
  add(IC.pin, '产地', d.origin)
  // une phrase courte, pas le pavé : la première phrase du résumé
  const line = d.sellingPoints[0] ?? (d.summary.split(/(?<=[。！？.!?])/)[0] || '')
  return `<div class="cs">
    ${photo}
    <div class="cs-info">
      ${d.category ? `<p class="cs-kicker">${esc(d.category)}</p>` : ''}
      <h2 class="cs-name">${esc(name)}</h2>
      ${price ? `<p class="cs-price">${price}</p>` : ''}
      ${line ? `<p class="cs-sum">${esc(line)}</p>` : ''}
      ${rows.length ? `<dl class="cs-specs">${rows.map((r) => `<div><dt>${r.icon}<span>${esc(r.label)}</span></dt><dd>${r.html}</dd></div>`).join('')}</dl>` : ''}
      ${link}
    </div>
  </div>`
}
