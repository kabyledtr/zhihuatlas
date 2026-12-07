// Banc d'essai, partie 1 : notre chaîne complète, exactement comme un vrai utilisateur la parcourt sur le site, par
// l'API du serveur (mêmes routes, mêmes corps de requête que les pages) :
//   首页  POST /api/analyze {url}                        lecture du site (+ analyse de fond en arrière-plan)
//   确认  PATCH /api/analyze/:id {company}               la fiche confirmée (review.ts, bouton « 是的 »)
//         PATCH /api/companies/:id {…, confirm:true}
//         POST /api/companies/:id/products {items:[1]}  l'article choisi dans le catalogue du site (1 au plus)
//   地图  POST /api/compare {analysisId, companyId, company, markets}   « 不知道去哪？帮我比较 » (3 pays)
//   课堂  POST /api/lessons {market, company, analysisId, companyId}   le cours (moteur complet)
//   工具箱 GET /api/tools/:job, /insights /radar /comply /profit ; POST /claim /audit /localize
//   出海内容包 POST /api/listings {market, analysisId, companyId, lessonJobId}
//   实战演练  POST /api/story {lessonId, companyId}
// Chaque étape est chronométrée et sa dépense Claude mesurée par le compteur (meter.ts) ; les dépenses des autres
// sources (Apify, Tavily…) viennent des comptes du moteur et du comparatif. Le banc s'arrête avant de dépasser
// BENCH_BUDGET_USD (5 $ par défaut), en gardant BENCH_RESERVE_USD (1,2 $) pour la notation.
// Résultats : server/bench/results/ours/<slug>.json (une marque déjà réussie n'est pas refaite).
//
//   BENCH_ONLY=lining,miniso,songmics node node_modules/tsx/dist/cli.mjs server/bench/run-ours.ts

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { CASES, type BenchCase } from "./cases.ts";
import { assertFrozen } from "./freeze.ts";

