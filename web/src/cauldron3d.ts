// 广告熬制锅 en vraie 3D (WebGL2, sans bibliothèque) : une marmite en porcelaine bleu et blanc (tour de potier :
// un profil qu'on fait tourner, motifs peints sur une texture), posée sur un sol qui la reflète, sous deux lumières ;
// dedans un liquide qui tourne ; autour, les ingrédients (cartes en 3D) qui gravitent puis tombent dans la marmite.
// mode('mix') : ça bout (bulles, vapeur, tourbillon) ; mode('boom') : éclair et gerbe d'étincelles.
// Sans WebGL2, mountCauldron3D rend null et ads.ts garde la marmite 2D (cauldron.ts).

type Mode = 'idle' | 'mix' | 'boom'

export interface Ingredient {
  label: string
  text: string
  image?: string | null
}

export interface Cauldron3D {
  /** les ingrédients s'envolent dans la marmite, l'un après l'autre ; résolu quand le dernier est tombé */
  cook(): Promise<void>
  /** les ingrédients reviennent autour de la marmite */
  restore(): void
  mode(m: Mode): void
  destroy(): void
}

/* ---------------- petites maths (matrices colonne par colonne, comme WebGL) ---------------- */

type V3 = [number, number, number]
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const norm = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1
  return [a[0] / l, a[1] / l, a[2] / l]
}
function perspective(fovy: number, aspect: number, near: number, far: number) {
  const f = 1 / Math.tan(fovy / 2)
  const m = new Float32Array(16)
  m[0] = f / aspect
  m[5] = f
  m[10] = (far + near) / (near - far)
  m[11] = -1
  m[14] = (2 * far * near) / (near - far)
  return m
}
function lookAt(eye: V3, at: V3, up: V3) {
  const z = norm(sub(eye, at))
  const x = norm(cross(up, z))
  const y = cross(z, x)
  return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -(x[0] * eye[0] + x[1] * eye[1] + x[2] * eye[2]), -(y[0] * eye[0] + y[1] * eye[1] + y[2] * eye[2]), -(z[0] * eye[0] + z[1] * eye[1] + z[2] * eye[2]), 1])
}
function rotY(a: number, s = 1) {
  const c = Math.cos(a) * s
  const n = Math.sin(a) * s
  return new Float32Array([c, 0, -n, 0, 0, s, 0, 0, n, 0, c, 0, 0, 0, 0, 1])
}
const rnd = (a: number, b: number) => a + Math.random() * (b - a)
const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2)

/* ---------------- la forme : un profil (rayon, hauteur) qu'on fait tourner ---------------- */

// de l'axe sous le fond, en montant par l'extérieur, par-dessus le bord roulé, puis en descendant à l'intérieur
const KEY: [number, number][] = [
  [0.0, 0.1],
  [0.2, 0.1],
  [0.33, 0.135],
  [0.48, 0.21],
  [0.59, 0.32],
  [0.635, 0.44],
  [0.615, 0.56],
  [0.56, 0.655],
  [0.515, 0.705],
  [0.525, 0.735],
  [0.575, 0.76],
  [0.61, 0.795],
  [0.605, 0.835],
  [0.57, 0.862],
  [0.52, 0.862],
  [0.485, 0.84],
  [0.47, 0.79],
  [0.46, 0.66],
  [0.42, 0.42],
  [0.3, 0.24],
  [0.0, 0.2],
]
/** l'ouverture : où se trouve le liquide */
const LIQ_Y = 0.74
const LIQ_R = 0.462
const INSIDE_FROM = 15 // index de KEY où commence l'intérieur

function profile(): { r: number; y: number; inside: boolean }[] {
  // Catmull-Rom entre les points clés : une courbe douce
  const out: { r: number; y: number; inside: boolean }[] = []
  const P = KEY
  for (let i = 0; i < P.length - 1; i++) {
    const p0 = P[Math.max(0, i - 1)]
    const p1 = P[i]
    const p2 = P[i + 1]
    const p3 = P[Math.min(P.length - 1, i + 2)]
    const steps = 6
    for (let s = 0; s < steps; s++) {
      const t = s / steps
      const t2 = t * t
      const t3 = t2 * t
      const f = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3)
      out.push({ r: Math.max(0, f(p0[0], p1[0], p2[0], p3[0])), y: f(p0[1], p1[1], p2[1], p3[1]), inside: i >= INSIDE_FROM })
    }
  }
  const last = P[P.length - 1]
  out.push({ r: last[0], y: last[1], inside: true })
  return out
}

interface Mesh {
  vao: WebGLVertexArrayObject
  count: number
}

/* ---------------- la peinture bleue de la porcelaine (texture dessinée une fois) ---------------- */

