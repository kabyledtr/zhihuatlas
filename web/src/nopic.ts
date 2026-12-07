// « 暂无图片 » (demande de Flo) : quand un produit n'a pas de photo (site qui bloque, lien mort), on montre un cadre
// propre « pas de photo » à la place d'une case vide ou d'une image cassée.
// - nopic() : le cadre, à mettre là où la photo irait ;
// - une image produit qui ne charge pas est remplacée par ce même cadre (écouteur global, une seule fois).
import './nopic.css'

const ICON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="10" r="1.8"/><path d="m4 18 5-5 3.5 3.5L15 14l5 4.5"/><path d="M3 3l18 18"/></svg>'

/** le cadre « pas de photo » ; small = icône seule (petites vignettes) */
export const nopic = (small = false) =>
  `<div class="no-pic${small ? ' is-small' : ''}" role="img" aria-label="暂无图片">${ICON}${small ? '' : '<small>暂无图片</small>'}</div>`

/** les cadres photo produit où une image cassée devient « 暂无图片 » */
const BOXES = '.co-prod-img, .pp-img, .pd-img, .ls-product, .bd-item, .pd-photo, .cs-photo'
const SMALL = '.co-prod-img, .bd-item'

const w = window as unknown as { __nopic?: boolean }
if (!w.__nopic) {
  w.__nopic = true
  document.addEventListener(
    'error',
    (e) => {
      const img = e.target
      if (!(img instanceof HTMLImageElement) || !img.isConnected || !img.closest(BOXES)) return
      const t = document.createElement('template')
      t.innerHTML = nopic(!!img.closest(SMALL))
      img.replaceWith(t.content)
    },
    true,
  )
}
