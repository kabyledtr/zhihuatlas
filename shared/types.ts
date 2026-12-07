// Contrat partagé entre server/, web/ et ai/.
// Toute modification : réservation exclusive + [DEMANDE] à tous (voir CLAUDE.md).

export interface Question {
  id: string;
  title: string;
  content: string; // "" si absent à la création
  tags: string[]; // rempli par ai/tagQuestion
  createdAt: string; // ISO 8601, généré par le serveur
}

/** Corps de POST /api/questions. */
export interface NewQuestion {
  title: string;
  content?: string;
}

// ---------------------------------------------------------------------------
// Analyse d'une entreprise à partir de son site (server/src/routes/analyze.ts).
//
// POST  /api/analyze            { url }                 → Analysis  (lecture rapide faite, analyse
//                                                                    de fond lancée en arrière-plan)
// GET   /api/analyze/:id                                → Analysis  (pour suivre l'analyse de fond)
// PATCH /api/analyze/:id        { company?, markets? }  → Analysis  (fiche confirmée, marchés choisis)
// GET   /api/analyze/:id/logo                           → l'image du logo (copie gardée par le serveur)
// ---------------------------------------------------------------------------

/** Où est l'entreprise. `source` : d'où vient l'info (données structurées, texte de la page, IA, domaine). */
export interface CompanyLocation {
  city: string | null; // « 深圳 », « Shenzhen »… tel que trouvé
  country: string | null; // en chinois si possible : « 中国 », « 美国 »…
  source: "jsonld" | "page" | "shop" | "ai" | "domain" | null; // « shop » : adresse publiée par la boutique (Shopify /meta.json)
}

/** Un produit vu sur le site. */
export interface ProductItem {
  name: string;
  price: number | null; // prix affiché (le plus bas si plusieurs variantes)
  currency: string | null; // « CNY », « USD »…
  url: string | null; // page du produit
  image: string | null; // image du produit (adresse absolue)
  note?: string; // description donnée par la personne (import collé ou fichier)
}

/** Lecture rapide du site (quelques secondes) : ce qu'on montre tout de suite sur l'affiche. */
export interface QuickProfile {
  url: string; // adresse finale, après redirections
  name: string;
  description: string; // "" si introuvable
  /** le serveur a gardé une copie du logo : GET /api/analyze/:id/logo */
  hasLogo: boolean;
  language: string | null; // attribut lang de la page, ex. "zh-CN", "en"
  products: {
    count: number | null;
    /** d'où vient le chiffre : catalogue Shopify, plan du site, données structurées, ou liens de la page */
    source: "shopify" | "sitemap" | "jsonld" | "links" | null;
    approx: boolean; // true = ordre de grandeur (au moins N)
  };
  prices: { min: number; max: number; currency: string } | null;
  categories: string[]; // rubriques du menu (6 au plus)
  /** ville et pays trouvés sur le site (absent sur les anciennes analyses) */
  location?: CompanyLocation;
  /** quelques produits avec leur prix (12 au plus ; absent sur les anciennes analyses) */
  productList?: ProductItem[];
}

/** Analyse de fond (positionnement), faite en arrière-plan après la lecture rapide. */
export interface Positioning {
  summary: string; // le positionnement en 2 ou 3 phrases
  category: string; // secteur / type de produit
  priceTier: "平价" | "中端" | "中高端" | "高端" | "未知";
  targetCustomers: string[];
  valueProps: string[];
  tone: string; // ton de la marque
  strengths: string[];
  risks: string[];
  competitors: string[];
  keywords: string[];
  homeMarkets: { name: string; why: string }[]; // villes ou régions de Chine conseillées
  abroadMarkets: { name: string; why: string }[]; // pays conseillés
  /** ville et pays de l'entreprise, complétés par l'IA (absent sur les anciennes analyses) */
  location?: CompanyLocation;
  /** gammes de produits principales, ex. { name: "电动牙刷", priceRange: "¥199–399", note: "主打款" } */
  productLines?: { name: string; priceRange: string; note: string }[];
}

export interface DeepAnalysis {
  status: "pending" | "running" | "done" | "failed";
  /** "claude" = analyse par l'IA ; "heuristic" = analyse simple sans IA (pas de clé configurée) */
  engine: "claude" | "heuristic" | null;
  startedAt: string | null;
  finishedAt: string | null;
  pagesRead: number;
  result: Positioning | null;
  error: string | null;
}