function paintTexture(): HTMLCanvasElement {
  // dessinée dans un repère 2048 × 1024, posée sur une texture 1536 × 768 (plus rapide à préparer)
  const W = 2048
  const H = 1024
  const cv = document.createElement('canvas')
  cv.width = 1536
  cv.height = 768
  const g = cv.getContext('2d')!
  g.scale(0.75, 0.75)
  g.fillStyle = '#f8faff'
  g.fillRect(0, 0, W, H)
  // v = 0 en bas (y = 0.10), 1 en haut (y = 0.87) ; sur le canvas, le haut est en haut
  const Y = (y: number) => H - ((y - 0.1) / 0.77) * H
  const blue = (a: number) => `rgba(28, 74, 214, ${a})`
  g.lineCap = 'round'
  g.lineJoin = 'round'

  // en bas : des vagues (arcs concentriques) et leurs crêtes
  const wTop = Y(0.3)
  const wBot = Y(0.12)
  for (let row = 0; row < 3; row++) {
    const cy = wBot - row * ((wBot - wTop) / 3) + 10
    const step = 150
    for (let x = (row % 2) * (step / 2) - step; x < W + step; x += step) {
      for (let k = 0; k < 5; k++) {
        g.strokeStyle = blue(0.85 - k * 0.1)
        g.lineWidth = k ? 4 : 7
        g.beginPath()
        g.arc(x, cy, 62 - k * 12, Math.PI, 0)
        g.stroke()
      }
    }
  }
  // les crêtes qui s'enroulent
  for (let x = 40; x < W; x += 340) {
    const cy = wTop + 20
    g.fillStyle = blue(0.9)
    g.beginPath()
    g.moveTo(x - 70, cy + 40)
    g.bezierCurveTo(x - 50, cy - 40, x + 40, cy - 60, x + 70, cy - 10)
    g.bezierCurveTo(x + 40, cy - 30, x + 10, cy - 10, x + 20, cy + 15)
    g.bezierCurveTo(x - 10, cy, x - 30, cy + 20, x - 70, cy + 40)
    g.fill()
    g.strokeStyle = blue(0.9)
    g.lineWidth = 5
    g.beginPath()
    g.arc(x + 42, cy - 18, 14, 0, Math.PI * 1.6)
    g.stroke()
  }

  // au milieu : nuages porte-bonheur et lotus, en alternance
  const mid = Y(0.47)
  const cloud = (x: number, y: number, s: number) => {
    g.fillStyle = blue(0.88)
    for (const [dx, dy, r] of [
      [0, 0, 34],
      [40, -14, 28],
      [-38, 6, 24],
      [70, 8, 20],
    ] as const) {
      g.beginPath()
      g.arc(x + dx * s, y + dy * s, r * s, 0, Math.PI * 2)
      g.fill()
    }
    g.fillStyle = '#f8faff'
    for (const [dx, dy, r] of [
      [0, 0, 18],
      [40, -14, 13],
    ] as const) {
      g.beginPath()
      g.arc(x + dx * s, y + dy * s, r * s, 0, Math.PI * 2)
      g.fill()
    }
    g.strokeStyle = blue(0.88)
    g.lineWidth = 6 * s
    for (const [dx, dy, r] of [
      [0, 0, 10],
      [40, -14, 6],
    ] as const) {
      g.beginPath()
      g.arc(x + dx * s, y + dy * s, r * s, 0, Math.PI * 1.7)
      g.stroke()
    }
    // la traîne du nuage
    g.lineWidth = 9 * s
    g.beginPath()
    g.moveTo(x - 20 * s, y + 30 * s)
    g.bezierCurveTo(x + 40 * s, y + 46 * s, x + 110 * s, y + 30 * s, x + 170 * s, y + 44 * s)
    g.stroke()
  }
  const lotus = (x: number, y: number, s: number) => {
    g.fillStyle = blue(0.9)
    for (let k = -2; k <= 2; k++) {
      g.save()
      g.translate(x, y)
      g.rotate(k * 0.42)
      g.beginPath()
      g.moveTo(0, 0)
      g.bezierCurveTo(-22 * s, -30 * s, -14 * s, -70 * s, 0, -86 * s)
      g.bezierCurveTo(14 * s, -70 * s, 22 * s, -30 * s, 0, 0)
      g.fill()
      g.restore()
    }
    g.strokeStyle = '#f8faff'
    g.lineWidth = 3 * s
    for (let k = -2; k <= 2; k++) {
      g.save()
      g.translate(x, y)
      g.rotate(k * 0.42)
      g.beginPath()
      g.moveTo(0, -10 * s)
      g.lineTo(0, -70 * s)
      g.stroke()
      g.restore()
    }
    // tige et feuilles en volutes
    g.strokeStyle = blue(0.85)
    g.lineWidth = 6 * s
    g.beginPath()
    g.moveTo(x, y)
    g.bezierCurveTo(x - 10 * s, y + 60 * s, x + 60 * s, y + 70 * s, x + 90 * s, y + 40 * s)
    g.moveTo(x, y + 20 * s)
    g.bezierCurveTo(x - 60 * s, y + 40 * s, x - 110 * s, y + 10 * s, x - 120 * s, y - 30 * s)
    g.stroke()
    g.fillStyle = blue(0.85)
    for (const [lx, ly, a] of [
      [x + 92 * s, y + 38 * s, -0.6],
      [x - 122 * s, y - 32 * s, 2.4],
      [x - 60 * s, y + 38 * s, 1.8],
    ] as const) {
      g.save()
      g.translate(lx, ly)
      g.rotate(a)
      g.beginPath()
      g.ellipse(0, 0, 26 * s, 11 * s, 0, 0, Math.PI * 2)
      g.fill()
      g.restore()
    }
  }
  for (let i = 0; i < 4; i++) {
    const x = (i / 4) * W + 140
    if (i % 2) lotus(x + 120, mid + 40, 1.15)
    else cloud(x, mid - 10, 1.4)
  }

  // l'épaule : deux filets bleus
  for (const [y, w] of [
    [Y(0.635), 7],
    [Y(0.655), 3],
  ] as const) {
    g.strokeStyle = blue(0.9)
    g.lineWidth = w
    g.beginPath()
    g.moveTo(0, y)
    g.lineTo(W, y)
    g.stroke()
  }
  // le bord roulé : une frise de volutes (ruyi)
  const rimY = Y(0.785)
  g.strokeStyle = blue(0.92)
  g.lineWidth = 8
  for (let x = 0; x < W + 120; x += 120) {
    g.beginPath()
    g.moveTo(x, rimY + 8)
    g.bezierCurveTo(x + 20, rimY - 26, x + 60, rimY - 26, x + 60, rimY)
    g.bezierCurveTo(x + 60, rimY + 18, x + 36, rimY + 18, x + 36, rimY + 2)
    g.moveTo(x + 60, rimY)
    g.bezierCurveTo(x + 70, rimY + 26, x + 110, rimY + 26, x + 120, rimY + 8)
    g.stroke()
  }
  g.lineWidth = 4
  for (const y of [Y(0.745), Y(0.83)]) {
    g.beginPath()
    g.moveTo(0, y)
    g.lineTo(W, y)
    g.stroke()
  }
  return cv
}

/* ---------------- une carte d'ingrédient, dessinée sur un canvas (comme les cartes du site) ---------------- */

