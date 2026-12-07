// Les pièces de la tenue qui volent jusqu'au personnage pendant sa transformation (carte → studio) :
// un chapeau, un accessoire, un petit drapeau. Dessinées en SVG, simples et nettes.

const HATS: Record<string, string> = {
  // béret bleu marine
  fr: `<svg viewBox="0 0 100 60"><ellipse cx="50" cy="38" rx="44" ry="17" fill="#22336b"/><ellipse cx="46" cy="32" rx="38" ry="15" fill="#2c4185"/><ellipse cx="38" cy="27" rx="18" ry="6" fill="#4a62a8" opacity=".55"/><rect x="47" y="10" width="5" height="10" rx="2.5" fill="#22336b"/></svg>`,
  // chapeau tyrolien vert, ruban noir-rouge-or, plume blanche
  de: `<svg viewBox="0 0 100 60"><path d="M6 46c10-6 78-6 88 0-6 7-82 7-88 0Z" fill="#2f5d3a"/><path d="M24 44c0-20 8-34 26-34s26 14 26 34Z" fill="#3e7a4b"/><path d="M24 40h52v5H24Z" fill="#111"/><path d="M24 40h52v1.8H24Z" fill="#d1242a"/><path d="M24 43.2h52V45H24Z" fill="#f3c300"/><path d="M70 40c10-10 18-24 16-30-8 4-16 16-18 28Z" fill="#fff" stroke="#d8dde6" stroke-width="1"/></svg>`,
  // chapeau de cow-boy
  us: `<svg viewBox="0 0 100 60"><path d="M2 40c8 10 22 12 48 12s40-2 48-12c-10 4-24 6-48 6S12 44 2 40Z" fill="#a8743f"/><path d="M26 44c-2-14 2-30 10-32 6-1 9 6 14 6s8-7 14-6c8 2 12 18 10 32Z" fill="#c48a4c"/><path d="M26 38h48v5H26Z" fill="#6b4320"/></svg>`,
  // chapeau melon noir
  gb: `<svg viewBox="0 0 100 60"><path d="M10 46c6-4 74-4 80 0-4 6-76 6-80 0Z" fill="#1a1a1f"/><path d="M24 44c0-22 10-34 26-34s26 12 26 34Z" fill="#26262d"/><path d="M24 38h52v6H24Z" fill="#7a1a24"/><ellipse cx="40" cy="22" rx="8" ry="5" fill="#fff" opacity=".12"/></svg>`,
  // turban safran avec un bijou
  in: `<svg viewBox="0 0 100 60"><path d="M12 48c0-24 16-40 38-40s38 16 38 40c-12 4-64 4-76 0Z" fill="#f08a1c"/><path d="M14 40c18-14 50-20 72-6" stroke="#d96f0b" stroke-width="5" fill="none"/><path d="M14 30c22-10 48-12 66 2" stroke="#ffb04a" stroke-width="4" fill="none"/><circle cx="50" cy="26" r="6" fill="#e0263a" stroke="#ffd34d" stroke-width="2"/><path d="M50 20c4-8 10-12 14-12-2 6-8 10-14 12Z" fill="#fff"/></svg>`,
  // calotte chinoise rouge et noire, petit bouton rouge
  cn: `<svg viewBox="0 0 100 60"><path d="M16 48c0-22 15-36 34-36s34 14 34 36Z" fill="#1d1d24"/><path d="M50 12v36M33 16l6 32M67 16l-6 32" stroke="#3a3a46" stroke-width="1.5"/><path d="M14 44h72v6H14Z" fill="#b3122a"/><circle cx="50" cy="10" r="6" fill="#d61f3a"/></svg>`,
}

const EXTRAS: Record<string, string> = {
  // foulard rouge noué
  fr: `<svg viewBox="0 0 60 40"><path d="M4 10c16 8 36 8 52 0l-2 8c-14 6-34 6-48 0Z" fill="#d9262c"/><circle cx="30" cy="20" r="6" fill="#c11f26"/><path d="M26 24 18 38l10-4 4-8ZM34 24l8 14-10-4-2-8Z" fill="#d9262c"/></svg>`,
  // bretzel
  de: `<svg viewBox="0 0 60 40"><path d="M30 34C14 34 6 26 8 16s14-12 20-4 4 18-6 16M30 34c16 0 24-8 22-18s-14-12-20-4-4 18 6 16" fill="none" stroke="#a5652a" stroke-width="6" stroke-linecap="round"/><circle cx="16" cy="16" r="1.2" fill="#fff"/><circle cx="44" cy="15" r="1.2" fill="#fff"/><circle cx="30" cy="28" r="1.2" fill="#fff"/></svg>`,
  // étoile de shérif
  us: `<svg viewBox="0 0 60 40"><path d="m30 2 6 11 12-2-7 10 7 10-12-2-6 11-6-11-12 2 7-10-7-10 12 2Z" fill="#f2b632" stroke="#c98e12" stroke-width="1.5"/><circle cx="30" cy="21" r="5" fill="#ffd66a"/></svg>`,
  // nœud papillon
  gb: `<svg viewBox="0 0 60 40"><path d="M30 20 6 6v28ZM30 20l24-14v28Z" fill="#1f3a8a"/><path d="M30 20 6 6l4 14-4 14ZM30 20l24-14-4 14 4 14Z" fill="#d1242a" opacity=".85"/><rect x="25" y="14" width="10" height="12" rx="3" fill="#152c6e"/></svg>`,
  // guirlande de fleurs
  in: `<svg viewBox="0 0 60 40">${[6, 14, 22, 30, 38, 46, 54].map((x, i) => `<circle cx="${x}" cy="${12 + Math.sin((i / 6) * Math.PI) * 18}" r="6" fill="${i % 2 ? '#ffb020' : '#ff7a1a'}"/>`).join('')}</svg>`,
  // nœud chinois rouge
  cn: `<svg viewBox="0 0 60 40"><path d="M30 4 40 14 30 24 20 14Z" fill="#d61f3a"/><path d="m30 8 6 6-6 6-6-6Z" fill="none" stroke="#ffd34d" stroke-width="1.5"/><path d="M26 24h8l-2 14h-4Z" fill="#d61f3a"/><path d="M28 26v12M30 26v12M32 26v12" stroke="#ffd34d" stroke-width=".8"/></svg>`,
}

/** salut dans la langue du pays, pour rire */
export const HELLO: Record<string, string> = {
  fr: 'Bonjour !',
  de: 'Guten Tag!',
  us: 'Hey there!',
  gb: 'Hello there!',
  in: 'Namaste!',
  cn: '你好呀！',
}

export const hatSvg = (code: string) => HATS[code] ?? HATS.fr
export const extraSvg = (code: string) => EXTRAS[code] ?? EXTRAS.fr
