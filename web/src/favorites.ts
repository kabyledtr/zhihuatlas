// Page « 我的知乎收藏 → 出海课 » (/zhihu.html) : on voit un produit sympa sur Zhihu, on le met en favori ;
// le serveur lit les favoris (toutes les 10 min, ou tout de suite avec « 立即检查 »), trouve le produit et le
// marché (出海 : un pays où l'exporter · 引进 : une ville chinoise où le vendre) et fabrique le cours.
// Routes : /api/auth (compte Zhihu) et /api/bookmarks (server/src/routes/bookmarks.ts).

import { productionKey } from './production'
import './favorites.css'
import { saveDraft } from './journey'
import { marketById } from './markets'
import { getProduction } from './production'
import { LOGO } from './logo'
import { getAccess, isLocked, lockPage } from './access'
import { goLinkZhihu, zhihuLogout, zhihuMe, zhihuReturn, type ZhihuMe } from './zhihu'

interface Item {
  url: string
  title: string
  text: string
  detectedAt: string
  status: 'analyzing' | 'found' | 'started' | 'skipped' | 'failed'
  product: string | null
  brand: string | null
  company: string | null
  direction: 'export' | 'import' | null
  market: string | null
  reason: string | null
  jobId: string | null
  error: string | null
}
interface Favorite {
  url: string
  title: string
  text: string
}

/** là où la page se dessine : #app (page seule) ou le compartiment du studio */
let app: HTMLElement
/** dans le studio : pas d'en-tête à nous (la barre latérale est là), et on revient sur le compartiment */
let embedded = false
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
const post = (url: string, body?: unknown) =>
  fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body ?? {}) })

let me: ZhihuMe
let items: Item[] = []
let favorites: Favorite[] | null = null
let note = ''
/** avancée des cours en fabrication : jobId → { progress, status } */
const progress = new Map<string, { progress: number; status: string }>()

const placeOf = (id: string | null) => (id ? (marketById(id)?.name ?? id) : '')

const ARROW = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17 17 7M9 7h8v8"/></svg>'
const REFRESH = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/></svg>'

/** le lien discret vers la question Zhihu d'origine */
const source = (it: { url: string; title: string }) =>
  `<a class="zf-src" href="${esc(it.url)}" target="_blank" rel="noopener">${esc(it.title || '知乎内容')} ${ARROW}</a>`

/** une ligne « produit trouvé » : nom, marché surligné, raison, et à droite l'action (ouvrir) ou l'avancée */
function productRow(it: Item): string {
  const p = it.jobId ? progress.get(it.jobId) : undefined
  const way = it.direction === 'import' ? '引进' : '出海'
  const pct = Math.round((p?.progress ?? 0) * 100)
  const act =
    p?.status === 'ready'
      ? `<button class="zf-open" type="button" data-open="${esc(it.jobId!)}">打开课程</button>`
      : p?.status === 'failed'
        ? '<span class="zf-quiet">没有做成</span>'
        : `<span class="zf-ring" style="--p:${Math.max(3, pct)}" role="img" aria-label="课程制作中 ${pct}%"><b>${pct}<small>%</small></b></span>`
  return `<li class="zf-row">
    <div class="zf-row-main">
      <p class="zf-name">${esc(it.product ?? '')}${it.brand ? `<span>${esc(it.brand)}</span>` : ''}</p>
      <p class="zf-why"><span class="zf-hl">${way} → ${esc(placeOf(it.market))}</span>${it.reason ? ` ${esc(it.reason)}` : ''}</p>
      ${source(it)}
    </div>
    <div class="zf-row-act">${act}</div>
  </li>`
}

// les marchés possibles, comme le serveur (lib/bookmarks.ts) : 出海 → un pays ; 引进 → une ville chinoise
const EXPORT_MARKETS = ['us', 'gb', 'de', 'fr', 'in', 'hk', 'mo']
const CN_MARKETS = ['sh', 'bj', 'gz', 'sz', 'hz', 'cd', 'wh', 'xa', 'dg', 'fs']

