// Le fil entre le parcours « 还没有生意？ » (ideas.html) et le reste du site.
// - les trouvailles du 商机助手 (POST /api/scout/preview) sont gardées sur l'appareil : l'accueil les compte
//   (« 你的商机助手找到了 3 个机会 ») et le parcours les réaffiche sans refaire la recherche ;
// - « 用这个做生意 » retient l'opportunité choisie et ouvre la fiche entreprise (profile.html?from=idea), pré-remplie :
//   produit, phrase « ce que je veux faire » ; ensuite c'est le parcours normal (carte, comparatif des pays, studio).

export type NeedKind = 'unmet' | 'recommend' | 'pain'

export interface Find {
  id: string
  niche: string
  keyword: string
  kind: NeedKind
  need: string
  people: number
  weakAnswers: boolean
  score: number
  posts: { title: string; url: string | null; quote: string; votes: number }[]
  openQuestions: { title: string; url: string }[]
}

export interface Finds {
  at: string
  niches: string[]
  items: Find[]
  sample: boolean
  /** pour savoir si la recherche correspond encore à la niche choisie */
  key: string
}

export const KIND_TEXT: Record<NeedKind, string> = { unmet: '想要却买不到', pain: '买了却不满意', recommend: '不知道怎么选' }

const FINDS = 'ideas-finds'
const PICK = 'idea-pick'
const FLOW = 'ideas-flow'

const read = <T>(k: string): T | null => {
  try {
    return JSON.parse(localStorage.getItem(k) ?? 'null') as T | null
  } catch {
    return null
  }
}
const write = (k: string, v: unknown) => {
  try {
    if (v == null) localStorage.removeItem(k)
    else localStorage.setItem(k, JSON.stringify(v))
  } catch {
    // stockage bloqué
  }
}

export const nicheKey = (interests: string[], about: string) => `${[...interests].sort().join('、')}|${about.trim()}`

export const loadFinds = () => read<Finds>(FINDS)

/** cherche sur Zhihu (sans WeChat) ; la réponse est gardée sur l'appareil */
export async function fetchFinds(interests: string[], about: string): Promise<Finds> {
  const r = await fetch('/api/scout/preview', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ interests, about }) })
  if (!r.ok) throw new Error(String(r.status))
  const { report } = (await r.json()) as { report: { at: string; niches: string[]; opportunities: Find[]; sample: boolean } }
  const finds: Finds = { at: report.at, niches: report.niches, items: report.opportunities, sample: report.sample, key: nicheKey(interests, about) }
  write(FINDS, finds)
  return finds
}

/** ce que la personne a choisi de faire (une opportunité, ou juste sa niche) */
export interface IdeaPick {
  product: string
  /** la phrase de Zhihu qui montre le besoin */
  need: string | null
  kind: NeedKind | null
  people: number
  url: string | null
  niche: string
}

export const loadPick = () => read<IdeaPick>(PICK)
export const clearPick = () => write(PICK, null)

/** « 用这个做生意 » : on garde le choix et on passe à la fiche entreprise */
export function startWith(p: IdeaPick) {
  write(PICK, p)
  location.href = '/profile.html?from=idea'
}

export const pickFromFind = (f: Find): IdeaPick => ({
  product: f.keyword,
  need: f.need,
  kind: f.kind,
  people: f.people,
  url: f.posts.find((x) => x.url)?.url ?? f.openQuestions[0]?.url ?? null,
  niche: f.niche,
})

/** où en est le parcours « 还没有生意？ » sur cet appareil (pour l'accueil) */
export function ideasProgress(): { started: boolean; niche: string; finds: number } {
  const s = read<{ step?: number; loggedIn?: boolean; interests?: string[]; about?: string }>(FLOW)
  const f = loadFinds()
  return {
    started: !!s?.loggedIn && (s.step ?? 0) > 0,
    niche: [...(s?.interests ?? []), s?.about?.trim() ?? ''].filter(Boolean).join('、'),
    finds: f && !f.sample ? f.items.length : 0,
  }
}

/** la phrase « ce que je veux faire » mise dans la fiche entreprise */
export function aboutFromPick(p: IdeaPick): string {
  const lines = [`我想做：${p.product}`]
  if (p.need) lines.push(`知乎上的需求：「${p.need}」${p.kind ? `（${KIND_TEXT[p.kind]}${p.people > 1 ? `，${p.people} 条讨论` : ''}）` : ''}`)
  lines.push('还没有店铺和网站，刚开始。')
  return lines.join('\n')
}
