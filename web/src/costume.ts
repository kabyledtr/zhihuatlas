// Le personnage habillé aux couleurs du marché choisi : béret pour la France, chapeau tyrolien pour
// l'Allemagne… C'est lui qui présente le cours et qui accompagne l'entreprise dans le studio.
//
// Une image par tenue, dans web/public/pet-country/<code>.webp (fond transparent, debout, tourné
// vers la droite, une baguette à la main). Tant qu'une image manque, on montre le personnage en
// béret et marinière (la tenue française, déjà découpée en couches pour l'accueil).

import type { Market } from './markets'
import { BERET, COSTUMES, mountMascot } from './mascot'

export interface Costume {
  /** code de la tenue : fr, de, us, gb, in, ou cn pour les villes de Chine */
  code: string
  country: string
  outfit: string
  src: string
}

const OUTFITS: Record<string, { country: string; outfit: string }> = {
  fr: { country: '法国', outfit: '贝雷帽和海魂衫' },
  de: { country: '德国', outfit: '蒂罗尔帽和皮短裤' },
  us: { country: '美国', outfit: '牛仔帽和格子衬衫' },
  gb: { country: '英国', outfit: '礼帽和风衣' },
  in: { country: '印度', outfit: '头巾和长衫' },
  cn: { country: '中国', outfit: '唐装' },
}

export function costumeOf(m: Market): Costume {
  const code = m.home ? 'cn' : m.id in OUTFITS ? m.id : 'fr'
  return { code, ...OUTFITS[code], src: `/pet-country/${code}.webp` }
}

/**
 * Affiche le personnage en tenue dans `host`. Renvoie une promesse résolue quand il est visible.
 * Image manquante : le personnage en béret (avec ses yeux qui suivent la souris).
 */
export function mountCostume(host: HTMLElement, c: Costume): Promise<void> {
  host.classList.add('costume')
  // tenue découpée en couches : il cligne des yeux et suit la souris du regard
  const layered = COSTUMES[c.code]
  if (layered) {
    host.classList.add('is-layered')
    mountMascot(host, layered)
    return new Promise((resolve) => {
      const img = new Image()
      img.onload = img.onerror = () => resolve()
      img.src = layered.pieces[0].src
    })
  }
  return new Promise((resolve) => {
    const img = new Image()
    img.className = 'costume-img'
    img.alt = ''
    img.draggable = false
    img.decoding = 'async'
    img.onload = () => {
      host.append(img)
      resolve()
    }
    img.onerror = () => {
      host.classList.add('is-fallback')
      mountMascot(host, BERET)
      resolve()
    }
    img.src = c.src
  })
}
