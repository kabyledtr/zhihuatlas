// Le tableau du cours : cadre en bois clair aux bords arrondis, accroché par une ficelle, petite
// brosse en bas, monument du pays en filigrane dans le coin. Le même dessin sert au lecteur (en
// grand, animé) et aux « captures » du studio (en petit, fixes).
//
// renderVisual : ce qui est écrit au tableau (colonnes, barres, conseils, gros chiffres, profils).
// L'animation d'entrée démarre quand on ajoute la classe `is-in`.

import './board.css'
import './board-hand.css'
import { nopic } from './nopic'
import { ensureRoughFilter } from './board-write'
import type { Lesson, Scene, Visual } from './lesson'

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)

/** options du tableau : surligner les mots-clés */
export interface BoardOpts {
  /** transforme un texte en HTML avec les mots-clés surlignés (cliquables) */
  mark?: (text: string) => string
  /** salle de classe : le tableau sera écrit au feutre en direct (writeBoard) */
  handwrite?: boolean
  /** plus affichés au tableau (gardés pour ne pas casser les appels existants) */
  logo?: string | null
  company?: string
}

export function renderVisual(v: Visual, mark: (text: string) => string = esc): HTMLElement {
  const el = document.createElement('div')
  el.className = `viz viz-${v.kind}`

  if (v.kind === 'bars') {
    const max = Math.max(...v.values) * 1.04
    // un pourcentage s'affiche avec son « % » (unité « % », ou titre « …（%）» / « 占比 »)
    const pct = /%|％/.test(v.unit ?? '') || /[（(][^）)]*[%％][^）)]*[）)]/.test(v.title)
    // chaque valeur porte son unité (précis : « 37亿 » sous « 市场规模（亿美元）», « 12% », « 8万 »…)
    const unit = (v.unit ?? '').trim() || (v.title.match(/[（(]([^）)]+)[）)]/)?.[1] ?? '').trim()
    const suffix = pct ? '%' : /^[亿万千百]/.test(unit) ? unit[0] : unit.length && unit.length <= 2 ? unit : ''
    el.innerHTML = `
      <p class="viz-title">${esc(v.title)}</p>
      <span class="viz-badge">${esc(v.badge)}</span>
      <div class="viz-cols">
        ${v.values
          .map(
            (val, i) => `
          <div class="viz-col ${i === v.highlight ? 'is-hi' : ''}" style="--h:${((val / max) * 100).toFixed(1)}%;--hf:${(val / max).toFixed(3)};--i:${i}">
            <b>${val}${esc(suffix)}</b><i></i><span>${esc(v.labels[i])}</span>
          </div>`,
          )
          .join('')}
      </div>`
  } else if (v.kind === 'hbars') {
    const max = Math.max(...v.items.map((x) => x.value)) * 1.08
    el.innerHTML = `
      <p class="viz-title">${esc(v.title)}</p>
      <div class="viz-rows">
        ${v.items
          .map(
            (x, i) => `
          <div class="viz-row ${x.mine ? 'is-mine' : ''}" style="--w:${((x.value / max) * 100).toFixed(1)}%;--i:${i}">
            <span>${esc(x.label)}</span><div class="viz-track"><i></i></div><b>${v.unit === '%' ? `${x.value}%` : `${esc(v.unit)}${x.value}`}</b>
          </div>`,
          )
          .join('')}
      </div>`
  } else if (v.kind === 'list') {
    el.innerHTML = `
      <p class="viz-title">${esc(v.title)}</p>
      <ol>
        ${v.items.map((x, i) => `<li style="--i:${i}"><em>${String(i + 1).padStart(2, '0')}</em><div><b>${esc(x.title)}</b><span>${mark(x.text)}</span></div></li>`).join('')}
      </ol>`
  } else if (v.kind === 'stats') {
    // les cartes sont directement dans la grille (.viz-stats)
    el.innerHTML = v.items.map((x, i) => `<div class="viz-stat" style="--i:${i}"><small>${esc(x.note)}</small><b>${esc(x.value)}</b><span>${esc(x.label)}</span></div>`).join('')
  } else if (v.kind === 'versus') {
    const icon = { yes: '✓', half: '≈', no: '✗', unknown: '?' }[v.verdict]
    el.classList.add(`is-${v.verdict}`)
    // à gauche ce que dit le 答主 (sa phrase exacte), à droite un vrai client du marché, avec la part des gens qui en parlent
    const pct = v.sharePct != null ? Math.max(0, Math.min(100, v.sharePct)) : null
    el.innerHTML = `
      <div class="vs-side vs-zhihu" style="--i:0">
        <p class="vs-h"><span class="vs-zh">知</span>知乎上的看法</p>
        ${v.zhihuQuote ? `<blockquote class="vs-q">「${esc(v.zhihuQuote)}」</blockquote>` : ''}
        ${v.zhihuQuote || v.author ? `<small class="vs-who">${v.author ? `答主 ${esc(v.author)}` : '知乎答主'}</small>` : ''}
        <p class="vs-t">${mark(v.zhihu)}</p>
      </div>
      <div class="vs-mid" style="--i:1"><b>${icon}</b><span>${esc(v.verdictLabel)}</span></div>
      <div class="vs-side vs-local" style="--i:2">
        <p class="vs-h">${esc(v.place)}的实际情况</p>
        ${v.localQuote ? `<blockquote class="vs-q">「${esc(v.localQuote)}」</blockquote>` : ''}
        ${v.localQuote ? `<small class="vs-who">当地网友${v.localWhere ? ` · ${esc(v.localWhere)}` : ''}${v.localOriginal ? `<span class="vs-orig" title="${esc(v.localOriginal)}">原文：${esc(v.localOriginal)}</span>` : ''}</small>` : ''}
        <p class="vs-t">${mark(v.local)}</p>
        ${pct != null && v.share ? `<div class="vs-share" style="--p:${pct}%"><i></i><span>${esc(v.share)}</span></div>` : ''}
      </div>`
  } else if (v.kind === 'product') {
    el.innerHTML = `
      <div class="pd-photo" style="--i:0">${v.image ? `<img src="${esc(v.image)}" alt="${esc(v.name)}" referrerpolicy="no-referrer" />` : nopic()}</div>
      <div class="pd-info" style="--i:1">
        <p class="pd-kicker">今天的主角</p>
        <p class="pd-name">${esc(v.name)}</p>
        <p class="pd-cat">${esc(v.category)}${v.price ? `<b>官网售价 ${esc(v.price)}</b>` : ''}</p>
        ${v.specs.length ? `<ul class="pd-specs">${v.specs.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
      </div>`
    el.querySelector<HTMLImageElement>('.pd-photo img')?.addEventListener('error', function () {
      this.replaceWith(Object.assign(document.createElement('span'), { textContent: v.name.slice(0, 1) }))
    })
  } else if (v.kind === 'zhihu') {
    el.innerHTML = `
      <p class="viz-title">回到知乎继续聊</p>
      <div class="zh-experts">
        ${v.experts
          .map(
            (x, i) => `
          <a class="zh-expert" style="--i:${i}" href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">
            <span class="zh-av">${esc(x.name.slice(0, 1))}</span>
            <span class="zh-who"><b>${esc(x.name)}</b><small>${x.votes >= 10 ? `${x.votes.toLocaleString('zh-CN')} 赞同 · ` : ''}${esc(x.title)}</small></span>
            <span class="zh-follow">关注</span>
          </a>`,
          )
          .join('')}
      </div>
      <div class="zh-ask" style="--i:${v.experts.length}">
        <p>${esc(v.question)}</p>
        <div class="zh-ask-btns">
          <button type="button" class="zh-copy">复制问题</button>
          <a class="zh-go" href="https://www.zhihu.com/" target="_blank" rel="noopener noreferrer">去知乎提问</a>
        </div>
      </div>`
    const copy = () => navigator.clipboard?.writeText(v.question).catch(() => undefined)
    const copyBtn = el.querySelector<HTMLButtonElement>('.zh-copy')!
    copyBtn.addEventListener('click', (e) => {
      e.stopPropagation()
      void copy()
      copyBtn.textContent = '已复制 ✓'
      window.setTimeout(() => (copyBtn.textContent = '复制问题'), 1800)
    })
    // « 去知乎提问 » : la question est déjà copiée, il n'y a plus qu'à la coller
    el.querySelector('.zh-go')!.addEventListener('click', (e) => {
      e.stopPropagation()
      void copy()
    })
    el.querySelectorAll('.zh-expert').forEach((a) => a.addEventListener('click', (e) => e.stopPropagation()))
  } else if (v.kind === 'personas') {
    el.innerHTML = v.items
      .map(
        (p, i) => `
        <div class="viz-persona" style="--i:${i}">
          <div class="viz-persona-top"><b>${esc(p.name)}</b><em>${p.share}%</em></div>
          <span class="viz-persona-age">${esc(p.age)}</span>
          <dl><dt>预算</dt><dd>${esc(p.budget)}</dd><dt>习惯</dt><dd>${esc(p.habits[0])}</dd><dt>打动他们</dt><dd>${esc(p.triggers.join('、'))}</dd></dl>
        </div>`,
      )
      .join('')
  }
  return el
}

/**
 * Les chiffres du tableau défilent de 0 jusqu'à leur valeur (« 37 », « $59.99 », « 42% », « 1,200 »), chacun au
 * moment où son élément apparaît. Le texte final est exactement celui d'origine.
 */
function countUp(viz: HTMLElement) {
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
  viz.querySelectorAll<HTMLElement>('.viz-col b, .viz-row b, .viz-stat b, .viz-persona-top em').forEach((el) => {
    const text = el.textContent ?? ''
    const m = text.match(/^([^\d]*)(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)(.*)$/)
    if (!m) return
    const target = Number(m[2].replace(/,/g, ''))
    if (!Number.isFinite(target) || target === 0) return
    const decimals = m[2].includes('.') ? m[2].split('.')[1].length : 0
    const commas = m[2].includes(',')
    const fmt = (x: number) => {
      const s = x.toFixed(decimals)
      return commas ? Number(s).toLocaleString('en-US') : s
    }
    const i = Number(getComputedStyle(el.closest<HTMLElement>('[style*="--i"]') ?? el).getPropertyValue('--i')) || 0
    const delay = 150 + i * 110
    const dur = 900
    el.textContent = `${m[1]}${fmt(0)}${m[3]}`
    const t0 = performance.now() + delay
    const step = (now: number) => {
      const p = Math.min(1, Math.max(0, (now - t0) / dur))
      const e = 1 - Math.pow(1 - p, 3)
      el.textContent = p >= 1 ? text : `${m[1]}${fmt(target * e)}${m[3]}`
      if (p < 1 && el.isConnected) requestAnimationFrame(step)
    }
    requestAnimationFrame(step)
  })
}

/**
 * Le contenu tient toujours dans le tableau : s'il déborde (longues listes, citations), le texte rapetisse
 * (jusqu'à 62 %) au lieu d'être coupé en bas. Recalculé quand le tableau change de taille.
 */
function fitBoard(box: HTMLElement) {
  let busy = false
  // bas du contenu le plus bas, en position de mise en page (offsetTop ignore les animations d'entrée,
  // qui décalent les éléments et fausseraient scrollHeight)
  const contentBottom = () => {
    let max = 0
    box.querySelectorAll<HTMLElement>('*').forEach((el) => {
      let y = 0
      let e: Element | null = el
      while (e instanceof HTMLElement && e !== box) {
        y += e.offsetTop
        e = e.offsetParent
      }
      if (e === box) max = Math.max(max, y + el.offsetHeight)
    })
    return max
  }
  const fit = () => {
    if (busy || !box.isConnected || !box.clientHeight) return
    busy = true
    let f = 1
    box.style.setProperty('--fit', '1')
    while (contentBottom() > box.clientHeight + 1 && f > 0.62) {
      f = Math.round((f - 0.04) * 100) / 100
      box.style.setProperty('--fit', String(f))
    }
    busy = false
  }
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(fit).observe(box)
  // filet : l'observateur peut tarder (onglet en arrière-plan) ; on mesure aussi juste après l'affichage
  for (const ms of [0, 120, 600]) window.setTimeout(fit, ms)
}

/** le tableau complet pour une scène ; `live` : le lecteur l'anime, sinon il est affiché tel quel */

export function renderBoard(lesson: Lesson, ci: number, si: number, _flag: string, live = false, opts: BoardOpts = {}): HTMLElement {
  const mark = opts.mark ?? esc
  const s: Scene = lesson.chapters[ci].scenes[si]
  const board = document.createElement('div')
  board.className = 'bd'
  board.innerHTML = `
    <img class="bd-hanger" src="/scenery/hanger.webp" alt="" draggable="false" />
    <div class="bd-panel">
      <img class="bd-landmark" src="/landmarks/${esc(lesson.landmark)}.webp" alt="" draggable="false" />
      <span class="bd-cloud bd-cloud-a" aria-hidden="true"></span>
      <span class="bd-cloud bd-cloud-b" aria-hidden="true"></span>
      <div class="bd-in">
        <div class="bd-body">
          <div class="bd-viz"></div>
          <aside class="bd-note">${
            // la photo de l'article étudié reste au tableau pendant tout le cours (sauf sur sa propre scène)
            lesson.item?.image && s.visual.kind !== 'product'
              ? `<figure class="bd-item"><img src="${esc(lesson.item.image)}" alt="" referrerpolicy="no-referrer" /><figcaption>${esc(lesson.item.name)}</figcaption></figure>`
              : ''
          }<p>${mark(s.note)}</p></aside>
        </div>
        ${lesson.demo ? '<p class="bd-demo">示例内容，数字不是真实数据</p>' : ''}
      </div>
    </div>
    <span class="bd-eraser" aria-hidden="true"></span>
    <span class="bd-shade" aria-hidden="true"></span>`
  ensureRoughFilter()
  // la carte versus et la fin Zhihu prennent toute la largeur (le verdict est déjà dans la carte)
  if (s.visual.kind === 'versus' || s.visual.kind === 'zhihu' || s.visual.kind === 'product') board.classList.add('bd-wide')
  const viz = renderVisual(s.visual, mark)
  // les chiffres qui ont leurs preuves (les avis comptés) : marqués, cliquables dans la salle de classe
  if (lesson.proofs)
    viz.querySelectorAll<HTMLElement>('.viz-row, li').forEach((el) => {
      const label = (el.querySelector(':scope > span, :scope b')?.textContent ?? '').trim()
      if (!lesson.proofs?.[label]) return
      el.dataset.proof = label
      el.classList.add('has-proof')
    })
  board.querySelector('.bd-viz')!.append(viz)
  fitBoard(board.querySelector<HTMLElement>('.bd-viz')!)
  board.querySelector<HTMLImageElement>('.bd-landmark')!.onerror = function () {
    ;(this as HTMLImageElement).remove()
  }
  board.querySelector<HTMLImageElement>('.bd-item img')?.addEventListener('error', function () {
    this.closest('.bd-item')?.remove()
  })
  if (live && opts.handwrite) {
    // la salle de classe l'écrit au feutre, lettre par lettre (board-write.ts) : pas de chiffres qui défilent
    board.querySelector('.bd-in')!.classList.add('is-in')
    viz.classList.add('is-in')
  } else if (live) {
    board.querySelector('.bd-in')!.classList.add('is-in')
    window.setTimeout(() => {
      viz.classList.add('is-in')
      countUp(viz)
    }, 380)
  } else {
    viz.classList.add('is-in')
  }
  return board
}
