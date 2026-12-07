// Zone de dépôt de fichiers, réutilisable : n'importe quel format, autant de fichiers qu'on veut.
// Glisser-déposer (dossiers entiers compris), choisir des fichiers ou un dossier, ou coller.
// Affiche la liste (icône par type, taille, bouton retirer) et le total.

import type { TextKey } from './i18n'
import { fill } from './i18n'

type T = (key: TextKey) => string

const svg = (body: string, size = 20) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`

export const ICON = {
  upload: svg('<path d="M12 16V4M7 9l5-5 5 5"/><path d="M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/>', 30),
  close: svg('<path d="M6 6l12 12M18 6 6 18"/>', 18),
  folder: svg('<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z"/>', 18),
  files: svg('<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Z"/><path d="M14 3v5h5"/>', 18),
  arrow: svg('<path d="M5 12h14M13 6l6 6-6 6"/>', 20),
  image: svg('<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m21 16-5-5-9 9"/>'),
  video: svg('<rect x="3" y="5" width="13" height="14" rx="2"/><path d="m16 10 5-3v10l-5-3"/>'),
  audio: svg('<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>'),
  pdf: svg('<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Z"/><path d="M14 3v5h5M8 15h8M8 11h3"/>'),
  sheet: svg('<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M4 9h16M4 15h16M10 3v18"/>'),
  doc: svg('<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Z"/><path d="M14 3v5h5M8 13h8M8 17h6"/>'),
  slides: svg('<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M12 16v4M8 20h8"/>'),
  archive: svg('<rect x="3" y="4" width="18" height="5" rx="1"/><path d="M5 9v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9M10 13h4"/>'),
  other: svg('<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Z"/><path d="M14 3v5h5"/>'),
}

export function kindOf(file: File): keyof typeof ICON {
  const n = file.name.toLowerCase()
  const t = file.type
  if (t.startsWith('image/') || /\.(jpe?g|png|gif|webp|avif|heic|heif|svg|bmp|tiff?|psd|ai)$/.test(n)) return 'image'
  if (t.startsWith('video/') || /\.(mp4|mov|m4v|avi|mkv|webm|wmv|flv)$/.test(n)) return 'video'
  if (t.startsWith('audio/') || /\.(mp3|wav|m4a|aac|flac|ogg)$/.test(n)) return 'audio'
  if (t === 'application/pdf' || n.endsWith('.pdf')) return 'pdf'
  if (/\.(xlsx?|csv|tsv|numbers|ods)$/.test(n)) return 'sheet'
  if (/\.(pptx?|key|odp)$/.test(n)) return 'slides'
  if (/\.(docx?|txt|md|rtf|pages|odt|html?|json)$/.test(n)) return 'doc'
  if (/\.(zip|rar|7z|tar|gz|tgz)$/.test(n)) return 'archive'
  return 'other'
}

export function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  const units = ['KB', 'MB', 'GB']
  let v = bytes / 1024
  let i = 0
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024
    i++
  }
  return `${v < 10 ? v.toFixed(1) : Math.round(v)} ${units[i]}`
}

export const keyOf = (f: File) => `${(f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name}|${f.size}|${f.lastModified}`

/** Lit les fichiers d'un glisser-déposer, y compris le contenu des dossiers (récursivement). */
export async function filesFromDrop(dt: DataTransfer): Promise<File[]> {
  const entries = Array.from(dt.items ?? [])
    .map((it) => (it.kind === 'file' ? it.webkitGetAsEntry?.() : null))
    .filter((e): e is FileSystemEntry => !!e)
  if (!entries.length) return Array.from(dt.files ?? [])

  const out: File[] = []
  const walk = async (entry: FileSystemEntry): Promise<void> => {
    if (entry.isFile) {
      const file = await new Promise<File>((res, rej) => (entry as FileSystemFileEntry).file(res, rej))
      // on ignore les fichiers cachés du système (.DS_Store…)
      if (!file.name.startsWith('.')) out.push(file)
    } else if (entry.isDirectory) {
      const reader = (entry as FileSystemDirectoryEntry).createReader()
      // readEntries renvoie les fichiers par paquets : on lit jusqu'à ce que ce soit vide
      for (;;) {
        const batch = await new Promise<FileSystemEntry[]>((res, rej) => reader.readEntries(res, rej))
        if (!batch.length) break
        for (const e of batch) await walk(e)
      }
    }
  }
  for (const e of entries) await walk(e)
  return out
}


export interface Dropzone {
  /** fichiers ajoutés, dans l'ordre */
  readonly files: File[]
  add: (files: File[]) => void
  /** ouvre le choix de fichiers ; `accept` limite le type proposé (ex. « .pdf,.ppt,.pptx ») */
  pick: (accept?: string) => void
  pickFolder: () => void
  render: () => void
}

interface DropzoneOptions {
  t: T
  /** la zone où l'on dépose et clique */
  zone: HTMLElement
  /** la liste des fichiers ajoutés */
  list: HTMLUListElement
  /** le texte « 3 fichiers · 2 Mo » */
  count?: HTMLElement
  /** le bouton « tout retirer » */
  clear?: HTMLButtonElement
  onChange?: (files: File[]) => void
}

export function mountDropzone({ t, zone, list, count, clear, onChange }: DropzoneOptions): Dropzone {
  const files: File[] = []

  const input = document.createElement('input')
  input.type = 'file'
  input.multiple = true
  input.className = 'sr-only'
  input.tabIndex = -1
  const folderInput = input.cloneNode() as HTMLInputElement
  folderInput.setAttribute('webkitdirectory', '')
  zone.after(input, folderInput)

  const render = () => {
    list.replaceChildren(
      ...files.map((f, i) => {
        const li = document.createElement('li')
        li.className = `file file-${kindOf(f)}`
        const icon = document.createElement('span')
        icon.className = 'file-icon'
        icon.innerHTML = ICON[kindOf(f)]
        const name = document.createElement('span')
        name.className = 'file-name'
        name.textContent = (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name
        name.title = name.textContent
        const size = document.createElement('span')
        size.className = 'file-size'
        size.textContent = formatSize(f.size)
        const rm = document.createElement('button')
        rm.type = 'button'
        rm.className = 'file-remove'
        rm.innerHTML = ICON.close
        rm.setAttribute('aria-label', `${t('import.remove')} ${f.name}`)
        rm.addEventListener('click', () => {
          files.splice(i, 1)
          render()
        })
        li.append(icon, name, size, rm)
        return li
      }),
    )
    const total = files.reduce((n, f) => n + f.size, 0)
    if (count) count.textContent = files.length ? fill(t('import.count'), { n: files.length, size: formatSize(total) }) : ''
    if (clear) clear.hidden = files.length === 0
    zone.classList.toggle('has-files', files.length > 0)
    onChange?.(files)
  }

  const add = (incoming: File[]) => {
    const seen = new Set(files.map(keyOf))
    for (const f of incoming) {
      const k = keyOf(f)
      if (!seen.has(k) && !f.name.startsWith('.')) {
        seen.add(k)
        files.push(f)
      }
    }
    render()
  }

  const pick = (accept = '') => {
    input.accept = accept
    input.click()
  }
  const pickFolder = () => folderInput.click()

  for (const el of [input, folderInput]) {
    el.addEventListener('change', () => {
      add(Array.from(el.files ?? []))
      el.value = ''
    })
  }

  zone.addEventListener('click', (e) => {
    if ((e.target as HTMLElement).closest('button, a')) return
    pick()
  })
  zone.addEventListener('keydown', (e) => {
    if (e.target !== zone) return
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      pick()
    }
  })
  zone.addEventListener('dragover', (e) => {
    e.preventDefault()
    zone.classList.add('is-over')
  })
  zone.addEventListener('dragleave', (e) => {
    if (!zone.contains(e.relatedTarget as Node)) zone.classList.remove('is-over')
  })
  zone.addEventListener('drop', async (e) => {
    e.preventDefault()
    e.stopPropagation()
    zone.classList.remove('is-over')
    if (e.dataTransfer) add(await filesFromDrop(e.dataTransfer))
  })
  clear?.addEventListener('click', () => {
    files.length = 0
    render()
  })

  render()
  return { files, add, pick, pickFolder, render }
}