function cardCanvas(ing: Ingredient, pic: HTMLImageElement | null, font: string): HTMLCanvasElement {
  const W = 560
  const cv = document.createElement('canvas')
  const g0 = cv.getContext('2d')!
  const pad = 30
  const textW = W - pad * 2 - 16 - (pic ? 150 : 0)
  g0.font = `700 40px ${font}`
  // le texte, coupé en 2 lignes au plus
  const lines: string[] = []
  let cur = ''
  for (const ch of ing.text) {
    if (g0.measureText(cur + ch).width > textW) {
      lines.push(cur)
      cur = ch
      if (lines.length === 2) break
    } else cur += ch
  }
  if (lines.length < 2 && cur) lines.push(cur)
  else if (lines.length === 2 && cur) lines[1] = lines[1].slice(0, -1) + '…'
  const H = Math.max(pic ? 200 : 0, 74 + lines.length * 50) + 24
  cv.width = W
  cv.height = H
  const g = cv.getContext('2d')!
  const rr = (x: number, y: number, w: number, h: number, r: number) => {
    g.beginPath()
    g.roundRect(x, y, w, h, r)
  }
  // l'ombre décalée bleue, puis la carte blanche bordée de noir
  g.fillStyle = '#1a5cff'
  rr(14, 14, W - 22, H - 22, 26)
  g.fill()
  g.fillStyle = '#fff'
  rr(4, 4, W - 22, H - 22, 26)
  g.fill()
  g.lineWidth = 5
  g.strokeStyle = '#0f1b33'
  g.stroke()
  let x = pad
  if (pic) {
    g.save()
    rr(pad - 8, 20, 150, H - 62, 16)
    g.clip()
    const k = Math.max(150 / pic.width, (H - 62) / pic.height)
    g.drawImage(pic, pad - 8 + (150 - pic.width * k) / 2, 20 + (H - 62 - pic.height * k) / 2, pic.width * k, pic.height * k)
    g.restore()
    x += 160
  }
  g.fillStyle = '#6b7790'
  g.font = `500 30px ${font}`
  g.fillText(ing.label, x, 62)
  g.fillStyle = '#0f1b33'
  g.font = `700 40px ${font}`
  lines.forEach((l, i) => g.fillText(l, x, 116 + i * 50))
  return cv
}

/* ---------------- shaders ---------------- */

