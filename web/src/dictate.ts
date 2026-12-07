// Dictée en chinois dans les chats : un bouton micro à côté du bouton « envoyer ».
// On touche, on parle (mandarin), ça s'arrête tout seul quand on se tait, et le texte s'écrit
// dans le champ (on peut le corriger avant d'envoyer).
// La voix est lue par le serveur (/api/stt → Azure, marche aussi en Chine) ; s'il ne sait pas,
// on se rabat sur la dictée du navigateur quand elle existe.
import './dictate.css'

const MIC = `<svg class="mic-ic" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/></svg>`
const BARS = `<span class="mic-bars" aria-hidden="true"><i></i><i></i><i></i><i></i></span>`

type Opts = { onStart?: () => void }

let serverOk = true

/** ajoute le micro dans un formulaire de chat (avant son bouton « envoyer ») */
export function attachMic(form: HTMLFormElement, input: HTMLInputElement, opts: Opts = {}) {
  const canRecord = !!navigator.mediaDevices?.getUserMedia && !!window.AudioContext
  if (!canRecord && !browserRecognizer()) return
  const btn = document.createElement('button')
  btn.type = 'button'
  btn.className = 'mic'
  btn.setAttribute('aria-label', '语音输入')
  btn.innerHTML = MIC + BARS
  form.querySelector('button[type="submit"]')?.before(btn)

  const ph = input.placeholder
  let session: { stop: () => void } | null = null
  let tip = 0

  const say = (text: string, ms = 2600) => {
    clearTimeout(tip)
    input.placeholder = text
    if (ms) tip = window.setTimeout(() => (input.placeholder = ph), ms)
  }
  const state = (s: '' | 'rec' | 'busy') => {
    form.classList.toggle('is-rec', s === 'rec')
    form.classList.toggle('is-busy', s === 'busy')
    btn.classList.toggle('is-on', s === 'rec')
    btn.setAttribute('aria-label', s === 'rec' ? '说完了' : '语音输入')
    input.readOnly = s !== ''
  }
  const put = (text: string) => {
    const t = text.trim()
    if (!t) return say('没听清，再试一次？')
    input.value = input.value.trim() ? `${input.value.trim()} ${t}` : t
    input.dispatchEvent(new Event('input', { bubbles: true }))
    input.placeholder = ph
    // sur ordinateur on remet le curseur dans le champ ; sur téléphone ça ouvrirait le clavier
    if (!matchMedia('(pointer: coarse)').matches) input.focus()
  }
  const level = (v: number) => btn.style.setProperty('--lv', String(Math.min(1, v)))

  btn.addEventListener('click', async () => {
    if (session) return session.stop()
    if (form.classList.contains('is-busy')) return
    opts.onStart?.()
    clearTimeout(tip)
    const viaBrowser = (!serverOk || !canRecord) && browserRecognizer()
    try {
      state('rec')
      say('正在听…说完会自动停止', 0)
      if (viaBrowser) {
        session = listenInBrowser(viaBrowser, level)
        const text = await (session as BrowserSession).done
        session = null
        state('')
        put(text)
        return
      }
      const rec = await record(level)
      session = rec
      const wav = await rec.done
      session = null
      if (!wav) {
        state('')
        return say('没听到声音，再试一次？')
      }
      state('busy')
      say('正在识别…', 0)
      const r = await fetch('/api/stt', { method: 'POST', headers: { 'content-type': 'audio/wav' }, body: wav })
      if (r.status === 503 && browserRecognizer()) {
        serverOk = false
        state('')
        return say('请再点一次麦克风')
      }
      if (!r.ok) throw new Error(String(r.status))
      const { text } = (await r.json()) as { text: string }
      state('')
      put(text)
    } catch (e) {
      session = null
      state('')
      level(0)
      const denied = e instanceof DOMException && (e.name === 'NotAllowedError' || e.name === 'SecurityError')
      say(denied ? '请允许使用麦克风' : '语音识别暂时不可用')
    }
  })
}

/* ---------- enregistrement (WAV 16 kHz mono) ---------- */

