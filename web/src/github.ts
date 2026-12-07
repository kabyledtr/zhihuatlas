// Le bouton GitHub (l'icône seule), le même partout : accueil, /jury, /engine.
// Tant que le dépôt n'est pas public (GITHUB_URL vide), un clic affiche une petite bulle « 即将开源 » sous l'icône ;
// une fois l'adresse remplie ici, le bouton ouvre le dépôt dans un nouvel onglet, sur les trois pages à la fois.
import './github.css'

/** l'adresse du dépôt : à remplir quand il sera public */
export const GITHUB_URL = 'https://github.com/kabyledtr/zhihuatlas'

export const GH_SVG =
  '<svg viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M8 0a8 8 0 0 0-2.53 15.59c.4.07.55-.17.55-.38v-1.33c-2.23.48-2.7-1.07-2.7-1.07-.36-.92-.89-1.17-.89-1.17-.73-.5.06-.49.06-.49.8.06 1.23.83 1.23.83.71 1.22 1.87.87 2.33.66.07-.52.28-.87.5-1.07-1.78-.2-3.65-.89-3.65-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82a7.6 7.6 0 0 1 4 0c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.28.82 2.15 0 3.07-1.87 3.75-3.66 3.95.29.25.54.73.54 1.48v2.2c0 .21.15.46.55.38A8 8 0 0 0 8 0z"/></svg>'

/** le bouton ; `cls` = la classe de placement de la page (gh-link, jr-gh, ep-gh) */
export const githubButton = (cls: string) =>
  GITHUB_URL
    ? `<a class="gh-btn ${cls}" href="${GITHUB_URL}" target="_blank" rel="noopener" aria-label="GitHub 代码仓库" title="GitHub 代码仓库">${GH_SVG}</a>`
    : `<a class="gh-btn ${cls}" href="#github" role="button" aria-label="GitHub（即将开源）" title="GitHub（即将开源）" data-soon="代码仓库整理中，即将开源">${GH_SVG}</a>`

/** sans adresse : le clic montre la bulle « 即将开源 » (2,6 s) au lieu de changer de page */
export function mountGithub(root: ParentNode = document) {
  root.querySelectorAll<HTMLAnchorElement>('.gh-btn[data-soon]').forEach((a) => {
    let t = 0
    a.addEventListener(
      'click',
      (e) => {
        e.preventDefault()
        e.stopImmediatePropagation()
        a.classList.remove('is-soon')
        void a.offsetWidth
        a.classList.add('is-soon')
        clearTimeout(t)
        t = window.setTimeout(() => a.classList.remove('is-soon'), 2600)
      },
      { capture: true },
    )
  })
}
