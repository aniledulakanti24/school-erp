// RFID simulation: campus / library / hostel gate readers and a library self-checkout kiosk.
// Card UIDs are derived from ID cards (7-byte NTAG-style); book copies carry one tag each.
import { http } from 'msw'
import { persist } from './db'
import type { Db } from './seed'
import { ApiError, audit, auth, byTenant, handle, requireRole } from './handlers'
import { loanView } from './handlers-phase2'
import type { GateEvent, GateReader, Loan, Tenant } from '@/types'

const today = () => new Date().toISOString().slice(0, 10)
const hex = (s: string, bytes: number) => { let h = 2166136261; const out: string[] = []; for (let i = 0; i < bytes; i++) { for (const c of `${s}#${i}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619); out.push(((h >>> 0) & 0xff).toString(16).padStart(2, '0').toUpperCase()) } return out.join(':') }
export const cardUid = (cardId: string) => `04:${hex(cardId, 6)}`
export const bookTag = (bookId: string, copy: number) => `E2:${hex(`${bookId}/${copy}`, 7)}`
const LATE_AFTER = '09:15' // local time for school entry

function holderOf(db: Db, card: Db['idCards'][number]) {
  if (card.holderType === 'LEARNER') { const l = db.learners.find((x) => x.id === card.holderId); return l ? { name: `${l.firstName} ${l.lastName}`, learner: l } : null }
  const s = db.staff.find((x) => x.id === card.holderId)
  return s ? { name: s.name, learner: null } : null
}
function resolveCard(db: Db, tenantId: string, uid: string) {
  return byTenant(db.idCards, tenantId).find((c) => cardUid(c.id) === uid.toUpperCase())
}
function resolveTag(db: Db, tenantId: string, uid: string) {
  for (const b of byTenant(db.books, tenantId)) for (let i = 0; i < b.copies; i++) if (bookTag(b.id, i) === uid.toUpperCase()) return { book: b, copy: i }
  return null
}
const activeLoans = (db: Db, tenantId: string) => db.loans.filter((l) => l.tenantId === tenantId && !l.returnedOn)
/** A copy counts as issued if a loan carries its tag; desk loans (no tag) are assigned to the lowest-numbered untagged copies. */
function copyIssued(db: Db, tenantId: string, bookId: string, copy: number, tag: string) {
  const book = db.books.find((x) => x.id === bookId)
  const loans = activeLoans(db, tenantId).filter((l) => l.bookId === bookId)
  if (loans.some((l) => l.copyTag === tag)) return true
  const tagged = new Set(loans.filter((l) => l.copyTag).map((l) => l.copyTag))
  const free = [...Array(book?.copies ?? 0).keys()].filter((k) => !tagged.has(bookTag(bookId, k)))
  const i = free.indexOf(copy)
  return i > -1 && i < loans.filter((l) => !l.copyTag).length
}
function localHm(t: Tenant) {
  return new Intl.DateTimeFormat('en-GB', { timeZone: t.timezone, hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date())
}

export const rfidHandlers = [
  // tags you can "tap" in the simulator
  http.get('/api/rfid/tags', handle(({ request }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const cards = byTenant(db.idCards, tenant!.id).filter((c) => c.status !== 'REPLACED').map((c) => ({ uid: cardUid(c.id), cardNo: c.cardNo, status: c.status, validUntil: c.validUntil, holderType: c.holderType, name: holderOf(db, c)?.name ?? '—' })).slice(0, 400)
    const books = byTenant(db.books, tenant!.id).flatMap((b) => [...Array(b.copies).keys()].map((i) => { const tag = bookTag(b.id, i); return { uid: tag, title: b.title, copy: i + 1, issued: copyIssued(db, tenant!.id, b.id, i, tag) } }))
    return { cards, books }
  })),

  http.post('/api/rfid/tap', handle(async ({ request }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const { uid, reader } = (await request.json()) as { uid: string; reader: GateReader }
    const t = tenant!
    const ev: GateEvent = { id: `ge-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, tenantId: t.id, at: new Date().toISOString(), reader, uid: uid.toUpperCase(), kind: 'CARD', result: 'OK', reason: '' }
    const card = resolveCard(db, t.id, uid)
    const tag = card ? null : resolveTag(db, t.id, uid)
    if (card) {
      const h = holderOf(db, card)
      Object.assign(ev, { holderId: card.holderId, holderType: card.holderType, holderName: h?.name })
      if (card.status !== 'ACTIVE') Object.assign(ev, { result: 'DENIED', reason: card.status === 'LOST' ? 'Card reported lost — security alerted' : 'Card replaced or revoked — use the new card' })
      else if (card.validUntil < today()) Object.assign(ev, { result: 'DENIED', reason: `Card expired on ${card.validUntil}` })
      else {
        const todays = db.gateEvents.filter((e) => e.tenantId === t.id && e.reader === reader && e.holderId === card.holderId && e.at.slice(0, 10) === today() && e.direction)
        ev.direction = todays[0]?.direction === 'IN' ? 'OUT' : 'IN' // events are stored newest first
        const hm = localHm(t)
        const firstIn = ev.direction === 'IN' && !todays.some((e) => e.direction === 'IN')
        if (reader === 'MAIN_GATE' && firstIn && card.holderType === 'LEARNER' && t.type === 'SCHOOL' && hm > LATE_AFTER) Object.assign(ev, { result: 'LATE', reason: `Arrived at ${hm} — after ${LATE_AFTER}` })
        else if (reader === 'HOSTEL_GATE' && ev.direction === 'IN' && hm > '21:30') Object.assign(ev, { result: 'LATE', reason: `Back at ${hm} — after the 21:30 curfew; warden notified` })
        else ev.reason = `${ev.direction === 'IN' ? 'Entry' : 'Exit'} at ${hm}`
      }
    } else if (tag) {
      ev.kind = 'BOOK'
      ev.holderName = `${tag.book.title} (copy ${tag.copy + 1})`
      if (reader !== 'LIBRARY_GATE') Object.assign(ev, { reason: 'Book tag read outside the library — ignored' })
      else if (!copyIssued(db, t.id, tag.book.id, tag.copy, ev.uid)) Object.assign(ev, { result: 'ALARM', reason: 'Not issued — gate alarm sounded' })
      else ev.reason = 'Issued — security bit off, gate silent'
    } else Object.assign(ev, { result: 'DENIED', reason: 'Unknown tag' })
    db.gateEvents.unshift(ev)
    db.gateEvents.splice(2000)
    persist()
    return ev
  })),

  http.get('/api/rfid/events', handle(({ request, url }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const reader = url.searchParams.get('reader')
    const list = byTenant(db.gateEvents, tenant!.id).filter((e) => !reader || e.reader === reader)
    const todays = list.filter((e) => e.at.slice(0, 10) === today())
    const inside = new Set<string>()
    ;[...todays].reverse().filter((e) => e.reader === 'MAIN_GATE' && e.holderId).forEach((e) => { if (e.direction === 'IN') inside.add(e.holderId!); else if (e.direction === 'OUT') inside.delete(e.holderId!) })
    return { events: list.slice(0, 100), stats: { today: todays.length, inside: inside.size, late: todays.filter((e) => e.result === 'LATE').length, alarms: todays.filter((e) => e.result === 'ALARM' || e.result === 'DENIED').length } }
  })),

  // first main-gate entry today for each learner of a section → P (on time) or L (late)
  http.get('/api/rfid/presence', handle(({ request, url }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN', 'FACULTY')
    const sectionId = url.searchParams.get('sectionId') ?? ''
    const date = url.searchParams.get('date') ?? today()
    const ids = new Set(db.learners.filter((l) => l.sectionId === sectionId).map((l) => l.id))
    const out: Record<string, 'P' | 'L'> = {}
    ;[...byTenant(db.gateEvents, tenant!.id)].reverse().forEach((e) => {
      if (e.reader === 'MAIN_GATE' && e.direction === 'IN' && e.holderId && ids.has(e.holderId) && e.at.slice(0, 10) === date && !out[e.holderId]) out[e.holderId] = e.result === 'LATE' ? 'L' : 'P'
    })
    return { presence: out, scanned: Object.keys(out).length, total: ids.size }
  })),

  // self-checkout kiosk: tap your card, then the books
  http.post('/api/rfid/checkout', handle(async ({ request }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const { cardUid: uid, tags } = (await request.json()) as { cardUid: string; tags: string[] }
    const t = tenant!
    const card = resolveCard(db, t.id, uid)
    if (!card || card.status !== 'ACTIVE' || card.validUntil < today()) throw new ApiError(400, 'Card not valid — please see the librarian')
    if (card.holderType !== 'LEARNER') throw new ApiError(400, 'Staff borrowing is handled at the desk')
    const learner = db.learners.find((l) => l.id === card.holderId)!
    const mine = activeLoans(db, t.id).filter((l) => l.borrowerId === learner.id)
    if (mine.some((l) => l.dueOn < today())) throw new ApiError(409, `${learner.firstName}, you have an overdue book — please return it first`)
    const results: { tag: string; ok: boolean; message: string }[] = []
    let count = mine.length
    for (const tagUid of [...new Set(tags.map((x) => x.toUpperCase()))]) {
      const tag = resolveTag(db, t.id, tagUid)
      if (!tag) { results.push({ tag: tagUid, ok: false, message: 'Not a library tag' }); continue }
      if (copyIssued(db, t.id, tag.book.id, tag.copy, tagUid)) { results.push({ tag: tagUid, ok: false, message: `${tag.book.title} is already issued — return it at the drop box` }); continue }
      if (count >= 3) { results.push({ tag: tagUid, ok: false, message: 'Limit of 3 books reached' }); continue }
      const due = new Date(); due.setDate(due.getDate() + 14)
      const loan: Loan = { id: `${t.id}-ln-${Date.now().toString(36)}${results.length}`, tenantId: t.id, bookId: tag.book.id, borrowerId: learner.id, borrowerType: 'LEARNER', issuedOn: today(), dueOn: due.toISOString().slice(0, 10), copyTag: tagUid }
      db.loans.push(loan)
      count++
      results.push({ tag: tagUid, ok: true, message: `${tag.book.title} — due ${loan.dueOn}` })
    }
    if (results.some((r) => r.ok)) audit(db, user, `Self-checkout: ${results.filter((r) => r.ok).length} book(s) to ${learner.firstName} ${learner.lastName}`, 'Library')
    persist()
    return { borrower: `${learner.firstName} ${learner.lastName}`, results, onLoan: count }
  })),

  // drop box: returns by tag
  http.post('/api/rfid/return', handle(async ({ request }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const { tags } = (await request.json()) as { tags: string[] }
    const results: { tag: string; ok: boolean; message: string }[] = []
    for (const tagUid of tags.map((x) => x.toUpperCase())) {
      const tag = resolveTag(db, tenant!.id, tagUid)
      const loans = tag ? activeLoans(db, tenant!.id).filter((l) => l.bookId === tag.book.id) : []
      const loan = loans.find((l) => l.copyTag === tagUid) ?? loans.filter((l) => !l.copyTag).sort((a, b) => a.issuedOn.localeCompare(b.issuedOn))[0]
      if (!tag || !loan) { results.push({ tag: tagUid, ok: false, message: tag ? `${tag.book.title} was not on loan` : 'Not a library tag' }); continue }
      loan.returnedOn = today()
      const v = loanView(db, tenant!, loan)
      results.push({ tag: tagUid, ok: true, message: `${tag.book.title} returned by ${v.borrowerName}${v.fine ? ` · fine ${v.fine}` : ''}` })
    }
    if (results.some((r) => r.ok)) audit(db, user, `Drop-box return: ${results.filter((r) => r.ok).length} book(s)`, 'Library')
    persist()
    return { results }
  })),
]
