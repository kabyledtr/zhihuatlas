// Page seule « 我的知乎收藏 » (/zhihu.html). Si la personne a déjà un projet (une fiche d'entreprise sur cet
// appareil), les favoris sont un compartiment du studio, avec la barre latérale : on l'y envoie. Sinon (parcours
// « 还没有生意 », pas encore de studio), la page s'affiche seule.

import './sync'
import './style.css'
import { loadDraft } from './journey'
import { mountFavorites } from './favorites'

if (loadDraft()) location.replace(`/studio.html${location.search}#favorites`)
else mountFavorites(document.querySelector<HTMLDivElement>('#app')!)
