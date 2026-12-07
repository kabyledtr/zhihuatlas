// Lien démo pour le jury : studio.html?demo=beneunder.
// Le serveur garde un cas déjà calculé (GET /api/demo/:slug : 蕉下 Beneunder → États-Unis, cours et 上架文案 prêts).
// prepareDemo() range ce cas dans l'onglet comme si l'entreprise venait de passer par la carte, AVANT que le studio
// ne démarre : le studio s'ouvre directement sur le vrai cours, et le 上架文案 sur le kit, sans rien fabriquer.
// La visite guidée (bouton « 演示导览 ») est celle de 刘看山 (guide.ts) ; showClaim() montre la phrase « UPF100+ ».

import './demo.css'
import { saveDraft } from './journey'
import { productionKey } from './production'

export interface Demo {
  slug: string
  title: string
  company: string
  market: string
  analysisId: string
  lessonJobId: string
  listingId: string
}

const KEY = 'studio-demo'

/** le cas de démo de cet onglet (après prepareDemo) */
export function currentDemo(): Demo | null {
  try {
    return JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as Demo | null
  } catch {
    return null
  }
}

/** ?demo=<slug> : charge le cas et le range dans l'onglet ; sans ?demo=, rend le cas déjà rangé (ou null) */
export async function prepareDemo(): Promise<Demo | null> {
  const slug = new URLSearchParams(location.search).get('demo')
  if (!slug) return currentDemo()
  const known = currentDemo()
  if (known?.slug === slug) return known
  let d: Demo
  try {
    const r = await fetch(`/api/demo/${encodeURIComponent(slug)}`, { signal: AbortSignal.timeout(8000) })
    if (!r.ok) return null
    d = (await r.json()) as Demo
  } catch {
    return null
  }
  saveDraft({ name: d.company, url: null, city: null, about: '', logo: null, docs: [], analysisId: d.analysisId, companyId: d.analysisId, markets: [d.market] }, { tabOnly: true })
  try {
    sessionStorage.setItem(KEY, JSON.stringify(d))
    sessionStorage.setItem(productionKey(d.market, d.company, d.analysisId), d.lessonJobId)
    sessionStorage.removeItem('studio-test') // le mode test (sans cours) ne doit pas cacher le vrai cours
    // le 上架文案 retrouve son kit par marché + fiche : il s'affiche tout de suite, sans clic sur « 生成 »
    localStorage.setItem(`listing:${d.market}:${d.analysisId}`, d.listingId)
  } catch {
    // stockage bloqué : le studio fera sans
  }
  // le marché de la démo, même si l'adresse n'en donne pas
  const u = new URL(location.href)
  if (u.searchParams.get('m') !== d.market) {
    u.searchParams.set('m', d.market)
    history.replaceState(null, '', u)
  }
  return d
}

/* ---------- pour la visite de 刘看山 (guide.ts), étape « 上架文案 » ---------- */

/** la phrase « UPF100+ » du 上架文案 (celle qui a un risque, sinon la première), mise en avant */
// le kit peut se redessiner après son chargement : on garde la phrase en avant pendant ~15 s (tant qu'on est sur l'étape)
let spotRun = 0
export function showClaim() {
  const run = ++spotRun
  let scrolled = false
  const tick = (n: number) => {
    if (run !== spotRun || location.hash !== '#listing' || n > 50) return
    // le 上架文案 s'ouvre en « 预览效果 » : on passe à « 逐句看依据 », où chaque phrase montre sa source
    if (!document.querySelector('.ls-claim')) document.querySelector<HTMLElement>('.ls-view [data-view="proof"]')?.click()
    const all = [...document.querySelectorAll<HTMLElement>('.ls-claim')].filter((x) => /UPF\s*\d+/i.test(x.textContent ?? ''))
    const el = all.find((x) => /is-(warn|block)/.test(x.className)) ?? all[0]
    if (el && !el.classList.contains('demo-spot')) {
      document.querySelectorAll('.demo-spot').forEach((x) => x.classList.remove('demo-spot'))
      el.classList.add('demo-spot')
      if (!scrolled) el.scrollIntoView({ behavior: 'smooth', block: 'center' })
      scrolled = true
    }
    window.setTimeout(() => tick(n + 1), 300)
  }
  tick(0)
}
