// Le logo ZhihuAtlas (探界), le même sur toutes les pages : le globe et l'avion, « Zhihu », puis « Atlas » qui
// se transforme en « 探界 » et revient (logo.css). Les images sont dans public/brand/.
import './logo.css'

// le petit « pop » d'arrivée du logo (avant la boucle de logo.css) : sur l'accueil, et une fois
// par visite sur les autres pages (pas à chaque changement de page)
const intro = (() => {
  const home = /^\/(index\.html)?$/.test(location.pathname)
  try {
    const seen = sessionStorage.getItem('zl-intro') === '1'
    sessionStorage.setItem('zl-intro', '1')
    return home || !seen
  } catch {
    return home
  }
})()

export const LOGO = `<span class="zl${intro ? ' is-intro' : ''}" role="img" aria-label="ZhihuAtlas 探界"><img class="zl-globe" src="/brand/globe.webp?v=3" alt="" draggable="false" /><span class="zl-word"><span class="zl-zhihu"></span><span class="zl-swap"><img class="zl-atlas" src="/brand/atlas.webp?v=3" alt="" draggable="false" /><img class="zl-cn" src="/brand/tanjie.webp" alt="" draggable="false" /></span></span></span>`
