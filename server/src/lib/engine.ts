// Pilote du moteur d'analyse (server/engine/, venu du prototype « test api ») pour un marché et un produit :
// requêtes dans la langue du marché → éclaireur → collecte ciblée (Reddit, Quora, Zhihu) → annotation (Haiku)
// → chiffres calculés par le code → croisement Chine ↔ marché → synthèse (Opus) → vérification des preuves.
// C'est le même enchaînement que la sonde en ligne de commande du prototype, sans l'affichage.
//
// Clés lues dans .env (racine du repo) : ANTHROPIC_API_KEY (obligatoire), et selon les sources
// SCRAPECREATORS_API_KEY, TAVILY_API_KEY, APIFY_TOKEN, ZHIHU_ACCESS_SECRET. Une source sans clé est sautée.
// Budget par cours : ENGINE_BUDGET_USD (défaut 3 $ ; un cours réel coûte environ 0,90 à 2 $ avec les avis Amazon et 出海须知). Caches disque dans server/data/engine-cache/.

import { fileURLToPath } from "node:url";
import {
  type AnalysisResult,
  AnthropicLlm,
  type LlmClient,
  type AspectDef,
  analyze,
  classifyProductRelevance,
  DEFAULT_ASPECTS,
  induceAspects,
  learnFromScout,
  planQueries,
  planZhihuQueries,
} from "../../engine/analysis/index.ts";
import { chooseSources, type ConsumerSource } from "../../engine/analysis/sources.ts";
import type { Evidence } from "../../engine/core/index.ts";
import { getMarket, type MarketConfig } from "../../engine/markets/index.ts";
import {
  amazonConnector,
  forumsConnector,
  xiaohongshuConnector,
  type CollectOptions,
  CostLedger,
  connectors,
  createContext,
  defaultZhihuQueries,
  FileCache,
  mergeEvidence,
  toMicros,
  type ZhidaBriefing,
  zhidaBriefing,
} from "../../engine/sources/index.ts";
import { zhihuQuestionRecommend } from "../../engine/sources/providers/zhihu.ts";
import { type MarketRule, marketRules } from "./marketRules.ts";
import { checkLinks, type LinkState } from "./linkHealth.ts";
import { type ZhihuPreview, zhihuPreview } from "./zhihuPreview.ts";

/** identifiants de la carte (web/src/markets.ts) → marchés couverts par le moteur */
const ENGINE_MARKET: Record<string, string> = {
  us: "US",
  gb: "UK",
  de: "DE",
  fr: "FR",
  in: "IN",
  hk: "HK",
  mo: "MO",
  gz: "CN_GZ",
  sz: "CN_SZ",
  dg: "CN_DG",
  fs: "CN_FS",
  bj: "CN_BJ",
  sh: "CN_SH",
  hz: "CN_HZ",
  cd: "CN_CD",
  wh: "CN_WH",
  xa: "CN_XA",
};

export const engineMarket = (webId: string): MarketConfig | null => {
  const id = ENGINE_MARKET[webId];
  return id ? getMarket(id) : null;
};

export const engineAvailable = () => !!process.env.ANTHROPIC_API_KEY;

export type Phase = "zhihu" | "market" | "consumers" | "script" | "board" | "voice";

export interface EngineRun {
  market: MarketConfig;
  product: string;
  /** le produit précis en chinois (« 旅行包 »), tel que cherché sur Zhihu */
  productZh?: string;
  /** vraies questions Zhihu ouvertes sur le produit et le marché, où l'entreprise peut répondre */
  openQuestions?: { title: string; url: string }[];
  /** « 出海须知 » : règles du marché trouvées par recherche web, chacune avec ses sources (vide pour la Chine) */
  rules?: MarketRule[];
  queries: string[];
  aspects: AspectDef[];
  evidence: Evidence[];
  zhihu: Evidence[];
  zhida: string | null;
  analysis: AnalysisResult;
  costUsd: number;
  /** état des liens affichés, vérifiés à la fin du moteur (linkHealth.ts) ; les liens morts sont déjà retirés */
  links?: Record<string, LinkState>;
}

const CACHE = fileURLToPath(new URL("../../data/engine-cache/", import.meta.url));
const PLATFORMS = ["reddit", "quora", "zhihu"] as const;

/**
 * Une preuve vient-elle du marché lui-même ? Avis Amazon du pays, forums locaux (par leur domaine), subreddits du pays,
 * 小红书 pour une ville chinoise. Les communautés mondiales (r/ManyBaggers, Quora) n'en sont pas.
 */
