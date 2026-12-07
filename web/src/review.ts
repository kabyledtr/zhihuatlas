// Page « 确认 » : on y arrive depuis l'accueil quand on a collé un lien.
// 1. Le serveur lit le site en quelques secondes (nom, logo, nombre de produits, prix, ville, pays).
// 2. En haut à droite, la petite fiche de l'entreprise : nom, site (lien), produits, prix, lieu.
//    Un clic sur le nom, l'adresse ou le lieu suffit pour le corriger.
// 3. Au centre, les articles du site en carrousel : la personne coche ceux à analyser en détail
//    (ou importe une liste). « 下一步 » enregistre la fiche validée et lance ces analyses.

import './sync'
import './home.css'
import './flow.css'
import './review.css'
import { type Analysis, type QuickProfile } from '../../shared/types'
import { addProducts, createAnalysis, createCompany, getAnalysis, logoUrl, normalizeUrl, updateAnalysis, updateCompany } from './analyze'
import type { Picker } from './products'
import { mountShelf } from './shelf'
import { t, type TextKey } from './i18n'
import { loadDraft, saveDraft, stepsHtml, type CompanyDraft, PICK_MAX } from './journey'
import { LOGO } from './logo'
import { requireZhihu, zhihuReturn } from './zhihu'
// version française pour l'équipe (développement seulement)
if (import.meta.env.DEV) void import('./devlang')

const app = document.querySelector<HTMLDivElement>('#app')
if (!app) throw new Error('#app introuvable')

