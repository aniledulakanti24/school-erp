// Phase 9 academics: lesson planning & syllabus coverage, on-screen marking, college affiliation, live classroom.
import { http } from 'msw'
import { persist } from './db'
import type { Db } from './seed'
import { ApiError, audit, auth, byTenant, handle, requireRole } from './handlers'
import { classAccess } from './handlers-phase3'
import { OUTCOMES } from '@/lib/earlyYears'
import type { AffiliationApp, LessonPlan, User } from '@/types'

const now = () => new Date().toISOString()
const rid = (p: string) => `${p}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`
const isReviewer = (db: Db, user: User) => user.role === 'INST_ADMIN' || (user.role === 'FACULTY' && /hod|head|principal|coordinator|dean/i.test(db.staff.find((s) => s.id === user.personId)?.designation ?? ''))
const teacherOf = (db: Db, user: User, sectionId: string, courseId: string) => { try { return classAccess(db, user, sectionId, courseId) === 'TEACHER' } catch { return false } }

function coverage(db: Db, sectionId: string, courseId: string) {
  const units = db.syllabus.filter((u) => u.courseId === courseId).sort((a, b) => a.no - b.no)
  const delivered = new Set(db.lessonPlans.filter((p) => p.sectionId === sectionId && p.courseId === courseId).flatMap((p) => p.delivered))
  const total = units.reduce((a, u) => a + u.topics.length, 0)
  const done = units.reduce((a, u) => a + u.topics.filter((t) => delivered.has(t)).length, 0)
  return { units: units.map((u) => ({ ...u, done: u.topics.filter((t) => delivered.has(t)), pct: Math.round((u.topics.filter((t) => delivered.has(t)).length / Math.max(1, u.topics.length)) * 100) })), pct: Math.round((done / Math.max(1, total)) * 100), done, total }
}
function termProgress(db: Db, tenantId: string) {
  const t = db.terms.find((x) => x.tenantId === tenantId && x.current)
  if (!t) return null
  return Math.max(0, Math.min(100, Math.round(((Date.now() - Date.parse(t.start)) / (Date.parse(t.end) - Date.parse(t.start))) * 100)))
}

