// Le lien entre les écrans (cours, feuille de route, 实战演练) et la version française de l'équipe (devlang.ts).
// En production, devlang.ts n'est jamais chargé : tout ici ne fait rien (le site reste en chinois, pas de bouton).

import './fr-hook.css'

type FrApi = { on: () => boolean; deep: <T>(x: T, context?: string) => Promise<T>; set: (on: boolean) => Promise<void> }

const api = () => (window as unknown as { __fr?: FrApi }).__fr

/** le site est-il en français (équipe, en dev) ? */
export const frOn = () => {
  if (!import.meta.env.DEV) return false
  // devlang.ts se charge un peu après les écrans : on lit directement le choix enregistré
  try {
    return localStorage.getItem('dev-lang') === 'fr'
  } catch {
    return document.documentElement.classList.contains('dev-fr')
  }
}

/** attend que devlang.ts soit chargé (il est importé au démarrage de chaque page en dev) */
function ready(): Promise<FrApi | null> {
  if (!import.meta.env.DEV) return Promise.resolve(null)
  const a = api()
  if (a) return Promise.resolve(a)
  return new Promise((resolve) => {
    const t = window.setTimeout(() => resolve(api() ?? null), 4000)
    window.addEventListener('dev-fr-ready', () => (window.clearTimeout(t), resolve(api() ?? null)), { once: true })
  })
}

/** traduit les données si le site est en français, sinon les rend telles quelles */
export async function frDeep<T>(data: T, context = ''): Promise<T> {
  if (!frOn()) return data
  const a = await ready()
  return a ? a.deep(data, context) : data
}

/** petit écran d'attente pendant la traduction (dans `host`, ou en plein écran) */
export function frLoader(text = 'Traduction en français…', host: HTMLElement = document.body) {
  const el = document.createElement('div')
  el.className = 'fr-wait'
  el.setAttribute('data-nofr', '')
  el.innerHTML = `<span class="fr-wait-spin" aria-hidden="true"></span><p>${text}</p>`
  host.append(el)
  return () => el.remove()
}

/**
 * Le choix de langue « 中文 | Français », propre, à poser dans un en-tête (dev seulement ; rien en production).
 * `onFr` : quoi refaire une fois le français activé (ex. rouvrir le cours traduit). Vers le chinois, la page se recharge.
 */
export function langSwitch(onFr?: () => void): HTMLElement | null {
  if (!import.meta.env.DEV) return null
  const el = document.createElement('div')
  el.className = 'fr-switch'
  el.setAttribute('role', 'group')
  el.setAttribute('aria-label', 'Langue (équipe)')
  el.setAttribute('data-nofr', '')
  el.innerHTML = `<button type="button" data-l="zh">中文</button><button type="button" data-l="fr">Français</button>`
  const paint = () => el.querySelectorAll<HTMLButtonElement>('button').forEach((b) => b.setAttribute('aria-pressed', String((b.dataset.l === 'fr') === frOn())))
  paint()
  el.addEventListener('click', async (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button')
    if (!b) return
    const fr = b.dataset.l === 'fr'
    if (fr === frOn()) return
    const a = await ready()
    if (!a) return
    await a.set(fr)
    document.querySelectorAll<HTMLElement>('.fr-switch').forEach((s) => s.querySelectorAll<HTMLButtonElement>('button').forEach((x) => x.setAttribute('aria-pressed', String((x.dataset.l === 'fr') === frOn()))))
    if (fr && frOn()) onFr?.()
  })
  return el
}
