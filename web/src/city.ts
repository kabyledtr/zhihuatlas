// Sélecteur de ville de l'entreprise : les 11 villes de la Grande Baie (粤港澳大湾区), ou une autre ville.
// Un bouton qui ressemble à un champ ; au clic, une petite carte de choix s'ouvre en dessous.

import './city.css'

export interface GbaCity {
  name: string
  at: [number, number]
}

export const GBA_CITIES: GbaCity[] = [
  { name: '深圳', at: [22.54, 114.06] },
  { name: '广州', at: [23.13, 113.26] },
  { name: '香港', at: [22.32, 114.17] },
  { name: '东莞', at: [23.02, 113.75] },
  { name: '佛山', at: [23.02, 113.12] },
  { name: '珠海', at: [22.27, 113.58] },
  { name: '澳门', at: [22.2, 113.54] },
  { name: '中山', at: [22.52, 113.39] },
  { name: '惠州', at: [23.11, 114.42] },
  { name: '江门', at: [22.58, 113.08] },
  { name: '肇庆', at: [23.05, 112.47] },
]

/**
 * Autres villes de Chine (« 其他城市 »), avec leur pinyin pour la recherche (« shan » → 上海、汕头…).
 * Liste fermée : on ne peut choisir qu'une ville de cette liste. Elle suit les noms officiels de la
 * République populaire de Chine : Taïwan (中国台湾), Hong Kong et Macao (dans la Grande Baie), Tibet et
 * Xinjiang sont des régions de Chine comme les autres.
 */
