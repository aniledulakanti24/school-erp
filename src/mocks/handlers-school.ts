// Phase 8 school essentials: certificates (TC / bonafide / character / study), year-end promotion,
// homework diary with parent acknowledgement, health & infirmary, incidents, front office, calendar & PTM booking.
import { http } from 'msw'
import { persist } from './db'
import type { Db } from './seed'
import { ApiError, attendanceStats, audit, auth, byTenant, handle, requireRole } from './handlers'
import { invoiceView } from './handlers-phase2'
import { passMark } from '@/lib/frameworks'
import type { CalendarEvent, CertificateKind, HomeworkEntry, Incident, PromotionRun, PtmSlot, User } from '@/types'

const now = () => new Date().toISOString()
const today = () => now().slice(0, 10)
const rid = (p: string) => `${p}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`
const name = (db: Db, id?: string) => { const l = db.learners.find((x) => x.id === id); return l ? `${l.firstName} ${l.lastName}` : '' }
const sectionName = (db: Db, id: string) => db.sections.find((s) => s.id === id)?.name ?? ''
const teaches = (db: Db, user: User, sectionId: string) => user.role === 'INST_ADMIN' || db.sections.some((s) => s.id === sectionId && s.classTeacherId === user.personId) || db.slots.some((s) => s.sectionId === sectionId && s.staffId === user.personId)
const canSeeLearner = (db: Db, user: User, id: string) => {
  const l = db.learners.find((x) => x.id === id && x.tenantId === user.tenantId)
  return !!l && (user.role === 'INST_ADMIN' || (user.role === 'STUDENT' && user.personId === id) || (user.role === 'GUARDIAN' && !!user.learnerIds?.includes(id)) || (user.role === 'FACULTY' && teaches(db, user, l.sectionId)))
}
const KIND: Record<CertificateKind, { code: string; label: string }> = {
  TC: { code: 'TC', label: 'Transfer certificate' }, BONAFIDE: { code: 'BON', label: 'Bonafide certificate' }, CHARACTER: { code: 'CHR', label: 'Character certificate' },
  STUDY: { code: 'STD', label: 'Study certificate' }, STUDY_CONDUCT: { code: 'SCC', label: 'Study & conduct certificate' }, MIGRATION: { code: 'MIG', label: 'Migration certificate' },
}
const rank = (code: string) => (code === 'LKG' ? 0 : code === 'UKG' ? 1 : /^G\d+$/.test(code) ? Number(code.slice(1)) + 1 : -1)

