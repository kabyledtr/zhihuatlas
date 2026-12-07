// Accueil : la vidéo de présentation (74 s, web/public/intro/).
//  - ordinateur : le bouton « ▶ 第一次来？先看介绍 74 秒 » sous les boutons du haut ouvre un lecteur : une carte au
//    bord noir et à l'ombre décalée (comme le reste du site), aux commandes du site, une croix ronde ; Échap, la croix ou un clic à côté
//    ferment.
//  - téléphone : pas de bouton ; une carte vidéo est posée sous les boutons (le champ du site reste l'élément principal),
//    avec 刘看山 accroché au coin haut-droit qui fait coucou (comme la carte 实战演练 du studio). Elle se lit sur place.
// Léger : rien n'est téléchargé avant le clic (preload="none", image d'attente de 23 Ko) ; le téléphone reçoit la
// version 720p (7 Mo) au lieu de la 1080p (14 Mo).

import './intro-video.css'

const V = '?v=1'
const SRC = `/intro/intro.mp4${V}`
const SRC_SMALL = `/intro/intro-720.mp4${V}`
const POSTER = `/intro/intro-poster.webp${V}`
/** durée réelle de la vidéo, dite en secondes */
const LEN = '74 秒'
/** volume au départ */
const VOLUME = 0.3
const small = () => window.matchMedia('(max-width: 720px)').matches
const srcFor = () => (small() ? SRC_SMALL : SRC)

// le triangle est centré sur son centre de gravité (8, 8) : il paraît bien au milieu du disque
const PLAY_SVG = '<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path d="M5.6 3.4v9.2L13 8z" /></svg>'
const PAUSE_SVG = '<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path d="M4.5 3h2.6v10H4.5zM8.9 3h2.6v10H8.9z" /></svg>'
const VOL_SVG = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path class="iv-fill" d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" /><path class="iv-wave" d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" /></svg>'
const MUTE_SVG = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path class="iv-fill" d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" /><path class="iv-wave" d="m16 9.5 5 5M21 9.5l-5 5" /></svg>'
const FS_SVG = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path class="iv-wave" d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" /></svg>'

/** les commandes du lecteur, dans le style du site : gros bouton lecture au milieu, barre en bas (lecture, secondes,
 *  progression, volume à 30 % au départ, plein écran) ; la barre s'efface pendant la lecture quand la souris ne bouge pas */