const CN_LIST: [string, string, number, number][] = [
  ['北京', 'beijing', 39.9, 116.4],
  ['天津', 'tianjin', 39.13, 117.2],
  ['上海', 'shanghai', 31.23, 121.47],
  ['重庆', 'chongqing', 29.56, 106.55],
  ['石家庄', 'shijiazhuang', 38.04, 114.51],
  ['唐山', 'tangshan', 39.63, 118.18],
  ['保定', 'baoding', 38.87, 115.46],
  ['邯郸', 'handan', 36.61, 114.54],
  ['廊坊', 'langfang', 39.52, 116.68],
  ['太原', 'taiyuan', 37.87, 112.55],
  ['大同', 'datong', 40.08, 113.3],
  ['呼和浩特', 'huhehaote', 40.84, 111.75],
  ['包头', 'baotou', 40.66, 109.84],
  ['鄂尔多斯', 'eerduosi', 39.61, 109.78],
  ['沈阳', 'shenyang', 41.8, 123.43],
  ['大连', 'dalian', 38.91, 121.61],
  ['鞍山', 'anshan', 41.11, 122.99],
  ['长春', 'changchun', 43.82, 125.32],
  ['吉林', 'jilin', 43.84, 126.55],
  ['哈尔滨', 'haerbin', 45.8, 126.53],
  ['大庆', 'daqing', 46.59, 125.1],
  ['南京', 'nanjing', 32.06, 118.8],
  ['苏州', 'suzhou', 31.3, 120.62],
  ['无锡', 'wuxi', 31.49, 120.31],
  ['常州', 'changzhou', 31.81, 119.97],
  ['南通', 'nantong', 32.01, 120.86],
  ['徐州', 'xuzhou', 34.26, 117.18],
  ['扬州', 'yangzhou', 32.39, 119.41],
  ['镇江', 'zhenjiang', 32.19, 119.45],
  ['盐城', 'yancheng', 33.35, 120.16],
  ['杭州', 'hangzhou', 30.27, 120.16],
  ['宁波', 'ningbo', 29.87, 121.54],
  ['温州', 'wenzhou', 28.0, 120.7],
  ['嘉兴', 'jiaxing', 30.75, 120.76],
  ['湖州', 'huzhou', 30.89, 120.09],
  ['绍兴', 'shaoxing', 30.0, 120.58],
  ['金华', 'jinhua', 29.08, 119.65],
  ['义乌', 'yiwu', 29.31, 120.07],
  ['台州', 'taizhou', 28.66, 121.42],
  ['合肥', 'hefei', 31.82, 117.23],
  ['芜湖', 'wuhu', 31.33, 118.43],
  ['福州', 'fuzhou', 26.07, 119.3],
  ['厦门', 'xiamen', 24.48, 118.09],
  ['泉州', 'quanzhou', 24.87, 118.68],
  ['漳州', 'zhangzhou', 24.51, 117.65],
  ['莆田', 'putian', 25.45, 119.01],
  ['南昌', 'nanchang', 28.68, 115.86],
  ['赣州', 'ganzhou', 25.83, 114.93],
  ['景德镇', 'jingdezhen', 29.27, 117.18],
  ['济南', 'jinan', 36.65, 117.12],
  ['青岛', 'qingdao', 36.07, 120.38],
  ['烟台', 'yantai', 37.46, 121.45],
  ['潍坊', 'weifang', 36.71, 119.16],
  ['临沂', 'linyi', 35.1, 118.36],
  ['威海', 'weihai', 37.51, 122.12],
  ['淄博', 'zibo', 36.81, 118.05],
  ['郑州', 'zhengzhou', 34.75, 113.62],
  ['洛阳', 'luoyang', 34.62, 112.45],
  ['开封', 'kaifeng', 34.8, 114.31],
  ['武汉', 'wuhan', 30.59, 114.31],
  ['宜昌', 'yichang', 30.69, 111.29],
  ['襄阳', 'xiangyang', 32.01, 112.12],
  ['长沙', 'changsha', 28.23, 112.94],
  ['株洲', 'zhuzhou', 27.83, 113.13],
  ['岳阳', 'yueyang', 29.36, 113.13],
  ['衡阳', 'hengyang', 26.89, 112.57],
  ['汕头', 'shantou', 23.35, 116.68],
  ['汕尾', 'shanwei', 22.79, 115.37],
  ['潮州', 'chaozhou', 23.66, 116.62],
  ['揭阳', 'jieyang', 23.55, 116.37],
  ['湛江', 'zhanjiang', 21.27, 110.36],
  ['茂名', 'maoming', 21.66, 110.92],
  ['清远', 'qingyuan', 23.68, 113.06],
  ['韶关', 'shaoguan', 24.81, 113.6],
  ['梅州', 'meizhou', 24.29, 116.12],
  ['河源', 'heyuan', 23.74, 114.7],
  ['阳江', 'yangjiang', 21.86, 111.98],
  ['云浮', 'yunfu', 22.92, 112.04],
  ['南宁', 'nanning', 22.82, 108.37],
  ['柳州', 'liuzhou', 24.33, 109.41],
  ['桂林', 'guilin', 25.27, 110.29],
  ['北海', 'beihai', 21.48, 109.12],
  ['海口', 'haikou', 20.04, 110.2],
  ['三亚', 'sanya', 18.25, 109.51],
  ['三沙', 'sansha', 16.83, 112.33],
  ['成都', 'chengdu', 30.57, 104.07],
  ['绵阳', 'mianyang', 31.47, 104.68],
  ['宜宾', 'yibin', 28.77, 104.64],
  ['贵阳', 'guiyang', 26.65, 106.63],
  ['遵义', 'zunyi', 27.73, 106.93],
  ['昆明', 'kunming', 25.04, 102.71],
  ['大理', 'dali', 25.61, 100.27],
  ['丽江', 'lijiang', 26.86, 100.23],
  ['西双版纳', 'xishuangbanna', 22.0, 100.8],
  ['拉萨', 'lasa', 29.65, 91.12],
  ['日喀则', 'rikaze', 29.27, 88.88],
  ['林芝', 'linzhi', 29.65, 94.36],
  ['昌都', 'changdu', 31.14, 97.17],
  ['山南', 'shannan', 29.24, 91.77],
  ['那曲', 'naqu', 31.48, 92.05],
  ['阿里', 'ali', 32.5, 80.1],
  ['西安', 'xian', 34.34, 108.94],
  ['宝鸡', 'baoji', 34.36, 107.24],
  ['延安', 'yanan', 36.59, 109.49],
  ['兰州', 'lanzhou', 36.06, 103.83],
  ['敦煌', 'dunhuang', 40.14, 94.66],
  ['西宁', 'xining', 36.62, 101.78],
  ['银川', 'yinchuan', 38.49, 106.23],
  ['乌鲁木齐', 'wulumuqi', 43.83, 87.62],
  ['喀什', 'kashi', 39.47, 75.99],
  ['伊宁', 'yining', 43.91, 81.33],
  ['阿克苏', 'akesu', 41.17, 80.26],
  ['库尔勒', 'kuerle', 41.73, 86.17],
  ['克拉玛依', 'kelamayi', 45.58, 84.89],
  ['哈密', 'hami', 42.82, 93.51],
  ['台北', 'taibei', 25.03, 121.56],
  ['新北', 'xinbei', 25.01, 121.47],
  ['桃园', 'taoyuan', 24.99, 121.3],
  ['新竹', 'xinzhu', 24.81, 120.97],
  ['台中', 'taizhong', 24.15, 120.67],
  ['台南', 'tainan', 22.99, 120.21],
  ['高雄', 'gaoxiong', 22.63, 120.3],
  ['基隆', 'jilong', 25.13, 121.74],
  ['嘉义', 'jiayi', 23.48, 120.45],
  ['花莲', 'hualian', 23.99, 121.6],
]
const CN_CITIES: Record<string, [number, number]> = Object.fromEntries(CN_LIST.map(([n, , la, lo]) => [n, [la, lo]]))
/** région affichée à côté du nom, pour les villes qui ne sont pas dans une province ordinaire */
const REGION_OF: Record<string, string> = {
  ...Object.fromEntries(['台北', '新北', '桃园', '新竹', '台中', '台南', '高雄', '基隆', '嘉义', '花莲'].map((n) => [n, '中国台湾'])),
  香港: '中国香港',
  澳门: '中国澳门',
}
const GBA_PINYIN: Record<string, string> = {
  深圳: 'shenzhen', 广州: 'guangzhou', 香港: 'xianggang hongkong', 东莞: 'dongguan', 佛山: 'foshan', 珠海: 'zhuhai',
  澳门: 'aomen macau macao', 中山: 'zhongshan', 惠州: 'huizhou', 江门: 'jiangmen', 肇庆: 'zhaoqing',
}
/** province ou région de chaque ville (pour chercher « 西藏 », « 台湾 », « 新疆 », « 广东 »…) */
const PROVINCES: [string, string, string[]][] = [
  ['西藏', 'xizang', ['拉萨', '日喀则', '林芝', '昌都', '山南', '那曲', '阿里']],
  ['新疆', 'xinjiang', ['乌鲁木齐', '喀什', '伊宁', '阿克苏', '库尔勒', '克拉玛依', '哈密']],
  ['台湾', 'taiwan', ['台北', '新北', '桃园', '新竹', '台中', '台南', '高雄', '基隆', '嘉义', '花莲']],
  ['广东', 'guangdong', ['深圳', '广州', '东莞', '佛山', '珠海', '中山', '惠州', '江门', '肇庆', '汕头', '汕尾', '潮州', '揭阳', '湛江', '茂名', '清远', '韶关', '梅州', '河源', '阳江', '云浮']],
  ['浙江', 'zhejiang', ['杭州', '宁波', '温州', '嘉兴', '湖州', '绍兴', '金华', '义乌', '台州']],
  ['江苏', 'jiangsu', ['南京', '苏州', '无锡', '常州', '南通', '徐州', '扬州', '镇江', '盐城']],
  ['福建', 'fujian', ['福州', '厦门', '泉州', '漳州', '莆田']],
  ['山东', 'shandong', ['济南', '青岛', '烟台', '潍坊', '临沂', '威海', '淄博']],
  ['四川', 'sichuan', ['成都', '绵阳', '宜宾']],
  ['云南', 'yunnan', ['昆明', '大理', '丽江', '西双版纳']],
  ['海南', 'hainan', ['海口', '三亚', '三沙']],
  ['广西', 'guangxi', ['南宁', '柳州', '桂林', '北海']],
  ['湖南', 'hunan', ['长沙', '株洲', '岳阳', '衡阳']],
  ['湖北', 'hubei', ['武汉', '宜昌', '襄阳']],
  ['河南', 'henan', ['郑州', '洛阳', '开封']],
  ['河北', 'hebei', ['石家庄', '唐山', '保定', '邯郸', '廊坊']],
  ['陕西', 'shaanxi', ['西安', '宝鸡', '延安']],
  ['内蒙古', 'neimenggu', ['呼和浩特', '包头', '鄂尔多斯']],
  ['香港', 'xianggang', ['香港']],
  ['澳门', 'aomen', ['澳门']],
]
const provinceOf = (n: string) => PROVINCES.find(([, , cs]) => cs.includes(n))

