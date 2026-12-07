// Les marchés proposés sur la carte (aperçu fixe pour l'instant : la vraie liste viendra de l'analyse).
// Partagé entre la carte (map.ts) et le studio (studio.ts).

export interface Market {
  id: string
  name: string
  at: [number, number]
  home: boolean
  high: boolean
  why: string
  /** zoom de la caméra quand on clique dessus (Grande Baie : très près ; Chine : région ; étranger : pays) */
  zoom: number
  /** province (Chine) ou continent (étranger), affiché sous le nom */
  region: string
  /** drapeau (code pays) ; les villes de Chine ont le drapeau chinois */
  flag?: string
}

export const flagOf = (m: Market) => m.flag ?? 'CN'

/** marchés qui ont un vrai cours (le moteur du serveur les connaît) ; les autres sont « bientôt » */
const LIVE = new Set(['us', 'gb', 'de', 'fr', 'in', 'hk', 'mo', 'gz', 'sz', 'dg', 'fs', 'bj', 'sh', 'hz', 'cd', 'wh', 'xa'])
export const isLive = (m: Market | null | undefined) => !!m && LIVE.has(m.id)
/** « 出海 » pour l'étranger ; pour une ville de Chine, on « 开拓 » un marché */
export const goWord = (m: Market) => (m.home ? '开拓' : '出海')

const GBA = 30
const CN = 6
const ABROAD = 5

export const ALL_MARKETS: Market[] = [
  // Grande Baie
  { id: 'gz', region: '广东省', name: '广州', at: [23.13, 113.26], home: true, high: true, zoom: GBA, why: '华南商贸中心，批发市场和展会资源最集中。' },
  { id: 'sz', region: '广东省', name: '深圳', at: [22.54, 114.06], home: true, high: true, zoom: GBA, why: '年轻人多、科技消费强，新品接受度高。' },
  { id: 'hk', region: '香港特别行政区', name: '香港', at: [22.32, 114.17], home: true, high: true, zoom: GBA, why: '国际化程度高，是走向海外市场的跳板。' },
  { id: 'mo', region: '澳门特别行政区', name: '澳门', at: [22.2, 113.54], home: true, high: false, zoom: GBA, why: '旅游消费旺盛，适合礼品和高端品牌。' },
  { id: 'dg', region: '广东省', name: '东莞', at: [23.02, 113.75], home: true, high: false, zoom: GBA, why: '制造业和跨境电商卖家聚集。' },
  { id: 'fs', region: '广东省', name: '佛山', at: [23.02, 113.12], home: true, high: false, zoom: GBA, why: '家居、家电产业带，渠道成熟。' },
  // Chine
  { id: 'bj', region: '直辖市', name: '北京', at: [39.9, 116.4], home: true, high: true, zoom: CN, why: '购买力强、愿意尝新，也是知乎上讨论最活跃的城市之一。' },
  { id: 'sh', region: '直辖市', name: '上海', at: [31.23, 121.47], home: true, high: true, zoom: CN, why: '高端消费集中，对品牌和品质最敏感。' },
  { id: 'hz', region: '浙江省', name: '杭州', at: [30.27, 120.16], home: true, high: true, zoom: CN, why: '电商之都，新品牌起量快。' },
  { id: 'cd', region: '四川省', name: '成都', at: [30.57, 104.07], home: true, high: false, zoom: CN, why: '年轻人多，爱生活、爱尝鲜。' },
  { id: 'wh', region: '湖北省', name: '武汉', at: [30.59, 114.31], home: true, high: false, zoom: CN, why: '大学生最多的城市之一，华中交通枢纽。' },
  { id: 'xa', region: '陕西省', name: '西安', at: [34.34, 108.94], home: true, high: false, zoom: CN, why: '西北门户，消费增长快。' },
  // étranger
  { id: 'us', region: '北美洲', flag: 'US', name: '美国', at: [39.5, -98.35], home: false, high: true, zoom: ABROAD, why: '全球最大的消费市场，愿意为设计和品质买单。' },
  { id: 'fr', region: '欧洲', flag: 'FR', name: '法国', at: [46.6, 2.4], home: false, high: false, zoom: ABROAD * 1.6, why: '看重品牌故事，送礼场景多。' },
  { id: 'de', region: '欧洲', flag: 'DE', name: '德国', at: [51.1, 10.4], home: false, high: true, zoom: ABROAD * 1.6, why: '重视品质，网购成熟，退货率低。' },
  { id: 'gb', region: '欧洲', flag: 'GB', name: '英国', at: [52.4, -1.6], home: false, high: false, zoom: ABROAD * 1.6, why: '电商发达，进入门槛较低。' },
  { id: 'in', region: '南亚', flag: 'IN', name: '印度', at: [22.6, 79.0], home: false, high: false, zoom: ABROAD, why: '人口红利大，线上消费增长最快的市场之一。' },
]

export const marketById = (id: string | null | undefined) => ALL_MARKETS.find((m) => m.id === id) ?? null
