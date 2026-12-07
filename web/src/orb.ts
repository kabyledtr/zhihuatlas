// La « thinking orb » (paquet thinking-orbs, composant React) : on la monte dans un petit conteneur,
// sans React ailleurs dans le site. Renvoie de quoi la retirer proprement.

import { createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { ThinkingOrb } from 'thinking-orbs'

type OrbState = 'working' | 'searching' | 'solving' | 'listening' | 'connecting' | 'weaving' | 'composing' | 'breathing' | 'shaping'

export function mountOrb(host: HTMLElement, state: OrbState = 'searching', size: 20 | 64 = 20) {
  const root = createRoot(host)
  root.render(createElement(ThinkingOrb, { state, size }))
  return () => root.unmount()
}
