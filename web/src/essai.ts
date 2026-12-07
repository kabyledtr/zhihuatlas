// Mode « essai » pour l'équipe : tout le parcours, de la carte au cours vidéo, sans dépenser un centime.
// Adresse : /map.html?essai (garde le mode dans l'onglet ; /map.html?essai=0 en sort).
// - la fiche entreprise est celle de la démo Beneunder (déjà calculée sur le serveur, simple lecture) ;
// - la carte ne lance aucune fabrication de cours, ne demande pas de compte Zhihu, n'enregistre rien
//   sur la fiche de démo, et « 帮我比较 » ne lance pas de comparatif ;
// - le studio fait durer le chargement (ESSAI_MS), puis joue le cours de test du site (lesson.ts),
//   avec la voix du navigateur (pas la voix Azure).

import { saveDraft } from './journey'

const KEY = 'zl-essai'
/** durée du faux chargement du cours */
export const ESSAI_MS = 45000
/** début du faux chargement (posé par la carte au clic sur « 生成我的市场课程 ») */
export const ESSAI_START = 'zl-essai-start'

/** le mode essai est-il actif dans cet onglet ? (?essai l'active, ?essai=0 l'arrête) */
export function isEssai(): boolean {
  const q = new URLSearchParams(location.search)
  try {
    if (q.get('essai') === '0') {
      sessionStorage.removeItem(KEY)
      return false
    }
    if (q.has('essai')) sessionStorage.setItem(KEY, '1')
    return sessionStorage.getItem(KEY) === '1'
  } catch {
    return q.has('essai') && q.get('essai') !== '0'
  }
}

/** à l'arrivée sur la carte avec ?essai : la fiche Beneunder de la démo, rangée dans l'onglet, aucun marché choisi */
export async function prepareEssai() {
  if (!new URLSearchParams(location.search).has('essai')) return
  let d: { company: string; analysisId: string; market: string; listingId: string } | null = null
  try {
    const r = await fetch('/api/demo/beneunder', { signal: AbortSignal.timeout(8000) })
    if (r.ok) d = await r.json()
  } catch {
    // pas de serveur : on garde juste le nom
  }
  saveDraft(
    { name: d?.company ?? 'Beneunder', url: null, city: null, about: '', logo: null, docs: [], analysisId: d?.analysisId ?? null, companyId: d?.analysisId ?? null, markets: [] },
    { tabOnly: true },
  )
  try {
    // ni la démo ni le mode « 测试 » : on veut voir le chargement
    sessionStorage.removeItem('studio-demo')
    sessionStorage.removeItem('studio-test')
    sessionStorage.removeItem(ESSAI_START)
    // le 上架文案 de la démo (États-Unis) s'affiche tout de suite, sans rien générer
    if (d) localStorage.setItem(`listing:${d.market}:${d.analysisId}`, d.listingId)
  } catch {
    // stockage bloqué
  }
}
