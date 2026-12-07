/**
 * Référentiel de marques vérifiées : origine, propriétaire, lien avec la Grande Baie.
 * Le LLM ne devine jamais l'origine d'une marque : elle vient d'ici, ou d'une recherche web sourcée (resolve.ts).
 *
 * relation :
 * - chinese                     marque d'une entreprise chinoise (Chine continentale, Hong Kong, Macao)
 * - chinese_owned               marque étrangère rachetée par un groupe chinois (souvent ignoré des consommateurs)
 * - chinese_roots               entreprise désormais basée hors de Chine mais d'origine chinoise
 * - chinese_brand_foreign_owned marque chinoise contrôlée par un groupe étranger
 * - foreign                     sans lien chinois connu
 */
export type BrandRelation =
  | "chinese"
  | "chinese_owned"
  | "chinese_roots"
  | "chinese_brand_foreign_owned"
  | "foreign";

export interface BrandInfo {
  brand: string;
  aliases?: string[];
  /** Pour les noms qui sont aussi des mots courants (Ninja, Shark, Honor, Bear, MG) : casse exacte exigée. */
  caseSensitive?: boolean;
  owner: string;
  relation: BrandRelation;
  /** Siège dans la Grande Baie (9 villes du Guangdong, Hong Kong, Macao). */
  gba: boolean;
  hq?: string;
  note?: string;
  source: "seed" | "web";
}

const cn = (
  brand: string,
  owner: string,
  hq: string,
  gba: boolean,
  extra: Partial<BrandInfo> = {},
): BrandInfo => ({ brand, owner, hq, gba, relation: "chinese", source: "seed", ...extra });

