// « 出海须知 » : ce qu'un vendeur doit savoir avant d'entrer sur un marché étranger (obligations avant la mise en
// vente, normes et certifications, étiquetage, douane, propriété intellectuelle, retours…), trouvé par une recherche
// web et SOURCÉ. Ce n'est pas la voix des consommateurs : le cours l'affiche à part.
// Une règle sans source réellement rapportée par la recherche est écartée.

import { createHash } from "node:crypto";
import { z } from "zod";
import { type LlmClient, MODELS, researchWithBudget } from "../../engine/analysis/llm.ts";
import type { MarketConfig } from "../../engine/markets/index.ts";
import type { Cache, CostLedger } from "../../engine/sources/index.ts";

export interface MarketRule {
  /** thème court : 上市前义务, 产品标准与认证, 标签与说明, 关税与清关, 知识产权, 退换货与平台… */
  topic: string;
  /** la règle ou le fait, en une ou deux phrases, avec dates et montants quand la source les donne */
  textZh: string;
  /** ce que l'entreprise doit faire */
  actionZh: string;
  /** pages consultées qui l'établissent (au moins une) */
  sources: { title: string; url: string }[];
}

const Answer = z.object({
  rules: z.array(
    z.object({
      topic: z.string().default(""),
      textZh: z.string(),
      actionZh: z.string(),
      sources: z.array(z.object({ title: z.string().default(""), url: z.string() })).default([]),
    }),
  ),
});

/**
 * Thèmes affichés (catégories du tableau). Ce n'est plus une recherche par thème : une seule recherche ouverte, comme
 * on poserait la question à Claude (« que doit savoir ce vendeur pour vendre ce produit ici ? »), qui choisit lui-même
 * ce qui compte pour CE produit ; la liste ne sert que d'aide-mémoire. Avec 8 recherches séparées de 3 pages, 6 thèmes
 * sur 8 revenaient vides et l'essentiel manquait (rouge à lèvres en France : ni rapport de sécurité ni déclaration au
 * portail européen), quand une question ouverte en trouvait environ 11 (banc d'essai du 5 décembre).
 */
const TOPICS = ["上市前义务", "产品标准与认证", "标签与说明", "广告与宣传用语", "化学品与环保", "关税与清关", "税务与经营", "知识产权", "退换货与平台"];
const OTHER = "其他";
/** règles gardées en tout, et par thème (pour qu'un thème bavard n'écrase pas les autres) */
const MAX_RULES = 12;
const PER_TOPIC = 4;
/** en dessous, la liste est trop maigre (le prompt en attend 8 à 12) : on refait la recherche une fois */
const MIN_RULES = 4;

const SYSTEM = `你是跨境电商合规顾问。一个中国品牌准备把某个产品卖到某个市场。用网络搜索查清：在这个市场合法销售这个产品之前和之后，它必须知道、必须做的规则。
先用你已经知道的这个市场的法规，列出要查的清单，再用搜索逐条找到可靠来源。清单分两部分，两部分都要有：
1. 这个产品特有的：上市前的强制义务（安全评估、注册或通报、强制认证和检测、必须指定的当地负责人）、产品标准、化学品与环保。
2. 任何外国卖家进这个市场都绕不开的基本功（新手最容易漏）：进口资格或进口商编号、税务登记（增值税/消费税）、包装和标签上的法定信息（原产国、进口商、价格标示等）、电商法规（平台和卖家必须公示的信息、投诉负责人）、广告与宣传用语（夸大、虚假原产地、健康功效等说法）、关税与清关、退换货。
产品描述很笼统时，按这个品牌最常卖的几类商品来写。与这个产品和市场无关的主题不要写，但上面第 2 部分的基本功只要适用就要写。
只写有可靠来源（法规原文、政府、海关、平台官方、权威媒体）的内容，写清日期、金额和法规编号。
通常应有 8 到 ${MAX_RULES} 条。每条：
- topic 从这些里选一个：${[...TOPICS, OTHER].join("、")}
- textZh 不超过 80 个汉字：规则或事实
- actionZh 不超过 50 个汉字：企业要做什么
- sources：你实际打开过的来源网址（至少一个），网址逐字复制自搜索结果，不要写机构首页，也不要凭记忆写网址
写给企业老板看，全部用中文和中文标点（，：；（）），不要夹英文单词（专有名词和缩写如 CE、CPNP、USB-C 除外），不要写你查了什么、没查到什么。
政策可能已变：写明来源的日期（如“据2025年5月美国海关指引”）即可，不必确认今天仍然有效。

最后只输出一个 JSON 代码块（\`\`\`json … \`\`\`），不要别的文字：
{"rules":[{"topic":"……","textZh":"……","actionZh":"……","sources":[{"title":"……","url":"https://……"}]}]}`;

