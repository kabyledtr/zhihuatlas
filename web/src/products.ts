// Les articles du site : choisir ceux à analyser (page « 这是你的企业吗 ? » et « 企业档案 »), et
// afficher la fiche détaillée d'un article analysé (matière, fabrication, dimensions…).

import './products.css'
import { nopic } from './nopic'
import type { ProductAnalysis, ProductItem } from '../../shared/types'
import { getCatalog } from './analyze'

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
const CUR: Record<string, string> = { CNY: '¥', USD: '$', EUR: '€', GBP: '£', HKD: 'HK$', JPY: '¥' }
export const priceText = (p: { price: number | null; currency: string | null }) =>
  p.price ? `${(p.currency && CUR[p.currency]) ?? (p.currency ? `${p.currency} ` : '')}${p.price >= 100 ? Math.round(p.price).toLocaleString('zh-CN') : p.price}` : ''
const keyOf = (p: { url: string | null; name: string }) => (p.url ?? `name:${p.name}`).replace(/\/$/, '')

/* ---------- import : liens collés, tableau copié d'Excel, fichier CSV ---------- */

const SYM: [RegExp, string][] = [[/¥|￥|元|RMB|CNY/i, 'CNY'], [/US\$|USD|\$/i, 'USD'], [/€|EUR/i, 'EUR'], [/£|GBP/i, 'GBP'], [/HK\$|HKD/i, 'HKD']]
const HEADER = /^(名称|商品|产品|品名|价格|售价|链接|网址|描述|说明|name|title|product|price|url|link|description)s?$/i

/** découpe une ligne CSV (guillemets compris), ou une ligne copiée d'Excel (tabulations) */
function cells(line: string): string[] {
  if (line.includes('\t')) return line.split('\t').map((c) => c.trim())
  const out: string[] = []
  let cur = ''
  let quoted = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (ch === '"') {
      if (quoted && line[i + 1] === '"') (cur += '"'), i++
      else quoted = !quoted
    } else if (!quoted && (ch === ',' || ch === ';' || ch === '，')) out.push(cur.trim()), (cur = '')
    else cur += ch
  }
  out.push(cur.trim())
  return out
}

/** le nom lisible d'un produit à partir de son adresse (…/products/merino-wool-runner → merino wool runner) */
function nameFromUrl(u: string): string {
  try {
    const seg = new URL(u).pathname.split('/').filter(Boolean).pop() ?? ''
    return decodeURIComponent(seg).replace(/\.(html?|php|aspx?)$/i, '').replace(/[-_+]+/g, ' ').trim() || new URL(u).hostname
  } catch {
    return u
  }
}

