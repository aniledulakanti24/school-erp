// Spreadsheet + photo-ZIP helpers for bulk ID card generation (all processing stays in the browser).
import { readSheet } from 'read-excel-file/browser'
import writeXlsxFile from 'write-excel-file/browser'
import { unzipSync } from 'fflate'
import { UPLOAD_COLUMNS, photoStem, type UploadKey } from './idcards'

export type SheetRow = Partial<Record<UploadKey, string>>

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')
const ALIASES: Record<string, UploadKey> = {
  admissionno: 'admissionNo', admissionnumber: 'admissionNo', admno: 'admissionNo', enrollmentno: 'admissionNo', enrolmentno: 'admissionNo', studentid: 'admissionNo', rollnumber: 'admissionNo',
  firstname: 'firstName', givenname: 'firstName', name: 'firstName', lastname: 'lastName', surname: 'lastName', familyname: 'lastName',
  section: 'section', class: 'section', classsection: 'section', batch: 'section',
  dateofbirth: 'dob', dob: 'dob', birthdate: 'dob', gender: 'gender', sex: 'gender', bloodgroup: 'bloodGroup', blood: 'bloodGroup',
  guardianname: 'guardianName', parentname: 'guardianName', fathername: 'guardianName', mothername: 'guardianName',
  guardianphone: 'guardianPhone', parentphone: 'guardianPhone', emergencyphone: 'guardianPhone', mobile: 'guardianPhone', phone: 'guardianPhone',
  address: 'address', apaarid: 'apaarId', apaar: 'apaarId', photo: 'photo', photofile: 'photo', photofilename: 'photo', image: 'photo',
}

const cellText = (v: unknown): string => {
  if (v === null || v === undefined) return ''
  if (v instanceof Date) return `${v.getUTCFullYear()}-${String(v.getUTCMonth() + 1).padStart(2, '0')}-${String(v.getUTCDate()).padStart(2, '0')}`
  if (typeof v === 'number') return Number.isInteger(v) ? String(v) : String(v)
  return String(v).trim()
}

function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  const delimiter = (text.split('\n')[0].match(/;/g)?.length ?? 0) > (text.split('\n')[0].match(/,/g)?.length ?? 0) ? ';' : ','
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++ }
      else if (ch === '"') quoted = false
      else cell += ch
    } else if (ch === '"') quoted = true
    else if (ch === delimiter) { row.push(cell); cell = '' }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++
      row.push(cell); rows.push(row); row = []; cell = ''
    } else cell += ch
  }
  if (cell || row.length) { row.push(cell); rows.push(row) }
  return rows.filter((r) => r.some((c) => c.trim()))
}

export interface ParsedSheet { rows: SheetRow[]; mapped: { header: string; key: UploadKey | null }[]; missingRequired: string[] }

export async function parseSheetFile(file: File): Promise<ParsedSheet> {
  let grid: unknown[][]
  if (/\.csv$/i.test(file.name) || file.type === 'text/csv') grid = parseCsv((await file.text()).replace(/^﻿/, ''))
  else if (/\.xlsx$/i.test(file.name)) grid = (await readSheet(file)) as unknown[][]
  else throw new Error('Upload an Excel (.xlsx) or CSV file. Older .xls files: open in Excel and “Save as .xlsx”.')
  // header row = first row that matches at least two known columns
  const headerIdx = grid.findIndex((r) => r.filter((c) => keyFor(cellText(c))).length >= 2)
  if (headerIdx < 0) throw new Error('Could not find a header row. Download the template and keep its first row.')
  const header = grid[headerIdx].map(cellText)
  const mapped = header.map((h) => ({ header: h, key: keyFor(h) }))
  const rows = grid.slice(headerIdx + 1).map((r) => {
    const o: SheetRow = {}
    mapped.forEach((m, i) => { if (m.key && !o[m.key]) o[m.key] = cellText(r[i]) })
    return o
  }).filter((o) => Object.values(o).some((v) => v))
  const present = new Set(mapped.map((m) => m.key))
  const missingRequired = UPLOAD_COLUMNS.filter((c) => c.required && !present.has(c.key)).map((c) => c.header)
  return { rows, mapped, missingRequired }
}

function keyFor(header: string): UploadKey | null {
  const n = norm(header)
  if (!n) return null
  return ALIASES[n] ?? UPLOAD_COLUMNS.find((c) => norm(c.header) === n)?.key ?? null
}

