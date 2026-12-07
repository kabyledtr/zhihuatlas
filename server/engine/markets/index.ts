import type { MarketId, PlatformId } from "../core/index.ts";

export interface MarketConfig {
  readonly id: MarketId;
  readonly name: string;
  /** Nom en chinois, pour les requêtes Zhihu (côté Chine). */
  readonly nameZh: string;
  /** Langues des requêtes, la première est la langue principale. */
  readonly languages: readonly string[];
  /** Plateformes interrogées, par ordre d'importance. */
  readonly platforms: readonly PlatformId[];
  /** Subreddits utiles par défaut (découverte Arctic Shift et filtrage). */
  readonly subreddits: readonly string[];
  /** Domaine Quora du marché (ex. de.quora.com). */
  readonly quoraDomain: string;
  /** Boutique Amazon du marché (avis d'acheteurs) ; absent : pas d'Amazon local. */
  readonly amazonDomain?: string;
  /**
   * Marché chinois (ville, 中国香港, 中国澳门) : la « réalité locale » vient de 小红书 et le cours parle de
   * « 开拓 » au lieu de « 出海 ». Zhihu reste le côté « croyances » (答主, vendeurs, gens du métier).
   */
  readonly domestic?: boolean;
  /** Nom court de la ville pour les recherches (« 香港 » plutôt que « 中国香港 »). Défaut : nameZh. */
  readonly cityZh?: string;
  /** Forums et sites d'avis locaux, lus par Tavily (recherche limitée au domaine). */
  readonly forums?: readonly {
    readonly platform: PlatformId;
    readonly domain: string;
    /** nom affiché (sinon le domaine) */
    readonly name?: string;
    /** « zhihu » : lu par la recherche web de Zhihu (sites chinois) ; sinon par Tavily */
    readonly via?: "zhihu";
    /** autres domaines du même site */
    readonly hosts?: readonly string[];
  }[];
}

/**
 * Configuration par pays. Ajouter un marché = ajouter une entrée ici, sans toucher aux agents.
 * Voir ARCHITECTURE-MARCHE-CIBLE.md §4.
 */
