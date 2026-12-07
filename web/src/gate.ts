// Accueil : se connecter avec Zhihu, ou entrer sans compte.
// Pas encore relié : une petite fenêtre propose « 用知乎账号登录 » (page d'autorisation Zhihu, puis retour ici)
// ou « 先随便看看 » (on entre directement ; ce choix est retenu dans ce navigateur).
// Déjà relié, retour d'un refus (« zhihu=error ») ou serveur injoignable : rien ne s'affiche.
import './gate.css'
import { goLinkZhihu, zhihuReturn } from './zhihu'
import { LOGO } from './logo'

const GUEST = 'zl-guest'

export function zhihuGate() {
  if (zhihuReturn() === 'error') return
  try {
    if (localStorage.getItem(GUEST) === '1') return
  } catch {
    // stockage indisponible : on pose la question à chaque fois
  }
  fetch('/api/auth/me')
    .then((r) => (r.ok ? (r.json() as Promise<{ linked: boolean }>) : null))
    .catch(() => null)
    .then((me) => {
      if (me && !me.linked) open()
    })
}

function open() {
  const box = document.createElement('div')
  box.className = 'zg'
  box.setAttribute('role', 'dialog')
  box.setAttribute('aria-modal', 'true')
  box.setAttribute('aria-labelledby', 'zg-t')
  box.innerHTML = `
    <div class="zg-card">
      <div class="zg-logo">${LOGO}</div>
      <h2 class="zg-t" id="zg-t">欢迎来到知乎探界</h2>
      <p class="zg-p">用知乎账号登录，刘看山能读懂你的收藏，帮你找到更准的机会。</p>
      <button type="button" class="zg-login"><span class="zg-zhi" aria-hidden="true">知</span>用知乎账号登录</button>
      <button type="button" class="zg-skip">先随便看看 <span aria-hidden="true">→</span></button>
    </div>`
  document.body.appendChild(box)
  document.documentElement.classList.add('zg-on')
  requestAnimationFrame(() => box.classList.add('is-in'))

  const login = box.querySelector<HTMLButtonElement>('.zg-login')!
  login.focus({ preventScroll: true })
  login.addEventListener('click', () => {
    login.disabled = true
    goLinkZhihu(location.pathname + location.search + location.hash)
  })
  const skip = () => {
    try {
      localStorage.setItem(GUEST, '1')
    } catch {
      // tant pis : la fenêtre reviendra à la prochaine visite
    }
    box.classList.remove('is-in')
    document.documentElement.classList.remove('zg-on')
    window.setTimeout(() => box.remove(), 350)
  }
  box.querySelector('.zg-skip')!.addEventListener('click', skip)
  box.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') skip()
  })
}