/** un produit repéré par l'IA dans un favori : la personne choisit le marché, puis lance le cours (demande de Flo) */
function foundRow(it: Item, i: number): string {
  const way = it.direction === 'import' ? '引进' : '出海'
  const opts = (it.direction === 'import' ? CN_MARKETS : EXPORT_MARKETS)
    .map((id) => `<option value="${id}"${id === it.market ? ' selected' : ''}>${esc(placeOf(id))}</option>`)
    .join('')
  return `<li class="zf-row is-found">
    <div class="zf-row-main">
      <p class="zf-name">${esc(it.product ?? '')}${it.brand ? `<span>${esc(it.brand)}</span>` : ''}</p>
      ${it.reason ? `<p class="zf-why">${esc(it.reason)}</p>` : ''}
      ${source(it)}
    </div>
    <div class="zf-row-act zf-pick">
      <label class="zf-mkt"><span>${way}</span><select data-mkt="${i}" aria-label="目标市场">${opts}</select></label>
      <button class="zf-open" type="button" data-start="${i}">做成一堂课</button>
    </div>
  </li>`
}

/** une section triée : titre, nombre en gris, lignes */
const section = (title: string, rows: string[], cls = '') =>
  rows.length ? `<section class="zf-sec ${cls}"><h2>${title}<span>${rows.length}</span></h2><ul class="zf-rows">${rows.join('')}</ul></section>` : ''

/** en-tête : le logo du site, et le retour */
const top = `<header class="zf-top"><a class="zf-logo" href="/" aria-label="首页">${LOGO}</a><a class="zf-back" href="/" data-back>返回</a></header>`
const liu = `<span class="zf-liu" aria-hidden="true"><img src="/pet-wave/body.webp" alt="" draggable="false" /><img class="zf-eye" src="/pet-wave/eye-open.webp" alt="" draggable="false" /><img class="zf-blink" src="/pet-wave/eye-closed.webp" alt="" draggable="false" /></span>`
const hero = (lead: string, inner: string) => `<section class="zf-hero">
  ${liu}
  <h1>我的知乎收藏</h1>
  <p class="zf-lead">${lead}</p>
  ${inner}
  ${note ? `<p class="zf-note" role="status">${esc(note)}</p>` : ''}
</section>`

function render() {
  // la page se redessine toute seule (avancée des cours) : on garde ce qui est en train d'être tapé ou ouvert
  const input = app.querySelector<HTMLInputElement>('[data-paste] input')
  const keep = { open: !!app.querySelector<HTMLDetailsElement>('.zf-off')?.open, value: input?.value ?? '', focus: !!input && document.activeElement === input }
  draw()
  const off = app.querySelector<HTMLDetailsElement>('.zf-off')
  if (off) off.open = keep.open
  const again = app.querySelector<HTMLInputElement>('[data-paste] input')
  if (again) {
    again.value = keep.value
    if (keep.focus) again.focus()
  }
}