/** 74 → « 1:14 » */
const mmss = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`

function mountControls(box: HTMLElement, video: HTMLVideoElement) {
  video.controls = false
  video.volume = VOLUME
  box.insertAdjacentHTML(
    'beforeend',
    `<button class="iv-big" type="button" aria-label="播放">${PLAY_SVG}</button>
    <div class="iv-ctl">
      <button class="iv-pp" type="button" aria-label="播放">${PLAY_SVG}</button>
      <span class="iv-time">0:00 / 1:14</span>
      <input class="iv-seek iv-range" type="range" min="0" max="1000" value="0" step="1" aria-label="进度" />
      <span class="iv-vol">
        <button class="iv-mute" type="button" aria-label="静音">${VOL_SVG}</button>
        <input class="iv-volr iv-range" type="range" min="0" max="100" value="${VOLUME * 100}" aria-label="音量" />
      </span>
      <button class="iv-fs" type="button" aria-label="全屏">${FS_SVG}</button>
    </div>`,
  )
  const $ = <T extends HTMLElement>(c: string) => box.querySelector<T>(c)!
  const big = $<HTMLButtonElement>('.iv-big')
  const pp = $<HTMLButtonElement>('.iv-pp')
  const time = $('.iv-time')
  const seek = $<HTMLInputElement>('.iv-seek')
  const mute = $<HTMLButtonElement>('.iv-mute')
  const volr = $<HTMLInputElement>('.iv-volr')
  const fill = (r: HTMLInputElement) => r.style.setProperty('--p', `${(Number(r.value) / Number(r.max)) * 100}%`)
  fill(volr)
  const toggle = () => (video.paused ? void video.play().catch(() => {}) : video.pause())
  const sync = () => {
    const on = !video.paused
    box.classList.toggle('is-playing', on)
    pp.innerHTML = on ? PAUSE_SVG : PLAY_SVG
    pp.setAttribute('aria-label', on ? '暂停' : '播放')
  }
  video.addEventListener('play', sync)
  video.addEventListener('pause', sync)
  video.addEventListener('ended', sync)
  video.addEventListener('timeupdate', () => {
    const d = video.duration || 74
    time.textContent = `${mmss(video.currentTime)} / ${mmss(d)}`
    if (!seeking) {
      seek.value = String(Math.round((video.currentTime / d) * 1000))
      fill(seek)
    }
  })
  let seeking = false
  seek.addEventListener('input', () => {
    seeking = true
    fill(seek)
    video.currentTime = (Number(seek.value) / 1000) * (video.duration || 74)
  })
  seek.addEventListener('change', () => (seeking = false))
  const volSync = () => {
    const v = video.muted ? 0 : video.volume
    volr.value = String(Math.round(v * 100))
    fill(volr)
    mute.innerHTML = v === 0 ? MUTE_SVG : VOL_SVG
    mute.setAttribute('aria-label', v === 0 ? '打开声音' : '静音')
  }
  volr.addEventListener('input', () => {
    video.volume = Number(volr.value) / 100
    video.muted = video.volume === 0
  })
  video.addEventListener('volumechange', volSync)
  mute.addEventListener('click', () => {
    if (video.muted || video.volume === 0) {
      video.muted = false
      if (video.volume === 0) video.volume = VOLUME
    } else video.muted = true
  })
  big.addEventListener('click', toggle)
  pp.addEventListener('click', toggle)
  video.addEventListener('click', toggle)
  $('.iv-fs').addEventListener('click', () => {
    if (document.fullscreenElement) void document.exitFullscreen()
    else void box.requestFullscreen?.().catch(() => {})
  })
  // la barre s'efface pendant la lecture quand on ne bouge plus
  let idle = 0
  const wake = () => {
    box.classList.remove('is-idle')
    clearTimeout(idle)
    idle = window.setTimeout(() => !video.paused && box.classList.add('is-idle'), 2200)
  }
  box.addEventListener('pointermove', wake)
  box.addEventListener('pointerdown', wake)
  video.addEventListener('play', wake)
  // clavier : espace = lecture / pause
  box.addEventListener('keydown', (e) => {
    if (e.key === ' ' && (e.target as HTMLElement).tagName !== 'INPUT') {
      e.preventDefault()
      toggle()
    }
  })
}

export const INTRO_BTN = `
  <button class="iv-btn reveal" style="--d:13" type="button" aria-haspopup="dialog">
    <span class="iv-t"><b>第一次来？看 ${LEN}介绍视频</b></span>
    <span class="iv-play" aria-hidden="true">${PLAY_SVG}</span>
  </button>`

/** téléphone : la carte vidéo sous les boutons, 刘看山 accroché au coin */
export const INTRO_CARD = `
  <div class="iv-card-wrap reveal" style="--d:14">
    <span class="iv-card-liu" aria-hidden="true"><img src="/pet-wave/body.webp" alt="" draggable="false" /><img class="iv-card-eye" src="/pet-wave/eye-open.webp" alt="" draggable="false" /><img class="iv-card-shut" src="/pet-wave/eye-closed.webp" alt="" draggable="false" /></span>
    <div class="iv-card">
      <video class="iv-card-video" playsinline preload="none" poster="${POSTER}"></video>
      <button class="iv-card-play" type="button" aria-label="播放介绍视频（${LEN}）">
        <span class="iv-pill"><span class="iv-t"><b>第一次来？看 ${LEN}介绍视频</b></span><span class="iv-play">${PLAY_SVG}</span></span>
      </button>
    </div>
  </div>`

/** la carte du téléphone : un toucher lance la vidéo sur place */
export function mountIntroCard(wrap: HTMLElement | null) {
  if (!wrap) return
  const card = wrap.querySelector<HTMLElement>('.iv-card')!
  const video = wrap.querySelector<HTMLVideoElement>('.iv-card-video')!
  const play = wrap.querySelector<HTMLButtonElement>('.iv-card-play')!
  let ready = false
  play.addEventListener('click', () => {
    if (!video.getAttribute('src')) video.src = SRC_SMALL
    if (!ready) {
      ready = true
      mountControls(card, video)
    }
    card.classList.add('is-on')
    video.play().catch(() => {})
  })
  video.addEventListener('error', () => {
    card.classList.remove('is-on')
    card.classList.add('is-missing')
    play.querySelector('small')!.textContent = '视频暂时打不开'
  })
}

/** `o` : une autre vidéo dans le même lecteur (la visite guidée du menu) ; `soon` = ce qu'on dit si le fichier n'est pas encore là */
/** `path` : l'adresse du lecteur ouvert (/demo). Ouvrir le lecteur met cette adresse dans la barre, le fermer
 *  revient à l'accueil, et arriver directement sur cette adresse ouvre le lecteur (lien à partager). */
export function mountIntroVideo(btn: HTMLElement, o: { src?: string; label?: string; soon?: [string, string]; path?: string } = {}) {
  const dlg = document.createElement('dialog')
  dlg.className = 'iv'
  dlg.setAttribute('aria-label', o.label ?? '探界介绍视频')
  dlg.innerHTML = `
    <button class="iv-x" type="button" aria-label="关闭">
      <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
    </button>
    <div class="iv-box">
      <video class="iv-video" playsinline preload="none"${o.src ? '' : ` poster="${POSTER}"`}></video>
      <div class="iv-wait" hidden>
        <b>${o.soon?.[0] ?? '视频暂时打不开'}</b>
        <span>${o.soon?.[1] ?? '稍后再试，或者直接在上面输入你的网站。'}</span>
      </div>
    </div>`
  document.body.append(dlg)

  const video = dlg.querySelector<HTMLVideoElement>('.iv-video')!
  mountControls(dlg.querySelector<HTMLElement>('.iv-box')!, video)
  if (o.src) dlg.querySelector('.iv-time')!.textContent = '0:00'
  const wait = dlg.querySelector<HTMLElement>('.iv-wait')!
  const missing = () => {
    video.hidden = true
    wait.hidden = false
    dlg.querySelector('.iv-box')!.classList.add('is-missing')
  }
  video.addEventListener('error', missing)

  const here = () => !!o.path && location.pathname.replace(/\.html$/, '') === o.path
  let pushed = false
  const open = () => {
    if (!video.getAttribute('src')) video.src = o.src ?? srcFor()
    video.play().catch(() => {})
    if (!dlg.open) dlg.showModal()
    document.documentElement.classList.add('iv-open')
    if (o.path && !here()) {
      history.pushState({ iv: o.path }, '', o.path + location.hash)
      pushed = true
    }
  }
  const close = () => {
    video.pause()
    dlg.close()
  }
  dlg.addEventListener('close', () => {
    video.pause()
    document.documentElement.classList.remove('iv-open')
    // l'adresse revient à l'accueil : en arrière si c'est nous qui avions mis /demo, sinon on la remplace
    if (here()) {
      if (pushed) history.back()
      else history.replaceState(null, '', '/' + location.search + location.hash)
      pushed = false
    }
  })
  if (o.path) {
    // bouton « retour » du navigateur pendant la lecture : on ferme le lecteur
    window.addEventListener('popstate', () => {
      if (!here() && dlg.open) {
        pushed = false
        close()
      } else if (here() && !dlg.open) open()
    })
    if (here()) open()
  }
  btn.addEventListener('click', (e) => {
    e.preventDefault()
    open()
  })
  dlg.querySelector('.iv-x')!.addEventListener('click', close)
  // un clic à côté de la carte ferme
  dlg.addEventListener('click', (e) => {
    if (e.target === dlg) close()
  })
}

/** un grand lecteur posé dans la page (page du jury) : l'image d'attente et le gros bouton ; la vidéo se lit sur
 *  place, rien n'est téléchargé avant le premier clic */
export function mountIntroInline(box: HTMLElement) {
  box.classList.add('iv-box')
  box.innerHTML = `<video class="iv-video" playsinline preload="none" poster="${POSTER}" aria-label="介绍视频（${LEN}）"></video>`
  const video = box.querySelector<HTMLVideoElement>('video')!
  // la source n'est posée qu'au premier clic (avant que les commandes lancent la lecture)
  box.addEventListener('click', () => !video.getAttribute('src') && (video.src = srcFor()), { capture: true })
  mountControls(box, video)
}