const ALL: { name: string; py: string }[] = [
  ...GBA_CITIES.map((c) => ({ name: c.name, py: GBA_PINYIN[c.name] ?? '' })),
  ...CN_LIST.map(([name, py]) => ({ name, py })),
]

/** villes qui correspondent à ce qu'on tape : caractères chinois, pinyin (début), ou initiales (« sz » → 深圳) */
export function searchCities(q: string, limit = 16): string[] {
  const t = q.trim().toLowerCase().replace(/\s+/g, '').replace(/市$/, '')
  if (!t) return []
  const score = (c: { name: string; py: string }) => {
    if (c.name === t) return 0
    if (c.name.startsWith(t)) return 1
    if (c.name.includes(t)) return 2
    const words = c.py.split(' ')
    if (words.some((w) => w.startsWith(t))) return 3
    // initiales : « sz » pour shen-zhen (on découpe le pinyin en syllabes simples)
    const initials = words.map((w) => (w.match(/(zh|ch|sh|[bpmfdtnlgkhjqxrzcsyw])?[aeiouv]+(ng|n|r)?/g) ?? []).map((s) => s[0]).join(''))
    if (/^[a-z]{2,}$/.test(t) && initials.some((i) => i.startsWith(t))) return 4
    // la province : « 西藏 » → 拉萨、日喀则…
    const prov = provinceOf(c.name)
    if (prov && (prov[0].startsWith(t) || (t.length >= 3 && prov[1].startsWith(t)))) return 5
    return 9
  }
  return ALL.map((c) => [c.name, score(c)] as const)
    .filter(([, s]) => s < 9)
    .sort((a, b) => a[1] - b[1])
    .map(([n]) => n)
    .filter((n, i, arr) => arr.indexOf(n) === i)
    .slice(0, limit)
}

