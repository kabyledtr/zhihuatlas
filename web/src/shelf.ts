// Les articles du site en carrousel (page « 这是你的企业吗 ? ») : l'article du milieu en grand,
// ses voisins plus petits, les plus loin flous. Flèches, glisser du doigt, flèches du clavier.
// Un clic sur l'article du milieu le coche ; un clic sur un voisin l'amène au milieu.
// En dessous : combien sont cochés, une recherche, et l'import d'une liste (liens, Excel, CSV).

import './shelf.css'
import type { Catalog, Plan, ProductItem } from '../../shared/types'
import { getCatalog } from './analyze'
import { bigImage, cleanImage } from './cutout'
import { parseImport, priceText, type Picker } from './products'

/** un article choisi : feux d'artifice autour de lui et petit « ✓ » qui saute (rien si on préfère moins d'animations) */
function celebrate(el: HTMLElement | undefined) {
  if (!el || matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const r = el.getBoundingClientRect()
  const fw = document.createElement('div')
  fw.className = 'sh-fw'
  fw.style.left = `${r.left + r.width / 2}px`
  fw.style.top = `${r.top + r.height * 0.42}px`
  const colors = ['#1f4fd1', '#4d7cf0', '#ffb020', '#ff5a7a', '#22c08a', '#9a74ff']
  let html = ''
  // trois gerbes : une au centre, deux sur les côtés un peu après
  const bursts = [
    { x: 0, y: 0, d: 0, n: 18, r: Math.min(150, r.width * 0.75) },
    { x: -r.width * 0.42, y: -r.height * 0.22, d: 0.14, n: 12, r: 80 },
    { x: r.width * 0.42, y: -r.height * 0.3, d: 0.24, n: 12, r: 80 },
  ]
  for (const b of bursts)
    for (let i = 0; i < b.n; i++) {
      const a = (360 / b.n) * i + Math.random() * 12
      const c = colors[(i + Math.round(b.d * 10)) % colors.length]
      html += `<i style="--x:${b.x}px;--y:${b.y}px;--a:${a}deg;--r:${b.r * (0.7 + Math.random() * 0.4)}px;--d:${b.d}s;--c:${c}"></i>`
    }
  fw.innerHTML = `${html}<b>✓</b>`
  document.body.append(fw)
  window.setTimeout(() => fw.remove(), 1400)
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
/** écart au centre de chaque rang (en largeurs d'article) : les voisins se serrent vers les bords */
const X = [0, 1, 1.62, 2.12]
const keyOf = (p: { url: string | null; name: string }) => (p.url ?? `name:${p.name}`).replace(/\/$/, '')
const svg = (d: string, s = 22) =>
  `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`

/** une photo plus nette quand la boutique sait la redimensionner (Shopify) */
/* ---------- un seul article par modèle : les coloris deviennent une description ---------- */

const COLOR = new Set(
  (
    'black white grey gray red blue navy green pink purple violet orange yellow brown beige cream ivory khaki olive tan camel taupe ' +
    'burgundy bordeaux maroon wine sand stone slate charcoal silver gold rose coral mint teal turquoise aqua sky mist pearl onyx ' +
    'chocolate choc mocha coffee natural nude ecru oat oatmeal heather forest midnight night ink jet smoke ash fog cloud snow ' +
    'light dark medium pale deep bright classic classique soft washed multi multicolor heathered ' +
    'noir blanc gris rouge bleu vert jaune marron brun rose sable kaki chocolat perle nuit ciel clair fonce foncé ' +
    'schwarz weiss weiß blau rot grün negro blanco azul rojo verde nero bianco grigio'
  ).split(' '),
)
const ZH_COLOR = /(黑|白|灰|红|蓝|绿|粉|紫|橙|黄|棕|咖啡|米|卡其|银|金|藏青|酒红|墨绿|香槟|奶|杏)色?$/
/** tailles et capacités : « XL », « 500ml », « 128GB », « 20,000mAh »… (des versions du même produit) */
const SIZE = /^(xxs|xs|s|m|l|xl|xxl|xxxl|\d+xl|one ?size|taille unique|\d[\d.,]*\s?(ml|l|cl|oz|fl ?oz|g|kg|lb|cm|mm|m|in|inch|"|gb|tb|mah|w|v|pcs|pack|片|只|个|毫升|升|克|寸))$/i
const isColorWord = (w: string) => {
  const x = w.toLowerCase().replace(/[()（）,，/]/g, '')
  return COLOR.has(x) || SIZE.test(x)
}

/** « Relic Duffle Bag Pink White » → modèle « Relic Duffle Bag », coloris « Pink White » */
function splitColor(name: string): [string, string | null] {
  // « Wool Runner - Natural Grey (Light Grey Sole) »
  const dash = name.split(/\s[-–—|]\s/)
  if (dash.length > 1) {
    const tail = dash[dash.length - 1]
    if (tail.split(/\s+/).some(isColorWord) || ZH_COLOR.test(tail)) return [dash.slice(0, -1).join(' - ').trim(), tail.trim()]
  }
  const zh = name.match(/^(.*?)[\s（(]*([\u4e00-\u9fa5]{1,4}色)[)）]?$/)
  if (zh && zh[1].trim()) return [zh[1].trim(), zh[2]]
  // les mots de couleur, où qu'ils soient (« Pulse Orange Balaclava » → « Pulse Balaclava » + « Orange »)
  const words = name.split(/\s+/)
  const kept = words.filter((w) => !isColorWord(w))
  // il faut garder au moins deux mots pour le modèle
  if (kept.length < words.length && kept.length >= 2) return [kept.join(' '), words.filter(isColorWord).join(' ')]
  return [name, null]
}

const CURSYM: Record<string, string> = { CNY: '¥', USD: '$', EUR: '€', GBP: '£', HKD: 'HK$', JPY: '¥', KRW: '₩' }
/** « $14.99 », « €0 » : le prix d'une formule, sans arrondi */
const planPrice = (pl: Plan) =>
  pl.price === null ? pl.priceText : `${(pl.currency && CURSYM[pl.currency]) ?? (pl.currency ? `${pl.currency} ` : '')}${Number.isInteger(pl.price) ? pl.price : pl.price.toFixed(2)}`

/** « €0 – €19.50 per seat / month » : la fourchette des formules à prix */
const planRange = (pls: Plan[]) => {
  const priced = pls.filter((x) => x.price !== null)
  if (!priced.length) return '定制价格'
  const lo = priced.reduce((a, b) => (b.price! < a.price! ? b : a))
  const hi = priced.reduce((a, b) => (b.price! > a.price! ? b : a))
  const per = hi.period ?? lo.period
  return `${planPrice(lo)}${hi !== lo ? ` – ${planPrice(hi)}` : ''}${per ? ` ${per}` : ''}`
}

/** un article du carrousel : un produit (et ses coloris) ou une formule d'un logiciel */
type Item = ProductItem & { colors?: string[]; plans?: Plan[]; pricingText?: string }

function groupModels(items: ProductItem[]): Item[] {
  const byModel = new Map<string, Item>()
  const out: Item[] = []
  // « Anytime Ankle Sock - Blizzard (Blizzard Sole) » : quand plusieurs articles partagent le début
  // avant « - », c'est le même modèle, même si le coloris n'est pas un mot de couleur connu
  const dashCount = new Map<string, number>()
  const head = (n: string) => n.split(/\s[-–—|]\s/)[0]!.trim().toLowerCase()
  items.forEach((p) => /\s[-–—|]\s/.test(p.name) && dashCount.set(head(p.name), (dashCount.get(head(p.name)) ?? 0) + 1))
  for (const p of items) {
    let [model, color] = splitColor(p.name)
    if (!color && (dashCount.get(head(p.name)) ?? 0) >= 2) {
      const parts = p.name.split(/\s[-–—|]\s/)
      model = parts[0]!.trim()
      color = parts.slice(1).join(' - ').trim() || null
    }
    const k = model.toLowerCase()
    const g = byModel.get(k)
    if (!g) {
      const it: Item = { ...p, name: color ? model : p.name, colors: color ? [color] : [] }
      byModel.set(k, it)
      out.push(it)
      continue
    }
    if (color && !g.colors!.includes(color)) g.colors!.push(color)
    if (!g.image && p.image) g.image = p.image
    if (p.price && (!g.price || p.price < g.price)) Object.assign(g, { price: p.price, currency: p.currency })
  }
  // un seul coloris : ce n'est pas un groupe, on garde le nom complet
  return out.map((it) => {
    if (it.colors!.length !== 1) return it
    const orig = items.find((p) => keyOf(p) === keyOf(it))
    return { ...it, name: orig?.name ?? it.name, colors: [] }
  })
}

/** même page produit ? (sans https, www, paramètres ni / final) */
const samePage = (a: string, b: string) => {
  const norm = (u: string) => u.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/[?#].*$/, '').replace(/\/+$/, '')
  return !!a && !!b && norm(a) === norm(b)
}

/** `focusUrl` : le lien collé sur l'accueil ; si c'est la page d'un article du catalogue, le carrousel s'ouvre dessus et le coche */
export function mountShelf(host: HTMLElement, companyId: string, opts: { max?: number; focusUrl?: string | null; onLoaded?: (items: ProductItem[], catalog: Catalog) => void } = {}): Picker {
  const max = opts.max ?? 12
  let all: ProductItem[] = []
  let list: ProductItem[] = []
  let at = 0
  const chosen = new Map<string, ProductItem>()
  const nodes = new Map<string, HTMLElement>()

  host.classList.add('sh')
  host.innerHTML = `
    <div class="sh-stage" tabindex="0" aria-roledescription="carousel">
      <div class="sh-track"></div>
      <p class="sh-wait"><span class="pp-spin"></span>正在读取官网上的商品…</p>
      <p class="sh-none">官网上没有读到商品，可以在下面导入商品清单。</p>
      <button type="button" class="sh-arrow is-prev" aria-label="上一件">${svg('<path d="m15 5-7 7 7 7"/>')}</button>
      <button type="button" class="sh-arrow is-next" aria-label="下一件">${svg('<path d="m9 5 7 7-7 7"/>')}</button>
    </div>
    <div class="sh-info">
      <b class="sh-name"></b>
      <small class="sh-colors"></small>
      <em class="sh-price"></em>
    </div>
    <div class="sh-dots"></div>
    <div class="sh-tools">
      <span class="sh-count"></span>
      <button type="button" class="sh-all"></button>
      <label class="sh-search" hidden>
        ${svg('<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/>', 16)}
        <input type="search" placeholder="搜索商品名称" aria-label="搜索商品" />
      </label>
      <button type="button" class="sh-imp-open">导入商品清单</button>
    </div>
    <div class="sh-empty" hidden>
      <div class="sh-pet">
        <p class="sh-say" role="status"></p>
        <img src="/pet/worried.webp" alt="" draggable="false" />
      </div>
      <div class="sh-empty-box"></div>
    </div>
    <div class="pp-imp sh-imp" hidden>
      <div class="sh-imp-h">
        <b>导入商品清单</b>
        <span>每行一件商品。可以粘贴商品链接，也可以从 Excel 直接复制「名称 · 价格 · 链接」几列。</span>
      </div>
      <textarea rows="4" placeholder="https://你的网站.com/products/商品-1&#10;保温杯 500ml	¥129&#10;竹纤维毛巾	¥59"></textarea>
      <div class="pp-imp-bar">
        <label class="pp-file sh-file">上传 CSV 表格<input type="file" accept=".csv,.tsv,.txt,text/csv,text/plain" hidden /></label>
        <span class="pp-imp-msg"></span>
        <button type="button" class="pp-imp-go">导入</button>
      </div>
    </div>`

  const $ = <T extends HTMLElement>(s: string) => host.querySelector<T>(s)!
  const stage = $('.sh-stage')
  const track = $('.sh-track')
  const wait = $('.sh-wait')
  const nameEl = $('.sh-name')
  const priceEl = $('.sh-price')
  const dots = $('.sh-dots')
  const count = $('.sh-count')
  const searchBox = $('.sh-search')
  const search = searchBox.querySelector('input')!

  /** la photo d'un article ; s'il n'en a pas dans le catalogue, on la cherche sur sa page (une fois) */
  const looked = new Map<string, Promise<string | null>>()
  const photoOf = (p: ProductItem): Promise<string | null> => {
    if (p.image) return Promise.resolve(p.image)
    if (!p.url || !companyId) return Promise.resolve(null)
    let q = looked.get(p.url)
    if (!q) {
      q = fetch(`/api/companies/${encodeURIComponent(companyId)}/product-image?u=${encodeURIComponent(p.url)}`)
        .then((r) => (r.ok ? (r.json() as Promise<{ image: string | null }>) : { image: null }))
        .then((j) => {
          if (j.image) p.image = j.image
          return j.image
        })
        .catch(() => null)
      looked.set(p.url, q)
    }
    return q
  }

  const card = (p: ProductItem) => {
    const el = document.createElement('button')
    el.type = 'button'
    el.className = 'sh-item'
    el.innerHTML = `
      <span class="sh-img"><i class="sh-ph is-wait">${esc(p.name.slice(0, 1))}</i><img alt="" draggable="false" /></span>
      <i class="sh-check" aria-hidden="true">${svg('<path d="m5 12.5 4.5 4.5L19 7.5"/>', 14)}</i>`
    const img = el.querySelector('img')!
    const ph = el.querySelector<HTMLElement>('.sh-ph')!
    const show = (u: string) => {
      img.src = u
      img.classList.add('is-ready')
      ph.remove()
    }
    const noPhoto = () => {
      img.remove()
      ph.classList.remove('is-wait')
    }
    // la photo : nettoyée (fond retiré, recadrée) ; sinon l'originale ; sinon celle de la page du
    // produit ; sinon l'initiale du nom
    void photoOf(p).then((src) => {
      if (!src) return noPhoto()
      img.onerror = () => {
        img.onerror = noPhoto
        img.src = src
      }
      void cleanImage(bigImage(src)).then(show)
    })
    el.addEventListener('click', () => {
      const i = list.indexOf(p)
      if (i === at) toggle(p)
      else go(i)
    })
    return el
  }

  const draw = () => {
    wait.hidden = !!all.length || wait.dataset.done === '1'
    host.classList.toggle('is-ready', wait.dataset.done === '1')
    const p = list[at]
    // seuls l'article du milieu et deux voisins de chaque côté existent dans la page
    const keep = new Set<string>()
    for (let o = -3; o <= 3; o++) {
      const q = list[at + o]
      if (!q) continue
      const k = keyOf(q)
      keep.add(k)
      let el = nodes.get(k)
      if (!el) {
        el = card(q)
        el.style.setProperty('--x', String(o > 0 ? 2.8 : -2.8)) // arrive depuis le bord
        el.style.setProperty('--a', '4')
        nodes.set(k, el)
        track.append(el)
        void el.offsetWidth
      }
      el.style.setProperty('--x', String(Math.sign(o) * X[Math.abs(o)]))
      el.style.setProperty('--a', String(Math.abs(o)))
      el.classList.toggle('is-center', o === 0)
      el.classList.toggle('is-far', Math.abs(o) > 1)
      el.classList.toggle('is-on', chosen.has(k))
      el.tabIndex = o === 0 ? 0 : -1
      el.setAttribute('aria-label', `${q.name}${chosen.has(k) ? '（已选）' : ''}`)
    }
    for (const [k, el] of nodes)
      if (!keep.has(k)) {
        el.remove()
        nodes.delete(k)
      }
    nameEl.textContent = p?.name ?? ''
    const cs = (p as Item | undefined)?.colors ?? []
    const pls = (p as Item | undefined)?.plans
    // la photo est celle du coloris mis en avant par la boutique (le premier) ; les autres sont décrits
    // un logiciel : ses formules en une ligne (« Free €0 · Plus €9.50 · Enterprise 定制 »)
    $('.sh-colors').textContent = pls?.length ? `${pls.length} 种方案：${pls.map((x) => `${x.name} ${x.price === null ? '定制' : planPrice(x)}`).join(' · ')}` : cs.length > 1 ? `图为 ${cs[0]} · 共 ${cs.length} 个款式：${cs.slice(1, 6).join('、')}${cs.length > 6 ? ' 等' : ''}` : ''
    setEmpty(wait.dataset.done === '1' && !all.length)
    priceEl.textContent = pls?.length ? planRange(pls) : p ? priceText(p) : ''
    host.classList.toggle('is-empty', !list.length)
    $('.is-prev').hidden = at <= 0
    $('.is-next').hidden = at >= list.length - 1
    // des points tant qu'il y en a peu, sinon « 3 / 120 »
    dots.innerHTML =
      list.length <= 9
        ? list.map((_, i) => `<button type="button" class="${i === at ? 'is-on' : ''}" data-i="${i}" aria-label="第 ${i + 1} 件"></button>`).join('')
        : list.length
          ? `<span>${at + 1} / ${list.length}</span>`
          : ''
    // formules seulement : on parle de « 项 / 方案 » plutôt que d'articles
    const onlyPlans = false
    count.textContent = chosen.size ? `已选 ${chosen.size} / ${max} ${onlyPlans ? '项' : '件'}` : `点击${onlyPlans ? '方案' : '商品'}即可选择（最多 ${max} ${onlyPlans ? '项' : '件'}）`
    count.classList.toggle('is-some', chosen.size > 0)
    searchBox.hidden = all.length < 16
    // « 全选 » seulement quand tout tient dans la limite
    allBtn.hidden = !list.length || list.length > max
    allBtn.textContent = allChosen() ? '取消全选' : '全选'
  }

  const go = (i: number) => {
    at = Math.max(0, Math.min(list.length - 1, i))
    draw()
  }

  const toggle = (p: ProductItem) => {
    const k = keyOf(p)
    if (chosen.has(k)) chosen.delete(k)
    else if (chosen.size < max) {
      chosen.set(k, p)
      draw()
      celebrate(nodes.get(k))
      return
    } else {
      // déjà plein : petit message qui secoue, et l'article refuse en tremblant
      count.textContent = max === 1 ? '只能选 1 件商品，先点已选的那件取消' : `最多选 ${max} 件`
      count.classList.remove('is-max')
      void count.offsetWidth
      count.classList.add('is-max')
      const el = nodes.get(k)
      el?.classList.remove('is-no')
      void el?.offsetWidth
      el?.classList.add('is-no')
      return
    }
    draw()
  }

  // « 全选 » : coche les articles affichés (dans la limite) ; s'ils le sont déjà tous, décoche tout
  const allBtn = $<HTMLButtonElement>('.sh-all')
  const allChosen = () => list.length > 0 && list.slice(0, max).every((p) => chosen.has(keyOf(p)))
  allBtn.addEventListener('click', () => {
    if (allChosen()) chosen.clear()
    else for (const p of list) if (chosen.size < max) chosen.set(keyOf(p), p)
    draw()
  })

  const filter = () => {
    const q = search.value.trim().toLowerCase()
    const cur = list[at]
    list = q ? all.filter((p) => p.name.toLowerCase().includes(q)) : all
    at = Math.max(0, cur ? list.indexOf(cur) : 0)
    draw()
  }

  // --- flèches, clavier, glisser ---
  $('.is-prev').addEventListener('click', () => go(at - 1))
  $('.is-next').addEventListener('click', () => go(at + 1))
  dots.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-i]')
    if (b) go(Number(b.dataset.i))
  })
  stage.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') go(at - 1)
    else if (e.key === 'ArrowRight') go(at + 1)
    else if ((e.key === ' ' || e.key === 'Enter') && e.target === stage && list[at]) {
      e.preventDefault()
      toggle(list[at])
    }
  })
  // glisser (doigt ou souris) : les articles suivent, puis on s'arrête sur le plus proche
  let x0: number | null = null
  let dragged = 0
  const stepPx = () => (track.querySelector<HTMLElement>('.sh-item.is-center')?.offsetWidth ?? 300) * 1.05
  stage.addEventListener('pointerdown', (e) => {
    if ((e.target as HTMLElement).closest('.sh-arrow') || e.button > 0) return
    x0 = e.clientX
    dragged = 0
  })
  window.addEventListener('pointermove', (e) => {
    if (x0 === null) return
    dragged = e.clientX - x0
    if (Math.abs(dragged) > 6) {
      host.classList.add('is-dragging')
      // au bout de la liste, ça résiste
      const edge = (dragged > 0 && at === 0) || (dragged < 0 && at === list.length - 1)
      track.style.setProperty('--drag', `${edge ? dragged / 3 : dragged}px`)
    }
  })
  const release = () => {
    if (x0 === null) return
    x0 = null
    host.classList.remove('is-dragging')
    track.style.setProperty('--drag', '0px')
    const n = Math.round(-dragged / stepPx())
    if (n) go(at + n)
  }
  // deux doigts sur le trackpad : un geste = un article ; un geste très rapide et ample en fait
  // passer quelques-uns (jusqu'à 5). Un geste finit quand plus rien n'arrive pendant 220 ms
  // (l'élan du trackpad après le lâcher compte dans le même geste).
  let gAcc = 0
  let gPeak = 0
  let gSteps = 0
  let gTimer = 0
  stage.addEventListener(
    'wheel',
    (e) => {
      // un défilement surtout vertical reste pour la page
      if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return
      e.preventDefault()
      const dx = e.deltaMode === 1 ? e.deltaX * 16 : e.deltaX
      gAcc += dx
      gPeak = Math.max(gPeak, Math.abs(dx))
      window.clearTimeout(gTimer)
      gTimer = window.setTimeout(() => ((gAcc = 0), (gPeak = 0), (gSteps = 0)), 220)
      const dist = Math.abs(gAcc)
      // 1 article dès 30 px ; d'autres seulement si le geste est rapide (pointe > 60 px par évènement)
      const want = dist < 30 ? 0 : gPeak > 60 ? Math.min(5, 1 + Math.floor((dist - 30) / 600)) : 1
      if (want > gSteps) {
        go(at + Math.sign(gAcc) * (want - gSteps))
        gSteps = want
      }
    },
    { passive: false },
  )
  window.addEventListener('pointerup', release)
  window.addEventListener('pointercancel', release)
  // après un glissé, le clic qui suit ne coche rien
  stage.addEventListener(
    'click',
    (e) => {
      if (Math.abs(dragged) > 6) {
        e.stopPropagation()
        e.preventDefault()
        dragged = 0
      }
    },
    true,
  )
  search.addEventListener('input', filter)

  // --- import d'une liste ---
  const imp = $('.sh-imp')
  const area = imp.querySelector('textarea')!
  const msg = imp.querySelector<HTMLElement>('.pp-imp-msg')!
  // aucun article : le personnage inquiet, sa bulle, et l'import à côté de lui
  const empty = $('.sh-empty')
  const say = $('.sh-say')
  const pet = $('.sh-pet')
  const HELP = '官网上没找到商品…能帮我补上吗？把商品链接贴在旁边，每行一件，或者上传表格。'
  function setEmpty(on: boolean) {
    if (on === !empty.hidden) return
    empty.hidden = !on
    host.classList.toggle('is-none', on)
    // le personnage va dans la page elle-même, pour rester collé en bas à gauche de l'écran
    if (on) document.body.append(pet)
    else pet.remove()
    // l'import a besoin de place (et du clavier) : on laisse alors défiler la page
    if (on) document.documentElement.classList.remove('r-noscroll')
    if (on) {
      $('.sh-empty-box').append(imp)
      imp.hidden = false
      say.textContent = HELP
    } else host.append(imp)
  }
  /** un message : dans la bulle du personnage quand il est là, sinon sous la zone d'import */
  function notify(text: string, err: boolean) {
    if (!empty.hidden) {
      say.textContent = text
      say.classList.toggle('is-err', err)
      if (err) {
        say.classList.remove('shake')
        void say.offsetWidth
        say.classList.add('shake')
      }
      return
    }
    msg.textContent = text
    msg.classList.toggle('is-err', err)
  }
  const openImport = () => {
    imp.hidden = false
    $('.sh-imp-open').hidden = true
  }
  $('.sh-imp-open').addEventListener('click', () => {
    openImport()
    area.focus()
  })
  const take = (text: string) => {
    const got = parseImport(text)
    if (!got.length) return notify('我没读到商品…试试每行写一件，比如贴一个商品链接？', true)
    all = [...got.filter((p) => !all.some((x) => keyOf(x) === keyOf(p))), ...all]
    for (const p of got) if (chosen.size < max) chosen.set(keyOf(p), all.find((x) => keyOf(x) === keyOf(p))!)
    search.value = ''
    list = all
    at = 0
    draw()
    area.value = ''
    notify(`已导入并选择 ${got.length} 件`, false)
  }
  imp.querySelector('.pp-imp-go')!.addEventListener('click', () => take(area.value))
  imp.querySelector<HTMLInputElement>('input[type=file]')!.addEventListener('change', async (e) => {
    const input = e.target as HTMLInputElement
    const f = input.files?.[0]
    if (!f) return
    if (f.size > 2_000_000) notify('文件太大了（最多 2 MB）。', true)
    else take(await f.text())
    input.value = ''
  })

  // --- le catalogue du site ---
  draw()
  // lecture longue (> 10 s) : le script n'a pas trouvé les produits, l'IA du serveur va les chercher sur le web
  const slow = window.setTimeout(() => {
    if (wait.dataset.done !== '1') wait.innerHTML = '<span class="pp-spin"></span>官网上的商品不好读，AI 正在帮你找…'
  }, 10_000)
  const ready = (companyId ? getCatalog(companyId).finally(() => window.clearTimeout(slow)) : Promise.reject(new Error('pas de site')))
    .then(async (c) => {
      // les articles avec une photo d'abord
      const grouped = groupModels(c.items)
      // les formules d'abord (logiciel, abonnement), puis les articles avec une photo, puis les autres
      // un logiciel = un seul produit (son image, son nom), toutes ses formules rangées dedans
      const plans: Item[] = c.plans?.length
        ? [
            {
              name: c.offer?.name ?? '我们的产品',
              price: null,
              currency: null,
              url: null,
              image: c.offer?.cover ?? (companyId ? `/api/analyze/${encodeURIComponent(companyId)}/logo` : null),
              plans: c.plans,
              pricingText: c.offer?.pricingText ?? '',
            },
          ]
        : []
      const site = [...plans, ...grouped.filter((p) => p.image), ...grouped.filter((p) => !p.image)]
      all = [...all, ...site.filter((p) => !all.some((x) => keyOf(x) === keyOf(p)))]
      list = all
      // 5 articles ou moins : tous cochés d'avance ; plus : aucun (la personne choisit)
      if (site.length <= max) site.forEach((p) => chosen.set(keyOf(p), p))
      // le lien collé est celui d'un article : on s'ouvre dessus, déjà coché
      const focus = opts.focusUrl ? list.findIndex((p) => !!p.url && samePage(p.url, opts.focusUrl!)) : -1
      if (focus >= 0) {
        at = focus
        if (site.length > max) chosen.clear()
        chosen.set(keyOf(list[focus]), list[focus])
      }
      // les premières photos sont préparées (détourées) avant d'afficher la page : rien ne « saute »
      await Promise.race([
        Promise.all([...site.slice(0, 4), ...(focus >= 0 ? list.slice(Math.max(0, focus - 2), focus + 3) : [])].map((p) => photoOf(p).then((src) => src && cleanImage(bigImage(src))))),
        new Promise((r) => window.setTimeout(r, 6000)),
      ])
      wait.dataset.done = '1'
      draw()
      if (!all.length) openImport()
      opts.onLoaded?.(grouped, c)
    })
    .catch(() => {
      wait.dataset.done = '1'
      draw()
      openImport()
    })

  // les coloris partent avec l'article (l'analyse les décrit au lieu d'analyser chaque couleur)
  return {
    ready: ready.then(() => undefined),
    warn: (text: string) => {
      if (!empty.hidden) return notify(text, true)
      count.textContent = text
      count.classList.remove('is-max')
      void count.offsetWidth
      count.classList.add('is-max')
      window.setTimeout(() => draw(), 2600)
    },
    selected: () =>
      [...chosen.values()].map((p) => {
        const { colors, plans, pricingText, ...it } = p as Item
        // un logiciel part avec tout ce qu'on sait de ses formules (prix, période, phrase, toutes les
        // inclusions) et le texte complet de la page des tarifs : l'IA saura trier
        if (plans?.length)
          return {
            ...it,
            image: it.image?.startsWith('http') ? it.image : null,
            note: [
              `价格：${planRange(plans)}`,
              ...plans.map(
                (x) =>
                  `方案 ${x.name}（${x.price === null ? x.priceText : `${planPrice(x)}${x.period ? ` ${x.period}` : ''}`}）${x.description ? `：${x.description}` : ''}${x.features.length ? `；包含：${x.features.join('、')}` : ''}`,
              ),
              pricingText ? `价格页面原文：\n${pricingText}` : '',
            ]
              .filter(Boolean)
              .join('｜'),
          }
        return colors && colors.length > 1 ? { ...it, note: `现有款式：${colors.join('、')}` } : it
      }),
  }
}
