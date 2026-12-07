// En-tête de l'accueil, en haut à droite, dans le même style que « 演示 » (du texte, sans bouton) :
// « 登录 » (/login, connexion avec Zhihu), ou, une fois connecté, la photo du compte et « 我的空间 » (/me).
// Après la connexion, on revient sur la page d'où l'on venait ; une personne connectée reste sur l'accueil
// (我的空间 est à un clic, en haut à droite).

import { zhihuMe } from './zhihu'

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

export async function mountNavLogin(box: HTMLElement) {
  const params = new URLSearchParams(location.search)
  // ancien paramètre « rester sur l'accueil » (/?home=1) : retiré de l'adresse
  if (params.has('home')) {
    params.delete('home')
    history.replaceState(null, '', location.pathname + (params.size ? `?${params}` : '') + location.hash)
  }
  const me = await zhihuMe()
  if (!me.linked || !me.user) {
    // après la connexion, on revient sur cette page (pas sur 我的空间)
    const here = location.pathname + location.search + location.hash
    box.innerHTML = `<a class="fav-link nav-login" href="/login?next=${encodeURIComponent(here)}">登录</a>`
    return
  }
  const name = me.user.name.replace(/（模拟）$/, '')
  box.innerHTML = `<a class="fav-link nav-me-link" href="/me" title="${esc(name)}"><span class="nav-me-ava">${esc([...name.trim()][0] ?? '知')}</span><span>我的空间</span></a>`
  if (me.user.avatar) {
    const img = new Image()
    img.alt = ''
    img.referrerPolicy = 'no-referrer'
    img.onload = () => box.querySelector('.nav-me-ava')!.replaceChildren(img)
    img.src = me.user.avatar
  }
}
