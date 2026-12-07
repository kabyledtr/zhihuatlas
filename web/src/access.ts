// Version publique / version jury (contrat de Flo, server/src/lib/access.ts) :
//   GET    /api/access           → { jury, lite }   lite = une version publique existe (sinon tout est ouvert)
//   POST   /api/access { code }  → 200 { jury: true } | 401 / 429 { error }
//   DELETE /api/access           → { jury: false }
// Le public a un cours « 简化版 » (écrit par Claude seul) ; WeChat, la comparaison des pays, 收藏 → 出海课 et
// l'abonnement du 商机助手 sont fermés (403 { locked: "jury" }). Le code est gardé par le serveur (cookie HttpOnly) :
// ici, on ne stocke rien.
//
// Les juges entrent par une page à part, /jury?code=… (jury.ts) : le site public n'a aucun bouton « 评委入口 ».
// Ce module : les cadenas (un clic dit « 评委版功能 » dans une petite bulle, avec la démo complète), le voile d'une page
// fermée, le bandeau « 基础版 » d'un cours, et le message quand la limite de cours est atteinte.

import './access.css'

export interface Access {
  jury: boolean
  lite: boolean
}

let asked: Promise<Access> | null = null
/** ce que dit le serveur (sans serveur : tout ouvert, comme en développement) */
export function getAccess(): Promise<Access> {
  asked ??= fetch('/api/access')
    .then((r) => (r.ok ? (r.json() as Promise<Access>) : null))
    .then((a) => ({ jury: !!a?.jury, lite: !!a?.lite }))
    .catch(() => ({ jury: false, lite: false }))
  return asked
}

/** fermé pour ce visiteur : une version publique existe et il n'a pas le code */
export const isLocked = (a: Access) => a.lite && !a.jury

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)

export const LOCK_SVG = `<svg class="ja-lock-i" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2.5"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>`

/* ---------- un clic sur une chose fermée : une petite bulle en bas, qui s'efface seule ---------- */
let tipTimer = 0
export function lockedTip(why = '这是评委版功能。') {
  let t = document.querySelector<HTMLElement>('.ja-tip')
  if (!t) {
    t = document.createElement('div')
    t.className = 'ja-tip'
    t.setAttribute('role', 'status')
    document.body.append(t)
  }
  t.innerHTML = `${LOCK_SVG}<span>${esc(why)}</span><a href="/studio.html?demo=beneunder">看完整演示 →</a>`
  t.classList.remove('is-in')
  void t.offsetWidth
  t.classList.add('is-in')
  clearTimeout(tipTimer)
  tipTimer = window.setTimeout(() => t!.classList.remove('is-in'), 4200)
}

export async function exitJury() {
  await fetch('/api/access', { method: 'DELETE' }).catch(() => null)
  location.reload()
}

/** un bouton ou un lien réservé au jury : petit cadenas, et le clic dit « 评委版功能 » au lieu de l'action */
export function lockEl(el: HTMLElement | null, why = '这是评委版功能。') {
  if (!el) return
  void getAccess().then((a) => {
    if (!isLocked(a) || el.classList.contains('ja-locked')) return
    el.classList.add('ja-locked')
    el.insertAdjacentHTML('beforeend', LOCK_SVG)
    el.addEventListener(
      'click',
      (e) => {
        e.preventDefault()
        e.stopImmediatePropagation()
        lockedTip(why)
      },
      { capture: true },
    )
  })
}

/** une page entière réservée au jury : un voile par-dessus, qui renvoie vers la démo complète */
export function lockPage(host: HTMLElement, title: string, text: string) {
  void getAccess().then((a) => {
    if (!isLocked(a)) return
    const v = document.createElement('div')
    v.className = 'ja-veil'
    v.innerHTML = `
      <div class="ja-veil-card">
        <span class="ja-badge" aria-hidden="true">${LOCK_SVG}</span>
        <p class="ja-veil-k">评委版功能</p>
        <h2>${esc(title)}</h2>
        <p>${esc(text)}</p>
        <div class="ja-veil-btns"><a class="ja-go" href="/studio.html?demo=beneunder">看完整演示案例 →</a></div>
      </div>`
    host.style.position ||= 'relative'
    host.style.minHeight ||= '70vh'
    host.append(v)
  })
}

/* ---------- le bandeau d'un cours « 简化版 », et la limite atteinte ---------- */
export function liteBanner(kind: 'lite' | 'basic' | 'limit', msg = '') {
  const b = document.createElement('div')
  b.className = `ja-band is-${kind}`
  b.setAttribute('role', 'note')
  // basic : msg = ce que contient le paquet (« 美国出海通用常识 »)
  b.innerHTML =
    kind === 'basic'
      ? `<p><b>基础版</b> · ${esc(msg)}，没有针对你的商品做调研。</p>`
      : kind === 'lite'
        ? `<p><b>简化版</b> · 由 Claude 直接生成，未接入分析引擎，内容未经核验。</p>`
        : `<p><b>今天的简化版课程用完了</b> · ${esc(msg || '请稍后再来')}　下面是示例内容。</p>`
  const btns = document.createElement('span')
  btns.className = 'ja-band-btns'
  btns.innerHTML = `<a href="/studio.html?demo=beneunder">看完整演示案例 →</a>`
  b.append(btns)
  return b
}

/* ---------- toute réponse « locked: jury » d'une action de l'utilisateur le dit dans la petite bulle ---------- */
let hooked = false
export function installJuryHook() {
  if (hooked) return
  hooked = true
  const orig = window.fetch.bind(window)
  window.fetch = async (...args: Parameters<typeof fetch>) => {
    // un appel lancé par un clic (pas un appel en arrière-plan, qui ne doit jamais ouvrir de fenêtre)
    const byUser = navigator.userActivation?.isActive ?? false
    const r = await orig(...args)
    if (r.status === 403 && byUser) {
      void r
        .clone()
        .json()
        .then((j: { locked?: string } | null) => {
          if (j?.locked === 'jury') lockedTip('这是评委版功能。')
        })
        .catch(() => undefined)
    }
    return r
  }
}