function draw() {
  if (!me.linked) {
    app.innerHTML = `<main class="zf is-out${embedded ? ' is-embedded' : ''}">
      ${embedded ? '' : top}
      ${hero(
        '在知乎看到一个好产品，点一下「收藏」。<br />刘看山会找出里面的产品，你选一个，他做成一堂市场课。',
        `<ol class="zf-how"><li>在知乎收藏</li><li>刘看山找出产品</li><li>你选一个，做成课</li></ol>
        <button class="zf-cta" type="button" data-link>用知乎账号登录</button>
`,
      )}
    </main>`
    return
  }
  const found = items.filter((i) => i.status === 'found')
  const started = items.filter((i) => i.status === 'started')
  const isReady = (i: Item) => !!i.jobId && progress.get(i.jobId)?.status === 'ready'
  const ready = started.filter(isReady)
  const making = started.filter((i) => !isReady(i))
  const reading = items.filter((i) => i.status === 'analyzing')
  const off = items.filter((i) => i.status === 'skipped' || i.status === 'failed')
  const empty = !items.length
  app.innerHTML = `<main class="zf${embedded ? ' is-embedded' : ''}">
    ${embedded ? '' : top}
    ${hero(
      '在知乎收藏好产品，刘看山把它们挑出来。你选一个，就能做成一堂出海课。',
      `<form class="zf-paste" data-paste>
        <input name="url" type="url" placeholder="粘贴一个知乎链接" required autocomplete="off" />
        <button type="submit">分析</button>
      </form>
      <p class="zf-meta">
        <button class="zf-text" type="button" data-check>${REFRESH}<span>检查新收藏</span></button>
        <span class="zf-dot" aria-hidden="true"></span>
        <span>${esc(me.user?.name ?? '知乎用户')}</span>
        <button class="zf-text is-soft" type="button" data-logout>退出</button>
      </p>
      ${me.expired ? '<p class="zf-warn">知乎授权已过期，<button class="zf-text" type="button" data-link>重新登录</button>后才能继续读取收藏。</p>' : ''}`,
    )}
    ${empty ? '<p class="zf-empty">还没有找到产品。去知乎收藏一个让你心动的产品吧。</p>' : ''}
    ${
      found.length
        ? `<section class="zf-sec is-found"><h2>收藏里的产品<span>${found.length}</span></h2><p class="zf-sec-sub">刘看山从你的收藏里挑出了这些产品。选一个，再选市场，就能做成一堂出海课。</p><ul class="zf-rows">${found.map((it) => foundRow(it, items.indexOf(it))).join('')}</ul></section>`
        : ''
    }
    ${section('课程已做好', ready.map(productRow))}
    ${section('正在制作', making.map(productRow))}
    ${section(
      '刘看山正在读',
      reading.map((it) => `<li class="zf-row is-wait"><div class="zf-row-main">${source(it)}</div><div class="zf-row-act"><span class="zf-dots" aria-label="正在读"><i></i><i></i><i></i></span></div></li>`),
    )}
    ${
      favorites === null
        ? '<p class="zf-empty">正在读取以前的收藏…</p>'
        : section(
            '以前的收藏',
            favorites.map(
              (f, i) =>
                `<li class="zf-row is-old"><div class="zf-row-main">${source({ url: f.url, title: f.title || f.text.slice(0, 40) || f.url })}</div><div class="zf-row-act"><button class="zf-text" type="button" data-old="${i}">分析</button></div></li>`,
            ),
            'is-old',
          )
    }
    ${
      off.length
        ? `<details class="zf-off"><summary>没有找到产品的收藏<span>${off.length}</span></summary><ul class="zf-rows">${off
            .map((it) => `<li class="zf-row is-off"><div class="zf-row-main">${source(it)}<p class="zf-why">${it.status === 'failed' ? '没读成功，可以再试一次' : '这条收藏里没有具体的产品'}</p></div></li>`)
            .join('')}</ul></details>`
        : ''
    }
  </main>`
}

async function loadItems() {
  const r = await fetch('/api/bookmarks')
  if (r.status === 401) {
    me = { ...me, linked: false }
    return
  }
  const j = (await r.json()) as { items: Item[]; expired: boolean }
  items = j.items
  me = { ...me, expired: j.expired }
}

async function loadFavorites() {
  const r = await fetch('/api/bookmarks/favorites')
  favorites = r.ok ? ((await r.json()) as { favorites: Favorite[] }).favorites : []
}

/** cours en fabrication : on suit leur avancée toutes les 4 s */
async function pollJobs() {
  const jobs = items.filter((i) => i.jobId && progress.get(i.jobId)?.status !== 'ready' && progress.get(i.jobId)?.status !== 'failed')
  for (const it of jobs) {
    const p = await getProduction(it.jobId!)
    if (p === 'gone') progress.set(it.jobId!, { progress: 0, status: 'failed' })
    else if (p) progress.set(it.jobId!, { progress: p.progress, status: p.status })
  }
  if (jobs.length) render()
}

async function analyze(f: Favorite) {
  note = '刘看山正在读这条内容…'
  render()
  const r = await post('/api/bookmarks/analyze', f)
  const j = (await r.json().catch(() => ({}))) as { item?: Item; error?: string }
  note = j.item ? (j.item.status === 'skipped' ? '这条内容里没有具体的产品。' : j.item.status === 'found' ? '找到一个产品，已放进「收藏里的产品」。' : '') : (j.error ?? '出错了，请再试一次。')
  await Promise.all([loadItems(), loadFavorites()])
  render()
}

