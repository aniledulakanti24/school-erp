// Phase 5 mock API: seat allotment, accounting export, message delivery, MARC import, forums,
// adaptive paths, xAPI / SCORM, OID4VCI issuance, public REST API with keys and signed webhooks.
import { http } from 'msw'
import { getDb, persist } from './db'
import type { Db } from './seed'
import { ApiError, audit, auth, byTenant, handle, requireRole } from './handlers'
import { invoiceView } from './handlers-phase2'
import { WEBHOOK_EVENTS, emitWebhook } from './webhooks'
import { classAccess, learnerFor } from './handlers-phase3'
import { didOf, ensureIssued } from './handlers-phase3b'
import { signCredential, toHex, sha256, verifySignature } from '@/lib/vc'
import type { AllotmentRound, Application, ForumThread, MessageDelivery, Role, Tenant, User, VerifiableCredential } from '@/types'

const now = () => new Date().toISOString()
const rid = (p: string) => `${p}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
const hash01 = (s: string) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return ((h >>> 0) % 10000) / 10000 }
const randomToken = (bytes = 24) => toHex(crypto.getRandomValues(new Uint8Array(bytes)))

// ============ Seat allotment ============
const SHARES_IN_HE: Record<string, number> = { OPEN: 0.405, OBC: 0.27, SC: 0.15, ST: 0.075, EWS: 0.1 }
const SHARES_IN_SCHOOL: Record<string, number> = { OPEN: 0.75, RTE: 0.25 }
function defaultSeats(t: Tenant, level: string) {
  const total = level === 'UG' ? 60 : level === 'PG' ? 18 : level === 'PHD' ? 8 : 40
  const shares = t.country !== 'IN' ? { OPEN: 1 } : t.type === 'SCHOOL' ? SHARES_IN_SCHOOL : SHARES_IN_HE
  const seats = Object.fromEntries(Object.entries(shares).map(([k, v]) => [k, Math.round(total * v)]))
  return seats
}
const seatCategory = (c: string) => (['OBC', 'SC', 'ST', 'EWS', 'RTE'].includes(c) ? c : 'OPEN')
function merit(db: Db, programId: string) {
  const offeredIds = new Set(db.allotments.filter((r) => r.programId === programId && r.status === 'PUBLISHED').flatMap((r) => r.allotted.map((a) => a.applicationId)))
  return db.applications
    .filter((a) => a.programId === programId && typeof a.score === 'number' && ['DOCS_VERIFIED', 'ASSESSMENT'].includes(a.stage) && !offeredIds.has(a.id))
    .sort((a, b) => b.score! - a.score! || a.dob.localeCompare(b.dob)) // tie-break: older applicant first
}
function filled(db: Db, programId: string) {
  const out: Record<string, number> = {}
  db.allotments.filter((r) => r.programId === programId && r.status === 'PUBLISHED').forEach((r) => r.allotted.forEach((a) => {
    const app = db.applications.find((x) => x.id === a.applicationId)
    if (app && app.stage !== 'REJECTED') out[a.seat] = (out[a.seat] ?? 0) + 1
  }))
  return out
}

// ============ Messaging delivery ============
function recipientsFor(db: Db, a: { tenantId: string; audienceRoles: Role[]; sectionIds: string[] }) {
  const learners = db.learners.filter((l) => l.tenantId === a.tenantId && l.status === 'ACTIVE' && (!a.sectionIds.length || a.sectionIds.includes(l.sectionId)))
  const out: { name: string; phone?: string; email?: string }[] = []
  if (a.audienceRoles.includes('GUARDIAN')) learners.forEach((l) => l.guardians.slice(0, 1).forEach((g) => out.push({ name: g.name, phone: g.phone, email: g.email })))
  if (a.audienceRoles.includes('STUDENT')) learners.filter((l) => l.email || l.phone).forEach((l) => out.push({ name: `${l.firstName} ${l.lastName}`, phone: l.phone, email: l.email }))
  if (a.audienceRoles.includes('FACULTY')) db.staff.filter((s) => s.tenantId === a.tenantId).forEach((s) => out.push({ name: s.name, phone: s.phone, email: s.email }))
  return out
}
function outcome(seed: string, channel: MessageDelivery['channel'], to: string | undefined): Pick<MessageDelivery, 'status' | 'error'> {
  if (!to) return { status: 'FAILED', error: channel === 'EMAIL' ? 'No email address on file' : 'No mobile number on file' }
  const r = hash01(seed)
  if (r < 0.03) return { status: 'FAILED', error: channel === 'SMS' ? 'Number on DND / NCPR registry' : channel === 'WHATSAPP' ? 'Recipient has not opted in' : 'Mailbox full (soft bounce)' }
  if (r < 0.08) return { status: 'SENT' }
  if (channel === 'WHATSAPP' && r < 0.6) return { status: 'READ' }
  if (channel === 'EMAIL' && r < 0.4) return { status: 'READ' }
  return { status: 'DELIVERED' }
}
function ensureDeliveries(db: Db, tenantId: string) {
  let changed = false
  for (const a of byTenant(db.announcements, tenantId)) {
    const channels = a.channels.filter((c): c is MessageDelivery['channel'] => c !== 'APP')
    if (!channels.length || db.deliveries.some((d) => d.announcementId === a.id)) continue
    const people = recipientsFor(db, a)
    for (const ch of channels) people.forEach((p, i) => {
      const to = ch === 'EMAIL' ? p.email : p.phone
      db.deliveries.push({ id: `dl-${a.id}-${ch}-${i}`, tenantId, announcementId: a.id, recipient: p.name, to: to ?? '—', channel: ch,
        template: ch === 'SMS' ? `DLT 1107${String(Math.floor(hash01(a.id) * 1e9)).padStart(9, '0')}` : ch === 'WHATSAPP' ? 'school_announcement_v2 (utility)' : 'announcement.html',
        ...outcome(`${a.id}${ch}${i}`, ch, to), at: a.createdAt, attempts: 1 })
    })
    changed = true
  }
  if (changed) persist()
}

// ============ Adaptive path ============
const words = (s: string) => new Set(s.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter((w) => w.length > 3))
function overlap(a: Set<string>, b: Set<string>) { let n = 0; a.forEach((w) => b.has(w) && n++); return n / Math.max(1, Math.min(a.size, b.size)) }

// ============ Forum safeguarding ============
const CONTACT = /(\+?\d[\d\s-]{8,}\d)|([\w.+-]+@[\w-]+\.[\w.]+)/
const checkPost = (s: string) => { if (CONTACT.test(s)) throw new ApiError(400, 'For safety, posts cannot contain phone numbers or email addresses') }

// ============ OID4VCI ============
const b64u = {
  enc: (b: Uint8Array | string) => btoa(typeof b === 'string' ? unescape(encodeURIComponent(b)) : String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''),
  dec: (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), (c) => c.charCodeAt(0)),
}
const issuerUrl = (t: Tenant) => `${location.origin}/api/oid4vci/${t.id}`
const configId = (template: string) => `${template.toLowerCase()}_ldp_vc`
async function verifyProofJwt(jwt: string, audience: string, nonce: string) {
  const [h, p, s] = jwt.split('.')
  if (!h || !p || !s) throw new ApiError(400, 'invalid_proof: malformed JWT')
  const header = JSON.parse(new TextDecoder().decode(b64u.dec(h))) as { alg: string; typ: string; kid?: string; jwk?: JsonWebKey }
  const payload = JSON.parse(new TextDecoder().decode(b64u.dec(p))) as { aud: string; nonce: string; iat: number }
  if (header.typ !== 'openid4vci-proof+jwt' || header.alg !== 'ES256') throw new ApiError(400, 'invalid_proof: typ must be openid4vci-proof+jwt and alg ES256')
  if (payload.aud !== audience) throw new ApiError(400, 'invalid_proof: wrong audience')
  if (payload.nonce !== nonce) throw new ApiError(400, 'invalid_nonce: c_nonce mismatch')
  const jwk = header.jwk ?? (header.kid?.startsWith('did:jwk:') ? JSON.parse(new TextDecoder().decode(b64u.dec(header.kid.slice(8).split('#')[0]))) as JsonWebKey : null)
  if (!jwk) throw new ApiError(400, 'invalid_proof: no holder key')
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify'])
  const ok = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, b64u.dec(s), new TextEncoder().encode(`${h}.${p}`))
  if (!ok) throw new ApiError(400, 'invalid_proof: signature does not verify')
  return `did:jwk:${b64u.enc(JSON.stringify({ crv: jwk.crv, kty: jwk.kty, x: jwk.x, y: jwk.y }))}`
}
const oidError = (status: number, error: string, description: string) => new Response(JSON.stringify({ error, error_description: description }), { status, headers: { 'Content-Type': 'application/json' } })

// ============ Public API auth ============
async function apiKeyAuth(db: Db, request: Request, scope: string) {
  const token = request.headers.get('Authorization')?.replace(/^Bearer\s+/i, '') ?? ''
  if (!token.startsWith('ut_test_')) throw new ApiError(401, 'Missing or invalid API key (Authorization: Bearer ut_test_…)')
  const h = toHex(await sha256(token))
  const key = db.apiKeys.find((k) => k.hash === h && !k.revoked)
  if (!key) throw new ApiError(401, 'API key not recognised or revoked')
  if (!key.scopes.includes(scope)) throw new ApiError(403, `This key lacks the ${scope} scope`)
  key.lastUsedAt = now()
  persist()
  return key.tenantId
}

const learnerName = (db: Db, id: string) => { const l = db.learners.find((x) => x.id === id); return l ? `${l.firstName} ${l.lastName}` : 'Learner' }
const canModerate = (db: Db, user: User, th: ForumThread) => { try { return classAccess(db, user, th.sectionId, th.courseId) === 'TEACHER' } catch { return false } }

export const phase5Handlers = [
  // ---------------- Seat allotment & merit lists ----------------
  http.get('/api/allotment/:programId', handle<{ programId: string }>(({ request, params }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const p = byTenant(db.programs, tenant!.id).find((x) => x.id === params.programId)
    if (!p) throw new ApiError(404, 'Programme not found')
    const list = merit(db, p.id).map((a, i) => ({ id: a.id, rank: i + 1, number: a.number, name: a.applicantName, category: a.category, seat: seatCategory(a.category), score: a.score!, dob: a.dob, stage: a.stage }))
    return { program: p, seats: defaultSeats(tenant!, p.level), filled: filled(db, p.id), merit: list, rounds: db.allotments.filter((r) => r.programId === p.id).sort((a, b) => b.round - a.round).map((r) => ({ ...r, allotted: r.allotted.map((x) => ({ ...x, name: db.applications.find((a) => a.id === x.applicationId)?.applicantName ?? '' })), waitlist: r.waitlist.map((x) => ({ ...x, name: db.applications.find((a) => a.id === x.applicationId)?.applicantName ?? '' })) })) }
  })),

  http.post('/api/allotment/:programId/run', handle<{ programId: string }>(async ({ request, params }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const p = byTenant(db.programs, tenant!.id).find((x) => x.id === params.programId)
    if (!p) throw new ApiError(404, 'Programme not found')
    if (db.allotments.some((r) => r.programId === p.id && r.status === 'DRAFT')) throw new ApiError(409, 'Publish or discard the draft round first')
    const { seats } = (await request.json()) as { seats: Record<string, number> }
    const used = filled(db, p.id)
    const left = Object.fromEntries(Object.entries(seats).map(([k, v]) => [k, Math.max(0, Math.floor(Number(v) || 0) - (used[k] ?? 0))]))
    const ranked = merit(db, p.id)
    if (!ranked.length) throw new ApiError(400, 'No scored candidates left — record assessment scores first')
    const allotted: AllotmentRound['allotted'] = []
    const taken = new Set<string>()
    // pass 1: open seats go strictly by merit, whatever the category
    ranked.forEach((a, i) => { if (left.OPEN > 0) { left.OPEN--; taken.add(a.id); allotted.push({ applicationId: a.id, rank: i + 1, category: a.category, seat: 'OPEN', score: a.score! }) } })
    // pass 2: reserved seats for the remaining candidates of each category
    ranked.forEach((a, i) => {
      const c = seatCategory(a.category)
      if (taken.has(a.id) || c === 'OPEN' || !(left[c] > 0)) return
      left[c]--; taken.add(a.id); allotted.push({ applicationId: a.id, rank: i + 1, category: a.category, seat: c, score: a.score! })
    })
    const waitlist = ranked.map((a, i) => ({ applicationId: a.id, rank: i + 1, category: a.category, score: a.score! })).filter((x) => !taken.has(x.applicationId))
    const round: AllotmentRound = { id: rid('alr'), tenantId: tenant!.id, programId: p.id, round: db.allotments.filter((r) => r.programId === p.id).length + 1, createdAt: now(), status: 'DRAFT', seats, allotted: allotted.sort((a, b) => a.rank - b.rank), waitlist }
    db.allotments.push(round)
    persist()
    return round
  })),

  http.post('/api/allotment/rounds/:id/publish', handle<{ id: string }>(async ({ request, params }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const r = byTenant(db.allotments, tenant!.id).find((x) => x.id === params.id)
    if (!r || r.status !== 'DRAFT') throw new ApiError(404, 'Draft round not found')
    r.status = 'PUBLISHED'
    for (const a of r.allotted) {
      const app = db.applications.find((x) => x.id === a.applicationId) as Application
      app.stage = 'OFFERED'
      app.updatedAt = now()
      app.notes.push({ at: now(), by: user.name, text: `Seat allotted in round ${r.round} — ${a.seat} seat, merit rank ${a.rank}` })
    }
    audit(db, user, `Published allotment round ${r.round} for ${db.programs.find((p) => p.id === r.programId)?.code}: ${r.allotted.length} offers`, 'Admission')
    await emitWebhook(db, tenant!.id, 'admission.allotted', { programId: r.programId, round: r.round, offers: r.allotted.length })
    persist()
    return r
  })),

  http.delete('/api/allotment/rounds/:id', handle<{ id: string }>(({ request, params }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const i = db.allotments.findIndex((x) => x.id === params.id && x.tenantId === tenant!.id && x.status === 'DRAFT')
    if (i < 0) throw new ApiError(404, 'Draft round not found')
    db.allotments.splice(i, 1)
    persist()
    return { ok: true }
  })),

  // ---------------- Accounting export ----------------
  http.get('/api/accounting/export', handle(({ request, url }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const format = url.searchParams.get('format') ?? 'csv'
    const from = url.searchParams.get('from') ?? '0000'
    const to = url.searchParams.get('to') ?? '9999'
    const rows = byTenant(db.invoices, tenant!.id).flatMap((inv) => inv.payments.filter((p) => p.at.slice(0, 10) >= from && p.at.slice(0, 10) <= to).map((p) => ({ inv, p, learner: learnerName(db, inv.learnerId) }))).sort((a, b) => a.p.at.localeCompare(b.p.at))
    const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    const csv = (r: (string | number)[][]) => r.map((x) => x.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\r\n')
    let content = ''; let filename = ''; let mime = 'text/csv'
    if (format === 'tally') {
      // Tally Prime / ERP 9 XML import: one Receipt voucher per payment (Dr bank, Cr fee income)
      content = `<?xml version="1.0" encoding="UTF-8"?>\n<ENVELOPE>\n <HEADER><TALLYREQUEST>Import Data</TALLYREQUEST></HEADER>\n <BODY><IMPORTDATA>\n  <REQUESTDESC><REPORTNAME>Vouchers</REPORTNAME><STATICVARIABLES><SVCURRENTCOMPANY>${esc(tenant!.name)}</SVCURRENTCOMPANY></STATICVARIABLES></REQUESTDESC>\n  <REQUESTDATA>\n${rows.map(({ inv, p, learner }) => `   <TALLYMESSAGE xmlns:UDF="TallyUDF">\n    <VOUCHER VCHTYPE="Receipt" ACTION="Create">\n     <DATE>${p.at.slice(0, 10).replace(/-/g, '')}</DATE>\n     <VOUCHERTYPENAME>Receipt</VOUCHERTYPENAME>\n     <VOUCHERNUMBER>${esc(p.reference)}</VOUCHERNUMBER>\n     <NARRATION>${esc(`${inv.number} · ${learner} · ${p.method}`)}</NARRATION>\n     <ALLLEDGERENTRIES.LIST><LEDGERNAME>${p.method === 'CASH' ? 'Cash' : 'Bank Account'}</LEDGERNAME><ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE><AMOUNT>-${p.amount.toFixed(2)}</AMOUNT></ALLLEDGERENTRIES.LIST>\n     <ALLLEDGERENTRIES.LIST><LEDGERNAME>Fee Income</LEDGERNAME><ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE><AMOUNT>${p.amount.toFixed(2)}</AMOUNT></ALLLEDGERENTRIES.LIST>\n    </VOUCHER>\n   </TALLYMESSAGE>`).join('\n')}\n  </REQUESTDATA>\n </IMPORTDATA></BODY>\n</ENVELOPE>\n`
      filename = `tally-receipts-${from}-${to}.xml`; mime = 'application/xml'
    } else if (format === 'xero') {
      // Xero bank statement CSV import
      content = csv([['Date', 'Amount', 'Payee', 'Description', 'Reference'], ...rows.map(({ inv, p, learner }) => [p.at.slice(0, 10).split('-').reverse().join('/'), p.amount.toFixed(2), learner, `${inv.title} (${inv.number})`, p.reference])])
      filename = `xero-bank-statement-${from}-${to}.csv`
    } else if (format === 'quickbooks') {
      content = csv([['Date', 'Description', 'Credit', 'Debit'], ...rows.map(({ inv, p, learner }) => [p.at.slice(0, 10).split('-').slice(1).concat(p.at.slice(0, 4)).join('/'), `${learner} · ${inv.number} · ${p.reference}`, p.amount.toFixed(2), ''])])
      filename = `quickbooks-deposits-${from}-${to}.csv`
    } else {
      content = csv([['Date', 'Receipt', 'Invoice', 'Learner', 'Fee head', 'Method', 'Amount', 'Currency', 'Outstanding on invoice'], ...rows.map(({ inv, p, learner }) => [p.at.slice(0, 10), p.reference, inv.number, learner, inv.title, p.method, p.amount.toFixed(2), tenant!.currency, invoiceView(db, inv).balance.toFixed(2)])])
      filename = `fee-receipts-${from}-${to}.csv`
    }
    audit(db, user, `Exported ${rows.length} receipts for ${format}`, 'Fees')
    return { filename, mime, content, count: rows.length, total: rows.reduce((a, r) => a + r.p.amount, 0) }
  })),

  // ---------------- Message delivery ----------------
  http.get('/api/messaging/deliveries', handle(({ request, url }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    ensureDeliveries(db, tenant!.id)
    const id = url.searchParams.get('announcementId')
    const status = url.searchParams.get('status')
    const channel = url.searchParams.get('channel')
    const anns = byTenant(db.announcements, tenant!.id).filter((a) => a.channels.some((c) => c !== 'APP')).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    const all = byTenant(db.deliveries, tenant!.id)
    const summary = anns.map((a) => {
      const d = all.filter((x) => x.announcementId === a.id)
      return { id: a.id, title: a.title, createdAt: a.createdAt, channels: a.channels.filter((c) => c !== 'APP'), total: d.length, delivered: d.filter((x) => x.status === 'DELIVERED' || x.status === 'READ').length, read: d.filter((x) => x.status === 'READ').length, failed: d.filter((x) => x.status === 'FAILED').length }
    })
    const rows = all.filter((d) => (!id || d.announcementId === id) && (!status || d.status === status) && (!channel || d.channel === channel))
    const providers = { SMS: db.integrations.some((i) => i.tenantId === tenant!.id && i.integrationId === 'sms'), WHATSAPP: db.integrations.some((i) => i.tenantId === tenant!.id && i.integrationId === 'whatsapp'), EMAIL: true }
    return { summary, rows: rows.slice(0, 300), totalRows: rows.length, providers }
  })),

  http.post('/api/messaging/deliveries/retry', handle(async ({ request }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const { announcementId } = (await request.json()) as { announcementId: string }
    const failed = byTenant(db.deliveries, tenant!.id).filter((d) => d.announcementId === announcementId && d.status === 'FAILED' && d.to !== '—')
    failed.forEach((d) => { d.attempts++; const o = outcome(`${d.id}#${d.attempts}`, d.channel, d.to); d.status = o.status === 'FAILED' && d.channel !== 'SMS' ? 'DELIVERED' : o.status; d.error = d.status === 'FAILED' ? o.error : undefined; d.at = now() })
    persist()
    return { retried: failed.length, recovered: failed.filter((d) => d.status !== 'FAILED').length }
  })),

  // ---------------- Library MARC import ----------------
  http.post('/api/library/import', handle(async ({ request }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const { records } = (await request.json()) as { records: { isbn: string; title: string; author: string; year: number; category: string; copies: number; shelf: string }[] }
    let added = 0; let updated = 0
    for (const r of records) {
      if (!r.title?.trim()) continue
      const existing = byTenant(db.books, tenant!.id).find((b) => (r.isbn && b.isbn === r.isbn) || (!r.isbn && b.title.toLowerCase() === r.title.toLowerCase()))
      if (existing) { existing.copies += Math.max(1, r.copies || 1); updated++; continue }
      db.books.push({ id: rid('bk'), tenantId: tenant!.id, isbn: r.isbn || '', title: r.title.trim(), author: r.author || 'Unknown', category: r.category || 'General', year: r.year || new Date().getFullYear(), shelf: r.shelf || 'NEW', copies: Math.max(1, r.copies || 1), forLevels: tenant!.type === 'SCHOOL' ? 'GENERAL' : 'ACADEMIC' })
      added++
    }
    audit(db, user, `MARC import: ${added} new titles, ${updated} added copies`, 'Library')
    persist()
    return { added, updated }
  })),

  http.get('/api/library/all', handle(({ request }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    return byTenant(db.books, tenant!.id)
  })),

  // ---------------- Forums ----------------
  http.get('/api/forum/:sectionId/:courseId', handle<{ sectionId: string; courseId: string }>(({ request, params }) => {
    const { db, user } = auth(request)
    const access = classAccess(db, user, params.sectionId, params.courseId)
    const list = db.forum.filter((t) => t.sectionId === params.sectionId && t.courseId === params.courseId).sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.createdAt.localeCompare(a.createdAt))
    return { threads: list, canPost: access !== 'GUARDIAN', canModerate: access === 'TEACHER' }
  })),

  http.post('/api/forum/:sectionId/:courseId', handle<{ sectionId: string; courseId: string }>(async ({ request, params }) => {
    const { db, user } = auth(request)
    const access = classAccess(db, user, params.sectionId, params.courseId)
    if (access === 'GUARDIAN') throw new ApiError(403, 'Parents can read the board but not post')
    const b = (await request.json()) as { title?: string; body?: string }
    if (!b.title?.trim() || !b.body?.trim()) throw new ApiError(400, 'Add a title and your question')
    checkPost(`${b.title} ${b.body}`)
    const t: ForumThread = { id: rid('th'), tenantId: user.tenantId, sectionId: params.sectionId, courseId: params.courseId, title: b.title.trim(), body: b.body.trim(), authorName: user.name, authorRole: user.role, authorId: user.personId ?? user.id, createdAt: now(), pinned: false, resolved: false, replies: [] }
    db.forum.push(t)
    persist()
    return t
  })),

  http.post('/api/forum/threads/:id/replies', handle<{ id: string }>(async ({ request, params }) => {
    const { db, user } = auth(request)
    const t = db.forum.find((x) => x.id === params.id && x.tenantId === user.tenantId)
    if (!t) throw new ApiError(404, 'Thread not found')
    if (classAccess(db, user, t.sectionId, t.courseId) === 'GUARDIAN') throw new ApiError(403, 'Parents can read the board but not post')
    const { body } = (await request.json()) as { body?: string }
    if (!body?.trim()) throw new ApiError(400, 'Write a reply')
    checkPost(body)
    t.replies.push({ id: rid('r'), authorName: user.name, authorRole: user.role, body: body.trim(), at: now(), endorsed: false })
    persist()
    return t
  })),

  http.patch('/api/forum/threads/:id', handle<{ id: string }>(async ({ request, params }) => {
    const { db, user } = auth(request)
    const t = db.forum.find((x) => x.id === params.id && x.tenantId === user.tenantId)
    if (!t) throw new ApiError(404, 'Thread not found')
    const b = (await request.json()) as { pinned?: boolean; resolved?: boolean; endorse?: string }
    const author = t.authorId === (user.personId ?? user.id)
    if (b.pinned !== undefined || b.endorse) { if (!canModerate(db, user, t)) throw new ApiError(403, 'Only the teacher can pin or endorse') }
    if (b.resolved !== undefined && !author && !canModerate(db, user, t)) throw new ApiError(403, 'Only the author or teacher can mark this resolved')
    if (b.pinned !== undefined) t.pinned = b.pinned
    if (b.resolved !== undefined) t.resolved = b.resolved
    if (b.endorse) { const r = t.replies.find((x) => x.id === b.endorse); if (r) r.endorsed = !r.endorsed }
    persist()
    return t
  })),

  // ---------------- Adaptive learning path ----------------
  http.get('/api/lms/path/:sectionId/:courseId', handle<{ sectionId: string; courseId: string }>(({ request, params }) => {
    const { db, user } = auth(request)
    const access = classAccess(db, user, params.sectionId, params.courseId)
    const lessons = db.lessons.filter((l) => l.sectionId === params.sectionId && l.courseId === params.courseId).sort((a, b) => a.module.localeCompare(b.module) || a.order - b.order)
    const quizzes = db.quizzes.filter((q) => q.sectionId === params.sectionId && q.courseId === params.courseId)
    const modules = [...new Set(lessons.map((l) => l.module))]
    const modWords = Object.fromEntries(modules.map((m) => [m, words(lessons.filter((l) => l.module === m).map((l) => `${l.title} ${l.body}`).join(' '))]))
    // each quiz is linked to the module whose lessons share the most vocabulary with its questions
    const quizModule = Object.fromEntries(quizzes.map((q) => { const w = words(q.questions.map((x) => `${x.prompt} ${x.options.join(' ')} ${x.explanation}`).join(' ')); const best = modules.map((m) => [m, overlap(w, modWords[m])] as const).sort((a, b) => b[1] - a[1])[0]; return [q.id, best?.[0] ?? modules[0]] }))
    const masteryFor = (learnerId: string) => modules.map((m) => {
      const ls = lessons.filter((l) => l.module === m)
      const done = ls.filter((l) => db.lessonDone[learnerId]?.includes(l.id)).length
      const qs = quizzes.filter((q) => quizModule[q.id] === m)
      const best = qs.map((q) => Math.max(-1, ...db.quizAttempts.filter((a) => a.quizId === q.id && a.learnerId === learnerId).map((a) => a.score / a.max)))
      const scored = best.filter((x) => x >= 0)
      const quiz = scored.length ? scored.reduce((a, x) => a + x, 0) / scored.length : null
      const mastery = Math.round(((done / Math.max(1, ls.length)) * (quiz === null ? 1 : 0.4) + (quiz ?? 0) * 0.6) * 100)
      return { module: m, lessons: ls.length, done, quiz: quiz === null ? null : Math.round(quiz * 100), mastery, quizzes: qs.map((q) => q.id) }
    })
    if (access === 'TEACHER') {
      const learners = db.learners.filter((l) => l.sectionId === params.sectionId && l.status === 'ACTIVE')
      const grid = learners.map((l) => ({ learnerId: l.id, name: `${l.firstName} ${l.lastName}`, mastery: masteryFor(l.id).map((x) => x.mastery) }))
      return { mode: 'class', modules, grid, average: modules.map((_, i) => Math.round(grid.reduce((a, g) => a + g.mastery[i], 0) / Math.max(1, grid.length))) }
    }
    const learner = learnerFor(db, user, params.sectionId)
    if (!learner) throw new ApiError(404, 'Learner not found')
    const m = masteryFor(learner.id)
    const steps: { kind: 'REVISE' | 'RETRY' | 'NEXT' | 'STRETCH'; title: string; why: string; lessonId?: string; quizId?: string }[] = []
    for (const x of m) {
      if (x.quiz !== null && x.quiz < 60) {
        const first = lessons.find((l) => l.module === x.module)
        steps.push({ kind: 'REVISE', title: `Revise “${x.module}”`, why: `Quiz score ${x.quiz}% is below 60%. Re-read the lessons, then try the quiz again.`, lessonId: first?.id })
        x.quizzes.forEach((q) => steps.push({ kind: 'RETRY', title: `Retry ${quizzes.find((z) => z.id === q)?.title}`, why: 'A second attempt after revising usually lifts the score.', quizId: q }))
      }
    }
    const nextLesson = lessons.find((l) => !db.lessonDone[learner.id]?.includes(l.id))
    if (nextLesson) steps.push({ kind: 'NEXT', title: `Continue: ${nextLesson.title}`, why: `Next lesson in “${nextLesson.module}”.`, lessonId: nextLesson.id })
    const untried = quizzes.find((q) => !db.quizAttempts.some((a) => a.quizId === q.id && a.learnerId === learner.id))
    if (untried) steps.push({ kind: 'NEXT', title: `Take ${untried.title}`, why: 'You have not attempted this quiz yet.', quizId: untried.id })
    if (m.length && m.every((x) => x.mastery >= 85)) steps.push({ kind: 'STRETCH', title: 'Stretch goal: help a classmate on the discussion board', why: 'You have mastered every module — explaining to others deepens understanding.' })
    return { mode: 'learner', mastery: m, steps: steps.slice(0, 6) }
  })),

  // ---------------- xAPI statements & SCORM import ----------------
  http.get('/api/xapi/:sectionId/:courseId', handle<{ sectionId: string; courseId: string }>(({ request, params }) => {
    const { db, user, tenant } = auth(request)
    if (classAccess(db, user, params.sectionId, params.courseId) !== 'TEACHER') throw new ApiError(403, 'Only teachers can see the learning record store')
    const home = `https://${tenant!.subdomain}.unifiedtree.app`
    const actor = (id: string) => ({ objectType: 'Agent', name: learnerName(db, id), account: { homePage: home, name: id } })
    const verb = (v: string) => ({ id: `http://adlnet.gov/expapi/verbs/${v}`, display: { 'en-US': v } })
    const lessons = db.lessons.filter((l) => l.sectionId === params.sectionId && l.courseId === params.courseId)
    const quizzes = db.quizzes.filter((q) => q.sectionId === params.sectionId && q.courseId === params.courseId)
    const statements = [
      ...Object.entries(db.lessonDone).flatMap(([lid, ids]) => lessons.filter((l) => ids.includes(l.id)).map((l) => ({ id: `stmt-${l.id}-${lid}`, actor: actor(lid), verb: verb('completed'), object: { id: `${home}/lessons/${l.id}`, definition: { name: { 'en-US': l.title }, type: 'http://adlnet.gov/expapi/activities/lesson' } }, timestamp: l.publishedAt }))),
      ...db.quizAttempts.filter((a) => quizzes.some((q) => q.id === a.quizId)).map((a) => ({ id: `stmt-${a.id}`, actor: actor(a.learnerId), verb: verb(a.score / a.max >= 0.6 ? 'passed' : 'failed'), object: { id: `${home}/quizzes/${a.quizId}`, definition: { name: { 'en-US': quizzes.find((q) => q.id === a.quizId)?.title }, type: 'http://adlnet.gov/expapi/activities/assessment' } }, result: { score: { raw: a.score, max: a.max, scaled: Math.round((a.score / a.max) * 100) / 100 }, success: a.score / a.max >= 0.6, completion: true }, timestamp: a.at })),
      ...db.submissions.filter((s) => db.assignments.some((x) => x.id === s.assignmentId && x.sectionId === params.sectionId && x.courseId === params.courseId)).map((s) => ({ id: `stmt-${s.id}`, actor: actor(s.learnerId), verb: verb('attempted'), object: { id: `${home}/assignments/${s.assignmentId}`, definition: { name: { 'en-US': db.assignments.find((x) => x.id === s.assignmentId)?.title }, type: 'http://adlnet.gov/expapi/activities/assessment' } }, ...(typeof s.score === 'number' ? { result: { score: { raw: s.score } } } : {}), timestamp: s.submittedAt })),
    ].sort((a, b) => b.timestamp.localeCompare(a.timestamp))
    return { version: '1.0.3', statements }
  })),

  http.post('/api/scorm/import', handle(async ({ request }) => {
    const { db, user } = auth(request)
    const b = (await request.json()) as { sectionId: string; courseId: string; title: string; version: string; items: { title: string; href: string }[] }
    if (classAccess(db, user, b.sectionId, b.courseId) !== 'TEACHER') throw new ApiError(403, 'Only the teacher can import packages')
    if (!b.items?.length) throw new ApiError(400, 'The package has no launchable items (SCOs)')
    const order = Math.max(0, ...db.lessons.filter((l) => l.sectionId === b.sectionId && l.courseId === b.courseId).map((l) => l.order))
    b.items.forEach((it, i) => db.lessons.push({
      id: rid('les'), tenantId: user.tenantId, sectionId: b.sectionId, courseId: b.courseId, module: b.title, order: order + i + 1, title: it.title, kind: 'LINK',
      body: `Imported from a ${b.version} package. Launch file: ${it.href}. Progress from this activity is reported as xAPI statements.`, url: undefined, minutes: 15, publishedAt: now(),
    } as (typeof db.lessons)[number]))
    audit(db, user, `Imported ${b.version} package “${b.title}” (${b.items.length} activities)`, 'LMS')
    persist()
    return { created: b.items.length }
  })),

  // ---------------- OID4VCI (pre-authorised code flow) ----------------
  http.post('/api/oid4vci/offers', handle(async ({ request }) => {
    const { db, user } = auth(request)
    requireRole(user, 'STUDENT', 'GUARDIAN')
    const { credentialId } = (await request.json()) as { credentialId: string }
    const c = db.credentials.find((x) => x.id === credentialId && x.tenantId === user.tenantId)
    if (!c || (user.role === 'STUDENT' ? c.learnerId !== user.personId : !user.learnerIds?.includes(c.learnerId))) throw new ApiError(404, 'Credential not found')
    if (c.status !== 'ACTIVE') throw new ApiError(400, 'Revoked credentials cannot be offered')
    const t = db.tenants.find((x) => x.id === c.tenantId)!
    const code = randomToken(16)
    const txCode = String(Math.floor(1000 + Math.random() * 9000))
    db.credentialOffers.push({ code, tenantId: t.id, credentialId: c.id, txCode, createdAt: now(), expiresAt: new Date(Date.now() + 10 * 60_000).toISOString() })
    const offer = { credential_issuer: issuerUrl(t), credential_configuration_ids: [configId(c.template)], grants: { 'urn:ietf:params:oauth:grant-type:pre-authorized_code': { 'pre-authorized_code': code, tx_code: { length: 4, input_mode: 'numeric', description: 'Enter the 4-digit PIN shown in your UnifiedTree wallet' } } } }
    persist()
    return { offer, uri: `openid-credential-offer://?credential_offer=${encodeURIComponent(JSON.stringify(offer))}`, txCode, expiresAt: db.credentialOffers.at(-1)!.expiresAt }
  })),

  http.get('/api/oid4vci/:tenantId/.well-known/openid-credential-issuer', ({ params }) => handleMeta(params.tenantId as string)),

  http.post('/api/oid4vci/:tenantId/token', async ({ request, params }) => {
    const db = getDb()
    const body = new URLSearchParams(await request.text())
    if (body.get('grant_type') !== 'urn:ietf:params:oauth:grant-type:pre-authorized_code') return oidError(400, 'unsupported_grant_type', 'Only the pre-authorized code grant is supported')
    const o = db.credentialOffers.find((x) => x.code === body.get('pre-authorized_code') && x.tenantId === params.tenantId)
    if (!o || o.redeemedAt || o.expiresAt < now()) return oidError(400, 'invalid_grant', 'Unknown, used or expired pre-authorized code')
    if (body.get('tx_code') !== o.txCode) {
      o.failedPins = (o.failedPins ?? 0) + 1
      if (o.failedPins >= 5) o.expiresAt = now() // too many wrong PINs: the offer is burned
      persist()
      return oidError(400, 'invalid_grant', o.failedPins >= 5 ? 'Too many wrong PINs — ask for a new offer' : 'Wrong transaction code (PIN)')
    }
    o.accessToken = randomToken(24)
    o.nonce = randomToken(12)
    persist()
    return Response.json({ access_token: o.accessToken, token_type: 'Bearer', expires_in: 300, c_nonce: o.nonce, c_nonce_expires_in: 300 })
  }),

  http.post('/api/oid4vci/:tenantId/credential', async ({ request, params }) => {
    const db = getDb()
    const token = request.headers.get('Authorization')?.replace(/^Bearer\s+/i, '')
    const o = db.credentialOffers.find((x) => x.accessToken && x.accessToken === token && x.tenantId === params.tenantId)
    if (!o || o.redeemedAt) return oidError(401, 'invalid_token', 'Access token is invalid or already used')
    const b = (await request.json()) as { credential_configuration_id?: string; proof?: { proof_type: string; jwt: string } }
    const c = db.credentials.find((x) => x.id === o.credentialId)!
    const t = db.tenants.find((x) => x.id === o.tenantId)!
    if (b.credential_configuration_id !== configId(c.template)) return oidError(400, 'invalid_credential_request', 'Unknown credential_configuration_id')
    let holder: string
    try {
      if (b.proof?.proof_type !== 'jwt') throw new ApiError(400, 'invalid_proof: a jwt proof is required')
      holder = await verifyProofJwt(b.proof.jwt, issuerUrl(t), o.nonce!)
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'invalid_proof'
      return oidError(400, msg.split(':')[0], msg)
    }
    await ensureIssued(db)
    // re-issue a copy bound to the holder's DID, signed by the institution
    const { proof: _proof, ...unsigned } = c.vc as VerifiableCredential
    void _proof
    const bound = { ...unsigned, id: `${unsigned.id}#holder-${holder.slice(-10)}`, credentialSubject: { ...(unsigned.credentialSubject as object), id: holder } }
    const vc = await signCredential(bound, db.issuerKeys[t.id].privateJwk, `${didOf(t)}#key-1`)
    o.redeemedAt = now()
    await emitWebhook(db, t.id, 'credential.claimed', { credentialId: c.id, template: c.template, holder })
    persist()
    return Response.json({ credentials: [{ credential: vc }], notification_id: rid('ntf') })
  }),

  http.post('/api/oid4vci/verify-bound', handle(async ({ request }) => {
    const { db } = auth(request)
    const { vc } = (await request.json()) as { vc: VerifiableCredential }
    const t = db.tenants.find((x) => didOf(x) === (typeof vc.issuer === 'string' ? vc.issuer : (vc.issuer as { id: string }).id))
    if (!t || !db.issuerKeys[t.id]) throw new ApiError(404, 'Unknown issuer')
    return verifySignature(vc as never, db.issuerKeys[t.id].publicJwk)
  })),

  // ---------------- Developer portal ----------------
  http.get('/api/dev', handle(({ request }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    return {
      keys: byTenant(db.apiKeys, tenant!.id).map(({ hash: _h, ...k }) => k),
      webhooks: byTenant(db.webhooks, tenant!.id).map((w) => ({ ...w, secret: `${w.secret.slice(0, 10)}…` })),
      deliveries: byTenant(db.webhookDeliveries, tenant!.id).slice(0, 50),
      events: WEBHOOK_EVENTS,
      baseUrl: `${location.origin}/api/v1`,
    }
  })),

  http.post('/api/dev/keys', handle(async ({ request }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const { name, scopes } = (await request.json()) as { name?: string; scopes?: string[] }
    if (!name?.trim() || !scopes?.length) throw new ApiError(400, 'Name the key and choose at least one scope')
    const secret = `ut_test_${randomToken(20)}`
    db.apiKeys.push({ id: rid('key'), tenantId: tenant!.id, name: name.trim(), prefix: secret.slice(0, 14), hash: toHex(await sha256(secret)), scopes, createdAt: now(), createdBy: user.name, revoked: false })
    audit(db, user, `Created API key “${name.trim()}” (${scopes.join(', ')})`, 'Developers')
    persist()
    return { secret }
  })),

  http.delete('/api/dev/keys/:id', handle<{ id: string }>(({ request, params }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const k = byTenant(db.apiKeys, tenant!.id).find((x) => x.id === params.id)
    if (!k) throw new ApiError(404, 'Key not found')
    k.revoked = true
    audit(db, user, `Revoked API key “${k.name}”`, 'Developers')
    persist()
    return { ok: true }
  })),

  http.post('/api/dev/webhooks', handle(async ({ request }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const { url, events } = (await request.json()) as { url?: string; events?: string[] }
    if (!url || !/^https:\/\/[^\s/]+\.[^\s]+/.test(url)) throw new ApiError(400, 'Use an https:// endpoint URL')
    if (!events?.length) throw new ApiError(400, 'Choose at least one event')
    const secret = `whsec_${randomToken(16)}`
    db.webhooks.push({ id: rid('wh'), tenantId: tenant!.id, url, events, secret, active: true, createdAt: now() })
    persist()
    return { secret }
  })),

  http.delete('/api/dev/webhooks/:id', handle<{ id: string }>(({ request, params }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const i = db.webhooks.findIndex((x) => x.id === params.id && x.tenantId === tenant!.id)
    if (i < 0) throw new ApiError(404, 'Webhook not found')
    db.webhooks.splice(i, 1)
    persist()
    return { ok: true }
  })),

  http.post('/api/dev/webhooks/:id/test', handle<{ id: string }>(async ({ request, params }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const w = byTenant(db.webhooks, tenant!.id).find((x) => x.id === params.id)
    if (!w) throw new ApiError(404, 'Webhook not found')
    const before = db.webhookDeliveries.length
    const saved = w.events
    w.events = [...saved, 'ping']
    await emitWebhook(db, tenant!.id, 'ping', { message: 'Hello from UnifiedTree', institution: tenant!.name })
    w.events = saved
    persist()
    return { sent: db.webhookDeliveries.length - before }
  })),

  // ---------------- Public REST API v1 (API-key auth) ----------------
  http.get('/api/v1/learners', handle(async ({ request, url }) => {
    const db = getDb()
    const tenantId = await apiKeyAuth(db, request, 'learners:read')
    const limit = Math.min(100, Number(url.searchParams.get('limit')) || 20)
    const list = db.learners.filter((l) => l.tenantId === tenantId && l.status === 'ACTIVE')
    return { object: 'list', total: list.length, data: list.slice(0, limit).map((l) => ({ id: l.id, admission_no: l.admissionNo, first_name: l.firstName, last_name: l.lastName, level: l.level, program_id: l.programId, section_id: l.sectionId, apaar_id: l.apaarId ?? null, status: l.status })) }
  })),
  http.get('/api/v1/attendance', handle(async ({ request, url }) => {
    const db = getDb()
    const tenantId = await apiKeyAuth(db, request, 'attendance:read')
    const date = url.searchParams.get('date') ?? new Date().toISOString().slice(0, 10)
    const sheets = db.attendance.filter((s) => s.tenantId === tenantId && s.date === date)
    return { object: 'list', date, data: sheets.map((s) => ({ section_id: s.sectionId, marked_at: s.markedAt, present: Object.values(s.marks).filter((m) => m === 'P' || m === 'L').length, total: Object.keys(s.marks).length })) }
  })),
  http.get('/api/v1/invoices', handle(async ({ request }) => {
    const db = getDb()
    const tenantId = await apiKeyAuth(db, request, 'fees:read')
    const list = db.invoices.filter((i) => i.tenantId === tenantId)
    return { object: 'list', total: list.length, data: list.slice(0, 20).map((i) => { const v = invoiceView(db, i); return { id: i.id, number: i.number, learner_id: i.learnerId, due_date: i.dueDate, amount: v.net, paid: v.paid, balance: v.balance, status: v.status } }) }
  })),
]

async function handleMeta(tenantId: string) {
  const db = getDb()
  const t = db.tenants.find((x) => x.id === tenantId)
  if (!t) return oidError(404, 'not_found', 'Unknown issuer')
  const templates = [...new Set(db.credentials.filter((c) => c.tenantId === t.id).map((c) => c.template))]
  return Response.json({
    credential_issuer: issuerUrl(t), credential_endpoint: `${issuerUrl(t)}/credential`, token_endpoint: `${issuerUrl(t)}/token`,
    display: [{ name: t.name, locale: 'en' }],
    credential_configurations_supported: Object.fromEntries(templates.map((tp) => [configId(tp), {
      format: 'ldp_vc', scope: tp.toLowerCase(), cryptographic_binding_methods_supported: ['did:jwk'],
      credential_signing_alg_values_supported: ['ecdsa-jcs-2019'], proof_types_supported: { jwt: { proof_signing_alg_values_supported: ['ES256'] } },
      credential_definition: { '@context': ['https://www.w3.org/ns/credentials/v2'], type: ['VerifiableCredential'] },
      display: [{ name: tp.replace(/_/g, ' ').toLowerCase(), locale: 'en' }],
    }])),
  })
}
