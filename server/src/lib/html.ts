// Petits outils pour lire une page HTML sans dépendance : balises meta, liens, texte visible,
// données structurées (JSON-LD). Suffisant pour une lecture rapide ; pas un vrai navigateur.

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

export function decode(s: string) {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, h: string) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d: string) => String.fromCodePoint(Number(d)))
    .replace(/&([a-z]+);/gi, (m, n: string) => ENTITIES[n.toLowerCase()] ?? m)
}

export const clean = (s: string) => decode(s).replace(/\s+/g, " ").trim()

/** attributs d'une balise : <meta name="x" content="y"> → { name: "x", content: "y" } */
export function attrs(tag: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const m of tag.matchAll(/([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*("([^"]*)"|'([^']*)'|([^\s"'>]+))/g)) {
    out[m[1].toLowerCase()] = decode(m[3] ?? m[4] ?? m[5] ?? "")
  }
  return out
}

/** toutes les balises ouvrantes d'un nom donné */
export const tags = (html: string, name: string) => [...html.matchAll(new RegExp(`<${name}\\b[^>]*>`, "gi"))].map((m) => m[0])

/** contenu d'une balise meta (name=, property= ou itemprop=) */
export function meta(html: string, ...keys: string[]) {
  const metas = tags(html, "meta").map(attrs)
  for (const k of keys) {
    const hit = metas.find((a) => (a.name ?? a.property ?? a.itemprop ?? "").toLowerCase() === k && a.content)
    if (hit) return clean(hit.content)
  }
  return ""
}

export function title(html: string) {
  const m = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)
  return m ? clean(m[1]) : ""
}

/** texte visible (sans scripts, styles, balises) */
export function visibleText(html: string) {
  return clean(
    html
      .replace(/<(script|style|noscript|svg|template)\b[\s\S]*?<\/\1>/gi, " ")
      .replace(/<!--[\s\S]*?-->/g, " ")
      .replace(/<(br|p|div|li|h[1-6]|section|article|tr)\b[^>]*>/gi, "\n")
      .replace(/<[^>]+>/g, " "),
  )
}

/** blocs JSON-LD de la page, aplatis (les @graph sont dépliés) */
export function jsonLd(html: string): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = []
  for (const m of html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const data = JSON.parse(m[1].trim()) as unknown
      const push = (v: unknown) => {
        if (Array.isArray(v)) v.forEach(push)
        else if (v && typeof v === "object") {
          const o = v as Record<string, unknown>
          out.push(o)
          if (o["@graph"]) push(o["@graph"])
        }
      }
      push(data)
    } catch {
      // bloc mal formé : on l'ignore
    }
  }
  return out
}

export const typeOf = (o: Record<string, unknown>) => [o["@type"]].flat().map(String)

/** liens <a href> de la page, en adresses absolues, avec leur texte */
export function links(html: string, base: string) {
  const out: { href: string; text: string }[] = []
  for (const m of html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
    const href = attrs(m[1]).href
    if (!href || href.startsWith("#") || /^(mailto|tel|javascript):/i.test(href)) continue
    try {
      out.push({ href: new URL(href, base).href, text: clean(m[2].replace(/<[^>]+>/g, " ")) })
    } catch {
      // lien invalide
    }
  }
  return out
}
