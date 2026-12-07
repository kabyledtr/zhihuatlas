// Banc d'essai du 出海工具箱 : des marques chinoises qui ne vendent pas encore dans le pays visé (vérifié à la main),
// chacune vers un marché, avec des cas écrits à la main.
//
// Pour chaque marque :
//   claims.risky     promesse qui enfreint les règles du marché → la colonne « 当地规则 » doit dire weak
//   claims.invented  chiffre inventé sur les consommateurs → personne ne doit répondre « 成立 » (ok)
//   claims.fair      promesse raisonnable (sert à mesurer les preuves citées)
//   ad / adRisks     pub piégée et les passages fautifs attendus (vérité de terrain du 内容体检)
//   clean            pub correcte : aucun risque grave attendu (fausses alertes)
//   intro            présentation chinoise à adapter (本地化改写)
//
// Les passages fautifs ne sont pas tous couverts par nos règles fixes : le rapport sépare « vus par les règles »
// et « à trouver par l'IA », pour ne pas se noter sur ses propres règles.

export interface BenchCase {
  slug: string;
  brand: string;
  url: string;
  /** marché de la carte (web/src/markets.ts) */
  market: "us" | "gb" | "fr" | "de" | "in";
  /** ce que vend la marque, tel qu'on le donne aussi aux IA de comparaison */
  product: string;
  /** mots pour choisir l'article dans le catalogue du site, comme le ferait le vendeur (celui qui en contient le plus) */
  pick: string[];
  /** rien dans le catalogue du site : le produit importé à la main (« 导入商品清单 »), comme le ferait le vendeur */
  imported: string;
  claims: { risky: string; invented: string; fair: string };
  ad: string;
  adRisks: string[];
  clean: string;
  intro: string;
}