export const academic2Handlers = [
  // ---------------- lesson planning ----------------
  http.get('/api/lesson-plans', handle(({ request, url }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN', 'FACULTY')
    const mine = [...new Map(db.slots.filter((s) => s.tenantId === tenant!.id && (user.role === 'INST_ADMIN' || s.staffId === user.personId) && db.syllabus.some((u) => u.courseId === s.courseId)).map((s) => [`${s.sectionId}|${s.courseId}`, s])).values()]
    const sectionId = url.searchParams.get('sectionId') ?? mine[0]?.sectionId ?? ''
    const courseId = url.searchParams.get('courseId') ?? mine.find((s) => s.sectionId === sectionId)?.courseId ?? ''
    const name = (s: { sectionId: string; courseId: string }) => `${db.sections.find((x) => x.id === s.sectionId)?.name} · ${db.courses.find((c) => c.id === s.courseId)?.name}`
    return {
      classes: mine.map((s) => ({ sectionId: s.sectionId, courseId: s.courseId, label: name(s) })),
      sectionId, courseId, canEdit: teacherOf(db, user, sectionId, courseId), termPct: termProgress(db, tenant!.id),
      coverage: sectionId ? coverage(db, sectionId, courseId) : null,
      plans: db.lessonPlans.filter((p) => p.sectionId === sectionId && p.courseId === courseId).sort((a, b) => b.weekOf.localeCompare(a.weekOf)).map((p) => ({ ...p, unit: db.syllabus.find((u) => u.id === p.unitId)?.title })),
      reviewQueue: isReviewer(db, user) ? byTenant(db.lessonPlans, tenant!.id).filter((p) => p.status === 'SUBMITTED' && p.staffId !== user.personId).map((p) => ({ ...p, unit: db.syllabus.find((u) => u.id === p.unitId)?.title, teacher: db.staff.find((s) => s.id === p.staffId)?.name, label: name(p) })) : [],
    }
  })),

  http.get('/api/lesson-plans/coverage', handle(({ request }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const term = termProgress(db, tenant!.id)
    const pairs = [...new Map(db.slots.filter((s) => s.tenantId === tenant!.id && db.syllabus.some((u) => u.courseId === s.courseId)).map((s) => [`${s.sectionId}|${s.courseId}`, s])).values()]
    return { termPct: term, rows: pairs.map((s) => { const c = coverage(db, s.sectionId, s.courseId); return { key: `${s.sectionId}|${s.courseId}`, section: db.sections.find((x) => x.id === s.sectionId)?.name, course: db.courses.find((x) => x.id === s.courseId)?.name, teacher: db.staff.find((x) => x.id === s.staffId)?.name, pct: c.pct, behind: term !== null && c.pct < term - 15, pending: db.lessonPlans.filter((p) => p.sectionId === s.sectionId && p.courseId === s.courseId && p.status === 'SUBMITTED').length } }) }
  })),

  http.post('/api/lesson-plans', handle(async ({ request }) => {
    const { db, user } = auth(request)
    requireRole(user, 'FACULTY', 'INST_ADMIN')
    const b = (await request.json()) as Partial<LessonPlan> & { submit?: boolean }
    if (!b.sectionId || !b.courseId || !teacherOf(db, user, b.sectionId, b.courseId)) throw new ApiError(403, 'Only the class teacher can plan for this class')
    const unit = db.syllabus.find((u) => u.id === b.unitId && u.courseId === b.courseId)
    if (!unit || !b.topics?.length || !b.weekOf) throw new ApiError(400, 'Choose the week, a syllabus unit and at least one topic')
    if (!b.objectives?.trim()) throw new ApiError(400, 'Write the learning objectives')
    const existing = db.lessonPlans.find((p) => p.sectionId === b.sectionId && p.courseId === b.courseId && p.weekOf === b.weekOf)
    if (existing?.status === 'APPROVED') throw new ApiError(409, 'This week’s plan is already approved')
    const p: LessonPlan = { id: existing?.id ?? rid('lp'), tenantId: user.tenantId, sectionId: b.sectionId, courseId: b.courseId, staffId: user.personId ?? user.id, weekOf: b.weekOf, unitId: unit.id, topics: b.topics.filter((t) => unit.topics.includes(t)), objectives: b.objectives.trim(), activities: b.activities?.trim() ?? '', assessment: b.assessment?.trim() ?? '', outcomes: (b.outcomes ?? []).filter((c) => OUTCOMES.some((o) => o.code === c)).slice(0, 6), status: b.submit ? 'SUBMITTED' : 'DRAFT', delivered: existing?.delivered ?? [], updatedAt: now() }
    db.lessonPlans = db.lessonPlans.filter((x) => x.id !== p.id)
    db.lessonPlans.push(p)
    persist()
    return p
  })),

  http.patch('/api/lesson-plans/:id', handle<{ id: string }>(async ({ request, params }) => {
    const { db, user } = auth(request)
    const p = db.lessonPlans.find((x) => x.id === params.id && x.tenantId === user.tenantId)
    if (!p) throw new ApiError(404, 'Plan not found')
    const b = (await request.json()) as { action?: 'approve' | 'changes'; note?: string; delivered?: string[] }
    if (b.action) {
      if (!isReviewer(db, user) || p.staffId === user.personId) throw new ApiError(403, 'Plans are reviewed by the head of department or coordinator — not the author')
      if (p.status !== 'SUBMITTED') throw new ApiError(400, 'Only submitted plans can be reviewed')
      if (b.action === 'changes' && !b.note?.trim()) throw new ApiError(400, 'Say what should change')
      p.status = b.action === 'approve' ? 'APPROVED' : 'CHANGES'; p.reviewer = user.name; p.reviewNote = b.note?.trim() || (b.action === 'approve' ? 'Approved.' : '')
    }
    if (b.delivered) {
      if (!teacherOf(db, user, p.sectionId, p.courseId)) throw new ApiError(403, 'Only the class teacher records delivery')
      p.delivered = b.delivered.filter((t) => p.topics.includes(t))
    }
    p.updatedAt = now()
    persist()
    return p
  })),

  // ---------------- on-screen marking ----------------
  http.get('/api/osm', handle(({ request }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN', 'FACULTY')
    return byTenant(db.osmBundles, tenant!.id).filter((b) => user.role === 'INST_ADMIN' || b.examinerId === user.personId).map((b) => {
      const s = db.answerScripts.filter((x) => x.bundleId === b.id)
      const done = s.filter((x) => x.status !== 'PENDING')
      const totals = done.map((x) => x.marks.reduce<number>((a, m) => a + (m ?? 0), 0) + (x.moderation?.delta ?? 0))
      const max = b.questions.reduce((a, q) => a + q.max, 0)
      return { ...b, assessment: db.assessments.find((a) => a.id === b.assessmentId)?.name, assessmentStatus: db.assessments.find((a) => a.id === b.assessmentId)?.status, course: db.courses.find((c) => c.id === b.courseId)?.name, section: db.sections.find((x) => x.id === b.sectionId)?.name, examiner: db.staff.find((x) => x.id === b.examinerId)?.name, scripts: s.length, evaluated: done.length, max, mean: totals.length ? Math.round((totals.reduce((a, x) => a + x, 0) / totals.length) * 10) / 10 : null, histogram: Array.from({ length: 5 }, (_, i) => totals.filter((t) => Math.min(4, Math.floor((t / max) * 5)) === i).length) }
    })
  })),

  http.get('/api/osm/:bundleId/scripts', handle<{ bundleId: string }>(({ request, params }) => {
    const { db, user, tenant } = auth(request)
    const b = byTenant(db.osmBundles, tenant!.id).find((x) => x.id === params.bundleId)
    if (!b || !(user.role === 'INST_ADMIN' || b.examinerId === user.personId)) throw new ApiError(404, 'Bundle not found')
    // identities stay masked until marks are pushed to the gradebook
    return db.answerScripts.filter((s) => s.bundleId === b.id).map((s) => ({ id: s.id, code: s.code, status: s.status, total: s.status === 'PENDING' ? null : s.marks.reduce<number>((a, m) => a + (m ?? 0), 0) + (s.moderation?.delta ?? 0), moderated: !!s.moderation, name: b.pushedAt ? (() => { const l = db.learners.find((x) => x.id === s.learnerId); return l ? `${l.firstName} ${l.lastName}` : '' })() : undefined }))
  })),

  http.get('/api/osm/scripts/:id', handle<{ id: string }>(({ request, params }) => {
    const { db, user, tenant } = auth(request)
    const s = byTenant(db.answerScripts, tenant!.id).find((x) => x.id === params.id)
    const b = s && db.osmBundles.find((x) => x.id === s.bundleId)
    if (!s || !b || !(user.role === 'INST_ADMIN' || b.examinerId === user.personId)) throw new ApiError(404, 'Script not found')
    return { id: s.id, code: s.code, answers: s.answers, marks: s.marks, notes: s.notes, status: s.status, moderation: s.moderation, questions: b.questions, locked: !!b.pushedAt }
  })),

  http.put('/api/osm/scripts/:id', handle<{ id: string }>(async ({ request, params }) => {
    const { db, user, tenant } = auth(request)
    const s = byTenant(db.answerScripts, tenant!.id).find((x) => x.id === params.id)
    const b = s && db.osmBundles.find((x) => x.id === s.bundleId)
    if (!s || !b || b.examinerId !== user.personId) throw new ApiError(403, 'Only the assigned examiner can mark this script')
    if (b.pushedAt) throw new ApiError(400, 'Marks are already in the gradebook')
    const { marks, notes } = (await request.json()) as { marks: (number | null)[]; notes?: string[] }
    b.questions.forEach((q, i) => { const m = marks[i]; if (m === null || m === undefined || !(m >= 0 && m <= q.max) || Math.round(m * 2) / 2 !== m) throw new ApiError(400, `Question ${q.no}: enter 0–${q.max} in steps of 0.5`) })
    s.marks = marks.slice(0, b.questions.length); s.notes = (notes ?? []).slice(0, b.questions.length).map((n) => String(n ?? '').slice(0, 200))
    s.status = 'EVALUATED'; s.evaluatedAt = now()
    persist()
    return { ok: true, next: db.answerScripts.find((x) => x.bundleId === b.id && x.status === 'PENDING')?.id ?? null }
  })),

  http.post('/api/osm/scripts/:id/moderate', handle<{ id: string }>(async ({ request, params }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const s = byTenant(db.answerScripts, tenant!.id).find((x) => x.id === params.id)
    if (!s || s.status === 'PENDING') throw new ApiError(400, 'Only evaluated scripts can be moderated')
    const { delta, note } = (await request.json()) as { delta: number; note: string }
    const b = db.osmBundles.find((x) => x.id === s.bundleId)!
    const max = b.questions.reduce((a, q) => a + q.max, 0); const raw = s.marks.reduce<number>((a, m) => a + (m ?? 0), 0)
    if (!Number.isFinite(delta) || raw + delta < 0 || raw + delta > max) throw new ApiError(400, `Moderated total must stay between 0 and ${max}`)
    if (!note?.trim()) throw new ApiError(400, 'Record the reason for moderation')
    s.moderation = { by: user.name, delta, note: note.trim() }; s.status = 'MODERATED'
    audit(db, user, `Moderated script ${s.code} by ${delta >= 0 ? '+' : ''}${delta}`, 'Exam')
    persist()
    return { ok: true }
  })),

  http.post('/api/osm/:bundleId/push', handle<{ bundleId: string }>(({ request, params }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const b = byTenant(db.osmBundles, tenant!.id).find((x) => x.id === params.bundleId)
    if (!b) throw new ApiError(404, 'Bundle not found')
    const scripts = db.answerScripts.filter((s) => s.bundleId === b.id)
    const pending = scripts.filter((s) => s.status === 'PENDING').length
    if (pending) throw new ApiError(400, `${pending} script(s) still to evaluate`)
    const a = db.assessments.find((x) => x.id === b.assessmentId)!
    if (a.status !== 'MARKS_ENTRY') throw new ApiError(400, `${a.name} is not open for marks entry`)
    const max = b.questions.reduce((acc, q) => acc + q.max, 0)
    const id = `${a.id}|${b.sectionId}|${b.courseId}`
    const sheet = db.marks.find((m) => m.id === id) ?? (() => { const m = { id, tenantId: tenant!.id, assessmentId: a.id, sectionId: b.sectionId, courseId: b.courseId, marks: {} as Record<string, number | null>, enteredBy: b.examinerId, updatedAt: now() }; db.marks.push(m); return m })()
    scripts.forEach((s) => { const total = s.marks.reduce<number>((acc, m) => acc + (m ?? 0), 0) + (s.moderation?.delta ?? 0); sheet.marks[s.learnerId] = Math.round((total / max) * a.maxMarks * 2) / 2 })
    sheet.updatedAt = now()
    b.pushedAt = now()
    audit(db, user, `On-screen marks pushed to the gradebook: ${a.name} · ${db.courses.find((c) => c.id === b.courseId)?.name} (${scripts.length} scripts, unmasked)`, 'Exam')
    persist()
    return { pushed: scripts.length }
  })),

  // ---------------- affiliation (universities) ----------------
  http.get('/api/affiliation', handle(({ request }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    if (tenant!.type !== 'UNIVERSITY') throw new ApiError(400, 'Affiliation is managed by universities')
    return byTenant(db.affiliations, tenant!.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  })),

  http.post('/api/affiliation', handle(async ({ request }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    if (tenant!.type !== 'UNIVERSITY') throw new ApiError(400, 'Affiliation is managed by universities')
    const b = (await request.json()) as { college: string; city: string; principal: string; kind: AffiliationApp['kind']; programmes: { name: string; intake: number }[] }
    if (!b.college?.trim() || !b.programmes?.length) throw new ApiError(400, 'College name and at least one programme are required')
    const docs = ['Society / trust registration', 'Land & building documents', 'Fire & structural safety certificate', 'Faculty list with qualifications', 'Library & lab inventory', 'Fee structure', 'Audited accounts (3 years)']
    const a: AffiliationApp = { id: rid('aff'), tenantId: tenant!.id, number: `AFF/${new Date().getFullYear()}/${String(31 + byTenant(db.affiliations, tenant!.id).length).padStart(3, '0')}`, college: b.college.trim(), city: b.city?.trim() ?? '', principal: b.principal?.trim() ?? '', kind: b.kind ?? 'NEW', programmes: b.programmes.filter((p) => p.name?.trim() && p.intake > 0), documents: docs.map((name) => ({ name, ok: null })), stage: 'APPLIED', fee: b.kind === 'RENEWAL' ? 15000 : b.kind === 'NEW_COURSE' ? 20000 : 50000, feePaid: false, timeline: [{ at: now(), by: user.name, text: 'Application registered' }], createdAt: now() }
    db.affiliations.push(a)
    persist()
    return a
  })),

  http.patch('/api/affiliation/:id', handle<{ id: string }>(async ({ request, params }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const a = byTenant(db.affiliations, tenant!.id).find((x) => x.id === params.id)
    if (!a) throw new ApiError(404, 'Application not found')
    const b = (await request.json()) as { action: string; docs?: (boolean | null)[]; date?: string; team?: string[]; scores?: Record<string, number>; report?: string; decision?: 'approve' | 'reject'; note?: string }
    const step = (stage: AffiliationApp['stage'], text: string) => { a.stage = stage; a.timeline.push({ at: now(), by: user.name, text }) }
    switch (b.action) {
      case 'fee': a.feePaid = true; a.timeline.push({ at: now(), by: user.name, text: `Processing fee of ${a.fee.toLocaleString()} received` }); break
      case 'scrutiny':
        if (a.stage !== 'APPLIED') throw new ApiError(400, 'Already past scrutiny')
        if (!a.feePaid) throw new ApiError(400, 'Collect the processing fee before scrutiny')
        step('SCRUTINY', 'Documents taken up for scrutiny'); break
      case 'docs':
        if (a.stage !== 'SCRUTINY') throw new ApiError(400, 'Documents are verified during scrutiny')
        a.documents = a.documents.map((d, i) => ({ ...d, ok: b.docs?.[i] ?? d.ok })); a.timeline.push({ at: now(), by: user.name, text: `Documents checked: ${a.documents.filter((d) => d.ok).length}/${a.documents.length} in order` }); break
      case 'inspection':
        if (a.stage !== 'SCRUTINY') throw new ApiError(400, 'Schedule the inspection after scrutiny')
        if (a.documents.some((d) => d.ok !== true)) throw new ApiError(400, 'All documents must be verified before an inspection')
        if (!b.date || !(b.team?.length)) throw new ApiError(400, 'Choose the date and the inspection team')
        a.inspection = { date: b.date, team: b.team, scores: {}, report: '' }; step('INSPECTION', `Inspection scheduled for ${b.date}`); break
      case 'report': {
        if (a.stage !== 'INSPECTION' || !a.inspection) throw new ApiError(400, 'No inspection scheduled')
        const scores = b.scores ?? {}
        if (['infrastructure', 'faculty', 'library', 'labs', 'governance'].some((k) => !(scores[k] >= 0 && scores[k] <= 10)) || !b.report?.trim()) throw new ApiError(400, 'Score every area 0–10 and write the report')
        a.inspection.scores = scores; a.inspection.report = b.report.trim(); step('COMMITTEE', 'Inspection report submitted; placed before the affiliation committee'); break
      }
      case 'decide': {
        if (a.stage !== 'COMMITTEE') throw new ApiError(400, 'The committee decides after the inspection report')
        if (!b.note?.trim()) throw new ApiError(400, 'Record the committee’s reasons')
        if (b.decision === 'approve') {
          const years = a.kind === 'NEW' ? 1 : 3
          const until = new Date(); until.setFullYear(until.getFullYear() + years)
          a.certificateNo = `${tenant!.shortName}/AFF/${new Date().getFullYear()}/${String(100 + byTenant(db.affiliations, tenant!.id).filter((x) => x.certificateNo).length).padStart(4, '0')}`
          a.validUntil = until.toISOString().slice(0, 10); a.decision = b.note.trim()
          step('APPROVED', `${a.kind === 'NEW' ? 'Provisional affiliation' : 'Affiliation'} granted for ${years} year${years > 1 ? 's' : ''} — certificate ${a.certificateNo}`)
        } else { a.decision = b.note.trim(); step('REJECTED', `Not approved: ${b.note.trim()}`) }
        audit(db, user, `Affiliation ${a.number} (${a.college}): ${a.stage.toLowerCase()}`, 'Affiliation')
        break
      }
      default: throw new ApiError(400, 'Unknown action')
    }
    persist()
    return a
  })),

  // ---------------- live classroom ----------------
  http.get('/api/live/:id', handle<{ id: string }>(({ request, params }) => {
    const { db, user } = auth(request)
    const s = db.liveSessions.find((x) => x.id === params.id && x.tenantId === user.tenantId)
    if (!s) throw new ApiError(404, 'Live class not found')
    const access = classAccess(db, user, s.sectionId, s.courseId)
    return { session: { ...s, course: db.courses.find((c) => c.id === s.courseId)?.name, section: db.sections.find((x) => x.id === s.sectionId)?.name, teacher: db.staff.find((x) => x.id === s.createdBy)?.name }, access, attendance: db.liveAttendance.filter((a) => a.sessionId === s.id), chat: db.liveChat.filter((c) => c.sessionId === s.id).slice(-100), expected: db.learners.filter((l) => l.sectionId === s.sectionId && l.status === 'ACTIVE').length }
  })),

  http.post('/api/live/:id/:action', handle<{ id: string; action: string }>(async ({ request, params }) => {
    const { db, user } = auth(request)
    const s = db.liveSessions.find((x) => x.id === params.id && x.tenantId === user.tenantId)
    if (!s) throw new ApiError(404, 'Live class not found')
    const access = classAccess(db, user, s.sectionId, s.courseId)
    if (access === 'GUARDIAN') throw new ApiError(403, 'Parents can see the recording and attendance, not join')
    if (params.action === 'join') {
      const rec = db.liveAttendance.find((a) => a.sessionId === s.id && a.userId === user.id)
      if (rec) rec.leftAt = undefined
      else db.liveAttendance.push({ sessionId: s.id, tenantId: user.tenantId, userId: user.id, name: user.name, role: user.role, joinedAt: now() })
    } else if (params.action === 'leave') {
      const rec = db.liveAttendance.find((a) => a.sessionId === s.id && a.userId === user.id)
      if (rec) rec.leftAt = now()
    } else if (params.action === 'chat') {
      const { text } = (await request.json()) as { text: string }
      if (!text?.trim()) throw new ApiError(400, 'Empty message')
      if (/(\+?\d[\d\s-]{8,}\d)|([\w.+-]+@[\w-]+\.[\w.]+)/.test(text)) throw new ApiError(400, 'For safety, chat cannot contain phone numbers or email addresses')
      db.liveChat.push({ id: rid('lc'), sessionId: s.id, tenantId: user.tenantId, name: user.name, role: user.role, text: text.trim().slice(0, 500), at: now() })
    } else throw new ApiError(404, 'Unknown action')
    persist()
    return { ok: true }
  })),
]
