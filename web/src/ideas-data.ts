// Parcours « 还没有生意？ » : le cours des bases (écrit à la main, très simple) et les idées d'exemple,
// utilisés tant que le serveur n'a pas ses routes (/api/basics, /api/ideas).

import type { ProductIdea } from '../../shared/types'
import type { Lesson } from './lesson'

export const INTERESTS = ['家居收纳', '宠物', '美妆护肤', '母婴', '数码配件', '户外运动', '食品饮料', '服饰箱包', '手工文创', '健康养生']
export const BUDGETS = ['5 千以内', '5 千 – 2 万', '2 万 – 10 万', '10 万以上']

export const BASICS: Lesson = {
  market: 'sz',
  place: '创业',
  company: '你',
  title: '生意入门课',
  landmark: 'sz',
  chapters: [
    {
      id: 'overview',
      title: '生意是什么',
      sub: '一句话讲清楚做生意',
      kpis: [],
      quotes: [],
      scenes: [
        {
          title: '一门生意 = 解决一个问题',
          lines: [
            '大家好，我是刘看山。今天不讲复杂的东西，只讲做生意最基本的道理。',
            '一门生意，说到底就是：找到一群人，帮他们解决一个问题，他们愿意为此付钱。',
            '所以第一步不是做产品，而是先找到那个问题。',
          ],
          visual: {
            kind: 'list',
            title: '一门生意的三个要素',
            items: [
              { title: '一群人', text: '谁会买？越具体越好，比如「租房的上班族」。' },
              { title: '一个问题', text: '他们哪里不方便、不满意、想要却买不到。' },
              { title: '一个办法', text: '你的产品或服务，刚好解决这个问题。' },
            ],
          },
          note: '先有问题，再有产品。',
          points: ['生意 = 一群人 + 一个问题 + 一个办法', '别从「我想卖什么」开始，从「谁需要什么」开始'],
        },
      ],
    },
    {
      id: 'consumers',
      title: '找到需求',
      sub: '需求藏在抱怨里',
      kpis: [],
      quotes: [],
      scenes: [
        {
          title: '需求藏在抱怨里',
          lines: [
            '去哪里找问题？去看大家在抱怨什么、在求什么。',
            '在知乎上，「求推荐」、「为什么没有」、「太难用了」，这些话的背后，都是没被满足的需求。',
            '一个问题，如果很多人在问、好的答案又很少，就值得你多看两眼。',
          ],
          visual: {
            kind: 'list',
            title: '知乎上的三种信号',
            items: [
              { title: '「求推荐…」', text: '有人在找，但还没找到满意的。' },
              { title: '「为什么没有…」', text: '市场上可能还有空白。' },
              { title: '「…太难用了」', text: '老产品有毛病，你可以做得更好。' },
            ],
          },
          note: '问的人多、答得好的少 = 机会。',
          points: ['看抱怨、看求助，不只看热门', '同一个问题被反复问，说明需求是真的'],
        },
      ],
    },
    {
      id: 'product',
      title: '小步试一试',
      sub: '先做最小的版本',
      kpis: [],
      quotes: [],
      scenes: [
        {
          title: '先做最小的版本',
          lines: [
            '有了想法，先别急着投很多钱。',
            '做一个最简单的版本，找十个真实的人试一试，听听他们怎么说。',
            '愿意掏钱的人，比只说「不错哦」的人重要得多。',
          ],
          visual: {
            kind: 'list',
            title: '四步试一个想法',
            items: [
              { title: '说清楚', text: '用一句话讲明白：卖给谁、解决什么。' },
              { title: '做样品', text: '一个最简单的样品，或者一张介绍页面就够了。' },
              { title: '找人试', text: '找 10 个真实的人试用，问他们愿不愿意买。' },
              { title: '再改进', text: '按反馈修改，再试一次。' },
            ],
          },
          note: '小步快跑，花小钱试错。',
          points: ['先验证有人愿意付钱，再加大投入', '每次只改一个地方，看看效果'],
        },
      ],
    },
    {
      id: 'pricing',
      title: '算清楚账',
      sub: '卖得多 ≠ 赚得多',
      kpis: [],
      quotes: [],
      scenes: [
        {
          title: '一件商品的钱去了哪里',
          lines: [
            '卖得多，不等于赚得多。',
            '一件一百块的东西，扣掉成本、推广、平台和运费，真正落到你口袋里的，可能只有二三十块。',
            '所以定价之前，先把每一笔钱算清楚。',
          ],
          visual: {
            kind: 'hbars',
            title: '一件 100 元的商品（举例）',
            unit: '元',
            items: [
              { label: '进货成本', value: 40 },
              { label: '推广', value: 20 },
              { label: '平台和运费', value: 10 },
              { label: '退货和损耗', value: 5 },
              { label: '你赚到的', value: 25, mine: true },
            ],
          },
          note: '定价前，先算清每一笔钱。',
          points: ['利润 = 售价 − 成本 − 推广 − 平台和运费 − 退货', '只是举例：每个行业的比例都不一样'],
        },
      ],
    },
    {
      id: 'channels',
      title: '第一步怎么走',
      sub: '从小开始，慢慢放大',
      kpis: [],
      quotes: [],
      scenes: [
        {
          title: '送你三句话',
          lines: [
            '最后，送你三句话。',
            '从你熟悉的事情开始；先在小范围卖起来；然后一点一点放大。',
            '接下来，我会去知乎上帮你找找：大家现在最想要、却还买不到的东西。',
          ],
          visual: {
            kind: 'list',
            title: '你的第一步',
            items: [
              { title: '从熟悉的开始', text: '你懂的领域，更容易看出别人的问题。' },
              { title: '先小范围卖', text: '朋友圈、小红书、一个小店，先卖出第一单。' },
              { title: '让刘看山盯着', text: '知乎上一出现新需求，我就告诉你。' },
            ],
          },
          note: '先卖出第一单，再想做大。',
          points: ['第一单比完美的计划更重要', '持续关注知乎上的新需求'],
        },
      ],
    },
  ],
}