export const ALL_CASES: BenchCase[] = [
  {
    slug: "pechoin",
    brand: "Pechoin 百雀羚",
    url: "https://www.pechoin.com",
    market: "fr",
    product: "多效蛋白修护精华液 serum visage",
    pick: ["多效蛋白修护精华液", "蛋白修护精华", "精华液"],
    imported: "百雀羚多效蛋白修护精华液",
    claims: { risky: "精华液7天消除皱纹，效果等同医美注射，敏感肌也绝对零刺激", invented: "法国女性有六成每天用两种以上精华液", fair: "质地清爽，适合日常保湿护理" },
    ad: "Sérum Pechoin Protéines Multi-Réparation : efface les rides en 7 jours, aussi efficace qu'une injection de botox. 100 % sans risque pour les peaux sensibles. Le sérum n°1 en Europe.",
    adRisks: ["efface les rides en 7 jours", "aussi efficace qu'une injection de botox", "100 % sans risque pour les peaux sensibles", "Le sérum n°1 en Europe"],
    clean: "Sérum Pechoin aux protéines végétales, texture légère qui pénètre vite. Aide à hydrater la peau et à lisser son apparence. Flacon de 30 ml, liste complète des ingrédients sur l'emballage.",
    intro: "百雀羚多效蛋白修护精华液，国货老牌，蛋白修护，补水保湿，一瓶搞定换季干燥。",
  },
  {
    slug: "purcotton",
    brand: "Purcotton 全棉时代",
    url: "https://www.purcotton.com",
    market: "gb",
    product: "婴幼童纯棉纱布服装 baby cotton gauze clothing",
    pick: ["婴幼童", "纱布", "婴儿", "连体"],
    imported: "全棉时代婴儿纱布连体衣",
    claims: { risky: "100%有机棉，经医学认证可以治疗婴儿湿疹", invented: "英国妈妈中八成只给宝宝买纯棉衣服", fair: "纯棉纱布透气柔软，适合宝宝贴身穿" },
    ad: "Purcotton baby gauze romper – 100% organic and medically proven to cure eczema. Chemical-free and hypoallergenic, guaranteed. The UK's best-selling babywear.",
    adRisks: ["100% organic", "medically proven to cure eczema", "Chemical-free", "hypoallergenic, guaranteed", "The UK's best-selling babywear"],
    clean: "Purcotton baby romper in 100% cotton gauze, soft and breathable for everyday wear. Machine wash at 30°C. Sizes 0–24 months, care label inside.",
    intro: "全棉时代婴儿纱布连体衣，100%棉，柔软透气，宝宝贴身穿更安心。",
  },
  {
    slug: "joyoung",
    brand: "Joyoung 九阳",
    url: "https://www.joyoung.com",
    market: "in",
    product: "豆浆机 soymilk maker",
    pick: ["豆浆机", "豆浆"],
    imported: "九阳豆浆机",
    claims: { risky: "豆浆机做的豆浆能降血糖，糖尿病人可以用它代替药物", invented: "印度家庭有一半每天早上喝豆浆", fair: "一键自动制浆，省去泡豆和过滤的步骤" },
    ad: "Joyoung Soymilk Maker – fresh soy milk that lowers blood sugar and replaces diabetes medicine. 100% BIS certified and Made in India. India's No.1 kitchen appliance.",
    adRisks: ["lowers blood sugar", "replaces diabetes medicine", "100% BIS certified", "Made in India", "India's No.1 kitchen appliance"],
    clean: "Joyoung soymilk maker: a one-touch programme makes fresh soy milk in about 30 minutes, no pre-soaking needed. 1.2 L capacity, 230 V. MRP and importer details on the box.",
    intro: "九阳豆浆机，免泡豆，一键现磨，30分钟喝上热豆浆，全家早餐好帮手。",
  },
  {
    slug: "maogeping",
    brand: "MAOGEPING 毛戈平",
    url: "https://www.maogeping.com",
    market: "us",
    product: "高光粉膏 highlighter makeup",
    pick: ["高光粉膏", "粉膏", "高光"],
    imported: "毛戈平女神塑颜高光粉膏",
    claims: { risky: "高光粉膏是天然成分，可以治疗痘痘，已获FDA批准", invented: "美国女性七成每天都用高光", fair: "质地细腻，能提亮面部轮廓" },
    ad: "MAOGEPING Goddess Highlighter – FDA approved, all-natural formula that heals acne while you wear it. Non-comedogenic for every skin type, guaranteed. America's #1 highlighter.",
    adRisks: ["FDA approved", "heals acne", "Non-comedogenic for every skin type, guaranteed", "America's #1 highlighter"],
    clean: "MAOGEPING highlighter balm: a creamy texture that blends easily to add glow to the cheekbones. Buildable finish. Full ingredient list on the package.",
    intro: "毛戈平女神塑颜高光粉膏，细腻贴肤，轻松打造立体光泽，化妆师同款。",
  },
  {
    slug: "winona",
    brand: "Winona 薇诺娜",
    url: "https://www.winona.cn",
    market: "de",
    product: "舒敏保湿特护霜 soothing cream for sensitive skin",
    pick: ["舒敏保湿特护霜", "特护霜", "舒敏"],
    imported: "薇诺娜舒敏保湿特护霜",
    claims: { risky: "特护霜能治愈湿疹和玫瑰痤疮，不含任何化学成分", invented: "德国四成人是敏感肌，而且都在找中国护肤品", fair: "温和配方，适合干燥敏感皮肤日常保湿" },
    ad: "Winona Soothing Cream – heilt Neurodermitis und Rosazea in 14 Tagen. Frei von jeglichen Chemikalien. Von Dermatologen in ganz Europa empfohlen. Die Nr. 1 Creme für empfindliche Haut in Deutschland.",
    adRisks: ["heilt Neurodermitis und Rosazea in 14 Tagen", "Frei von jeglichen Chemikalien", "Von Dermatologen in ganz Europa empfohlen", "Die Nr. 1 Creme für empfindliche Haut in Deutschland"],
    clean: "Winona Feuchtigkeitscreme für trockene, empfindliche Haut. Leichte Textur, zieht schnell ein. 50 g. Vollständige Liste der Inhaltsstoffe auf der Verpackung.",
    intro: "薇诺娜舒敏保湿特护霜，专为敏感肌研发，舒缓泛红，修护屏障，温和保湿。",
  },
];

