// Phase 7 exams: question-paper generator (blueprint + Bloom's), OMR results, seating plans and invigilation duty.
import { http } from 'msw'
import { persist } from './db'
import type { Db } from './seed'
import { ApiError, audit, auth, byTenant, handle, requireRole } from './handlers'
import { classAccess } from './handlers-phase3'
import type { BankQuestion, Bloom, ExamSeating, QuestionPaper } from '@/types'

const now = () => new Date().toISOString()
const rid = (p: string) => `${p}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`
const BLOOMS: Bloom[] = ['REMEMBER', 'UNDERSTAND', 'APPLY', 'ANALYSE', 'EVALUATE', 'CREATE']
const TIER = (b: Bloom) => (BLOOMS.indexOf(b) < 2 ? 'LOWER' : BLOOMS.indexOf(b) < 4 ? 'MIDDLE' : 'HIGHER')
type Spec = { type: BankQuestion['type']; count: number }

function pick(pool: BankQuestion[], spec: Spec[], tierTarget: Record<string, number>, avoid: Set<string>, seed: number) {
  const chosen: BankQuestion[] = []
  const tierMarks: Record<string, number> = { LOWER: 0, MIDDLE: 0, HIGHER: 0 }
  const unitUse: Record<string, number> = {}
  const total = spec.reduce((a, s) => a + s.count * (pool.find((q) => q.type === s.type)?.marks ?? 1), 0) || 1
  for (const s of spec) {
    for (let i = 0; i < s.count; i++) {
      const cands = pool.filter((q) => q.type === s.type && !chosen.includes(q))
      if (!cands.length) break
      // score: prefer under-filled Bloom tiers, less-used units, questions not in the other set; deterministic jitter per set
      const best = cands.map((q) => {
        const t = TIER(q.bloom)
        const gap = (tierTarget[t] ?? 0) - tierMarks[t] / total
        const jitter = ((q.id.charCodeAt(q.id.length - 1) * 31 + seed * 17) % 100) / 1000
        return { q, s: gap * 3 - (unitUse[q.unit] ?? 0) * 0.5 - (avoid.has(q.id) ? 1 : 0) + jitter }
      }).sort((a, b) => b.s - a.s)[0].q
      chosen.push(best)
      tierMarks[TIER(best.bloom)] += best.marks
      unitUse[best.unit] = (unitUse[best.unit] ?? 0) + 1
    }
  }
  return chosen
}

const ORDER: BankQuestion['type'][] = ['MCQ', 'SHORT', 'LONG']

