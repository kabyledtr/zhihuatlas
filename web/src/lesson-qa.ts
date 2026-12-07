// Réponses de l'assistant aux questions sur un marché (chat du studio, et questions posées pendant
// le cours). POUR L'INSTANT : réponses d'exemple tirées du contenu du cours ; plus tard, l'IA.

import type { Chapter, Lesson } from './lesson'
import { companyProfile } from './company'

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)

/** réponse en HTML (paragraphes, listes) */
export function answerHtml(l: Lesson, q: string): string {
  // questions sur l'entreprise elle-même : on répond avec la fiche entreprise (企业档案), à jour
  const fiche = companyProfile()
  if (fiche && /我们|我的|自己|公司|品牌|产品|商品|定位|卖点|优势|竞争|对手/.test(q) && !/市场规模|人群|预算/.test(q)) {
    const pos = fiche.positioning
    const list = (title: string, xs: string[]) => (xs.length ? `<p><b>${title}</b>：${xs.map(esc).join('、')}</p>` : '')
    const prods = fiche.offer.products.slice(0, 5).map((x) => `${esc(x.name)}${x.price ? `（${x.currency ?? ''} ${x.price}）` : ''}`)
    return [
      `<p>根据你的企业档案（${esc(fiche.identity.name)}）：</p>`,
      pos?.summary ? `<p>${esc(pos.summary)}</p>` : '',
      prods.length ? `<p><b>在售商品</b>：${prods.join('、')}</p>` : '',
      list('核心卖点', pos?.valueProps ?? []),
      list('目标客户', pos?.targetCustomers ?? []),
      list('竞争对手', pos?.competitors ?? []),
      `<p>放到${esc(l.place)}市场：先用「${esc(pos?.valueProps[0] ?? fiche.offer.products[0]?.name ?? '你的主打产品')}」打动最核心的人群，再看课程里的定价和渠道建议。</p>`,
    ].join('')
  }
  const c = (id: Chapter['id']) => l.chapters.find((x) => x.id === id)!
  const p = c('consumers').personas ?? []
  if (/预算|花多少|钱|budget/i.test(q))
    return `<p>${esc(l.place)}的三类核心人群预算不同：</p><ul>${p.map((x) => `<li><b>${esc(x.name)}</b>（${x.share}%）：${esc(x.budget)}</li>`).join('')}</ul><p>建议先抓住<b>${esc(p[0]?.name ?? '')}</b>。</p>`
  if (/渠道|平台|在哪|卖/i.test(q)) {
    const ch = c('channels')
    return `<p>${esc(ch.scenes[0].note)}</p><ul>${ch.scenes[0].points.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`
  }
  if (/价|定价|贵|便宜/i.test(q)) {
    const pr = c('pricing')
    return `<p>${esc(pr.scenes[0].note)}</p><ul>${pr.scenes[0].points.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`
  }
  if (/人群|消费者|客户|谁/i.test(q))
    return `<p>${esc(l.place)}的买家主要分三类：</p><ul>${p.map((x) => `<li><b>${esc(x.name)}</b>（${x.share}%，${esc(x.age)}）：${esc(x.behaviors[0])}</li>`).join('')}</ul>`
  if (/广告|文案|口号|slogan/i.test(q))
    return `<p>试试这句：</p><p class="ch-quote">“${esc(l.company)}：为${esc(l.place)}的${esc(p[0]?.name ?? '你')}，把好设计带进日常。”</p><p>需要我再写几个不同风格的版本吗？</p>`
  return `<p>好问题！根据我读到的资料：${esc(c('overview').scenes[0].note)}</p><p>你可以问我预算、人群、渠道、定价，或者让我帮你写文案。</p>`
}

/** la même réponse en texte simple (pour la dire à voix haute) */
export const answerText = (l: Lesson, q: string) =>
  answerHtml(l, q)
    .replace(/<li>/g, '。')
    .replace(/<[^>]+>/g, '')
    .replace(/。+/g, '。')
