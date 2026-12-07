// Navigateur invisible, en SECOURS seulement : quand une page arrive presque vide parce que le site
// affiche ses produits en JavaScript, on l'ouvre dans le Chrome (ou l'Edge) déjà installé sur la
// machine, on attend qu'elle se remplisse, et on lit le HTML final.
//
// - Aucun navigateur n'est téléchargé (playwright-core + navigateur du système). Pas de navigateur :
//   on renvoie null et la lecture simple reste la seule source.
// - Même règle que fetchPage : jamais d'adresse privée ou locale (chaque requête est vérifiée).
// - Images, polices et vidéos ne sont pas chargées (plus rapide) ; une seule page à la fois.

import { chromium, type Browser } from "playwright-core";
import { assertPublic } from "./fetchPage.js";

let browser: Promise<Browser | null> | null = null;
let queue: Promise<unknown> = Promise.resolve();

/** le navigateur invisible partagé (null : ni Chrome ni Edge) ; aussi utilisé pour les visuels du 出海内容包 */
export function launch() {
  browser ??= (async () => {
    for (const channel of ["chrome", "msedge"] as const) {
      try {
        return await chromium.launch({ channel, headless: true });
      } catch {
        // ce navigateur n'est pas installé : on essaie le suivant
      }
    }
    console.warn("lecture des sites : ni Chrome ni Edge sur cette machine, pas de navigateur invisible");
    return null;
  })();
  return browser;
}

const allowed = new Map<string, Promise<boolean>>();
const isAllowed = (raw: string) => {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return Promise.resolve(false);
  }
  if (u.protocol === "data:" || u.protocol === "blob:") return Promise.resolve(true);
  let p = allowed.get(u.hostname);
  if (!p) {
    p = assertPublic(u).then(
      () => true,
      () => false,
    );
    allowed.set(u.hostname, p);
  }
  return p;
};

/** le HTML d'une page après exécution de son JavaScript (null : pas de navigateur, ou échec) */
export function renderPage(url: string, { timeoutMs = 15000 } = {}): Promise<string | null> {
  const run = queue.then(async () => {
    if (!(await isAllowed(url))) return null;
    const b = await launch();
    if (!b) return null;
    const ctx = await b.newContext({
      userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126 Safari/537.36",
      locale: "zh-CN",
      viewport: { width: 1280, height: 900 },
    });
    try {
      await ctx.route("**/*", async (route) => {
        const req = route.request();
        if (["image", "media", "font"].includes(req.resourceType()) || !(await isAllowed(req.url()))) return route.abort();
        return route.continue();
      });
      const page = await ctx.newPage();
      await page.goto(url, { waitUntil: "domcontentloaded", timeout: timeoutMs });
      // on laisse le site charger ses produits (réseau calme, ou 6 s au plus), puis on descend un peu
      // pour déclencher le chargement « au défilement »
      await page.waitForLoadState("networkidle", { timeout: 6000 }).catch(() => undefined);
      await page.mouse.wheel(0, 4000).catch(() => undefined);
      await page.waitForTimeout(800);
      return await page.content();
    } catch {
      return null;
    } finally {
      await ctx.close().catch(() => undefined);
    }
  });
  queue = run.catch(() => undefined);
  return run;
}
