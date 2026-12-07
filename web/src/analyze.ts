// Point d'entrée unique de l'analyse côté page.
// - analyse d'un site : routes /api/analyze (contrat dans shared/types.ts, type Analysis) ;
// - dossier sans site (fichiers) : pas encore de route serveur, on confirme seulement à l'écran.

import type { Analysis, CompanyInfo, Catalog, CompanyProfile, CompanyProfileUpdate, ProductItem } from '../../shared/types'

export type AnalysisSource =
  | { kind: 'url'; url: string }
  | { kind: 'files'; files: File[] }
  | {
      kind: 'profile'
      name: string
      url: string | null
      /** ville de l'entreprise (Grande Baie) */
      city: string | null
      /** tout ce que la personne a écrit sur son entreprise (projet, prix, ventes…) */
      about: string
      logo: File | null
      files: File[]
    }

export interface AnalysisTexts {
  title: string
  detail: string
}

let toastEl: HTMLDivElement | null = null
let toastTimer = 0

/** Petit message de confirmation en bas de l'écran. */
export function toast({ title, detail }: AnalysisTexts) {
  if (!toastEl) {
    toastEl = document.createElement('div')
    toastEl.className = 'toast'
    toastEl.setAttribute('role', 'status')
    toastEl.setAttribute('aria-live', 'polite')
    document.body.append(toastEl)
  }
  toastEl.innerHTML = ''
  const t = document.createElement('strong')
  t.textContent = title
  const d = document.createElement('span')
  d.textContent = detail
  toastEl.append(t, d)
  toastEl.classList.remove('is-visible')
  void toastEl.offsetWidth
  toastEl.classList.add('is-visible')
  window.clearTimeout(toastTimer)
  toastTimer = window.setTimeout(() => toastEl?.classList.remove('is-visible'), 4200)
}

/** Lance l'analyse (lien ou fichiers) et affiche la confirmation (sauf si texts est null). */
export function startAnalysis(source: AnalysisSource, texts: AnalysisTexts | null) {
  // À faire quand server/ aura la route : envoyer `source` (le lien en JSON, ou les fichiers en
  // FormData), puis ouvrir la page de résultats.
  void source
  if (texts) toast(texts)
}

/** Normalise un lien tapé à la main : ajoute https:// si besoin ; renvoie null s'il n'est pas valable. */
export function normalizeUrl(raw: string): string | null {
  const value = raw.trim()
  if (!value) return null
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(value) ? value : `https://${value}`)
    if (!/^https?:$/.test(url.protocol) || !url.hostname.includes('.')) return null
    return url.href
  } catch {
    return null
  }
}

/* ---------- analyse d'un site (serveur) ---------- */

async function json<T>(res: Response): Promise<T> {
  if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error ?? `erreur ${res.status}`)
  return (await res.json()) as T
}

/** lecture rapide du site ; l'analyse de fond continue côté serveur */
export const createAnalysis = (url: string) =>
  fetch('/api/analyze', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ url }) }).then((r) =>
    json<Analysis>(r),
  )

export const getAnalysis = (id: string) => fetch(`/api/analyze/${encodeURIComponent(id)}`).then((r) => json<Analysis>(r))

export const updateAnalysis = (id: string, change: { company?: CompanyInfo; markets?: string[] }) =>
  fetch(`/api/analyze/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(change),
  }).then((r) => json<Analysis>(r))

/* --- la fiche entreprise (shared/types.ts → CompanyProfile) : tout, rangé, gardé par le serveur --- */
const send = (method: string, url: string, body: unknown) =>
  fetch(url, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then((r) => json<CompanyProfile>(r))
export const getCompany = (id: string) => fetch(`/api/companies/${encodeURIComponent(id)}`).then((r) => json<CompanyProfile>(r))
export const createCompany = (change: CompanyProfileUpdate) => send('POST', '/api/companies', change)
export const updateCompany = (id: string, change: CompanyProfileUpdate) => send('PATCH', `/api/companies/${encodeURIComponent(id)}`, change)

/* --- catalogue du site et articles analysés en détail --- */
export const getCatalog = (id: string) => fetch(`/api/companies/${encodeURIComponent(id)}/catalog`).then((r) => json<Catalog>(r))
/** une photo de produit (déjà réduite, en « data:image/… ») → son adresse sur le serveur */
export const uploadImage = (id: string, dataUrl: string) =>
  fetch(`/api/companies/${encodeURIComponent(id)}/images`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ dataUrl }) })
    .then((r) => (r.ok ? (r.json() as Promise<{ url: string }>) : null))
    .then((j) => j?.url ?? null)
    .catch(() => null)
/** un document (le fichier lui-même) gardé par le serveur avec la fiche */
export const uploadDocument = (id: string, f: File) =>
  fetch(`/api/companies/${encodeURIComponent(id)}/documents?name=${encodeURIComponent(f.name)}&type=${encodeURIComponent(f.type || 'application/octet-stream')}`, {
    method: 'POST',
    headers: { 'content-type': 'application/octet-stream' },
    body: f,
  })
    .then((r) => r.ok)
    .catch(() => false)
export const addProducts = (id: string, items: ProductItem[]) => send('POST', `/api/companies/${encodeURIComponent(id)}/products`, { items })
export const removeProduct = (id: string, url: string | null, name: string) =>
  fetch(`/api/companies/${encodeURIComponent(id)}/products?${url ? `url=${encodeURIComponent(url)}` : `name=${encodeURIComponent(name)}`}`, { method: 'DELETE' }).then((r) =>
    json<CompanyProfile>(r),
  )

export const logoUrl = (id: string) => `/api/analyze/${encodeURIComponent(id)}/logo`