const svg = (body: string, size = 20) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`

const I = {
  check: svg('<path d="m5 12.5 4.5 4.5L19 7.5"/>', 16),
  arrow: svg('<path d="M5 12h14M13 6l6 6-6 6"/>', 18),
  pen: svg('<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5Z"/>', 16),
  link: svg('<path d="M10 14a4.5 4.5 0 0 0 6.4 0l3.2-3.2a4.5 4.5 0 0 0-6.4-6.4l-1.1 1.1"/><path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3.2 3.2a4.5 4.5 0 0 0 6.4 6.4l1.1-1.1"/>', 15),
  box: svg('<path d="M21 8 12 3 3 8v8l9 5 9-5V8Z"/><path d="m3 8 9 5 9-5M12 13v8"/>', 18),
  tag: svg('<path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8Z"/><circle cx="7.5" cy="7.5" r="1.5"/>', 18),
  globe: svg('<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.6 2.7 3.9 5.7 3.9 9s-1.3 6.3-3.9 9c-2.6-2.7-3.9-5.7-3.9-9S9.4 5.7 12 3Z"/>', 18),
  pin: svg('<path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21Z"/><circle cx="12" cy="9.5" r="2.5"/>', 18),
  out: svg('<path d="M14 4h6v6M20 4l-9 9"/><path d="M19 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h4"/>', 18),
  back: svg('<path d="m15 5-7 7 7 7"/>', 18),
}

const CURRENCY: Record<string, string> = { CNY: '¥', USD: '$', EUR: '€', GBP: '£', HKD: 'HK$', JPY: '¥' }

const fmtCount = (p: QuickProfile['products']) => {
  // un petit nombre trouvé seulement dans les liens de la page n'est pas fiable : on ne l'affiche pas
  if (p.count === null || (p.source === 'links' && p.count < 10)) return null
  return `${p.approx ? '约 ' : ''}${p.count.toLocaleString('zh-CN')} 款`
}
const fmtPrice = (p: QuickProfile['prices']) => {
  if (!p) return null
  const s = CURRENCY[p.currency] ?? `${p.currency} `
  const n = (v: number) => (v >= 100 ? Math.round(v).toLocaleString('zh-CN') : String(Math.round(v * 100) / 100))
  return p.min === p.max ? `${s}${n(p.min)}` : `${s}${n(p.min)} – ${s}${n(p.max)}`
}
/** ville et pays : ceux de l'IA quand elle en a trouvé, sinon ceux de la lecture rapide */
const locationOf = (a: Analysis | null) => {
  const ai = a?.deep.result?.location
  const q = a?.quick.location
  const city = ai?.city || q?.city || null
  const country = ai?.country || q?.country || null
  return { city, country }
}
const fmtLocation = (l: { city: string | null; country: string | null }) =>
  l.city && l.country && !l.country.includes(l.city) ? `${l.city} · ${l.country}` : l.city || l.country || null

/** nom deviné à partir de l'adresse, quand le site ne peut pas être lu */
function nameFromUrl(url: string) {
  const base = new URL(url).hostname.replace(/^www\./, '').split('.')[0] ?? url
  return base.length <= 4 ? base.toUpperCase() : base.charAt(0).toUpperCase() + base.slice(1)
}

const fromLink = normalizeUrl(new URLSearchParams(location.search).get('url') ?? '')
const previous = loadDraft()
const reuse = !!fromLink && previous?.url === fromLink && !!previous.analysisId
/** retour de la page de connexion Zhihu (« linked », « error » si la personne a refusé) */
const zhihuBack = zhihuReturn()

app.innerHTML = `
  <div class="flow review">
    <div class="sky" aria-hidden="true"></div>
    <img class="f-paper" src="/scenery/paper-tl.webp" alt="" draggable="false" />

    <header class="f-head">
      <a class="brand" href="/">${LOGO}</a>
      ${stepsHtml(2)}
      <aside class="r-card" hidden>
        <div class="r-card-top">
          <button type="button" class="r-logo" title="点击更换标志" aria-label="更换标志"></button>
          <input class="r-logo-file" type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" hidden />
          <div class="r-card-id">
            <b class="r-ed" data-f="name" title="点击修改"></b>
            <a class="r-url" target="_blank" rel="noopener noreferrer"></a>
          </div>
          <a class="r-open" target="_blank" rel="noopener noreferrer" aria-label="打开官网">${I.out}</a>
        </div>
        <div class="r-card-row">
          <span title="官网上找到的商品数量">${I.box}<em data-stat="products"></em></span>
          <span title="官网上的价格区间">${I.tag}<em data-stat="prices"></em></span>
          <span title="所在地（点击修改）">${I.pin}<em class="r-ed" data-f="city" title="点击修改"></em></span>
        </div>
      </aside>
    </header>

    <main class="f-main">
      ${
        fromLink || previous
          ? `
      <section class="r-loading" aria-live="polite">
        <div class="r-ring" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">
          <svg viewBox="0 0 48 48" fill="none" aria-hidden="true">
            <circle cx="24" cy="24" r="20" stroke-width="6.5" class="r-ring-track" />
            <circle cx="24" cy="24" r="20" stroke-width="6.5" pathLength="100" stroke-linecap="round" class="r-ring-arc" />
          </svg>
          <b class="r-ring-n">0%</b>
        </div>
        <p class="r-loading-title" data-t="review.loading"></p>
        <ul class="r-loading-list">
          ${(['review.l1', 'review.l2', 'review.l3'] as TextKey[]).map((k) => `<li><span class="r-tick">${I.check}</span><span data-t="${k}"></span></li>`).join('')}
        </ul>
        <div class="r-think" aria-hidden="true">
          <span class="r-bubble"><i></i><i></i><i></i></span>
          <img src="/pet/laptop.webp" alt="" draggable="false" />
        </div>
        <div class="r-waves" aria-hidden="true">
          <img class="r-wave is-left" src="/scenery/wave-1.webp" alt="" draggable="false" />
          <img class="r-wave is-right" src="/scenery/wave-2.webp" alt="" draggable="false" />
          <img class="r-wave is-front" src="/scenery/wave-3.webp" alt="" draggable="false" />
        </div>
      </section>

      <section class="r-done" hidden>
        <h1 class="r-title f-in" style="--d:0">选择要分析的商品</h1>
        <div class="r-shelf f-in" style="--d:1"></div>
        <p class="r-error" role="alert" hidden>请先填写企业名称（点右上角的名称）</p>
        <div class="r-actions f-in" style="--d:2">
          <a class="r-back" href="/">${I.back}<span>上一步：企业信息</span></a>
          <button class="r-yes" type="button"><span>下一步：开始分析</span>${I.arrow}</button>
        </div>
      </section>`
          : `
      <section class="r-empty">
        <p data-t="review.empty"></p>
        <a class="btn btn-dark f-next" href="/"><span data-t="review.start"></span>${I.arrow}</a>
      </section>`
      }
    </main>
  </div>
