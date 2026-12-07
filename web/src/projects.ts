// « 我的项目 » (demande de Flo) : l'espace de la personne connectée avec Zhihu, dans le studio.
// - « 添加新产品 » : le même champ que l'accueil (lien → review.html, ou 上传资料 / 帮我选), discret ;
// - l'historique de SES projets, lu dans son compte sur le serveur (GET /api/me → kv["my-companies"]),
//   pas dans le navigateur : on le retrouve sur n'importe quel appareil. Remplace « 继续上次 » de l'accueil.

import './projects.css'
import { normalizeUrl } from './analyze'
import { flagOf, marketById } from './markets'
import { flagStatic } from './flags'
import { openCompany, type MyCompany } from './journey'
import { goLinkZhihu } from './zhihu'

type Kv = Record<string, { v: unknown; at: number }>
type Me = { linked: false } | { linked: true; user: { name: string }; kv: Kv }

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
const LINK = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/></svg>'
const ARROW = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>'

const when = (at: number) => {
  const d = Math.floor((Date.now() - at) / 86_400_000)
  if (d <= 0) return '今天'
  if (d === 1) return '昨天'
  if (d < 30) return `${d} 天前`
  return new Date(at).toLocaleDateString('zh-CN', { month: 'long', day: 'numeric' })
}

/** les marchés de ce projet qui ont déjà un cours (clés lesson-job:… du compte) */
const coursesOf = (c: MyCompany, kv: Kv) =>
  (c.draft.markets ?? []).filter((m) => kv[`lesson-job:${m}:${c.draft.analysisId || c.draft.name}`]?.v)

const addForm = `<section class="pj-add">
  <h2>添加新产品</h2>
  <form class="pj-form" data-add novalidate autocomplete="off">
    <span class="pj-ic">${LINK}</span>
    <input name="url" type="text" inputmode="url" autocapitalize="off" spellcheck="false" placeholder="贴上官网或商品链接" />
    <button type="submit">开始分析${ARROW}</button>
  </form>
  <p class="pj-err" role="status" hidden></p>
  <p class="pj-alts"><a href="/profile.html">还没有网站？上传资料，照样分析</a><span aria-hidden="true">·</span><a href="/ideas.html">还没有产品？帮我选一个能卖的</a></p>
</section>`

export function mountProjects(host: HTMLElement) {
  let list: MyCompany[] = []
  let kv: Kv = {}

  const draw = (me: Me | null) => {
    if (!me) {
      host.innerHTML = `<div class="pj">${addForm}<p class="pj-empty">正在读取你的项目…</p></div>`
      return
    }
    if (!me.linked) {
      host.innerHTML = `<div class="pj">${addForm}<section class="pj-hist"><h2>我的项目</h2><p class="pj-empty">用知乎账号登录后，你做过的每个项目都会保存在账号里，换一台设备也能接着做。</p><button class="pj-login" type="button" data-login>用知乎账号登录</button></section></div>`
      return
    }
    const rows = list
      .map((c, i) => {
        const courses = coursesOf(c, kv)
        const mk = courses.length ? courses : (c.draft.markets ?? [])
        const sub = courses.length ? `${courses.length} 节出海课` : mk.length ? `已选 ${mk.length} 个市场，课程还没做` : '还没选市场'
        return `<li><button class="pj-row" type="button" data-i="${i}">
          <span class="pj-logo">${c.draft.logo ? `<img src="${esc(c.draft.logo)}" alt="" />` : `<i>${esc([...c.draft.name.trim()][0] ?? '?')}</i>`}</span>
          <span class="pj-main"><b>${esc(c.draft.name)}</b><small>${sub}</small></span>
          <span class="pj-flags" data-flags="${esc(mk.slice(0, 4).join(','))}"></span>
          <span class="pj-when">${when(c.at)}</span>
          <span class="pj-go" aria-hidden="true">${ARROW}</span>
        </button></li>`
      })
      .join('')
    host.innerHTML = `<div class="pj">${addForm}<section class="pj-hist"><h2>我的项目<span>${list.length}</span></h2>${
      rows ? `<ul class="pj-rows">${rows}</ul>` : '<p class="pj-empty">还没有项目。在上面贴一个链接，开始第一个。</p>'
    }<p class="pj-fine">保存在知乎账号 ${esc(me.user.name)} 里</p></section></div>`
    host.querySelectorAll<HTMLElement>('[data-flags]').forEach((f) =>
      f.dataset.flags!.split(',').filter(Boolean).forEach((id) => {
        const m = marketById(id)
        if (m) f.append(flagStatic(flagOf(m), 'flag'))
      }),
    )
  }

  host.addEventListener('click', (e) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-i],[data-login]')
    if (!el) return
    if (el.hasAttribute('data-login')) return goLinkZhihu(location.pathname + location.search + location.hash)
    const c = list[Number(el.dataset.i)]
    if (!c) return
    // les cours du projet viennent du compte : on les remet dans ce navigateur avant d'ouvrir le studio
    for (const [k, e2] of Object.entries(kv))
      if (k.startsWith('lesson-job:') && k.endsWith(`:${c.draft.analysisId || c.draft.name}`) && typeof e2.v === 'string')
        try {
          localStorage.setItem(k, e2.v)
        } catch {
          // stockage bloqué : le studio relancera la fabrication (le serveur la retrouve)
        }
    openCompany(c)
    const course = coursesOf(c, kv)[0]
    location.href = course ? `/studio.html?m=${encodeURIComponent(course)}` : '/map.html'
  })

  host.addEventListener('submit', (e) => {
    const form = (e.target as HTMLElement).closest<HTMLFormElement>('[data-add]')
    if (!form) return
    e.preventDefault()
    const err = host.querySelector<HTMLElement>('.pj-err')!
    const raw = String(new FormData(form).get('url') ?? '').trim()
    const url = raw ? normalizeUrl(raw) : null
    if (!url) {
      err.textContent = raw ? '这个链接看起来不对，请检查一下。' : '先贴上官网或商品链接。'
      err.hidden = false
      form.classList.remove('is-shake')
      void form.offsetWidth
      form.classList.add('is-shake')
      return
    }
    location.href = `/review.html?url=${encodeURIComponent(url)}`
  })

  draw(null)
  void fetch('/api/me', { cache: 'no-store' })
    .then((r) => (r.ok ? (r.json() as Promise<Me>) : ({ linked: false } as Me)))
    .catch(() => ({ linked: false }) as Me)
    .then((me) => {
      if (me.linked) {
        kv = me.kv ?? {}
        const v = kv['my-companies']?.v
        list = (Array.isArray(v) ? (v as MyCompany[]) : []).filter((c) => c && typeof c.draft?.name === 'string').sort((a, b) => b.at - a.at)
      }
      draw(me)
    })
}