/** Fiche confirmée par la personne (page « 这是你的企业吗 ? »). */
export interface CompanyInfo {
  name: string;
  city: string | null;
  about: string;
}

export interface Analysis {
  id: string;
  createdAt: string;
  quick: QuickProfile;
  deep: DeepAnalysis;
  company: CompanyInfo | null;
  /** marchés choisis sur la carte (identifiants), pour les rapports et la vidéo */
  markets: string[];
}

// ---------------------------------------------------------------------------
// Fiche entreprise : TOUT ce qu'on sait d'une entreprise, validé par la personne, rangé en rubriques.
// C'est le point d'entrée pour croiser nos données (cours, WeChat, tags, Zhihu…) avec l'utilisateur.
//
// GET   /api/companies/:id   → CompanyProfile (reconstruite à partir de l'analyse du site + de ce que
//                              la personne a validé ; enregistrée dans server/data/companies/<id>.json)
// POST  /api/companies       { name, url?, city?, about?, documents?, markets? } → CompanyProfile
//                              (parcours « pas de site » : la fiche est créée à partir du formulaire)
// PATCH /api/companies/:id   CompanyProfileUpdate → CompanyProfile
//
// `id` : pour une entreprise avec site, c'est l'identifiant de son analyse (Analysis.id).
// ---------------------------------------------------------------------------

/** d'où vient une valeur : saisie/validée par la personne, lue sur le site, déduite par l'IA */
export type FieldSource = "user" | "site" | "ai" | "domain" | null;

export interface CompanyProfile {
  id: string;
  /** version du format, pour pouvoir le faire évoluer sans casser les lecteurs */
  schema: 1;
  /** « site » : on a lu son site ; « form » : formulaire rempli à la main (pas de site) */
  origin: "site" | "form";
  createdAt: string;
  updatedAt: string;
  /** quand la personne a dit « c'est bien mon entreprise » (null : pas encore validée) */
  confirmedAt: string | null;

  /** qui est l'entreprise */
  identity: {
    name: string;
    website: string | null;
    /** adresse du logo servie par notre serveur (GET /api/analyze/:id/logo), ou null */
    logoUrl: string | null;
    city: string | null;
    country: string | null;
    /** langue du site, ex. « zh-CN » */
    language: string | null;
    /** présentation : validée par la personne, sinon la description du site */
    about: string;
  };

  /** ce qu'elle vend */
  offer: {
    /** secteur / type de produit */
    category: string | null;
    /** rubriques du site (menu) */
    categories: string[];
    productCount: number | null;
    priceRange: { min: number; max: number; currency: string } | null;
    priceTier: Positioning["priceTier"] | null;
    /** produits vus sur le site (12 au plus) */
    products: ProductItem[];
    /** grandes gammes (résumées par l'IA) */
    productLines: { name: string; priceRange: string; note: string }[];
  };

  /** comment elle se positionne (null tant que l'analyse de fond n'est pas finie) */
  positioning: {
    summary: string;
    targetCustomers: string[];
    valueProps: string[];
    tone: string;
    strengths: string[];
    risks: string[];
    competitors: string[];
    keywords: string[];
    /** « claude » ou « heuristic » (analyse simple sans IA) */
    engine: DeepAnalysis["engine"];
  } | null;

  /** où elle veut aller */
  markets: {
    /** marchés choisis sur la carte (identifiants de web/src/markets.ts), dans l'ordre du choix */
    chosen: string[];
    /** suggestions de l'IA */
    suggestedHome: { name: string; why: string }[];
    suggestedAbroad: { name: string; why: string }[];
  };

  /** documents envoyés par la personne ; `url` quand le fichier est gardé par le serveur,
   *  `text` : son texte (fichiers texte, CSV, Markdown…), pour l'IA */
  documents: { name: string; size: number; type: string; url?: string; text?: string | null }[];

  /** d'où vient chaque information clé (pour savoir à quoi on peut se fier) */
  provenance: {
    name: FieldSource;
    city: FieldSource;
    country: FieldSource;
    about: FieldSource;
  };
  /** articles choisis par la personne, analysés en détail (matière, fabrication, dimensions…) */
  productDetails: ProductAnalysis[];
  /** champs corrigés à la main par la personne (ex. « offer.products », « positioning.summary ») :
   *  ils passent avant ce que le site ou l'IA disent */
  edited: string[];
}

