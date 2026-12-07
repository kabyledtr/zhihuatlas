// L'historique de l'utilisateur, sur tous ses appareils (GET / PUT /api/me, voir server/src/routes/me.ts).
//
// Le site garde son état dans le navigateur (localStorage). Ce fichier, importé par chaque page :
// - note l'heure de chaque modification des clés qui comptent (liste SYNCED, la même que côté serveur) ;
// - une fois la personne connectée avec Zhihu, fait descendre ce que son espace a de plus récent, puis remonte ce
//   que ce navigateur a de plus récent (pour chaque clé, la dernière modification gagne) ;
// - remonte ensuite chaque changement, quelques secondes après (et quand on quitte la page).
// Si quelque chose est descendu pendant que la page s'ouvrait (nouvel appareil), la page se recharge une fois pour
// l'afficher. Sans compte Zhihu, rien ne part : tout reste dans ce navigateur.

const SYNCED = /^(company-draft|my-companies|ideas-flow|ideas-finds|ideas-radar|idea-pick|lesson-job:|roadmap:|comply:|listing:|wechat-agent:)/
const META = 'sync-at' // { [clé]: heure de la dernière modification connue (ms) }

type Entry = { v: unknown; at: number }

const store = (() => {
  try {
    return window.localStorage
  } catch {
    return null
  }
})()

const rawSet = Storage.prototype.setItem
const rawRemove = Storage.prototype.removeItem

function readMeta(): Record<string, number> {
  try {
    return JSON.parse(store?.getItem(META) ?? '{}') as Record<string, number>
  } catch {
    return {}
  }
}
let meta = readMeta()
const saveMeta = () => {
  try {
    rawSet.call(store, META, JSON.stringify(meta))
  } catch {
    // plein : tant pis, au pire la clé est renvoyée une fois de plus
  }
}

let linked = false
const dirty = new Set<string>()
let timer = 0

function touched(key: string) {
  if (!SYNCED.test(key)) return
  meta[key] = Date.now()
  saveMeta()
  dirty.add(key)
  if (linked) {
    clearTimeout(timer)
    timer = window.setTimeout(() => void push(), 2500)
  }
}

// chaque écriture du site dans localStorage passe par ici (les pages n'ont rien à changer)
if (store) {
  Storage.prototype.setItem = function (this: Storage, key: string, value: string) {
    const before = this === store ? this.getItem(key) : null
    rawSet.call(this, key, value)
    if (this === store && before !== value) touched(key)
  }
  Storage.prototype.removeItem = function (this: Storage, key: string) {
    const had = this === store && this.getItem(key) !== null
    rawRemove.call(this, key)
    if (had) touched(key)
  }
}

const valueOf = (key: string): unknown => {
  const raw = store?.getItem(key)
  if (raw == null) return null
  try {
    return JSON.parse(raw)
  } catch {
    return raw // texte simple (numéro de cours…)
  }
}
const writeLocal = (key: string, v: unknown) => {
  if (v === null || v === undefined) rawRemove.call(store, key)
  else rawSet.call(store, key, typeof v === 'string' ? v : JSON.stringify(v))
}

async function push(keepalive = false) {
  if (!linked || !store || !dirty.size) return
  const kv: Record<string, Entry> = {}
  for (const k of dirty) kv[k] = { v: valueOf(k), at: meta[k] ?? Date.now() }
  dirty.clear()
  try {
    const body = JSON.stringify({ kv })
    const r = await fetch('/api/me', { method: 'PUT', headers: { 'content-type': 'application/json' }, body, keepalive: keepalive && body.length < 60_000 })
    if (!r.ok && r.status !== 401) for (const k of Object.keys(kv)) dirty.add(k)
    if (r.status === 401) linked = false
  } catch {
    for (const k of Object.keys(kv)) dirty.add(k) // hors ligne : on réessaiera
  }
}

/** les clés suivies présentes dans ce navigateur */
function localKeys(): string[] {
  const out: string[] = []
  for (let i = 0; store && i < store.length; i++) {
    const k = store.key(i)
    if (k && SYNCED.test(k)) out.push(k)
  }
  return out
}

let ready: Promise<{ linked: boolean; pulled: string[] }> | null = null

/** synchronise avec l'espace du compte Zhihu (une fois par page) */
export function syncNow() {
  return (ready ??= (async () => {
    if (!store) return { linked: false, pulled: [] }
    let me: { linked: boolean; kv?: Record<string, Entry> }
    try {
      const r = await fetch('/api/me', { cache: 'no-store' })
      if (!r.ok) return { linked: false, pulled: [] }
      me = (await r.json()) as typeof me
    } catch {
      return { linked: false, pulled: [] }
    }
    if (!me.linked) return { linked: false, pulled: [] }
    linked = true
    const remote = me.kv ?? {}
    const pulled: string[] = []
    // 1. ce que le compte a de plus récent descend
    for (const [k, e] of Object.entries(remote)) {
      if (!SYNCED.test(k)) continue
      const localAt = meta[k] ?? (store.getItem(k) === null ? -1 : 0)
      if (e.at > localAt) {
        if (JSON.stringify(valueOf(k)) !== JSON.stringify(e.v ?? null)) pulled.push(k)
        writeLocal(k, e.v)
        meta[k] = e.at
      }
    }
    // 2. ce que ce navigateur a de plus récent remonte (un état d'avant la connexion compte comme « maintenant »
    //    seulement si le compte n'a rien sous cette clé)
    for (const k of new Set([...localKeys(), ...Object.keys(meta)])) {
      const r = remote[k]
      if (meta[k] === undefined) meta[k] = r ? 0 : Date.now()
      if (!r || meta[k] > r.at) dirty.add(k)
    }
    saveMeta()
    await push()
    window.dispatchEvent(new CustomEvent('sync:ready', { detail: { pulled } }))
    return { linked: true, pulled }
  })())
}

// en quittant la page : ce qui n'est pas encore parti part maintenant
window.addEventListener('pagehide', () => void push(true))
document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && void push(true))

// au chargement : si le compte apporte quelque chose de nouveau (autre appareil), on recharge une fois la page pour
// qu'elle l'affiche (les pages lisent leur état au démarrage)
void syncNow().then(({ pulled }) => {
  if (!pulled.length) return
  const flag = `sync-reloaded:${location.pathname}`
  try {
    if (sessionStorage.getItem(flag)) return
    sessionStorage.setItem(flag, '1')
  } catch {
    return
  }
  location.reload()
})

// version publique / version jury (access.ts) : chaque page sait ouvrir « 评委入口 » et montre « 评委版 · 退出 »
import { installJuryHook } from './access'
installJuryHook()