/** transforme ce que la personne a collé (ou le fichier) en articles */
export function parseImport(text: string): ProductItem[] {
  const out: ProductItem[] = []
  const seen = new Set<string>()
  for (const line of text.split(/\r?\n/)) {
    const cs = cells(line).filter(Boolean)
    if (!cs.length || cs.every((c) => HEADER.test(c))) continue
    let url: string | null = null
    let price: number | null = null
    let currency: string | null = null
    const texts: string[] = []
    for (const c of cs) {
      const link = c.match(/https?:\/\/[^\s"'<>，,]+/)
      if (link && !url) {
        url = link[0]
        const rest = c.replace(link[0], '').trim()
        if (rest) texts.push(rest)
        continue
      }
      const num = c.replace(/[\s,]/g, '').match(/^(?:[^\d.]{0,4})(\d+(?:\.\d+)?)(?:[^\d.]{0,4})$/)
      if (num && price === null && Number(num[1]) > 0) {
        price = Number(num[1])
        currency = SYM.find(([re]) => re.test(c))?.[1] ?? null
        continue
      }
      texts.push(c)
    }
    const name = (texts.find((t) => t.length <= 80) ?? (url ? nameFromUrl(url) : '')).slice(0, 100)
    if (!name) continue
    const note = texts.filter((t) => t !== name).sort((a, b) => b.length - a.length)[0]
    const k = keyOf({ url, name })
    if (seen.has(k)) continue
    seen.add(k)
    out.push({ name, url, price, currency, image: null, ...(note ? { note } : {}) })
  }
  return out
}

export interface Picker {
  /** les articles cochés */
  selected: () => ProductItem[]
  /** signale un choix qui empêche de continuer (le personnage le dit, ou le compteur tremble) */
  warn?: (text: string) => void
  /** résolue quand le catalogue est là et les premières photos prêtes (pour tout afficher d'un coup) */
  ready?: Promise<void>
}

/**
 * Le catalogue du site, en grille de cartes à cocher, avec une recherche.
 * `exclude` : articles déjà analysés (affichés comme tels, non cochables).
 */
export function mountProductPicker(host: HTMLElement, companyId: string, opts: { exclude?: { url: string | null; name: string }[]; max?: number; onChange?: (n: number) => void } = {}): Picker {
  const max = opts.max ?? 12
  const done = new Set((opts.exclude ?? []).map(keyOf))
  const chosen = new Map<string, ProductItem>()
  let items: ProductItem[] = []
  host.classList.add('pp')
  host.innerHTML = `
    <div class="pp-bar">
      <input class="pp-search" type="search" placeholder="搜索商品…" />
      <span class="pp-count"></span>
    </div>
    <div class="pp-grid"><p class="pp-note"><span class="pp-spin"></span>正在读取官网上的全部商品…</p></div>
    <button type="button" class="pp-imp-open">没找到想要的？导入商品清单</button>
    <div class="pp-imp" hidden>
      <textarea rows="4" placeholder="每行一件商品：粘贴商品链接，或从 Excel 直接复制「名称 · 价格 · 链接」几列"></textarea>
      <div class="pp-imp-bar">
        <label class="pp-file">上传 CSV 文件<input type="file" accept=".csv,.tsv,.txt,text/csv,text/plain" hidden /></label>
        <span class="pp-imp-msg"></span>
        <button type="button" class="pp-imp-go">导入</button>
      </div>
    </div>`
  const grid = host.querySelector<HTMLElement>('.pp-grid')!
  const search = host.querySelector<HTMLInputElement>('.pp-search')!
  const count = host.querySelector<HTMLElement>('.pp-count')!

  const draw = () => {
    const q = search.value.trim().toLowerCase()
    const shown = items.filter((p) => !q || p.name.toLowerCase().includes(q)).slice(0, 120)
    count.textContent = `已选 ${chosen.size} / ${max} · 共 ${items.length} 款`
    grid.innerHTML = shown.length
      ? shown
          .map((p) => {
            const k = keyOf(p)
            const isDone = done.has(k)
            return `<button type="button" class="pp-card ${chosen.has(k) ? 'is-on' : ''} ${isDone ? 'is-done' : ''}" data-k="${esc(k)}" ${isDone ? 'disabled' : ''}>
              <span class="pp-img">${p.image ? `<img src="${esc(p.image)}" alt="" loading="lazy" draggable="false" referrerpolicy="no-referrer" />` : nopic()}</span>
              <b>${esc(p.name)}</b>
              <em>${isDone ? '已分析' : priceText(p) || '&nbsp;'}</em>
              <i class="pp-check" aria-hidden="true"></i>
            </button>`
          })
          .join('')
      : `<p class="pp-note">${items.length ? '没有找到这件商品。' : '官网上没有找到商品列表，可以在下面直接导入。'}</p>`
    grid.querySelectorAll('img').forEach((img) => (img.onerror = () => img.remove()))
    opts.onChange?.(chosen.size)
  }

  // --- import ---
  const impOpen = host.querySelector<HTMLButtonElement>('.pp-imp-open')!
  const imp = host.querySelector<HTMLElement>('.pp-imp')!
  const area = imp.querySelector('textarea')!
  const msg = imp.querySelector<HTMLElement>('.pp-imp-msg')!
  const showImport = () => {
    imp.hidden = false
    impOpen.hidden = true
  }
  impOpen.addEventListener('click', () => {
    showImport()
    area.focus()
  })
  const take = (text: string) => {
    const got = parseImport(text).filter((p) => !done.has(keyOf(p)))
    if (!got.length) {
      msg.textContent = '没有读到商品，每行写一件试试。'
      msg.classList.add('is-err')
      return
    }
    const fresh = got.filter((p) => !items.some((x) => keyOf(x) === keyOf(p)))
    items = [...fresh, ...items]
    let picked = 0
    for (const p of got) {
      const k = keyOf(p)
      if (chosen.size >= max) break
      if (!chosen.has(k)) chosen.set(k, items.find((x) => keyOf(x) === k)!), picked++
    }
    search.value = ''
    draw()
    area.value = ''
    msg.classList.remove('is-err')
    msg.textContent = `已导入 ${got.length} 件${picked ? `，勾选了 ${picked} 件` : ''}${got.length > picked && chosen.size >= max ? `（最多 ${max} 件）` : ''}`
    grid.scrollTop = 0
  }
  imp.querySelector('.pp-imp-go')!.addEventListener('click', () => take(area.value))
  imp.querySelector<HTMLInputElement>('input[type=file]')!.addEventListener('change', async (e) => {
    const f = (e.target as HTMLInputElement).files?.[0]
    if (!f) return
    if (f.size > 2_000_000) {
      msg.textContent = '文件太大了（最多 2 MB）。'
      msg.classList.add('is-err')
      return
    }
    take(await f.text())
    ;(e.target as HTMLInputElement).value = ''
  })

  getCatalog(companyId)
    .then((c) => {
      items = [...items, ...c.items.filter((p) => !items.some((x) => keyOf(x) === keyOf(p)))]
      draw()
      if (!c.items.length) showImport()
    })
    .catch(() => {
      grid.innerHTML = '<p class="pp-note">暂时读不到官网的商品，可以在下面直接导入商品清单。</p>'
      showImport()
    })

  search.addEventListener('input', draw)
  grid.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('.pp-card')
    if (!b || b.disabled) return
    const k = b.dataset.k!
    if (chosen.has(k)) chosen.delete(k)
    else if (chosen.size < max) chosen.set(k, items.find((p) => keyOf(p) === k)!)
    else {
      count.classList.remove('is-max')
      void count.offsetWidth
      count.classList.add('is-max')
      return
    }
    b.classList.toggle('is-on', chosen.has(k))
    count.textContent = `已选 ${chosen.size} / ${max} · 共 ${items.length} 款`
    opts.onChange?.(chosen.size)
  })
  return { selected: () => [...chosen.values()] }
}

