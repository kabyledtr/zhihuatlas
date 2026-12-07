// L'identifiant d'application Zhihu (paramètre utm_source des liens renvoyés par l'API ouverte) ne doit jamais
// sortir du serveur. Les liens Zhihu sont nettoyés à l'arrivée (engine/sources/normalize/zhihu.ts), et toute réponse
// JSON de l'API repasse ici : les cours, kits et démos fabriqués avant ce nettoyage en contiennent encore.

const ZHIHU_URL = /https?:\/\/[^\s"'<>]*zhihu\.com[^\s"'<>]*/g;

/** retire les paramètres utm_* des liens Zhihu d'un texte */
export function cleanZhihuText(s: string): string {
  if (!s.includes("utm_")) return s;
  return s.replace(ZHIHU_URL, (u) => {
    try {
      const x = new URL(u);
      for (const k of [...x.searchParams.keys()]) if (k.startsWith("utm_")) x.searchParams.delete(k);
      return x.toString();
    } catch {
      return u.replace(/[?&]utm_[a-z]+=[^&#]*/g, "");
    }
  });
}

/** même chose sur toute une valeur JSON (objets et tableaux parcourus) */
export function scrubZhihu<T>(v: T): T {
  if (typeof v === "string") return cleanZhihuText(v) as T;
  if (Array.isArray(v)) return v.map(scrubZhihu) as T;
  if (v && typeof v === "object" && Object.getPrototypeOf(v) === Object.prototype) {
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v)) out[k] = scrubZhihu(x);
    return out as T;
  }
  return v;
}
