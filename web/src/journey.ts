// Le dossier de l'entreprise, transmis d'une page à l'autre du parcours
// (accueil → vérification ou profil → carte). Gardé dans le navigateur (localStorage) : il est encore là quand on
// revient un autre jour, et il suit le compte Zhihu sur ses autres appareils (sync.ts). Chaque entreprise travaillée
// est aussi rangée dans « mes entreprises » (myCompanies) : l'accueil les propose dans « 继续上次 ».
// Les fichiers eux-mêmes ne peuvent pas être gardés : on garde leur nom, leur taille et leur type.
// Quand le serveur aura une route d'analyse, c'est lui qui renverra ce dossier enrichi.

export interface DocInfo {
  name: string
  size: number
  type: string
}

export interface CompanyDraft {
  name: string
  url: string | null
  /** ville de l'entreprise (Grande Baie, ou autre) */
  city: string | null
  about: string
  /** logo en image intégrée (data URL), ou null */
  logo: string | null
  docs: DocInfo[]
  /** analyse du site enregistrée par le serveur (null : pas de site, ou serveur injoignable) */
  analysisId?: string | null
  /** marchés choisis sur la carte (identifiants de markets.ts), dans l'ordre du choix */
  markets?: string[]
  /** la fiche entreprise gardée par le serveur (GET /api/companies/:id) ; avec un site, = analysisId */
  companyId?: string | null
}

/** un seul produit à analyser par entreprise (choix d'Amir) : le site ne laisse pas en choisir plus */
export const PICK_MAX = 1

const KEY = 'company-draft'

/** `tabOnly` : seulement pour cet onglet (la démo du jury), sans toucher l'entreprise en cours ni l'historique */
export function saveDraft(draft: CompanyDraft, opts: { tabOnly?: boolean } = {}) {
  if (opts.tabOnly) {
    try {
      sessionStorage.setItem(KEY, JSON.stringify(draft))
    } catch {
      // stockage bloqué
    }
    return
  }
  try {
    // un dossier propre à l'onglet (démo) ne doit plus cacher le vrai
    sessionStorage.removeItem(KEY)
    localStorage.setItem(KEY, JSON.stringify(draft))
  } catch {
    // stockage plein ou bloqué (navigation privée) : on essaie sans le logo
    try {
      localStorage.setItem(KEY, JSON.stringify({ ...draft, logo: null }))
    } catch {
      // tant pis : la page suivante proposera de remplir le profil
    }
  }
  rememberCompany(draft)
}

/* ---------- mes entreprises (historique) ---------- */

const MINE = 'my-companies'
const MINE_MAX = 40
/** une entreprise travaillée sur ce navigateur (ou ce compte Zhihu) : de quoi la rouvrir */
export interface MyCompany {
  /** identifiant stable : fiche entreprise, sinon analyse, sinon nom */
  id: string
  draft: CompanyDraft
  at: number
}

export function myCompanies(): MyCompany[] {
  try {
    const all = JSON.parse(localStorage.getItem(MINE) ?? '[]') as MyCompany[]
    return Array.isArray(all) ? all.filter((c) => c && typeof c.draft?.name === 'string').sort((a, b) => b.at - a.at) : []
  } catch {
    return []
  }
}

const companyIdOf = (d: CompanyDraft) => d.companyId || d.analysisId || `name:${d.name}`

function rememberCompany(d: CompanyDraft) {
  if (!d.name.trim()) return
  const id = companyIdOf(d)
  // un logo léger seulement (l'historique suit le compte sur tous ses appareils)
  const draft = { ...d, logo: d.logo && d.logo.length < 80_000 ? d.logo : null }
  // la même entreprise sans fiche puis avec fiche : une seule ligne
  const list = myCompanies().filter((c) => c.id !== id && c.id !== `name:${d.name}`)
  try {
    localStorage.setItem(MINE, JSON.stringify([{ id, draft, at: Date.now() }, ...list].slice(0, MINE_MAX)))
  } catch {
    // plein : l'historique attendra
  }
}

/** rouvrir une entreprise de l'historique : elle redevient l'entreprise en cours */
export function openCompany(c: MyCompany) {
  saveDraft(c.draft)
}

export function loadDraft(): CompanyDraft | null {
  try {
    // l'onglet d'abord (démo, ou ancien dossier gardé dans l'onglet), sinon celui du navigateur
    const raw = sessionStorage.getItem(KEY) ?? localStorage.getItem(KEY)
    if (!raw) return null
    const d = JSON.parse(raw) as Partial<CompanyDraft>
    if (typeof d.name !== 'string') return null
    return {
      name: d.name,
      url: d.url ?? null,
      city: d.city ?? null,
      about: d.about ?? '',
      logo: d.logo ?? null,
      docs: Array.isArray(d.docs) ? d.docs : [],
      analysisId: typeof d.analysisId === 'string' ? d.analysisId : null,
      companyId: typeof d.companyId === 'string' ? d.companyId : null,
      markets: Array.isArray(d.markets) ? d.markets.filter((x): x is string => typeof x === 'string') : [],
    }
  } catch {
    return null
  }
}

/** Lit une image en data URL (pour la garder d'une page à l'autre), si elle n'est pas trop lourde. */
export function readLogo(file: File | null, max = 1_500_000): Promise<string | null> {
  if (!file || file.size > max) return Promise.resolve(null)
  return new Promise((resolve) => {
    const r = new FileReader()
    r.onload = () => resolve(typeof r.result === 'string' ? r.result : null)
    r.onerror = () => resolve(null)
    r.readAsDataURL(file)
  })
}

/** Petit en-tête commun aux pages du parcours : marque, étapes, langue. */
export function stepsHtml(current: 1 | 2 | 3) {
  return `<ol class="f-steps">${[1, 2, 3]
    .map(
      (n) =>
        `<li class="${n < current ? 'is-done' : n === current ? 'is-current' : ''}"${n === current ? ' aria-current="step"' : ''}><span class="f-step-n">${n}</span><span data-t="flow.step${n}"></span></li>`,
    )
    .join('')}</ol>`
}