/** la fiche détaillée d'un article analysé */
export function productDetailHtml(pa: ProductAnalysis): string {
  const head = `
    <div class="pd-head">
      <span class="pd-img">${pa.image ? `<img src="${esc(pa.image)}" alt="" loading="lazy" draggable="false" referrerpolicy="no-referrer" />` : nopic()}</span>
      <div>
        <b>${esc(pa.detail?.name ?? pa.name)}</b>
        <small>${[pa.detail?.category, priceText(pa)].filter(Boolean).map((x) => esc(String(x))).join(' · ')}</small>
        ${pa.url ? `<a href="${esc(pa.url)}" target="_blank" rel="noopener noreferrer">查看官网页面</a>` : ''}
      </div>
    </div>`
  if (pa.status === 'pending' || pa.status === 'running')
    return `${head}<p class="pd-wait"><span class="pp-spin"></span>${pa.status === 'running' ? '刘看山正在仔细阅读这件商品…' : '排队中…'}</p>`
  if (pa.status === 'failed' || !pa.detail) return `${head}<p class="pd-wait is-err">没能读取这件商品：${esc(pa.error ?? '页面没有响应')}</p>`
  const d = pa.detail
  const row = (label: string, v: string | null | string[]) => {
    const t = Array.isArray(v) ? v.join('、') : v
    return t ? `<div><dt>${label}</dt><dd>${esc(t)}</dd></div>` : ''
  }
  const bullets = (title: string, xs: string[]) => (xs.length ? `<div class="pd-list"><h4>${title}</h4><ul>${xs.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>` : '')
  const facts = [
    row('材质', d.materials),
    row('工艺', d.manufacturing),
    row('产地', d.origin),
    row('尺寸', d.dimensions),
    row('重量', d.weight),
    row('容量 / 功率', d.capacity),
    row('颜色', d.colors),
    row('尺码 / 规格', d.sizes),
    row('保养', d.care),
    row('认证', d.certifications),
    ...d.specs.map((s) => row(s.label, s.value)),
  ].join('')
  return `${head}
    ${d.summary ? `<p class="pd-sum">${esc(d.summary)}</p>` : ''}
    ${facts ? `<dl class="pd-facts">${facts}</dl>` : pa.engine === 'import' ? '' : '<p class="pd-wait">官网页面上没有写具体的材质和尺寸。</p>'}
    <div class="pd-lists">
      ${bullets('卖点', d.sellingPoints)}
      ${bullets('功能与设计', d.features)}
      ${bullets('使用场景', d.useCases)}
      ${bullets('出海前要核查', d.exportNotes)}
    </div>
    ${pa.engine === 'import' ? `<p class="pd-engine">${d.category === '软件 / 订阅方案' ? '来自官网的价格页面。' : '来自你导入的商品清单。'}</p>` : ''}
    ${pa.engine === 'page' ? '<p class="pd-engine">基础分析（直接读取官网页面）。配置 AI 后会给出更完整的档案。</p>' : ''}`
}
