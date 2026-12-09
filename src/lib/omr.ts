// On-device OMR: printable answer sheet with four corner markers, and a scanner that finds the markers in a photo,
// corrects perspective with a homography and reads every bubble. Nothing leaves the device.

export const W = 1000
export const H = 1414
const FID = 44 // corner marker size
const FIDS: [number, number][] = [[40, 40], [W - 40 - FID, 40], [40, H - 40 - FID], [W - 40 - FID, H - 40 - FID]]
const R = 12 // bubble radius
const LETTERS = ['A', 'B', 'C', 'D']
export const MAX_Q = 40
export const rollBubble = (col: number, digit: number) => [130 + col * 52, 330 + digit * 40] as const
export const setBubble = (k: number) => [470 + k * 60, 330] as const
export const qBubble = (q: number, opt: number) => [(q < 20 ? 130 : 570) + 70 + opt * 56, 850 + (q % 20) * 25] as const

export interface SheetInfo { institution: string; title: string; course: string; section: string; questions: number }

/** Printable SVG of the answer sheet. Pass `fill` to draw a filled-in sheet (used for the in-browser sample). */
export function sheetSvg(info: SheetInfo, fill?: { roll: number; set: number; answers: (number | null)[] }) {
  const n = Math.min(MAX_Q, info.questions)
  const dot = (x: number, y: number, on: boolean, label?: string) => `<circle cx="${x}" cy="${y}" r="${R}" fill="${on ? '#111' : '#fff'}" stroke="#333" stroke-width="2"/>${label && !on ? `<text x="${x}" y="${y + 4}" font-size="11" text-anchor="middle" fill="#888">${label}</text>` : ''}`
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;')
  const rollDigits = fill ? String(fill.roll).padStart(3, '0').split('').map(Number) : []
  let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="Arial, sans-serif"><rect width="${W}" height="${H}" fill="#fff"/>`
  FIDS.forEach(([x, y]) => { s += `<rect x="${x}" y="${y}" width="${FID}" height="${FID}" fill="#000"/>` })
  s += `<text x="${W / 2}" y="140" font-size="30" font-weight="700" text-anchor="middle">${esc(info.institution)}</text><text x="${W / 2}" y="180" font-size="22" text-anchor="middle">${esc(info.title)} · ${esc(info.course)} · ${esc(info.section)}</text>`
  s += `<text x="110" y="280" font-size="18" font-weight="700">Roll number</text><text x="450" y="280" font-size="18" font-weight="700">Set</text><text x="600" y="280" font-size="15" fill="#555">Fill bubbles completely with a dark pen.</text>`
  for (let c = 0; c < 3; c++) for (let d = 0; d < 10; d++) { const [x, y] = rollBubble(c, d); s += dot(x, y, rollDigits[c] === d, String(d)) }
  ;['A', 'B'].forEach((l, k) => { const [x, y] = setBubble(k); s += dot(x, y, fill?.set === k, l) })
  s += `<text x="110" y="810" font-size="18" font-weight="700">Answers (${n} questions)</text>`
  for (let q = 0; q < n; q++) {
    const [x0, y] = qBubble(q, 0)
    s += `<text x="${x0 - 50}" y="${y + 5}" font-size="15" text-anchor="end">${q + 1}</text>`
    for (let o = 0; o < 4; o++) { const [x] = qBubble(q, o); s += dot(x, y, fill?.answers[q] === o, LETTERS[o]) }
  }
  return `${s}</svg>`
}

/** Render a filled sample sheet to a canvas with a slight tilt and noise, like a phone photo. */
export async function sampleImage(info: SheetInfo, fill: { roll: number; set: number; answers: (number | null)[] }): Promise<ImageData> {
  const img = new Image()
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(sheetSvg(info, fill))}`
  await img.decode()
  const c = document.createElement('canvas')
  c.width = 1100; c.height = 1500
  const g = c.getContext('2d')!
  g.fillStyle = '#d8d4cc'; g.fillRect(0, 0, c.width, c.height)
  g.translate(c.width / 2, c.height / 2); g.rotate(-0.035); g.scale(0.97, 0.99); g.translate(-W / 2, -H / 2)
  g.drawImage(img, 0, 0)
  const d = g.getImageData(0, 0, c.width, c.height)
  for (let i = 0; i < d.data.length; i += 4) { const n = (Math.random() - 0.5) * 40; d.data[i] += n; d.data[i + 1] += n; d.data[i + 2] += n }
  return d
}

/** Load a photo (File) into ImageData, downscaled for speed. */
export async function fileToImageData(file: File, maxW = 1400): Promise<ImageData> {
  const bmp = await createImageBitmap(file)
  const scale = Math.min(1, maxW / bmp.width)
  const c = document.createElement('canvas')
  c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale)
  const g = c.getContext('2d')!
  g.drawImage(bmp, 0, 0, c.width, c.height)
  return g.getImageData(0, 0, c.width, c.height)
}

function gray(d: ImageData) {
  const out = new Float32Array(d.width * d.height)
  for (let i = 0; i < out.length; i++) out[i] = 0.299 * d.data[i * 4] + 0.587 * d.data[i * 4 + 1] + 0.114 * d.data[i * 4 + 2]
  return out
}

