// Compte Zhihu relié (routes /api/auth du serveur, voir server/src/routes/auth.ts).
// Avant de fabriquer un cours, on demande à la personne de relier son Zhihu : elle part sur la page « 授权 » de
// Zhihu (un faux Zhihu tant que les clés du concours ne sont pas là), puis revient sur la page d'où elle venait,
// avec « zhihu=linked » dans l'adresse : la page reprend alors là où elle en était.

export interface ZhihuMe {
  linked: boolean
  /** faux Zhihu (clés du concours pas encore là) */
  mock: boolean
  user: { id: string; name: string; avatar: string | null } | null
  /** jeton Zhihu expiré (1 h) : il faut se reconnecter pour lire les favoris */
  expired: boolean
}

export async function zhihuMe(): Promise<ZhihuMe> {
  try {
    const r = await fetch('/api/auth/me')
    if (r.ok) return (await r.json()) as ZhihuMe
  } catch {
    // serveur injoignable
  }
  return { linked: false, mock: true, user: null, expired: false }
}

/** part sur la page de connexion Zhihu ; on reviendra sur `returnTo` (cette page par défaut) */
export function goLinkZhihu(returnTo = location.pathname + location.search) {
  location.href = `/api/auth/zhihu/start?returnTo=${encodeURIComponent(returnTo)}`
}

/**
 * Relié ? Sinon on part se connecter et on renvoie false (la page est quittée).
 * Serveur injoignable : on laisse passer, pour ne pas bloquer le parcours.
 */
export async function requireZhihu(returnTo?: string): Promise<boolean> {
  try {
    const r = await fetch('/api/auth/me')
    if (!r.ok) return true
    const me = (await r.json()) as ZhihuMe
    if (me.linked) return true
  } catch {
    return true
  }
  goLinkZhihu(returnTo)
  return false
}

/** retour de Zhihu : « linked », « error » ou null ; le paramètre est retiré de l'adresse */
export function zhihuReturn(): 'linked' | 'error' | null {
  const url = new URL(location.href)
  const v = url.searchParams.get('zhihu')
  if (v !== 'linked' && v !== 'error') return null
  url.searchParams.delete('zhihu')
  history.replaceState(null, '', url.pathname + url.search + url.hash)
  return v
}

export async function zhihuLogout() {
  await fetch('/api/auth/logout', { method: 'POST' }).catch(() => undefined)
}
