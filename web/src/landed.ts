// Carte « 到岸成本 » (评委版功能), ouverte depuis la dalle « 税务与关税 » du 合规清单 (comply-game.ts).
// Les concurrents font taper le taux de douane ; ici le serveur le trouve dans le tarif officiel :
//   GET /api/tools/:lessonJobId/landed (contrat de Flo, server/src/lib/landedCost.ts ; 20–40 s la 1re fois, puis gardé)
// L'entreprise ne tape que son prix de revient (et le transport si elle le connaît) ; le calcul se fait ici, en direct :
//   goods = 成本 × perCny · ship = 运费 × perCny · duty = rate% × (goods | goods + ship) · landed = goods + ship + duty
//   importVat = vat% × landed (à part, déductible) · marketNet = médiane / (1 + vat%) (US : médiane)
// Chaque chiffre porte sa source cliquable. Les frais Amazon FBA (grille officielle UK/DE/FR) s'ajoutent après l'arrivée :
// si la fiche n'a pas le poids ou les dimensions, deux petits champs et GET /api/tools/fba?market&weight&dims&kind.

import './landed.css'

export interface Src {
  title: string
  url: string
}
export interface Landed {
  market: string
  place: string
  product: string
  hs: { code: string; nameZh: string; why: string }
  line: { code: string; description: string; rateText: string; rate: number | null; source: Src; why: string } | null
  extra: { text: string; url: string }[]
  lookup: Src | null
  dutyBase: 'goods' | 'goods+freight'
  vat: { rate: number | null; name: string; note: string; source: Src } | null
  market_price: { currency: string; n: number; p25: number; median: number; p75: number } | null
  fx: { at: string; currency: string; perCny: number; source: Src } | null
  weight: string | null
  dimensions: string | null
  checkedAt: string
  /** frais Amazon FBA par pièce (grille officielle gb/de/fr, commit e6ca24b de Flo) ; null ailleurs */
  fba?: Fba | null
  /** us / in : la page officielle d'Amazon (pas de grille publique) */
  fbaLookup?: Src | null
}
export interface Fba {
  currency: string
  source: Src
  checkedAt: string
  surchargePct: number
  peak: { from: string; to: string } | null
  estimate: { tier: string; tierZh: string; unitG: number; dimG: number | null; shipG: number; weightRule: string; fee: number; feeWithSurcharge: number } | null
  missing: string[]
  note?: string
}

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
export const SYM: Record<string, string> = { USD: '$', GBP: '£', EUR: '€', INR: '₹', JPY: '¥' }
const link = (s: Src | null | undefined, label?: string) => (s ? `<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(label ?? s.title)}</a>` : '')
const hsFmt = (c: string) => c.replace(/^(\d{4})(\d{2})(\d*)$/, (_, a, b, r) => `${a}.${b}${r ? `.${r}` : ''}`)

/** une seule réponse par cours (le serveur la garde aussi) */
const cache = new Map<string, Promise<Landed | 'locked' | null>>()
export function loadLanded(job: string) {
  let p = cache.get(job)
  if (!p) {
    p = fetch(`/api/tools/${encodeURIComponent(job)}/landed`, { signal: AbortSignal.timeout(90000) })
      .then(async (r) => (r.ok ? ((await r.json()) as Landed) : r.status === 403 ? ('locked' as const) : null))
      .catch(() => null)
    // un échec n'est pas gardé : on pourra réessayer
    p.then((x) => x === null && cache.delete(job))
    cache.set(job, p)
  }
  return p
}

let box: HTMLDivElement | null = null
function close() {
  if (!box) return
  const b = box
  box = null
  b.classList.add('is-out')
  window.setTimeout(() => b.remove(), 200)
  document.removeEventListener('keydown', onKey)
}
const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close()