/** Find the darkest square of ~marker size near each corner (integral image search). */
function findMarkers(g: Float32Array, w: number, h: number) {
  const ii = new Float64Array((w + 1) * (h + 1))
  for (let y = 0; y < h; y++) { let row = 0; for (let x = 0; x < w; x++) { row += 255 - g[y * w + x]; ii[(y + 1) * (w + 1) + x + 1] = ii[y * (w + 1) + x + 1] + row } }
  const box = (x: number, y: number, s: number) => ii[(y + s) * (w + 1) + x + s] - ii[y * (w + 1) + x + s] - ii[(y + s) * (w + 1) + x] + ii[y * (w + 1) + x]
  const s = Math.max(8, Math.round((Math.min(w, h) / W) * FID * 0.9))
  const corners = [[0, 0], [1, 0], [0, 1], [1, 1]] as const
  return corners.map(([cx, cy]) => {
    const x0 = cx ? Math.floor(w * 0.65) : 0, x1 = cx ? w - s : Math.floor(w * 0.35)
    const y0 = cy ? Math.floor(h * 0.7) : 0, y1 = cy ? h - s : Math.floor(h * 0.3)
    let best = -1; let bx = 0; let by = 0
    const step = Math.max(1, Math.floor(s / 6))
    for (let y = y0; y <= y1; y += step) for (let x = x0; x <= x1; x += step) {
      // dark inside, light ring around: rejects large dark backgrounds
      const inner = box(x, y, s)
      const pad = Math.floor(s / 2)
      const outer = x - pad >= 0 && y - pad >= 0 && x + s + pad < w && y + s + pad < h ? box(x - pad, y - pad, s + 2 * pad) - inner : inner
      const score = inner / (s * s) - (outer / ((s + 2 * pad) ** 2 - s * s)) * 0.9
      if (score > best) { best = score; bx = x; by = y }
    }
    return { x: bx + s / 2, y: by + s / 2, strength: best }
  })
}

/** Homography from 4 point pairs (layout → image), solved as an 8×8 linear system. */
function homography(src: [number, number][], dst: [number, number][]) {
  const A: number[][] = []; const b: number[] = []
  for (let i = 0; i < 4; i++) {
    const [x, y] = src[i]; const [u, v] = dst[i]
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u)
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v)
  }
  for (let c = 0; c < 8; c++) { // gaussian elimination with partial pivoting
    let p = c; for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r
    ;[A[c], A[p]] = [A[p], A[c]]; [b[c], b[p]] = [b[p], b[c]]
    for (let r = c + 1; r < 8; r++) { const f = A[r][c] / A[c][c]; for (let k = c; k < 8; k++) A[r][k] -= f * A[c][k]; b[r] -= f * b[c] }
  }
  const h = new Array(8).fill(0)
  for (let r = 7; r >= 0; r--) { let s = b[r]; for (let k = r + 1; k < 8; k++) s -= A[r][k] * h[k]; h[r] = s / A[r][r] }
  return (x: number, y: number) => { const d = h[6] * x + h[7] * y + 1; return [(h[0] * x + h[1] * y + h[2]) / d, (h[3] * x + h[4] * y + h[5]) / d] as const }
}

export interface ScanResult { roll: number | null; set: number | null; answers: (number | null)[]; confidence: number; markers: { x: number; y: number }[]; issues: string[] }

/** Read a photographed sheet. */
export function scanSheet(img: ImageData, questions: number): ScanResult {
  const g = gray(img)
  const { width: w, height: h } = img
  const m = findMarkers(g, w, h)
  const issues: string[] = []
  if (m.some((x) => x.strength < 60)) issues.push('Corner markers are faint — retake the photo with all four black squares visible')
  const src = FIDS.map(([x, y]) => [x + FID / 2, y + FID / 2] as [number, number])
  const map = homography(src, m.map((p) => [p.x, p.y] as [number, number]))
  const scale = Math.hypot(m[1].x - m[0].x, m[1].y - m[0].y) / (FIDS[1][0] - FIDS[0][0])
  const r = Math.max(2, R * 0.55 * scale)
  const dark = (lx: number, ly: number) => {
    const [cx, cy] = map(lx, ly)
    let sum = 0; let n = 0
    for (let y = Math.floor(cy - r); y <= cy + r; y++) for (let x = Math.floor(cx - r); x <= cx + r; x++) {
      if (x < 0 || y < 0 || x >= w || y >= h || (x - cx) ** 2 + (y - cy) ** 2 > r * r) continue
      sum += 255 - g[y * w + x]; n++
    }
    return n ? sum / n : 0
  }
  const margins: number[] = []
  const choose = (vals: number[]) => {
    const sorted = [...vals].sort((a, b) => b - a)
    const best = vals.indexOf(sorted[0])
    margins.push(sorted[0] - sorted[1])
    if (sorted[0] < 90) return null // blank
    if (sorted[1] > 90 && sorted[0] - sorted[1] < 40) return -1 // two filled
    return best
  }
  const digits = [0, 1, 2].map((c) => choose([...Array(10).keys()].map((d) => dark(...rollBubble(c, d)))))
  const set = choose([0, 1].map((k) => dark(...setBubble(k))))
  const answers = [...Array(Math.min(MAX_Q, questions)).keys()].map((q) => choose([0, 1, 2, 3].map((o) => dark(...qBubble(q, o)))))
  if (digits.some((d) => d === null || d === -1)) issues.push('Roll number is incomplete or has two bubbles in a column')
  const multi = answers.filter((a) => a === -1).length
  if (multi) issues.push(`${multi} question(s) have more than one bubble filled — scored as wrong`)
  const roll = digits.every((d) => d !== null && d >= 0) ? Number(digits.join('')) : null
  const confidence = Math.max(0, Math.min(1, (margins.reduce((a, x) => a + x, 0) / Math.max(1, margins.length)) / 160))
  return { roll, set: set === null || set < 0 ? null : set, answers: answers.map((a) => (a === null || a < 0 ? null : a)), confidence: Math.round(confidence * 100) / 100, markers: m, issues }
}

export const letter = (i: number | null) => (i === null ? null : LETTERS[i])
