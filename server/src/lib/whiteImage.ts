// Photo « fond blanc » du 出海内容包, faite à partir de la VRAIE photo du vendeur : on ne redessine jamais le produit
// (forme, couleur, logo restent ceux qui seront expédiés, l'exigence de lrh). On retire seulement un fond uni
// (en partant des bords de l'image), on recadre et on pose le produit tel quel au centre d'un carré blanc 1600 px,
// le format attendu par Amazon (produit ≈ 85 % de l'image). Si le fond n'est pas uni (photo de mise en scène),
// on ne fabrique rien : mieux vaut pas de fond blanc qu'un détourage raté.
//
// Le calcul se fait dans le Chrome invisible (lib/render.ts), sans aucune requête réseau : l'image y entre en data URL.

import { fetchPublic } from "./fetchPage.js";
import { launch } from "./render.js";

const MAX = 6_000_000;

/** PNG 1600×1600 fond blanc, ou null (pas de navigateur, image illisible, fond pas uni) */
export async function whiteBackground(url: string): Promise<Buffer | null> {
  let src: string;
  try {
    const r = await fetchPublic(url, { timeoutMs: 10_000, maxBytes: MAX, accept: "image/avif,image/webp,image/png,image/jpeg,image/*;q=0.8" });
    const type = r.type.split(";")[0]!.trim().toLowerCase();
    if (r.status < 200 || r.status >= 300 || !type.startsWith("image/") || type.includes("svg") || r.body.length >= MAX) return null;
    src = `data:${type};base64,${Buffer.from(r.body).toString("base64")}`;
  } catch {
    return null;
  }
  const browser = await launch();
  if (!browser) return null;
  const ctx = await browser.newContext({ viewport: { width: 800, height: 600 } });
  try {
    await ctx.route("**/*", (route) => (route.request().url().startsWith("data:") ? route.continue() : route.abort()));
    const page = await ctx.newPage();
    await page.setContent("<!doctype html><title>x</title>");
    // tsx (esbuild) glisse un appel à __name dans les fonctions envoyées à la page : on le fournit
    await page.evaluate("globalThis.__name = (f) => f");
    const out = await page.evaluate(async (dataUrl: string) => {
      const img = new Image();
      img.src = dataUrl;
      await img.decode();
      const w = img.naturalWidth;
      const h = img.naturalHeight;
      if (w < 64 || h < 64) return null;
      const c = document.createElement("canvas");
      c.width = w;
      c.height = h;
      const g = c.getContext("2d")!;
      g.drawImage(img, 0, 0);
      const d = g.getImageData(0, 0, w, h);
      const px = d.data;
      const alpha = (i: number) => px[i * 4 + 3];
      /** cadre des pixels encore visibles */
      const box = () => {
        let x0 = w, y0 = h, x1 = -1, y1 = -1;
        for (let y = 0; y < h; y++)
          for (let x = 0; x < w; x++)
            if (alpha(y * w + x) > 24) {
              if (x < x0) x0 = x;
              if (x > x1) x1 = x;
              if (y < y0) y0 = y;
              if (y > y1) y1 = y;
            }
        return { x0, y0, x1, y1 };
      };
      // On retire le fond couche par couche (ex. un cadre blanc autour d'un fond gris de studio) : à chaque tour,
      // la couleur du bord du cadre visible doit être unie ; on efface depuis ce bord les pixels de cette couleur
      // qui le touchent (un blanc à l'intérieur du produit, entouré par lui, est gardé). Bord varié dès le premier
      // tour : photo de mise en scène, on abandonne.
      // écart de couleur toléré pour le fond : serré, pour ne jamais entamer un produit de couleur proche
      const TOL = 9;
      let layers = 0;
      for (let round = 0; round < 3; round++) {
        const b = box();
        if (b.x1 < 0) return null;
        const ring: number[] = [];
        for (let x = b.x0; x <= b.x1; x++) ring.push(b.y0 * w + x, b.y1 * w + x);
        for (let y = b.y0; y <= b.y1; y++) ring.push(y * w + b.x0, y * w + b.x1);
        const opaque = ring.filter((i) => alpha(i) > 24);
        if (opaque.length < ring.length * 0.5) break; // bord déjà transparent : plus de fond à retirer
        const m = [0, 1, 2].map((k) => opaque.reduce((s, i) => s + px[i * 4 + k], 0) / opaque.length);
        const dist = (i: number) => Math.hypot(px[i * 4] - m[0], px[i * 4 + 1] - m[1], px[i * 4 + 2] - m[2]);
        const spread = opaque.reduce((s, i) => s + dist(i), 0) / opaque.length;
        if (spread > 14) {
          if (round === 0) return null; // bord trop varié : photo de mise en scène
          break; // le produit lui-même touche le bord du cadre : on s'arrête
        }
        const seen = new Uint8Array(w * h);
        const stack = ring.filter((i) => alpha(i) > 24 && dist(i) < TOL);
        for (const i of stack) seen[i] = 1;
        let removed = 0;
        while (stack.length) {
          const i = stack.pop()!;
          px[i * 4 + 3] = 0;
          removed++;
          const x = i % w;
          const y = (i / w) | 0;
          for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1])
            if (j >= 0 && !seen[j] && alpha(j) > 24 && dist(j) < TOL) {
              seen[j] = 1;
              stack.push(j);
            }
        }
        if (!removed) break;
        layers++;
        // Contrôle : juste à l'intérieur du produit (4 px après son bord, côté opposé au fond retiré), combien de
        // pixels ont presque la couleur du fond ? Beaucoup : le produit se confond avec son fond (veste grise sur
        // fond gris) et le détourage l'a sans doute entamé. On ne livre rien plutôt qu'un produit abîmé.
        // (Le bord lui-même est toujours un peu fondu avec le fond : on ne le mesure pas.)
        let edge = 0;
        let close = 0;
        const D = 4;
        for (let i = 0; i < w * h; i++) {
          if (alpha(i) <= 24) continue;
          const x = i % w;
          const y = (i / w) | 0;
          const dx = x > 0 && seen[i - 1] ? 1 : x < w - 1 && seen[i + 1] ? -1 : 0;
          const dy = y > 0 && seen[i - w] ? 1 : y < h - 1 && seen[i + w] ? -1 : 0;
          if (!dx && !dy) continue;
          const xi = x + dx * D;
          const yi = y + dy * D;
          if (xi < 0 || yi < 0 || xi >= w || yi >= h) continue;
          const j = yi * w + xi;
          if (alpha(j) <= 24 || seen[j]) continue;
          edge++;
          if (dist(j) < TOL * 1.5) close++;
        }
        if (edge && close / edge > 0.15) return null;
        // Poches de fond enfermées par le produit (dans l'anse d'un sac) : retirées seulement si elles sont grandes
        // et parfaitement unies, ce qu'aucun tissu ni matière n'est (une texture varie toujours un peu).
        for (let s0 = 0; s0 < w * h; s0++) {
          if (seen[s0] || alpha(s0) <= 24 || dist(s0) >= TOL) continue;
          const comp = [s0];
          seen[s0] = 2;
          for (let k = 0; k < comp.length; k++) {
            const i = comp[k];
            const x = i % w;
            const y = (i / w) | 0;
            for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1])
              if (j >= 0 && !seen[j] && alpha(j) > 24 && dist(j) < TOL) {
                seen[j] = 2;
                comp.push(j);
              }
          }
          const flat = comp.reduce((sum, i) => sum + dist(i), 0) / comp.length;
          if (comp.length > w * h * 0.003 && flat < TOL / 3) for (const i of comp) px[i * 4 + 3] = 0;
        }
      }
      const { x0, y0, x1, y1 } = box();
      const bw = x1 - x0 + 1;
      const bh = y1 - y0 + 1;
      // produit introuvable, ou presque toute l'image a disparu / rien n'a été retiré du tout sur une photo sans fond
      if (x1 < 0 || bw * bh < w * h * 0.04 || (!layers && bw * bh > w * h * 0.97)) return null;
      g.putImageData(d, 0, 0);
      const S = 1600;
      const scale = (S * 0.85) / Math.max(bw, bh);
      const out = document.createElement("canvas");
      out.width = S;
      out.height = S;
      const o = out.getContext("2d")!;
      o.fillStyle = "#fff";
      o.fillRect(0, 0, S, S);
      o.imageSmoothingQuality = "high";
      o.drawImage(c, x0, y0, bw, bh, (S - bw * scale) / 2, (S - bh * scale) / 2, bw * scale, bh * scale);
      return out.toDataURL("image/png");
    }, src);
    return out ? Buffer.from(out.split(",")[1]!, "base64") : null;
  } catch (err) {
    console.warn(`出海内容包 : fond blanc impossible (${err instanceof Error ? err.message.split("\n")[0] : err})`);
    return null;
  } finally {
    await ctx.close().catch(() => undefined);
  }
}
