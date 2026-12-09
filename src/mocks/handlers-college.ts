// Phase 8 college essentials: anonymous course feedback, mentoring, elective allotment, hall tickets & condonation,
// revaluation / re-totalling, and grievance redressal (UGC 2023 regulations; also used by schools).
import { http } from 'msw'
import { persist } from './db'
import type { Db } from './seed'
import { ApiError, attendanceStats, audit, auth, byTenant, handle, requireRole } from './handlers'
import { invoiceView } from './handlers-phase2'
import { cgpaOf } from './seed-phase4'
import { currentTerm } from './seed-phase8'
import type { Grievance, MentorMeeting, User } from '@/types'

const now = () => new Date().toISOString()
const rid = (p: string) => `${p}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`
const code = (n: number) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => String(b % 10)).join('')
const lname = (db: Db, id?: string) => { const l = db.learners.find((x) => x.id === id); return l ? `${l.firstName} ${l.lastName}` : '' }
export const FEEDBACK_QUESTIONS = [
  { id: 'clarity', text: 'Explains concepts clearly' }, { id: 'preparation', text: 'Comes well prepared' }, { id: 'pace', text: 'Pace of teaching is right' },
  { id: 'engagement', text: 'Encourages questions and participation' }, { id: 'fairness', text: 'Assessment is fair and on time' },
  { id: 'availability', text: 'Available for help outside class' }, { id: 'materials', text: 'Course materials are useful' }, { id: 'overall', text: 'Overall, I learnt a lot' },
]
const MIN_RESPONSES = 5 // results are hidden below this, so no single student can be identified
const myCourses = (db: Db, learnerId: string) => { const l = db.learners.find((x) => x.id === learnerId)!; return [...new Map(db.slots.filter((s) => s.sectionId === l.sectionId).map((s) => [s.courseId, s])).values()] }
const attPct = (db: Db, tenantId: string, id: string) => { const s = attendanceStats(db, tenantId).get(id); return s && s.total ? (s.present / s.total) * 100 : null }

