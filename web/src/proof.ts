// « 查看依据 » : derrière un chiffre du cours (« 39% »), les vrais avis qui ont été comptés.
// Un panneau par-dessus tout (studio et salle de classe), avec le lien de chaque avis.

import './proof.css'
import type { Lesson, Proof } from './lesson'

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
const SENT = { positive: '正面', negative: '负面', neutral: '中立', mixed: '褒贬不一' } as const

/** la preuve d'un libellé affiché (barre ou titre de liste), s'il y en a une */
export const proofOf = (l: Lesson | null | undefined, label: string): Proof | null => l?.proofs?.[label.trim()] ?? null

/** « 29 / 75 位网友提到 · 15% 负面 » */
export const proofLine = (p: Proof) => `${p.authors} / ${p.of} 位网友提到${p.negative !== null ? ` · ${p.negative}% 负面` : ''}`

export function openProof(p: Proof) {
  document.querySelector('.pf')?.remove()
  const root = document.createElement('div')
  root.className = 'pf'
  root.setAttribute('role', 'dialog')
  root.setAttribute('aria-label', `${p.label} 的依据`)
  root.innerHTML = `
    <div class="pf-card">
      <header class="pf-head">
        <div>
          <small>数据依据</small>
          <b>${esc(p.label)}</b>
          <p><strong>${p.authors}</strong> / ${p.of} 位网友提到 <em>${p.percent}%</em>${p.negative !== null ? `<span class="pf-neg">${p.negative}% 负面</span>` : ''}</p>
        </div>
        <button type="button" class="pf-x" aria-label="关闭"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg></button>
      </header>
      <ul class="pf-list">
        ${p.posts
          .map(
            (x) => `
          <li class="is-${x.sentiment}">
            <p class="pf-meta"><i></i><span>${SENT[x.sentiment] ?? ''}</span><b>${esc(x.author ?? '网友')}</b><small>${esc(x.where)}</small></p>
            ${x.detail ? `<p class="pf-detail">${esc(x.detail)}</p>` : ''}
            <blockquote>${esc(x.text)}</blockquote>
            ${x.url ? `<a href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">查看原文 →</a>` : ''}
          </li>`,
          )
          .join('')}
      </ul>
      <p class="pf-foot">以上是被统计进这个数字的真实发言，点「查看原文」可以核对。</p>
    </div>`
  document.body.append(root)
  requestAnimationFrame(() => root.classList.add('is-on'))
  const close = () => {
    root.classList.remove('is-on')
    document.removeEventListener('keydown', onKey, true)
    window.setTimeout(() => root.remove(), 250)
  }
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== 'Escape') return
    // Échap ferme le panneau, pas la salle de classe derrière
    e.stopImmediatePropagation()
    close()
  }
  document.addEventListener('keydown', onKey, true)
  root.addEventListener('click', (e) => {
    if (e.target === root || (e.target as HTMLElement).closest('.pf-x')) close()
  })
}