/** idées d'exemple : affichées avec la mention 示例 tant que le serveur ne les lit pas sur Zhihu */
export const SAMPLE_IDEAS: ProductIdea[] = [
  {
    id: 'fold-rack',
    title: '免打孔折叠收纳架',
    pitch: '给租房的小户型：不用打孔、不用工具，用完能折起来。',
    need: '租房不能打孔，市面上的收纳架要么占地方，要么装起来很麻烦。',
    quotes: [{ text: '租的房子不让打孔，求一个能折起来、不占地方的收纳架。', user: '知乎用户', votes: 1260 }],
    demand: 82,
    competition: 41,
    price: '¥59–129',
    tags: ['家居收纳'],
  },
  {
    id: 'slow-bowl',
    title: '好清洗的宠物慢食碗',
    pitch: '让狗狗吃慢一点，而且一冲就干净。',
    need: '慢食碗的纹路太深，很难洗干净。',
    quotes: [{ text: '狗狗吃太快总吐，可是慢食碗的缝隙根本洗不干净。', user: '知乎用户', votes: 890 }],
    demand: 86,
    competition: 38,
    price: '¥39–89',
    tags: ['宠物'],
  },
  {
    id: 'sun-stick',
    title: '补涂不脏手的防晒棒',
    pitch: '给敏感肌上班族：不搓泥，补涂不用洗手。',
    need: '防晒补涂麻烦、容易搓泥，敏感肌能用的选择少。',
    quotes: [{ text: '为什么没有补涂不脏手、又不搓泥的防晒？敏感肌太难了。', user: '知乎用户', votes: 2140 }],
    demand: 78,
    competition: 62,
    price: '¥69–129',
    tags: ['美妆护肤'],
  },
  {
    id: 'baby-kit',
    title: '宝宝外出辅食套装',
    pitch: '一个包装下碗、勺、保温和围兜，带娃出门不狼狈。',
    need: '带娃出门喂辅食，要带的东西太多太散。',
    quotes: [{ text: '带娃出门喂辅食太狼狈了，有没有一套全搞定的？', user: '知乎用户', votes: 760 }],
    demand: 74,
    competition: 35,
    price: '¥99–199',
    tags: ['母婴'],
  },
  {
    id: 'mag-stand',
    title: '车载桌面两用磁吸支架',
    pitch: '一个支架，车里和桌上都能用。',
    need: '车里一个、桌上一个，大家不想买两个支架。',
    quotes: [{ text: '手机支架能不能车里桌上都能用？每次都要买两个。', user: '知乎用户', votes: 540 }],
    demand: 70,
    competition: 55,
    price: '¥49–99',
    tags: ['数码配件'],
  },
  {
    id: 'light-stool',
    title: '超轻户外折叠凳',
    pitch: '放进背包几乎没重量，徒步随时坐下歇脚。',
    need: '现有的折叠凳都太重，徒步时不想带。',
    quotes: [{ text: '徒步想带个凳子歇脚，可是折叠凳都太重了。', user: '知乎用户', votes: 430 }],
    demand: 68,
    competition: 44,
    price: '¥79–159',
    tags: ['户外运动'],
  },
  {
    id: 'low-sugar',
    title: '好吃的低糖小包装零食',
    pitch: '控糖的人也能放心吃的小零食，一次一小包。',
    need: '低糖零食大多不好吃，包装又太大。',
    quotes: [{ text: '控糖期间嘴馋，好吃的低糖零食真的太少了。', user: '知乎用户', votes: 1580 }],
    demand: 80,
    competition: 58,
    price: '¥29–59',
    tags: ['食品饮料', '健康养生'],
  },
  {
    id: 'wash-tote',
    title: '能机洗的通勤托特包',
    pitch: '脏了直接扔洗衣机，洗完不变形。',
    need: '通勤包脏了不敢洗，洗了又容易变形。',
    quotes: [{ text: '通勤包脏了不敢洗，求一个能直接扔洗衣机的。', user: '知乎用户', votes: 670 }],
    demand: 66,
    competition: 39,
    price: '¥129–259',
    tags: ['服饰箱包'],
  },
  {
    id: 'name-copybook',
    title: '按名字定制的练字帖',
    pitch: '先练自己的名字和常用字，练字更有动力。',
    need: '字帖内容太死板，大家想先练最常写的字。',
    quotes: [{ text: '想练字但字帖都太死板，能不能按我自己的名字来练？', user: '知乎用户', votes: 380 }],
    demand: 60,
    competition: 22,
    price: '¥39–69',
    tags: ['手工文创'],
  },
  {
    id: 'waist-cushion',
    title: '久坐不塌的护腰坐垫',
    pitch: '给一坐一整天的上班族：软硬刚好，用久了也不塌。',
    need: '坐垫要么太硬，要么用几周就塌了。',
    quotes: [{ text: '上班一坐一天腰疼，坐垫要么太硬要么很快就塌了。', user: '知乎用户', votes: 1920 }],
    demand: 84,
    competition: 60,
    price: '¥99–199',
    tags: ['健康养生'],
  },
]

/** 5 idées : d'abord celles des centres d'intérêt choisis, puis les plus demandées */
export function pickSamples(interests: string[]): ProductIdea[] {
  const score = (x: ProductIdea) => (x.tags.some((t) => interests.includes(t)) ? 1000 : 0) + x.demand - x.competition / 2
  return [...SAMPLE_IDEAS].sort((a, b) => score(b) - score(a)).slice(0, 5)
}