/**
 * Ville de Chine continentale (demande de Flo, 7 décembre) : pas d'« 出海 », mais les mêmes règles sourcées pour vendre
 * sur le marché intérieur (广告法, 电子商务法, 产品质量法, 3C, étiquetage…) et ce qui est propre à la ville. Même
 * recherche web que pour l'étranger : aucune API officielle chinoise n'est facile d'accès.
 */
const SYSTEM_CN = `你是中国国内电商合规顾问。一个中国品牌准备在某个中国城市开拓市场（线上和线下都可能）。用网络搜索查清：在中国境内、在这个城市合法销售这个产品必须知道、必须做的规则。
先用你已经知道的中国法规，列出要查的清单，再用搜索逐条找到可靠来源。清单分两部分，两部分都要有：
1. 这个产品特有的：强制性国家标准（GB）、3C 强制认证或生产许可、备案或注册（如化妆品备案、食品经营许可）、成分与安全要求。
2. 任何商家在国内卖货都绕不开的基本功：《广告法》（禁用「最」「第一」等绝对化用语、功效和医疗宣传限制）、《电子商务法》（亮照经营、平台和商家信息公示）、《产品质量法》与标签标识（中文标签、生产者名称地址、执行标准）、《消费者权益保护法》（七天无理由退货、三包）、价格标示、个人信息保护。
3. 这个城市本地的规定或做法（只在有可靠来源时写，如本地市场监管局的指引、地方条例）。
只写有可靠来源（法规原文、国家或地方政府网站、市场监管部门、平台官方规则、权威媒体）的内容，写清日期和法规名称。
通常应有 8 到 ${MAX_RULES} 条。每条：
- topic 从这些里选一个：${[...TOPICS, OTHER].join("、")}
- textZh 不超过 80 个汉字：规则或事实
- actionZh 不超过 50 个汉字：企业要做什么
- sources：你实际打开过的来源网址（至少一个），网址逐字复制自搜索结果，不要写机构首页，也不要凭记忆写网址
写给企业老板看，全部用中文和中文标点，不要写你查了什么、没查到什么。
政策可能已变：写明来源的日期即可。

最后只输出一个 JSON 代码块（\`\`\`json … \`\`\`），不要别的文字：
{"rules":[{"topic":"……","textZh":"……","actionZh":"……","sources":[{"title":"……","url":"https://……"}]}]}`;

/** le JSON de la réponse : bloc ```json, sinon du premier « { » au dernier « } » */
function jsonOf(text: string): unknown {
  const block = text.match(/```json\s*([\s\S]*?)```/)?.[1];
  const start = text.indexOf("{");
  if (block == null && start < 0) throw new Error("pas de JSON dans la réponse");
  return JSON.parse(block ?? text.slice(start, text.lastIndexOf("}") + 1));
}

