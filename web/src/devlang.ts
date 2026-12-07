// Version française du site, POUR L'ÉQUIPE SEULEMENT (on ne parle pas chinois).
// Visible uniquement en développement (serveur Vite) : un petit bouton « FR » en bas à gauche.
// Le site reste écrit en chinois ; quand le français est activé, tout ce qui s'affiche est traduit :
// d'abord les traductions faites à la main (devlang-fr.ts), puis le traducteur intégré à Chrome (gratuit).
// Plus aucun appel à Claude (il consommait les crédits de l'équipe) : POST /api/translate n'est plus utilisé.
// Le cours, la feuille de route et le 实战演练 sont traduits AVANT d'être affichés (translateDeep).
// Le site en production ne charge jamais ce fichier.

import './devlang.css'
import { EXACT, TERMS } from './devlang-fr'

type TranslatorT = { translate(text: string): Promise<string> }
type TranslatorApi = {
  availability(o: { sourceLanguage: string; targetLanguage: string }): Promise<string>
  create(o: {
    sourceLanguage: string
    targetLanguage: string
    monitor?: (m: EventTarget) => void
  }): Promise<TranslatorT>
}

const KEY = 'dev-lang'
// v2 : traductions à la main + lexique (les anciennes, faites sans lexique, sont oubliées)
const CACHE_KEY = 'dev-fr-cache-v3' // v3 : traductions de Claude
const CJK = /[㐀-鿿　-〿！-｠]/
const ATTRS = ['placeholder', 'title', 'aria-label', 'alt']
// textes découpés lettre par lettre (animations) : on traduit la ligne entière
const GROUPS = '.title-line, .cr-line'
const SKIP = 'script, style, textarea, code, [data-nofr], .dev-lang'

const html = document.documentElement
const api = (self as unknown as { Translator?: TranslatorApi }).Translator

let on = false
try {
  on = localStorage.getItem(KEY) === 'fr'
} catch {
  // stockage bloqué
}
if (on) html.classList.add('dev-fr')

/* ---------- le bouton ---------- */

const pill = document.createElement('div')
pill.className = 'dev-lang'
pill.innerHTML = `<button type="button" aria-label="Langue (équipe)"><b>中</b><b>FR</b></button><span class="dev-lang-msg" hidden></span>`
const btn = pill.querySelector('button')!
const msg = pill.querySelector<HTMLElement>('.dev-lang-msg')!
const tell = (text: string, ms = 0) => {
  msg.textContent = text
  msg.hidden = !text
  if (ms) window.setTimeout(() => (msg.hidden = true), ms)
}
const paint = () => pill.classList.toggle('is-fr', on)
paint()
document.addEventListener('DOMContentLoaded', () => document.body.append(pill))
if (document.body) document.body.append(pill)

btn.addEventListener('click', () => void setFr(!on))

/* ---------- le traducteur ---------- */

let tr: TranslatorT | null = null
// Claude (via le serveur Vite) : null = pas encore essayé
let viaClaude: boolean | null = null
// Claude coupé (demande de Soso) : on ne le contacte plus jamais, Chrome traduit tout seul
async function claudeReady(): Promise<boolean> {
  viaClaude = false
  return false
}
async function claude(texts: string[], context = ''): Promise<string[] | null> {
  try {
    const r = await fetch('/api/translate', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ texts, context }) })
    if (!r.ok) return null
    const j = (await r.json()) as { texts?: string[] }
    return j.texts?.length === texts.length ? j.texts : null
  } catch {
    return null
  }
}
const cache = new Map<string, string>()
try {
  const saved = JSON.parse(localStorage.getItem(CACHE_KEY) ?? '{}') as Record<string, string>
  for (const [k, v] of Object.entries(saved)) cache.set(k, v)
} catch {
  // cache absent ou abîmé
}
let saveTimer = 0
const saveCache = () => {
  clearTimeout(saveTimer)
  saveTimer = window.setTimeout(() => {
    try {
      // on garde les 4000 dernières phrases
      const entries = [...cache.entries()].slice(-4000)
      localStorage.setItem(CACHE_KEY, JSON.stringify(Object.fromEntries(entries)))
    } catch {
      // plein : tant pis
    }
  }, 800)
}