`

document.title = t('review.meta')
app.querySelectorAll<HTMLElement>('[data-t]').forEach((el) => (el.textContent = t(el.dataset.t as TextKey)))

const $ = <T extends HTMLElement>(sel: string) => app.querySelector<T>(sel)!

/* ---------- la fiche, en haut à droite ---------- */

let analysis: Analysis | null = null
let current: CompanyDraft | null = null
let picker: Picker | null = null
/** la page (fiche comprise) ne s'affiche qu'une fois tout chargé */
let revealed = false

const host = (u: string) => u.replace(/^https?:\/\//, '').replace(/\/$/, '')

function renderCard(d: CompanyDraft) {
  const q = analysis?.quick
  $('.r-card').hidden = !revealed
  $('[data-f="name"]').textContent = d.name || '企业名称'
  $('[data-f="name"]').classList.toggle('is-muted', !d.name)

  const logo = $('.r-logo')
  logo.replaceChildren()
  const initial = () => (logo.textContent = (d.name || '?').charAt(0))
  if (d.logo || (analysis && q?.hasLogo)) {
    const img = document.createElement('img')
    img.alt = ''
    img.draggable = false
    img.src = d.logo ?? logoUrl(analysis!.id)
    img.onerror = () => {
      logo.replaceChildren()
      initial()
    }
    logo.append(img)
  } else initial()

  const url = $<HTMLAnchorElement>('.r-url')
  const open = $<HTMLAnchorElement>('.r-open')
  url.hidden = open.hidden = !d.url
  if (d.url) {
    url.textContent = host(d.url)
    url.href = open.href = d.url
  }

  const stat = (key: string, value: string | null) => {
    const el = $(`[data-stat="${key}"]`)
    el.textContent = value ?? '—'
    el.parentElement!.hidden = !value
  }
  // le catalogue complet, quand il est arrivé, passe avant la lecture rapide
  const n = q ? fmtCount(q.products) : null
  stat('products', fromCatalog.count ?? (n ? `${n}商品` : null))
  stat('prices', fromCatalog.prices ?? (q ? fmtPrice(q.prices) : null))
  // la ville choisie par la personne passe avant celle trouvée sur le site
  const loc = locationOf(analysis)
  const place = fmtLocation({ city: d.city || loc.city, country: loc.country })
  $('[data-f="city"]').textContent = place ?? '添加所在城市'
  $('[data-f="city"]').classList.toggle('is-muted', !place)
}

/**
 * Le catalogue complet est plus juste que la lecture rapide de l'accueil : le nombre de produits
 * (un par modèle, comme dans le carrousel) et la fourchette de prix (sans les prix extrêmes isolés).
 */
const fromCatalog: { count: string | null; prices: string | null } = { count: null, prices: null }
function showCatalogStats(items: { price: number | null; currency: string | null }[]) {
  if (!items.length) return
  const set = (key: 'count' | 'prices', value: string) => {
    fromCatalog[key] = value
    if (current) renderCard(current)
  }
  set('count', `${items.length.toLocaleString('zh-CN')} 款商品`)
  // la devise la plus courante, puis les prix dans cette devise, du 5e au 95e centile
  const cur = new Map<string, number>()
  items.forEach((p) => p.price && p.currency && cur.set(p.currency, (cur.get(p.currency) ?? 0) + 1))
  const currency = [...cur.entries()].sort((a, b) => b[1] - a[1])[0]?.[0]
  if (!currency) return
  const ps = items.filter((p) => p.price && p.currency === currency).map((p) => p.price!).sort((a, b) => a - b)
  if (!ps.length) return
  const at = (q: number) => ps[Math.min(ps.length - 1, Math.max(0, Math.round(q * (ps.length - 1))))]
  const [min, max] = ps.length >= 10 ? [at(0.05), at(0.95)] : [ps[0], ps[ps.length - 1]]
  const text = fmtPrice({ min, max, currency })
  if (text) set('prices', text)
}

/** un logiciel : le nombre de formules et la fourchette de leurs prix (sans les formules sur devis) */
function showPlanStats(plans: { price: number | null; currency: string | null }[]) {
  fromCatalog.count = `${plans.length} 种方案`
  const priced = plans.filter((p) => p.price !== null && p.currency)
  if (priced.length) {
    const currency = priced[0].currency!
    const ps = priced.filter((p) => p.currency === currency).map((p) => p.price!)
    fromCatalog.prices = fmtPrice({ min: Math.min(...ps), max: Math.max(...ps), currency })
  }
  if (current) renderCard(current)
}

/** un clic sur le nom, le lieu ou l'adresse : on le corrige sur place (Entrée ou clic ailleurs pour garder) */
function editInPlace(el: HTMLElement, value: string, save: (v: string) => void) {
  if (el.isContentEditable) return
  el.textContent = value
  el.contentEditable = 'plaintext-only'
  el.classList.add('is-editing')
  el.focus()
  const r = document.createRange()
  r.selectNodeContents(el)
  getSelection()?.removeAllRanges()
  getSelection()?.addRange(r)
  let finished = false
  const done = (keep: boolean) => {
    if (finished) return
    finished = true
    el.removeEventListener('keydown', key)
    el.removeEventListener('blur', blur)
    el.contentEditable = 'false'
    el.classList.remove('is-editing')
    if (keep) save((el.textContent ?? '').replace(/\s+/g, ' ').trim())
    if (current) renderCard(current)
  }
  const key = (e: KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === 'Escape') {
      e.preventDefault()
      done(e.key === 'Enter')
    }
  }
  const blur = () => done(true)
  el.addEventListener('keydown', key)
  el.addEventListener('blur', blur)
}

function mountCardEdits(d: CompanyDraft) {
  $('[data-f="name"]').addEventListener('click', (e) =>
    editInPlace(e.currentTarget as HTMLElement, d.name, (v) => {
      if (v) d.name = v
      $('.r-error').hidden = !!d.name
      saveDraft(d)
    }),
  )
  $('[data-f="city"]').addEventListener('click', (e) =>
    editInPlace(e.currentTarget as HTMLElement, d.city || locationOf(analysis).city || '', (v) => {
      // « Paris · 法国 » → on garde la ville
      d.city = v.split(/[·,，]/)[0]!.trim() || null
      saveDraft(d)
    }),
  )
  // un clic sur le logo ouvre directement le choix d'un fichier ; un petit cercle tourne tant que la fenêtre est ouverte
  const logo = $<HTMLButtonElement>('.r-logo')
  const file = $<HTMLInputElement>('.r-logo-file')
  const stopWaiting = () => logo.classList.remove('is-waiting')
  logo.addEventListener('click', () => {
    logo.classList.add('is-waiting')
    file.click()
    // si la fenêtre se ferme sans fichier : on le voit au retour sur la page
    window.addEventListener('focus', () => window.setTimeout(() => !file.files?.length && stopWaiting(), 400), { once: true })
  })
  file.addEventListener('cancel', stopWaiting)
  file.addEventListener('change', async () => {
    const f = file.files?.[0]
    file.value = ''
    if (!f) return stopWaiting()
    d.logo = await shrinkImage(f).catch(() => d.logo)
    saveDraft(d)
    stopWaiting()
    renderCard(d)
  })
}

/** l'image choisie, réduite à 256 px au plus (elle est gardée dans l'onglet avec la fiche) */
function shrinkImage(f: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => {
      const k = Math.min(1, 256 / Math.max(img.width, img.height))
      const c = document.createElement('canvas')
      c.width = Math.max(1, Math.round(img.width * k))
      c.height = Math.max(1, Math.round(img.height * k))
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
      URL.revokeObjectURL(img.src)
      resolve(c.toDataURL('image/png'))
    }
    img.onerror = reject
    img.src = URL.createObjectURL(f)
  })
}

/** l'analyse de fond trouve parfois la ville et le pays : on met la fiche à jour quand elle a fini */
function followDeep(id: string) {
  const tick = async () => {
    const a = await getAnalysis(id).catch(() => null)
    if (!a) return
    if (a.deep.status !== 'done' && a.deep.status !== 'failed') return void window.setTimeout(tick, 2500)
    analysis = a
    const city = locationOf(a).city
    if (current && !current.city && city) {
      current.city = city
      saveDraft(current)
    }
    if (current && !document.querySelector('.r-ed.is-editing')) renderCard(current)
  }
  window.setTimeout(tick, 1500)
}

/* ---------- suivant ---------- */

function mountNext(d: CompanyDraft) {
  const yes = $<HTMLButtonElement>('.r-yes')
  yes.addEventListener('click', async () => {
    const err = $('.r-error')
    // erreur : une seule petite phrase en rouge qui tremble (à côté des articles s'il s'agit du choix
    // d'article, sinon au-dessus des boutons), et le bouton bleu secoue
    const stop = (text: string, nearProducts = true) => {
      yes.classList.remove('is-no')
      void yes.offsetWidth
      yes.classList.add('is-no')
      if (nearProducts && picker?.warn) {
        err.hidden = true
        return picker.warn(text)
      }
      err.textContent = text
      err.hidden = false
      err.classList.remove('shake')
      void err.offsetWidth
      err.classList.add('shake')
    }
    if (!d.name) {
      stop('请先填写企业名称（点右上角的名称）', false)
      $('[data-f="name"]').click()
      return
    }
    // il faut exactement 1 article : sinon on ne passe pas à la suite
    const n = picker?.selected().length ?? 0
    if (n === 0) return stop('请至少选择 1 件商品，或者导入你的商品清单')
    if (n > PICK_MAX) return stop(`只能选 ${PICK_MAX} 件商品，请取消 ${n - PICK_MAX} 件`)
    err.hidden = true
    saveDraft(d)
    yes.disabled = true
    yes.classList.add('is-busy')
    const fiche = { name: d.name, city: d.city, about: d.about, website: d.url, confirm: true }
    // la fiche confirmée est gardée par le serveur (rapports, vidéo) ; on continue même s'il ne répond pas
    if (d.analysisId) await updateAnalysis(d.analysisId, { company: { name: d.name, city: d.city, about: d.about } }).catch(() => undefined)
    const p = await (d.analysisId ? updateCompany(d.analysisId, fiche) : d.companyId ? updateCompany(d.companyId, fiche) : createCompany(fiche)).catch(() => null)
    if (p) {
      d.companyId = p.id
      saveDraft(d)
      // les articles choisis partent en analyse détaillée (le serveur continue sans nous)
      const chosen = picker?.selected() ?? []
      if (chosen.length) await addProducts(p.id, chosen).catch(() => undefined)
    }
    location.href = '/map.html'
  })
}

/* ---------- démarrage : lecture du site, puis la page ---------- */

async function start() {
  // pendant le chargement, la page ne défile pas (surtout sur téléphone)
  document.documentElement.classList.add('r-noscroll')
  const items = app!.querySelectorAll<HTMLLIElement>('.r-loading-list li')
  // l'anneau avance vite au début puis ralentit (sans jamais finir seul) ; il se remplit quand la lecture est finie
  const ring = app!.querySelector<HTMLElement>('.r-ring')
  let pct = 0
  const setPct = (v: number) => {
    pct = v
    ring?.style.setProperty('--v', String(Math.round(v)))
    ring?.setAttribute('aria-valuenow', String(Math.round(v)))
    const label = ring?.querySelector('.r-ring-n')
    if (label) label.textContent = `${Math.round(v)}%`
  }
  const creep = window.setInterval(() => setPct(pct + (92 - pct) * 0.06), 120)
  const tickAt = (i: number, ms: number) => window.setTimeout(() => items[i]?.classList.add('is-done'), ms)
  const t0 = performance.now()
  tickAt(0, 300)

  let d: CompanyDraft
  if (fromLink && !reuse) {
    tickAt(1, 1100)
    try {
      analysis = await createAnalysis(fromLink)
      d = { name: analysis.quick.name, url: analysis.quick.url, city: analysis.quick.location?.city ?? null, about: analysis.quick.description, logo: null, docs: [], analysisId: analysis.id }
    } catch {
      d = { name: nameFromUrl(fromLink), url: fromLink, city: null, about: '', logo: null, docs: [], analysisId: null }
    }
  } else {
    d = previous!
    if (d.analysisId) analysis = await getAnalysis(d.analysisId).catch(() => null)
  }
  saveDraft(d)
  current = d

  // l'animation de lecture dure au moins un peu plus d'une seconde (sinon elle clignote)
  const left = Math.max(0, 1300 - (performance.now() - t0))
  items[1]?.classList.add('is-done')
  // la page se prépare cachée (fiche, catalogue, premières photos) ; on ne la montre qu'une fois prête,
  // en 25 s au plus : jamais de page qui se remplit par morceaux
  renderCard(d)
  mountCardEdits(d)
  mountNext(d)
  items[2]?.classList.add('is-done')
  picker = mountShelf($('.r-shelf'), d.analysisId ?? '', { max: PICK_MAX, focusUrl: fromLink, onLoaded: (list, cat) => {
      // un logiciel se choisit par formules ; un site mixte, les deux
      if (cat.kind === 'software') $('.r-title').textContent = '选择要分析的产品'
      if (cat.kind === 'software' && cat.plans?.length) showPlanStats(cat.plans)
      else showCatalogStats(list)
    } })
  await Promise.race([picker.ready, new Promise((r) => window.setTimeout(r, 25_000))])

  items.forEach((li, i) => window.setTimeout(() => li.classList.add('is-done'), Math.min(left, i * 250)))
  window.clearInterval(creep)
  ring?.classList.add('is-full')
  setPct(100)
  await new Promise((r) => window.setTimeout(r, left + 450))

  // le site est lu : avant de choisir les produits, on relie le compte Zhihu (on revient ici ensuite, sans relire le
  // site : la fiche est gardée). Refusé sur Zhihu : on continue sans (la carte le redemandera avant le cours).
  if (zhihuBack !== 'error') {
    const back = d.url ? `/review.html?url=${encodeURIComponent(d.url)}` : '/review.html'
    if (!(await requireZhihu(back))) return
  }

  app!.querySelector('.r-loading')?.remove()
  // sur téléphone, la page des articles ne défile pas non plus (tout tient dans l'écran)
  if (!window.matchMedia('(max-width: 760px)').matches) document.documentElement.classList.remove('r-noscroll')
  // le personnage inquiet (aucun article trouvé) n'apparaît qu'une fois la page affichée
  document.documentElement.classList.add('r-revealed')
  $('.r-done').hidden = false
  revealed = true
  renderCard(d)
  if (d.analysisId) followDeep(d.analysisId)
}

if (fromLink || previous) void start()

document.addEventListener('contextmenu', (e) => {
  if ((e.target as HTMLElement).closest('.f-paper, .sh-img, .r-logo')) e.preventDefault()
})
