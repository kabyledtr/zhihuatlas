// Fabrication du cours vidéo côté serveur (POST /api/lessons, GET /api/lessons/:id).
// Lancée depuis la carte au clic sur « 生成我的市场课程 », suivie par le studio.
// L'identifiant de la fabrication est gardé dans le navigateur (localStorage, et dans le compte Zhihu : sync.ts), par marché et par fiche entreprise (analysisId) :
// si la même marque change de produit, c'est une autre fiche, donc un autre cours (sans fiche : le nom).

export interface Production {
  id: string
  status: 'building' | 'ready' | 'failed'
  /** 0 à 1 */
  progress: number
  step: string
  /** le cours produit par le moteur (format Lesson) ; null si le marché n'est pas couvert : le site affiche son contenu de test */
  lesson: unknown | null
  /** début du cours (chapitre « 知乎上怎么说 ») prêt vers 1 min, pendant la fabrication ; null ensuite */
  preview?: unknown | null
  /** secondes estimées avant que le cours complet soit prêt (null hors fabrication réelle) */
  etaSec?: number | null
  /** raison de l'échec quand status vaut 'failed' */
  error?: string | null
}

export const productionKey = (market: string, company: string, analysisId: string | null = null) => `lesson-job:${market}:${analysisId || company}`
const key = productionKey

export function savedProduction(market: string, company: string, analysisId: string | null = null): string | null {
  try {
    return localStorage.getItem(key(market, company, analysisId)) ?? sessionStorage.getItem(key(market, company, analysisId))
  } catch {
    return null
  }
}

/** le message du serveur quand la version publique a atteint sa limite de cours (sinon null) */
export let liteLimit: string | null = null

/** lance la fabrication (une seule fois par marché et par entreprise, pour cette visite) */
export async function startProduction(market: string, company: string, analysisId: string | null, companyId: string | null = null): Promise<string | null> {
  const existing = savedProduction(market, company, analysisId)
  if (existing) return existing
  try {
    const res = await fetch('/api/lessons', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      // companyId : la fiche entreprise validée (utile surtout sans site, quand analysisId est null)
      body: JSON.stringify({ market, company, analysisId, companyId: companyId ?? analysisId }),
    })
    if (!res.ok) {
      // version publique : plus de cours pour l'instant (429 { error, limit: "lite" })
      if (res.status === 429) {
        const j = (await res.json().catch(() => null)) as { error?: string; limit?: string } | null
        if (j?.limit === 'lite') liteLimit = j.error ?? '请稍后再来'
      }
      return null
    }
    const p = (await res.json()) as Production
    try {
      localStorage.setItem(key(market, company, analysisId), p.id)
    } catch {
      // stockage bloqué : le studio en relancera une
    }
    return p.id
  } catch {
    return null
  }
}

/** oublie la fabrication gardée dans l'onglet (le serveur a redémarré et ne la connaît plus) */
export function forgetProduction(market: string, company: string, analysisId: string | null = null) {
  try {
    localStorage.removeItem(key(market, company, analysisId))
  } catch {
    // stockage bloqué : rien à oublier
  }
}

/** la fabrication ; « gone » si le serveur ne la connaît plus (redémarré) ; null si le serveur ne répond pas */
export async function getProduction(id: string): Promise<Production | 'gone' | null> {
  try {
    const res = await fetch(`/api/lessons/${encodeURIComponent(id)}`)
    if (res.status === 404) return 'gone'
    return res.ok ? ((await res.json()) as Production) : null
  } catch {
    return null
  }
}