// Secours quand le navigateur n'a pas le traducteur de Chrome (Firefox, Safari, Chrome ancien, site ouvert par une
// adresse http non locale…) : Google Traduction, gratuit, sans clé. Garde les retours à la ligne (paquets).
// Outil de l'équipe seulement : ce fichier n'est jamais chargé en production.
const google: TranslatorT = {
  async translate(text: string) {
    const r = await fetch('https://translate.googleapis.com/translate_a/single?client=gtx&sl=zh-CN&tl=fr&dt=t', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded;charset=UTF-8' },
      body: `q=${encodeURIComponent(text)}`,
      signal: AbortSignal.timeout(15000),
    })
    if (!r.ok) throw new Error(String(r.status))
    const j = (await r.json()) as [[string, ...unknown[]][]]
    return j[0].map((x) => x[0]).join('')
  },
}

type Engine = TranslatorT | 'claude'
async function getTranslator(fromClick: boolean): Promise<Engine | null> {
  if (await claudeReady()) return 'claude'
  if (tr) return tr
  const opts = { sourceLanguage: 'zh', targetLanguage: 'fr' }
  const state = api ? await api.availability(opts).catch(() => 'unavailable') : 'unavailable'
  if (state === 'unavailable') {
    tr = google
    return tr
  }
  // le modèle de langue doit être téléchargé une fois : il faut un clic pour ça
  if (state !== 'available' && !fromClick) {
    tell('Clique ici pour activer le français', 0)
    msg.onclick = () => {
      msg.onclick = null
      void start(true)
    }
    return null
  }
  if (state !== 'available') tell('Téléchargement de la traduction… (une seule fois)')
  try {
    tr = await api!.create({
      ...opts,
      monitor: (m) =>
        m.addEventListener('downloadprogress', (e) => {
          const p = Math.round(((e as ProgressEvent).loaded ?? 0) * 100)
          tell(`Téléchargement de la traduction… ${p}%`)
        }),
    })
    tell('')
    return tr
  } catch {
    // le traducteur de Chrome ne démarre pas : Google prend le relais
    tell('')
    tr = google
    return tr
  }
}

// Traduire phrase par phrase est très lent : on regroupe les phrases en attente et on les envoie
// en paquets (une phrase par ligne), deux paquets à la fois. Si le traducteur ne rend pas le même
// nombre de lignes, on retraduit ce paquet phrase par phrase.
type Job = { key: string; resolve: (v: string) => void }
const pending = new Map<string, Promise<string>>()
const failed = new Set<string>()
const queue: Job[] = []
const urgent: Job[] = [] // ce qui est visible à l'écran passe devant
const BATCH_CHARS = 1800
const BATCH_MAX = 60
const PARALLEL = 2
let running = 0
let flushQueued = false

async function one(key: string): Promise<string> {
  if (viaClaude) return (await claude([key]))?.[0] ?? key
  try {
    return (await tr!.translate(key)).trim()
  } catch {
    return key
  }
}

function done(job: Job, out: string) {
  // même un échec est retenu (pour cette visite) : sinon la phrase repartirait en boucle
  if (out && out !== job.key) {
    cache.set(job.key, out)
    saveCache()
  } else failed.add(job.key)
  pending.delete(job.key)
  job.resolve(out || job.key)
}

async function runBatch(batch: Job[]) {
  running++
  try {
    if (viaClaude) {
      const out = await claude(batch.map((j) => j.key))
      batch.forEach((j, i) => done(j, out?.[i] ?? j.key))
      return
    }
    if (batch.length === 1) return done(batch[0], await one(batch[0].key))
    let lines: string[] = []
    try {
      lines = (await tr!.translate(batch.map((j) => j.key).join('\n'))).split('\n').map((l) => l.trim())
    } catch {
      // on retombe sur phrase par phrase
    }
    if (lines.length === batch.length && lines.every(Boolean)) batch.forEach((j, i) => done(j, lines[i]))
    else for (const j of batch) done(j, await one(j.key))
  } finally {
    running--
    flush()
  }
}

