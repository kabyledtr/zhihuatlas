// /login : se connecter avec Zhihu (seul moyen de connexion). Déjà connecté : on part direct sur 我的空间 (/me).
import './sync'
import './logo.css'
import './me.css'
import { LOGO } from './logo'
import { zhihuMe, goLinkZhihu } from './zhihu'

const app = document.querySelector<HTMLElement>('#app')!
const back = new URLSearchParams(location.search).get('next') ?? '/me'
const next = back.startsWith('/') && !back.startsWith('//') ? back : '/me'

void zhihuMe().then((me) => {
  if (me.linked) return location.replace(next)
  app.innerHTML = `
    <main class="lg">
      <a class="lg-logo" href="/?home=1">${LOGO}</a>
      <span class="lg-liu" aria-hidden="true"><img src="/pet-wave/body.webp" alt="" draggable="false" /><img src="/pet-wave/eye-open.webp" alt="" draggable="false" /></span>
      <h1>登录知乎探界</h1>
      <p>用你的知乎账号登录。你做过的出海课、找到的商机都会跟着账号走，换手机、换电脑都能接着做。</p>
      <button type="button" class="lg-go"><b>知</b>用知乎登录</button>
      <small>只读取你的知乎昵称和头像，不会替你发任何内容。</small>
    </main>`
  app.querySelector('.lg-go')!.addEventListener('click', () => goLinkZhihu(next))
})
