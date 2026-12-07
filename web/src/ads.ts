// 出海工具箱 · 广告熬制锅 (ancien « 检查我的广告 ») : l'entreprise n'a rien à taper. Ce que le site a déjà (le produit
// et sa photo, la présentation de l'entreprise) part au serveur (POST /api/tools/:lessonJobId/adcheck, réservé au
// jury), qui le confronte aux avis et règles du marché et rend : un tampon (扣关 / 补检 / 放行), les problèmes (où,
// pourquoi, quoi changer, preuves), le tableau « 原文 → 改成 » et le texte dans la langue du pays. « 一键改图 »
// (POST …/adcheck/edit) renvoie l'image retouchée quand le service d'images est branché (imageEdit: true).
// La scène : une pièce en 3D (comme le jeu des portes), la marmite en porcelaine au milieu (cauldron.ts), les
// ingrédients autour qui s'envolent dedans.

import './ads.css'
import { escHtml as esc, jobOf, proofs, section, sourceLine, STAMP, markQuotes, LANG, type Evidence, type ToolContext, type ToolSource, type AuditAnswer } from './tools'
import { klack } from './sound'
import { mountCauldron, type Cauldron } from './cauldron'
import { mountCauldron3D, type Cauldron3D } from './cauldron3d'

type Sev = 'high' | 'medium' | 'low'
interface AdRisk {
  where?: string
  quote: string
  severity: Sev
  type: string
  why: string
  fix: string
  by?: 'rule' | 'ai'
  evidence?: Evidence[]
}
interface AdImage {
  index: number
  readText: string
  description: string
  risks: AdRisk[]
  edit: { replacements: { from: string; to: string }[]; instruction: string } | null
}
interface AdAnswer {
  verdict: 'hold' | 'recheck' | 'clear'
  images: AdImage[]
  text: { checked: boolean; risks: AuditAnswer['risks']; rewrite: string; toneTips: string[] } | null
  localized: { lang: string; after: string; afterZh: string; changes: { what: string; why: string; evidence?: Evidence[] }[] } | null
  imageEdit: boolean
  /** 三位当地评审 (server/src/lib/adPanel.ts) : chacun son avis, sa correction et sa vraie preuve (plus de notes) */
  panel?: {
    critics: { role: 'buyer' | 'regulator' | 'zhihu'; roleZh: string; name: string; who: string; says?: string; fix: string; evidence: Evidence | null }[]
  } | null
  /** ce que le serveur a ajouté depuis la fiche produit, et les cases 【待填】 encore à remplir par l'entreprise */
  filled?: { added: { what: string; fact: string }[]; blanks: string[] } | null
  source?: ToolSource
}

/** réservé au jury : une phrase et la démo complète */
const liteNote = (why: string) => `<div class="ad-locked"><p>${esc(why)}</p><a class="tl-go" href="/studio.html?demo=beneunder">看完整演示案例 →</a></div>`

const MAX_BYTES = 5 * 1024 * 1024
const SEV: Record<Sev, string> = { high: '高风险', medium: '注意', low: '提醒' }
const STEPS = ['读图', '对照当地评价和规则', '改写成当地语言', '准备改图方案']

const readUrl = (f: Blob) =>
  new Promise<string>((ok, no) => {
    const r = new FileReader()
    r.onload = () => ok(String(r.result))
    r.onerror = () => no(r.error)
    r.readAsDataURL(f)
  })

/** une image trop lourde est redessinée plus petite (jpeg) pour rester sous ~5 Mo */
async function shrink(f: File): Promise<string> {
  const url = await readUrl(f)
  if (f.size <= MAX_BYTES && /^data:image\/(png|jpeg|webp|gif)/.test(url)) return url
  const img = new Image()
  img.src = url
  await img.decode()
  const k = Math.min(1, 2000 / Math.max(img.width, img.height))
  const cv = document.createElement('canvas')
  cv.width = Math.round(img.width * k)
  cv.height = Math.round(img.height * k)
  cv.getContext('2d')!.drawImage(img, 0, 0, cv.width, cv.height)
  return cv.toDataURL('image/jpeg', 0.85)
}

