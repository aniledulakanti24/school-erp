// One learner, everything the school knows: fees, health, discipline, documents, messages and a dated timeline.
import { http } from 'msw'
import { ApiError, auth, canSeeLearner, handle } from './handlers'
import { invoiceView } from './handlers-phase2'

type Ev = { at: string; kind: 'enrolled' | 'absence' | 'payment' | 'invoice' | 'health' | 'incident' | 'award' | 'certificate' | 'message' | 'library' | 'gatepass'; title: string; detail?: string; tone: 'brand' | 'success' | 'warning' | 'danger' | 'info' }

export const profileHandlers = [
  http.get('/api/learners/:id/360', handle<{ id: string }>(({ request, params }) => {
    const { db, user } = auth(request)
    const l = db.learners.find((x) => x.id === params.id)
    if (!l || !canSeeLearner(db, user, l)) throw new ApiError(404, 'Learner not found')
    const staffView = user.role === 'INST_ADMIN' || user.role === 'FACULTY'
    const invoices = db.invoices.filter((i) => i.learnerId === l.id).map((i) => invoiceView(db, i)).sort((a, b) => b.dueDate.localeCompare(a.dueDate))
    const health = db.health.find((h) => h.learnerId === l.id) ?? null
    const incidents = staffView || user.role === 'GUARDIAN' ? db.incidents.filter((x) => x.learnerId === l.id).sort((a, b) => b.at.localeCompare(a.at)) : []
    const awards = db.houseAwards.filter((x) => x.learnerId === l.id).sort((a, b) => b.at.localeCompare(a.at))
    const certificates = db.certificates.filter((x) => x.learnerId === l.id)
    const loans = db.loans.filter((x) => x.borrowerId === l.id).map((x) => ({ ...x, title: db.books.find((b) => b.id === x.bookId)?.title ?? 'Book' }))
    const app = db.applications.find((a) => a.tenantId === l.tenantId && a.applicantName.toLowerCase() === `${l.firstName} ${l.lastName}`.toLowerCase())
    const phones = new Set(l.guardians.map((g) => g.phone).filter(Boolean))
    const messages = db.deliveries.filter((d) => d.tenantId === l.tenantId && phones.has(d.to)).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 40)
    const passes = db.gatePasses.filter((g) => g.learnerId === l.id)

    const documents = [
      ...(app?.documents ?? []).map((d) => ({ name: d.name, source: 'Admission', status: d.verified ? 'Verified' : 'Pending', at: app!.createdAt })),
      ...certificates.map((c) => ({ name: `${c.kind.replace(/_/g, ' ').toLowerCase()} certificate · ${c.serial}`, source: 'Issued by school', status: c.status === 'ISSUED' ? 'Issued' : 'Cancelled', at: c.issuedAt })),
      ...(l.photo ? [{ name: 'Photograph', source: 'ID card', status: 'On file', at: l.enrolledOn }] : []),
    ]

    const ev: Ev[] = [{ at: `${l.enrolledOn}T09:00:00`, kind: 'enrolled', title: 'Enrolled', detail: `Admission no. ${l.admissionNo}`, tone: 'brand' }]
    for (const s of db.attendance) if (s.sectionId === l.sectionId && s.marks[l.id] === 'A') ev.push({ at: `${s.date}T09:00:00`, kind: 'absence', title: 'Absent', detail: 'Parent alerted by SMS', tone: 'danger' })
    for (const i of invoices) {
      ev.push({ at: `${i.issuedOn ?? i.dueDate}T08:00:00`, kind: 'invoice', title: `Invoice ${i.number}`, detail: `${i.title} · due ${i.dueDate}`, tone: 'info' })
      for (const p of i.payments) ev.push({ at: p.at, kind: 'payment', title: 'Fee paid', detail: `${i.title} · ${p.method.toLowerCase().replace('_', ' ')}${p.receiptNo ? ` · ${p.receiptNo}` : ''}`, tone: 'success' })
    }
    for (const v of health?.visits ?? []) ev.push({ at: v.at, kind: 'health', title: `Nurse visit: ${v.complaint}`, detail: v.action, tone: v.sentHome ? 'warning' : 'info' })
    for (const x of incidents) ev.push({ at: x.at, kind: 'incident', title: `${x.category.toLowerCase()} (${x.severity.toLowerCase()})`, detail: x.description, tone: x.severity === 'MAJOR' ? 'danger' : 'warning' })
    for (const a of awards) ev.push({ at: a.at, kind: 'award', title: `+${a.points} house points`, detail: a.reason, tone: 'success' })
    for (const c of certificates) ev.push({ at: c.issuedAt, kind: 'certificate', title: 'Certificate issued', detail: c.serial, tone: 'brand' })
    for (const x of loans) ev.push({ at: `${x.issuedOn}T10:00:00`, kind: 'library', title: `Borrowed “${x.title}”`, detail: x.returnedOn ? 'Returned' : `Due ${x.dueOn}`, tone: 'info' })
    for (const g of passes) ev.push({ at: g.requestedAt, kind: 'gatepass', title: 'Early leave', detail: `${g.reason} · ${g.status.toLowerCase()}`, tone: 'warning' })
    for (const m of messages.slice(0, 15)) ev.push({ at: m.at, kind: 'message', title: `${m.channel === 'WHATSAPP' ? 'WhatsApp' : m.channel === 'SMS' ? 'SMS' : 'Email'} to ${m.recipient.split(' (')[0]}`, detail: m.template.replace(/_/g, ' '), tone: 'info' })
    ev.sort((a, b) => b.at.localeCompare(a.at))

    return {
      fees: { invoices, billed: invoices.reduce((a, i) => a + i.net, 0), paid: invoices.reduce((a, i) => a + i.paid, 0), due: invoices.reduce((a, i) => a + i.balance, 0), overdue: invoices.filter((i) => i.status === 'OVERDUE').reduce((a, i) => a + i.balance, 0) },
      health, incidents, awards, documents, loans: loans.slice(0, 10),
      messages: messages.map((m) => ({ id: m.id, at: m.at, channel: m.channel, to: m.recipient, template: m.template, status: m.status })),
      timeline: ev.slice(0, 120),
    }
  })),
]