export async function downloadTemplate(prefill: SheetRow[] = [], fileName = 'id-card-upload-template.xlsx') {
  const headerStyle = { fontWeight: 'bold' as const, backgroundColor: '#E2E8F0' }
  const rows = prefill.length ? prefill : [Object.fromEntries(UPLOAD_COLUMNS.map((c) => [c.key, c.example])) as SheetRow]
  const data = [
    UPLOAD_COLUMNS.map((c) => ({ value: c.header + (c.required ? ' *' : ''), ...headerStyle })),
    ...rows.map((r) => UPLOAD_COLUMNS.map((c) => ({ value: r[c.key] ?? '', type: String }))),
  ]
  const instructions = [
    [{ value: 'How to fill this sheet', fontWeight: 'bold' as const }],
    [{ value: 'One row per learner. Columns marked * are required. Keep the header row unchanged.' }],
    [{ value: 'Existing learners are matched by Admission No and updated; unknown admission numbers create new learners (administrators only).' }],
    [{ value: 'Dates: YYYY-MM-DD (or DD/MM/YYYY). Gender: F, M or X. APAAR ID: 12 digits.' }],
    [{ value: 'Photos: put JPG/PNG files in one ZIP. Name each file after the admission number with / replaced by - (e.g. GPS/2026/0201 → GPS-2026-0201.jpg), or write the file name in the Photo File column.' }],
    [{ value: 'Photos are resized to passport size (3:4) automatically; a plain light background works best.' }],
    [],
    ...UPLOAD_COLUMNS.map((c) => [{ value: c.header, fontWeight: 'bold' as const }, { value: `${c.required ? 'Required' : 'Optional'}${'note' in c ? ` — ${c.note}` : ''}` }]),
  ]
  await writeXlsxFile([
    { data, sheet: 'Students', columns: UPLOAD_COLUMNS.map((c) => ({ width: Math.max(14, c.header.length + 4) })) },
    { data: instructions, sheet: 'Instructions', columns: [{ width: 22 }, { width: 110 }] },
  ]).toFile(fileName)
}

/** Unzips image files from a photo archive (guarding against oversized / bomb archives). */
export function readPhotoZip(buffer: ArrayBuffer) {
  let total = 0
  const files = unzipSync(new Uint8Array(buffer), {
    filter: (f) => {
      if (!/\.(jpe?g|png|webp)$/i.test(f.name) || f.name.includes('__MACOSX')) return false
      if (f.originalSize > 8 * 1024 * 1024) return false
      total += f.originalSize
      return total < 400 * 1024 * 1024
    },
  })
  return Object.entries(files).map(([path, bytes]) => ({ name: path.split('/').pop()!, bytes }))
}

/** Center-top crop to 3:4 and downscale to a compact JPEG suitable for card printing at 300 dpi. */
export async function toCardPhoto(blob: Blob, maxW = 300): Promise<string> {
  const bmp = await createImageBitmap(blob)
  const targetRatio = 3 / 4
  let sw = bmp.width
  let sh = bmp.height
  if (sw / sh > targetRatio) sw = Math.round(sh * targetRatio)
  else sh = Math.round(sw / targetRatio)
  const sx = Math.round((bmp.width - sw) / 2)
  const sy = Math.round(Math.max(0, (bmp.height - sh) * 0.25)) // keep faces: bias towards the top
  const w = Math.min(maxW, sw)
  const h = Math.round(w / targetRatio)
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')!
  ctx.drawImage(bmp, sx, sy, sw, sh, 0, 0, w, h)
  bmp.close()
  return canvas.toDataURL('image/jpeg', 0.82)
}

export const mimeFor = (name: string) => (/\.png$/i.test(name) ? 'image/png' : /\.webp$/i.test(name) ? 'image/webp' : 'image/jpeg')
export { photoStem }

/** Any spreadsheet as a plain grid of text cells (CSV or .xlsx), processed in the browser. */
export async function readGrid(file: File): Promise<string[][]> {
  let grid: unknown[][]
  if (/\.csv$/i.test(file.name) || file.type === 'text/csv') grid = parseCsv((await file.text()).replace(/^﻿/, ''))
  else if (/\.xlsx$/i.test(file.name)) grid = (await readSheet(file)) as unknown[][]
  else throw new Error('Upload an Excel (.xlsx) or CSV file. Older .xls files: open in Excel and “Save as .xlsx”.')
  return grid.map((r) => r.map(cellText)).filter((r) => r.some((c) => c))
}

/** Writes a simple template workbook: one header row (required columns marked *), example rows and an instructions sheet. */
export async function writeTemplate(fileName: string, sheet: string, cols: { header: string; required?: boolean; example: string; note?: string }[], notes: string[]) {
  const head = cols.map((c) => ({ value: c.header + (c.required ? ' *' : ''), fontWeight: 'bold' as const, backgroundColor: '#E2E8F0' }))
  const ex = cols.map((c) => ({ value: c.example, type: String }))
  await writeXlsxFile([
    { data: [head, ex], sheet, columns: cols.map((c) => ({ width: Math.max(14, c.header.length + 4) })) },
    { data: [[{ value: 'How to fill this sheet', fontWeight: 'bold' as const }], ...notes.map((n) => [{ value: n }]), [], ...cols.map((c) => [{ value: c.header, fontWeight: 'bold' as const }, { value: `${c.required ? 'Required' : 'Optional'}${c.note ? ` — ${c.note}` : ''}` }])], sheet: 'Instructions', columns: [{ width: 24 }, { width: 100 }] },
  ]).toFile(fileName)
}