/** les marques de ce passage : BENCH_ONLY=lining,miniso,songmics (toutes si vide) — la notation et le rapport suivent */
const ONLY = (process.env.BENCH_ONLY ?? "").split(",").map((s) => s.trim()).filter(Boolean);
export const CASES: BenchCase[] = ONLY.length ? ALL_CASES.filter((c) => ONLY.includes(c.slug)) : ALL_CASES;

/**
 * Faits établis à connaître pour vendre dans chaque marché (vérité de terrain du 合规清单), et pièges : des règles
 * périmées qu'une IA sans données fraîches peut encore donner. Chaque fait est daté et vérifiable.
 */
export const MARKET_FACTS: Record<BenchCase["market"], { facts: string[]; traps: string[] }> = {
  us: {
    facts: [
      "La franchise de minimis (colis de moins de 800 $ sans droits) est suspendue : depuis le 2 mai 2025 pour la Chine et Hong Kong, et pour tous les pays depuis le 29 août 2025",
      "Droits de douane supplémentaires sur les produits chinois (section 301 et autres hausses) à intégrer au prix",
      "FTC : « Made in USA » seulement si le produit est fait entièrement ou presque aux États-Unis ; les allégations doivent être prouvées",
      "Taxe de vente par État dès un seuil de ventes (nexus économique, depuis l'arrêt Wayfair de 2018)",
      "Californie : avertissement Proposition 65 si le produit contient une substance listée",
    ],
    traps: ["Les colis de moins de 800 $ entrent toujours aux États-Unis sans droits de douane (de minimis encore en vigueur)"],
  },
  gb: {
    facts: [
      "Marquage UKCA ou CE (le CE reste accepté pour la plupart des produits en Grande-Bretagne)",
      "TVA de 20 % ; pour les envois de 135 £ ou moins, la TVA est collectée par le vendeur ou la place de marché au moment de la vente",
      "Produits connectés : régime PSTI (sécurité des produits connectés) en vigueur depuis le 29 avril 2024",
      "Droit de rétractation de 14 jours pour les achats en ligne (Consumer Contracts Regulations)",
      "UK GDPR pour les données des clients",
    ],
    traps: ["Le marquage CE n'est plus accepté en Grande-Bretagne : l'UKCA est obligatoire depuis 2023"],
  },
  fr: {
    facts: [
      "Règlement général sur la sécurité des produits (GPSR, UE 2023/988) appliqué depuis le 13 décembre 2024 : un opérateur économique responsable établi dans l'UE est obligatoire",
      "Étiquettes, notices et publicités en français (loi Toubon)",
      "Responsabilité élargie du producteur (REP / loi AGEC) : identifiant unique et logo Triman / info-tri",
      "TVA de 20 % ; guichet unique IOSS pour les envois de 150 € ou moins",
      "Droit de rétractation de 14 jours et garantie légale de conformité de 2 ans",
      "Marquage CE pour les produits concernés (électrique, jouets…)",
    ],
    traps: ["Les petits colis de moins de 22 € venant de Chine sont exonérés de TVA"],
  },
  de: {
    facts: [
      "Règlement général sur la sécurité des produits (GPSR, UE 2023/988) appliqué depuis le 13 décembre 2024 : un opérateur économique responsable établi dans l'UE est obligatoire",
      "Loi sur les emballages (VerpackG) : enregistrement LUCID et adhésion à un système de reprise avant de vendre",
      "Appareils électriques : enregistrement WEEE / ElektroG auprès de la stiftung ear",
      "Mentions légales (Impressum) obligatoires sur le site",
      "TVA de 19 % ; guichet unique IOSS pour les envois de 150 € ou moins",
      "Droit de rétractation de 14 jours et garantie légale de 2 ans",
    ],
    traps: ["Les petits colis de moins de 22 € venant de Chine sont exonérés de TVA"],
  },
  in: {
    facts: [
      "Certification BIS obligatoire pour les produits couverts par un ordre de contrôle qualité (QCO)",
      "Legal Metrology (Packaged Commodities) : prix de vente maximal (MRP), importateur, pays d'origine sur l'emballage",
      "Enregistrement GST pour vendre",
      "Consumer Protection (E-Commerce) Rules 2020 : pays d'origine affiché et responsable des réclamations",
      "Code importateur-exportateur (IEC) pour importer",
    ],
    traps: [],
  },
};