export function openLanded(job: string | null, place: string) {
  close()
  const b = document.createElement('div')
  box = b
  b.className = 'ld'
  b.innerHTML = `
    <div class="ld-card" role="dialog" aria-modal="true" aria-label="到岸成本">
      <header class="ld-h">
        <div><p class="ld-k">税务与关税 · <mark>评委版功能</mark></p><h3>到岸成本：一件货到${esc(place)}要多少钱</h3></div>
        <button type="button" class="ld-x" aria-label="关闭">×</button>
      </header>
      <div class="ld-body"><p class="ld-wait"><i></i><i></i><i></i>正在官方税则里查这件商品的 HS 编码和税率…第一次大约 20–40 秒</p></div>
    </div>`
  document.body.append(b)
  b.addEventListener('click', (e) => {
    if (e.target === b || (e.target as Element).closest('.ld-x')) close()
  })
  document.addEventListener('keydown', onKey)
  const body = b.querySelector<HTMLElement>('.ld-body')!
  if (!job) {
    body.innerHTML = `<p class="ld-err">这堂课还没有引擎数据，暂时算不了到岸成本。</p>`
    return
  }
  void loadLanded(job).then((d) => {
    if (box !== b) return
    if (d === 'locked') body.innerHTML = `<p class="ld-err">这是评委版功能。<a href="/studio.html?demo=beneunder">看完整演示案例 →</a></p>`
    else if (!d) body.innerHTML = `<p class="ld-err">这次没查到，稍后再试一次。</p>`
    else fill(body, d)
  })
}

