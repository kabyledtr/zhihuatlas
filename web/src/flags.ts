// Drapeaux dessinés en SVG (pas d'images à télécharger, pas d'emoji : ils s'affichent pareil partout,
// y compris sur Windows), et un drapeau qui flotte : l'image découpée en bandes qui ondulent.

import './flags.css'

const star = (cx: number, cy: number, r: number, rot = 0) => {
  const pts: string[] = []
  for (let i = 0; i < 10; i++) {
    const a = ((i * 36 - 90 + rot) * Math.PI) / 180
    const rr = i % 2 ? r * 0.382 : r
    pts.push(`${(cx + Math.cos(a) * rr).toFixed(2)},${(cy + Math.sin(a) * rr).toFixed(2)}`)
  }
  return `<polygon points="${pts.join(' ')}" fill="#ffde00"/>`
}

const FLAGS: Record<string, string> = {
  CN: `<rect width="30" height="20" fill="#de2910"/>${star(5, 5, 3)}${star(10, 2, 1, 23)}${star(12, 4, 1, 46)}${star(12, 7, 1, 70)}${star(10, 9, 1, 21)}`,
  US: `<rect width="30" height="20" fill="#fff"/>${[0, 2, 4, 6, 8, 10, 12].map((i) => `<rect y="${(i * 20) / 13}" width="30" height="${20 / 13}" fill="#b22234"/>`).join('')}<rect width="12" height="${(7 * 20) / 13}" fill="#3c3b6e"/>${[0, 1, 2, 3].map((r) => [0, 1, 2, 3, 4].map((c) => `<circle cx="${1.4 + c * 2.3 + (r % 2) * 1.1}" cy="${1.4 + r * 2.3}" r=".45" fill="#fff"/>`).join('')).join('')}`,
  FR: '<rect width="10" height="20" fill="#0055a4"/><rect x="10" width="10" height="20" fill="#fff"/><rect x="20" width="10" height="20" fill="#ef4135"/>',
  DE: '<rect width="30" height="7" fill="#000"/><rect y="6.67" width="30" height="6.67" fill="#dd0000"/><rect y="13.33" width="30" height="6.67" fill="#ffce00"/>',
  GB: '<rect width="30" height="20" fill="#012169"/><path d="M0 0 30 20M30 0 0 20" stroke="#fff" stroke-width="4"/><path d="M0 0 30 20M30 0 0 20" stroke="#c8102e" stroke-width="1.4"/><path d="M15 0v20M0 10h30" stroke="#fff" stroke-width="6"/><path d="M15 0v20M0 10h30" stroke="#c8102e" stroke-width="3.4"/>',
  IN: '<rect width="30" height="6.67" fill="#ff9933"/><rect y="6.67" width="30" height="6.67" fill="#fff"/><rect y="13.33" width="30" height="6.67" fill="#138808"/><circle cx="15" cy="10" r="2.3" fill="none" stroke="#000080" stroke-width=".5"/><circle cx="15" cy="10" r=".5" fill="#000080"/>',
}

/** le drapeau en SVG (chaîne), ou null si on ne l'a pas */
export function flagSvg(code: string): string | null {
  const body = FLAGS[code]
  return body ? `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 30 20" preserveAspectRatio="none">${body}</svg>` : null
}

const dataUrl = (svg: string) => `url("data:image/svg+xml,${encodeURIComponent(svg)}")`

/** petit drapeau immobile (listes) */
export function flagStatic(code: string, cls = 'flag'): HTMLElement {
  const el = document.createElement('span')
  el.className = cls
  const svg = flagSvg(code)
  if (svg) el.style.backgroundImage = dataUrl(svg)
  return el
}

/** drapeau qui flotte : bandes verticales qui ondulent chacune un peu après la précédente.
    Chaque bande est le drapeau ENTIER, dont on ne montre qu'une tranche (clip-path) qui déborde d'un demi-pixel sur
    ses voisines : les images restent parfaitement alignées, sans fente entre les bandes ni marche sur les rayures. */
export function flagWaving(code: string, cls = 'flag-wave'): HTMLElement {
  const el = document.createElement('span')
  el.className = cls
  const svg = flagSvg(code)
  if (!svg) return el
  const n = 24
  const url = dataUrl(svg)
  for (let i = 0; i < n; i++) {
    const s = document.createElement('i')
    s.style.backgroundImage = url
    const l = (i / n) * 100
    const r = 100 - ((i + 1) / n) * 100
    s.style.clipPath = `inset(0 ${i === n - 1 ? '0' : `calc(${r}% - 0.5px)`} 0 ${i === 0 ? '0' : `calc(${l}% - 0.5px)`})`
    s.style.setProperty('--k', String(i))
    el.append(s)
  }
  return el
}
