// Photos de produits plus propres : on récupère l'image par notre serveur (/api/img), puis
// 1. si le bord de la photo est un fond uni et clair (blanc, gris très pâle), on le rend transparent
//    en partant des bords (l'intérieur du produit, même blanc, n'est pas touché) ;
// 2. on recadre sur le produit, avec une petite marge, pour que tous aient la même place.
// Une photo « d'ambiance » (fond non uni) est gardée telle quelle, juste recadrée.

const cache = new Map<string, Promise<string>>()
const SIZE = 640

/** `size` : la plus grande dimension du résultat (640 par défaut ; plus pour une grande vitrine) */
export function cleanImage(src: string, size = SIZE): Promise<string> {
  const key = `${size}|${src}`
  let p = cache.get(key)
  if (!p) {
    p = work(src, size).catch(() => src)
    cache.set(key, p)
  }
  return p
}

/** la plus grande version d'une photo de boutique Shopify (les autres adresses sont gardées telles quelles) */
export function bigImage(u: string, width = 800): string {
  try {
    const x = new URL(u)
    if (/cdn\.shopify\.com$/.test(x.hostname) || x.pathname.includes('/cdn/shop/')) {
      x.searchParams.set('width', String(width))
      return x.toString()
    }
  } catch {
    /* adresse illisible : on la garde telle quelle */
  }
  return u
}

function load(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.decoding = 'async'
    img.onload = () => resolve(img)
    img.onerror = reject
    img.src = url
  })
}

async function work(src: string, size: number): Promise<string> {
  const img = await load(`/api/img?u=${encodeURIComponent(src)}`)
  let r = cut(img, img.naturalWidth, img.naturalHeight, size)
  // une carte grise posée sur un fond blanc : le blanc est parti, la carte reste ; on refait un
  // passage sur ce qui reste quand son bord est encore un fond uni
  if (r.removed) {
    const again = cut(r.canvas, r.canvas.width, r.canvas.height, size)
    if (again.removed) r = again
  }
  const out = r.canvas
  const pad = Math.round(Math.max(out.width, out.height) * (r.removed ? 0.04 : 0))
  const fin = document.createElement('canvas')
  fin.width = out.width + pad * 2
  fin.height = out.height + pad * 2
  fin.getContext('2d')!.drawImage(out, pad, pad)
  const blob = await new Promise<Blob | null>((ok) => fin.toBlob(ok, 'image/webp', 0.9))
  return blob ? URL.createObjectURL(blob) : fin.toDataURL()
}