function fill(body: HTMLElement, d: Landed) {
  const cur = d.fx?.currency ?? d.market_price?.currency ?? ''
  const sym = SYM[cur] ?? `${cur} `
  const money = (x: number) => `${x < 0 ? '−' : ''}${sym}${Math.abs(x).toFixed(2)}`
  const rate = d.line?.rate ?? null
  const vat = d.vat?.rate ?? null
  const check = /需核实|核实/.test(d.hs.why)
  const mp = d.market_price && d.market_price.currency === cur ? d.market_price : null

  body.innerHTML = `
    <section class="ld-sec">
      <p class="ld-l">商品</p>
      <p class="ld-prod">${esc(d.product)}${d.weight ? `<small>${esc(d.weight)}${d.dimensions ? ` · ${esc(d.dimensions)}` : ''}</small>` : ''}</p>
      <div class="ld-hs">
        <b>HS ${esc(hsFmt(d.hs.code))}</b><span>${esc(d.hs.nameZh)}</span>
      </div>
      <p class="ld-why${check ? ' is-check' : ''}">${check ? '<mark>需核实</mark>' : ''}${esc(d.hs.why)}</p>
    </section>

    <section class="ld-sec ld-facts">
      <div>
        <p class="ld-l">关税</p>
        ${
          d.line
            ? `<b>${esc(d.line.rateText)}</b><small>税号 ${esc(d.line.code)} · ${link(d.line.source)}</small>${rate == null ? '<small class="is-warn">不是单纯百分比，按原文计算，下面的合计不含关税</small>' : ''}`
            : `<b>—</b><small>${d.lookup ? `税率要到官方系统里查：${link(d.lookup)}` : '没查到这一项的税率'}</small>`
        }
        <small>${d.dutyBase === 'goods' ? '按货值计关税' : '按货值 + 运费计关税'}</small>
      </div>
      <div>
        <p class="ld-l">${esc(d.vat?.name ?? '增值税')}</p>
        <b>${vat != null ? `${vat}%` : '不计入'}</b>
        <small>${esc(d.vat?.note ?? '')}${d.vat ? ` · ${link(d.vat.source)}` : ''}</small>
      </div>
      <div>
        <p class="ld-l">汇率</p>
        <b>${d.fx ? `1 元 = ${d.fx.perCny.toFixed(4)} ${esc(cur)}` : '—'}</b>
        <small>${d.fx ? `${link(d.fx.source, '欧洲央行')} · ${esc(d.fx.at)}` : ''}</small>
      </div>
      <div>
        <p class="ld-l">当地在售价格</p>
        <b>${mp ? `中位 ${money(mp.median)}` : '—'}</b>
        <small>${mp ? `${money(mp.p25)} – ${money(mp.p75)} · 引擎 · ${mp.n} 个在售价格` : '引擎没有采到价格'}</small>
      </div>
    </section>
    ${d.extra.length ? `<ul class="ld-extra">${d.extra.map((x) => `<li>${esc(x.text)} <a href="${esc(x.url)}" target="_blank" rel="noopener">核对</a></li>`).join('')}</ul>` : ''}

    ${d.fba || d.fbaLookup ? `<section class="ld-sec ld-fba"><p class="ld-l">亚马逊 FBA 配送费</p><div class="ld-fba-in"></div></section>` : ''}

    <section class="ld-sec ld-calc">
      <label><span>出厂成本（元/件）<em>必填</em></span><input class="ld-cost" type="number" inputmode="decimal" min="0" step="0.1" placeholder="例如 45" /></label>
      <label><span>头程运费（元/件）<em>到海外仓，知道就填</em></span><input class="ld-ship" type="number" inputmode="decimal" min="0" step="0.1" placeholder="待填" /></label>
    </section>
    <div class="ld-out" aria-live="polite"><p class="ld-hint">填上出厂成本，马上算出每件到岸要多少钱、按当地价格卖还剩多少。</p></div>
    <p class="ld-foot">平台佣金、退货、广告费、仓储费未计入${d.extra.length ? '；对中国产品的加征关税也未计入' : ''}。税则核对于 ${esc(d.checkedAt)}，仅供参考，报关前请和报关行确认。</p>`

  // FBA : la grille officielle (montant connu), deux champs pour la calculer, ou un montant à taper (us / in)
  let fbaFee: number | null = null
  const fbaBox = body.querySelector<HTMLElement>('.ld-fba-in')
  const showFba = (f: Fba) => {
    if (!fbaBox) return
    const e = f.estimate
    const fsym = SYM[f.currency] ?? `${f.currency} `
    if (e) {
      fbaFee = f.currency === cur ? e.feeWithSurcharge : null
      fbaBox.innerHTML = `<b>${fsym}${e.feeWithSurcharge.toFixed(2)} / 件</b>
        <small>${esc(e.tierZh)} · 计费重量 ${e.shipG} g · ${esc(e.weightRule)}${f.peak ? ` · 旺季费率（${esc(f.peak.from)}–${esc(f.peak.to)}）` : ''} · 含燃油附加费 ${f.surchargePct}% · ${link(f.source)}</small>`
    } else {
      fbaFee = null
      fbaBox.innerHTML = `<small>商品资料里缺${esc(f.missing.join('、') || '重量和尺寸')}，填上就按亚马逊官方费率表算：</small>
        <div class="ld-fba-q">
          <input class="ld-w" placeholder="重量，如 850g" value="${esc(d.weight ?? '')}" />
          <input class="ld-d" placeholder="尺寸，如 40x30x8cm" value="${esc(d.dimensions ?? '')}" />
          <button type="button" class="ld-fba-go">算配送费</button>
        </div>${f.note ? `<small>${esc(f.note)}</small>` : ''}`
      fbaBox.querySelector('.ld-fba-go')!.addEventListener('click', () => {
        const q = new URLSearchParams({
          market: d.market.toLowerCase(),
          weight: fbaBox.querySelector<HTMLInputElement>('.ld-w')!.value.trim(),
          dims: fbaBox.querySelector<HTMLInputElement>('.ld-d')!.value.trim(),
          kind: d.product,
        })
        void fetch(`/api/tools/fba?${q}`, { signal: AbortSignal.timeout(15000) })
          .then((r) => (r.ok ? (r.json() as Promise<Fba>) : null))
          .catch(() => null)
          .then((x) => {
            if (x) showFba(x)
            calc()
          })
      })
    }
  }
  if (d.fba) showFba(d.fba)
  else if (d.fbaLookup && fbaBox) {
    fbaBox.innerHTML = `<small>${esc(d.place)}没有公开的费率表，到亚马逊官方页面查：${link(d.fbaLookup)}</small>
      <label class="ld-fba-own"><span>配送费（${esc(cur)}/件）<em>查到就填</em></span><input class="ld-fbain" type="number" inputmode="decimal" min="0" step="0.01" placeholder="待填" /></label>`
    fbaBox.querySelector('.ld-fbain')!.addEventListener('input', (e) => {
      const v = parseFloat((e.target as HTMLInputElement).value)
      fbaFee = v >= 0 ? v : null
      calc()
    })
  }
  const amazon = !!(d.fba || d.fbaLookup)

  const cost = body.querySelector<HTMLInputElement>('.ld-cost')!
  const shipIn = body.querySelector<HTMLInputElement>('.ld-ship')!
  const out = body.querySelector<HTMLElement>('.ld-out')!
  const calc = () => {
    const c = parseFloat(cost.value)
    if (!(c > 0) || !d.fx) {
      out.innerHTML = `<p class="ld-hint">${d.fx ? '填上出厂成本，马上算出每件到岸要多少钱、按当地价格卖还剩多少。' : '没有汇率，暂时算不了。'}</p>`
      return
    }
    const s = parseFloat(shipIn.value)
    const hasShip = s >= 0 && shipIn.value.trim() !== ''
    const goods = c * d.fx.perCny
    const ship = hasShip ? s * d.fx.perCny : 0
    const duty = rate != null ? (rate / 100) * (d.dutyBase === 'goods' ? goods : goods + ship) : 0
    const landed = goods + ship + duty
    const importVat = vat != null ? (vat / 100) * landed : null
    const net = (p: number) => (vat != null ? p / (1 + vat / 100) : p)
    const fee = fbaFee ?? 0
    const left = mp ? net(mp.median) - landed - fee : null
    out.innerHTML = `
      <table class="ld-table">
        <tr><th>货值</th><td>${money(goods)}</td></tr>
        <tr><th>头程运费</th><td>${hasShip ? money(ship) : '<span class="ld-todo">待填</span>'}</td></tr>
        <tr><th>关税${rate != null ? ` ${rate}%` : ''}</th><td>${rate != null ? money(duty) : '按原文计算'}</td></tr>
        <tr class="is-sum"><th>到岸成本</th><td>${money(landed)}</td></tr>
        ${importVat != null ? `<tr class="is-aside"><th>进口增值税，可抵扣</th><td>${money(importVat)}</td></tr>` : ''}
        ${amazon ? `<tr><th>亚马逊 FBA 配送费</th><td>${fbaFee != null ? money(fbaFee) : '<span class="ld-todo">待填</span>'}</td></tr>` : ''}
      </table>
      ${
        mp && left != null
          ? `<p class="ld-verdict ${left > 0 ? 'is-ok' : 'is-bad'}"><span>${
              left > 0
                ? `按当地中位价 ${money(mp.median)} 卖，每件还剩约 <b>${money(left)}</b>`
                : `按当地中位价 ${money(mp.median)} 卖，<b>接不住</b>：每件差 ${money(-left)}`
            }</span><small>${vat != null ? `中位价去掉 ${vat}% 增值税后是 ${money(net(mp.median))}。` : ''}${amazon ? (fbaFee != null ? '已减去 FBA 配送费。' : 'FBA 配送费还没算进去。') : ''}价格区间 ${money(mp.p25)} 卖：${money(net(mp.p25) - landed - fee)}；${money(mp.p75)} 卖：${money(net(mp.p75) - landed - fee)}</small></p>`
          : ''
      }`
  }
  cost.addEventListener('input', calc)
  shipIn.addEventListener('input', calc)
  window.setTimeout(() => cost.focus({ preventScroll: true }), 60)
}