/** ce que la personne peut corriger dans l'offre (chaque champ remplace celui du site / de l'IA) */
export interface OfferEdit {
  category?: string | null;
  categories?: string[];
  priceTier?: Positioning["priceTier"] | null;
  products?: ProductItem[];
  productLines?: { name: string; priceRange: string; note: string }[];
}

/** ce que la personne peut corriger dans le positionnement */
export interface PositioningEdit {
  summary?: string;
  targetCustomers?: string[];
  valueProps?: string[];
  tone?: string;
  strengths?: string[];
  risks?: string[];
  competitors?: string[];
  keywords?: string[];
}

/** ce que la personne peut modifier (PATCH /api/companies/:id) ; tout est facultatif */
export interface CompanyProfileUpdate {
  name?: string;
  website?: string | null;
  /** logo envoyé par la personne (adresse renvoyée par POST /api/companies/:id/images) */
  logoUrl?: string | null;
  city?: string | null;
  country?: string | null;
  about?: string;
  markets?: string[];
  documents?: { name: string; size: number; type: string }[];
  /** corrections de l'offre et du positionnement */
  offer?: OfferEdit;
  positioning?: PositioningEdit;
  /** true : la personne a validé la fiche */
  confirm?: boolean;
}

// ---------------------------------------------------------------------------
// Catalogue complet du site et analyse détaillée des articles choisis.
//
// GET    /api/companies/:id/catalog            → Catalog (tous les articles trouvés sur le site)
// POST   /api/companies/:id/products  { items: ProductItem[] } → CompanyProfile
//                                          (ajoute ces articles et lance leur analyse détaillée)
// DELETE /api/companies/:id/products?url=…  → CompanyProfile (retire un article)
// L'avancement se lit dans CompanyProfile.productDetails[].status.
// ---------------------------------------------------------------------------

/** une formule d'un site de logiciel ou de service (Free, Plus, Business… / Monthly, Lifetime…) */
export interface Plan {
  name: string;
  price: number | null; // null : sur devis
  currency: string | null;
  period: string | null; // « per seat / month », « once »… tel qu'écrit sur le site
  priceText: string; // le prix tel qu'affiché, ex. « €9.50 per seat / month », « Contact sales »
  description: string | null;
  features: string[]; // ce que la formule comprend (6 au plus)
  url: string; // page où on l'a lue
}

export interface Catalog {
  /** « shop » : une boutique ; « software » : un logiciel / service vendu en formules ; « mixed » : les deux */
  kind?: "shop" | "software" | "mixed" | "unknown";
  /** les formules et leurs prix (sites de logiciel ou d'abonnement) */
  plans?: Plan[];
  /** logiciel : le produit lui-même (nom, belle image) et le texte complet de la page des tarifs */
  offer?: { name: string | null; cover: string | null; pricingText: string };
  items: ProductItem[];
  /** d'où viennent les articles : catalogue Shopify, plan du site, données structurées, pages du site */
  sources: ("shopify" | "sitemap" | "jsonld" | "pages")[];
  /** true : il y en a plus que ce qu'on renvoie (on s'arrête à 300) */
  truncated: boolean;
}

/** fiche détaillée d'un article (rien n'est inventé : null / [] quand le site ne le dit pas) */
export interface ProductDetail {
  name: string;
  category: string | null;
  /** matières, ex. ["100% 美利奴羊毛", "甘蔗基 EVA 鞋底"] */
  materials: string[];
  /** fabrication : procédé, lieu, savoir-faire, ex. "越南工厂，无缝针织鞋面" */
  manufacturing: string | null;
  origin: string | null; // pays / lieu de fabrication
  dimensions: string | null; // ex. "30 × 20 × 12 cm"
  weight: string | null;
  capacity: string | null; // volume, contenance, batterie…
  colors: string[];
  sizes: string[];
  /** caractéristiques techniques en vrac, ex. { "功率": "45W" } */
  specs: { label: string; value: string }[];
  features: string[];
  care: string | null; // entretien
  certifications: string[];
  /** usages et personnes visées */
  useCases: string[];
  /** ce qui le distingue, en 2 ou 3 points */
  sellingPoints: string[];
  /** points à vérifier avant d'exporter (normes, matières sensibles, piles…) */
  exportNotes: string[];
  summary: string; // le produit en 2 phrases
}

/** nombre maximum d'articles analysés en détail par entreprise (choix sur « 确认 » et dans « 企业档案 ») */
export const MAX_ANALYZED_PRODUCTS = 5;