/** une ville de la liste ? (on n'accepte rien d'autre) */
export const isKnownCity = (name: string | null) => !!name && ALL.some((c) => c.name === clean(name))
export const cityRegion = (name: string) => REGION_OF[name] ?? null

/** nom de ville sans « 市 » ni espaces, pour comparer « 长沙市 » et « 长沙 » */
const clean = (name: string) => name.trim().replace(/\s+/g, '').replace(/市$/, '')

/** coordonnées de la ville de l'entreprise (Grande Baie ou autre ville de Chine) ; Shenzhen si inconnue */
export function cityAt(name: string | null): [number, number] {
  if (!name) return GBA_CITIES[0].at
  const n = clean(name)
  const gba = GBA_CITIES.find((c) => c.name === n)
  if (gba) return gba.at
  if (CN_CITIES[n]) return CN_CITIES[n]
  // « 广东省东莞 » ou « 东莞松山湖 » : on cherche un nom connu à l'intérieur
  const hit = [...GBA_CITIES.map((c) => [c.name, c.at] as const), ...Object.entries(CN_CITIES)].find(([k]) => n.includes(k))
  return hit ? hit[1] : GBA_CITIES[0].at
}

export interface CityPicker {
  value: () => string | null
  set: (name: string | null) => void
}

const pin =
  '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21Z"/><circle cx="12" cy="9.5" r="2.5"/></svg>'
const chevron =
  '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>'

