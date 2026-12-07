// Page « Profil de l'entreprise » (étape 4 du parcours).
// On y arrive depuis l'accueil, avec un lien (le site est alors pré-rempli) ou sans site.
// Formulaire : logo, nom (obligatoire), site, pays ; documents en tout format ; puis « Analyser et continuer ».

import './sync'
import './home.css'
import './profile.css'
import { addProducts, createCompany, normalizeUrl, startAnalysis, updateCompany, uploadDocument, uploadImage } from './analyze'
import { loadDraft, readLogo, saveDraft, PICK_MAX } from './journey'
import { ICON, mountDropzone } from './files'
import { mountCityPicker } from './city'
import { CURIOUS, mountMascot } from './mascot'
import { t, type TextKey } from './i18n'
import { typeOut } from './typewriter'
import { LOGO } from './logo'
import { requireZhihu, zhihuReturn } from './zhihu'
import { aboutFromPick, clearPick, loadPick } from './idea-pick'
// version française pour l'équipe (développement seulement)
if (import.meta.env.DEV) void import('./devlang')

const app = document.querySelector<HTMLDivElement>('#app')
if (!app) throw new Error('#app introuvable')

// sans site : le compte Zhihu est relié à l'ouverture du formulaire, avant d'y entrer l'entreprise et ses produits
// (refusé sur Zhihu : on continue sans ; la carte le redemandera avant le cours)
if (zhihuReturn() !== 'error' && !(await requireZhihu())) throw new Error('connexion Zhihu')