async function record(level: (v: number) => void) {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
  })
  const ctx = new AudioContext()
  const src = ctx.createMediaStreamSource(stream)
  const proc = ctx.createScriptProcessor(4096, 1, 1)
  const chunks: Float32Array[] = []
  const t0 = performance.now()
  let spoke = 0 // dernier moment où on a entendu une voix
  let floor = 0.01 // bruit de fond, appris au début
  let finish!: (b: Blob | null) => void
  const done = new Promise<Blob | null>((ok) => (finish = ok))
  let over = false

  const stop = () => {
    if (over) return
    over = true
    proc.disconnect()
    src.disconnect()
    stream.getTracks().forEach((t) => t.stop())
    void ctx.close()
    level(0)
    finish(spoke ? toWav(chunks, ctx.sampleRate) : null)
  }

  proc.onaudioprocess = (e) => {
    if (over) return
    const d = e.inputBuffer.getChannelData(0)
    chunks.push(new Float32Array(d))
    let sum = 0
    for (let i = 0; i < d.length; i++) sum += d[i] * d[i]
    const rms = Math.sqrt(sum / d.length)
    const now = performance.now()
    if (now - t0 < 300) floor = Math.max(floor, rms * 1.2)
    level(rms / Math.max(0.04, floor * 6))
    if (rms > Math.max(0.02, floor * 2.5)) spoke = now
    // on s'arrête : 1,4 s de silence après avoir parlé, rien dit en 7 s, ou 30 s en tout
    if ((spoke && now - spoke > 1400) || (!spoke && now - t0 > 7000) || now - t0 > 30000) stop()
  }
  src.connect(proc)
  proc.connect(ctx.destination)
  return { stop, done }
}

function toWav(chunks: Float32Array[], rate: number): Blob {
  const total = chunks.reduce((n, c) => n + c.length, 0)
  const all = new Float32Array(total)
  let o = 0
  for (const c of chunks) all.set(c, o), (o += c.length)
  // ramené à 16 kHz (moyenne des échantillons de chaque tranche)
  const step = rate / 16000
  const n = Math.floor(total / step)
  const buf = new ArrayBuffer(44 + n * 2)
  const v = new DataView(buf)
  const str = (p: number, s: string) => [...s].forEach((ch, i) => v.setUint8(p + i, ch.charCodeAt(0)))
  str(0, 'RIFF')
  v.setUint32(4, 36 + n * 2, true)
  str(8, 'WAVE')
  str(12, 'fmt ')
  v.setUint32(16, 16, true)
  v.setUint16(20, 1, true)
  v.setUint16(22, 1, true)
  v.setUint32(24, 16000, true)
  v.setUint32(28, 32000, true)
  v.setUint16(32, 2, true)
  v.setUint16(34, 16, true)
  str(36, 'data')
  v.setUint32(40, n * 2, true)
  for (let i = 0; i < n; i++) {
    const a = Math.floor(i * step)
    const b = Math.min(total, Math.floor((i + 1) * step))
    let s = 0
    for (let k = a; k < b; k++) s += all[k]
    const x = Math.max(-1, Math.min(1, s / Math.max(1, b - a)))
    v.setInt16(44 + i * 2, x < 0 ? x * 0x8000 : x * 0x7fff, true)
  }
  return new Blob([buf], { type: 'audio/wav' })
}

/* ---------- dictée du navigateur (secours) ---------- */

type Recognizer = new () => {
  lang: string
  interimResults: boolean
  continuous: boolean
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null
  onend: (() => void) | null
  onerror: ((e: { error: string }) => void) | null
  onsoundstart?: (() => void) | null
  start(): void
  stop(): void
}
type BrowserSession = { stop: () => void; done: Promise<string> }

function browserRecognizer(): Recognizer | null {
  const w = window as unknown as { SpeechRecognition?: Recognizer; webkitSpeechRecognition?: Recognizer }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null
}

function listenInBrowser(R: Recognizer, level: (v: number) => void): BrowserSession {
  const r = new R()
  r.lang = 'zh-CN'
  r.interimResults = false
  r.continuous = false
  let text = ''
  let failed: string | null = null
  const pulse = window.setInterval(() => level(0.3 + Math.random() * 0.5), 140)
  const done = new Promise<string>((ok, ko) => {
    r.onresult = (e) => {
      text = Array.from(e.results, (x) => x[0].transcript).join('')
    }
    r.onerror = (e) => (failed = e.error)
    r.onend = () => {
      clearInterval(pulse)
      level(0)
      if (failed && failed !== 'no-speech' && failed !== 'aborted')
        ko(failed === 'not-allowed' ? new DOMException('', 'NotAllowedError') : new Error(failed))
      else ok(text)
    }
  })
  r.start()
  return { stop: () => r.stop(), done }
}
