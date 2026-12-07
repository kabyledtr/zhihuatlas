// 出海工具箱 · 出口成本与税费 : un petit monde animé vu de haut (harbor.ts). Chaque endroit où l'on paie est un stand
// (工厂, 货船, 海关, 税务局, 亚马逊仓, 网店, 买家) ; un clic dessus affiche ce qu'il faut savoir et les sources.
// Le calcul vient de GET /api/tools/:lessonJobId/landed (jury) : HS, droit officiel, TVA, change BCE, prix relevés, FBA.
// Ce qui reste = prix HORS TVA − (marchandise + transport + douane) − FBA − commission ; la TVA à l'import est
// une avance récupérable, pas un coût. Rien n'est inventé : un taux absent reste « 待核实 » avec le lien officiel.

import './export-cost.css'
import { mountHarbor } from './harbor'
import { escHtml as esc, section, type ToolContext } from './tools'

export function exportSection(c: ToolContext) {
  const title = '出口成本与税费'
  const text = `一件货卖到${c.lesson.place}，路上要花哪些钱：运费、关税、进口税……刘看山查当地官方税则和今天的汇率，你只要填出厂成本和运费，就能算出到岸成本，和当地卖价比一比还剩多少。`
  // le titre et le texte vivent dans la scène (harbor.ts) ; l'en-tête habituel est masqué (export-cost.css)
  const s = section('export', title, esc(text), `<div class="xc-world"></div>`)
  // on ne charge le petit monde (et les données officielles) que quand la rubrique approche de l'écran
  const host = s.querySelector<HTMLElement>('.xc-world')!
  const io = new IntersectionObserver(
    ([e]) => {
      if (!e.isIntersecting) return
      io.disconnect()
      mountHarbor(host, c.lessonJobId?.() ?? null, c.lesson.place, { title, text })
    },
    { rootMargin: '400px 0px' },
  )
  io.observe(host)
  return s
}