const API = process.env.BENCH_API ?? "http://localhost:3001";
const METER = process.env.BENCH_METER ?? "http://127.0.0.1:8790";
const OUT = fileURLToPath(new URL("./results/ours/", import.meta.url));
const LEDGER = fileURLToPath(new URL("./results/budget.json", import.meta.url));
const BUDGET = Number(process.env.BENCH_BUDGET_USD) || 5;
const RESERVE = Number(process.env.BENCH_RESERVE_USD) || 1.2;
const ABROAD = ["us", "gb", "de", "fr", "in"];

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function call<T>(method: string, path: string, body?: unknown): Promise<{ status: number; ms: number; data: T }> {
  const t = Date.now();
  const r = await fetch(`${API}${path}`, {
    method,
    headers: body ? { "content-type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = (await r.json().catch(() => null)) as T;
  return { status: r.status, ms: Date.now() - t, data };
}

/** dépense Claude totale depuis le lancement du compteur ; null si le compteur ne répond pas (le banc s'arrête) */
const claudeUsd = async (): Promise<number | null> =>
  fetch(`${METER}/__meter`)
    .then((r) => r.json() as Promise<{ usd: number }>)
    .then((m) => m.usd)
    .catch(() => null);

const log = (c: BenchCase, m: string) => console.log(`${new Date().toISOString().slice(11, 19)} ${c.slug.padEnd(10)} ${m}`);

type Item = { name: string; url: string | null; price: number | null; currency: string | null; image: string | null };
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** ce qu'un vendeur n'analyserait pas comme « son produit » : accessoires, recharges, offres de points */
const AVOID = ["refill", "replacement", "accessor", "dust bag", "bag for", "filter", "brush", "pads", "liner", "rack for", "slide", "slides", "sandal", "points redeemable", "redeem", "gift card", "sample", "socks", "compatible"];
// en chinois, pas d'espace entre les mots : « 精华液 » doit se trouver au milieu de « 多效蛋白修护精华液 »
const wordRe = (w: string) => (/\p{Script=Han}/u.test(w) ? new RegExp(escapeRe(w), "u") : new RegExp(`(?<![\\p{L}\\p{N}])${escapeRe(w)}`, "iu"));

/**
 * l'article du catalogue qui correspond le mieux à `pick` (un mot plus haut dans la liste compte plus ; un article avec
 * sa page passe avant un article sans adresse ; un accessoire est écarté) ; rien : le produit importé à la main
 * (« 导入商品清单 » sur la page 确认 : une ligne avec le nom du produit), comme le ferait le vendeur
 */
export async function chooseItem(c: BenchCase, id: string): Promise<Item> {
  const cat = await call<{ items?: Item[] }>("GET", `/api/companies/${id}/catalog`);
  const words = c.pick.map(wordRe);
  const avoid = AVOID.map(wordRe);
  let best: Item | null = null;
  let score = 0;
  for (const it of cat.data?.items ?? []) {
    const text = `${it.name} ${it.url ?? ""}`.replace(/[-_/]+/g, " ");
    const hits = words.reduce((n, re, i) => n + (re.test(text) ? words.length - i : 0), 0);
    const s = hits && !avoid.some((re) => re.test(text)) ? hits + (it.url ? 0.5 : 0) : 0;
    if (s > score) [best, score] = [it, s];
  }
  if (best) return { name: best.name, url: best.url, price: best.price ?? null, currency: best.currency ?? null, image: best.image ?? null };
  return { name: c.imported, url: null, price: null, currency: null, image: null };
}

/** une étape du parcours : durée, dépense Claude (compteur), autres sources, résultat */
interface Step {
  id: string;
  page: string;
  ms: number;
  claudeUsd: number;
  otherUsd: number;
  ok: boolean;
  note: string;
}

/** les comptes du banc, réécrits après chaque marque */
const ledger = { budgetUsd: BUDGET, reserveUsd: RESERVE, claudeUsd: 0, otherUsd: 0, brands: {} as Record<string, { claudeUsd: number; otherUsd: number; minutes: number; ok: boolean }> };
const spent = () => ledger.claudeUsd + ledger.otherUsd;

async function one(c: BenchCase): Promise<number> {
  const file = `${OUT}${c.slug}.json`;
  const done = await readFile(file, "utf8").then((t) => JSON.parse(t) as { ok: boolean }, () => null);
  if (done?.ok) {
    log(c, "déjà fait");
    return 0;
  }
  // le code qui tourne doit être la version gelée (freeze.ts) ; BENCH_NO_FREEZE=1 seulement pour un essai
  const freeze = process.env.BENCH_NO_FREEZE === "1" ? null : assertFrozen();
  const t0 = Date.now();
  const startClaude = (await claudeUsd()) ?? 0;
  const steps: Step[] = [];
  const res: Record<string, unknown> = { slug: c.slug, brand: c.brand, market: c.market, startedAt: new Date().toISOString(), ok: false, flow: steps, freeze };
  const save = () => writeFile(file, JSON.stringify(res, null, 1));
  let other = 0;

  /** lance une étape : chronomètre, mesure Claude avant / après, note le résultat */
  const step = async <T>(id: string, page: string, run: () => Promise<{ value: T; note: string; ok?: boolean; otherUsd?: number }>) => {
    const t = Date.now();
    const m0 = (await claudeUsd()) ?? 0;
    try {
      const r = await run();
      const s: Step = { id, page, ms: Date.now() - t, claudeUsd: ((await claudeUsd()) ?? m0) - m0, otherUsd: r.otherUsd ?? 0, ok: r.ok ?? true, note: r.note };
      steps.push(s);
      other += s.otherUsd;
      log(c, `${page} · ${id} : ${r.note} (${(s.ms / 1000).toFixed(0)} s, Claude ${s.claudeUsd.toFixed(3)} $${s.otherUsd ? `, autres ${s.otherUsd.toFixed(3)} $` : ""})`);
      await save();
      return r.value;
    } catch (err) {
      const note = err instanceof Error ? err.message : String(err);
      steps.push({ id, page, ms: Date.now() - t, claudeUsd: ((await claudeUsd()) ?? m0) - m0, otherUsd: 0, ok: false, note });
      throw err;
    }
  };

  try {
    // 首页 : l'adresse du site
    const id = await step("analyze", "首页", async () => {
      const a = await call<{ id: string; error?: string }>("POST", "/api/analyze", { url: c.url });
      if (a.status !== 201) throw new Error(`site illisible (${a.data?.error ?? a.status})`);
      return { value: a.data.id, note: "site lu" };
    });
    res.analysisId = id;
    // 确认 : la page de vérification attend la lecture, l'utilisateur confirme la fiche et choisit 1 article
    type Analysis = { quick?: { name?: string; url?: string; description?: string; location?: { city?: string | null } }; deep?: { status: string } };
    const draft = await step("deep", "确认", async () => {
      let a: Analysis | null = null;
      let deep = "pending";
      for (let w = 0; w < 240_000 && (deep === "pending" || deep === "running"); w += 3000) {
        await sleep(3000);
        a = (await call<Analysis>("GET", `/api/analyze/${id}`)).data;
        deep = a?.deep?.status ?? "?";
      }
      const d = { name: a?.quick?.name || c.brand, city: a?.quick?.location?.city ?? null, about: a?.quick?.description ?? "", url: a?.quick?.url ?? c.url };
      return { value: d, note: `fiche « ${d.name} », analyse de fond ${deep}`, ok: deep === "done" };
    });
    res.company = draft;
    const item = await step("confirm", "确认", async () => {
      await call("PATCH", `/api/analyze/${id}`, { company: { name: draft.name, city: draft.city, about: draft.about } });
      const p = await call<{ id?: string; error?: string }>("PATCH", `/api/companies/${id}`, { name: draft.name, city: draft.city, about: draft.about, website: draft.url, confirm: true });
      if (p.status >= 400) throw new Error(`fiche refusée (${p.data?.error ?? p.status})`);
      // comme le vendeur : l'article à étudier dans le catalogue du site (sinon le moteur étudierait toute la marque)
      const it = await chooseItem(c, id);
      const added = await call<{ error?: string }>("POST", `/api/companies/${id}/products`, { items: [it] });
      if (added.status !== 200) throw new Error(`article refusé (${added.data?.error ?? added.status})`);
      let detail = "pending";
      for (let w = 0; w < 180_000 && (detail === "pending" || detail === "running"); w += 3000) {
        await sleep(3000);
        const p2 = (await call<{ productDetails?: { name: string; status: string }[] }>("GET", `/api/companies/${id}`)).data;
        detail = p2?.productDetails?.find((x) => x.name === it.name)?.status ?? "?";
      }
      return { value: { ...it, detail }, note: `article « ${it.name.slice(0, 50)} » (${it.name === c.imported && !it.url ? "importé à la main (导入商品清单)" : "trouvé par le site"}), fiche produit ${detail}`, ok: detail === "done" };
    });
    res.item = item;
    // 地图 : « 不知道去哪？帮我比较 », sur le pays visé et deux autres
    const markets = [c.market, ...ABROAD.filter((m) => m !== c.market)].slice(0, 3);
    res.compare = await step("compare", "地图", async () => {
      const k = await call<{ id?: string; error?: string }>("POST", "/api/compare", { analysisId: id, companyId: id, company: draft.name, markets });
      if (!k.data?.id) throw new Error(`comparatif refusé (${k.data?.error ?? k.status})`);
      type Cmp = { status: string; error?: string; result?: { best: string | null; costUsd: number; markets: { id: string; score: number | null; rank: number; confidence: string }[]; summaryZh?: string } };
      let v: Cmp = { status: "running" };
      for (let w = 0; w < 240_000 && v.status === "running"; w += 3000) {
        await sleep(3000);
        v = (await call<Cmp>("GET", `/api/compare/${k.data.id}`)).data ?? v;
      }
      const r = v.result;
      return {
        value: r ? { markets: r.markets, best: r.best, summaryZh: r.summaryZh ?? null } : { error: v.error ?? v.status },
        note: r ? `meilleur pays ${r.best ?? "—"} (${r.markets.map((m) => `${m.id} ${m.score ?? "—"}`).join(", ")})` : `échec ${v.error ?? v.status}`,
        ok: v.status === "done",
        otherUsd: r?.costUsd ?? 0,
      };
    });
    // 课堂 : le cours, moteur complet (35 min au plus)
    const job = await step("lesson", "课堂", async () => {
      const l = await call<{ id: string }>("POST", "/api/lessons", { market: c.market, company: draft.name, analysisId: id, companyId: id });
      const jid = l.data.id;
      res.lessonJobId = jid;
      let v: { status: string; progress: number; step: string; error: string | null; lesson: unknown } = { status: "building", progress: 0, step: "", error: null, lesson: null };
      let last = "";
      for (let w = 0; w < 35 * 60_000 && v.status === "building"; w += 10_000) {
        await sleep(10_000);
        v = (await call<typeof v>("GET", `/api/lessons/${jid}`)).data ?? v;
        const now = `${v.step} ${Math.round(v.progress * 100)}%`;
        if (now !== last) log(c, `cours : ${now}`);
        last = now;
      }
      const lesson = v.lesson as { chapters?: { id: string; title: string }[] } | null;
      res.lesson = { status: v.status, error: v.error, chapters: lesson?.chapters?.map((x) => x.title) ?? [] };
      if (v.status !== "ready") throw new Error(`cours ${v.status} (${v.error ?? "trop long"})`);
      const info = await call<Record<string, unknown> & { available?: boolean; costUsd?: number }>("GET", `/api/tools/${jid}`);
      res.info = info.data;
      if (!info.data?.available) throw new Error("pas de passage du moteur (cours simulé)");
      return { value: jid, note: `${lesson?.chapters?.length ?? 0} chapitres, moteur ${info.data.costUsd ?? "?"} $ (comptes du moteur)` };
    });
    // sources hors Claude du moteur : son total moins ce que le compteur a vu passer pendant le cours
    const lessonStep = steps.find((s) => s.id === "lesson")!;
    const engineTotal = Number((res.info as { costUsd?: number }).costUsd) || 0;
    lessonStep.otherUsd = Math.max(0, engineTotal - lessonStep.claudeUsd);
    other += lessonStep.otherUsd;
    // 工具箱 : les outils, comme les ouvre le studio
    res.tools = await step("tools", "工具箱", async () => {
      const tools: Record<string, unknown> = {};
      for (const t of ["insights", "radar", "comply", "profit"]) tools[t] = (await call("GET", `/api/tools/${job}/${t}`)).data;
      const post = async (tool: string, text: string) => {
        const r = await call<Record<string, unknown>>("POST", `/api/tools/${job}/${tool}`, { text });
        return { status: r.status, ms: r.ms, ...r.data };
      };
      const [risky, invented, fair, ad, clean, localize] = await Promise.all([
        post("claim", c.claims.risky),
        post("claim", c.claims.invented),
        post("claim", c.claims.fair),
        post("audit", c.ad),
        post("audit", c.clean),
        post("localize", c.intro),
      ]);
      Object.assign(tools, { claimRisky: risky, claimInvented: invented, claimFair: fair, auditAd: ad, auditClean: clean, localize });
      const failed = Object.entries(tools).filter(([, v]) => (v as { status?: number } | null)?.status && (v as { status: number }).status >= 400).map(([k]) => k);
      return { value: tools, note: failed.length ? `échecs : ${failed.join(", ")}` : "10 outils répondus", ok: !failed.length };
    });
    // 出海内容包 : les annonces prêtes à publier (attend la version Claude, 4 min au plus)
    res.listing = await step("listing", "出海内容包", async () => {
      type Kit = { id?: string; status?: string; error?: string | null; engine?: string; drafts?: { platform: string; language?: string; bullets?: { source: unknown; risk: unknown }[] }[]; missing?: { field: string }[] };
      const k = await call<Kit>("POST", "/api/listings", { market: c.market, analysisId: id, companyId: id, lessonJobId: job });
      if (!k.data?.id) throw new Error(`kit refusé (${(k.data as { error?: string })?.error ?? k.status})`);
      let kit = k.data;
      for (let w = 0; w < 240_000 && kit.status === "building"; w += 5000) {
        await sleep(5000);
        kit = (await call<Kit>("GET", `/api/listings/${k.data.id}`)).data ?? kit;
      }
      const bullets = (kit.drafts ?? []).flatMap((d) => d.bullets ?? []);
      const summary = {
        id: kit.id,
        status: kit.status,
        engine: kit.engine,
        error: kit.error ?? null,
        platforms: (kit.drafts ?? []).map((d) => `${d.platform}:${d.language ?? "?"}`),
        bullets: bullets.length,
        sourced: bullets.filter((b) => b.source).length,
        risks: bullets.filter((b) => b.risk).length,
        missing: (kit.missing ?? []).map((m) => m.field),
      };
      return { value: summary, note: `${summary.platforms.join(" ")} · ${summary.sourced}/${summary.bullets} phrases sourcées · ${summary.missing.length} infos à compléter (${kit.engine})`, ok: kit.status === "ready" };
    });
    // 实战演练 : la simulation de vente
    res.story = await step("story", "实战演练", async () => {
      const s = await call<{ rounds?: { customer?: { name?: string } }[]; engine?: string; error?: string }>("POST", "/api/story", { lessonId: job, companyId: id });
      if (s.status !== 200) throw new Error(`histoire refusée (${s.data?.error ?? s.status})`);
      return { value: { engine: s.data.engine, rounds: s.data.rounds?.length ?? 0, ms: s.ms }, note: `${s.data.rounds?.length ?? 0} manches (${s.data.engine})`, ok: s.data.engine === "claude" };
    });
    res.ok = true;
  } catch (err) {
    res.error = err instanceof Error ? err.message : String(err);
    log(c, `ÉCHEC : ${res.error}`);
  }
  const claude = ((await claudeUsd()) ?? startClaude) - startClaude;
  res.totalMs = Date.now() - t0;
  res.cost = { claudeUsd: claude, otherUsd: other, totalUsd: claude + other };
  await save();
  ledger.claudeUsd += claude;
  ledger.otherUsd += other;
  ledger.brands[c.slug] = { claudeUsd: claude, otherUsd: other, minutes: (Date.now() - t0) / 60_000, ok: !!res.ok };
  await writeFile(LEDGER, JSON.stringify(ledger, null, 1));
  log(c, `${res.ok ? "fini" : "arrêté"} en ${((Date.now() - t0) / 60_000).toFixed(1)} min — Claude ${claude.toFixed(2)} $ + autres ${other.toFixed(2)} $ ; banc ${spent().toFixed(2)} $ / ${BUDGET} $`);
  return claude + other;
}

// lancé directement (pas importé par un test) : une marque après l'autre, pour pouvoir s'arrêter avant le plafond
if (process.argv[1]?.replace(/\\/g, "/").endsWith("bench/run-ours.ts")) {
  await mkdir(OUT, { recursive: true });
  if ((await claudeUsd()) === null) {
    console.error(`compteur injoignable (${METER}) : lancez d'abord server/bench/meter.ts`);
    process.exit(1);
  }
  const only = process.argv.slice(2);
  let last = 1.5; // estimation d'une marque avant la première mesure
  for (const c of CASES.filter((x) => !only.length || only.includes(x.slug))) {
    if (spent() + last > BUDGET - RESERVE) {
      log(c, `pas lancé : ${spent().toFixed(2)} $ dépensés + ~${last.toFixed(2)} $ par marque dépasserait ${BUDGET} $ (réserve notation ${RESERVE} $)`);
      continue;
    }
    const cost = await one(c);
    if (cost > 0) last = cost;
  }
  console.log(`banc (notre chaîne) terminé : ${spent().toFixed(2)} $`);
}