/** Monte le sélecteur dans `host`. `onChange` est appelé à chaque choix. */
export function mountCityPicker(host: HTMLElement, onChange: () => void = () => {}): CityPicker {
  host.classList.add('city-picker')
  host.innerHTML = `
    <button type="button" class="city-trigger" aria-haspopup="true" aria-expanded="false">
      ${pin}<span class="city-value">请选择所在城市</span>${chevron}
    </button>
    <div class="city-pop" hidden>
      <p class="city-pop-title">粤港澳大湾区</p>
      <div class="city-grid">
        ${GBA_CITIES.map((c) => `<button type="button" class="city-chip" data-city="${c.name}" aria-pressed="false">${c.name}</button>`).join('')}
      </div>
      <label class="city-other"><span>其他城市</span><input type="search" placeholder="输入城市名或拼音，例如：长沙、shanghai" autocomplete="off" /></label>
      <p class="city-none" hidden>没有找到这个城市，请从列表中选择。</p>
    </div>`

  const trigger = host.querySelector<HTMLButtonElement>('.city-trigger')!
  const label = host.querySelector<HTMLSpanElement>('.city-value')!
  const pop = host.querySelector<HTMLDivElement>('.city-pop')!
  const other = host.querySelector<HTMLInputElement>('.city-other input')!
  let current: string | null = null

  const open = (yes: boolean) => {
    pop.hidden = !yes
    trigger.setAttribute('aria-expanded', String(yes))
    host.classList.toggle('is-open', yes)
    if (yes) (pop.querySelector<HTMLButtonElement>('[aria-pressed="true"]') ?? pop.querySelector<HTMLButtonElement>('.city-chip'))?.focus()
  }

  const set = (name: string | null) => {
    current = name?.trim() || null
    label.textContent = current ?? '请选择所在城市'
    host.classList.toggle('is-empty', current === null)
    pop.querySelectorAll<HTMLButtonElement>('.city-chip').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.city === current)))
  }

  // la recherche : les villes trouvées remplacent la liste du dessus (on ne garde que des villes de la liste)
  const title = host.querySelector<HTMLElement>('.city-pop-title')!
  const grid = host.querySelector<HTMLElement>('.city-grid')!
  const none = host.querySelector<HTMLElement>('.city-none')!
  const chip = (n: string) => {
    const r = cityRegion(n)
    return `<button type="button" class="city-chip" data-city="${n}" aria-pressed="${n === current}">${n}${r ? `<small>${r}</small>` : ''}</button>`
  }
  const showList = () => {
    const q = other.value.trim()
    const hits = searchCities(q)
    if (!q) {
      title.textContent = '粤港澳大湾区'
      grid.innerHTML = GBA_CITIES.map((c) => chip(c.name)).join('')
    } else {
      title.textContent = hits.length ? '搜索结果' : '粤港澳大湾区'
      grid.innerHTML = (hits.length ? hits : GBA_CITIES.map((c) => c.name)).map(chip).join('')
    }
    none.hidden = !q || hits.length > 0
  }

  trigger.addEventListener('click', () => open(pop.hidden !== false))
  pop.addEventListener('click', (e) => {
    const chip = (e.target as HTMLElement).closest<HTMLButtonElement>('.city-chip')
    if (!chip) return
    set(chip.dataset.city ?? null)
    other.value = ''
    showList()
    open(false)
    trigger.focus()
    onChange()
  })
  other.addEventListener('input', showList)
  other.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      // Entrée : la première ville trouvée
      const first = searchCities(other.value)[0]
      if (!first) return
      set(first)
      other.value = ''
      showList()
      open(false)
      trigger.focus()
      onChange()
    }
  })
  host.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && pop.hidden === false) {
      open(false)
      trigger.focus()
    }
  })
  document.addEventListener('click', (e) => {
    if (pop.hidden === false && !host.contains(e.target as Node)) open(false)
  })

  set(null)
  showList()
  // une ville hors de la liste (ancienne saisie libre) n'est pas reprise
  return { value: () => current, set: (name) => set(name && isKnownCity(name) ? clean(name) : null) }
}
