// Sites chinois : la ville et les produits se lisent dans des repères que presque tous les sites chinois
// affichent en bas de page (demande d'Amir, 5 décembre). Du plus sûr au moins sûr :
//   1. 公安备案 (« 粤公网安备 44030502… ») : les 4 premiers chiffres sont le code administratif de la ville ;
//   2. le nom légal de l'entreprise (« 深圳市大疆创新科技有限公司 ») : la ville est au début ;
//   3. l'indicatif téléphonique (0755 → 深圳) dans « 电话 / Tel / 热线 » ou un lien tel: ;
//   4. ICP (« 粤ICP备… ») : seulement la province, en dernier recours.
// Produits : liens de boutique 天猫 / 京东 / 淘宝 et mots-clés <meta name="keywords">.

import { links, meta } from "./html.ts";

/** code administratif (4 chiffres) → ville */
const CODE_CITY: Record<string, string> = {
  "1101": "北京", "1201": "天津", "3101": "上海", "5001": "重庆", "5002": "重庆",
  "4401": "广州", "4403": "深圳", "4404": "珠海", "4405": "汕头", "4406": "佛山", "4407": "江门", "4412": "肇庆",
  "4413": "惠州", "4419": "东莞", "4420": "中山", "4451": "潮州", "4452": "揭阳",
  "3301": "杭州", "3302": "宁波", "3303": "温州", "3304": "嘉兴", "3305": "湖州", "3306": "绍兴", "3307": "金华", "3310": "台州",
  "3201": "南京", "3202": "无锡", "3204": "常州", "3205": "苏州", "3206": "南通",
  "3501": "福州", "3502": "厦门", "3505": "泉州", "3701": "济南", "3702": "青岛", "3707": "潍坊",
  "4201": "武汉", "4301": "长沙", "5101": "成都", "6101": "西安", "3401": "合肥", "4101": "郑州", "3601": "南昌",
  "2101": "沈阳", "2102": "大连", "1301": "石家庄", "5301": "昆明", "4501": "南宁", "5201": "贵阳", "4601": "海口",
  "1401": "太原", "2201": "长春", "2301": "哈尔滨", "6201": "兰州", "6501": "乌鲁木齐", "1501": "呼和浩特",
};
/** 义乌 a son propre code de comté (330782) : plus précis que 金华 */
const COUNTY_CITY: Record<string, string> = { "330782": "义乌", "440306": "深圳", "440604": "佛山" };

/** indicatif → ville (les numéros 400 / 800 ne disent rien) */
const AREA_CITY: Record<string, string> = {
  "010": "北京", "020": "广州", "021": "上海", "022": "天津", "023": "重庆", "024": "沈阳", "025": "南京", "027": "武汉",
  "028": "成都", "029": "西安", "0755": "深圳", "0756": "珠海", "0757": "佛山", "0760": "中山", "0769": "东莞", "0752": "惠州",
  "0750": "江门", "0754": "汕头", "0571": "杭州", "0574": "宁波", "0577": "温州", "0579": "金华", "0573": "嘉兴", "0575": "绍兴",
  "0512": "苏州", "0510": "无锡", "0519": "常州", "0513": "南通", "0591": "福州", "0592": "厦门", "0595": "泉州",
  "0531": "济南", "0532": "青岛", "0731": "长沙", "0551": "合肥", "0371": "郑州", "0791": "南昌", "0411": "大连",
  "0871": "昆明", "0771": "南宁", "0851": "贵阳", "0898": "海口", "0311": "石家庄",
};

/** abréviation de province (ICP, 公安备案) → province */
const PROVINCE: Record<string, string> = {
  京: "北京", 津: "天津", 沪: "上海", 渝: "重庆", 冀: "河北", 豫: "河南", 云: "云南", 滇: "云南", 辽: "辽宁", 黑: "黑龙江",
  湘: "湖南", 皖: "安徽", 鲁: "山东", 新: "新疆", 苏: "江苏", 浙: "浙江", 赣: "江西", 鄂: "湖北", 桂: "广西", 甘: "甘肃",
  晋: "山西", 蒙: "内蒙古", 陕: "陕西", 吉: "吉林", 闽: "福建", 贵: "贵州", 黔: "贵州", 粤: "广东", 青: "青海", 藏: "西藏",
  川: "四川", 蜀: "四川", 宁: "宁夏", 琼: "海南",
};
const PROV_CHARS = Object.keys(PROVINCE).join("");