/** la personne a choisi ce produit : le serveur lance son cours (POST /api/bookmarks/start) */
async function startOne(i: number) {
  const it = items[i]
  if (!it) return
  const market = app.querySelector<HTMLSelectElement>(`[data-mkt="${i}"]`)?.value ?? it.market
  note = `正在为「${it.product ?? ''}」准备出海课…`
  render()
  const r = await post('/api/bookmarks/start', { url: it.url, market })
  const j = (await r.json().catch(() => ({}))) as { item?: Item; error?: string }
  note = j.item ? '课程开始制作了，做好后可以在「课程已做好」里打开。' : (j.error ?? '出错了，请再试一次。')
  await loadItems()
  render()
  void pollJobs()
}

/** ouvre le studio sur le cours de ce favori (le studio retrouve la fabrication par marché + nom) */
function openLesson(jobId: string) {
  const it = items.find((i) => i.jobId === jobId)
  if (!it?.market || !it.company) return
  saveDraft({ name: it.company, url: null, city: null, about: '', logo: null, docs: [], analysisId: null, companyId: null, markets: [it.market] })
  try {
    localStorage.setItem(productionKey(it.market, it.company), jobId)
  } catch {
    // stockage bloqué : le studio relancera la fabrication (le serveur la retrouve)
  }
  location.href = `/studio.html?m=${encodeURIComponent(it.market)}`
}

/** dessine la page des favoris dans `host` ; `embedded` : compartiment du studio */
export function mountFavorites(host: HTMLElement, opts: { embedded?: boolean } = {}) {
  // version publique : « 收藏 → 出海课 » est réservé au jury
  void getAccess().then((a) => {
    if (isLocked(a)) lockPage(host, '知乎收藏 → 出海课', '把你在知乎收藏的好产品，直接做成一堂出海课。这是评委版功能，可以先看完整演示案例。')
    else mountOpen(host, opts)
  })
}

function mountOpen(host: HTMLElement, opts: { embedded?: boolean } = {}) {
  app = host
  embedded = !!opts.embedded
  app.addEventListener('click', async (e) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-link],[data-logout],[data-check],[data-old],[data-open],[data-back],[data-start]')
    if (!el) return
    if (el.hasAttribute('data-back')) {
      // on revient d'où l'on vient (souvent le studio) ; sinon l'accueil
      if (document.referrer.startsWith(location.origin) && history.length > 1) {
        e.preventDefault()
        history.back()
      }
      return
    }
    if (el.hasAttribute('data-link')) return goLinkZhihu(location.pathname + location.search + location.hash)
    if (el.hasAttribute('data-logout')) {
      await zhihuLogout()
      me = { linked: false, mock: me.mock, user: null, expired: false }
      return render()
    }
    if (el.hasAttribute('data-open')) return openLesson(el.dataset.open!)
    if (el.hasAttribute('data-start')) return startOne(Number(el.dataset.start))
    if (el.hasAttribute('data-old')) return analyze(favorites![Number(el.dataset.old)]!)
    if (el.hasAttribute('data-check')) {
      note = '正在检查你的知乎收藏…'
      render()
      const r = await post('/api/bookmarks/check')
      const j = (await r.json().catch(() => ({}))) as { items?: Item[]; error?: string }
      note = j.items ? (j.items.length ? `读了 ${j.items.length} 条新收藏，找到 ${j.items.filter((x) => x.status === 'found').length} 个产品。` : '没有新的收藏。在知乎上收藏一个产品，再来检查。') : (j.error ?? '出错了。')
      await loadItems()
      render()
    }
  })

  app.addEventListener('submit', (e) => {
    const form = (e.target as HTMLElement).closest<HTMLFormElement>('[data-paste]')
    if (!form) return
    e.preventDefault()
    const url = String(new FormData(form).get('url') ?? '').trim()
    if (!/^https?:\/\/([\w-]+\.)*zhihu\.com\//.test(url)) {
      note = '请粘贴知乎的链接（zhihu.com）。'
      return render()
    }
    void analyze({ url, title: '', text: '' })
  })

  async function start() {
    const back = zhihuReturn()
    me = await zhihuMe()
    if (back === 'error') note = '知乎授权没有完成，可以再试一次。'
    render()
    if (!me.linked) return
    await loadItems()
    render()
    await loadFavorites()
    render()
    void pollJobs()
    window.setInterval(() => void pollJobs(), 4000)
    // le serveur peut trouver de nouveaux favoris tout seul : on rafraîchit la liste de temps en temps
    window.setInterval(() => void loadItems().then(render), 60_000)
  }

  void start()
}