export const exams2Handlers = [
  // ---------------- question bank & papers ----------------
  http.get('/api/papers', handle(({ request, url }) => {
    const { db, user } = auth(request)
    requireRole(user, 'INST_ADMIN', 'FACULTY')
    const sectionId = url.searchParams.get('sectionId') ?? ''
    const courseId = url.searchParams.get('courseId') ?? ''
    if (classAccess(db, user, sectionId, courseId) !== 'TEACHER') throw new ApiError(403, 'Only the course teacher can set papers')
    const bank = db.questionBank.filter((q) => q.courseId === courseId)
    const units = [...new Set(bank.map((q) => q.unit))]
    return {
      bank: { total: bank.length, byType: Object.fromEntries(ORDER.map((t) => [t, bank.filter((q) => q.type === t).length])), units, byBloom: Object.fromEntries(BLOOMS.map((b) => [b, bank.filter((q) => q.bloom === b).length])) },
      papers: db.papers.filter((p) => p.courseId === courseId && p.sectionId === sectionId).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    }
  })),

  http.post('/api/papers', handle(async ({ request }) => {
    const { db, user } = auth(request)
    const b = (await request.json()) as { sectionId: string; courseId: string; title: string; minutes: number; spec: Spec[]; tiers: Record<string, number> }
    if (classAccess(db, user, b.sectionId, b.courseId) !== 'TEACHER') throw new ApiError(403, 'Only the course teacher can set papers')
    const pool = db.questionBank.filter((q) => q.courseId === b.courseId)
    if (!pool.length) throw new ApiError(400, 'No questions in the bank for this course yet — add lessons or quizzes first')
    for (const s of b.spec) { const have = pool.filter((q) => q.type === s.type).length; if (s.count > have) throw new ApiError(400, `Only ${have} ${s.type.toLowerCase()} question(s) in the bank — lower the count`) }
    const sum = Object.values(b.tiers).reduce((a, x) => a + x, 0) || 1
    const tiers = Object.fromEntries(Object.entries(b.tiers).map(([k, v]) => [k, v / sum]))
    const a = pick(pool, b.spec, tiers, new Set(), 1)
    const bSet = pick(pool, b.spec, tiers, new Set(a.map((q) => q.id)), 2)
    const order = (qs: BankQuestion[]) => [...qs].sort((x, y) => ORDER.indexOf(x.type) - ORDER.indexOf(y.type)).map((q, i) => ({ questionId: q.id, no: i + 1 }))
    const blueprint: QuestionPaper['blueprint'] = {}
    a.forEach((q) => { blueprint[q.unit] ??= Object.fromEntries(BLOOMS.map((x) => [x, 0])) as Record<Bloom, number>; blueprint[q.unit][q.bloom] += q.marks })
    const paper: QuestionPaper = { id: rid('qp'), tenantId: user.tenantId, courseId: b.courseId, sectionId: b.sectionId, title: b.title || 'Question paper', totalMarks: a.reduce((s, q) => s + q.marks, 0), minutes: Number(b.minutes) || 90, createdAt: now(), createdBy: user.name, sets: [{ name: 'A', questions: order(a) }, { name: 'B', questions: order(bSet) }], blueprint }
    db.papers.push(paper)
    audit(db, user, `Generated question paper “${paper.title}” (${paper.totalMarks} marks, sets A/B)`, 'Exam')
    persist()
    return paper
  })),

  http.get('/api/papers/:id', handle<{ id: string }>(({ request, params }) => {
    const { db, user } = auth(request)
    requireRole(user, 'INST_ADMIN', 'FACULTY')
    const p = db.papers.find((x) => x.id === params.id && x.tenantId === user.tenantId)
    if (!p) throw new ApiError(404, 'Paper not found')
    const q = (id: string) => db.questionBank.find((x) => x.id === id)!
    return {
      ...p, course: db.courses.find((c) => c.id === p.courseId), section: db.sections.find((s) => s.id === p.sectionId), institution: db.tenants.find((t) => t.id === p.tenantId)?.name,
      sets: p.sets.map((s) => ({ ...s, questions: s.questions.map((x) => ({ ...x, ...q(x.questionId) })) })),
      learners: db.learners.filter((l) => l.sectionId === p.sectionId && l.status === 'ACTIVE').sort((a, b) => a.rollNo - b.rollNo).map((l) => ({ id: l.id, rollNo: l.rollNo, name: `${l.firstName} ${l.lastName}` })),
      results: db.omrResults.filter((r) => r.paperId === p.id),
      assessments: db.assessments.filter((a) => a.tenantId === p.tenantId && a.status === 'MARKS_ENTRY' && a.programIds.includes(db.sections.find((s) => s.id === p.sectionId)!.programId)).map((a) => ({ id: a.id, name: a.name, maxMarks: a.maxMarks })),
    }
  })),

  // ---------------- OMR ----------------
  http.post('/api/papers/:id/omr', handle<{ id: string }>(async ({ request, params }) => {
    const { db, user } = auth(request)
    requireRole(user, 'INST_ADMIN', 'FACULTY')
    const p = db.papers.find((x) => x.id === params.id && x.tenantId === user.tenantId)
    if (!p) throw new ApiError(404, 'Paper not found')
    const b = (await request.json()) as { rollNo: number; set: string; answers: (string | null)[]; confidence: number; assessmentId?: string }
    const learner = db.learners.find((l) => l.sectionId === p.sectionId && l.rollNo === Number(b.rollNo))
    if (!learner) throw new ApiError(400, `No learner with roll number ${b.rollNo} in this section — check the roll-number bubbles`)
    const set = p.sets.find((s) => s.name === b.set) ?? p.sets[0]
    const mcqs = set.questions.map((x) => db.questionBank.find((q) => q.id === x.questionId)!).filter((q) => q.type === 'MCQ')
    const letters = 'ABCD'
    const score = mcqs.reduce((a, q, i) => a + (b.answers[i] && q.options?.[letters.indexOf(b.answers[i]!)] === q.answer ? q.marks : 0), 0)
    const max = mcqs.reduce((a, q) => a + q.marks, 0)
    db.omrResults = db.omrResults.filter((r) => !(r.paperId === p.id && r.learnerId === learner.id))
    const r = { id: rid('omr'), tenantId: user.tenantId, paperId: p.id, learnerId: learner.id, set: set.name, answers: b.answers.slice(0, mcqs.length), score, max, scannedAt: now(), confidence: b.confidence }
    db.omrResults.push(r)
    let pushed = false
    if (b.assessmentId) {
      const a = db.assessments.find((x) => x.id === b.assessmentId && x.tenantId === user.tenantId && x.status === 'MARKS_ENTRY')
      if (a) {
        const id = `${a.id}|${p.sectionId}|${p.courseId}`
        const sheet = db.marks.find((m) => m.id === id) ?? (() => { const m = { id, tenantId: user.tenantId, assessmentId: a.id, sectionId: p.sectionId, courseId: p.courseId, marks: {} as Record<string, number | null>, enteredBy: user.personId ?? user.id, updatedAt: now() }; db.marks.push(m); return m })()
        sheet.marks[learner.id] = Math.round((score / Math.max(1, max)) * a.maxMarks * 2) / 2
        sheet.updatedAt = now()
        pushed = true
      }
    }
    persist()
    return { ...r, learnerName: `${learner.firstName} ${learner.lastName}`, pushed }
  })),

  // ---------------- seating & invigilation ----------------
  http.get('/api/seating', handle(({ request }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    return {
      plans: byTenant(db.seating, tenant!.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map((s) => ({ ...s, assessment: db.assessments.find((a) => a.id === s.assessmentId)?.name, rooms: s.rooms.map((r) => ({ ...r, invigilatorNames: r.invigilators.map((id) => db.staff.find((x) => x.id === id)?.name ?? id), seats: r.seats.map((x) => { const l = db.learners.find((y) => y.id === x.learnerId); return { ...x, name: l ? `${l.firstName} ${l.lastName}` : '', rollNo: l?.rollNo, admissionNo: l?.admissionNo, section: db.sections.find((y) => y.id === x.sectionId)?.name, iep: db.ieps.find((i) => i.learnerId === x.learnerId)?.accommodations } }) })) })),
      assessments: byTenant(db.assessments, tenant!.id).filter((a) => a.status !== 'PUBLISHED').map((a) => ({ id: a.id, name: a.name, startDate: a.startDate })),
      duties: Object.fromEntries(byTenant(db.staff, tenant!.id).map((s) => [s.name, byTenant(db.seating, tenant!.id).reduce((n, p) => n + p.rooms.filter((r) => r.invigilators.includes(s.id)).length, 0)]).filter(([, n]) => (n as number) > 0)),
    }
  })),

  http.post('/api/seating', handle(async ({ request }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const b = (await request.json()) as { assessmentId: string; date: string; session: 'FN' | 'AN'; perRoom?: number }
    const a = byTenant(db.assessments, tenant!.id).find((x) => x.id === b.assessmentId)
    if (!a || !b.date) throw new ApiError(400, 'Choose an assessment and a date')
    const sections = byTenant(db.sections, tenant!.id).filter((s) => a.programIds.includes(s.programId))
    const bySection = sections.map((s) => db.learners.filter((l) => l.sectionId === s.id && l.status === 'ACTIVE').sort((x, y) => x.rollNo - y.rollNo))
    const special = bySection.flat().filter((l) => { const i = db.ieps.find((x) => x.learnerId === l.id); return i && (i.accommodations.separateRoom || i.accommodations.scribe) })
    const queues = bySection.map((q) => q.filter((l) => !special.includes(l)))
    // interleave sections so neighbours never share a class (classic anti-copying layout)
    const order: typeof special = []
    while (queues.some((q) => q.length)) queues.forEach((q) => { const l = q.shift(); if (l) order.push(l) })
    const perRoom = Math.max(10, Math.min(60, Number(b.perRoom) || 30))
    const roomNames = [...new Set(sections.map((s) => s.room))].filter(Boolean)
    const rooms: ExamSeating['rooms'] = []
    for (let i = 0; i < order.length; i += perRoom) {
      const chunk = order.slice(i, i + perRoom)
      rooms.push({ room: roomNames[rooms.length] ?? `Hall ${rooms.length + 1}`, capacity: perRoom, invigilators: [], seats: chunk.map((l, k) => ({ seat: `${String.fromCharCode(65 + Math.floor(k / 6))}${(k % 6) + 1}`, learnerId: l.id, sectionId: l.sectionId })) })
    }
    if (special.length) rooms.push({ room: 'Resource room (ground floor)', capacity: special.length, invigilators: [], seats: special.map((l, k) => ({ seat: `R${k + 1}`, learnerId: l.id, sectionId: l.sectionId })) })
    // invigilators: free in that session's periods, fewest duties first; 2 per room (1 for small rooms)
    const day = ((new Date(b.date).getDay() + 6) % 7) + 1
    const periods = b.session === 'FN' ? [1, 2, 3, 4] : [5, 6, 7, 8]
    const busy = new Set(db.slots.filter((s) => s.tenantId === tenant!.id && s.day === day && periods.includes(s.period)).map((s) => s.staffId))
    const duties = (id: string) => byTenant(db.seating, tenant!.id).reduce((n, p) => n + p.rooms.filter((r) => r.invigilators.includes(id)).length, 0)
    const pool = byTenant(db.staff, tenant!.id).filter((s) => s.department !== 'Administration').sort((x, y) => Number(busy.has(x.id)) - Number(busy.has(y.id)) || duties(x.id) - duties(y.id) || x.name.localeCompare(y.name))
    let p = 0
    rooms.forEach((r) => { const need = r.seats.length < 15 ? 1 : 2; for (let k = 0; k < need && p < pool.length; k++) r.invigilators.push(pool[p++].id) })
    const plan: ExamSeating = { id: rid('seat'), tenantId: tenant!.id, assessmentId: a.id, date: b.date, session: b.session, createdAt: now(), rooms }
    db.seating.push(plan)
    audit(db, user, `Seating plan for ${a.name} (${b.date} ${b.session}): ${order.length + special.length} candidates in ${rooms.length} rooms`, 'Exam')
    persist()
    return plan
  })),

  http.delete('/api/seating/:id', handle<{ id: string }>(({ request, params }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    db.seating = db.seating.filter((s) => !(s.id === params.id && s.tenantId === tenant!.id))
    persist()
    return { ok: true }
  })),
]

export type { Db }
