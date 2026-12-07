// 我的空间 (/me) : le tableau de bord d'une personne connectée avec Zhihu.
// Deux parcours possibles : « 我的出海项目 » (une entreprise, ses cours par marché) et « 我的商机 » (pas encore de
// produit : le parcours 还没有生意 et le 商机雷达). On montre ceux qui sont commencés ; rien de commencé : les deux,
// comme deux choix. Un juré voit toujours les deux côte à côte (il a le droit de tout tester avec un seul compte).
import './sync'
import './logo.css'
import './me.css'
import { LOGO } from './logo'
import { zhihuMe } from './zhihu'
import { getAccess } from './access'
import { myCompanies, openCompany, type MyCompany } from './journey'
import { ideasProgress } from './idea-pick'
import { productionKey } from './production'
import { flagStatic } from './flags'
import { flagOf, marketById } from './markets'

const app = document.querySelector<HTMLElement>('#app')!
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
const ARROW = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>`

const coursesOf = (c: MyCompany) =>
  (c.draft.markets ?? []).filter((m) => {
    try {
      return !!localStorage.getItem(productionKey(m, c.draft.name, c.draft.analysisId ?? null))
    } catch {
      return false
    }
  })

/** les idées du 商机雷达 : gardées, et pas encore vues */
function radarCounts() {
  try {
    const r = JSON.parse(localStorage.getItem('ideas-radar') ?? 'null') as { items?: { id: string }[]; saved?: string[]; trash?: string[] } | null
    if (!r?.items) return { saved: 0, unseen: 0 }
    const done = new Set([...(r.saved ?? []), ...(r.trash ?? [])])
    return { saved: r.saved?.length ?? 0, unseen: r.items.filter((o) => !done.has(o.id)).length }
  } catch {
    return { saved: 0, unseen: 0 }
  }
}

function firmCard(list: MyCompany[]) {
  if (!list.length)
    return `
    <section class="me-card is-empty">
      <p class="me-k">我有产品</p>
      <h2>我的出海项目</h2>
      <p class="me-t">贴上你的官网或商品链接，刘看山帮你读懂海外用户，做一门你自己的出海课。</p>
      <a class="me-go" href="/?home=1#start">开始一个出海项目 ${ARROW}</a>
    </section>`
  return `
    <section class="me-card">
      <p class="me-k">我有产品</p>
      <h2>我的出海项目</h2>
      <div class="me-firms">${list
        .slice(0, 4)
        .map((c, i) => {
          const courses = coursesOf(c)
          const sub = courses.length ? `${courses.length} 节出海课` : c.draft.markets?.length ? `已选 ${c.draft.markets.length} 个市场` : '继续选市场'
          return `<button type="button" class="me-firm" data-i="${i}">
            ${c.draft.logo ? `<img src="${esc(c.draft.logo)}" alt="" />` : `<i>${esc([...c.draft.name.trim()][0] ?? '?')}</i>`}
            <span><b>${esc(c.draft.name)}</b><small>${sub}</small></span>
            <span class="me-flags" data-flags="${esc((courses.length ? courses : (c.draft.markets ?? [])).slice(0, 3).join(','))}"></span>
            ${ARROW}
          </button>`
        })
        .join('')}</div>
      <a class="me-more" href="/?home=1#start">+ 新的出海项目</a>
    </section>`
}

function ideasCard() {
  const p = ideasProgress()
  if (!p.started)
    return `
    <section class="me-card is-empty">
      <p class="me-k">还没有产品？</p>
      <h2>我的商机</h2>
      <p class="me-t">从知乎的真实讨论里，帮你找到大家想买却买不到的东西，挑一个开始做生意。</p>
      <a class="me-go" href="/ideas.html">帮我选一个能卖的 ${ARROW}</a>
    </section>`
  const r = radarCounts()
  return `
    <section class="me-card">
      <p class="me-k">还没有产品？</p>
      <h2>我的商机</h2>
      <p class="me-t">${p.niche ? `方向：<b>${esc(p.niche)}</b>` : '还没选方向'}</p>
      <div class="me-stats">
        <a href="/ideas.html?view=saved"><b>${r.saved}</b><small>已收藏的商机</small></a>
        <a href="/ideas.html?view=new"><b>${r.unseen}</b><small>还没看的商机</small></a>
      </div>
      <a class="me-go" href="/ideas.html">继续 ${ARROW}</a>
    </section>`
}

async function paint() {
  const [me, access] = await Promise.all([zhihuMe(), getAccess()])
  if (!me.linked || !me.user) return location.replace('/login?next=/me')
  const name = me.user.name.replace(/（模拟）$/, '')
  // Zhihu n'a pas donné de pseudo (profil illisible côté serveur) : pas de « 你好，知乎用户 »
  const generic = !name.trim() || name === '知乎用户'
  const firms = myCompanies()
  const ideas = ideasProgress().started
  // juré : les deux, toujours ; sinon ce qui est commencé (rien : les deux, comme deux choix)
  const both = access.jury || (!!firms.length === ideas)
  const cards = both ? firmCard(firms) + ideasCard() : firms.length ? firmCard(firms) : ideasCard()
  app.innerHTML = `
    <div class="me">
      <header class="me-top">
        <a class="me-logo" href="/?home=1" aria-label="回到首页">${LOGO}</a>
        <div class="me-who">
          <span class="me-ava">${esc([...name.trim()][0] ?? '知')}</span>
          ${generic ? '' : `<span class="me-name">${esc(name)}</span>`}
          <button type="button" class="me-out">退出登录</button>
        </div>
      </header>
      <main class="me-main">
        <h1>${generic ? '欢迎回来' : `你好，${esc(name)}`}</h1>
        <p class="me-sub">${access.jury ? '<mark>评委版</mark>　两条路都可以用同一个知乎账号体验，进度分开保存。' : '你做过的都在这里，换手机、换电脑都能接着做。'}</p>
        <div class="me-grid${both ? ' is-two' : ''}">${cards}</div>
        ${both ? '' : `<p class="me-other"><a href="${firms.length ? '/ideas.html' : '/?home=1#start'}">${firms.length ? '还想找新产品？看看商机雷达' : '已经有产品了？开始一个出海项目'}</a></p>`}
      </main>
    </div>`
  if (me.user.avatar) {
    const img = new Image()
    img.alt = ''
    img.referrerPolicy = 'no-referrer'
    img.onload = () => app.querySelector('.me-ava')?.replaceChildren(img)
    img.src = me.user.avatar
  }
  app.querySelectorAll<HTMLElement>('[data-flags]').forEach((f) =>
    f.dataset.flags!.split(',').filter(Boolean).forEach((id) => {
      const m = marketById(id)
      if (m) f.append(flagStatic(flagOf(m), 'flag'))
    }),
  )
  app.querySelectorAll<HTMLButtonElement>('.me-firm').forEach((b) =>
    b.addEventListener('click', () => {
      const c = firms[Number(b.dataset.i)]
      openCompany(c)
      const course = coursesOf(c)[0]
      // un cours existe : on le rouvre ; sinon on reprend à la carte des marchés
      location.href = course ? `/studio.html?m=${encodeURIComponent(course)}` : '/map.html'
    }),
  )
  app.querySelector('.me-out')!.addEventListener('click', async () => {
    await fetch('/api/auth/logout', { method: 'POST' }).catch(() => undefined)
    location.href = '/?home=1'
  })
}

void paint()
// nouvel appareil : l'espace Zhihu descend juste après l'ouverture ; on redessine avec
window.addEventListener('sync:ready', () => void paint())
