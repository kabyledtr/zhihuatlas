// Les personnages du « 实战演练 », par pays (ou par ville pour la Chine) : une femme, un homme.
// Chacun a un prénom fixe et une couleur (les deux couleurs d'un pays sont dans le même ton).
//
// Images (générées par Amir), à déposer dans web/public/vn/<id du marché>/ :
//   bg.webp  — le décor (paysage, 16:9, ~1920×1080)
//   f.webp   — le personnage féminin (fond transparent, en buste ou à mi-corps, ~1000 px de haut)
//   m.webp   — le personnage masculin (idem)
// Tant qu'une image manque, l'écran prend le monument du pays et un portrait dessiné.

export interface CastMember {
  name: string
  color: string
}

export interface Cast {
  f: CastMember
  m: CastMember
}

export const CAST: Record<string, Cast> = {
  // à l'étranger
  de: { f: { name: 'Anna', color: '#8a63c9' }, m: { name: 'Lukas', color: '#5b63c9' } },
  fr: { f: { name: 'Camille', color: '#d76b8e' }, m: { name: 'Louis', color: '#b65f9e' } },
  us: { f: { name: 'Emily', color: '#e2735a' }, m: { name: 'Jake', color: '#d0563f' } },
  gb: { f: { name: 'Olivia', color: '#3f8fb4' }, m: { name: 'Oliver', color: '#3a6fae' } },
  in: { f: { name: 'Priya', color: '#e08a2e' }, m: { name: 'Arjun', color: '#c8692a' } },
  // en Chine (par ville)
  gz: { f: { name: '陈晓琳', color: '#e0606e' }, m: { name: '黄志伟', color: '#c94a57' } },
  sz: { f: { name: '林思雨', color: '#2fa3a3' }, m: { name: '张子豪', color: '#2b8597' } },
  hk: { f: { name: '何嘉欣', color: '#d4577a' }, m: { name: '梁家明', color: '#b5476c' } },
  mo: { f: { name: '欧咏琪', color: '#2f9e78' }, m: { name: '冯俊杰', color: '#2a8566' } },
  dg: { f: { name: '叶敏', color: '#4f8fd6' }, m: { name: '钟浩', color: '#3f74c0' } },
  fs: { f: { name: '梁雅婷', color: '#e08840' }, m: { name: '何锦华', color: '#c56f2e' } },
  bj: { f: { name: '王雪', color: '#c9474f' }, m: { name: '刘洋', color: '#a83a43' } },
  sh: { f: { name: '周佳怡', color: '#7b68d0' }, m: { name: '陆子轩', color: '#5f58b8' } },
  hz: { f: { name: '沈清', color: '#3a9e8c' }, m: { name: '吴越', color: '#2e8273' } },
  cd: { f: { name: '杨蓉', color: '#e06b4a' }, m: { name: '李川', color: '#c4553a' } },
  wh: { f: { name: '胡晓', color: '#4a8fc9' }, m: { name: '万磊', color: '#3c77b0' } },
  xa: { f: { name: '秦玥', color: '#b8783a' }, m: { name: '赵锐', color: '#9c6230' } },
}

/** couleur de Liu (la couleur de Zhihu) */
export const LIU_COLOR = '#1772f6'
/** couleur du joueur (« 你 ») */
export const ME_COLOR = '#475569'

/** hauteur du bord arrière de la table dans chaque décor (en pixels sur 1024, mesurée au milieu) :
 *  les personnages s'assoient derrière, la table repasse devant eux */
const TABLE_Y: Record<string, number> = { de: 565, fr: 566, us: 584, gb: 585, in: 604 }
export const tableY = (market: string) => TABLE_Y[market] ?? 575

export const castOf = (market: string): Cast => CAST[market] ?? CAST.de
export const vnAsset = (market: string, file: 'bg' | 'f' | 'm') => `/vn/${market}/${file}.webp`