export interface ProductAnalysis {
  url: string | null;
  name: string;
  image: string | null;
  price: number | null;
  currency: string | null;
  status: "pending" | "running" | "done" | "failed";
  /** "claude" = analyse par l'IA ; "page" = lecture simple de la page, sans IA ;
   *  "import" = article importé sans page web : la fiche reprend ce que la personne a donné */
  engine: "claude" | "page" | "import" | null;
  detail: ProductDetail | null;
  error: string | null;
  /** ce que la personne (ou la page « 确认 ») a ajouté, ex. « 现有颜色：Sand、Navy » */
  note?: string;
  addedAt: string;
  analyzedAt: string | null;
}

/* ---------- Parcours « 还没有生意？ » : idées de produits trouvées sur Zhihu ---------- */

/** ce que la personne a bien voulu dire (tout est facultatif) */
export interface IdeasRequest {
  interests?: string[];
  budget?: string;
  city?: string;
  about?: string;
}

/** une idée de produit, née d'un manque exprimé sur Zhihu */
export interface ProductIdea {
  id: string;
  /** nom court de l'idée (ex. 小户型折叠收纳架) */
  title: string;
  /** une phrase : ce qu'on vendrait, à qui */
  pitch: string;
  /** le manque tel qu'on le lit sur Zhihu (« 求一个… », « 为什么没有… ») */
  need: string;
  /** les vraies réponses / questions Zhihu qui l'inspirent */
  quotes: { text: string; user: string; votes: number; url?: string }[];
  /** 0-100 : combien on en parle */
  demand: number;
  /** 0-100 : combien de produits existent déjà */
  competition: number;
  /** fourchette de prix envisageable (ex. ¥59–99) */
  price?: string;
  tags: string[];
}

/** POST /api/ideas → */
export interface IdeasResponse {
  ideas: ProductIdea[];
  /** true : données d'exemple (pas encore lues sur Zhihu) */
  sample?: boolean;
}

/* ---------- « 出海内容包 » : annonces prêtes à publier, chaque phrase avec sa source (fil Agent Mail #225) ---------- */

/** plateforme visée : Amazon (fiche), TikTok Shop (script vidéo), site du vendeur */
export type ListingPlatform = "amazon" | "tiktok" | "site";

/** d'où vient une phrase : la fiche produit du vendeur, les avis du marché (cours) ou une règle du pays (出海须知) */
export interface ClaimSource {
  kind: "product" | "market" | "rule";
  /** ex. « materials[0] », « 轻便与舒适 32% », « 认证与合规 » */
  ref: string;
  /** le passage cité tel quel */
  quote: string;
}

/** une phrase de l'annonce ; source null = rien ne la justifie (à compléter ou à retirer) */
export interface ListingClaim {
  /** dans la langue de l'annonce */
  text: string;
  /** en chinois, pour le vendeur */
  textZh: string;
  source: ClaimSource | null;
  /** affirmation risquée (certification sans preuve, superlatif, chiffre contradictoire) ; aide à la relecture */
  risk: { level: "warn" | "block"; why: string } | null;
}

export interface ListingDraft {
  platform: ListingPlatform;
  /** langue de l'annonce (« en », « hi », « de »…) ; « zh » : pas encore traduite */
  language: string;
  title: ListingClaim;
  bullets: ListingClaim[];
  description: ListingClaim[];
  /** TikTok seulement : plan par plan */
  script: { shot: string; line: ListingClaim }[] | null;
  keywords: string[];
}

/** une info qui manque dans la fiche du vendeur (« 承重 », « 请补充承重 », « 买家常问能承多重 ») */
export interface ListingMissing {
  field: string;
  ask: string;
  why: string;
}

/** visuels : la vraie photo, puis fond blanc / mise en scène qui gardent le produit tel quel */
export interface ListingImage {
  kind: "original" | "white" | "scene";
  url: string;
}

/** POST /api/listings, GET /api/listings/:id */
export interface ListingKit {
  id: string;
  status: "building" | "ready" | "failed";
  /** 0 à 1 */
  progress: number;
  error: string | null;
  market: string;
  product: { name: string; image: string | null; price: string | null };
  drafts: ListingDraft[];
  missing: ListingMissing[];
  images: ListingImage[];
  /** « code » : version écrite sans IA (pas de clé, ou en attendant ai/listing.ts) ; « claude » : écrite par l'IA */
  engine: "code" | "claude";
}