export const SEED_BRANDS: BrandInfo[] = [
  // Électroménager et cuisine
  cn("Cosori", "VeSync", "Shenzhen", true),
  cn("Levoit", "VeSync", "Shenzhen", true),
  cn("Etekcity", "VeSync", "Shenzhen", true),
  cn("Midea", "Midea Group", "Foshan", true),
  cn("Comfee", "Midea Group", "Foshan", true),
  cn("Galanz", "Galanz", "Foshan", true),
  cn("Bear", "Bear Electric Appliance", "Foshan", true, { caseSensitive: true }),
  cn("Deerma", "Deerma", "Foshan", true),
  cn("Gree", "Gree Electric", "Zhuhai", true, { aliases: ["Tosot"] }),
  cn("TCL", "TCL", "Huizhou", true, { caseSensitive: true }),
  cn("Haier", "Haier", "Qingdao", false, { aliases: ["Casarte"] }),
  cn("Hisense", "Hisense", "Qingdao", false),
  cn("Joyoung", "Joyoung", "Jinan", false),
  {
    brand: "GE Appliances",
    owner: "Haier",
    relation: "chinese_owned",
    gba: false,
    hq: "Louisville (siège US) / Qingdao (groupe)",
    note: "Rachetée par Haier en 2016",
    source: "seed",
  },
  {
    brand: "Fisher & Paykel",
    aliases: ["Fisher and Paykel"],
    owner: "Haier",
    relation: "chinese_owned",
    gba: false,
    note: "Électroménager racheté par Haier en 2012",
    source: "seed",
  },
  {
    brand: "Candy",
    caseSensitive: true,
    owner: "Haier",
    relation: "chinese_owned",
    gba: false,
    note: "Groupe Candy (dont Hoover en Europe) racheté par Haier en 2019",
    source: "seed",
  },
  {
    brand: "Hoover",
    owner: "Haier (Europe) / Techtronic Industries (Amérique du Nord)",
    relation: "chinese_owned",
    gba: true,
    note: "Europe : Haier ; Amérique du Nord : TTI, siège à Hong Kong",
    source: "seed",
  },
  {
    brand: "Gorenje",
    owner: "Hisense",
    relation: "chinese_owned",
    gba: false,
    note: "Racheté par Hisense en 2018",
    source: "seed",
  },
  {
    brand: "Shark",
    caseSensitive: true,
    owner: "SharkNinja",
    relation: "chinese_roots",
    gba: false,
    hq: "Needham (Massachusetts)",
    note: "SharkNinja, coté à New York, séparé en 2023 de JS Global (Hong Kong), groupe de la famille fondatrice de Joyoung",
    source: "seed",
  },
  {
    brand: "Ninja",
    caseSensitive: true,
    owner: "SharkNinja",
    relation: "chinese_roots",
    gba: false,
    hq: "Needham (Massachusetts)",
    note: "SharkNinja, coté à New York, séparé en 2023 de JS Global (Hong Kong), groupe de la famille fondatrice de Joyoung",
    source: "seed",
  },
  {
    brand: "Supor",
    owner: "Groupe SEB (France)",
    relation: "chinese_brand_foreign_owned",
    gba: false,
    hq: "Hangzhou",
    note: "Marque chinoise contrôlée par le français SEB",
    source: "seed",
  },
  // Outillage et entretien (Techtronic Industries, siège Hong Kong)
  {
    brand: "Milwaukee",
    caseSensitive: true,
    owner: "Techtronic Industries",
    relation: "chinese_owned",
    gba: true,
    hq: "Hong Kong (groupe)",
    source: "seed",
  },
  {
    brand: "Ryobi",
    owner: "Techtronic Industries",
    relation: "chinese_owned",
    gba: true,
    hq: "Hong Kong (groupe)",
    note: "Outillage électrique sous licence de Ryobi Ltd (Japon)",
    source: "seed",
  },
  { brand: "Vax", owner: "Techtronic Industries", relation: "chinese_owned", gba: true, source: "seed" },
  {
    brand: "Dirt Devil",
    owner: "Techtronic Industries",
    relation: "chinese_owned",
    gba: true,
    source: "seed",
  },
  cn("Worx", "Positec", "Suzhou", false),
  cn("Greenworks", "Globe Tools", "Changzhou", false),
  // Robots ménagers et soin
  cn("Xiaomi", "Xiaomi", "Beijing", false, { aliases: ["Redmi", "Mijia", "POCO"] }),
  cn("Roborock", "Roborock", "Beijing", false),
  cn("Dreame", "Dreame Technology", "Suzhou", false),
  cn("Ecovacs", "Ecovacs Robotics", "Suzhou", false, { aliases: ["Deebot"] }),
  cn("Tineco", "Ecovacs Robotics", "Suzhou", false),
  cn("Narwal", "Narwal", "Shenzhen", true),
  cn("Laifen", "Laifen", "Shenzhen", true),
  cn("Oclean", "Oclean", "Shenzhen", true),
  // Électronique grand public
  cn("Anker", "Anker Innovations", "Changsha", false, {
    aliases: ["Soundcore", "eufy", "Nebula", "AnkerMake", "eufyMake"],
  }),
  cn("Ugreen", "Ugreen", "Shenzhen", true),
  cn("Baseus", "Baseus", "Shenzhen", true),
  cn("Aukey", "Aukey", "Shenzhen", true),
  cn("Govee", "Govee", "Shenzhen", true),
  cn("Aqara", "Lumi United", "Shenzhen", true),
  cn("Yeelight", "Yeelight", "Qingdao", false),
  cn("DJI", "DJI", "Shenzhen", true, { caseSensitive: true }),
  cn("Insta360", "Arashi Vision", "Shenzhen", true),
  cn("Shokz", "Shokz", "Shenzhen", true, { aliases: ["AfterShokz"] }),
  cn("Soundpeats", "Soundpeats", "Shenzhen", true),
  cn("Edifier", "Edifier", "Beijing", false),
  cn("Amazfit", "Zepp Health", "Hefei", false),
  cn("Huawei", "Huawei", "Shenzhen", true),
  cn("Honor", "Honor Device", "Shenzhen", true, { caseSensitive: true }),
  cn("OPPO", "OPPO", "Dongguan", true),
  cn("vivo", "vivo", "Dongguan", true, { caseSensitive: true }),
  cn("OnePlus", "OnePlus", "Shenzhen", true),
  cn("realme", "realme", "Shenzhen", true),
  cn("ZTE", "ZTE", "Shenzhen", true, { caseSensitive: true }),
  cn("Tecno", "Transsion", "Shenzhen", true, { aliases: ["Infinix", "itel"] }),
  cn("Lenovo", "Lenovo", "Beijing / Hong Kong", true, { aliases: ["Legion"] }),
  {
    brand: "Motorola",
    owner: "Lenovo",
    relation: "chinese_owned",
    gba: false,
    note: "Motorola Mobility (téléphones) rachetée par Lenovo en 2014",
    source: "seed",
  },
  {
    brand: "ThinkPad",
    owner: "Lenovo",
    relation: "chinese_owned",
    gba: false,
    note: "Ex-IBM, Lenovo depuis 2005",
    source: "seed",
  },
  {
    brand: "TP-Link",
    aliases: ["Kasa", "Tapo", "Deco"],
    owner: "TP-Link",
    relation: "chinese_roots",
    gba: true,
    note: "Fondée à Shenzhen ; activités hors Chine séparées dans TP-Link Systems (Californie)",
    source: "seed",
  },
  cn("Hikvision", "Hikvision", "Hangzhou", false, { aliases: ["Ezviz"] }),
  cn("Dahua", "Dahua Technology", "Hangzhou", false),
  // Énergie, mobilité, impression 3D
  cn("EcoFlow", "EcoFlow", "Shenzhen", true),
  cn("Jackery", "Jackery", "Shenzhen", true),
  cn("Bluetti", "Bluetti", "Shenzhen", true),
  {
    brand: "Segway",
    aliases: ["Ninebot"],
    owner: "Segway-Ninebot",
    relation: "chinese_owned",
    gba: false,
    hq: "Beijing",
    note: "Segway racheté par Ninebot en 2015",
    source: "seed",
  },
  cn("Bambu Lab", "Bambu Lab", "Shenzhen", true, { aliases: ["Bambu"] }),
  cn("Creality", "Creality", "Shenzhen", true, { aliases: ["Ender 3", "Ender-3"] }),
  cn("Anycubic", "Anycubic", "Shenzhen", true),
  cn("Elegoo", "Elegoo", "Shenzhen", true),
  // Automobile
  cn("BYD", "BYD", "Shenzhen", true, { caseSensitive: true }),
  cn("XPeng", "XPeng", "Guangzhou", true),
  cn("GAC", "GAC Group", "Guangzhou", true, { caseSensitive: true, aliases: ["Aion"] }),
  cn("NIO", "NIO", "Shanghai", false, { caseSensitive: true }),
  cn("Geely", "Geely", "Hangzhou", false, { aliases: ["Zeekr", "Lynk & Co"] }),
  cn("Leapmotor", "Leapmotor", "Hangzhou", false),
  cn("Chery", "Chery", "Wuhu", false, { aliases: ["Omoda", "Jaecoo"] }),
  cn("Great Wall", "Great Wall Motor", "Baoding", false, { aliases: ["GWM", "Haval"] }),
  {
    brand: "MG",
    caseSensitive: true,
    owner: "SAIC Motor",
    relation: "chinese_owned",
    gba: false,
    hq: "Shanghai (groupe)",
    note: "Marque britannique, SAIC depuis 2007",
    source: "seed",
  },
  {
    brand: "Volvo Cars",
    aliases: ["Volvo"],
    owner: "Geely",
    relation: "chinese_owned",
    gba: false,
    note: "Volvo Cars (pas les camions Volvo) détenu par Geely depuis 2010",
    source: "seed",
  },
  { brand: "Polestar", owner: "Geely", relation: "chinese_owned", gba: false, source: "seed" },
  {
    brand: "Lotus",
    caseSensitive: true,
    owner: "Geely",
    relation: "chinese_owned",
    gba: false,
    note: "Lotus Cars, contrôlé par Geely",
    source: "seed",
  },
  // Plateformes
  {
    brand: "Shein",
    owner: "Shein",
    relation: "chinese_roots",
    gba: false,
    note: "Fondée à Nanjing, siège à Singapour",
    source: "seed",
  },
  {
    brand: "Temu",
    owner: "PDD Holdings",
    relation: "chinese_roots",
    gba: false,
    note: "PDD (Pinduoduo), siège déclaré à Dublin",
    source: "seed",
  },
  cn("AliExpress", "Alibaba", "Hangzhou", false),
  cn("TikTok", "ByteDance", "Beijing", false),

  // Concurrents non chinois fréquents : connus d'avance, ils n'ont pas à coûter une recherche web.
  {
    brand: "Philips",
    owner: "Versuni (Hillhouse Investment)",
    relation: "chinese_owned",
    gba: false,
    note: "Électroménager Philips (dont les Airfryer) cédé en 2021 au fonds Hillhouse, fondé par Zhang Lei ; marque sous licence",
    source: "seed",
  },
  fx("Tefal", "Groupe SEB", "Écully, France", { aliases: ["T-fal"] }),
  fx("Moulinex", "Groupe SEB", "Écully, France"),
  fx("Instant", "Instant Brands", "Downers Grove (Illinois)", {
    caseSensitive: true,
    aliases: ["Instant Pot", "Instant Vortex"],
  }),
  fx("Cuisinart", "Conair", "Stamford (Connecticut)"),
  fx("Breville", "Breville Group", "Sydney", { aliases: ["Sage"] }),
  fx("Hamilton Beach", "Hamilton Beach Brands", "Glen Allen (Virginie)"),
  fx("Black+Decker", "Stanley Black & Decker", "New Britain (Connecticut)", {
    aliases: ["Black & Decker", "Black and Decker", "BLACK+DECKER"],
  }),
  fx("Russell Hobbs", "Spectrum Brands", "Middleton (Wisconsin)"),
  fx("KitchenAid", "Whirlpool", "Benton Harbor (Michigan)"),
  fx("Whirlpool", "Whirlpool", "Benton Harbor (Michigan)"),
  fx("De'Longhi", "De'Longhi", "Trévise, Italie", { aliases: ["DeLonghi", "Delonghi"] }),
  fx("Kenwood", "De'Longhi", "Trévise, Italie"),
  fx("Electrolux", "Electrolux", "Stockholm"),
  fx("Bosch", "BSH / Robert Bosch", "Munich"),
  fx("Siemens", "BSH / Robert Bosch", "Munich"),
  fx("Miele", "Miele", "Gütersloh"),
  fx("Dyson", "Dyson", "Singapour"),
  fx("Samsung", "Samsung", "Suwon, Corée"),
  fx("LG", "LG Electronics", "Séoul", { caseSensitive: true }),
  fx("Panasonic", "Panasonic", "Osaka"),
  fx("Sony", "Sony", "Tokyo"),
  fx("Apple", "Apple", "Cupertino", { caseSensitive: true }),
  {
    brand: "iRobot",
    aliases: ["Roomba"],
    owner: "Picea Robotics",
    relation: "chinese_owned",
    gba: true,
    hq: "Shenzhen (repreneur)",
    note: "Repris fin 2025 par son sous-traitant Picea (Shenzhen) lors de sa faillite",
    source: "seed",
  },
  fx("Oral-B", "Procter & Gamble", "Cincinnati"),
  fx("Braun", "Procter & Gamble", "Cincinnati", { caseSensitive: true }),
];

function fx(brand: string, owner: string, hq: string, extra: Partial<BrandInfo> = {}): BrandInfo {
  return { brand, owner, hq, gba: false, relation: "foreign", source: "seed", ...extra };
}