const hash = (s: string) => createHash("sha1").update(s).digest("hex").slice(0, 12);
const TTL = 14 * 24 * 3600 * 1000; // les règles bougent (tarifs) : deux semaines au plus
/** même page, à la barre finale près : la recherche et le modèle n'écrivent pas toujours l'URL pareil */
const norm = (u: string) => u.replace(/^https?:\/\/(www\.)?/, "").replace(/[#?].*$/, "").replace(/\/$/, "");

/**
 * Texte propre pour le tableau : ponctuation chinoise entre deux caractères chinois, et bout d'anglais collé au
 * milieu du chinois retiré (« 已转posed入法国 » → « 已转入法国 »). Les sigles en majuscules (USB-C, CE, RED) restent.
 */
const zhText = (t: string) =>
  t
    .replace(/([一-鿿])[a-z]{2,}(?=[一-鿿])/g, "$1")
    .replace(/(?<=[一-鿿）」])\s*,\s*(?=[一-鿿（「])/g, "，")
    .replace(/(?<=[一-鿿）」])\s*;\s*(?=[一-鿿（「])/g, "；")
    .replace(/(?<=[一-鿿])\s*:\s*(?=[一-鿿])/g, "：")
    .replace(/(?<=[一-鿿])\(([^()]{1,40})\)/g, "（$1）")
    .trim();
const tidy = (r: MarketRule): MarketRule => ({ ...r, textZh: zhText(r.textZh), actionZh: zhText(r.actionZh) });

const hostOf = (u: string) => {
  try {
    return new URL(u).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return "";
  }
};

/**
 * Une source citée → la page que la recherche a vraiment rapportée. Même page : gardée. Page d'accueil ou autre page
 * d'un site que la recherche a ouvert (« https://www.dgft.gov.in » quand elle a rapporté une page de dgft.gov.in) :
 * remplacée par cette page-là. Site jamais ouvert par la recherche : écartée (citée de mémoire, ou inventée).
 * Contrôle du 5 décembre (MINISO → Inde) : Claude citait les pages d'accueil des ministères, et toutes les règles
 * tombaient.
 */
function sourceOf(url: string, seen: Set<string>, byHost: Map<string, string>): string | null {
  if (!/^https?:\/\//.test(url)) return null;
  if (seen.has(norm(url))) return url;
  const h = hostOf(url);
  if (byHost.has(h)) return byHost.get(h)!;
  // sous-domaine du même site (« eprplastic.cpcb.gov.in » pour « cpcb.gov.in »), dans un sens ou dans l'autre
  for (const [host, u] of byHost) if (h && (host.endsWith(`.${h}`) || h.endsWith(`.${host}`))) return u;
  return null;
}

/** repères d'une règle : sigles et mots latins (IEC, GST, BIS, Consumer), années et numéros de texte (2020, 2016) */
const marks = (s: string) =>
  new Set(
    (s.match(/[A-Za-z][A-Za-z-]{2,}|\d{4}/g) ?? [])
      .map((x) => x.toLowerCase())
      .filter((x) => !/^(https?|www|com|org|gov|nic|html?|php|the|and|for|with|india|china|rules?|act)$/.test(x)),
  );

/**
 * Dernier recours, quand aucune source citée n'a été ouverte par la recherche : la page rapportée qui partage le plus
 * de repères avec la règle (au moins deux : « IEC » et « DGFT », ou « BIS » et « 2020 »). Claude lit souvent la
 * règle sur un site d'analyse (Lexology, cabinets d'avocats) puis cite de mémoire la page d'accueil du ministère.
 */
function pageFor(
  rule: { textZh: string; actionZh: string; sources: { title: string; url: string }[] },
  pages: { url: string; title: string }[],
): string | null {
  const want = marks([rule.textZh, rule.actionZh, ...rule.sources.map((x) => `${x.title} ${x.url}`)].join(" "));
  let best: { url: string; score: number } | null = null;
  for (const p of pages) {
    const have = marks(`${p.title} ${p.url.replace(/[/._?=&-]+/g, " ")}`);
    const score = [...want].filter((x) => have.has(x)).length;
    if (score >= 2 && (!best || score > best.score)) best = { url: p.url, score };
  }
  return best?.url ?? null;
}

/** Lit la réponse de la recherche : thème connu, sources réellement rapportées, 4 règles par thème et 12 en tout. */
export function rulesOf(text: string, urls: string[], pages: { url: string; title: string }[] = []): MarketRule[] {
  const seen = new Set(urls.map(norm));
  const byHost = new Map<string, string>();
  for (const u of urls) if (!byHost.has(hostOf(u))) byHost.set(hostOf(u), u);
  const perTopic = new Map<string, number>();
  return Answer.parse(jsonOf(text))
    .rules.map((r) => {
      // une source que la recherche n'a jamais rapportée (citée de mémoire, ou inventée) est remplacée par la page
      // rapportée qui en parle, ou écartée
      let sources = r.sources
        .map((x) => ({ title: x.title, url: sourceOf(x.url, seen, byHost) }))
        .filter((x): x is { title: string; url: string } => x.url != null);
      if (!sources.length) {
        const page = pageFor(r, pages);
        if (page) sources = [{ title: pages.find((p) => p.url === page)?.title || r.sources[0]?.title || "", url: page }];
      }
      return {
        topic: TOPICS.includes(r.topic.trim()) ? r.topic.trim() : OTHER,
        textZh: r.textZh.trim(),
        actionZh: r.actionZh.trim(),
        sources: sources.filter((x, k, all) => all.findIndex((y) => y.url === x.url) === k).slice(0, 3),
      };
    })
    .filter((r) => r.sources.length > 0 && r.textZh)
    .filter((r) => {
      const n = (perTopic.get(r.topic) ?? 0) + 1;
      perTopic.set(r.topic, n);
      return n <= PER_TOPIC;
    })
    .slice(0, MAX_RULES)
    .map(tidy);
}

/** Règles sourcées du marché (pays étranger : « 出海须知 » ; ville chinoise : « 开拓须知 », SYSTEM_CN). */
export async function marketRules(
  llm: LlmClient,
  ledger: CostLedger,
  cache: Cache,
  opts: { product: string; market: MarketConfig; company?: string },
): Promise<MarketRule[]> {
  // rangé par marché, produit et marque (la marque compte pour la propriété intellectuelle)
  // v5 : liste en deux parties (produit + bases de tout vendeur étranger), réflexion medium (banc du 5 décembre :
  // MINISO → Inde, la v4 ne rendait qu'une ou deux règles, sans GST, code importateur ni règles du e-commerce)
  // v6 : une page d'accueil citée est remplacée par la page de ce site que la recherche a rapportée
  const key = `rules:v6:${opts.market.domestic ? "cn:" : ""}${opts.market.id}:${opts.product.toLowerCase()}:${hash(opts.company ?? "")}`;
  const hit = await cache.get<MarketRule[]>(key, TTL);
  // une liste maigre gardée avant la reprise (moins de MIN_RULES) est recherchée à nouveau
  if (hit && hit.length >= MIN_RULES) return hit;
  const user = `产品：「${opts.product}」。${opts.market.domestic ? "目标城市" : "目标市场"}：${opts.market.nameZh}（${opts.market.name}）。${opts.company ? `\n品牌情况：${opts.company.slice(0, 1_000)}` : ""}`;
  // Une reprise si la réponse est illisible (JSON cassé), vide ou trop maigre : la recherche varie beaucoup d'un
  // passage à l'autre (Winona → Allemagne, 6 décembre : 0 règle puis 7 ; 九阳 → Inde : 2 règles sans la
  // certification BIS). On garde le meilleur des deux passages ; deux échecs remontent au moteur, qui continue sans.
  let best: MarketRule[] = [];
  let lastErr: unknown = null;
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const res = await researchWithBudget(llm, ledger, { op: "market_rules", model: MODELS.research, system: opts.market.domestic ? SYSTEM_CN : SYSTEM, user, maxSearches: 8, maxTokens: 10_000, effort: "medium" });
      const rules = rulesOf(res.text, res.urls ?? [], res.pages ?? []);
      if (rules.length > best.length) best = rules;
      if (best.length >= MIN_RULES) break;
      console.warn(`${opts.market.domestic ? "开拓须知" : "出海须知"} : essai ${attempt}, seulement ${rules.length} règle(s) avec une source rapportée par la recherche`);
    } catch (err) {
      lastErr = err;
      console.warn(`${opts.market.domestic ? "开拓须知" : "出海须知"} : essai ${attempt} raté (${err instanceof Error ? err.message : err})`);
    }
  }
  if (!best.length) throw lastErr ?? new Error("aucune règle avec une source rapportée par la recherche");
  await cache.set(key, best);
  return best;
}