const CITY_NAMES = [...new Set([...Object.values(CODE_CITY), ...Object.values(COUNTY_CITY), ...Object.values(AREA_CITY), "义乌"])];

export interface ChinaPlace {
  city: string;
  /** d'où vient la ville : « 公安备案 », « 公司名称 », « 电话区号 », « ICP备案（省份） » */
  how: string;
}

/** La ville d'un site chinois d'après ses repères de bas de page, ou null. `text` : texte visible de la page. */
export function chinaLocation(html: string, text: string): ChinaPlace | null {
  // 1. 公安备案 : « 粤公网安备 44030502000001号 » (aussi dans l'adresse du lien beian.gov.cn ?recordcode=…)
  const ga = text.match(new RegExp(`[${PROV_CHARS}]公网安备\\s*(\\d{6,14})`)) ?? html.match(/recordcode=(\d{6,14})/i);
  if (ga) {
    const code = ga[1]!;
    const city = COUNTY_CITY[code.slice(0, 6)] ?? CODE_CITY[code.slice(0, 4)];
    if (city) return { city, how: "公安备案" };
  }
  // 2. nom légal : « © 2025 深圳市大疆创新科技有限公司 », « 杭州XX有限公司 »
  const names = [...text.matchAll(/([一-鿿]{2,4}?)(?:市)?[一-鿿（）()]{2,24}?(?:股份有限公司|有限责任公司|有限公司)/g)].map((m) => m[0]);
  for (const n of names) {
    const city = CITY_NAMES.find((c) => n.startsWith(c));
    if (city) return { city, how: "公司名称" };
  }
  // 3. indicatif : « 电话：0755-8888 8888 », « Tel: 020 3333 4444 », <a href="tel:0757…">
  const phones = [
    ...text.matchAll(/(?:电话|座机|热线|客服|联系|tel|phone)[^\d\n]{0,8}(?:\+?86[-\s]?)?\(?(0\d{2,3})\)?[-\s]?\d{7,8}/gi),
    ...html.matchAll(/href="tel:(?:\+?86)?[-\s]?(0\d{2,3})[-\s]?\d{7,8}/gi),
  ].map((m) => m[1]!);
  for (const p of phones) {
    const city = AREA_CITY[p] ?? AREA_CITY[p.slice(0, 3)];
    if (city) return { city, how: "电话区号" };
  }
  // 4. ICP : la province seulement
  const icp = text.match(new RegExp(`([${PROV_CHARS}])ICP[备証证]`));
  if (icp) {
    const prov = PROVINCE[icp[1]!]!;
    return { city: /北京|天津|上海|重庆/.test(prov) ? prov : `${prov}省`, how: "ICP备案（省份）" };
  }
  return null;
}

/** Produits d'un site chinois : liens vers les fiches 天猫 / 淘宝 / 京东 (nom = texte du lien). */
export function chinaShopProducts(html: string, base: string): { name: string; url: string }[] {
  const shop = /(detail\.tmall\.com\/item\.htm|item\.taobao\.com\/item\.htm|item\.jd\.com\/\d+\.html|\.tmall\.com\/|\.jd\.com\/)/i;
  const seen = new Set<string>();
  const out: { name: string; url: string }[] = [];
  for (const l of links(html, base)) {
    if (!shop.test(l.href)) continue;
    const name = l.text.replace(/\s+/g, " ").trim();
    // boutons et liens de boutique (« 天猫旗舰店 », « 即刻探索> ») ne sont pas des produits
    if (name.length < 2 || name.length > 60 || seen.has(name)) continue;
    if (/旗舰店|专卖店|官方店|商城|购买|探索|更多|了解|[>›»]$|^(天猫|京东|淘宝)$/.test(name)) continue;
    seen.add(name);
    out.push({ name, url: l.href });
  }
  return out.slice(0, 12);
}

/** Catégories d'après les mots-clés de la page (« 扫地机器人,洗地机,吸尘器 »), quand le menu n'en donne pas. */
export function keywordCategories(html: string): string[] {
  const kw = meta(html, "keywords") ?? "";
  return [
    ...new Set(
      kw
        .split(/[,，、|;；\s]+/)
        .map((x) => x.trim())
        .filter((x) => x.length >= 2 && x.length <= 14 && /[一-鿿]/.test(x)),
    ),
  ].slice(0, 6);
}