/** un passage : fond retiré (s'il y en a un) et recadrage serré sur le produit, sans marge */
function cut(source: CanvasImageSource, sw: number, sh: number, size = SIZE): { canvas: HTMLCanvasElement; removed: boolean } {
  const k = Math.min(1, size / Math.max(sw, sh))
  const w = Math.max(1, Math.round(sw * k))
  const h = Math.max(1, Math.round(sh * k))
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const g = c.getContext('2d', { willReadFrequently: true })!
  g.drawImage(source, 0, 0, w, h)
  const data = g.getImageData(0, 0, w, h)
  const px = data.data

  // --- le fond : la couleur du bord, si elle est presque partout la même et claire ---
  const border: number[] = []
  for (let x = 0; x < w; x++) border.push(x, (h - 1) * w + x)
  for (let y = 0; y < h; y++) border.push(y * w, y * w + w - 1)
  // déjà détourée : le bord est vraiment transparent (un liseré à moitié transparent ne compte pas)
  const hasAlpha = border.filter((i) => px[i * 4 + 3] < 40).length > border.length * 0.5
  const opaque = border.filter((i) => px[i * 4 + 3] > 100)
  let bg: [number, number, number] | null = null
  if (!hasAlpha && opaque.length) {
    const ch = (o: number) => opaque.map((i) => px[i * 4 + o]).sort((a, b) => a - b)[Math.floor(opaque.length / 2)]
    const med: [number, number, number] = [ch(0), ch(1), ch(2)]
    // un fond de studio en léger dégradé compte aussi comme fond uni
    const close = opaque.filter((i) => dist(px, i, med) < 45).length
    // fond clair, ou gris neutre de studio (sans couleur)
    const neutral = Math.max(...med) - Math.min(...med) < 30
    if (close > opaque.length * 0.6 && ((med[0] + med[1] + med[2]) / 3 > 200 || (neutral && (med[0] + med[1] + med[2]) / 3 > 140))) bg = med
  }

  // --- effacer le fond, en partant des bords ---
  // On avance de proche en proche : un pixel part avec le fond s'il ressemble au fond ET s'il prolonge
  // en douceur son voisin déjà effacé. Le contour du produit (même un produit blanc sur fond blanc a
  // une ombre ou un liseré) fait un saut de couleur : le remplissage s'y arrête.
  if (bg) {
    const around = (i: number) => {
      const x = i % w
      const y = (i / w) | 0
      return [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1]
    }
    // la tolérance suit le grain du fond : un fond blanc net n'efface que du blanc presque pur
    const noise = border.map((i) => dist(px, i, bg!)).sort((a, b) => a - b)[Math.floor(border.length * 0.8)] ?? 0
    const T = Math.max(12, Math.min(40, noise * 2.5 + 10))
    const flood = (tol: number, step: number) => {
      const seen = new Uint8Array(w * h)
      const gone = new Uint8Array(w * h)
      const stack: number[] = []
      let n = 0
      for (const i of border) if (!seen[i] && dist(px, i, bg!) < tol) (seen[i] = 1), stack.push(i)
      while (stack.length) {
        const i = stack.pop()!
        gone[i] = 1
        n++
        for (const j of around(i)) if (j >= 0 && !seen[j] && dist(px, j, bg!) < tol && near(px, j, i) < step) (seen[j] = 1), stack.push(j)
      }
      return { gone, n }
    }
    // deux passes : normale et stricte. Si la normale efface beaucoup plus, c'est qu'elle a « coulé »
    // dans le produit (un produit clair, crème, blanc cassé…) : on garde la stricte.
    const loose = flood(T, 14)
    const strict = flood(Math.max(8, T * 0.45), 8)
    const gone = loose.n - strict.n > w * h * 0.04 ? strict.gone : loose.gone
    const seen = new Uint8Array(gone)

    // couleur moyenne du produit (ce qui reste) : un produit clair a des reflets presque blancs,
    // qu'il ne faut pas prendre pour du fond
    let kept = 0
    let keptDist = 0
    for (let i = 0; i < w * h; i += 3)
      if (!gone[i]) {
        kept++
        keptDist += dist(px, i, bg)
      }
    const lightProduct = kept > 0 && keptDist / kept < 120

    // le fond vu à travers le produit (entre les anses d'un sac, dans une boucle…) : une zone fermée,
    // presque exactement de la couleur du fond, entourée d'un produit foncé ou coloré.
    // Jamais pour un produit clair (ce seraient ses reflets).
    const minArea = w * h * 0.0006
    const zoneOf = new Int32Array(w * h)
    let zid = 0
    // fond gris de studio (pas blanc pur) : un trou exactement de cette couleur ne peut pas être un
    // reflet, même sur un produit clair
    const greyBg = (bg[0] + bg[1] + bg[2]) / 3 < 245
    for (let s0 = 0; s0 < w * h && (!lightProduct || greyBg); s0++) {
      if (gone[s0] || seen[s0] || dist(px, s0, bg) >= 16) continue
      const zone: number[] = [s0]
      seen[s0] = 1
      zoneOf[s0] = ++zid
      let edgeSum = 0
      let edgeN = 0
      let zoneDist = 0
      for (let k = 0; k < zone.length; k++) {
        zoneDist += dist(px, zone[k], bg)
        for (const j of around(zone[k])) {
          if (j < 0) continue
          if (!seen[j] && !gone[j] && dist(px, j, bg) < 16 && near(px, j, zone[k]) < 10) {
            seen[j] = 1
            zoneOf[j] = zid
            zone.push(j)
          } else if (zoneOf[j] !== zid && dist(px, j, bg) >= 16) {
            edgeSum += dist(px, j, bg)
            edgeN++
          }
        }
        if (zone.length > w * h * 0.25) break
      }
      // un vrai trou : entouré d'un produit bien différent, ou (fond gris) exactement la couleur du fond
      const exact = greyBg && zoneDist / zone.length < 9
      if (zone.length >= minArea && edgeN && (edgeSum / edgeN > 110 || exact)) zone.forEach((i) => (gone[i] = 1))
    }

    for (let i = 0; i < w * h; i++) if (gone[i]) px[i * 4 + 3] = 0
    // le liseré à moitié transparent tout autour de certaines photos part avec le fond
    for (const i of border) if (px[i * 4 + 3] < 200 && dist(px, i, bg) < T * 2) px[i * 4 + 3] = 0
    // bord du produit : on retire le reflet du fond mélangé au pixel, sans rendre le produit transparent
    for (let y = 1; y < h - 1; y++)
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x
        if (gone[i] || !(gone[i - 1] || gone[i + 1] || gone[i - w] || gone[i + w])) continue
        const a = Math.max(0.6, Math.min(1, dist(px, i, bg) / 40))
        for (let c = 0; c < 3; c++) px[i * 4 + c] = Math.max(0, Math.min(255, (px[i * 4 + c] - bg[c] * (1 - a)) / a))
        px[i * 4 + 3] = Math.round(px[i * 4 + 3] * a)
      }
    g.putImageData(data, 0, 0)
  }

  // --- recadrer sur le produit ---
  let x0 = w
  let y0 = h
  let x1 = -1
  let y1 = -1
  if (bg || hasAlpha) {
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++)
        if (px[(y * w + x) * 4 + 3] > 24) {
          if (x < x0) x0 = x
          if (x > x1) x1 = x
          if (y < y0) y0 = y
          if (y > y1) y1 = y
        }
  }
  if (x1 < 0) {
    // photo d'ambiance (ou rien trouvé) : on la garde entière
    x0 = 0
    y0 = 0
    x1 = w - 1
    y1 = h - 1
  }
  const cw = x1 - x0 + 1
  const chh = y1 - y0 + 1
  const out = document.createElement('canvas')
  out.width = cw
  out.height = chh
  out.getContext('2d')!.drawImage(c, x0, y0, cw, chh, 0, 0, cw, chh)
  return { canvas: out, removed: !!bg || hasAlpha }
}

function near(px: Uint8ClampedArray, i: number, j: number) {
  return Math.abs(px[i * 4] - px[j * 4]) + Math.abs(px[i * 4 + 1] - px[j * 4 + 1]) + Math.abs(px[i * 4 + 2] - px[j * 4 + 2])
}

function dist(px: Uint8ClampedArray, i: number, c: [number, number, number]) {
  return Math.abs(px[i * 4] - c[0]) + Math.abs(px[i * 4 + 1] - c[1]) + Math.abs(px[i * 4 + 2] - c[2])
}