export const collegeHandlers = [
  // ---------------- course feedback ----------------
  http.get('/api/feedback/mine', handle(({ request }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'STUDENT')
    const term = currentTerm(db, tenant!.id)
    const l = db.learners.find((x) => x.id === user.personId)!
    return { term, questions: FEEDBACK_QUESTIONS, courses: myCourses(db, l.id).map((s) => ({ sectionId: s.sectionId, courseId: s.courseId, course: db.courses.find((c) => c.id === s.courseId)?.name, teacher: db.staff.find((x) => x.id === s.staffId)?.name, done: db.feedbackReceipts.some((r) => r.learnerId === l.id && r.term === term && r.key === `${s.sectionId}|${s.courseId}`) })) }
  })),

  http.post('/api/feedback', handle(async ({ request }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'STUDENT')
    const b = (await request.json()) as { sectionId: string; courseId: string; ratings: Record<string, number>; comment?: string }
    const term = currentTerm(db, tenant!.id)
    const slot = myCourses(db, user.personId!).find((s) => s.sectionId === b.sectionId && s.courseId === b.courseId)
    if (!slot) throw new ApiError(403, 'You can only give feedback on your own courses')
    const key = `${b.sectionId}|${b.courseId}`
    if (db.feedbackReceipts.some((r) => r.learnerId === user.personId && r.term === term && r.key === key)) throw new ApiError(409, 'You have already given feedback for this course this term')
    if (FEEDBACK_QUESTIONS.some((q) => !(b.ratings?.[q.id] >= 1 && b.ratings[q.id] <= 5))) throw new ApiError(400, 'Rate every statement from 1 to 5')
    // the response carries no learner id; the receipt only proves participation
    db.feedback.push({ id: rid('fb'), tenantId: tenant!.id, term, sectionId: b.sectionId, courseId: b.courseId, staffId: slot.staffId, ratings: Object.fromEntries(FEEDBACK_QUESTIONS.map((q) => [q.id, Math.round(b.ratings[q.id])])), comment: (b.comment ?? '').trim().slice(0, 600), at: now().slice(0, 10) })
    db.feedbackReceipts.push({ tenantId: tenant!.id, term, learnerId: user.personId!, key })
    persist()
    return { ok: true }
  })),

  http.get('/api/feedback/report', handle(({ request }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN', 'FACULTY')
    const term = currentTerm(db, tenant!.id)
    const rows = byTenant(db.feedback, tenant!.id).filter((f) => f.term === term && (user.role === 'INST_ADMIN' || f.staffId === user.personId))
    const groups = new Map<string, typeof rows>()
    rows.forEach((r) => { const k = `${r.sectionId}|${r.courseId}|${r.staffId}`; groups.set(k, [...(groups.get(k) ?? []), r]) })
    return {
      term, questions: FEEDBACK_QUESTIONS, minResponses: MIN_RESPONSES,
      items: [...groups].map(([k, rs]) => {
        const [sectionId, courseId, staffId] = k.split('|')
        const size = db.learners.filter((l) => l.sectionId === sectionId && l.status === 'ACTIVE').length
        const shown = rs.length >= MIN_RESPONSES
        const avg = Object.fromEntries(FEEDBACK_QUESTIONS.map((q) => [q.id, shown ? Math.round((rs.reduce((a, r) => a + r.ratings[q.id], 0) / rs.length) * 10) / 10 : null]))
        return { key: k, course: db.courses.find((c) => c.id === courseId)?.name, section: db.sections.find((s) => s.id === sectionId)?.name, teacher: db.staff.find((s) => s.id === staffId)?.name, responses: rs.length, classSize: size, shown, avg, overall: shown ? Math.round((Object.values(avg).reduce<number>((a, v) => a + (v ?? 0), 0) / FEEDBACK_QUESTIONS.length) * 10) / 10 : null, comments: shown ? rs.map((r) => r.comment).filter(Boolean) : [] }
      }).sort((a, b) => (b.overall ?? 0) - (a.overall ?? 0)),
    }
  })),

  // ---------------- mentoring ----------------
  http.get('/api/mentoring', handle(({ request }) => {
    const { db, user, tenant } = auth(request)
    const t = tenant!
    const card = (lid: string) => {
      const l = db.learners.find((x) => x.id === lid)!
      const dues = db.invoices.filter((i) => i.learnerId === lid).map((i) => invoiceView(db, i)).reduce((a, i) => a + i.balance, 0)
      const att = attPct(db, t.id, lid)
      const meets = db.mentorMeetings.filter((m) => m.learnerId === lid).sort((a, b) => b.date.localeCompare(a.date))
      const flags = [att !== null && att < 75 ? `attendance ${Math.round(att)}%` : '', dues > 0 ? 'fees due' : '', !meets.length ? 'no meeting yet' : meets[0].date < new Date(Date.now() - 60 * 86400_000).toISOString().slice(0, 10) ? 'not met in 60 days' : '', db.safeguarding.some((c) => c.aboutLearnerId === lid && c.status !== 'CLOSED') ? 'open welfare case' : ''].filter(Boolean)
      return { learnerId: lid, name: `${l.firstName} ${l.lastName}`, section: db.sections.find((s) => s.id === l.sectionId)?.name, cgpa: cgpaOf(db, lid), attendance: att === null ? null : Math.round(att), flags, meetings: meets }
    }
    if (user.role === 'STUDENT') {
      const m = db.staff.find((s) => s.id === db.mentors[user.personId!])
      return { mentor: m ? { name: m.name, email: m.email, department: m.department } : null, meetings: db.mentorMeetings.filter((x) => x.learnerId === user.personId).sort((a, b) => b.date.localeCompare(a.date)) }
    }
    requireRole(user, 'INST_ADMIN', 'FACULTY')
    if (user.role === 'FACULTY') return { mentees: Object.entries(db.mentors).filter(([lid, sid]) => sid === user.personId && db.learners.some((l) => l.id === lid && l.tenantId === t.id && l.status === 'ACTIVE')).map(([lid]) => card(lid)) }
    const staff = byTenant(db.staff, t.id).filter((s) => Object.values(db.mentors).includes(s.id))
    const learners = byTenant(db.learners, t.id).filter((l) => l.status === 'ACTIVE' && l.level !== 'PHD')
    const met = new Set(db.mentorMeetings.filter((m) => m.tenantId === t.id).map((m) => m.learnerId))
    return { coverage: { learners: learners.length, assigned: learners.filter((l) => db.mentors[l.id]).length, met: learners.filter((l) => met.has(l.id)).length }, mentors: staff.map((s) => { const ms = Object.entries(db.mentors).filter(([, id]) => id === s.id).map(([lid]) => lid); return { staffId: s.id, name: s.name, department: s.department, mentees: ms.length, met: ms.filter((x) => met.has(x)).length, flagged: ms.map(card).filter((c) => c.flags.length).length } }).sort((a, b) => b.mentees - a.mentees) }
  })),

  http.post('/api/mentoring/meetings', handle(async ({ request }) => {
    const { db, user } = auth(request)
    requireRole(user, 'FACULTY', 'INST_ADMIN')
    const b = (await request.json()) as Partial<MentorMeeting>
    if (!b.learnerId || (user.role === 'FACULTY' && db.mentors[b.learnerId] !== user.personId)) throw new ApiError(403, 'Not your mentee')
    if (!b.notes?.trim()) throw new ApiError(400, 'Record what you discussed')
    const m: MentorMeeting = { id: rid('mm'), tenantId: user.tenantId, learnerId: b.learnerId, mentorId: db.mentors[b.learnerId], date: b.date || now().slice(0, 10), concerns: b.concerns ?? [], notes: b.notes.trim(), followUp: b.followUp?.trim() ?? '' }
    db.mentorMeetings.push(m)
    persist()
    return m
  })),

  // ---------------- electives ----------------
  http.get('/api/electives', handle(({ request }) => {
    const { db, user, tenant } = auth(request)
    const offers = byTenant(db.electives, tenant!.id)
    const choices = byTenant(db.electiveChoices, tenant!.id)
    const demand = (id: string) => ({ first: choices.filter((c) => c.preferences[0] === id).length, any: choices.filter((c) => c.preferences.includes(id)).length, allotted: choices.filter((c) => c.allotted === id).length })
    if (user.role === 'STUDENT') {
      const l = db.learners.find((x) => x.id === user.personId)!
      const sem = db.sections.find((s) => s.id === l.sectionId)?.semester ?? 0
      const mine = offers.filter((o) => o.programIds.includes(l.programId) && o.semester === sem + 1)
      return { eligible: mine.length > 0, semester: sem + 1, offers: mine.map((o) => ({ ...o, ...demand(o.id) })), choices: choices.filter((c) => c.learnerId === l.id), allotted: choices.some((c) => c.allotted !== undefined) }
    }
    requireRole(user, 'INST_ADMIN', 'FACULTY')
    return { offers: offers.map((o) => ({ ...o, ...demand(o.id) })), submitted: choices.length, allotted: choices.some((c) => c.allotted !== undefined) }
  })),

  http.post('/api/electives/choose', handle(async ({ request }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'STUDENT')
    const b = (await request.json()) as { basket: 'PROFESSIONAL' | 'OPEN'; preferences: string[] }
    const l = db.learners.find((x) => x.id === user.personId)!
    const sem = db.sections.find((s) => s.id === l.sectionId)?.semester ?? 0
    const ok = byTenant(db.electives, tenant!.id).filter((o) => o.basket === b.basket && o.programIds.includes(l.programId) && o.semester === sem + 1).map((o) => o.id)
    const prefs = [...new Set(b.preferences)].filter((p) => ok.includes(p)).slice(0, 3)
    if (!prefs.length) throw new ApiError(400, 'Choose at least one elective in order of preference')
    if (byTenant(db.electiveChoices, tenant!.id).some((c) => c.allotted !== undefined)) throw new ApiError(400, 'Allotment is done — contact the department to change')
    db.electiveChoices = db.electiveChoices.filter((c) => !(c.learnerId === l.id && c.basket === b.basket))
    db.electiveChoices.push({ tenantId: tenant!.id, learnerId: l.id, basket: b.basket, preferences: prefs, at: now() })
    persist()
    return { ok: true }
  })),

  http.post('/api/electives/allot', handle(({ request }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const offers = byTenant(db.electives, tenant!.id)
    const left = Object.fromEntries(offers.map((o) => [o.id, o.capacity]))
    const choices = byTenant(db.electiveChoices, tenant!.id)
    // merit order: higher CGPA first, then earlier submission
    choices.sort((a, b) => (cgpaOf(db, b.learnerId) ?? 0) - (cgpaOf(db, a.learnerId) ?? 0) || a.at.localeCompare(b.at))
    let first = 0; let other = 0; let none = 0
    for (const c of choices) {
      const got = c.preferences.find((p) => left[p] > 0) ?? null
      c.allotted = got
      if (got) { left[got]--; if (got === c.preferences[0]) first++; else other++ } else none++
    }
    audit(db, user, `Elective allotment: ${first} first choice, ${other} lower choice, ${none} unallotted`, 'Academics')
    persist()
    return { first, other, none }
  })),

  // ---------------- hall tickets & condonation ----------------
  http.get('/api/hall-tickets', handle(({ request, url }) => {
    const { db, user, tenant } = auth(request)
    const t = tenant!
    const upcoming = byTenant(db.assessments, t.id).filter((a) => a.status === 'SCHEDULED').sort((a, b) => a.startDate.localeCompare(b.startDate))
    const assessmentId = url.searchParams.get('assessmentId') ?? upcoming[0]?.id ?? ''
    const a = upcoming.find((x) => x.id === assessmentId)
    const check = (lid: string) => {
      const l = db.learners.find((x) => x.id === lid)!
      const att = attPct(db, t.id, lid)
      const dues = db.invoices.filter((i) => i.learnerId === lid).map((i) => invoiceView(db, i)).filter((i) => i.status === 'OVERDUE').reduce((s, i) => s + i.balance, 0)
      const condoned = db.condonations.find((c) => c.learnerId === lid && c.assessmentId === assessmentId)
      const issues = [att !== null && att < 75 && !condoned ? `attendance ${att.toFixed(1)}% (needs 75%${att >= 65 ? ', can be condoned' : ''})` : '', dues > 0 ? `overdue fees ${t.currency} ${dues.toLocaleString()}` : ''].filter(Boolean)
      const seat = db.seating.filter((s) => s.assessmentId === assessmentId).flatMap((s) => s.rooms.flatMap((r) => r.seats.filter((x) => x.learnerId === lid).map((x) => `${r.room} · ${x.seat}`)))[0]
      return { learnerId: lid, name: `${l.firstName} ${l.lastName}`, admissionNo: l.admissionNo, section: db.sections.find((s) => s.id === l.sectionId)?.name, photo: l.photo ?? null, attendance: att === null ? null : Math.round(att * 10) / 10, condoned: condoned?.reason ?? null, eligible: !issues.length, issues, seat: seat ?? null, subjects: [...new Set(db.slots.filter((s) => s.sectionId === l.sectionId).map((s) => db.courses.find((c) => c.id === s.courseId)?.name))].filter(Boolean) }
    }
    if (user.role === 'STUDENT' || user.role === 'GUARDIAN') {
      const ids = user.role === 'STUDENT' ? [user.personId!] : user.learnerIds ?? []
      return { assessments: upcoming.map((x) => ({ id: x.id, name: x.name, startDate: x.startDate })), assessment: a ?? null, tickets: a ? ids.map((id) => db.learners.find((l) => l.id === id)).filter((l) => l && a.programIds.includes(l.programId)).map((l) => ({ ...check(l!.id), ticketNo: `${t.shortName}-${a.id.slice(-4).toUpperCase()}-${l!.admissionNo.replace(/\W/g, '').slice(-6)}` })) : [], institution: t.name }
    }
    requireRole(user, 'INST_ADMIN')
    const rows = a ? byTenant(db.learners, t.id).filter((l) => l.status === 'ACTIVE' && a.programIds.includes(l.programId)).map((l) => check(l.id)) : []
    return { assessments: upcoming.map((x) => ({ id: x.id, name: x.name, startDate: x.startDate })), assessment: a ?? null, rows, institution: t.name }
  })),

  http.post('/api/condonations', handle(async ({ request }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const b = (await request.json()) as { learnerId: string; assessmentId: string; reason: string }
    const att = attPct(db, tenant!.id, b.learnerId)
    if (att === null || att >= 75) throw new ApiError(400, 'Condonation is only for attendance below 75%')
    if (att < 65) throw new ApiError(400, `Attendance ${att.toFixed(1)}% is below the 65% floor — condonation is not allowed`)
    if ((b.reason ?? '').trim().length < 10) throw new ApiError(400, 'Record the reason and supporting document (e.g. medical certificate)')
    db.condonations = db.condonations.filter((c) => !(c.learnerId === b.learnerId && c.assessmentId === b.assessmentId))
    db.condonations.push({ id: rid('cd'), tenantId: tenant!.id, learnerId: b.learnerId, assessmentId: b.assessmentId, reason: b.reason.trim(), by: user.name, at: now() })
    audit(db, user, `Attendance condoned for ${lname(db, b.learnerId)} (${att.toFixed(1)}%)`, 'Exam')
    persist()
    return { ok: true }
  })),

  // ---------------- revaluation ----------------
  http.get('/api/revaluation', handle(({ request }) => {
    const { db, user, tenant } = auth(request)
    const t = tenant!
    const view = (r: Db['revaluations'][number]) => ({ ...r, learnerName: lname(db, r.learnerId), assessment: db.assessments.find((a) => a.id === r.assessmentId)?.name, course: db.courses.find((c) => c.id === r.courseId)?.name, max: db.assessments.find((a) => a.id === r.assessmentId)?.maxMarks })
    if (user.role === 'STUDENT') {
      const l = db.learners.find((x) => x.id === user.personId)!
      const published = byTenant(db.assessments, t.id).filter((a) => a.status === 'PUBLISHED' && a.programIds.includes(l.programId))
      const results = db.marks.filter((m) => m.sectionId === l.sectionId && published.some((a) => a.id === m.assessmentId) && typeof m.marks[l.id] === 'number').map((m) => ({ assessmentId: m.assessmentId, assessment: published.find((a) => a.id === m.assessmentId)?.name, courseId: m.courseId, course: db.courses.find((c) => c.id === m.courseId)?.name, marks: m.marks[l.id] as number, max: published.find((a) => a.id === m.assessmentId)!.maxMarks, requested: db.revaluations.some((r) => r.learnerId === l.id && r.assessmentId === m.assessmentId && r.courseId === m.courseId) }))
      return { results, requests: byTenant(db.revaluations, t.id).filter((r) => r.learnerId === l.id).map(view), fees: { RETOTAL: t.currency === 'INR' ? 200 : 25, REVALUATION: t.currency === 'INR' ? 500 : 75 }, currency: t.currency }
    }
    requireRole(user, 'INST_ADMIN')
    return { requests: byTenant(db.revaluations, t.id).sort((a, b) => b.at.localeCompare(a.at)).map(view), currency: t.currency }
  })),

  http.post('/api/revaluation', handle(async ({ request }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'STUDENT')
    const b = (await request.json()) as { assessmentId: string; courseId: string; kind: 'RETOTAL' | 'REVALUATION'; reason: string }
    const l = db.learners.find((x) => x.id === user.personId)!
    const a = byTenant(db.assessments, tenant!.id).find((x) => x.id === b.assessmentId && x.status === 'PUBLISHED')
    const sheet = db.marks.find((m) => m.id === `${b.assessmentId}|${l.sectionId}|${b.courseId}`)
    const mark = sheet?.marks[l.id]
    if (!a || typeof mark !== 'number') throw new ApiError(404, 'Result not found')
    if (db.revaluations.some((r) => r.learnerId === l.id && r.assessmentId === a.id && r.courseId === b.courseId)) throw new ApiError(409, 'You have already applied for this paper')
    const fee = (tenant!.currency === 'INR' ? (b.kind === 'RETOTAL' ? 200 : 500) : (b.kind === 'RETOTAL' ? 25 : 75))
    const r = { id: rid('rv'), tenantId: tenant!.id, learnerId: l.id, assessmentId: a.id, sectionId: l.sectionId, courseId: b.courseId, kind: b.kind === 'RETOTAL' ? 'RETOTAL' as const : 'REVALUATION' as const, original: mark, reason: (b.reason ?? '').trim(), fee, status: 'REQUESTED' as const, at: now() }
    db.revaluations.push(r)
    persist()
    return r
  })),

  http.patch('/api/revaluation/:id', handle<{ id: string }>(async ({ request, params }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const r = byTenant(db.revaluations, tenant!.id).find((x) => x.id === params.id)
    if (!r || r.status === 'CHANGED' || r.status === 'NO_CHANGE') throw new ApiError(404, 'Open request not found')
    const b = (await request.json()) as { status: 'UNDER_REVIEW' | 'CHANGED' | 'NO_CHANGE'; revised?: number }
    const a = db.assessments.find((x) => x.id === r.assessmentId)!
    if (b.status === 'CHANGED') {
      const v = Number(b.revised)
      if (!(v >= 0 && v <= a.maxMarks) || v === r.original) throw new ApiError(400, `Enter the revised mark (0–${a.maxMarks}, different from ${r.original})`)
      const sheet = db.marks.find((m) => m.id === `${r.assessmentId}|${r.sectionId}|${r.courseId}`)!
      sheet.marks[r.learnerId] = v
      sheet.updatedAt = now()
      r.revised = v
    }
    r.status = b.status
    if (b.status !== 'UNDER_REVIEW') { r.decidedBy = user.name; r.decidedAt = now() }
    audit(db, user, `Revaluation ${r.id}: ${b.status.toLowerCase()}${r.revised !== undefined ? ` (${r.original} → ${r.revised})` : ''}`, 'Exam')
    persist()
    return r
  })),

  // ---------------- grievances ----------------
  http.get('/api/grievances', handle(({ request, url }) => {
    const { db, user, tenant } = auth(request)
    const ref = url.searchParams.get('ref'); const tc = url.searchParams.get('code')
    const mine = (g: Grievance) => g.raisedBy === (user.personId ?? user.id) || g.raisedBy === user.id || (!!ref && !!tc && g.ref === ref && g.trackCode === tc)
    const view = (g: Grievance, admin: boolean) => ({ ...g, trackCode: undefined, raisedBy: undefined, raiser: g.anonymous ? 'Anonymous' : admin ? (lname(db, g.raisedBy) || db.users.find((u) => u.id === g.raisedBy)?.name || g.raisedRole) : 'You', updates: admin ? g.updates : g.updates.filter((u) => u.public), overdue: g.status !== 'RESOLVED' && g.dueBy < now() })
    if (user.role === 'INST_ADMIN') return byTenant(db.grievances, tenant!.id).sort((a, b) => b.at.localeCompare(a.at)).map((g) => view(g, true))
    return byTenant(db.grievances, tenant!.id).filter(mine).sort((a, b) => b.at.localeCompare(a.at)).map((g) => view(g, false))
  })),

  http.post('/api/grievances', handle(async ({ request }) => {
    const { db, user, tenant } = auth(request)
    if (!tenant) throw new ApiError(400, 'Grievances are raised with an institution')
    const b = (await request.json()) as { category: Grievance['category']; description: string; anonymous: boolean }
    if ((b.description ?? '').trim().length < 15) throw new ApiError(400, 'Describe the problem in a sentence or two')
    const urgent = b.category === 'RAGGING' || b.category === 'HARASSMENT'
    const created = now()
    const g: Grievance = {
      id: rid('gr'), tenantId: tenant.id, ref: `GR-${new Date().getFullYear()}-${String(byTenant(db.grievances, tenant.id).length + 50).padStart(3, '0')}`, category: b.category ?? 'OTHER', description: b.description.trim(), anonymous: !!b.anonymous,
      raisedBy: b.anonymous ? undefined : (user.personId ?? user.id), raisedRole: b.anonymous ? undefined : user.role, at: created,
      // ragging / harassment go straight to the anti-ragging squad / internal committee with a 24-hour clock; others: 15 days
      dueBy: new Date(Date.parse(created) + (urgent ? 1 : 15) * 86400_000).toISOString(), status: urgent ? 'ESCALATED' : 'OPEN',
      assignedTo: b.category === 'RAGGING' ? 'Anti-ragging squad' : b.category === 'HARASSMENT' ? 'Internal Complaints Committee' : undefined, updates: [], trackCode: b.anonymous ? code(6) : undefined,
    }
    db.grievances.push(g)
    audit(db, user, `Grievance ${g.ref} received (${g.category.toLowerCase()})`, 'Grievances')
    persist()
    return { ref: g.ref, trackCode: g.trackCode, dueBy: g.dueBy, urgent }
  })),

  http.patch('/api/grievances/:id', handle<{ id: string }>(async ({ request, params }) => {
    const { db, user, tenant } = auth(request)
    const g = byTenant(db.grievances, tenant!.id).find((x) => x.id === params.id)
    if (!g) throw new ApiError(404, 'Grievance not found')
    const b = (await request.json()) as { status?: Grievance['status']; assignedTo?: string; update?: string; public?: boolean; rating?: number }
    if (b.rating !== undefined) {
      if (g.raisedBy !== (user.personId ?? user.id) || g.status !== 'RESOLVED') throw new ApiError(403, 'Only the person who raised a resolved grievance can rate it')
      g.rating = Math.max(1, Math.min(5, Math.round(b.rating)))
      persist()
      return { ok: true }
    }
    requireRole(user, 'INST_ADMIN')
    if (b.status) g.status = b.status
    if (b.assignedTo !== undefined) g.assignedTo = b.assignedTo
    if (b.update?.trim()) g.updates.push({ at: now(), by: user.name, text: b.update.trim(), public: b.public !== false })
    audit(db, user, `Grievance ${g.ref} updated${b.status ? ` → ${b.status.toLowerCase()}` : ''}`, 'Grievances')
    persist()
    return { ok: true }
  })),
]

export type { User }
