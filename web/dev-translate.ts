// Version française pour l'ÉQUIPE (développement seulement) : POST /api/translate, servi par Vite lui-même.
// Claude traduit les textes chinois du site (cours, feuille de route, 实战演练) en bon français, avec le
// lexique du métier de src/devlang-fr.ts. Les traductions sont gardées sur le disque : un texte déjà vu
// ne coûte plus rien. Clé : ANTHROPIC_API_KEY dans le .env à la racine du repo (jamais commité).
// Ce fichier n'est jamais inclus dans le site en production (il ne tourne que dans `vite` en dev).

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import Anthropic from '@anthropic-ai/sdk'
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod'
import type { Plugin } from 'vite'
import { z } from 'zod'
import { TERMS } from './src/devlang-fr'

const ENV = fileURLToPath(new URL('../.env', import.meta.url))
const CACHE = fileURLToPath(new URL('./node_modules/.cache/dev-fr.json', import.meta.url))
const MODEL = 'claude-opus-5-5'
const CJK = /[㐀-鿿　-〿！-｠]/
const BATCH_CHARS = 5000
const BATCH_MAX = 80
const PARALLEL = 4

const SYSTEM = `Tu traduis du chinois vers le français les textes d'une application web (un coach IA, Liu Kanshan, qui apprend à des marques chinoises à vendre à l'étranger : cours vidéo, feuille de route, jeu de rôle de vente).
Les lecteurs sont des Français qui testent l'application : la traduction doit être naturelle, fidèle et claire, comme si le texte avait été écrit en français. Tutoiement, ton direct et chaleureux.
Règles :
- Rends exactement autant de traductions que de textes reçus, dans le même ordre.
- Garde tels quels les chiffres, prix, pourcentages, URL, noms de marques, prénoms, emojis, balises et le markdown (**gras**, listes, retours à la ligne).
- 刘看山 = Liu Kanshan ; 知乎 = Zhihu.
- Les guillemets chinois 「」 deviennent « ».
- Territoires chinois : suis la dénomination officielle de la RPC (ex. 中国台湾 → Taïwan (Chine), 中国香港 → Hong Kong (Chine)).
- Un texte très court (bouton, titre, étiquette) reste court.
Lexique du métier (à respecter) :
${TERMS.map(([zh, fr]) => `${zh} → ${fr}`).join('\n')}`

const Out = z.object({ translations: z.array(z.string()) })

let cache: Record<string, string> = {}
try {
  if (existsSync(CACHE)) cache = JSON.parse(readFileSync(CACHE, 'utf8')) as Record<string, string>
} catch {
  cache = {}
}
let saveTimer: NodeJS.Timeout | undefined
const save = () => {
  clearTimeout(saveTimer)
  saveTimer = setTimeout(() => {
    try {
      mkdirSync(dirname(CACHE), { recursive: true })
      writeFileSync(CACHE, JSON.stringify(cache))
    } catch {
      // tant pis : le cache reste en mémoire
    }
  }, 500)
}

let client: Anthropic | null = null
const getClient = () => {
  if (client) return client
  if (!process.env.ANTHROPIC_API_KEY && existsSync(ENV)) process.loadEnvFile(ENV)
  if (!process.env.ANTHROPIC_API_KEY) return null
  client = new Anthropic()
  return client
}

async function translateBatch(texts: string[], context: string): Promise<string[]> {
  const c = getClient()!
  const msg = await c.messages
    .stream({
      model: MODEL,
      max_tokens: 32000,
      output_config: { effort: 'low', format: zodOutputFormat(Out) },
      system: [{ type: 'text', text: SYSTEM, cache_control: { type: 'ephemeral' } }],
      messages: [
        {
          role: 'user',
          content: `${context ? `Contexte : ${context}\n\n` : ''}Traduis ces ${texts.length} textes. Réponds avec {"translations": [...]}, ${texts.length} éléments.\n\n${JSON.stringify(texts)}`,
        },
      ],
    })
    .finalMessage()
  const block = msg.content.find((b) => b.type === 'text')
  const out = block && block.type === 'text' ? Out.safeParse(JSON.parse(block.text)) : null
  if (!out?.success || out.data.translations.length !== texts.length) throw new Error('mauvais nombre de traductions')
  return out.data.translations
}

// un même texte demandé deux fois en même temps n'est traduit qu'une fois
const inflight = new Map<string, Promise<string>>()

async function translateAll(texts: string[], context: string): Promise<string[]> {
  const todo = [...new Set(texts.filter((t) => CJK.test(t) && cache[t] === undefined && !inflight.has(t)))]
  const batches: string[][] = []
  let cur: string[] = []
  let size = 0
  for (const t of todo) {
    if (cur.length && (cur.length >= BATCH_MAX || size + t.length > BATCH_CHARS)) {
      batches.push(cur)
      cur = []
      size = 0
    }
    cur.push(t)
    size += t.length
  }
  if (cur.length) batches.push(cur)
  const runOne = async (b: string[]) => {
    let res: string[] | null = null
    for (let tries = 0; tries < 2 && !res; tries++) res = await translateBatch(b, context).catch(() => null)
    b.forEach((t, i) => res?.[i] && (cache[t] = res[i]))
    save()
  }
  // les paquets partent PARALLEL par PARALLEL
  const queue = [...batches]
  const workers = Array.from({ length: Math.min(PARALLEL, queue.length) }, async () => {
    while (queue.length) await runOne(queue.shift()!)
  })
  const all = Promise.all(workers)
  for (const t of todo)
    inflight.set(
      t,
      all.then(() => cache[t] ?? t),
    )
  await all
  todo.forEach((t) => inflight.delete(t))
  return Promise.all(texts.map((t) => (CJK.test(t) ? (cache[t] ?? inflight.get(t) ?? t) : t)))
}

const body = (req: IncomingMessage) =>
  new Promise<string>((resolve, reject) => {
    let s = ''
    req.on('data', (c: Buffer) => (s += c))
    req.on('end', () => resolve(s))
    req.on('error', reject)
  })

export function devTranslate(): Plugin {
  return {
    name: 'dev-translate',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/api/translate', async (req: IncomingMessage, res: ServerResponse) => {
        const send = (code: number, data: unknown) => {
          res.statusCode = code
          res.setHeader('content-type', 'application/json')
          res.end(JSON.stringify(data))
        }
        if (req.method !== 'POST') return send(405, { error: 'POST seulement' })
        if (!getClient()) return send(503, { error: 'ANTHROPIC_API_KEY manquante dans .env' })
        try {
          const { texts, context } = JSON.parse(await body(req)) as { texts?: unknown; context?: unknown }
          if (!Array.isArray(texts) || texts.some((t) => typeof t !== 'string') || texts.length > 2000) return send(400, { error: 'texts : liste de textes' })
          send(200, { texts: await translateAll(texts as string[], typeof context === 'string' ? context.slice(0, 300) : '') })
        } catch (e) {
          send(500, { error: e instanceof Error ? e.message : 'erreur' })
        }
      })
    },
  }
}