export const schoolHandlers = [
  // ---------------- certificates ----------------
  http.get('/api/certificates', handle(({ request }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    return byTenant(db.certificates, tenant!.id).sort((a, b) => b.issuedAt.localeCompare(a.issuedAt)).map((c) => ({ ...c, learnerName: name(db, c.learnerId), label: KIND[c.kind].label }))
  })),

  http.get('/api/certificates/:id', handle<{ id: string }>(({ request, params }) => {
    const { db, user, tenant } = auth(request)
    const c = byTenant(db.certificates, tenant!.id).find((x) => x.id === params.id)
    if (!c || !canSeeLearner(db, user, c.learnerId)) throw new ApiError(404, 'Certificate not found')
    const l = db.learners.find((x) => x.id === c.learnerId)!
    const prog = db.programs.find((p) => p.id === l.programId)
    const stats = attendanceStats(db, tenant!.id).get(l.id)
    const invs = db.invoices.filter((i) => i.learnerId === l.id).map((i) => invoiceView(db, i))
    return {
      ...c, label: KIND[c.kind].label, institution: { name: tenant!.name, city: tenant!.city, framework: tenant!.framework, affiliation: tenant!.framework === 'CBSE' ? 'Affiliated to CBSE, New Delhi' : '' },
      learner: { name: `${l.firstName} ${l.lastName}`, admissionNo: l.admissionNo, dob: l.dob, gender: l.gender, nationality: l.nationality, guardian: l.guardians[0]?.name ?? '', guardianRelation: l.guardians[0]?.relation ?? '', category: l.socialCategory ?? 'GENERAL', enrolledOn: l.enrolledOn, apaarId: l.apaarId, className: prog?.name, section: sectionName(db, l.sectionId) },
      attendance: stats ? { present: stats.present, total: stats.total } : null, duesCleared: invs.every((i) => i.balance <= 0),
    }
  })),

  http.post('/api/certificates', handle(async ({ request }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const b = (await request.json()) as { kind: CertificateKind; learnerId: string; fields: Record<string, string>; markWithdrawn?: boolean }
    const l = byTenant(db.learners, tenant!.id).find((x) => x.id === b.learnerId)
    if (!l || !KIND[b.kind]) throw new ApiError(400, 'Choose a learner and a certificate type')
    if (b.kind === 'TC') {
      if (byTenant(db.certificates, tenant!.id).some((c) => c.kind === 'TC' && c.learnerId === l.id && c.status === 'ISSUED')) throw new ApiError(409, 'A transfer certificate was already issued — cancel it first to reissue')
      const dues = db.invoices.filter((i) => i.learnerId === l.id).map((i) => invoiceView(db, i)).reduce((a, i) => a + i.balance, 0)
      if (dues > 0 && b.fields.duesWaived !== 'yes') throw new ApiError(400, `Fees of ${tenant!.currency} ${dues.toLocaleString()} are outstanding — clear them or record a waiver`)
      if (!b.fields.reason?.trim() || !b.fields.leavingDate) throw new ApiError(400, 'Reason for leaving and date of leaving are required on a TC')
    }
    if (b.kind === 'BONAFIDE' && !b.fields.purpose?.trim()) throw new ApiError(400, 'State the purpose (e.g. passport, bank account, scholarship)')
    const year = new Date().getFullYear()
    const n = byTenant(db.certificates, tenant!.id).filter((c) => c.kind === b.kind && c.serial.includes(`/${year}/`)).length + 1
    const c = { id: rid('cert'), tenantId: tenant!.id, kind: b.kind, serial: `${tenant!.shortName}/${KIND[b.kind].code}/${year}/${String(n).padStart(4, '0')}`, learnerId: l.id, issuedAt: now(), issuedBy: user.name, fields: b.fields, status: 'ISSUED' as const }
    db.certificates.push(c)
    if (b.kind === 'TC' && b.markWithdrawn) l.status = 'WITHDRAWN'
    audit(db, user, `Issued ${KIND[b.kind].label} ${c.serial} to ${l.firstName} ${l.lastName}`, 'Certificates')
    persist()
    return c
  })),

  http.post('/api/certificates/:id/cancel', handle<{ id: string }>(async ({ request, params }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const c = byTenant(db.certificates, tenant!.id).find((x) => x.id === params.id)
    if (!c || c.status !== 'ISSUED') throw new ApiError(404, 'Certificate not found')
    const { reason } = (await request.json()) as { reason: string }
    if (!reason?.trim()) throw new ApiError(400, 'Record why it is cancelled')
    c.status = 'CANCELLED'; c.cancelReason = reason.trim()
    audit(db, user, `Cancelled ${c.serial}: ${reason}`, 'Certificates')
    persist()
    return c
  })),

  // ---------------- year-end promotion (schools) ----------------
  http.get('/api/promotion', handle(({ request }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    if (tenant!.type !== 'SCHOOL') throw new ApiError(400, 'Colleges progress by semester and credits')
    return byTenant(db.promotions, tenant!.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  })),

  http.post('/api/promotion/draft', handle(({ request }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const t = tenant!
    if (t.type !== 'SCHOOL') throw new ApiError(400, 'Colleges progress by semester and credits')
    db.promotions = db.promotions.filter((p) => !(p.tenantId === t.id && p.status === 'DRAFT'))
    const stats = attendanceStats(db, t.id)
    const pm = passMark(t.framework)
    const programs = byTenant(db.programs, t.id).filter((p) => rank(p.code) >= 0).sort((a, b) => rank(a.code) - rank(b.code))
    const published = db.assessments.filter((a) => a.tenantId === t.id && a.status === 'PUBLISHED')
    const rows: PromotionRun['rows'] = []
    for (const l of byTenant(db.learners, t.id).filter((x) => x.status === 'ACTIVE')) {
      const prog = programs.find((p) => p.id === l.programId)
      if (!prog) continue
      const from = db.sections.find((s) => s.id === l.sectionId)!
      const next = programs[programs.indexOf(prog) + 1]
      const s = stats.get(l.id); const att = s && s.total ? (s.present / s.total) * 100 : null
      // subjects below the pass mark in published assessments
      const fails = db.marks.filter((m) => m.sectionId === l.sectionId && published.some((a) => a.id === m.assessmentId)).filter((m) => { const v = m.marks[l.id]; const a = published.find((x) => x.id === m.assessmentId)!; return typeof v === 'number' && (v / a.maxMarks) * 100 < pm }).map((m) => m.courseId)
      const failed = new Set(fails).size
      const g = rank(prog.code) - 1 // grade number (LKG -1, UKG 0)
      let decision: PromotionRun['rows'][number]['decision'] = next ? 'PROMOTE' : 'GRADUATE'
      let reason = next ? 'Meets requirements' : 'Completed the final class'
      // RTE (amended 2019): no detention up to Grade 8 except Grades 5 & 8 after a re-examination; flag, don't detain automatically
      if (next && g >= 9 && failed >= 2) { decision = 'DETAIN'; reason = `Below the pass mark in ${failed} subjects` }
      else if (next && att !== null && att < 75) reason = `Attendance ${att.toFixed(0)}% — review before promoting`
      else if (next && failed) reason = `Below the pass mark in ${failed} subject(s) — remedial support`
      const suffix = from.name.split('-').pop()
      const target = next ? byTenant(db.sections, t.id).find((x) => x.programId === next.id && x.name.endsWith(`-${suffix}`)) ?? byTenant(db.sections, t.id).find((x) => x.programId === next.id) : undefined
      rows.push({ learnerId: l.id, fromSectionId: from.id, toSectionId: decision === 'PROMOTE' ? target?.id ?? null : decision === 'DETAIN' ? from.id : null, decision, reason })
    }
    const run: PromotionRun = { id: rid('prom'), tenantId: t.id, createdAt: now(), createdBy: user.name, status: 'DRAFT', rows }
    db.promotions.push(run)
    persist()
    return run
  })),

  http.patch('/api/promotion/:id/rows/:learnerId', handle<{ id: string; learnerId: string }>(async ({ request, params }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const run = byTenant(db.promotions, tenant!.id).find((x) => x.id === params.id && x.status === 'DRAFT')
    const row = run?.rows.find((r) => r.learnerId === params.learnerId)
    if (!run || !row) throw new ApiError(404, 'Draft row not found')
    const { decision } = (await request.json()) as { decision: PromotionRun['rows'][number]['decision'] }
    const from = db.sections.find((s) => s.id === row.fromSectionId)!
    const programs = byTenant(db.programs, tenant!.id).filter((p) => rank(p.code) >= 0).sort((a, b) => rank(a.code) - rank(b.code))
    const next = programs[programs.findIndex((p) => p.id === from.programId) + 1]
    if (decision === 'PROMOTE' && !next) throw new ApiError(400, 'This is the final class — choose Graduate')
    row.decision = decision
    row.toSectionId = decision === 'PROMOTE' ? byTenant(db.sections, tenant!.id).find((x) => x.programId === next!.id && x.name.endsWith(`-${from.name.split('-').pop()}`))?.id ?? null : decision === 'DETAIN' ? from.id : null
    row.reason = `Changed to ${decision.toLowerCase()} by ${user.name}`
    persist()
    return row
  })),

  http.post('/api/promotion/:id/apply', handle<{ id: string }>(({ request, params }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const run = byTenant(db.promotions, tenant!.id).find((x) => x.id === params.id && x.status === 'DRAFT')
    if (!run) throw new ApiError(404, 'Draft not found')
    let promoted = 0; let graduated = 0; let detained = 0
    for (const r of run.rows) {
      const l = db.learners.find((x) => x.id === r.learnerId)
      if (!l) continue
      if (r.decision === 'GRADUATE') { l.status = 'ALUMNI'; graduated++ }
      else if (r.decision === 'PROMOTE' && r.toSectionId) { const s = db.sections.find((x) => x.id === r.toSectionId)!; l.sectionId = s.id; l.programId = s.programId; promoted++ }
      else detained++
    }
    run.status = 'APPLIED'
    audit(db, user, `Year-end promotion applied: ${promoted} promoted, ${detained} retained, ${graduated} graduated`, 'Academics')
    persist()
    return { promoted, detained, graduated }
  })),

  // ---------------- homework diary ----------------
  http.get('/api/diary', handle(({ request, url }) => {
    const { db, user } = auth(request)
    const learnerId = url.searchParams.get('learnerId')
    const sectionId = url.searchParams.get('sectionId')
    if (user.role === 'STUDENT' || user.role === 'GUARDIAN') {
      const id = user.role === 'STUDENT' ? user.personId! : learnerId ?? user.learnerIds?.[0] ?? ''
      if (!canSeeLearner(db, user, id)) throw new ApiError(403, 'Not your child')
      const l = db.learners.find((x) => x.id === id)!
      return { entries: db.homework.filter((h) => h.sectionId === l.sectionId).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 40).map((h) => ({ ...h, course: db.courses.find((c) => c.id === h.courseId)?.name, acked: h.acks.some((a) => a.learnerId === id), acks: undefined })), learnerId: id }
    }
    requireRole(user, 'INST_ADMIN', 'FACULTY')
    const mine = db.slots.filter((s) => s.tenantId === user.tenantId && (user.role === 'INST_ADMIN' || s.staffId === user.personId))
    const sec = sectionId ?? db.sections.find((s) => s.classTeacherId === user.personId && mine.some((m) => m.sectionId === s.id))?.id ?? mine[0]?.sectionId ?? ''
    if (!teaches(db, user, sec)) throw new ApiError(403, 'Not your class')
    const size = db.learners.filter((l) => l.sectionId === sec && l.status === 'ACTIVE').length
    return {
      sections: [...new Set(mine.map((s) => s.sectionId))].map((id) => ({ id, name: sectionName(db, id) })),
      courses: [...new Map(db.slots.filter((s) => s.sectionId === sec && (user.role === 'INST_ADMIN' || s.staffId === user.personId)).map((s) => [s.courseId, { id: s.courseId, name: db.courses.find((c) => c.id === s.courseId)?.name }])).values()],
      sectionId: sec, classSize: size,
      entries: db.homework.filter((h) => h.sectionId === sec).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 40).map((h) => ({ ...h, course: db.courses.find((c) => c.id === h.courseId)?.name, ackCount: h.acks.length })),
    }
  })),

  http.post('/api/diary', handle(async ({ request }) => {
    const { db, user } = auth(request)
    requireRole(user, 'INST_ADMIN', 'FACULTY')
    const b = (await request.json()) as Partial<HomeworkEntry>
    if (!b.sectionId || !b.courseId || !b.title?.trim() || !b.dueDate) throw new ApiError(400, 'Class, subject, title and due date are required')
    if (user.role === 'FACULTY' && !db.slots.some((s) => s.sectionId === b.sectionId && s.courseId === b.courseId && s.staffId === user.personId)) throw new ApiError(403, 'You do not teach this subject in this class')
    if (b.dueDate < today()) throw new ApiError(400, 'The due date cannot be in the past')
    const h: HomeworkEntry = { id: rid('hw'), tenantId: user.tenantId, sectionId: b.sectionId, courseId: b.courseId, date: today(), dueDate: b.dueDate, title: b.title.trim(), details: b.details?.trim() ?? '', by: user.name, acks: [] }
    db.homework.push(h)
    persist()
    return h
  })),

  http.post('/api/diary/:id/ack', handle<{ id: string }>(async ({ request, params }) => {
    const { db, user } = auth(request)
    requireRole(user, 'GUARDIAN')
    const h = db.homework.find((x) => x.id === params.id && x.tenantId === user.tenantId)
    const { learnerId } = (await request.json()) as { learnerId: string }
    const l = db.learners.find((x) => x.id === learnerId)
    if (!h || !l || !user.learnerIds?.includes(learnerId) || l.sectionId !== h.sectionId) throw new ApiError(404, 'Diary entry not found')
    if (!h.acks.some((a) => a.learnerId === learnerId)) h.acks.push({ learnerId, at: now(), by: user.name })
    persist()
    return { ok: true }
  })),

  // ---------------- health & infirmary ----------------
  http.get('/api/health/:learnerId', handle<{ learnerId: string }>(({ request, params }) => {
    const { db, user } = auth(request)
    if (!canSeeLearner(db, user, params.learnerId)) throw new ApiError(403, 'Health records are visible to the learner’s family, class teachers and the school office')
    const l = db.learners.find((x) => x.id === params.learnerId)!
    const rec = db.health.find((h) => h.learnerId === l.id) ?? { learnerId: l.id, tenantId: l.tenantId, allergies: [], conditions: [], medications: [], vaccinations: [], checkups: [], visits: [] }
    return { ...rec, name: `${l.firstName} ${l.lastName}`, bloodGroup: l.bloodGroup ?? '—', dob: l.dob, canEdit: user.role === 'INST_ADMIN' || user.role === 'FACULTY' }
  })),

  http.get('/api/health', handle(({ request, url }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN', 'FACULTY')
    const sectionId = url.searchParams.get('sectionId') ?? ''
    if (!teaches(db, user, sectionId)) throw new ApiError(403, 'Not your class')
    return db.learners.filter((l) => l.sectionId === sectionId && l.status === 'ACTIVE').sort((a, b) => a.rollNo - b.rollNo).map((l) => {
      const h = db.health.find((x) => x.learnerId === l.id && x.tenantId === tenant!.id)
      const last = h?.checkups.at(-1)
      return { learnerId: l.id, name: `${l.firstName} ${l.lastName}`, bloodGroup: l.bloodGroup ?? '—', allergies: h?.allergies ?? [], conditions: h?.conditions ?? [], lastCheckup: last?.date ?? null, bmi: last ? Math.round((last.weightKg / (last.heightCm / 100) ** 2) * 10) / 10 : null, visits30: h?.visits.filter((v) => v.at >= new Date(Date.now() - 30 * 86400_000).toISOString()).length ?? 0 }
    })
  })),

  http.post('/api/health/:learnerId/:kind', handle<{ learnerId: string; kind: string }>(async ({ request, params }) => {
    const { db, user } = auth(request)
    requireRole(user, 'INST_ADMIN', 'FACULTY')
    if (!canSeeLearner(db, user, params.learnerId)) throw new ApiError(403, 'Not your learner')
    const l = db.learners.find((x) => x.id === params.learnerId)!
    let h = db.health.find((x) => x.learnerId === l.id)
    if (!h) { h = { learnerId: l.id, tenantId: l.tenantId, allergies: [], conditions: [], medications: [], vaccinations: [], checkups: [], visits: [] }; db.health.push(h) }
    const b = (await request.json()) as Record<string, unknown>
    if (params.kind === 'visit') {
      if (!String(b.complaint ?? '').trim()) throw new ApiError(400, 'Record the complaint')
      h.visits.push({ id: rid('v'), at: now(), complaint: String(b.complaint).trim(), action: String(b.action ?? '').trim(), sentHome: !!b.sentHome, guardianInformed: !!b.guardianInformed, by: user.name })
    } else if (params.kind === 'checkup') {
      const hc = Number(b.heightCm); const wk = Number(b.weightKg)
      if (!(hc > 50 && hc < 230) || !(wk > 8 && wk < 200)) throw new ApiError(400, 'Height (cm) and weight (kg) look wrong')
      h.checkups.push({ date: today(), heightCm: hc, weightKg: wk, visionL: String(b.visionL ?? '6/6'), visionR: String(b.visionR ?? '6/6'), notes: String(b.notes ?? '') })
    } else if (params.kind === 'profile') {
      const list = (k: string) => String(b[k] ?? '').split(',').map((x) => x.trim()).filter(Boolean)
      h.allergies = list('allergies'); h.conditions = list('conditions'); h.medications = list('medications')
    } else throw new ApiError(404, 'Unknown record type')
    persist()
    return h
  })),

  // ---------------- incidents ----------------
  http.get('/api/incidents', handle(({ request }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN', 'FACULTY', 'GUARDIAN', 'STUDENT')
    return byTenant(db.incidents, tenant!.id).filter((i) => canSeeLearner(db, user, i.learnerId)).sort((a, b) => b.at.localeCompare(a.at)).map((i) => ({ ...i, learnerName: name(db, i.learnerId), section: sectionName(db, db.learners.find((l) => l.id === i.learnerId)?.sectionId ?? '') }))
  })),

  http.post('/api/incidents', handle(async ({ request }) => {
    const { db, user } = auth(request)
    requireRole(user, 'INST_ADMIN', 'FACULTY')
    const b = (await request.json()) as Partial<Incident>
    if (!b.learnerId || !canSeeLearner(db, user, b.learnerId)) throw new ApiError(400, 'Choose one of your learners')
    if (!b.description?.trim()) throw new ApiError(400, 'Describe what happened, factually')
    const i: Incident = { id: rid('inc'), tenantId: user.tenantId, learnerId: b.learnerId, at: now(), category: b.category ?? 'OTHER', severity: b.severity === 'MAJOR' ? 'MAJOR' : 'MINOR', description: b.description.trim(), action: b.action?.trim() ?? '', reportedBy: user.name, guardianInformed: !!b.guardianInformed, resolved: false }
    db.incidents.push(i)
    persist()
    return i
  })),

  http.patch('/api/incidents/:id', handle<{ id: string }>(async ({ request, params }) => {
    const { db, user } = auth(request)
    requireRole(user, 'INST_ADMIN', 'FACULTY')
    const i = db.incidents.find((x) => x.id === params.id && x.tenantId === user.tenantId)
    if (!i || !canSeeLearner(db, user, i.learnerId)) throw new ApiError(404, 'Incident not found')
    const b = (await request.json()) as Partial<Incident>
    if (b.resolved !== undefined) i.resolved = b.resolved
    if (b.guardianInformed !== undefined) i.guardianInformed = b.guardianInformed
    if (b.action !== undefined) i.action = b.action
    persist()
    return i
  })),

  // ---------------- front office ----------------
  http.get('/api/front-office', handle(({ request }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN', 'FACULTY', 'GUARDIAN')
    const passes = byTenant(db.gatePasses, tenant!.id).filter((g) => g.requestedAt.slice(0, 10) >= new Date(Date.now() - 7 * 86400_000).toISOString().slice(0, 10) && canSeeLearner(db, user, g.learnerId)).sort((a, b) => b.requestedAt.localeCompare(a.requestedAt)).map((g) => ({ ...g, learnerName: name(db, g.learnerId), section: sectionName(db, db.learners.find((l) => l.id === g.learnerId)?.sectionId ?? '') }))
    return { visitors: user.role === 'INST_ADMIN' ? byTenant(db.visitors, tenant!.id).sort((a, b) => b.inAt.localeCompare(a.inAt)).slice(0, 100) : [], passes }
  })),

  http.post('/api/visitors', handle(async ({ request }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const b = (await request.json()) as { name: string; phone: string; purpose: string; host: string; idProof: string }
    if (!b.name?.trim() || !b.purpose?.trim() || !b.host?.trim()) throw new ApiError(400, 'Name, purpose and whom they are meeting are required')
    const badge = `V-${101 + byTenant(db.visitors, tenant!.id).filter((v) => v.inAt.slice(0, 10) === today()).length}`
    // store only the last 4 characters of an ID number
    const idProof = b.idProof?.trim() ? b.idProof.trim().replace(/\d(?=(?:\D*\d){4})/g, '•') : 'Not shown'
    const v = { id: rid('vis'), tenantId: tenant!.id, name: b.name.trim(), phone: b.phone?.trim() ?? '', purpose: b.purpose.trim(), host: b.host.trim(), idProof, badge, inAt: now() }
    db.visitors.push(v)
    persist()
    return v
  })),

  http.post('/api/visitors/:id/out', handle<{ id: string }>(({ request, params }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const v = byTenant(db.visitors, tenant!.id).find((x) => x.id === params.id)
    if (!v || v.outAt) throw new ApiError(404, 'Visitor not on campus')
    v.outAt = now()
    persist()
    return v
  })),

  http.post('/api/gate-passes', handle(async ({ request }) => {
    const { db, user } = auth(request)
    requireRole(user, 'GUARDIAN', 'INST_ADMIN')
    const b = (await request.json()) as { learnerId: string; reason: string; collector: string }
    if (!canSeeLearner(db, user, b.learnerId)) throw new ApiError(403, 'Not your child')
    if (!b.reason?.trim() || !b.collector?.trim()) throw new ApiError(400, 'Give the reason and who will collect')
    const g = { id: rid('gp'), tenantId: user.tenantId, learnerId: b.learnerId, reason: b.reason.trim(), collector: b.collector.trim(), requestedBy: user.name, requestedAt: now(), status: 'REQUESTED' as const }
    db.gatePasses.push(g)
    persist()
    return g
  })),

  http.patch('/api/gate-passes/:id', handle<{ id: string }>(async ({ request, params }) => {
    const { db, user } = auth(request)
    requireRole(user, 'INST_ADMIN', 'FACULTY')
    const g = db.gatePasses.find((x) => x.id === params.id && x.tenantId === user.tenantId)
    const l = g && db.learners.find((x) => x.id === g.learnerId)
    if (!g || !l || !(user.role === 'INST_ADMIN' || db.sections.some((s) => s.id === l.sectionId && s.classTeacherId === user.personId))) throw new ApiError(404, 'Gate pass not found')
    const { status } = (await request.json()) as { status: 'APPROVED' | 'REJECTED' | 'LEFT' }
    if (status === 'LEFT' && g.status !== 'APPROVED') throw new ApiError(400, 'Approve the pass before the learner leaves')
    if (status !== 'LEFT' && g.status !== 'REQUESTED') throw new ApiError(400, 'Already decided')
    g.status = status
    if (status === 'LEFT') g.leftAt = now(); else g.decidedBy = user.name
    if (status === 'LEFT') db.gateEvents.unshift({ id: rid('ge'), tenantId: g.tenantId, at: g.leftAt!, reader: 'MAIN_GATE', uid: g.id, kind: 'PICKUP', holderId: l.id, holderType: 'LEARNER', holderName: `${l.firstName} ${l.lastName}`, direction: 'OUT', result: 'OK', reason: `Early leave with ${g.collector}: ${g.reason}` })
    persist()
    return g
  })),

  // ---------------- calendar & PTM ----------------
  http.get('/api/calendar', handle(({ request, url }) => {
    const { db, user, tenant } = auth(request)
    const month = url.searchParams.get('month') ?? today().slice(0, 7)
    const events = byTenant(db.events, tenant!.id).filter((e) => e.audience.includes(user.role) && (e.date.startsWith(month) || (e.endDate ?? e.date) >= `${month}-01` && e.date <= `${month}-31`)).sort((a, b) => a.date.localeCompare(b.date))
    const upcoming = byTenant(db.events, tenant!.id).filter((e) => e.audience.includes(user.role) && e.date >= today()).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 8)
    return { events, upcoming }
  })),

  http.post('/api/calendar', handle(async ({ request }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const b = (await request.json()) as Partial<CalendarEvent>
    if (!b.title?.trim() || !b.date) throw new ApiError(400, 'Title and date are required')
    const e: CalendarEvent = { id: rid('ev'), tenantId: tenant!.id, title: b.title.trim(), date: b.date, endDate: b.endDate || undefined, kind: b.kind ?? 'EVENT', audience: b.audience?.length ? b.audience : ['INST_ADMIN', 'FACULTY', 'STUDENT', 'GUARDIAN'], notes: b.notes }
    db.events.push(e)
    audit(db, user, `Calendar: ${e.kind.toLowerCase()} “${e.title}” on ${e.date}`, 'Calendar')
    persist()
    return e
  })),

  http.delete('/api/calendar/:id', handle<{ id: string }>(({ request, params }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    db.events = db.events.filter((e) => !(e.id === params.id && e.tenantId === tenant!.id))
    db.ptmSlots = db.ptmSlots.filter((s) => s.eventId !== params.id)
    persist()
    return { ok: true }
  })),

  http.get('/api/ptm/:eventId', handle<{ eventId: string }>(({ request, params }) => {
    const { db, user } = auth(request)
    const ev = db.events.find((e) => e.id === params.eventId && e.tenantId === user.tenantId && e.kind === 'PTM')
    if (!ev) throw new ApiError(404, 'Meeting not found')
    const staffName = (id: string) => db.staff.find((s) => s.id === id)?.name ?? ''
    if (user.role === 'GUARDIAN') {
      const kids = db.learners.filter((l) => user.learnerIds?.includes(l.id))
      const teachers = new Set(kids.map((k) => db.sections.find((s) => s.id === k.sectionId)?.classTeacherId).filter(Boolean))
      return { event: ev, kids: kids.map((k) => ({ id: k.id, name: k.firstName, teacherId: db.sections.find((s) => s.id === k.sectionId)?.classTeacherId })), slots: db.ptmSlots.filter((s) => s.eventId === ev.id && teachers.has(s.staffId)).sort((a, b) => a.start.localeCompare(b.start)).map((s) => ({ ...s, teacher: staffName(s.staffId), booking: s.booking ? { mine: s.booking.guardianUserId === user.id, learnerId: s.booking.guardianUserId === user.id ? s.booking.learnerId : undefined, note: s.booking.guardianUserId === user.id ? s.booking.note : undefined } : undefined })) }
    }
    requireRole(user, 'INST_ADMIN', 'FACULTY')
    return { event: ev, slots: db.ptmSlots.filter((s) => s.eventId === ev.id && (user.role === 'INST_ADMIN' || s.staffId === user.personId)).sort((a, b) => a.start.localeCompare(b.start)).map((s) => ({ ...s, teacher: staffName(s.staffId), learnerName: s.booking ? name(db, s.booking.learnerId) : undefined })) }
  })),

  http.post('/api/ptm/:eventId/slots', handle<{ eventId: string }>(async ({ request, params }) => {
    const { db, user } = auth(request)
    requireRole(user, 'FACULTY', 'INST_ADMIN')
    const ev = db.events.find((e) => e.id === params.eventId && e.tenantId === user.tenantId && e.kind === 'PTM')
    if (!ev) throw new ApiError(404, 'Meeting not found')
    const b = (await request.json()) as { from: string; to: string; minutes: number; mode: PtmSlot['mode'] }
    const mins = Math.max(5, Math.min(30, Number(b.minutes) || 10))
    if (!b.from || !b.to || b.from >= b.to) throw new ApiError(400, 'Choose a start and end time')
    const staffId = user.personId!
    db.ptmSlots = db.ptmSlots.filter((s) => !(s.eventId === ev.id && s.staffId === staffId && !s.booking))
    let t = new Date(`${ev.date}T${b.from}:00`); const end = new Date(`${ev.date}T${b.to}:00`); let n = 0
    while (t.getTime() + mins * 60_000 <= end.getTime()) {
      const start = `${ev.date}T${t.toTimeString().slice(0, 8)}`
      if (!db.ptmSlots.some((s) => s.eventId === ev.id && s.staffId === staffId && s.start === start)) { db.ptmSlots.push({ id: rid('ptm'), tenantId: user.tenantId, eventId: ev.id, staffId, start, minutes: mins, mode: b.mode === 'ONLINE' ? 'ONLINE' : 'IN_PERSON' }); n++ }
      t = new Date(t.getTime() + mins * 60_000)
    }
    persist()
    return { created: n }
  })),

  http.post('/api/ptm/slots/:id/book', handle<{ id: string }>(async ({ request, params }) => {
    const { db, user } = auth(request)
    requireRole(user, 'GUARDIAN')
    const s = db.ptmSlots.find((x) => x.id === params.id && x.tenantId === user.tenantId)
    if (!s) throw new ApiError(404, 'Slot not found')
    const { learnerId, note } = (await request.json()) as { learnerId: string; note?: string }
    const l = db.learners.find((x) => x.id === learnerId)
    if (!l || !user.learnerIds?.includes(l.id) || db.sections.find((x) => x.id === l.sectionId)?.classTeacherId !== s.staffId) throw new ApiError(403, 'Book with your child’s class teacher')
    if (s.booking) throw new ApiError(409, 'Someone just booked this slot — choose another')
    if (db.ptmSlots.some((x) => x.eventId === s.eventId && x.booking?.learnerId === l.id)) throw new ApiError(409, `You already have a slot for ${l.firstName} — cancel it to change`)
    s.booking = { guardianUserId: user.id, learnerId: l.id, note: note?.trim() ?? '', at: now() }
    persist()
    return s
  })),

  http.delete('/api/ptm/slots/:id/book', handle<{ id: string }>(({ request, params }) => {
    const { db, user } = auth(request)
    const s = db.ptmSlots.find((x) => x.id === params.id && x.tenantId === user.tenantId)
    if (!s?.booking || (s.booking.guardianUserId !== user.id && user.role !== 'INST_ADMIN' && s.staffId !== user.personId)) throw new ApiError(404, 'Booking not found')
    s.booking = undefined
    persist()
    return { ok: true }
  })),
]
