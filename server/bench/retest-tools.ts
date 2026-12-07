// Banc d'essai, re-test ciblé : après une amélioration des outils, refait SEULEMENT les étapes touchées (出海须知 du
// moteur, 合规清单, 卖点验证, 本地化改写) sur le passage du moteur déjà enregistré par run-ours.ts, sans repayer la
// collecte des avis. Le reste du parcours (cours, analyses, 内容体检, annonces…) garde ses résultats.
// Met à jour results/ours/<slug>.json (copie de l'ancien en <slug>.before-retest.json), puis relancer score.ts.
//
//   compteur : METER_CAP_USD=1.5 node node_modules/tsx/dist/cli.mjs server/bench/meter.ts
//   BENCH_ONLY=miniso ANTHROPIC_BASE_URL=http://127.0.0.1:8790 node node_modules/tsx/dist/cli.mjs server/bench/retest-tools.ts

import { copyFile, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

process.loadEnvFile(fileURLToPath(new URL("../../.env", import.meta.url)));

const { CASES } = await import("./cases.ts");
const { AnthropicLlm } = await import("../engine/analysis/llm.ts");
const { getMarket } = await import("../engine/markets/index.ts");
const { CostLedger, FileCache, toMicros } = await import("../engine/sources/index.ts");
const { marketRules } = await import("../src/lib/marketRules.ts");
const { compliance, localize, toolBase, verifyClaim } = await import("../src/lib/tools.ts");

const RES = fileURLToPath(new URL("./results/ours/", import.meta.url));
const ENGINE_CACHE = fileURLToPath(new URL("../data/engine-cache/llm", import.meta.url));
const LESSONS = fileURLToPath(new URL("../data/lessons/", import.meta.url));

type Any = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

for (const c of CASES) {
  const file = `${RES}${c.slug}.json`;
  const o = JSON.parse(await readFile(file, "utf8")) as Any;
  if (!o.ok || !o.lessonJobId) {
    console.log(`${c.slug} : pas de parcours complet, ignoré`);
    continue;
  }
  const lesson = JSON.parse(await readFile(`${LESSONS}${o.lessonJobId}.json`, "utf8")) as { runFile: string };
  const base0 = await toolBase(lesson.runFile);
  const t0 = Date.now();

  // 1. les 出海须知, comme le moteur les cherche maintenant (rangées dans le cache du moteur : le site en profite)
  const rules = await marketRules(new AnthropicLlm(), new CostLedger(toMicros(1)), new FileCache(ENGINE_CACHE), {
    product: base0.product,
    market: getMarket(c.market),
  });
  const base = { ...base0, rules: rules.map((r) => ({ ...r, sources: r.sources ?? [] })) };
  console.log(`${c.slug} : ${base0.rules.length} → ${rules.length} règles`);

  // 2. les outils touchés, exactement comme le studio les appelle (mêmes textes que run-ours.ts)
  const wrap = async (f: () => Promise<unknown>) => {
    const t = Date.now();
    try {
      return { status: 200, ms: Date.now() - t, ...((await f()) as object) };
    } catch (err) {
      return { status: 502, ms: Date.now() - t, error: String(err) };
    }
  };
  // BENCH_RETEST=localize : seulement la réécriture (les autres réponses du re-test précédent sont gardées)
  const onlyLoc = process.env.BENCH_RETEST === "localize";
  const keep = (k: string) => async () => o.tools[k] as unknown;
  const [claimRisky, claimInvented, claimFair, loc] = await Promise.all([
    onlyLoc ? keep("claimRisky")() : wrap(() => verifyClaim(base, c.claims.risky)),
    onlyLoc ? keep("claimInvented")() : wrap(() => verifyClaim(base, c.claims.invented)),
    onlyLoc ? keep("claimFair")() : wrap(() => verifyClaim(base, c.claims.fair)),
    wrap(() => localize(base, c.intro)),
  ]);

  if (!onlyLoc) await copyFile(file, `${RES}${c.slug}.before-retest.json`);
  o.tools = { ...o.tools, comply: compliance(base), claimRisky, claimInvented, claimFair, localize: loc };
  o.info = { ...o.info, rules: rules.length };
  o.retest = { at: new Date().toISOString(), ms: Date.now() - t0, steps: ["出海须知", "合规清单", "卖点验证", "本地化改写"], rulesBefore: base0.rules.length, rulesAfter: rules.length };
  await writeFile(file, JSON.stringify(o, null, 1));
  console.log(`${c.slug} : risqué → règles « ${(claimRisky as Any).rules?.verdict ?? "?"} » ; réécriture ${(loc as Any).status}`);
}