function flush() {
  flushQueued = false
  while (running < PARALLEL && (urgent.length || queue.length)) {
    const src = urgent.length ? urgent : queue
    const batch: Job[] = []
    let size = 0
    while (src.length && batch.length < BATCH_MAX && (batch.length === 0 || size + src[0].key.length < BATCH_CHARS)) {
      const j = src.shift()!
      size += j.key.length + 1
      batch.push(j)
    }
    void runBatch(batch)
  }
}

// lexique : les mots du métier remplacés avant la traduction automatique (les plus longs d'abord)
const TERMS_SORTED = [...TERMS].sort((a, b) => b[0].length - a[0].length)
const withTerms = (t: string) => TERMS_SORTED.reduce((acc, [zh, fr]) => acc.split(zh).join(` ${fr} `), t).replace(/ {2,}/g, ' ').trim()

function translate(text: string, visible = false): Promise<string> {
  const raw = text.trim()
  // 1. texte traduit à la main
  const exact = EXACT[raw]
  if (exact !== undefined) return Promise.resolve(exact)
  // un seul caractère (logo 知, initiale de l'entreprise…) : on n'y touche pas
  if ([...raw].length <= 1) return Promise.resolve(raw)
  // 2. mots du métier remplacés ; s'il ne reste plus de chinois, c'est fini
  const key = viaClaude ? raw : withTerms(raw)
  if (!CJK.test(key)) return Promise.resolve(key)
  if (failed.has(key)) return Promise.resolve(raw)
  const hit = cache.get(key)
  if (hit !== undefined) return Promise.resolve(hit)
  let p = pending.get(key)
  if (!p) {
    p = new Promise<string>((resolve) => {
      // une phrase sur plusieurs lignes ne peut pas aller dans un paquet : elle part seule
      if (key.includes('\n') && !viaClaude) return void one(key).then((out) => done({ key, resolve }, out))
      ;(visible ? urgent : queue).push({ key, resolve })
    })
    pending.set(key, p)
    // on laisse le temps aux autres phrases de la même vague d'arriver, puis on envoie
    if (!flushQueued) {
      flushQueued = true
      window.setTimeout(flush, 16)
    }
  }
  return p
}

const onScreen = (el: Element | null) => {
  if (!el) return false
  const r = el.getBoundingClientRect()
  return r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth
}

/* ---------- parcourir la page ---------- */

const mine = new WeakSet<Node>() // nœuds déjà traduits par nous (pour ne pas boucler)
const keepSpaces = (orig: string, out: string) => (orig.match(/^\s*/)![0] ?? '') + out + (orig.match(/\s*$/)![0] ?? '')

function textNode(node: Text) {
  const v = node.data
  // un texte fait seulement d'espaces (dont l'espace chinoise « 　 », que CJK reconnaît) : rien à traduire.
  // Sans ce garde-fou, la traduction vide + les espaces remis autour doublaient le texte à chaque passage → la page gelait.
  if (!CJK.test(v.trim())) return
  const parent = node.parentElement
  if (!parent || parent.closest(SKIP)) return
  const group = parent.closest<HTMLElement>(GROUPS)
  if (group) return groupNode(group)
  if (mine.has(node) && !CJK.test(v)) return
  void translate(v, onScreen(parent)).then((fr) => {
    if (node.data !== v || !fr.trim()) return // le texte a changé entre-temps, ou traduction vide
    mine.add(node)
    const next = keepSpaces(v, fr)
    if (next !== v) node.data = next
  })
}

const groupBusy = new WeakSet<HTMLElement>()
function groupNode(el: HTMLElement) {
  if (groupBusy.has(el)) return
  groupBusy.add(el)
  // on attend que la ligne soit complète (elle est construite lettre par lettre)
  queueMicrotask(() => {
    const v = el.textContent ?? ''
    if (!CJK.test(v.trim())) return groupBusy.delete(el)
    void translate(v, onScreen(el)).then((fr) => {
      groupBusy.delete(el)
      // rien de traduit (échec) : on ne réécrit pas, sinon l'observateur relance la ligne en boucle et la page gèle
      if ((el.textContent ?? '') !== v || fr === v) return
      el.textContent = fr
    })
  })
}

function attrs(el: Element) {
  for (const a of ATTRS) {
    const v = el.getAttribute(a)
    // même valeur : on ne réécrit pas (sinon l'observateur des attributs relance en boucle)
    if (v && CJK.test(v.trim())) void translate(v).then((fr) => fr !== v && el.getAttribute(a) === v && el.setAttribute(a, fr))
  }
}