const svg = (body: string, size = 20) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`

const I = {
  checkSmall: svg('<path d="m5 12 5 5 9-10"/>', 18),
  imageAdd: svg('<rect x="3" y="5" width="14" height="14" rx="2"/><circle cx="8" cy="10" r="1.6"/><path d="m17 15-3.5-3.5L6 19M19 3v6M16 6h6"/>', 34),
  pin: svg('<path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21Z"/><circle cx="12" cy="9.5" r="2.5"/>', 18),
  chevron: svg('<path d="m6 9 6 6 6-6"/>', 18),
  doc: svg('<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Z"/><path d="M14 3v5h5M8 13h8M8 17h6"/>', 26),
  cloud: svg('<path d="M7 18a5 5 0 1 1 1.2-9.86A6 6 0 0 1 19.5 10 4 4 0 0 1 18 18"/><path d="M12 12v8M9 15l3-3 3 3"/>', 40),
  sparkle: svg('<path d="M12 3c.6 4.2 2.8 6.4 7 7-4.2.6-6.4 2.8-7 7-.6-4.2-2.8-6.4-7-7 4.2-.6 6.4-2.8 7-7Z"/>', 22),
  arrow: svg('<path d="M5 12h14M13 6l6 6-6 6"/>', 20),
  back: svg('<path d="M19 12H5M11 6l-6 6 6 6"/>', 18),
  pen: svg('<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5Z"/>', 24),
  translate: svg('<path d="M4 5h9M8.5 3v2M6 5c.6 3.2 2.6 5.6 5.5 7"/><path d="M11 5c-.8 3.6-3.1 6.4-6.5 8"/><path d="m13 21 4-9 4 9M14.4 18h5.2"/>', 16),
}

const CATEGORIES: { key: TextKey; kind: keyof typeof ICON; accept: string }[] = [
  { key: 'cat.deck', kind: 'pdf', accept: '.pdf,.ppt,.pptx,.key,.odp' },
  { key: 'cat.catalog', kind: 'doc', accept: '.pdf,.doc,.docx,.xls,.xlsx,.csv,.jpg,.jpeg,.png,.webp' },
  { key: 'cat.brochure', kind: 'slides', accept: '.pdf,.jpg,.jpeg,.png,.webp,.mp4,.mov' },
  { key: 'cat.report', kind: 'sheet', accept: '.pdf,.doc,.docx,.xls,.xlsx,.csv,.ppt,.pptx' },
  { key: 'cat.other', kind: 'archive', accept: '' },
]

const layer = (name: string, extra = '') =>
  `<img class="layer layer-${name} ${extra}" src="/scenery/${name}.webp" alt="" draggable="false" decoding="async" />`

app.innerHTML = `
  <div class="page profile">
    <div class="sky" aria-hidden="true"></div>
    <div class="scenery" aria-hidden="true">
      ${layer('far')}
      <div class="drift drift-back">${layer('mist')}</div>
      ${layer('hills', 'p-hills')}
      ${layer('summit', 'p-summit')}
      <div class="drift drift-front">${layer('mist')}</div>
      ${layer('paper-tl')}
    </div>
    <div class="sway" aria-hidden="true">${layer('pine')}</div>

    <header class="p-head reveal" style="--d:0">
      <a class="brand" href="/" data-home>
        ${LOGO}
      </a>
      <span class="p-head-space"></span>
    </header>

    <div class="mascot">
      <p class="bubble" data-t="profile.bubble" aria-hidden="true"></p>
      <img class="question" src="/pet-curious/question.webp" alt="" draggable="false" />
    </div>

    <main class="p-main">
      <div class="p-intro reveal" style="--d:2">
        <h1><span data-t="profile.title"></span></h1>
        <p data-t="profile.sub"></p>
      </div>

      <div class="p-grid">
        <!-- colonne de gauche réservée au personnage (posé sur le sommet, en bas de la page) -->
        <div class="p-guide" aria-hidden="true"></div>

        <form class="p-form" novalidate>
          <section class="card card-identity reveal" style="--d:4">
            <p class="p-step"><i>1</i>基本信息</p>
            <div class="field field-logo">
              <span class="label" data-t="profile.logo"></span>
              <label class="logo-drop" tabindex="0">
                <input class="sr-only" type="file" accept="image/png,image/jpeg,image/svg+xml,image/webp,.png,.jpg,.jpeg,.svg,.webp" data-logo tabindex="-1" />
                <span class="logo-empty">
                  <span class="logo-icon">${I.imageAdd}</span>
                  <b data-t="profile.logoAdd"></b>
                  <small data-t="profile.logoHint"></small>
                </span>
                <img class="logo-preview" alt="" hidden />
                <span class="logo-change" data-t="profile.logoChange" hidden></span>
              </label>
              <small class="field-error" data-error="logo"></small>
            </div>

            <div class="fields">
              <label class="field field-name">
                <span class="label"><span data-t="profile.name"></span> <i class="req">*</i></span>
                <input class="input" name="name" type="text" autocomplete="organization" required data-t-placeholder="profile.namePh" />
                <small class="field-error" data-error="name"></small>
              </label>
              <div class="field field-city">
                <span class="label"><span data-t="profile.country"></span> <i class="req">*</i></span>
                <div data-city></div>
                <small class="field-error" data-error="city"></small>
              </div>
            </div>
          </section>

          <section class="card card-goods reveal" style="--d:5">
            <div class="docs-head">
              <span class="docs-icon">${svg('<path d="M21 8 12 3 3 8v8l9 5 9-5V8Z"/><path d="m3 8 9 5 9-5M12 13v8"/>', 20)}</span>
              <div>
                <h2><i class="p-num">2</i>你的商品 <small>或在 3 里写介绍</small></h2>
                <p>${PICK_MAX > 1 ? `加照片和名称就好，价格可以不填（最多 ${PICK_MAX} 件）。` : "加一张照片和名称就好，价格可以不填。"}</p>
              </div>
            </div>
            <div class="goods"></div>
            <button type="button" class="goods-add">＋ 添加商品</button>
          </section>

          <section class="card card-about field reveal" style="--d:5">
            <div class="docs-head">
              <span class="docs-icon">${I.pen}</span>
              <div>
                <h2><i class="p-num">3</i><span data-t="profile.about"></span> <small>可选</small></h2>
                <p data-t="profile.aboutLead"></p>
              </div>
            </div>
            <textarea class="input about-text" name="about" data-t-placeholder="profile.aboutPh"></textarea>
            <small class="field-error" data-error="about"></small>
            <div class="about-chips">
              ${(['chip.product', 'chip.price', 'chip.sales', 'chip.clients', 'chip.goal'] as TextKey[]).map((k) => `<button type="button" class="about-chip" data-chip="${k}">+ <span data-t="${k}"></span></button>`).join('')}
            </div>
          </section>

          <section class="card card-docs reveal" style="--d:6">
            <div class="docs-head">
              <span class="docs-icon">${I.doc}</span>
              <div>
                <h2><i class="p-num">4</i><span data-t="profile.docs"></span> <small>可选</small></h2>
                <p data-t="profile.docsLead"></p>
              </div>
            </div>

            <button type="button" class="docs-open">＋ 上传资料（PDF、PPT、表格…）</button>
            <div class="docs-drop" tabindex="0" role="button">
              <span class="docs-cloud">${I.cloud}</span>
              <b data-t="profile.drop"></b>
              <span class="docs-browse"><span data-t="profile.browsePre"></span> <button type="button" class="link-btn" data-browse data-t="profile.browse"></button></span>
              <small data-t="profile.dropHint"></small>
              <span class="cats">
                ${CATEGORIES.map((c) => `<button type="button" class="cat cat-${c.kind}" data-accept="${c.accept}"><span class="cat-icon">${ICON[c.kind]}</span><span data-t="${c.key}"></span></button>`).join('')}
              </span>
            </div>

            <div class="file-head">
              <span class="file-count"></span>
              <button type="button" class="link-btn" data-clear data-t="import.clear"></button>
            </div>
            <ul class="file-list"></ul>
          </section>

          <div class="p-actions reveal" style="--d:8">
            <a class="btn btn-outline" href="/" data-home>${I.back}<span data-t="profile.back"></span></a>
            <button class="btn btn-primary btn-go" type="submit"><span data-t="profile.submit"></span>${I.arrow}</button>
          </div>
        </form>

        <aside class="card p-examples reveal" style="--d:7">
          <h2>${I.sparkle}<span data-t="profile.examples"></span></h2>
          <ul>
            ${(['ex.1', 'ex.2', 'ex.3', 'ex.4', 'ex.5', 'ex.6'] as TextKey[]).map((k) => `<li>${I.checkSmall}<span data-t="${k}"></span></li>`).join('')}
          </ul>
          <div class="ex-art" aria-hidden="true">
            <span class="sheet s1"></span><span class="sheet s2"><i></i><i></i><i></i></span><span class="sheet s3"><b></b><b></b><b></b><b></b></span>
          </div>
        </aside>
      </div>
    </main>
  </div>
