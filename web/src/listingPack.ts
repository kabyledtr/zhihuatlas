// « 上架包 » du 上架文案, fabriqué dans le navigateur (le moteur est gelé, aucun appel en plus) : un .zip avec
//   - 亚马逊/上架表.csv        colonnes au nom des champs du modèle Amazon (item_name, bullet_point1…5…)
//   - 独立站/Shopify导入表.csv  le format d'import produits de Shopify : on le dépose tel quel dans Shopify
//   - TikTok/标题和分镜.txt     titre, description, plan par plan
//   - <plateforme>/文案.txt     le texte à coller, partout
//   - 依据报告.html             chaque phrase → sa source citée, son état ; les soucis des acheteurs couverts
//   - 图片/                    la photo fond blanc (et l'originale si le navigateur peut la lire)
// Les phrases « 不能直接用 » (risque block) ne vont dans AUCUN fichier à publier : elles restent seulement dans le
// rapport, barrées, avec la raison. Une seule source de vérité : les fichiers et le rapport viennent du même kit.

import type { ListingClaim, ListingDraft, ListingKit, ListingPlatform } from '../../shared/types'

/* ---------- .zip sans compression (méthode « store »), noms en UTF-8 ---------- */

const CRC = (() => {
  const t = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    t[n] = c >>> 0
  }
  return t
})()
function crc32(b: Uint8Array) {
  let c = 0xffffffff
  for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

export function zipFiles(files: { name: string; data: Uint8Array | string }[]): Blob {
  const enc = new TextEncoder()
  const parts: Uint8Array[] = []
  const central: Uint8Array[] = []
  let offset = 0
  const date = ((2026 - 1980) << 9) | (1 << 5) | 1
  for (const f of files) {
    const name = enc.encode(f.name)
    const data = typeof f.data === 'string' ? enc.encode(f.data) : f.data
    const crc = crc32(data)
    const head = new DataView(new ArrayBuffer(30))
    head.setUint32(0, 0x04034b50, true)
    head.setUint16(4, 20, true)
    head.setUint16(6, 0x0800, true)
    head.setUint16(12, date, true)
    head.setUint32(14, crc, true)
    head.setUint32(18, data.length, true)
    head.setUint32(22, data.length, true)
    head.setUint16(26, name.length, true)
    parts.push(new Uint8Array(head.buffer), name, data)
    const cen = new DataView(new ArrayBuffer(46))
    cen.setUint32(0, 0x02014b50, true)
    cen.setUint16(4, 20, true)
    cen.setUint16(6, 20, true)
    cen.setUint16(8, 0x0800, true)
    cen.setUint16(14, date, true)
    cen.setUint32(16, crc, true)
    cen.setUint32(20, data.length, true)
    cen.setUint32(24, data.length, true)
    cen.setUint16(28, name.length, true)
    cen.setUint32(42, offset, true)
    central.push(new Uint8Array(cen.buffer), name)
    offset += 30 + name.length + data.length
  }
  const size = central.reduce((s, b) => s + b.length, 0)
  const end = new DataView(new ArrayBuffer(22))
  end.setUint32(0, 0x06054b50, true)
  end.setUint16(8, files.length, true)
  end.setUint16(10, files.length, true)
  end.setUint32(12, size, true)
  end.setUint32(16, offset, true)
  return new Blob([...parts, ...central, new Uint8Array(end.buffer)] as BlobPart[], { type: 'application/zip' })
}

/* ---------- le contenu ---------- */

const NAME: Record<ListingPlatform, string> = { amazon: '亚马逊', tiktok: 'TikTok', site: '独立站' }
const KIND = { product: '商品资料', market: '当地买家评价', rule: '当地规则' } as const
const ok = (x: ListingClaim) => x.risk?.level !== 'block'
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
/** CSV lisible par Excel (BOM UTF-8) et par Shopify */
const csv = (rows: string[][]) => '﻿' + rows.map((r) => r.map((v) => `"${v.replace(/"/g, '""')}"`).join(',')).join('\r\n') + '\r\n'
const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'product'

/** une phrase et l'endroit où elle va */
export interface Placed {
  x: ListingClaim
  where: string
}
export const placed = (d: ListingDraft): Placed[] => [
  { x: d.title, where: d.platform === 'tiktok' ? '视频标题' : '标题' },
  ...d.bullets.map((x, i) => ({ x, where: `${d.platform === 'amazon' ? '五点' : '卖点'}第 ${i + 1} 条` })),
  ...(d.script ?? []).map((s, i) => ({ x: s.line, where: `分镜 ${i + 1}（${s.shot}）` })),
  ...d.description.map((x, i) => ({ x, where: `详情第 ${i + 1} 段` })),
]

/** le texte à coller (sans les phrases bloquées) */
function plain(d: ListingDraft) {
  const out: string[] = []
  if (ok(d.title)) out.push(d.title.text)
  const b = d.bullets.filter(ok)
  if (b.length) out.push(b.map((x) => `• ${x.text}`).join('\n'))
  const s = (d.script ?? []).filter((x) => ok(x.line))
  if (s.length) out.push(s.map((x, i) => `${i + 1}. [${x.shot}] ${x.line.text}`).join('\n'))
  const desc = d.description.filter(ok)
  if (desc.length) out.push(desc.map((x) => x.text).join('\n\n'))
  if (d.keywords.length) out.push(d.keywords.join(', '))
  return out.join('\n\n') + '\n'
}

function amazonCsv(d: ListingDraft) {
  const b = d.bullets.filter(ok).map((x) => x.text)
  const head = ['item_name', 'bullet_point1', 'bullet_point2', 'bullet_point3', 'bullet_point4', 'bullet_point5', 'product_description', 'generic_keywords']
  const row = [
    ok(d.title) ? d.title.text : '',
    ...[0, 1, 2, 3, 4].map((i) => b[i] ?? ''),
    d.description.filter(ok).map((x) => x.text).join('\n\n'),
    d.keywords.join(' '),
  ]
  return csv([head, row])
}

function shopifyCsv(d: ListingDraft, k: ListingKit, vendor: string) {
  const html = [
    d.bullets.filter(ok).length ? `<ul>${d.bullets.filter(ok).map((x) => `<li>${esc(x.text)}</li>`).join('')}</ul>` : '',
    ...d.description.filter(ok).map((x) => `<p>${esc(x.text)}</p>`),
  ].join('')
  const price = (k.product.price ?? '').match(/[\d.]+/)?.[0] ?? ''
  const head = ['Handle', 'Title', 'Body (HTML)', 'Vendor', 'Tags', 'Published', 'Variant Price', 'Image Src', 'Image Alt Text', 'Status']
  const title = ok(d.title) ? d.title.text : k.product.name
  const img = k.product.image?.startsWith('https://') ? k.product.image : ''
  return csv([head, [slug(title).slice(0, 60), title, html, vendor, d.keywords.join(', '), 'FALSE', price, img, title, 'draft']])
}

function tiktokTxt(d: ListingDraft) {
  const lines = [`【视频标题】`, ok(d.title) ? d.title.text : '（标题被拦下，见依据报告）', '']
  const s = (d.script ?? []).filter((x) => ok(x.line))
  if (s.length) lines.push('【分镜脚本】', ...s.flatMap((x, i) => [`${i + 1}. 画面：${x.shot}`, `   台词：${x.line.text}`, `   中文：${x.line.textZh}`]), '')
  const desc = [...d.bullets, ...d.description].filter(ok)
  if (desc.length) lines.push('【商品描述】', ...desc.map((x) => x.text), '')
  if (d.keywords.length) lines.push('【话题标签】', d.keywords.map((w) => `#${w.replace(/\s+/g, '')}`).join(' '))
  return lines.join('\n') + '\n'
}

/** un souci des acheteurs (找准卖点) et où il est écrit dans une fiche */
export interface Worry {
  adj: string
  pct: number
  label: string
  at: string[]
  fix: string
}

function report(k: ListingKit, o: PackOptions, worries: Map<ListingPlatform, Worry[]>) {
  const all = k.drafts.flatMap(placed)
  const sourced = all.filter((p) => p.x.source).length
  const blocked = all.filter((p) => !ok(p.x)).length
  const state = (x: ListingClaim) =>
    x.risk?.level === 'block'
      ? `<b class="s-block">已拦下</b><small>不在任何上架文件里：${esc(x.risk.why)}</small>`
      : x.risk
        ? `<b class="s-warn">请核实</b><small>${esc(x.risk.why)}</small>`
        : x.source
          ? `<b class="s-ok">可直接用</b>`
          : `<b class="s-warn">缺依据</b><small>找不到出处，发布前请补证明或删掉</small>`
  const src = (x: ListingClaim) =>
    x.source ? `<span class="k">${KIND[x.source.kind]} · ${esc(x.source.ref)}</span><q>${esc(x.source.quote)}</q>` : '<span class="k none">没有出处</span>'
  const sec = k.drafts
    .map((d) => {
      const w = worries.get(d.platform) ?? []
      const rows = placed(d)
      return `<section>
        <h2>${NAME[d.platform]}<small>${rows.length} 句 · ${rows.filter((p) => p.x.source).length} 句有出处 · ${rows.filter((p) => !ok(p.x)).length} 句已拦下</small></h2>
        ${
          w.length
            ? `<div class="w"><p>买家最在意的 ${w.length} 件事（来自「找准卖点」），写到了 <b>${w.filter((x) => x.at.length).length} / ${w.length}</b>：</p><ul>${w
                .map(
                  (x) =>
                    `<li class="${x.at.length ? 'hit' : 'miss'}"><b>${esc(x.adj)}</b> ${x.pct}% 的买家在聊「${esc(x.label)}」 — ${
                      x.at.length ? `写在${x.at.map(esc).join('、')}` : `还没写到，可以补：「${esc(x.fix)}」`
                    }</li>`,
                )
                .join('')}</ul></div>`
            : ''
        }
        <table><thead><tr><th>位置</th><th>文案</th><th>出处（原话）</th><th>状态</th></tr></thead><tbody>${rows
          .map(
            (p) => `<tr class="${ok(p.x) ? '' : 'is-block'}"><td>${esc(p.where)}</td><td><p>${esc(p.x.text)}</p>${
              p.x.textZh && p.x.textZh !== p.x.text ? `<small>${esc(p.x.textZh)}</small>` : ''
            }</td><td>${src(p.x)}</td><td>${state(p.x)}</td></tr>`,
          )
          .join('')}</tbody></table>
        ${d.keywords.length ? `<p class="kw"><b>搜索关键词</b> ${d.keywords.map(esc).join(' · ')}</p>` : ''}
      </section>`
    })
    .join('')
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>依据报告 · ${esc(k.product.name)}</title><style>
body{font:14px/1.6 -apple-system,"PingFang SC","Microsoft YaHei",sans-serif;color:#1a2233;max-width:1080px;margin:0 auto;padding:32px 20px 60px}
h1{font-size:24px;margin:0 0 4px}h2{font-size:18px;margin:36px 0 10px;display:flex;gap:12px;align-items:baseline;flex-wrap:wrap}h2 small,.sub{color:#68718a;font-weight:400;font-size:13px}
.sum{display:flex;gap:28px;flex-wrap:wrap;margin:20px 0;padding:16px 20px;background:#f4f7ff;border-radius:12px}.sum b{display:block;font-size:26px;color:#0066ff}
table{width:100%;border-collapse:collapse;font-size:13px}th{text-align:left;color:#68718a;font-weight:500;border-bottom:2px solid #e3e8f2;padding:6px 8px}
td{border-bottom:1px solid #eef1f6;padding:8px;vertical-align:top}td:first-child,td:last-child b{white-space:nowrap}td:first-child{color:#68718a}td:last-child{min-width:84px}td p{margin:0}td small{display:block;color:#68718a}
.k{display:block;font-size:12px;color:#0066ff}.k.none{color:#c2410c}q{display:block;color:#384055;quotes:"「" "」"}
.s-ok{color:#15803d}.s-warn{color:#b45309}.s-block{color:#b91c1c}tr.is-block td:nth-child(2) p{text-decoration:line-through;color:#9aa1b2}
.w{background:#fffbeb;border-radius:10px;padding:10px 16px;margin-bottom:12px}.w p{margin:0}.w ul{margin:6px 0 0;padding-left:18px}.w .miss{color:#b45309}
.kw{color:#384055}.note{margin-top:40px;color:#68718a;font-size:12px}@media print{body{padding:0}section{break-inside:avoid-page}}
</style></head><body>
<h1>依据报告 · ${esc(k.product.name)}</h1>
<p class="sub">${esc(o.company)} · 目标市场：${esc(o.marketName)} · ${k.drafts.map((d) => NAME[d.platform]).join(' / ')} · 生成于 ${new Date().toLocaleString('zh-CN')}</p>
<div class="sum"><span><b>${all.length}</b>句文案</span><span><b>${sourced}</b>句有出处（原话可查）</span><span><b>${blocked}</b>句已拦下，没进上架文件</span>${
    k.missing.length ? `<span><b>${k.missing.length}</b>项资料待补充</span>` : ''
  }</div>
${k.missing.length ? `<h2>还需要你补充</h2><ul>${k.missing.map((m) => `<li><b>${esc(m.field)}</b>：${esc(m.ask)}<small class="sub">（${esc(m.why)}）</small></li>`).join('')}</ul>` : ''}
${sec}
<p class="note">这份报告和上架文件来自同一份内容：报告里标「已拦下」的句子，上架文件里一定没有。本工具辅助审核，不能保证自动满足各平台和各市场的全部规定。可以直接用浏览器打印成 PDF。</p>
</body></html>`
}

export interface PackOptions {
  company: string
  marketName: string
  /** d'après la carte gagnée dans 找准卖点 ; vide si le jeu n'est pas fait */
  worries: (d: ListingDraft) => Worry[]
}

/** ce que contient le pack, pour l'afficher avant le téléchargement */
export function packList(k: ListingKit) {
  const out: string[] = []
  for (const d of k.drafts) {
    if (d.platform === 'amazon') out.push('亚马逊上架表')
    if (d.platform === 'site') out.push('Shopify 导入表')
    if (d.platform === 'tiktok') out.push('TikTok 标题和分镜')
  }
  return [...out, '逐句依据报告', '图片']
}

async function grab(url: string) {
  try {
    const r = await fetch(url, { referrerPolicy: 'no-referrer' })
    if (!r.ok) return null
    const t = (r.headers.get('content-type') ?? '').split(';')[0].trim()
    const ext = ({ 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' } as Record<string, string>)[t]
    return ext ? { ext, data: new Uint8Array(await r.arrayBuffer()) } : null
  } catch {
    return null // image d'un autre site que le navigateur n'a pas le droit de lire : on s'en passe
  }
}

export async function buildPack(k: ListingKit, o: PackOptions): Promise<{ blob: Blob; name: string }> {
  const files: { name: string; data: Uint8Array | string }[] = []
  const worries = new Map(k.drafts.map((d) => [d.platform, o.worries(d)] as const))
  files.push({
    name: '先看我.txt',
    data: [
      `上架包 · ${k.product.name}（${o.marketName}）`,
      '',
      ...k.drafts.map((d) =>
        d.platform === 'amazon'
          ? '亚马逊/上架表.csv —— 列名就是亚马逊类目模板里的字段名（item_name、bullet_point1…），整列复制进模板即可；亚马逊/文案.txt 可直接粘贴到后台。'
          : d.platform === 'site'
            ? '独立站/Shopify导入表.csv —— Shopify 后台「商品 → 导入」直接上传，商品会以草稿状态出现，检查后再发布。'
            : 'TikTok/标题和分镜.txt —— 拍摄时照着念；商品描述和话题标签也在里面。',
      ),
      '依据报告.html —— 用浏览器打开：每一句都写了出处（原话）和状态，可以打印成 PDF 给老板或平台审核看。',
      '',
      '被标成「不能直接用」的句子，不会出现在任何上架文件里，只在报告里留底和说明原因。',
      '',
    ].join('\r\n'),
  })
  for (const d of k.drafts) {
    const dir = NAME[d.platform]
    files.push({ name: `${dir}/文案.txt`, data: plain(d) })
    if (d.platform === 'amazon') files.push({ name: `${dir}/上架表.csv`, data: amazonCsv(d) })
    if (d.platform === 'site') files.push({ name: `${dir}/Shopify导入表.csv`, data: shopifyCsv(d, k, o.company) })
    if (d.platform === 'tiktok') files.push({ name: `${dir}/标题和分镜.txt`, data: tiktokTxt(d) })
  }
  files.push({ name: '依据报告.html', data: report(k, o, worries) })
  const pics = k.images.length ? k.images : k.product.image ? [{ kind: 'original' as const, url: k.product.image }] : []
  for (const p of pics) {
    const g = await grab(p.url)
    if (g) files.push({ name: `图片/${p.kind === 'white' ? '白底主图' : p.kind === 'original' ? '原图' : '场景图'}.${g.ext}`, data: g.data })
  }
  return { blob: zipFiles(files), name: `上架包-${o.marketName}-${k.product.name}`.replace(/[\\/:*?"<>|\s]+/g, '-').slice(0, 80) + '.zip' }
}