const POT_VS = `#version 300 es
in vec3 aPos; in vec3 aNor; in vec2 aUv; in float aSide;
uniform mat4 uProj, uView, uModel; uniform float uMirror;
out vec3 vN; out vec3 vW; out vec2 vUv; out float vSide; out float vY;
void main(){
  vec4 w = uModel * vec4(aPos, 1.0);
  vec3 n = mat3(uModel) * aNor;
  if (uMirror > 0.5) { w.y = -w.y; n.y = -n.y; }
  vW = w.xyz; vN = n; vUv = aUv; vSide = aSide; vY = aPos.y;
  gl_Position = uProj * uView * w;
}`
const POT_FS = `#version 300 es
precision highp float;
in vec3 vN; in vec3 vW; in vec2 vUv; in float vSide; in float vY;
uniform sampler2D uTex; uniform vec3 uEye; uniform float uHeat, uFlash, uMirror;
out vec4 o;
void main(){
  vec3 N = normalize(vN);
  vec3 V = normalize(uEye - vW);
  if (dot(N, V) < 0.0 && vSide > 0.5 && vSide < 1.5) N = -N;
  vec3 base;
  if (vSide < 0.5) base = texture(uTex, vUv).rgb;
  else if (vSide < 1.5) base = vec3(0.95, 0.965, 1.0) * mix(0.5, 1.0, smoothstep(0.2, 0.8, vY));
  else base = vec3(0.97, 0.98, 1.0);
  vec3 L1 = normalize(vec3(-0.55, 0.85, 0.75));
  vec3 L2 = normalize(vec3(0.85, 0.35, 0.35));
  float d1 = max(dot(N, L1), 0.0), d2 = max(dot(N, L2), 0.0);
  vec3 amb = mix(vec3(0.70, 0.75, 0.86), vec3(0.98, 0.99, 1.0), N.y * 0.5 + 0.5);
  vec3 col = base * (amb * 0.62 + vec3(1.0) * d1 * 0.42 + vec3(0.85, 0.9, 1.0) * d2 * 0.16);
  // l'émail : reflets nets, bord lumineux, une fenêtre douce qui se reflète
  float s1 = pow(max(dot(N, normalize(L1 + V)), 0.0), 110.0);
  float s2 = pow(max(dot(N, normalize(L2 + V)), 0.0), 60.0);
  float fr = pow(1.0 - max(dot(N, V), 0.0), 3.0);
  vec3 R = reflect(-V, N);
  vec3 env = mix(vec3(0.72, 0.8, 0.95), vec3(1.0), smoothstep(-0.3, 0.7, R.y));
  float box = smoothstep(0.22, 0.0, abs(R.x + 0.38)) * smoothstep(0.05, 0.45, R.y);
  col += vec3(1.0) * (s1 * 0.95 + s2 * 0.3) + env * fr * 0.3 + vec3(1.0) * box * 0.28;
  // l'intérieur prend la couleur du liquide qui chauffe
  if (vSide > 0.5 && vSide < 1.5) col += vec3(0.15, 0.35, 1.0) * (uHeat * 0.18 + uFlash * 0.6) * smoothstep(0.5, 0.75, vY);
  col += vec3(0.5, 0.65, 1.0) * uFlash * 0.25;
  o = vec4(col, 1.0);
}`
const LIQ_VS = `#version 300 es
in vec2 aP;
uniform mat4 uProj, uView; uniform float uY, uR, uMirror;
out vec2 vP;
void main(){
  vP = aP;
  vec3 w = vec3(aP.x * uR, uY, aP.y * uR);
  if (uMirror > 0.5) w.y = -w.y;
  gl_Position = uProj * uView * vec4(w, 1.0);
}`
const LIQ_FS = `#version 300 es
precision highp float;
in vec2 vP;
uniform float uTime, uHeat, uFlash, uSpin;
uniform vec3 uRings[4];
out vec4 o;
void main(){
  float r = length(vP);
  float a = atan(vP.y, vP.x);
  float sw = sin(a * 5.0 + r * 13.0 - uSpin * 3.0);
  float sw2 = sin(a * 3.0 - r * 9.0 - uSpin * 2.0 + 1.7);
  vec3 deep = vec3(0.04, 0.22, 0.86), lite = vec3(0.38, 0.74, 1.0);
  vec3 col = mix(deep, lite, pow(1.0 - r, 1.3));
  col += vec3(0.75, 0.88, 1.0) * smoothstep(0.55, 1.0, sw) * (0.18 + 0.4 * uHeat) * (0.3 + r);
  col += vec3(0.6, 0.8, 1.0) * smoothstep(0.7, 1.0, sw2) * 0.12 * (1.0 + uHeat);
  // le reflet de la lumière sur le liquide
  col += vec3(1.0) * smoothstep(0.32, 0.0, length(vP - vec2(-0.32, -0.28))) * 0.45;
  // spirale au centre quand ça bout
  col += vec3(1.0) * uHeat * 0.35 * smoothstep(0.85, 1.0, sin(a + r * 18.0 - uSpin * 5.0)) * (1.0 - r);
  for (int i = 0; i < 4; i++) {
    vec3 R = uRings[i];
    if (R.z < 1.0) {
      float d = abs(length(vP - R.xy) - R.z * 0.75);
      col += vec3(1.0) * (1.0 - R.z) * smoothstep(0.035, 0.0, d) * 0.9;
    }
  }
  col *= mix(1.0, 0.72, smoothstep(0.82, 1.0, r));
  col += vec3(0.8, 0.9, 1.0) * uFlash * 0.9;
  o = vec4(col, 1.0);
}`
const FLOOR_VS = `#version 300 es
in vec2 aP;
uniform mat4 uProj, uView;
out vec2 vP;
void main(){ vP = aP * 4.5; gl_Position = uProj * uView * vec4(vP.x, 0.0, vP.y, 1.0); }`
const FLOOR_FS = `#version 300 es
precision highp float;
in vec2 vP;
uniform float uHeat, uFlash;
uniform vec2 uVp;
out vec4 o;
void main(){
  float d = length(vP);
  // les bords de l'écran (gauche, droite, bas) : le sol et son reflet se fondent dans le blanc de la page
  vec2 sc = gl_FragCoord.xy / uVp;
  float side = 1.0 - smoothstep(0.0, 0.24, min(sc.x, 1.0 - sc.x));
  float low = 1.0 - smoothstep(0.04, 0.4, sc.y);
  // un grand plateau de porcelaine sous la marmite : anneaux bleus, une frise de vagues, puis le blanc
  vec3 blue = vec3(0.11, 0.29, 0.84);
  vec3 col = vec3(0.975, 0.982, 1.0);
  float ang = atan(vP.y, vP.x);
  float px = fwidth(d) * 1.2;
  float ink = 0.0;
  ink += 1.0 - smoothstep(0.0, px + 0.006, abs(d - 0.98));
  ink += (1.0 - smoothstep(0.0, px + 0.003, abs(d - 1.03))) * 0.7;
  ink += (1.0 - smoothstep(0.0, px + 0.003, abs(d - 1.62))) * 0.7;
  ink += 1.0 - smoothstep(0.0, px + 0.008, abs(d - 1.68));
  // la frise : des vagues en arcs, comme sur la marmite
  float N = 40.0;
  float cell = fract(ang / 6.28318 * N) - 0.5;
  vec2 q = vec2(cell * 6.28318 * 1.33 / N, d - 1.28);
  float arc = abs(length(q) - 0.085);
  float arc2 = abs(length(q) - 0.05);
  float band = step(1.2, d) * step(d, 1.42) * step(0.0, q.y + 0.01);
  ink += (1.0 - smoothstep(0.0, px + 0.006, arc)) * band;
  ink += (1.0 - smoothstep(0.0, px + 0.004, arc2)) * band * 0.7;
  // des points entre les anneaux extérieurs
  float dots = fract(ang / 6.28318 * 72.0) - 0.5;
  ink += (1.0 - smoothstep(0.012, 0.012 + px, length(vec2(dots * 6.28318 * 1.5 / 72.0, d - 1.5)))) * 0.8;
  col = mix(col, blue, clamp(ink, 0.0, 1.0) * 0.55);
  // une lueur bleue très douce au centre, l'ombre de contact sous la marmite
  col = mix(col, vec3(0.86, 0.91, 1.0), (1.0 - smoothstep(0.0, 1.0, d)) * 0.5);
  float sh = (1.0 - smoothstep(0.1, 0.8, d)) * 0.3;
  col *= 1.0 - sh;
  col += vec3(0.1, 0.25, 0.9) * (uHeat * 0.12 + uFlash * 0.4) * (1.0 - smoothstep(0.0, 1.3, d));
  float a = (1.0 - smoothstep(1.75, 3.1, d)) * 0.9;
  col = mix(col, vec3(1.0), max(side, low));
  a = mix(a, 1.0, low);
  o = vec4(col, a);
}`
const PT_VS = `#version 300 es
in vec3 aPos; in vec4 aCol; in float aSize; in float aKind;
uniform mat4 uProj, uView; uniform float uScale;
out vec4 vCol; out float vKind;
void main(){
  vCol = aCol; vKind = aKind;
  gl_Position = uProj * uView * vec4(aPos, 1.0);
  gl_PointSize = aSize * uScale / gl_Position.w;
}`
const PT_FS = `#version 300 es
precision highp float;
in vec4 vCol; in float vKind;
out vec4 o;
void main(){
  float d = length(gl_PointCoord - 0.5) * 2.0;
  if (d > 1.0) discard;
  float a = vKind < 0.5 ? (1.0 - smoothstep(0.0, 1.0, d)) : vKind < 1.5 ? smoothstep(0.55, 0.75, d) * (1.0 - smoothstep(0.85, 1.0, d)) + 0.12 : 1.0 - smoothstep(0.3, 1.0, d);
  o = vec4(vCol.rgb, vCol.a * a);
}`
const CARD_VS = `#version 300 es
in vec2 aC;
uniform mat4 uProj, uView; uniform vec3 uCenter, uRight, uUp; uniform vec2 uSize;
out vec2 vUv;
void main(){
  vUv = vec2(aC.x + 0.5, 0.5 - aC.y);
  vec3 w = uCenter + uRight * aC.x * uSize.x + uUp * aC.y * uSize.y;
  gl_Position = uProj * uView * vec4(w, 1.0);
}`
const CARD_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTex; uniform float uAlpha;
out vec4 o;
void main(){
  vec4 c = texture(uTex, vUv);
  if (c.a * uAlpha < 0.04) discard;
  o = vec4(c.rgb, c.a * uAlpha);
}`

/* ---------------- la scène ---------------- */

export function mountCauldron3D(host: HTMLElement, ings: Ingredient[]): Cauldron3D | null {
  const cv = document.createElement('canvas')
  cv.className = 'cd3-cv'
  cv.setAttribute('aria-hidden', 'true')
  const ctx = cv.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: true })
  if (!ctx) return null
  const gl: WebGL2RenderingContext = ctx
  host.append(cv)
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches

  const shader = (vs: string, fs: string) => {
    const p = gl.createProgram()!
    for (const [type, src] of [
      [gl.VERTEX_SHADER, vs],
      [gl.FRAGMENT_SHADER, fs],
    ] as const) {
      const s = gl.createShader(type)!
      gl.shaderSource(s, src)
      gl.compileShader(s)
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.warn('cauldron3d', gl.getShaderInfoLog(s))
      gl.attachShader(p, s)
    }
    gl.linkProgram(p)
    const u: Record<string, WebGLUniformLocation | null> = {}
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) as number
    for (let i = 0; i < n; i++) {
      const name = gl.getActiveUniform(p, i)!.name.replace(/\[0\]$/, '')
      u[name] = gl.getUniformLocation(p, name)
    }
    return { p, u }
  }
  const attr = (prog: WebGLProgram, name: string, data: Float32Array, size: number) => {
    const loc = gl.getAttribLocation(prog, name)
    if (loc < 0) return
    const b = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, b)
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW)
    gl.enableVertexAttribArray(loc)
    gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0)
  }

  const potP = shader(POT_VS, POT_FS)
  const liqP = shader(LIQ_VS, LIQ_FS)
  const floorP = shader(FLOOR_VS, FLOOR_FS)
  const ptP = shader(PT_VS, PT_FS)
  const cardP = shader(CARD_VS, CARD_FS)

  /* --- la marmite : le profil tourné, plus trois pieds --- */
  const pot: Mesh = (() => {
    const prof = profile()
    const SEG = 96
    const pos: number[] = []
    const nor: number[] = []
    const uv: number[] = []
    const side: number[] = []
    // normale 2D de chaque point du profil (perpendiculaire à la courbe)
    const n2 = prof.map((_p, i) => {
      const a = prof[Math.max(0, i - 1)]
      const b = prof[Math.min(prof.length - 1, i + 1)]
      const tr = b.r - a.r
      const ty = b.y - a.y
      const l = Math.hypot(tr, ty) || 1
      return { r: ty / l, y: -tr / l }
    })
    const vert = (i: number, k: number) => {
      const p = prof[i]
      const a = (k / SEG) * Math.PI * 2
      const c = Math.cos(a)
      const s = Math.sin(a)
      pos.push(p.r * c, p.y, p.r * s)
      nor.push(n2[i].r * c, n2[i].y, n2[i].r * s)
      uv.push(k / SEG, Math.min(1, Math.max(0, (p.y - 0.1) / 0.77)))
      side.push(p.inside ? 1 : 0)
    }
    for (let i = 0; i < prof.length - 1; i++)
      for (let k = 0; k < SEG; k++) {
        // deux triangles par case
        for (const [ii, kk] of [
          [i, k],
          [i + 1, k],
          [i + 1, k + 1],
          [i, k],
          [i + 1, k + 1],
          [i, k + 1],
        ])
          vert(ii, kk)
      }
    // trois pieds : des petites boules aplaties
    for (let f = 0; f < 3; f++) {
      const a0 = (f / 3) * Math.PI * 2 + Math.PI / 2
      const cx = Math.cos(a0) * 0.37
      const cz = Math.sin(a0) * 0.37
      const R = [0.1, 0.085, 0.1]
      const ST = 14
      const sv = (i: number, j: number) => {
        const th = (i / ST) * Math.PI
        const ph = (j / ST) * Math.PI * 2
        const nx = Math.sin(th) * Math.cos(ph)
        const ny = Math.cos(th)
        const nz = Math.sin(th) * Math.sin(ph)
        pos.push(cx + nx * R[0], 0.085 + ny * R[1], cz + nz * R[2])
        nor.push(nx, ny, nz)
        uv.push(0, 0)
        side.push(2)
      }
      for (let i = 0; i < ST; i++)
        for (let j = 0; j < ST; j++)
          for (const [ii, jj] of [
            [i, j],
            [i + 1, j],
            [i + 1, j + 1],
            [i, j],
            [i + 1, j + 1],
            [i, j + 1],
          ])
            sv(ii, jj)
    }
    const vao = gl.createVertexArray()!
    gl.bindVertexArray(vao)
    attr(potP.p, 'aPos', new Float32Array(pos), 3)
    attr(potP.p, 'aNor', new Float32Array(nor), 3)
    attr(potP.p, 'aUv', new Float32Array(uv), 2)
    attr(potP.p, 'aSide', new Float32Array(side), 1)
    return { vao, count: pos.length / 3 }
  })()

  const tex = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D, tex)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, paintTexture())
  gl.generateMipmap(gl.TEXTURE_2D)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)

  /* --- le liquide (un disque) et le sol (un carré) --- */
  const disc: Mesh = (() => {
    const d: number[] = []
    const N = 72
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2
      const b = ((i + 1) / N) * Math.PI * 2
      d.push(0, 0, Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b))
    }
    const vao = gl.createVertexArray()!
    gl.bindVertexArray(vao)
    attr(liqP.p, 'aP', new Float32Array(d), 2)
    return { vao, count: d.length / 2 }
  })()
  const quad = new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1])
  const floor: Mesh = (() => {
    const vao = gl.createVertexArray()!
    gl.bindVertexArray(vao)
    attr(floorP.p, 'aP', quad, 2)
    return { vao, count: 6 }
  })()
  const cardQuad: Mesh = (() => {
    const vao = gl.createVertexArray()!
    gl.bindVertexArray(vao)
    attr(cardP.p, 'aC', new Float32Array([-0.5, -0.5, 0.5, -0.5, 0.5, 0.5, -0.5, -0.5, 0.5, 0.5, -0.5, 0.5]), 2)
    return { vao, count: 6 }
  })()

  /* --- les particules (bulles, vapeur, gouttes, étincelles) : réécrites à chaque image --- */
  const MAXP = 600
  const pPos = new Float32Array(MAXP * 3)
  const pCol = new Float32Array(MAXP * 4)
  const pSize = new Float32Array(MAXP)
  const pKind = new Float32Array(MAXP)
  const ptVao = gl.createVertexArray()!
  gl.bindVertexArray(ptVao)
  const dyn = (name: string, data: Float32Array, size: number) => {
    const b = gl.createBuffer()!
    gl.bindBuffer(gl.ARRAY_BUFFER, b)
    gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW)
    const loc = gl.getAttribLocation(ptP.p, name)
    gl.enableVertexAttribArray(loc)
    gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0)
    return () => {
      gl.bindBuffer(gl.ARRAY_BUFFER, b)
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, data)
    }
  }
  const upPos = dyn('aPos', pPos, 3)
  const upCol = dyn('aCol', pCol, 4)
  const upSize = dyn('aSize', pSize, 1)
  const upKind = dyn('aKind', pKind, 1)
  interface P {
    x: number
    y: number
    z: number
    vx: number
    vy: number
    vz: number
    life: number
    max: number
    size: number
    grow: number
    kind: number
    c: [number, number, number, number]
    g: number
  }
  const parts: P[] = []
  const add = (p: Partial<P> & { x: number; y: number; z: number }) => {
    if (parts.length >= MAXP) return
    parts.push({ vx: 0, vy: 0, vz: 0, life: 0, max: 1, size: 0.04, grow: 0, kind: 0, c: [1, 1, 1, 1], g: 0, ...p })
  }

  /* --- les cartes : une texture par ingrédient --- */
  const font = getComputedStyle(document.body).fontFamily || 'sans-serif'
  interface Card {
    tex: WebGLTexture
    w: number
    h: number
    a0: number
    y0: number
    state: 'orbit' | 'fly' | 'gone' | 'back'
    t: number
    delay: number
    from: V3
    alpha: number
    done?: () => void
  }
  const cards: Card[] = ings.map((ing, i) => {
    const t = gl.createTexture()!
    const upload = (pic: HTMLImageElement | null) => {
      const c = cardCanvas(ing, pic, font)
      gl.bindTexture(gl.TEXTURE_2D, t)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c)
      gl.generateMipmap(gl.TEXTURE_2D)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
      card.h = card.w * (c.height / c.width)
    }
    const card: Card = { tex: t, w: 0.78, h: 0.25, a0: (i / ings.length) * Math.PI * 2 + 0.4, y0: 0.5 + (i % 2 ? 0.3 : 0) + (i % 3) * 0.05, state: 'orbit', t: 0, delay: 0, from: [0, 0, 0], alpha: 1 }
    upload(null)
    if (ing.image) {
      const img = new Image()
      img.crossOrigin = 'anonymous'
      img.onload = () => {
        try {
          upload(img)
        } catch {
          /* image d'un autre site sans autorisation : la carte reste sans photo */
        }
      }
      img.src = ing.image
    }
    return card
  })

  /* --- caméra, taille, souris --- */
  let W = 0
  let H = 0
  let dpr = 1
  const size = () => {
    const r = host.getBoundingClientRect()
    dpr = Math.min(1.75, devicePixelRatio || 1)
    W = r.width
    H = r.height
    cv.width = Math.round(W * dpr)
    cv.height = Math.round(H * dpr)
  }
  size()
  const ro = new ResizeObserver(size)
  ro.observe(host)
  let mx = 0
  let my = 0
  let tmx = 0
  let tmy = 0
  let potYaw = 0
  let spinV = 0.12
  let drag: number | null = null
  const onMove = (e: PointerEvent) => {
    const r = host.getBoundingClientRect()
    tmx = Math.max(-1, Math.min(1, ((e.clientX - r.left) / r.width) * 2 - 1))
    tmy = Math.max(-1, Math.min(1, ((e.clientY - r.top) / r.height) * 2 - 1))
    if (drag != null) {
      spinV = (e.clientX - drag) * 0.02
      drag = e.clientX
    }
  }
  const onDown = (e: PointerEvent) => {
    if ((e.target as HTMLElement).closest('button, a')) return
    drag = e.clientX
  }
  const onUp = () => (drag = null)
  window.addEventListener('pointermove', onMove, { passive: true })
  host.addEventListener('pointerdown', onDown)
  window.addEventListener('pointerup', onUp)

  let mode: Mode = 'idle'
  let heat = 0
  let flash = 0
  let spin = 0
  const rings: [number, number, number][] = []
  let visible = true
  let raf = 0
  const io = new IntersectionObserver(([e]) => {
    visible = e.isIntersecting
    if (visible && !raf) raf = requestAnimationFrame(frame)
  })
  io.observe(host)

  const mouth: V3 = [0, LIQ_Y + 0.04, 0]
  const splash = () => {
    rings.push([rnd(-0.25, 0.25), rnd(-0.25, 0.25), 0])
    if (rings.length > 4) rings.shift()
    for (let i = 0; i < 16; i++) {
      const a = rnd(0, Math.PI * 2)
      const v = rnd(0.3, 0.7)
      add({ x: Math.cos(a) * 0.1, y: LIQ_Y, z: Math.sin(a) * 0.1, vx: Math.cos(a) * v * 0.5, vy: rnd(0.9, 1.6) * Math.sqrt(tall), vz: Math.sin(a) * v * 0.5, max: 0.8, size: rnd(0.03, 0.05), g: 4, kind: 2, c: [0.55, 0.8, 1, 0.95] })
    }
  }

  let ring = 1.22
  let cardK = 1
  let tall = 1
  let t0 = performance.now()
  let clock = 0
  function frame(now: number) {
    raf = 0
    const dt = Math.min(0.05, (now - t0) / 1000)
    t0 = now
    clock += dt
    heat += ((mode === 'idle' ? 0 : 1) - heat) * Math.min(1, dt * 2)
    flash = Math.max(0, flash - dt * 1.4)
    spin += dt * (0.5 + heat * 2.8)
    mx += (tmx - mx) * Math.min(1, dt * 3)
    my += (tmy - my) * Math.min(1, dt * 3)
    if (drag == null) spinV += ((reduce ? 0 : 0.12) - spinV) * Math.min(1, dt * 1.5)
    potYaw += spinV * dt
    for (const r of rings) r[2] += dt * 0.9

    // la caméra : un peu au-dessus, elle tourne autour selon la souris ; on recule sur un écran étroit
    const aspect = W / Math.max(1, H)
    const narrow = aspect < 0.9
    const fov = ((narrow ? 44 : 30) * Math.PI) / 180
    const hfov = 2 * Math.atan(Math.tan(fov / 2) * aspect)
    ring = narrow ? 0.8 : 1.22
    cardK = narrow ? 0.66 : 1
    tall = narrow ? 1.7 : 1
    const dist = Math.max(narrow ? 2.2 : 3.4, (ring + (narrow ? 0.34 : 0.55)) / Math.tan(hfov / 2))
    const yaw = mx * 0.32
    const pitch = 0.36 + my * 0.06
    const at: V3 = [0, 0.5, 0]
    const eye: V3 = [Math.sin(yaw) * Math.cos(pitch) * dist, at[1] + Math.sin(pitch) * dist, Math.cos(yaw) * Math.cos(pitch) * dist]
    const proj = perspective(fov, aspect, 0.1, 40)
    // téléphone : l'image glisse vers le haut (la marmite monte), sans changer l'angle de vue
    if (narrow) proj[9] = -0.28
    const view = lookAt(eye, at, [0, 1, 0])
    const fwd = norm(sub(at, eye))
    const right = norm(cross(fwd, [0, 1, 0]))
    const up = cross(right, fwd)

    // particules : bulles à la surface, vapeur au-dessus, (gouttes et étincelles ajoutées ailleurs)
    if (!reduce && Math.random() < dt * (3 + heat * 40)) {
      const a = rnd(0, Math.PI * 2)
      const r = Math.sqrt(Math.random()) * LIQ_R * 0.85
      add({ x: Math.cos(a) * r, y: LIQ_Y + 0.005, z: Math.sin(a) * r, vy: 0.04 * tall, max: rnd(0.5, 0.9) * tall, size: rnd(0.025, 0.05 + heat * 0.03), grow: 0.04, kind: 1, c: [1, 1, 1, 0.9] })
    }
    if (!reduce && Math.random() < dt * (1.5 + heat * 14)) {
      add({ x: rnd(-0.3, 0.3), y: LIQ_Y + 0.05, z: rnd(-0.3, 0.3), vx: rnd(-0.05, 0.05), vy: rnd(0.25, 0.45 + heat * 0.4) * tall, max: rnd(1.8, 2.8) * tall, size: rnd(0.25, 0.4), grow: 0.35, kind: 0, c: [0.92, 0.95, 1, (0.13 + heat * 0.1) / (tall * tall)] })
    }
    if (!reduce && Math.random() < dt * 5) {
      const a = rnd(0, Math.PI * 2)
      const r = rnd(1.1, 2.2)
      add({ x: Math.cos(a) * r, y: rnd(0, 0.4), z: Math.sin(a) * r, vy: rnd(0.08, 0.18), vx: rnd(-0.02, 0.02), max: rnd(4, 7), size: rnd(0.025, 0.045), kind: 0, c: [0.45, 0.62, 1, 0.55] })
    }
    let n = 0
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i]
      p.life += dt
      if (p.life > p.max) {
        parts.splice(i, 1)
        continue
      }
      p.vy -= p.g * dt
      p.x += p.vx * dt
      p.y += p.vy * dt
      p.z += p.vz * dt
      p.size += p.grow * dt
      const k = p.life / p.max
      pPos.set([p.x, p.y, p.z], n * 3)
      pCol.set([p.c[0], p.c[1], p.c[2], p.c[3] * (p.kind === 0 ? Math.sin(k * Math.PI) : 1 - k * k)], n * 4)
      pSize[n] = p.size
      pKind[n] = p.kind
      n++
    }

    gl.viewport(0, 0, cv.width, cv.height)
    gl.clearColor(0, 0, 0, 0)
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    gl.enable(gl.DEPTH_TEST)
    gl.disable(gl.CULL_FACE)
    gl.disable(gl.BLEND)
    const model = rotY(potYaw)

    const drawPot = (mirror: number) => {
      gl.useProgram(potP.p)
      gl.uniformMatrix4fv(potP.u.uProj, false, proj)
      gl.uniformMatrix4fv(potP.u.uView, false, view)
      gl.uniformMatrix4fv(potP.u.uModel, false, model)
      gl.uniform1f(potP.u.uMirror, mirror)
      gl.uniform3fv(potP.u.uEye, eye)
      gl.uniform1f(potP.u.uHeat, heat)
      gl.uniform1f(potP.u.uFlash, flash)
      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D, tex)
      gl.uniform1i(potP.u.uTex, 0)
      gl.bindVertexArray(pot.vao)
      gl.drawArrays(gl.TRIANGLES, 0, pot.count)
      gl.useProgram(liqP.p)
      gl.uniformMatrix4fv(liqP.u.uProj, false, proj)
      gl.uniformMatrix4fv(liqP.u.uView, false, view)
      gl.uniform1f(liqP.u.uY, LIQ_Y)
      gl.uniform1f(liqP.u.uR, LIQ_R)
      gl.uniform1f(liqP.u.uMirror, mirror)
      gl.uniform1f(liqP.u.uTime, clock)
      gl.uniform1f(liqP.u.uSpin, spin)
      gl.uniform1f(liqP.u.uHeat, heat)
      gl.uniform1f(liqP.u.uFlash, flash)
      const rv = new Float32Array(12).fill(2)
      rings.forEach((r, i) => rv.set(r, i * 3))
      gl.uniform3fv(liqP.u.uRings, rv)
      gl.bindVertexArray(disc.vao)
      gl.drawArrays(gl.TRIANGLES, 0, disc.count)
    }
    // 1. le reflet dans le sol (la marmite à l'envers), 2. le sol par-dessus, un peu transparent, 3. la marmite
    drawPot(1)
    gl.enable(gl.BLEND)
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    gl.useProgram(floorP.p)
    gl.uniformMatrix4fv(floorP.u.uProj, false, proj)
    gl.uniformMatrix4fv(floorP.u.uView, false, view)
    gl.uniform1f(floorP.u.uHeat, heat)
    gl.uniform1f(floorP.u.uFlash, flash)
    gl.uniform2f(floorP.u.uVp, cv.width, cv.height)
    gl.bindVertexArray(floor.vao)
    gl.depthMask(false)
    gl.drawArrays(gl.TRIANGLES, 0, floor.count)
    gl.depthMask(true)
    gl.disable(gl.BLEND)
    gl.clear(gl.DEPTH_BUFFER_BIT)
    drawPot(0)

    // les cartes : elles tournent autour de la marmite, toujours face à nous ; en vol, elles plongent dedans
    gl.enable(gl.BLEND)
    gl.useProgram(cardP.p)
    gl.uniformMatrix4fv(cardP.u.uProj, false, proj)
    gl.uniformMatrix4fv(cardP.u.uView, false, view)
    gl.bindVertexArray(cardQuad.vao)
    cards.forEach((c, i) => {
      const a = c.a0 + clock * (reduce ? 0 : 0.11)
      const bob = Math.sin(clock * 1.3 + i * 1.9) * 0.04
      const home: V3 = [Math.cos(a) * ring, c.y0 + bob, Math.sin(a) * ring]
      let p = home
      let s = 1
      let roll = 0
      if (c.state === 'fly') {
        c.t += dt
        const k = Math.min(1, Math.max(0, (c.t - c.delay) / 0.95))
        const e = ease(k)
        const mid: V3 = [(c.from[0] + mouth[0]) / 2, Math.max(c.from[1], mouth[1]) + 0.55, (c.from[2] + mouth[2]) / 2]
        const q = (u: number, v: number, w: number) => (1 - e) * (1 - e) * u + 2 * (1 - e) * e * v + e * e * w
        p = [q(c.from[0], mid[0], mouth[0]), q(c.from[1], mid[1], mouth[1]), q(c.from[2], mid[2], mouth[2])]
        s = 1 - e * 0.88
        roll = e * (i % 2 ? 1 : -1) * 0.45
        if (k < 0.01) c.from = home
        if (k >= 1) {
          c.state = 'gone'
          splash()
          c.done?.()
        }
      } else if (c.state === 'gone') return
      else if (c.state === 'back') {
        c.t += dt
        c.alpha = Math.min(1, Math.max(0, c.t / 0.6))
        s = 0.8 + 0.2 * c.alpha
        if (c.alpha >= 1) c.state = 'orbit'
      }
      const cr = Math.cos(roll)
      const sr = Math.sin(roll)
      const R: V3 = [right[0] * cr + up[0] * sr, right[1] * cr + up[1] * sr, right[2] * cr + up[2] * sr]
      const U: V3 = [up[0] * cr - right[0] * sr, up[1] * cr - right[1] * sr, up[2] * cr - right[2] * sr]
      gl.uniform3fv(cardP.u.uCenter, p)
      gl.uniform3fv(cardP.u.uRight, R)
      gl.uniform3fv(cardP.u.uUp, U)
      gl.uniform2f(cardP.u.uSize, c.w * s * cardK, c.h * s * cardK)
      gl.uniform1f(cardP.u.uAlpha, c.state === 'back' ? c.alpha : 1)
      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D, c.tex)
      gl.uniform1i(cardP.u.uTex, 0)
      gl.drawArrays(gl.TRIANGLES, 0, cardQuad.count)
    })

    // les particules par-dessus (sans écrire la profondeur)
    if (n) {
      gl.useProgram(ptP.p)
      gl.uniformMatrix4fv(ptP.u.uProj, false, proj)
      gl.uniformMatrix4fv(ptP.u.uView, false, view)
      gl.uniform1f(ptP.u.uScale, (cv.height / 2 / Math.tan(fov / 2)) * 1)
      gl.bindVertexArray(ptVao)
      upPos()
      upCol()
      upSize()
      upKind()
      gl.depthMask(false)
      gl.drawArrays(gl.POINTS, 0, n)
      gl.depthMask(true)
    }
    gl.disable(gl.BLEND)
    // la première image est prête : la scène apparaît en douceur (pas de flash)
    if (!cv.classList.contains('is-on')) requestAnimationFrame(() => cv.classList.add('is-on'))
    if (visible) raf = requestAnimationFrame(frame)
  }
  raf = requestAnimationFrame(frame)

  return {
    cook() {
      return new Promise<void>((done) => {
        const live = cards.filter((c) => c.state === 'orbit' || c.state === 'back')
        if (!live.length || reduce) {
          cards.forEach((c) => (c.state = 'gone'))
          return done()
        }
        let left = live.length
        live.forEach((c, i) => {
          c.state = 'fly'
          c.t = 0
          c.delay = i * 0.22
          c.done = () => {
            if (--left === 0) done()
          }
        })
      })
    },
    restore() {
      cards.forEach((c) => {
        if (c.state === 'gone') {
          c.state = 'back'
          c.t = -1.8
          c.alpha = 0
        }
      })
    },
    mode(m) {
      mode = m
      if (m === 'boom') {
        flash = 1
        for (let i = 0; i < 160; i++) {
          const a = rnd(0, Math.PI * 2)
          const up = rnd(1.6, 3.6) * Math.sqrt(tall)
          const out = rnd(0.3, 1.3)
          const gold = i % 4 === 0
          add({ x: Math.cos(a) * 0.15, y: LIQ_Y, z: Math.sin(a) * 0.15, vx: Math.cos(a) * out, vy: up, vz: Math.sin(a) * out, max: rnd(0.9, 1.6), size: rnd(0.03, 0.06), g: 3.2, kind: 2, c: gold ? [1, 0.82, 0.35, 1] : [0.45, 0.72, 1, 1] })
        }
        window.setTimeout(() => mode === 'boom' && (mode = 'idle'), 1300)
      }
    },
    destroy() {
      cancelAnimationFrame(raf)
      ro.disconnect()
      io.disconnect()
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      host.removeEventListener('pointerdown', onDown)
      cv.remove()
    },
  }
}