export function adCheckSection(c: ToolContext) {
  const L = c.lesson
  const place = esc(L.place)
  const about = c.about.replace(/\s+/g, ' ').trim()
  const cut = (x: string, n: number) => (x.length > n ? x.slice(0, n) + '…' : x)
  // 广告熬制锅 : rien à taper. Tout ce que le site sait déjà (le produit et sa photo, la présentation de l'entreprise,
  // ce que disent les acheteurs du pays, les règles, Zhihu) tombe dans la marmite ; ça bout ; la pub refaite pour le
  // pays sort de la marmite.
  const product = L.item?.name?.trim() || c.company
  const top = Object.values(L.proofs ?? {}).sort((a, b) => b.percent - a.percent)[0]
  const nRules = L.rules?.length ?? 0
  const nZhihu = L.zhihu?.beliefs.length ?? 0
  const ings: { k: string; label: string; html: string }[] = [
    ...(L.item?.image ? [{ k: 'pic', label: '商品图', html: `<img src="${esc(L.item.image)}" alt="" draggable="false" />` }] : []),
    { k: 'name', label: '你的商品', html: `<b>${esc(cut(product, 22))}</b>` },
    ...(about ? [{ k: 'about', label: '企业介绍', html: `<b>${esc(cut(about, 30))}</b>` }] : []),
    ...(top ? [{ k: 'buyer', label: '买家最在意', html: `<b><mark>${top.percent}%</mark> 在意「${esc(cut(top.label, 10))}」</b>` }] : [{ k: 'buyer', label: '当地声音', html: `<b>${place}买家的真实评价</b>` }]),
    { k: 'rules', label: '当地规则', html: `<b>${nRules ? `${nRules} 条${place}规定` : `${place}广告法和平台规定`}</b>` },
    ...(nZhihu ? [{ k: 'zhihu', label: '知乎讨论', html: `<b>${nZhihu} 个知乎上的说法</b>` }] : []),
  ].slice(0, 6)
  // les mêmes ingrédients, en texte simple, pour les cartes de la scène 3D
  const ings3d = ings.map((x) => ({
    label: x.label,
    text: x.k === 'pic' ? product : x.html.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'"),
    image: x.k === 'pic' ? L.item?.image : null,
  }))
  const s = section(
    'adcheck',
    '广告熬制锅',
    `把你在国内用的广告丢进锅里（图片或文案），刘看山用${place}买家的声音和当地规则，把它熬成一版能在${place}发的广告。什么都不放也能熬。`,
    `<div class="cd-room${'WebGL2RenderingContext' in window ? ' is-3d' : ''}">
      <div class="cd-cam" aria-hidden="true"><div class="cd-world"><div class="cd-floor"></div><div class="cd-wall-side is-l"></div><div class="cd-wall-side is-r"></div></div></div>
      <div class="cd-spot" aria-hidden="true"></div>
      <div class="cd-3d"></div>
      <div class="cd-pot"></div>
      <ul class="cd-ings" aria-label="下锅的材料">${ings
        .map((x, i) => `<li class="cd-ing is-${x.k}" style="--i:${i}"><small>${x.label}</small>${x.html}</li>`)
        .join('')}</ul>
      <div class="cd-hud">
        <p class="cd-say" role="status">材料都备好了</p>
        <div class="cd-mine" aria-label="你的原版广告（选填）">
          <p class="cd-mine-h"><b>你在国内用的广告</b><span>选填 · 放图片、贴文案都行，不放也能熬</span></p>
          <div class="cd-drop" tabindex="0" role="button" aria-label="放入原版广告图片">
            <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" multiple hidden />
            <span class="cd-drop-ic" aria-hidden="true"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="4.5" width="17" height="15" rx="3"/><circle cx="9" cy="10" r="1.8"/><path d="m4.5 17.5 5-4.5 3.5 3 2.5-2 4 3.5"/></svg></span>
            <small>放入广告图</small>
          </div>
          <ul class="cd-thumbs" aria-label="已放入的广告图"></ul>
          <label class="cd-copy"><small>广告文案</small><textarea rows="2" maxlength="2000" placeholder="把天猫、抖音、小红书上的广告文案贴进来"></textarea></label>
        </div>
        <details class="cd-info"><summary>＋ 补充商品信息（选填）：售价、容量、活动日期…… 新广告会用上，不会编造</summary><textarea rows="2" maxlength="1000" placeholder="售价、原价、容量、活动截止日期、欧盟负责人……"></textarea></details>
        <p class="ad-err" role="alert"></p>
        <button class="tl-go cd-go" type="button"><i class="cd-go-fire" aria-hidden="true"><b></b><b></b><b></b></i><span>开始熬制</span><em class="cd-go-sub">用你已有的资料</em></button>
      </div>
    </div>
    <div class="tl-result ad-result" hidden></div>`,
  )
  s.classList.add('cd-sec')
  const room = s.querySelector<HTMLElement>('.cd-room')!
  let pot: Cauldron | null = null
  // la marmite démarre quand la page est affichée la première fois
  const potHost = s.querySelector<HTMLElement>('.cd-pot')!
  // d'abord la vraie 3D (WebGL) ; si le navigateur ne sait pas, la marmite dessinée et les cartes en HTML
  let pot3d: Cauldron3D | null = null
  const start = () => {
    if (pot || pot3d || !s.offsetParent) return
    pot3d = mountCauldron3D(s.querySelector<HTMLElement>('.cd-3d')!, L.item?.image ? ings3d.filter((x) => x.label !== '你的商品') : ings3d)
    if (pot3d) room.classList.add('is-3d')
    else {
      room.classList.remove('is-3d')
      pot = mountCauldron(potHost)
    }
  }
  new MutationObserver(start).observe(s, { attributes: true, attributeFilter: ['class', 'hidden', 'style'] })
  new ResizeObserver(start).observe(s)
  // la caméra suit un peu le curseur (comme le jeu des portes)
  room.addEventListener('pointermove', (e) => {
    const r = room.getBoundingClientRect()
    room.style.setProperty('--mx', (((e.clientX - r.left) / r.width) * 2 - 1).toFixed(3))
    room.style.setProperty('--my', (((e.clientY - r.top) / r.height) * 2 - 1).toFixed(3))
  })
  room.addEventListener('pointerleave', () => {
    room.style.setProperty('--mx', '0')
    room.style.setProperty('--my', '0')
  })
  const say = s.querySelector<HTMLElement>('.cd-say')!
  const err = s.querySelector<HTMLElement>('.ad-err')!
  const go = s.querySelector<HTMLButtonElement>('.cd-go')!
  const out = s.querySelector<HTMLElement>('.ad-result')!

  /* ---------- la pub d'origine de l'entreprise (demande de Flo) : jusqu'à 4 images + son texte ---------- */
  const MAX_ADS = 4
  const mine: string[] = []
  const drop = s.querySelector<HTMLElement>('.cd-drop')!
  const fileIn = drop.querySelector<HTMLInputElement>('input')!
  const thumbs = s.querySelector<HTMLElement>('.cd-thumbs')!
  const copyIn = s.querySelector<HTMLTextAreaElement>('.cd-copy textarea')!
  const goTxt = s.querySelector<HTMLElement>('.cd-go span')!
  const goSub = s.querySelector<HTMLElement>('.cd-go-sub')!
  /** le bouton dit ce qui va partir dans la marmite */
  const paintGo = () => {
    const n = mine.length
    const hasCopy = !!copyIn.value.trim()
    s.querySelector('.cd-room')!.classList.toggle('has-mine', n > 0 || hasCopy)
    if (go.dataset.done) return
    goTxt.textContent = n || hasCopy ? `熬成${L.place}版` : '开始熬制'
    goSub.textContent = n || hasCopy ? [n ? `${n} 张原版图` : '', hasCopy ? '原版文案' : ''].filter(Boolean).join(' + ') + ' 下锅' : '用你已有的资料'
    drop.hidden = n >= MAX_ADS
  }
  const drawThumbs = () => {
    delete go.dataset.done
    thumbs.innerHTML = mine
      .map((u, i) => `<li style="--i:${i}"><img src="${u}" alt="原版广告图 ${i + 1}" draggable="false" /><button type="button" data-rm="${i}" aria-label="拿掉这张">×</button></li>`)
      .join('')
    paintGo()
  }
  const addFiles = async (files: Iterable<File>) => {
    err.textContent = ''
    for (const file of files) {
      if (!file.type.startsWith('image/')) continue
      if (mine.length >= MAX_ADS) {
        err.textContent = `最多放 ${MAX_ADS} 张图`
        break
      }
      try {
        mine.push(await shrink(file))
      } catch {
        err.textContent = '这张图读不了，换一张试试'
      }
    }
    drawThumbs()
  }
  drop.addEventListener('click', () => fileIn.click())
  drop.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      fileIn.click()
    }
  })
  fileIn.addEventListener('change', () => {
    void addFiles([...(fileIn.files ?? [])])
    fileIn.value = ''
  })
  thumbs.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-rm]')
    if (!b) return
    mine.splice(Number(b.dataset.rm), 1)
    drawThumbs()
  })
  const card = s.querySelector<HTMLElement>('.cd-mine')!
  card.addEventListener('dragover', (e) => {
    e.preventDefault()
    card.classList.add('is-over')
  })
  card.addEventListener('dragleave', () => card.classList.remove('is-over'))
  card.addEventListener('drop', (e) => {
    e.preventDefault()
    card.classList.remove('is-over')
    void addFiles([...(e.dataTransfer?.files ?? [])])
  })
  // coller une image (capture d'écran de l'affiche) pendant que la marmite est à l'écran
  s.addEventListener('paste', (e) => {
    const files = [...(e.clipboardData?.files ?? [])].filter((x) => x.type.startsWith('image/'))
    if (!files.length) return
    e.preventDefault()
    void addFiles(files)
  })
  copyIn.addEventListener('input', () => {
    delete go.dataset.done
    paintGo()
  })

  /** les images déposées volent dans la marmite (en plus des ingrédients) */
  const throwMine = () =>
    new Promise<void>((done) => {
      const els = [...thumbs.querySelectorAll<HTMLElement>('li')]
      if (!els.length || matchMedia('(prefers-reduced-motion: reduce)').matches) return done()
      const target = (pot3d ? s.querySelector<HTMLElement>('.cd-3d')! : potHost).getBoundingClientRect()
      const mx = target.left + target.width / 2
      const my = target.top + target.height * 0.45
      let left = els.length
      els.forEach((el, i) => {
        const r = el.getBoundingClientRect()
        const ghost = el.cloneNode(true) as HTMLElement
        ghost.classList.add('cd-ghost', 'cd-ghost-pic')
        Object.assign(ghost.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` })
        document.body.append(ghost)
        el.classList.add('is-thrown')
        const dx = mx - (r.left + r.width / 2)
        const dy = my - (r.top + r.height / 2)
        ghost
          .animate(
            [
              { transform: 'translate(0, 0) scale(1) rotate(0deg)', opacity: 1 },
              { transform: `translate(${dx * 0.5}px, ${dy * 0.5 - 140}px) scale(0.8) rotate(${i % 2 ? 18 : -18}deg)`, opacity: 1, offset: 0.55 },
              { transform: `translate(${dx}px, ${dy}px) scale(0.12) rotate(${i % 2 ? 50 : -50}deg)`, opacity: 0.15 },
            ],
            { duration: 900, delay: 150 + i * 180, easing: 'cubic-bezier(.45,.05,.55,.95)', fill: 'both' },
          )
          .finished.then(() => {
            ghost.remove()
            klack(i + 2)
            if (--left === 0) done()
          })
      })
    })

  /** la photo du produit, en image (pour que le serveur la lise) ; sans elle on envoie seulement le texte */
  const picture = async (): Promise<string[]> => {
    if (!L.item?.image) return []
    try {
      const b = await fetch(L.item.image, { signal: AbortSignal.timeout(8000) }).then((r) => (r.ok ? r.blob() : Promise.reject()))
      if (!b.type.startsWith('image/')) return []
      return [await shrink(new File([b], 'item', { type: b.type }))]
    } catch {
      return []
    }
  }
  const known = [product !== c.company ? `${c.company}：${product}` : product, about].filter(Boolean).join('\n')

  let stepTimer = 0
  const waitSteps = () => {
    let i = 0
    say.textContent = `${STEPS[0]}…`
    clearInterval(stepTimer)
    stepTimer = window.setInterval(() => {
      if (i >= STEPS.length - 1) return clearInterval(stepTimer)
      say.textContent = `${STEPS[++i]}…`
    }, 8000)
  }

  /** les ingrédients s'envolent et tombent dans la marmite, l'un après l'autre */
  const throwIn = () =>
    new Promise<void>((done) => {
      if (pot3d) return void pot3d.cook().then(done)
      const els = [...s.querySelectorAll<HTMLElement>('.cd-ing')].filter((el) => el.offsetParent)
      if (!pot || !els.length || matchMedia('(prefers-reduced-motion: reduce)').matches) return done()
      const m = pot.mouth()
      let left = els.length
      els.forEach((el, i) => {
        const r = el.getBoundingClientRect()
        const ghost = el.cloneNode(true) as HTMLElement
        ghost.classList.add('cd-ghost')
        Object.assign(ghost.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` })
        document.body.append(ghost)
        const dx = m.x - (r.left + r.width / 2)
        const dy = m.y - (r.top + r.height / 2)
        const up = Math.min(160, Math.abs(dx) * 0.3 + 70)
        el.classList.add('is-thrown')
        ghost
          .animate(
            [
              { transform: 'translate(0, 0) scale(1) rotate(0deg)', opacity: 1 },
              { transform: `translate(${dx * 0.55}px, ${dy * 0.55 - up}px) scale(0.7) rotate(${dx > 0 ? 14 : -14}deg)`, opacity: 1, offset: 0.55 },
              { transform: `translate(${dx}px, ${dy}px) scale(0.1) rotate(${dx > 0 ? 40 : -40}deg)`, opacity: 0.2 },
            ],
            { duration: 950, delay: i * 200, easing: 'cubic-bezier(.45,.05,.55,.95)', fill: 'both' },
          )
          .finished.then(() => {
            ghost.remove()
            pot?.splash()
            klack(i)
            if (--left === 0) done()
          })
      })
    })
  const back = () => {
    pot3d?.restore()
    s.querySelectorAll('.cd-ing.is-thrown, .cd-thumbs li.is-thrown').forEach((el) => el.classList.remove('is-thrown'))
  }
  const mode = (m: 'idle' | 'mix' | 'boom') => (pot3d ?? pot)?.mode(m)

  go.addEventListener('click', async () => {
    const job = jobOf(c)
    // ce que l'entreprise a tapé elle-même (prix, contenance, date de fin de promo…) : ça remplit les cases 【待填】
    const info = s.querySelector<HTMLTextAreaElement>('.cd-info textarea')!.value.trim().slice(0, 1000)
    err.textContent = ''
    go.disabled = true
    out.hidden = true
    room.classList.add('is-cooking')
    say.textContent = '材料下锅…'
    // la pub d'origine de l'entreprise passe avant ce que le site sait déjà : ses images, sinon la photo du produit ;
    // son texte, sinon le nom du produit et la présentation
    const copy = copyIn.value.trim().slice(0, 2000)
    const text = copy || known
    const [, , sent] = await Promise.all([throwIn(), throwMine(), mine.length ? Promise.resolve([...mine]) : picture()])
    mode('mix')
    if (!job) {
      await new Promise((ok) => setTimeout(ok, 1400))
      mode('idle')
      go.disabled = false
      room.classList.remove('is-cooking')
      back()
      say.textContent = '材料都备好了'
      out.hidden = false
      out.innerHTML = `<p class="tl-soft">这节课是示例内容，没有接入分析引擎。生成你自己的课程后，就能熬出你的广告。</p>`
      return
    }
    waitSteps()
    let a: AdAnswer | null = null
    let msg = ''
    try {
      const r = await fetch(`/api/tools/${encodeURIComponent(job)}/adcheck`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ text: text || undefined, images: sent.length ? sent : undefined, info: info || undefined }),
        signal: AbortSignal.timeout(90000),
      })
      if (r.ok) a = (await r.json()) as AdAnswer
      else {
        const j = (await r.json().catch(() => null)) as { error?: string; locked?: string } | null
        msg = j?.locked === 'jury' ? 'jury' : r.status === 429 ? '刘看山刚才查得太多了，过几分钟再试试。' : '暂时连不上分析引擎，稍后再试。'
      }
    } catch {
      msg = '等太久了，暂时连不上分析引擎，稍后再试。'
    }
    clearInterval(stepTimer)
    go.disabled = false
    room.classList.remove('is-cooking')
    back()
    out.hidden = false
    if (!a) {
      mode('idle')
      say.textContent = '这锅没熬成'
      ;(pot3d ? s.querySelector<HTMLElement>('.cd-3d')! : potHost).animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-6px)' }, { transform: 'translateX(6px)' }, { transform: 'translateX(0)' }], { duration: 360, iterations: 2 })
      if (msg === 'jury') out.innerHTML = liteNote('熬广告要用当地真实评价和官方规则，是评委版功能。')
      else out.innerHTML = `<p class="tl-soft">${esc(msg)}</p>`
      return
    }
    mode('boom')
    say.textContent = '出锅啦！'
    // on voit d'abord l'éclair dans la marmite, puis la pub sort
    await new Promise((ok) => setTimeout(ok, 750))
    render(a, sent, text, mine.length > 0 || !!copy)
    go.dataset.done = '1'
    goTxt.textContent = '再熬一锅'
    goSub.textContent = '换一版广告也可以'
    window.setTimeout(() => (say.textContent = '往下看，你的新广告在这里'), 2600)
  })

  function risksList(list: AdRisk[], showWhere: boolean) {
    if (!list.length) return '<p class="ad-none">这张没发现明显问题。</p>'
    const rank = { high: 0, medium: 1, low: 2 }
    return `<ul class="tl-risks">${[...list]
      .sort((x, y) => rank[x.severity] - rank[y.severity])
      .map(
        (r) =>
          `<li class="is-${r.severity === 'high' ? 'high' : 'mid'}"><em>${SEV[r.severity] ?? '注意'}</em><b>${r.quote ? `「${esc(r.quote)}」· ` : ''}${esc(r.type)}</b>${showWhere && r.where ? `<span class="ad-where">位置：${esc(r.where)}</span>` : ''}<span>${esc(r.why)}</span>${r.fix ? `<span class="tl-fix">怎么改：${esc(r.fix)}</span>` : ''}${proofs(r.evidence, 2)}</li>`,
      )
      .join('')}</ul>`
  }

  function render(a: AdAnswer, sent: string[], t: string, own: boolean) {
    const st = STAMP[a.verdict] ?? STAMP.recheck
    const n = a.images.reduce((k, im) => k + im.risks.length, 0) + (a.text?.risks.length ?? 0)
    const high = a.images.reduce((k, im) => k + im.risks.filter((r) => r.severity === 'high').length, 0) + (a.text?.risks.filter((r) => r.severity === 'high').length ?? 0)
    const imgs = [...a.images].sort((x, y) => x.index - y.index)
    const first = imgs.find((im) => sent[im.index])
    const loc = a.localized
    // demande de Flo : l'affiche « {place}版 » montre directement l'image retouchée (plus besoin de cliquer 一键改图)
    const autoFix = !!(own && first && a.imageEdit && first.edit?.instruction && sent[first.index])
    // la photo de l'affiche : l'image lue par le serveur, sinon la photo du produit déjà connue
    const pic = first ? sent[first.index] : (c.lesson.item?.image ?? null)
    const poster =
      pic || loc
        ? `<div class="ad-new">
            <p class="ad-new-h">出锅啦 · 你的${place}新广告</p>
            <div class="ad-vs${own ? ' is-own' : ''}">
            ${
              own
                ? `<figure class="ad-orig">
                    ${pic && first ? `<img src="${esc(pic)}" alt="原版广告" />` : ''}
                    ${t ? `<p>${esc(t.length > 140 ? t.slice(0, 140) + '…' : t)}</p>` : ''}
                    <figcaption>原版 · 国内</figcaption>
                  </figure>
                  <span class="ad-vs-arrow" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg></span>`
                : ''
            }
            <figure class="ad-poster${pic ? '' : ' is-text'}">
              ${pic ? `<div class="ad-poster-media"><img class="ad-poster-pic"${first ? ` data-i="${first.index}"` : ''} src="${esc(pic)}" alt="你的广告" /><div class="ad-poster-wait" hidden><span class="tl-spin" aria-hidden="true"></span><p>正在生成${place}版图片…</p><small>大约 30 到 60 秒</small></div></div>` : ''}
              ${loc ? `<figcaption><b>${esc(loc.after)}</b>${loc.afterZh && loc.afterZh !== loc.after ? `<small>${esc(loc.afterZh)}</small>` : ''}</figcaption>` : ''}
              ${own ? `<span class="ad-poster-tag">${place}版</span>` : ''}
            </figure>
            </div>
            <p class="ad-new-note">${autoFix ? `图片正在自动改成${place}版；下面是每一处要改的地方和原因。` : first && first.edit ? '下面有每张图要改的地方，可以一键改图。' : '下面是每一处要改的地方和原因。'}</p>
          </div>`
        : ''
    const pn = a.panel
    const panel = pn?.critics.length
      ? `<article class="ad-panel">
          <h3>三位当地评审</h3>
          <p class="ad-pn-note">人物由 AI 扮演，观点依据下方真实来源</p>
          <ul>${pn.critics
            .map(
              (x) => `<li class="is-${x.role}">
                <p class="ad-pn-who"><b>${esc(x.roleZh)}</b><span>${esc(x.name)} · ${esc(x.who)}</span></p>
                ${x.says ? `<p class="ad-pn-take"><q>${esc(x.says)}</q></p>` : ''}
                ${x.fix ? `<p class="tl-fix">怎么改：${esc(x.fix)}</p>` : ''}
                ${x.evidence ? proofs([x.evidence], 1) : ''}
              </li>`,
            )
            .join('')}</ul>
        </article>`
      : ''
    // à compléter par l'entreprise avant de publier (pas de bouton pour refaire), et ce qui vient de la fiche produit
    const fl = a.filled
    const blanks = fl?.blanks.length ? `<div class="ad-blanks"><b>发布前请补上：</b><ul>${fl.blanks.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>` : ''
    const added = fl?.added.length ? `<div class="ad-added"><b>已从商品资料补充：</b><ul>${fl.added.map((x) => `<li><span>${esc(x.what)}</span>${x.fact ? `<small>${esc(x.fact)}</small>` : ''}</li>`).join('')}</ul></div>` : ''
    out.innerHTML = `
      ${poster}
      ${blanks}
      ${added}
      ${panel}
      <div class="tl-score ${st.cls}"><span>检查结论</span><b class="tl-stamp">${st.t}</b><span>${n ? `${n} 处问题${high ? `，其中 ${high} 处高风险` : ''}。` : ''}${st.say}</span></div>
      ${imgs
        .map((im) => {
          const src = sent[im.index]
          const rep = im.edit?.replacements ?? []
          return `<article class="ad-img" data-i="${im.index}">
            <div class="ad-img-side">
              ${src ? `<img class="ad-img-pic" src="${src}" alt="广告图 ${im.index + 1}" />` : ''}
              ${a.imageEdit && im.edit && src ? `<button type="button" class="ad-fix-btn">一键改图</button>` : im.edit && src ? `<button type="button" class="ad-fix-btn" disabled title="即将开放">一键改图 · 即将开放</button>` : ''}
            </div>
            <div class="ad-img-main">
              <h3>第 ${im.index + 1} 张</h3>
              ${im.description ? `<p class="ad-desc">${esc(im.description)}</p>` : ''}
              ${im.readText ? `<details class="ad-read"><summary>图上的文字</summary><p>${esc(im.readText)}</p></details>` : ''}
              ${risksList(im.risks, true)}
              ${rep.length ? `<table class="ad-rep"><thead><tr><th>原文</th><th>改成</th></tr></thead><tbody>${rep.map((r) => `<tr><td>${esc(r.from)}</td><td>${esc(r.to)}</td></tr>`).join('')}</tbody></table>` : ''}
              <div class="ad-after" hidden></div>
            </div>
          </article>`
        })
        .join('')}
      ${
        a.text?.checked && t
          ? `<article class="ad-txt"><h3>广告文案</h3>
              <p class="tl-marked">${markQuotes(t, a.text.risks)}</p>
              ${risksList(a.text.risks as AdRisk[], false)}
              ${a.text.toneTips?.length ? `<div class="tl-tips"><small>语气建议</small><ul>${a.text.toneTips.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>` : ''}
            </article>`
          : ''
      }
      ${
        a.localized
          ? `<article class="ad-loc"><h3>${place}版本${a.localized.lang ? `（${esc(LANG[a.localized.lang] ?? a.localized.lang)}）` : ''}</h3>
              <div class="tl-better"><p class="tl-after">${esc(a.localized.after)}</p>${a.localized.afterZh && a.localized.afterZh !== a.localized.after ? `<p class="tl-after-zh">${esc(a.localized.afterZh)}</p>` : ''}<button type="button" class="tl-copy">复制</button></div>
              ${a.localized.changes.length ? `<ol class="tl-changes">${a.localized.changes.map((x) => `<li><b>${esc(x.what)}</b><span>${esc(x.why)}</span>${proofs(x.evidence)}</li>`).join('')}</ol>` : ''}
            </article>`
          : ''
      }
      ${sourceLine(a.source)}`
    out.querySelector<HTMLButtonElement>('.ad-loc .tl-copy')?.addEventListener('click', (e) => {
      void navigator.clipboard?.writeText(a.localized!.after)
      ;(e.currentTarget as HTMLButtonElement).textContent = '已复制'
    })
    out.querySelectorAll<HTMLElement>('.ad-img').forEach((card) => {
      const btn = card.querySelector<HTMLButtonElement>('.ad-fix-btn:not([disabled])')
      const im = imgs.find((x) => x.index === Number(card.dataset.i))
      if (!btn || !im?.edit) return
      btn.addEventListener('click', () => void fixImage(card, btn, sent[im.index], im.edit!.instruction))
    })
    if (autoFix) {
      const card = out.querySelector<HTMLElement>(`.ad-img[data-i="${first!.index}"]`)
      const btn = card?.querySelector<HTMLButtonElement>('.ad-fix-btn')
      if (card && btn) void fixImage(card, btn, sent[first!.index], first!.edit!.instruction)
    }
    ;(out.querySelector('.ad-new') ?? out).scrollIntoView({ behavior: 'smooth', block: 'start' })
    klack(0)
  }

  async function fixImage(card: HTMLElement, btn: HTMLButtonElement, image: string, instruction: string) {
    const job = jobOf(c)
    if (!job) return
    const box = card.querySelector<HTMLElement>('.ad-after')!
    box.hidden = false
    box.innerHTML = `<div class="tl-wait"><span class="tl-spin" aria-hidden="true"></span><p>正在改图，大约 30 到 60 秒…</p></div>`
    btn.disabled = true
    const pic = out.querySelector<HTMLImageElement>(`.ad-poster-pic[data-i="${card.dataset.i}"]`)
    const wait = pic?.parentElement?.querySelector<HTMLElement>('.ad-poster-wait')
    if (wait) wait.hidden = false
    pic?.classList.add('is-fixing')
    try {
      const r = await fetch(`/api/tools/${encodeURIComponent(job)}/adcheck/edit`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ image, instruction }),
        signal: AbortSignal.timeout(120000),
      })
      if (!r.ok) throw new Error(String(r.status))
      const { image: after } = (await r.json()) as { image: string }
      if (pic) pic.src = after
      box.innerHTML = `<div class="ad-ba"><figure><img src="${image}" alt="修改前" /><figcaption>修改前</figcaption></figure><figure><img src="${after}" alt="修改后" /><figcaption>修改后</figcaption></figure></div><a class="ad-dl" href="${after}" download="ad-fixed.png">下载改好的图</a>`
    } catch (e) {
      box.innerHTML = `<p class="tl-soft">${String(e).includes('503') ? '改图服务还没开通，先按上面的表格手动改。' : '这次没改成，稍后再试。'}</p>`
      btn.disabled = false
    } finally {
      if (wait) wait.hidden = true
      pic?.classList.remove('is-fixing')
    }
  }

  return s
}
