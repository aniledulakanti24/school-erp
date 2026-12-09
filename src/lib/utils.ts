import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export const initials = (name: string) =>
  name
    .replace(/^Dr\.\s*/, '')
    .split(/\s+/)
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase()

export const todayIso = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export const isoWeekday = (d: Date) => ((d.getDay() + 6) % 7) + 1

export function ageFrom(dob: string) {
  const d = new Date(dob)
  const now = new Date()
  let age = now.getFullYear() - d.getFullYear()
  if (now.getMonth() < d.getMonth() || (now.getMonth() === d.getMonth() && now.getDate() < d.getDate())) age--
  return age
}

/** Absolute URL of an in-app route, honouring the deploy base path (e.g. GitHub Pages sub-folder). */
export const appUrl = (path: string) => `${location.origin}${import.meta.env.BASE_URL.replace(/\/$/, '')}${path}`

/** The same URL without the scheme, for display. */
export const appHostPath = (path: string) => appUrl(path).replace(/^https?:\/\//, '')

/** Router basename derived from the deploy base path. */
export const routerBase = import.meta.env.BASE_URL.replace(/\/$/, '') || '/'

/** Save text or bytes as a file in the browser. */
export function downloadFile(filename: string, content: string | Uint8Array, mime = 'text/plain') {
  const blob = new Blob([typeof content === 'string' && mime.startsWith('text/csv') ? `﻿${content}` : content as BlobPart], { type: `${mime};charset=utf-8` })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

/** Amount in words, Indian numbering (lakh, crore) — used on fee receipts. */
export function rupeesInWords(n: number) {
  const a = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen']
  const b = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety']
  const two = (x: number) => (x < 20 ? a[x] : `${b[Math.floor(x / 10)]}${x % 10 ? ` ${a[x % 10]}` : ''}`)
  const three = (x: number) => (x >= 100 ? `${a[Math.floor(x / 100)]} Hundred${x % 100 ? ` ${two(x % 100)}` : ''}` : two(x))
  const whole = Math.floor(n); const paise = Math.round((n - whole) * 100)
  if (!whole && !paise) return 'Zero only'
  const parts: string[] = []
  const crore = Math.floor(whole / 1e7); const lakh = Math.floor((whole % 1e7) / 1e5); const thousand = Math.floor((whole % 1e5) / 1e3); const rest = whole % 1e3
  if (crore) parts.push(`${three(crore)} Crore`)
  if (lakh) parts.push(`${two(lakh)} Lakh`)
  if (thousand) parts.push(`${two(thousand)} Thousand`)
  if (rest) parts.push(three(rest))
  return `${parts.join(' ')}${paise ? ` and ${two(paise)} Paise` : ''} only`
}

/** First name for greetings, skipping honorifics such as Dr., Prof., Mr. or Ms. */
export function firstName(full: string) {
  const parts = full.trim().split(/\s+/)
  return parts.find((p) => !/^(dr|prof|mr|mrs|ms|mx|sri|smt|shri)\.?$/i.test(p)) ?? parts[0] ?? ''
}

/** Local calendar date as YYYY-MM-DD (matches the server's isoDate). */
export const isoDate = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/** Rows of cells as CSV text (quoted, Windows line endings so Excel opens it cleanly). */
export const toCsv = (rows: (string | number | null | undefined)[][]) => rows.map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n')
