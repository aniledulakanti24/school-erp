// School operations at competitor depth: fee counter with consolidated receipts, day book, defaulters.
import { http } from 'msw'
import { persist } from './db'
import type { Db } from './seed'
import { ApiError, audit, auth, byTenant, handle, requireRole } from './handlers'
import { invoiceView } from './handlers-phase2'
import { rupeesInWords } from '@/lib/utils'
import type { Invoice, PaymentMethod, Tenant } from '@/types'

const localDay = (iso: string) => { const d = new Date(iso); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
const today = () => localDay(new Date().toISOString())
const secName = (db: Db, id: string) => db.sections.find((s) => s.id === id)?.name ?? ''
const fullName = (db: Db, id: string) => { const l = db.learners.find((x) => x.id === id); return l ? `${l.firstName} ${l.lastName}` : '' }

function receiptSeq(db: Db, tenant: Tenant) {
  const year = new Date().getFullYear()
  const used = new Set(byTenant(db.invoices, tenant.id).flatMap((i) => i.payments.map((p) => p.receiptNo)).filter(Boolean))
  return `${tenant.shortName}/RCT/${year}/${String(used.size + 1001).padStart(5, '0')}`
}

export const schoolOpsHandlers = [
  // ---------------- fee counter ----------------
  http.get('/api/fees/counter/search', handle(({ request, url }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const q = (url.searchParams.get('q') ?? '').trim().toLowerCase()
    if (q.length < 2) return []
    const digits = q.replace(/\D/g, '')
    return byTenant(db.learners, tenant!.id).filter((l) => l.status === 'ACTIVE' && (`${l.firstName} ${l.lastName}`.toLowerCase().includes(q) || l.admissionNo.toLowerCase().includes(q) || (digits.length >= 4 && l.guardians.some((g) => g.phone.replace(/\D/g, '').includes(digits)))))
      .slice(0, 8).map((l) => ({ id: l.id, name: `${l.firstName} ${l.lastName}`, admissionNo: l.admissionNo, section: secName(db, l.sectionId), guardian: l.guardians[0]?.name, due: byTenant(db.invoices, tenant!.id).filter((i) => i.learnerId === l.id).reduce((a, i) => a + invoiceView(db, i).balance, 0) }))
  })),

  http.get('/api/fees/counter/:learnerId', handle<{ learnerId: string }>(({ request, params }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const l = byTenant(db.learners, tenant!.id).find((x) => x.id === params.learnerId)
    if (!l) throw new ApiError(404, 'Student not found')
    const invs = byTenant(db.invoices, tenant!.id).filter((i) => i.learnerId === l.id).map((i) => invoiceView(db, i)).sort((a, b) => a.dueDate.localeCompare(b.dueDate))
    return {
      learner: { id: l.id, name: `${l.firstName} ${l.lastName}`, admissionNo: l.admissionNo, section: secName(db, l.sectionId), rollNo: l.rollNo, guardians: l.guardians.map((g) => ({ name: g.name, relation: g.relation, phone: g.phone })), photo: l.photo, category: l.socialCategory },
      invoices: invs, due: invs.reduce((a, i) => a + i.balance, 0), overdue: invs.filter((i) => i.status === 'OVERDUE').reduce((a, i) => a + i.balance, 0),
      history: invs.flatMap((i) => i.payments.map((p) => ({ ...p, invoice: i.number, title: i.title }))).sort((a, b) => b.at.localeCompare(a.at)),
    }
  })),

  http.post('/api/fees/counter/:learnerId/collect', handle<{ learnerId: string }>(async ({ request, params }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const l = byTenant(db.learners, tenant!.id).find((x) => x.id === params.learnerId)
    if (!l) throw new ApiError(404, 'Student not found')
    const b = (await request.json()) as { amount: number; method: PaymentMethod; reference?: string; chequeNo?: string; bank?: string; chequeDate?: string; remarks?: string; invoiceIds?: string[] }
    const amount = Math.round(Number(b.amount) * 100) / 100
    if (!(amount > 0)) throw new ApiError(400, 'Enter the amount received')
    if (b.method === 'CHEQUE' && (!b.chequeNo?.trim() || !b.bank?.trim())) throw new ApiError(400, 'Cheque number and bank are required')
    if ((b.method === 'UPI' || b.method === 'BANK_TRANSFER' || b.method === 'CARD') && !b.reference?.trim()) throw new ApiError(400, 'Enter the UPI / transaction reference')
    const open = byTenant(db.invoices, tenant!.id).filter((i) => i.learnerId === l.id && (!b.invoiceIds?.length || b.invoiceIds.includes(i.id))).map((i) => ({ inv: i, v: invoiceView(db, i) })).filter((x) => x.v.balance > 0).sort((a, c) => a.inv.dueDate.localeCompare(c.inv.dueDate))
    const due = open.reduce((a, x) => a + x.v.balance, 0)
    if (!open.length) throw new ApiError(400, 'Nothing is due')
    if (amount > due + 0.001) throw new ApiError(400, `Amount is more than the ${due} due — record an advance separately`)
    const receiptNo = receiptSeq(db, tenant!)
    const at = new Date().toISOString()
    const reference = b.method === 'CHEQUE' ? `CHQ ${b.chequeNo!.trim()} · ${b.bank!.trim()}${b.chequeDate ? ` · ${b.chequeDate}` : ''}` : b.method === 'CASH' ? receiptNo : b.reference!.trim()
    let left = amount
    const lines: { invoice: string; title: string; amount: number; balanceAfter: number }[] = []
    for (const { inv, v } of open) { // oldest dues first
      if (left <= 0) break
      const pay = Math.min(left, v.balance)
      inv.payments.push({ id: `${inv.id}-p${inv.payments.length + 1}-${Date.now().toString(36)}`, amount: Math.round(pay * 100) / 100, method: b.method, reference, at, receivedBy: user.name, receiptNo, remarks: b.remarks?.trim() || undefined })
      left = Math.round((left - pay) * 100) / 100
      lines.push({ invoice: inv.number, title: inv.title, amount: Math.round(pay * 100) / 100, balanceAfter: Math.round((v.balance - pay) * 100) / 100 })
    }
    audit(db, user, `Counter receipt ${receiptNo}: ${amount} from ${l.firstName} ${l.lastName} (${b.method})`, 'Fees')
    persist()
    return { receiptNo, at, method: b.method, reference, amount, words: tenant!.currency === 'INR' ? `Rupees ${rupeesInWords(amount)}` : `${tenant!.currency} ${amount}`, lines, collectedBy: user.name, remarks: b.remarks?.trim(), learner: { name: `${l.firstName} ${l.lastName}`, admissionNo: l.admissionNo, section: secName(db, l.sectionId), guardian: l.guardians[0]?.name }, balanceAfter: Math.round((due - amount) * 100) / 100, institution: { name: tenant!.name, city: tenant!.city } }
  })),

  // ---------------- day book ----------------
  http.get('/api/fees/daybook', handle(({ request, url }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const date = url.searchParams.get('date') ?? today()
    const rows = byTenant(db.invoices, tenant!.id).flatMap((i) => i.payments.filter((p) => localDay(p.at) === date).map((p) => ({ ...p, invoice: i.number, title: i.title, learnerId: i.learnerId, learner: fullName(db, i.learnerId), admissionNo: db.learners.find((l) => l.id === i.learnerId)?.admissionNo ?? '', section: secName(db, db.learners.find((l) => l.id === i.learnerId)?.sectionId ?? '') })))
      .sort((a, b) => b.at.localeCompare(a.at))
    const byMethod = (['CASH', 'UPI', 'CHEQUE', 'CARD', 'NET_BANKING', 'BANK_TRANSFER'] as PaymentMethod[]).map((m) => ({ method: m, count: rows.filter((r) => r.method === m).length, amount: rows.filter((r) => r.method === m).reduce((a, r) => a + r.amount, 0) })).filter((x) => x.count)
    const week = Array.from({ length: 7 }, (_, k) => { const d = new Date(`${date}T12:00:00`); d.setDate(d.getDate() - (6 - k)); const day = localDay(d.toISOString()); return { date: day, amount: byTenant(db.invoices, tenant!.id).reduce((a, i) => a + i.payments.filter((p) => localDay(p.at) === day).reduce((s, p) => s + p.amount, 0), 0) } })
    return { date, rows, byMethod, total: rows.reduce((a, r) => a + r.amount, 0), cashInHand: rows.filter((r) => r.method === 'CASH').reduce((a, r) => a + r.amount, 0), cheques: rows.filter((r) => r.method === 'CHEQUE').length, week, collectors: [...new Set(rows.map((r) => r.receivedBy))] }
  })),

  // ---------------- defaulters ----------------
  http.get('/api/fees/defaulters', handle(({ request }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const t = today()
    const overdue = byTenant(db.invoices, tenant!.id).map((i) => ({ inv: i, v: invoiceView(db, i) })).filter((x) => x.v.balance > 0 && x.inv.dueDate < t)
    const byLearner = new Map<string, { inv: Invoice; balance: number }[]>()
    overdue.forEach((x) => byLearner.set(x.inv.learnerId, [...(byLearner.get(x.inv.learnerId) ?? []), { inv: x.inv, balance: x.v.balance }]))
    const rows = [...byLearner.entries()].map(([learnerId, list]) => {
      const l = db.learners.find((x) => x.id === learnerId)!
      const oldest = list.reduce((m, x) => (x.inv.dueDate < m ? x.inv.dueDate : m), list[0].inv.dueDate)
      const reminders = list.flatMap((x) => x.inv.reminders ?? []).sort()
      return { learnerId, name: `${l.firstName} ${l.lastName}`, admissionNo: l.admissionNo, sectionId: l.sectionId, section: secName(db, l.sectionId), guardian: l.guardians[0]?.name ?? '', phone: l.guardians[0]?.phone ?? '', amount: Math.round(list.reduce((a, x) => a + x.balance, 0)), oldestDue: oldest, days: Math.round((Date.parse(t) - Date.parse(oldest)) / 86400_000), invoiceIds: list.map((x) => x.inv.id), reminders: reminders.length, lastReminder: reminders.at(-1) ?? null, partPaid: list.some((x) => x.inv.payments.length > 0) }
    }).sort((a, b) => b.amount - a.amount)
    const sections = [...new Set(rows.map((r) => r.sectionId))].map((sid) => { const rs = rows.filter((r) => r.sectionId === sid); return { sectionId: sid, section: secName(db, sid), count: rs.length, amount: rs.reduce((a, r) => a + r.amount, 0), strength: db.learners.filter((l) => l.sectionId === sid && l.status === 'ACTIVE').length } }).sort((a, b) => b.amount - a.amount)
    return { rows, sections, total: rows.reduce((a, r) => a + r.amount, 0), buckets: [[0, 30], [31, 60], [61, 90], [91, 9999]].map(([lo, hi]) => ({ label: hi > 9000 ? `${lo}+ days` : `${lo}–${hi} days`, count: rows.filter((r) => r.days >= lo && r.days <= hi).length, amount: rows.filter((r) => r.days >= lo && r.days <= hi).reduce((a, r) => a + r.amount, 0) })) }
  })),

  http.post('/api/fees/defaulters/remind', handle(async ({ request }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const { learnerIds, channel } = (await request.json()) as { learnerIds: string[]; channel: 'SMS' | 'WHATSAPP' | 'EMAIL' }
    if (!learnerIds?.length) throw new ApiError(400, 'Choose at least one student')
    const at = new Date().toISOString()
    let n = 0
    byTenant(db.invoices, tenant!.id).filter((i) => learnerIds.includes(i.learnerId) && invoiceView(db, i).balance > 0).forEach((i) => { i.reminders = [...(i.reminders ?? []), at]; n++ })
    learnerIds.forEach((id) => { const l = db.learners.find((x) => x.id === id); const g = l?.guardians[0]; if (l && g) db.deliveries.push({ id: 'dl-fee-' + id + '-' + Date.now().toString(36), tenantId: tenant!.id, announcementId: 'fee-reminder', recipient: g.name, to: channel === 'EMAIL' ? g.email : g.phone, channel: channel === 'WHATSAPP' ? 'WHATSAPP' : channel === 'EMAIL' ? 'EMAIL' : 'SMS', template: 'fee_reminder', status: 'DELIVERED', at, attempts: 1 }) })
    audit(db, user, `Fee reminders by ${channel} to ${learnerIds.length} parent(s) (${n} invoices)`, 'Fees')
    persist()
    return { parents: learnerIds.length, invoices: n }
  })),
]

// ---------------- attendance register & chronic absence ----------------
schoolOpsHandlers.push(
  http.get('/api/attendance/register', handle(({ request, url }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN', 'FACULTY')
    const mine = (sid: string) => user.role === 'INST_ADMIN' || db.sections.some((s) => s.id === sid && s.classTeacherId === user.personId) || db.slots.some((s) => s.sectionId === sid && s.staffId === user.personId)
    const sections = byTenant(db.sections, tenant!.id).filter((s) => mine(s.id) && db.learners.some((l) => l.sectionId === s.id && l.status === 'ACTIVE'))
      .sort((a, b) => Number(b.classTeacherId === user.personId) - Number(a.classTeacherId === user.personId) || a.name.localeCompare(b.name, undefined, { numeric: true }))
    const sectionId = url.searchParams.get('sectionId') ?? sections[0]?.id ?? ''
    if (sectionId && !mine(sectionId)) throw new ApiError(403, 'Not your class')
    const month = url.searchParams.get('month') ?? today().slice(0, 7)
    const sheets = db.attendance.filter((a) => a.sectionId === sectionId && a.date.startsWith(month)).sort((a, b) => a.date.localeCompare(b.date))
    const allSheets = db.attendance.filter((a) => a.sectionId === sectionId).sort((a, b) => b.date.localeCompare(a.date))
    const learners = db.learners.filter((l) => l.sectionId === sectionId && l.status === 'ACTIVE').sort((a, b) => a.rollNo - b.rollNo)
    return {
      sections: sections.map((s) => ({ id: s.id, name: s.name })), sectionId, month, days: sheets.map((s) => s.date),
      rows: learners.map((l) => {
        const marks = sheets.map((s) => s.marks[l.id] ?? null)
        const present = marks.filter((m) => m === 'P' || m === 'L').length
        let streak = 0; for (const s of allSheets) { if (s.marks[l.id] === 'A') streak++; else break }
        return { learnerId: l.id, rollNo: l.rollNo, name: `${l.firstName} ${l.lastName}`, marks, present, absent: marks.filter((m) => m === 'A').length, late: marks.filter((m) => m === 'L').length, pct: sheets.length ? Math.round((present / sheets.length) * 1000) / 10 : null, streak, phone: l.guardians[0]?.phone }
      }),
      daily: sheets.map((s) => ({ date: s.date, present: Object.values(s.marks).filter((m) => m === 'P' || m === 'L').length, total: Object.keys(s.marks).length })),
    }
  })),
)