function scan(root: Node) {
  if (root.nodeType === Node.TEXT_NODE) return textNode(root as Text)
  if (!(root instanceof Element)) return
  if (root.closest(SKIP)) return
  attrs(root)
  root.querySelectorAll('*').forEach((el) => !el.closest(SKIP) && attrs(el))
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  const nodes: Text[] = []
  while (walker.nextNode()) nodes.push(walker.currentNode as Text)
  nodes.forEach(textNode)
}

let titleSeen = ''
function docTitle() {
  const v = document.title
  if (v === titleSeen || !CJK.test(v)) return
  void translate(v).then((fr) => {
    if (document.title === v) {
      titleSeen = fr
      document.title = fr
    }
  })
}

let started = false
async function start(fromClick: boolean) {
  if (started) return
  if (!(await getTranslator(fromClick))) return
  started = true
  scan(document.body)
  docTitle()
  new MutationObserver((list) => {
    for (const m of list) {
      if (m.type === 'characterData') textNode(m.target as Text)
      else if (m.type === 'attributes') attrs(m.target as Element)
      else m.addedNodes.forEach(scan)
    }
    docTitle()
  }).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS })
}

if (on) {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => void start(false))
  else void start(false)
}

/** le site est-il affiché en français (équipe) ? */
export const devFr = () => html.classList.contains('dev-fr')

/* ---------- traduire des données (cours, histoire, feuille de route) avant de les afficher ---------- */

// champs techniques : jamais traduits
const KEEP = new Set(['id', 'kind', 'market', 'code', 'icon', 'gender', 'quality', 'who', 'mood', 'href', 'url', 'src', 'img', 'image', 'logo', 'flag', 'color', 'schema'])

/** traduit en français toutes les phrases chinoises d'un objet (même forme en sortie) */
export async function translateDeep<T>(data: T, context = ''): Promise<T> {
  const found = new Set<string>()
  const walk = (x: unknown, k = ''): void => {
    if (typeof x === 'string') {
      if (!KEEP.has(k) && CJK.test(x)) found.add(x)
    } else if (Array.isArray(x)) x.forEach((v) => walk(v, k))
    else if (x && typeof x === 'object') for (const [kk, v] of Object.entries(x)) walk(v, kk)
  }
  walk(data)
  const texts = [...found]
  const fr = new Map<string, string>()
  const missing: string[] = []
  for (const t of texts) {
    const exact = EXACT[t.trim()]
    const hit = exact ?? cache.get(t)
    if (hit !== undefined) fr.set(t, hit)
    else missing.push(t)
  }
  if (missing.length) {
    if (await claudeReady()) {
      const out = await claude(missing, context)
      missing.forEach((t, i) => {
        const v = out?.[i]
        if (v && v !== t) {
          fr.set(t, v)
          cache.set(t, v)
        }
      })
      saveCache()
    } else if (await getTranslator(true)) {
      const out = await Promise.all(missing.map((t) => translate(t, true)))
      missing.forEach((t, i) => fr.set(t, out[i]))
    }
  }
  const build = (x: unknown, k = ''): unknown => {
    if (typeof x === 'string') return KEEP.has(k) ? x : (fr.get(x) ?? x)
    if (Array.isArray(x)) return x.map((v) => build(v, k))
    if (x && typeof x === 'object') return Object.fromEntries(Object.entries(x).map(([kk, v]) => [kk, build(v, kk)]))
    return x
  }
  return build(data) as T
}

/** passer en français (sans recharger) ou revenir au chinois (on recharge : le plus sûr) */
async function setFr(next: boolean) {
  if (next === on) return
  on = next
  try {
    localStorage.setItem(KEY, on ? 'fr' : 'zh')
  } catch {
    // stockage bloqué
  }
  if (!on) return location.reload()
  html.classList.add('dev-fr')
  paint()
  await start(true)
}

// le pont vers le reste du site (fr-hook.ts), qui ne charge jamais ce fichier en production
;(window as unknown as { __fr?: unknown }).__fr = { on: devFr, deep: translateDeep, set: setFr }
window.dispatchEvent(new Event('dev-fr-ready'))