`

/* ---------- textes ---------- */

function applyTexts() {
  document.title = t('profile.meta')
  app!.querySelectorAll<HTMLElement>('[data-t]').forEach((el) => {
    el.textContent = t(el.dataset.t as TextKey)
  })
  app!.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('[data-t-placeholder]').forEach((el) => {
    el.placeholder = t(el.dataset.tPlaceholder as TextKey)
  })
  docs.render()
}

/* ---------- logo ---------- */

const logoInput = app.querySelector<HTMLInputElement>('[data-logo]')!
const logoBox = app.querySelector<HTMLLabelElement>('.logo-drop')!
const logoPreview = app.querySelector<HTMLImageElement>('.logo-preview')!
let logo: File | null = null

const setError = (name: string, key: TextKey | null) => {
  const el = app!.querySelector<HTMLElement>(`[data-error="${name}"]`)!
  el.textContent = key ? t(key) : ''
  if (key) el.dataset.key = key
  else delete el.dataset.key
  const field = el.closest('.field')
  field?.classList.toggle('is-invalid', !!key)
  if (key && field) {
    // le champ tremble de gauche à droite
    field.classList.remove('shake')
    void (field as HTMLElement).offsetWidth
    field.classList.add('shake')
  }
}

const setLogo = (file: File | null) => {
  logo = file
  if (logoPreview.src) URL.revokeObjectURL(logoPreview.src)
  if (file) logoPreview.src = URL.createObjectURL(file)
  logoPreview.hidden = !file
  logoBox.querySelector<HTMLElement>('.logo-change')!.hidden = !file
  logoBox.classList.toggle('has-logo', !!file)
}

logoInput.addEventListener('change', () => setLogo(logoInput.files?.[0] ?? null))
logoBox.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault()
    logoInput.click()
  }
})
logoBox.addEventListener('dragover', (e) => {
  e.preventDefault()
  logoBox.classList.add('is-over')
})
logoBox.addEventListener('dragleave', () => logoBox.classList.remove('is-over'))
logoBox.addEventListener('drop', (e) => {
  e.preventDefault()
  logoBox.classList.remove('is-over')
  const f = Array.from(e.dataTransfer?.files ?? []).find((x) => x.type.startsWith('image/') || /\.(png|jpe?g|svg|webp)$/i.test(x.name))
  if (f) setLogo(f)
})

/* ----------商品 : photo, nom, prix (facultatif) ---------- */

interface Good {
  name: string
  price: string
  /** la photo réduite (data:image/webp…), envoyée au serveur à la validation */
  photo: string | null
}
const goods: Good[] = []
const goodsBox = app.querySelector<HTMLElement>('.goods')!
const goodsAdd = app.querySelector<HTMLButtonElement>('.goods-add')!
const escAttr = (x: string) => x.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)

/** une photo réduite à 640 px (pas plus lourde que nécessaire) */
function shrink(f: File): Promise<string> {
  return new Promise((ok, ko) => {
    const img = new Image()
    img.onload = () => {
      const k = Math.min(1, 640 / Math.max(img.width, img.height))
      const c = document.createElement('canvas')
      c.width = Math.max(1, Math.round(img.width * k))
      c.height = Math.max(1, Math.round(img.height * k))
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
      URL.revokeObjectURL(img.src)
      ok(c.toDataURL('image/webp', 0.85))
    }
    img.onerror = ko
    img.src = URL.createObjectURL(f)
  })
}

function drawGoods() {
  goodsBox.innerHTML = goods
    .map(
      (g, i) => `
      <div class="good" data-i="${i}">
        <label class="good-photo ${g.photo ? 'has-photo' : ''}" title="添加照片">
          <input class="sr-only" type="file" accept="image/*" />
          ${g.photo ? `<img src="${g.photo}" alt="" draggable="false" />` : svg('<rect x="3" y="5" width="18" height="14" rx="3"/><circle cx="9" cy="11" r="2"/><path d="m21 16-5-5-8 8"/>', 18)}
        </label>
        <input class="input good-name" placeholder="商品名称" value="${escAttr(g.name)}" maxlength="60" />
        <input class="input good-price" placeholder="价格" inputmode="decimal" value="${escAttr(g.price)}" maxlength="12" />
        <button type="button" class="good-x" aria-label="删除">×</button>
      </div>`,
    )
    .join('')
  goodsAdd.hidden = goods.length >= PICK_MAX
}
goodsAdd.addEventListener('click', () => {
  goods.push({ name: '', price: '', photo: null })
  drawGoods()
  goodsBox.querySelector<HTMLInputElement>('.good:last-child .good-name')?.focus()
  setError('about', null)
})
goodsBox.addEventListener('input', (e) => {
  const row = (e.target as HTMLElement).closest<HTMLElement>('.good')
  if (!row) return
  const g = goods[Number(row.dataset.i)]
  if ((e.target as HTMLElement).classList.contains('good-name')) g.name = (e.target as HTMLInputElement).value
  if ((e.target as HTMLElement).classList.contains('good-price')) g.price = (e.target as HTMLInputElement).value
})
goodsBox.addEventListener('change', async (e) => {
  const input = e.target as HTMLInputElement
  if (input.type !== 'file') return
  const g = goods[Number(input.closest<HTMLElement>('.good')!.dataset.i)]
  const f = input.files?.[0]
  if (!f) return
  g.photo = await shrink(f).catch(() => null)
  // sans nom, le nom du fichier sert de point de départ
  if (!g.name) g.name = f.name.replace(/\.[a-z0-9]+$/i, '').replace(/[-_]+/g, ' ').slice(0, 40)
  drawGoods()
})
goodsBox.addEventListener('click', (e) => {
  const x = (e.target as HTMLElement).closest('.good-x')
  if (!x) return
  goods.splice(Number(x.closest<HTMLElement>('.good')!.dataset.i), 1)
  drawGoods()
})
goods.push({ name: '', price: '', photo: null })
drawGoods()

/* ---------- documents ---------- */

// téléphone : la zone de dépôt est repliée derrière un bouton (étape facultative)
app.querySelector('.docs-open')!.addEventListener('click', (e) => {
  ;(e.currentTarget as HTMLElement).closest('.card-docs')!.classList.add('is-open')
})

const docsZone = app.querySelector<HTMLDivElement>('.docs-drop')!
const docs = mountDropzone({
  t,
  zone: docsZone,
  list: app.querySelector<HTMLUListElement>('.file-list')!,
  count: app.querySelector<HTMLElement>('.file-count')!,
  clear: app.querySelector<HTMLButtonElement>('[data-clear]')!,
})
app.querySelector<HTMLButtonElement>('[data-browse]')!.addEventListener('click', () => docs.pick())
app.querySelectorAll<HTMLButtonElement>('.cat').forEach((b) => b.addEventListener('click', () => docs.pick(b.dataset.accept)))

// coller des fichiers n'importe où (sauf dans un champ texte) les ajoute aux documents
document.addEventListener('paste', (e) => {
  const pasted = Array.from(e.clipboardData?.files ?? [])
  if (!pasted.length || (e.target as HTMLElement).closest('input, textarea')) return
  e.preventDefault()
  docs.add(pasted)
})
// lâcher des fichiers ailleurs sur la page les ajoute aussi (au lieu d'ouvrir le fichier)
window.addEventListener('dragover', (e) => e.preventDefault())
window.addEventListener('drop', (e) => {
  e.preventDefault()
  if ((e.target as HTMLElement).closest('.docs-drop, .logo-drop')) return
  docs.add(Array.from(e.dataTransfer?.files ?? []))
})

/* ---------- formulaire ---------- */

const form = app.querySelector<HTMLFormElement>('.p-form')!
const nameInput = form.querySelector<HTMLInputElement>('[name="name"]')!

// lien tapé sur l'accueil (s'il y en a un) : pas de champ ici, mais on l'envoie avec le reste
const fromLanding = normalizeUrl(new URLSearchParams(location.search).get('url') ?? '')

// ville de l'entreprise (Grande Baie)
const city = mountCityPicker(form.querySelector<HTMLDivElement>('[data-city]')!, () => {
  setError('city', null)
  mascot.say(null)
})

// raccourcis de la zone de texte : ajoutent une ligne « Nos prix : » à compléter
const aboutText = form.querySelector<HTMLTextAreaElement>('[name="about"]')!
aboutText.addEventListener('input', () => setError('about', null))
form.querySelectorAll<HTMLButtonElement>('[data-chip]').forEach((b) =>
  b.addEventListener('click', () => {
    const label = t(b.dataset.chip as TextKey) + '：'
    const before = aboutText.value.replace(/\s+$/, '')
    aboutText.value = (before ? before + '\n' : '') + label
    aboutText.focus()
    aboutText.setSelectionRange(aboutText.value.length, aboutText.value.length)
  }),
)

nameInput.addEventListener('input', () => {
  setError('name', null)
  mascot.say(null)
})

form.addEventListener('submit', (e) => {
  e.preventDefault()
  const name = nameInput.value.trim()
  const url = fromLanding
  // un nom fait d'au moins deux lettres ou caractères chinois (pas « 123 » ni « ?? »)
  if (!name || !/[\p{L}].*[\p{L}]|[\u4e00-\u9fa5]/u.test(name)) {
    setError('name', 'profile.nameRequired')
    nameInput.focus()
    // le personnage dit l'erreur dans sa bulle
    mascot.say(t('profile.nameRequired'))
    return
  }
  const cityName = city.value()
  // la ville est obligatoire : le champ tremble et le personnage le dit
  if (!cityName) {
    setError('city', 'profile.cityRequired')
    form.querySelector<HTMLButtonElement>('.city-trigger')?.focus()
    mascot.say(t('profile.cityRequired'))
    return
  }
  const about = aboutText.value.trim()
  const files = [...docs.files]
  // sans site, il faut savoir ce que l'entreprise vend : quelques mots, ou un document
  const filled = goods.filter((g) => g.name.trim())
  if (about.replace(/\s/g, '').length < 12 && !files.length && !filled.length && !previous?.docs?.length) {
    setError('about', 'profile.aboutRequired')
    aboutText.focus()
    mascot.say(t('profile.aboutRequired'))
    return
  }
  mascot.say(null)
  // envoi au serveur quand la route existera (pour l'instant, rien ne part)
  startAnalysis({ kind: 'profile', name, url, city: cityName, about, logo, files }, null)
  // la fiche entreprise est gardée par le serveur, bien rangée (on continue même s'il ne répond pas)
  const docsInfo = files.length ? files.map((f) => ({ name: f.name, size: f.size, type: f.type })) : (previous?.docs ?? [])
  const fiche = { name, website: url ?? previous?.url ?? null, city: cityName, about, documents: docsInfo, confirm: true }
  const saved = (previous?.companyId && !previous.analysisId ? updateCompany(previous.companyId, fiche) : createCompany(fiche)).catch(() => null)
  // le dossier suit la personne sur la page suivante (la carte)
  // une fois la fiche créée : photos et produits, puis les documents eux-mêmes (12 s au plus avant
  // de passer à la carte ; le serveur range tout et analyse le positionnement en arrière-plan)
  const extras = saved.then(async (company) => {
    if (!company) return company
    // le logo aussi est gardé avec la fiche
    if (logo && logo.type !== 'image/svg+xml') {
      const logoUrl = await shrink(logo).then((d) => uploadImage(company.id, d)).catch(() => null)
      if (logoUrl) void updateCompany(company.id, { logoUrl }).catch(() => undefined)
    }
    const items = await Promise.all(
      filled.map(async (g) => {
        const price = Number(g.price.replace(/[^\d.]/g, ''))
        return { name: g.name.trim().slice(0, 60), price: price > 0 ? price : null, currency: price > 0 ? 'CNY' : null, url: null, image: g.photo ? await uploadImage(company.id, g.photo) : null, note: '用户在「完善你的企业资料」里填写的商品' }
      }),
    )
    await Promise.race([
      Promise.all([items.length ? addProducts(company.id, items).catch(() => null) : null, ...files.slice(0, 10).map((f) => uploadDocument(company.id, f))]),
      new Promise((r) => window.setTimeout(r, 12000)),
    ])
    return company
  })
  void Promise.all([readLogo(logo), extras]).then(([logoUrl, company]) => {
    saveDraft({
      companyId: company?.id ?? previous?.companyId ?? null,
      name,
      url: url ?? previous?.url ?? null,
      city: cityName,
      about,
      logo: logoUrl ?? previous?.logo ?? null,
      docs: files.length ? files.map((f) => ({ name: f.name, size: f.size, type: f.type })) : (previous?.docs ?? []),
    })
    if (idea) clearPick()
    location.href = '/map.html'
  })
})

// venu du parcours « 还没有生意？ » (« 用这个做生意 ») : une nouvelle entreprise, pré-remplie avec l'idée choisie
// (produit, besoin vu sur Zhihu) ; on ne reprend pas la fiche d'une autre entreprise gardée sur l'appareil
const idea = new URLSearchParams(location.search).get('from') === 'idea' ? loadPick() : null
// retour depuis la vérification : on remet ce qui avait déjà été rempli
const previous = idea ? null : loadDraft()
if (previous) {
  nameInput.value = previous.name
  aboutText.value = previous.about
}
if (idea) {
  if (idea.product) {
    nameInput.value = `我的${idea.product}小店`
    // la ligne vide proposée par défaut reçoit le produit (pas de deuxième ligne)
    const blank = goods.find((g) => !g.name.trim())
    if (blank) blank.name = idea.product
    else goods.push({ name: idea.product, price: '', photo: null })
    drawGoods()
  }
  aboutText.value = aboutFromPick(idea)
  // « 上一步 » ramène aux opportunités du 商机助手, pas à l'accueil
  app.querySelector<HTMLAnchorElement>('.btn-outline[data-home]')?.setAttribute('href', '/ideas.html')
}

/* ---------- personnage, langue, démarrage ---------- */

const mascot = mountMascot(app.querySelector<HTMLDivElement>('.mascot')!, CURIOUS)

// images : pas de clic droit « enregistrer », pas de glisser-déposer
document.addEventListener('contextmenu', (e) => {
  if ((e.target as HTMLElement).closest('img:not(.logo-preview), .scenery, .mascot')) e.preventDefault()
})

applyTexts()
if (previous?.city) city.set(previous.city)

// ordinateur : tout le contenu est mis à l'échelle de l'écran pour tenir sans défilement
// (dessiné pour 1440 × 900 ; téléphone : pas d'échelle, on défile normalement)
const fit = () => {
  const ui = innerWidth > 760 ? Math.min(1.7, Math.max(0.6, Math.min(innerWidth / 1440, innerHeight / 900))) : 1
  document.documentElement.style.setProperty('--ui', ui.toFixed(3))
}
fit()
window.addEventListener('resize', fit)
requestAnimationFrame(() => document.documentElement.classList.add('is-ready'))
// la bulle du personnage apparaît à 1,2 s (voir profile.css) : il écrit son message à ce moment-là
const welcome = app.querySelector<HTMLElement>('.mascot .bubble')
if (welcome && idea) welcome.textContent = idea.product ? `好主意！我帮你填好了「${idea.product}」。名字随时可以改，选好城市就能继续。` : '说说你想卖什么，选好城市就能继续。'
if (welcome) typeOut(welcome, { delay: 1450 })
window.setTimeout(() => document.documentElement.classList.add('scene-done'), 2200)