export const markets: Record<MarketId, MarketConfig> = {
  US: {
    id: "US",
    nameZh: "美国",
    name: "États-Unis",
    languages: ["en"],
    platforms: ["reddit", "quora", "x", "tiktok", "web"],
    subreddits: ["BuyItForLife", "AskAnAmerican", "Frugal"],
    quoraDomain: "www.quora.com",
    amazonDomain: "www.amazon.com",
    forums: [{ platform: "web", domain: "slickdeals.net" }],
  },
  UK: {
    id: "UK",
    nameZh: "英国",
    name: "Royaume-Uni",
    languages: ["en"],
    platforms: ["reddit", "quora", "x", "tiktok", "mumsnet", "mse", "trustpilot", "web"],
    subreddits: ["unitedkingdom", "AskUK", "CasualUK", "UKPersonalFinance"],
    quoraDomain: "www.quora.com",
    amazonDomain: "www.amazon.co.uk",
    forums: [{ platform: "mumsnet", domain: "mumsnet.com" }, { platform: "mse", domain: "moneysavingexpert.com" }, { platform: "web", domain: "hotukdeals.com" }],
  },
  DE: {
    id: "DE",
    nameZh: "德国",
    name: "Allemagne",
    languages: ["de", "en"],
    platforms: ["reddit", "gutefrage", "mydealz", "quora", "x", "tiktok", "web"],
    subreddits: ["de", "germany", "Finanzen"],
    quoraDomain: "de.quora.com",
    amazonDomain: "www.amazon.de",
    forums: [{ platform: "gutefrage", domain: "gutefrage.net" }, { platform: "mydealz", domain: "mydealz.de" }],
  },
  FR: {
    id: "FR",
    nameZh: "法国",
    name: "France",
    languages: ["fr", "en"],
    platforms: ["reddit", "amazon", "quora", "web"],
    subreddits: ["france", "AskFrance", "vosfinances", "conseiljuridique"],
    quoraDomain: "fr.quora.com",
    amazonDomain: "www.amazon.fr",
    forums: [{ platform: "web", domain: "dealabs.com" }, { platform: "web", domain: "forum.doctissimo.fr" }, { platform: "web", domain: "forum.hardware.fr" }],
  },
  IN: {
    id: "IN",
    nameZh: "印度",
    name: "Inde",
    languages: ["en", "hi"],
    platforms: ["reddit", "quora", "amazon", "web"],
    subreddits: ["india", "AskIndia", "IndiaShopping", "bangalore", "mumbai", "delhi"],
    quoraDomain: "www.quora.com",
    amazonDomain: "www.amazon.in",
    forums: [{ platform: "web", domain: "mouthshut.com" }, { platform: "web", domain: "flipkart.com" }],
  },
  KR: {
    id: "KR",
    nameZh: "韩国",
    name: "Corée du Sud",
    languages: ["ko"],
    platforms: ["naver_kin", "naver_blog", "naver_cafe", "daum_cafe", "web"],
    subreddits: ["korea"],
    quoraDomain: "www.quora.com",
  },
  HK: {
    id: "HK",
    nameZh: "中国香港",
    name: "Hong Kong",
    languages: ["zh-Hant", "yue", "en"],
    platforms: ["xiaohongshu", "lihkg", "openrice", "discuss_hk", "reddit", "instagram", "zhihu", "web"],
    subreddits: ["HongKong"],
    quoraDomain: "www.quora.com",
    domestic: true,
    cityZh: "香港",
    forums: [{ platform: "lihkg", domain: "lihkg.com" }, { platform: "discuss_hk", domain: "discuss.com.hk" }, { platform: "web", domain: "post.smzdm.com", name: "什么值得买", via: "zhihu" }],
  },
  MO: {
    id: "MO",
    nameZh: "中国澳门",
    name: "Macao",
    languages: ["zh-Hant", "yue", "pt"],
    platforms: ["xiaohongshu", "openrice", "zhihu", "web"],
    subreddits: ["Macau"],
    quoraDomain: "www.quora.com",
    domestic: true,
    cityZh: "澳门",
    forums: [{ platform: "web", domain: "post.smzdm.com", name: "什么值得买", via: "zhihu" }],
  },
  CN_GZ: {
    id: "CN_GZ",
    nameZh: "广州",
    name: "Canton (Guangzhou) (Chine, 广东省)",
    languages: ["zh"],
    platforms: ["xiaohongshu", "zhihu"],
    subreddits: [],
    quoraDomain: "www.quora.com",
    domestic: true,
    forums: [{ platform: "web", domain: "post.smzdm.com", name: "什么值得买", via: "zhihu" }],
  },
  CN_SZ: {
    id: "CN_SZ",
    nameZh: "深圳",
    name: "Shenzhen (Chine, 广东省)",
    languages: ["zh"],
    platforms: ["xiaohongshu", "zhihu"],
    subreddits: [],
    quoraDomain: "www.quora.com",
    domestic: true,
    forums: [{ platform: "web", domain: "post.smzdm.com", name: "什么值得买", via: "zhihu" }],
  },
  CN_DG: {
    id: "CN_DG",
    nameZh: "东莞",
    name: "Dongguan (Chine, 广东省)",
    languages: ["zh"],
    platforms: ["xiaohongshu", "zhihu"],
    subreddits: [],
    quoraDomain: "www.quora.com",
    domestic: true,
    forums: [{ platform: "web", domain: "post.smzdm.com", name: "什么值得买", via: "zhihu" }],
  },
  CN_FS: {
    id: "CN_FS",
    nameZh: "佛山",
    name: "Foshan (Chine, 广东省)",
    languages: ["zh"],
    platforms: ["xiaohongshu", "zhihu"],
    subreddits: [],
    quoraDomain: "www.quora.com",
    domestic: true,
    forums: [{ platform: "web", domain: "post.smzdm.com", name: "什么值得买", via: "zhihu" }],
  },
  CN_BJ: {
    id: "CN_BJ",
    nameZh: "北京",
    name: "Pékin (Chine, 北京市)",
    languages: ["zh"],
    platforms: ["xiaohongshu", "zhihu"],
    subreddits: [],
    quoraDomain: "www.quora.com",
    domestic: true,
    forums: [{ platform: "web", domain: "post.smzdm.com", name: "什么值得买", via: "zhihu" }],
  },
  CN_SH: {
    id: "CN_SH",
    nameZh: "上海",
    name: "Shanghai (Chine, 上海市)",
    languages: ["zh"],
    platforms: ["xiaohongshu", "zhihu"],
    subreddits: [],
    quoraDomain: "www.quora.com",
    domestic: true,
    forums: [{ platform: "web", domain: "post.smzdm.com", name: "什么值得买", via: "zhihu" }],
  },
  CN_HZ: {
    id: "CN_HZ",
    nameZh: "杭州",
    name: "Hangzhou (Chine, 浙江省)",
    languages: ["zh"],
    platforms: ["xiaohongshu", "zhihu"],
    subreddits: [],
    quoraDomain: "www.quora.com",
    domestic: true,
    forums: [{ platform: "web", domain: "post.smzdm.com", name: "什么值得买", via: "zhihu" }],
  },
  CN_CD: {
    id: "CN_CD",
    nameZh: "成都",
    name: "Chengdu (Chine, 四川省)",
    languages: ["zh"],
    platforms: ["xiaohongshu", "zhihu"],
    subreddits: [],
    quoraDomain: "www.quora.com",
    domestic: true,
    forums: [{ platform: "web", domain: "post.smzdm.com", name: "什么值得买", via: "zhihu" }],
  },
  CN_WH: {
    id: "CN_WH",
    nameZh: "武汉",
    name: "Wuhan (Chine, 湖北省)",
    languages: ["zh"],
    platforms: ["xiaohongshu", "zhihu"],
    subreddits: [],
    quoraDomain: "www.quora.com",
    domestic: true,
    forums: [{ platform: "web", domain: "post.smzdm.com", name: "什么值得买", via: "zhihu" }],
  },
  CN_XA: {
    id: "CN_XA",
    nameZh: "西安",
    name: "Xi\'an (Chine, 陕西省)",
    languages: ["zh"],
    platforms: ["xiaohongshu", "zhihu"],
    subreddits: [],
    quoraDomain: "www.quora.com",
    domestic: true,
    forums: [{ platform: "web", domain: "post.smzdm.com", name: "什么值得买", via: "zhihu" }],
  },
};

export function getMarket(id: string): MarketConfig {
  const market = markets[id.toUpperCase() as MarketId];
  if (!market)
    throw new Error(`Marché inconnu : ${id}. Valeurs possibles : ${Object.keys(markets).join(", ")}`);
  return market;
}