function localOf(market: MarketConfig): (e: Evidence) => boolean {
  const subs = new Set(market.subreddits.map((s) => s.toLowerCase()));
  const domains = (market.forums ?? []).flatMap((f) => [f.domain, ...(f.hosts ?? [])]);
  const forumPlatforms = new Set<string>((market.forums ?? []).map((f) => f.platform).filter((p) => p !== "web"));
  return (e) => {
    if (e.platform === "amazon" || e.platform === "xiaohongshu" || forumPlatforms.has(e.platform)) return true;
    if (e.platform === "reddit") return subs.has((e.community ?? "").replace(/^r\//i, "").toLowerCase());
    if (e.platform === "web" && e.url) {
      try {
        const host = new URL(e.url).hostname.replace(/^www\./, "");
        return domains.some((d) => host === d || host.endsWith(`.${d}`));
      } catch {
        return false;
      }
    }
    return false;
  };
}
/** angles Zhihu proposés par Haiku (s'ajoutent aux 3 requêtes de base) ; quota : 5 000 recherches par jour */
const ZHIHU_PLANNED = 18;
/** en dessous de ce nombre de voix de consommateurs, les sources écartées par Claude sont relancées */
const MIN_CONSUMER_EVIDENCE = 120;

/** fait tourner le moteur ; `onPhase` reçoit l'étape en cours et une avance de 0 à 1 */
export async function runEngine(
  market: MarketConfig,
  product: string,
  onPhase: (phase: Phase, progress: number) => void,
  /** fiche de l'entreprise (companyBrief.ts) : requêtes et synthèse visent son produit */
  company = "",
  /** aperçu Zhihu (environ 1 min) : le cours peut commencer pendant que le moteur lit encore le marché */
  onPreview?: (preview: ZhihuPreview) => void,
  /** annulation (DELETE /api/lessons/:id) : chaque appel suivant aux sources ou à Claude est refusé, la dépense s'arrête */
  signal?: AbortSignal,
): Promise<EngineRun> {
  const stop = () => {
    if (signal?.aborted) throw new Error("cours annulé");
  };
  // plafond de sécurité d'un cours, toutes dépenses comprises (Claude, Apify, Tavily…) : un cours neuf aux États-Unis
  // coûte jusqu'à ~2 $ (avis Amazon + 出海须知) ; 3 $ laisse la synthèse finir au lieu de couper le cours
  const ledger = new CostLedger(toMicros(Number(process.env.ENGINE_BUDGET_USD) || 3));
  // chaque appel aux sources est chronométré aussi (fournisseur, opération, résultat)
  const srcTime = new Map<string, { n: number; ms: number; max: number }>();
  const ctx = createContext({
    env: process.env,
    ledger,
    cache: new FileCache(`${CACHE}sources`),
    fetch: (input, init) => {
      stop();
      return fetch(input, signal ? { ...init, signal: init?.signal ? AbortSignal.any([init.signal, signal]) : signal } : init);
    },
    onAttempt: (a) => {
      const k = `${a.provider} ${a.op} ${a.status}`;
      const s = srcTime.get(k) ?? { n: 0, ms: 0, max: 0 };
      srcTime.set(k, { n: s.n + 1, ms: s.ms + a.ms, max: Math.max(s.max, a.ms) });
      if (a.status !== "ok" && a.status !== "cache" && a.status !== "skipped")
        console.log(`moteur ${market.id} · ${k} ${a.ms} ms ${a.detail ?? ""}`);
    },
  });
  // chaque appel à Claude est chronométré : la durée par étape (op) s'affiche à la fin
  const inner = new AnthropicLlm();
  const llmTime = new Map<string, { n: number; ms: number; max: number }>();
  const timed = async <T>(op: string, run: () => Promise<T>) => {
    stop();
    const t = Date.now();
    try {
      return await run();
    } finally {
      const s = llmTime.get(op) ?? { n: 0, ms: 0, max: 0 };
      const ms = Date.now() - t;
      llmTime.set(op, { n: s.n + 1, ms: s.ms + ms, max: Math.max(s.max, ms) });
    }
  };
  const llm: LlmClient = {
    parse: (call) => timed(call.op, () => inner.parse(call)),
    research: (call) => timed(call.op, () => inner.research(call)),
  };
  const llmCache = new FileCache(`${CACHE}llm`);
  const threads = 3;
  const perThread = 5;
  const t0 = Date.now();
  /** chronométrage dans la console du serveur, pour voir où part le temps */
  const lap = (label: string, since = t0) =>
    console.log(`moteur ${market.id} · ${label} (${((Date.now() - since) / 1000).toFixed(1)} s)`);

  // 1. requêtes natives du marché (le produit peut être saisi en chinois)
  onPhase("zhihu", 0.02);
  let queries = [product];
  try {
    queries = (await planQueries(llm, ledger, llmCache, { product, marketName: market.name, languages: market.languages, max: 3, company: company || undefined })).queries;
  } catch {
    // planificateur indisponible : requête brute
  }

  // côté Chine : requêtes Zhihu de base + angles proposés par Haiku ; 直答 lancé en parallèle (environ 1 min)
  // le nom chinois précis du produit (« 旅行包 » plutôt que « 街头潮流服饰 / 旅行包袋 ») sert aux requêtes de base et à 直答
  let productZh = product;
  let zhihuQueries = defaultZhihuQueries({ queries: [product, ...queries], market, threads, perThread });
  try {
    const planned = await planZhihuQueries(llm, ledger, llmCache, {
      product,
      marketNameZh: market.nameZh,
      domestic: !!market.domestic,
      max: ZHIHU_PLANNED,
      company: company || undefined,
    });
    productZh = planned.product;
    const base = defaultZhihuQueries({ queries: [productZh], market, threads, perThread });
    zhihuQueries = [...new Set([...base, ...planned.queries])];
  } catch {
    // requêtes Zhihu de base seulement
  }
  lap("requêtes prêtes");
  // Claude choisit les sources utiles pour CE produit (pas d'Amazon pour un logiciel…) ; Zhihu toujours
  let chosen: ConsumerSource[] = [];
  let skipped: ConsumerSource[] = [];
  try {
    const c = await chooseSources(llm, ledger, llmCache, { product, market, company: company || undefined });
    chosen = c.use;
    skipped = c.skipped;
    lap(`sources : ${chosen.join(", ")}${skipped.length ? ` (écartées : ${skipped.map((x) => `${x} — ${c.reasons[x] ?? "?"}`).join(" ; ")})` : ""}`);
  } catch {
    // choix impossible : toutes les sources du marché
    const { availableSources } = await import("../../engine/analysis/sources.ts");
    chosen = availableSources(market);
  }
  const uses = (s: ConsumerSource) => chosen.includes(s);
  // règles du marché (douane, normes, propriété intellectuelle, retours…), sourcées, en parallèle de la collecte
  const rulesPending = marketRules(llm, ledger, llmCache, { product, market, company: company || undefined }).catch((err) => {
    console.warn(`moteur : 出海须知 impossible (${err instanceof Error ? err.message : err})`);
    return [] as MarketRule[];
  });
  // avis Amazon (côté marché) : ne dépendent que des requêtes neutres, donc lancés tout de suite, pendant
  // l'éclaireur et l'apprentissage ; ils rejoignent la collecte ciblée. Jamais bloquants.
  const early = (name: string, connector: typeof amazonConnector): Promise<Evidence[]> =>
    connector
      .collect(ctx, { queries, market, threads, perThread })
      .then((r) => {
        lap(`  ${name} : ${r.evidence.length} preuves`);
        return r.evidence;
      })
      .catch((err) => {
        console.warn(`moteur : collecte ${name} impossible (${err instanceof Error ? err.message : err})`);
        return [];
      });
  const amazonPending = uses("amazon") ? early("amazon", amazonConnector) : Promise.resolve([] as Evidence[]);
  // 小红书 : la voix des consommateurs des marchés chinois (villes, 中国香港, 中国澳门)
  const xhsPending = uses("xiaohongshu") ? early("xiaohongshu", xiaohongshuConnector) : Promise.resolve([] as Evidence[]);
  // forums et sites d'avis locaux (Mumsnet, gutefrage, Dealabs, LIHKG…)
  const forumsPending = uses("forums") ? early("forums", forumsConnector) : Promise.resolve([] as Evidence[]);
  // vraies questions Zhihu ouvertes sur le PRODUIT (fin du cours : « 回到知乎 ») ; pas la ville : Zhihu renverrait
  // alors des questions sur la ville sans rapport
  const questionsPending = Promise.all(
    [productZh].map((query) =>
      zhihuQuestionRecommend(ctx, { query, count: 10 })
        .then((r) => r.value)
        .catch(() => []),
    ),
  ).then((lists) => {
    const seen = new Set<string>();
    // les recommandations dérivent parfois hors sujet : on garde les questions qui reprennent un mot (2 caractères) du produit
    const p = productZh.replace(/\s+/g, "");
    const words = [...p].slice(0, -1).map((c, i) => c + p[i + 1]);
    const onTopic = (t: string) => words.length === 0 || words.some((w) => t.includes(w));
    return lists
      .flat()
      .filter((q) => q.Title && q.Url && onTopic(q.Title) && !seen.has(q.Url) && !!seen.add(q.Url))
      .slice(0, 4)
      .map((q) => ({ title: q.Title!, url: q.Url! }));
  });
  const zhidaPending: Promise<ZhidaBriefing | null> = zhidaBriefing(ctx, { queries: [productZh, ...queries], market }).catch(() => null);

  // la collecte Zhihu ciblée finit bien avant les autres plateformes : elle déclenche l'aperçu
  let zhihuDone: (e: Evidence[]) => void = () => {};
  const zhihuDeep = new Promise<Evidence[]>((resolve) => (zhihuDone = resolve));
  // les plateformes sont interrogées en même temps (fournisseurs différents, aucun ne dépend d'un autre)
  const collect = async (extra: Partial<CollectOptions>, only: readonly string[] = ["zhihu", ...chosen]) => {
    const results = await Promise.all(
      PLATFORMS.filter((p) => only.includes(p)).map(async (platform) => {
        const connector = connectors[platform];
        if (!connector) return [];
        const t = Date.now();
        try {
          const r = await connector.collect(ctx, { queries, market, threads, perThread, zhihuQueries, ...extra });
          lap(`  ${platform} : ${r.evidence.length} preuves`, t);
          if (platform === "zhihu" && !extra.scout) zhihuDone(r.evidence);
          return r.evidence;
        } catch (err) {
          if (platform === "zhihu" && !extra.scout) zhihuDone([]);
          console.warn(`moteur : collecte ${platform} impossible (${err instanceof Error ? err.message : err})`);
          return [];
        }
      }),
    );
    return results.flat();
  };
  // aperçu Zhihu : dès la fin de la collecte Zhihu (et 直答, attendu 30 s au plus), sans bloquer le reste
  if (onPreview)
    void zhihuDeep
      .then(async (zh) => {
        if (!zh.length) return;
        const brief = await Promise.race([zhidaPending, new Promise<null>((r) => setTimeout(() => r(null), 30_000))]);
        const p = await zhihuPreview(llm, ledger, { product: productZh, placeZh: market.cityZh ?? market.nameZh, zhihu: zh, zhida: brief?.answer?.content ?? null });
        lap(`aperçu Zhihu : ${p.claims.length} 看法`);
        if (p.claims.length) onPreview(p);
      })
      .catch((err) => console.warn(`moteur : aperçu Zhihu impossible (${err instanceof Error ? err.message : err})`));

  // 2. éclaireur (recherche large) → ce qu'on en apprend (communautés, vocabulaire, aspects)
  onPhase("zhihu", 0.08);
  const scout = await collect({ scout: true });
  lap(`éclaireur : ${scout.length} preuves`);
  let aspects: AspectDef[] | undefined;
  let extra: Partial<CollectOptions> = {};
  onPhase("market", 0.22);
  try {
    const { plan } = await learnFromScout(llm, ledger, llmCache, scout, { product, marketName: market.name, languages: market.languages, seedQueries: queries });
    aspects = plan.aspects;
    queries = [...new Set([...queries.slice(0, 1), ...plan.queries])].slice(0, 4);
    const sampleProduct = `${queries[0] ?? product} (${product})`;
    extra = {
      communities: plan.communities.map((c) => c.name),
      archiveTerms: plan.archiveTerms,
      sample: { monthsBack: 24, monthsPerCommunity: 3, postsPerMonth: 100, extraCommunities: plan.generalCommunities },
      rankTexts: (texts) => classifyProductRelevance(llm, ledger, texts, { product: sampleProduct, concurrency: 8 }),
    };
  } catch {
    // apprentissage impossible : 2e passage avec les requêtes de départ
  }

  // 3. collecte ciblée
  onPhase("market", 0.3);
  // la collecte ciblée a un temps maximum (ENGINE_COLLECT_S, 120 s par défaut) : au-delà, on analyse ce qu'on a
  extra.deadlineAt = Date.now() + (Number(process.env.ENGINE_COLLECT_S) || 120) * 1000;
  lap("apprentissage fait");
  const deep = await collect(extra);
  lap(`collecte ciblée : ${deep.length} preuves`);
  const [amazon, xhs, forums] = await Promise.all([amazonPending, xhsPending, forumsPending]);
  let all = mergeEvidence(deep, amazon, xhs, forums, scout);
  // assez de données ? sinon on relance une fois les sources écartées (le choix de Claude peut être trop strict)
  const consumers = all.filter((e) => e.platform !== "zhihu").length;
  if (consumers < MIN_CONSUMER_EVIDENCE && skipped.length) {
    lap(`seulement ${consumers} voix de consommateurs : on ajoute ${skipped.join(", ")}`);
    const extraTop = { ...extra, deadlineAt: Date.now() + 90_000 };
    const more = await Promise.all([
      collect(extraTop, skipped.filter((x) => x === "reddit" || x === "quora")),
      skipped.includes("amazon") ? early("amazon", amazonConnector) : Promise.resolve([] as Evidence[]),
      skipped.includes("xiaohongshu") ? early("xiaohongshu", xiaohongshuConnector) : Promise.resolve([] as Evidence[]),
      skipped.includes("forums") ? early("forums", forumsConnector) : Promise.resolve([] as Evidence[]),
    ]);
    all = mergeEvidence(all, ...more);
  }
  const evidence = all.filter((e) => e.platform !== "zhihu");
  const zhihu = all.filter((e) => e.platform === "zhihu");
  const allQueries = [...new Set([...scout.map((e) => e.query), ...queries])];

  // 4. aspects appris sur l'échantillon aléatoire
  onPhase("consumers", 0.5);
  try {
    const induced = await induceAspects(llm, ledger, llmCache, evidence, { product, marketName: market.name });
    if (induced) aspects = induced.aspects;
  } catch {
    // grille de l'éclaireur gardée
  }

  // 5. analyse complète
  lap("aspects appris");
  onPhase("consumers", 0.56);
  const zhida = (await zhidaPending)?.answer?.content ?? null;
  lap("直答 reçu");
  onPhase("script", 0.62);
  const analysis = await analyze(llm, ledger, evidence, {
    queries: allQueries,
    aspects,
    product,
    company: company || undefined,
    marketName: market.name,
    // le marché lui-même : avis Amazon du pays, forums locaux (lus par domaine), subreddits du pays
    isLocal: localOf(market),
    audit: 0,
    // 180 au lieu de 120 : de la place pour les avis Amazon sans évincer Reddit et Quora (annotation en parallèle)
    maxTotal: 180,
    annotateConcurrency: 8,
    cache: new FileCache(`${CACHE}brands`),
    china: zhihu.length || zhida ? { zhihu, zhida } : undefined,
  });
  lap(`analyse : ${analysis.insights.length} enseignements, $${(ledger.spentMicros / 1e6).toFixed(2)}`);
  onPhase("board", 0.94);
  for (const [k, s] of [...srcTime].sort((a, b) => b[1].ms - a[1].ms).slice(0, 10))
    console.log(`  source ${k} : ${s.n} appel(s), le plus long ${(s.max / 1000).toFixed(1)} s, cumul ${(s.ms / 1000).toFixed(1)} s`);
  for (const [op, s] of [...llmTime].sort((a, b) => b[1].max - a[1].max))
    console.log(`  claude ${op} : ${s.n} appel(s), le plus long ${(s.max / 1000).toFixed(1)} s, cumul ${(s.ms / 1000).toFixed(1)} s`);

  const openQuestions0 = await questionsPending;
  const rules0 = await rulesPending;
  // liens montrés à l'utilisateur : ouverts une fois ; une page morte (404, domaine inexistant) est retirée,
  // une règle qui n'a plus aucune source vivante aussi
  const byId = new Map(all.map((e) => [e.id, e]));
  const shown = [
    ...(rules0 ?? []).flatMap((r) => r.sources.map((s) => s.url)),
    ...(openQuestions0 ?? []).map((q) => q.url),
    ...analysis.insights.flatMap((i) => [...i.evidenceIds, i.quoteEvidenceId ?? ""]).map((id) => byId.get(id)?.url ?? ""),
  ];
  const links = await checkLinks(shown);
  const dead = (u: string) => links[u] === "dead";
  const rules = rules0?.map((r) => ({ ...r, sources: r.sources.filter((s) => !dead(s.url)) })).filter((r) => r.sources.length > 0);
  const openQuestions = openQuestions0?.filter((q) => !dead(q.url));
  const nDead = Object.values(links).filter((s) => s === "dead").length;
  lap(`liens : ${Object.keys(links).length} vérifiés, ${nDead} morts retirés`);
  return {
    productZh,
    openQuestions,
    rules,
    links,
    market,
    product,
    queries,
    aspects: aspects ?? DEFAULT_ASPECTS,
    evidence: all,
    zhihu,
    zhida,
    analysis,
    costUsd: ledger.spentMicros / 1e6,
  };
}
