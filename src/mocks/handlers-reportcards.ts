// CBSE-format report cards (Term 1 / Term 2: PT 10 + notebook 5 + subject enrichment 5 + exam 80), co-scholastic grades,
// and the class tabulation sheet (marks register with ranks).
import { http } from 'msw'
import { persist } from './db'
import type { Db } from './seed'
import { ApiError, auth, byTenant, handle, requireRole } from './handlers'
import { FRAMEWORKS, gradeFor } from '@/lib/frameworks'
import { subjectsOf, topicMastery } from './mastery'
import { topicLabel } from '@/lib/topics'
import type { Assessment, CoGrade, Learner, Tenant, User } from '@/types'

const staffCanSee = (db: Db, user: User, sid: string) => user.role === 'INST_ADMIN' || db.sections.some((s) => s.id === sid && s.classTeacherId === user.personId) || db.slots.some((s) => s.sectionId === sid && s.staffId === user.personId)
const r1 = (n: number) => Math.round(n * 10) / 10

function termsFor(db: Db, tenantId: string, programId: string, publishedOnly: boolean) {
  const all = db.assessments.filter((a) => a.tenantId === tenantId && a.programIds.includes(programId)).sort((a, b) => a.startDate.localeCompare(b.startDate))
  const list = all.filter((a) => !publishedOnly || a.status === 'PUBLISHED')
  const mid = all.find((a) => a.kind === 'MIDTERM')
  const t1 = list.filter((a) => !mid || a.startDate <= mid.startDate)
  const t2 = list.filter((a) => mid && a.startDate > mid.startDate)
  const pick = (xs: Assessment[], exam: Assessment['kind']) => ({ pt: xs.find((a) => a.kind === 'UNIT_TEST') ?? null, exam: xs.find((a) => a.kind === exam) ?? null })
  return { 1: pick(t1, 'MIDTERM'), 2: pick(t2, 'FINAL') } as Record<1 | 2, { pt: Assessment | null; exam: Assessment | null }>
}

export type Scheme = 'CBSE' | 'ICSE' | 'STATE' | 'SIMPLE'
export const schemeOf = (t: Tenant): Scheme => t.reportCard?.scheme ?? (t.framework === 'CBSE' ? 'CBSE' : t.framework === 'ICSE' ? 'ICSE' : t.framework === 'STATE_BOARD_IN' ? 'STATE' : 'SIMPLE')
/** Report-card columns for each marking scheme (each adds up to 100). */
export const COLUMNS: Record<Scheme, { key: string; label: string; max: number }[]> = {
  CBSE: [{ key: 'pt', label: 'Periodic test', max: 10 }, { key: 'notebook', label: 'Notebook', max: 5 }, { key: 'enrichment', label: 'Sub. enrichment', max: 5 }, { key: 'exam', label: 'Exam', max: 80 }],
  ICSE: [{ key: 'internal', label: 'Internal assessment', max: 20 }, { key: 'exam', label: 'Examination', max: 80 }],
  STATE: [{ key: 'fa', label: 'Formative (FA)', max: 20 }, { key: 'sa', label: 'Summative (SA)', max: 80 }],
  SIMPLE: [{ key: 'test', label: 'Class tests', max: 20 }, { key: 'exam', label: 'Exam', max: 80 }],
}
const LEVEL = (p: number | null) => (p === null ? null : p >= 85 ? 'Advanced' : p >= 70 ? 'Proficient' : p >= 50 ? 'Progressing' : 'Beginning')
/** Holistic progress card content for nursery–Grade 5 (NEP 2020 style): descriptive levels and what the child can do. */
function hpcFor(db: Db, l: Learner) {
  const subjects = subjectsOf(db, l).map((c) => {
    const tm = topicMastery(db, l, c.id).filter((t) => t.pct !== null)
    if (!tm.length) return null
    const avg = tm.reduce((s, t) => s + t.pct!, 0) / tm.length
    return { course: c.name, level: LEVEL(avg), canDo: tm.filter((t) => t.pct! >= 75).sort((a, b) => b.pct! - a.pct!).slice(0, 2).map((t) => topicLabel(t.name)), workingOn: tm.filter((t) => t.pct! < 60).sort((a, b) => a.pct! - b.pct!).slice(0, 2).map((t) => topicLabel(t.name)) }
  }).filter((x): x is NonNullable<typeof x> => !!x)
  const activities = db.activityEnrolments.filter((e) => e.learnerId === l.id && e.status === 'ENROLLED').map((e) => { const a = db.activities.find((x) => x.id === e.activityId); const as = db.activityAssessments.filter((x) => x.activityId === e.activityId && x.learnerId === l.id).at(-1); return a ? { name: a.name, level: e.level, note: as?.note ?? '' } : null }).filter((x): x is NonNullable<typeof x> => !!x)
  const goals = db.goals.filter((g) => g.learnerId === l.id && g.status !== 'DROPPED').map((g) => ({ title: g.title, progress: g.checkins.at(-1)?.progress ?? 0 }))
  return { subjects, activities, goals }
}

function cardFor(db: Db, tenant: Tenant, l: Learner, term: 1 | 2, publishedOnly: boolean) {
  const scheme = schemeOf(tenant)
  const pctOnly = tenant.reportCard?.scale === 'PERCENT'
  const sec = db.sections.find((s) => s.id === l.sectionId)!
  const { pt, exam } = termsFor(db, tenant.id, l.programId, publishedOnly)[term]
  const courses = db.courses.filter((c) => db.slots.some((sl) => sl.sectionId === sec.id && sl.courseId === c.id)).sort((a, b) => a.name.localeCompare(b.name))
  const mark = (a: Assessment | null, courseId: string) => (a ? db.marks.find((m) => m.id === `${a.id}|${sec.id}|${courseId}`)?.marks[l.id] : undefined)
  const subjects = courses.filter((c) => c.type !== 'ACTIVITY').map((c) => {
    const p = mark(pt, c.id); const e = mark(exam, c.id)
    const im = db.internalMarks.find((x) => x.learnerId === l.id && x.courseId === c.id && x.term === term)
    const pt10 = typeof p === 'number' && pt ? r1((p / pt.maxMarks) * 10) : null
    const ex80 = typeof e === 'number' && exam ? r1((e / exam.maxMarks) * 80) : null
    const total = pt10 !== null && ex80 !== null && im ? r1(pt10 + im.notebook + im.enrichment + ex80) : null
    // the same marks, split into the school's own scheme's columns
    const internal = pt10 !== null && im ? r1(pt10 + im.notebook + im.enrichment) : null
    const parts: Record<string, number | null> = scheme === 'CBSE' ? { pt: pt10, notebook: im?.notebook ?? null, enrichment: im?.enrichment ?? null, exam: ex80 }
      : scheme === 'ICSE' ? { internal, exam: ex80 } : scheme === 'STATE' ? { fa: internal, sa: ex80 } : { test: internal, exam: ex80 }
    return { parts, course: c.name, code: c.code, pt: pt10, ptAbsent: p === null, notebook: im?.notebook ?? null, enrichment: im?.enrichment ?? null, exam: ex80, examAbsent: e === null, total, grade: total === null || pctOnly ? null : gradeFor(total, tenant.framework).grade }
  })
  const graded = subjects.filter((s) => s.total !== null)
  const pct = graded.length ? r1(graded.reduce((a, s) => a + s.total!, 0) / graded.length) : null
  const co = db.coScholastic.find((x) => x.learnerId === l.id && x.term === term)
  const sheets = db.attendance.filter((a) => a.sectionId === sec.id && a.marks[l.id])
  const present = sheets.filter((a) => a.marks[l.id] === 'P' || a.marks[l.id] === 'L').length
  return {
    learnerId: l.id, name: `${l.firstName} ${l.lastName}`, admissionNo: l.admissionNo, rollNo: l.rollNo, dob: l.dob, section: sec.name, apaarId: l.apaarId ?? null,
    photo: l.photo ?? null, mother: l.guardians.find((g) => g.relation === 'Mother')?.name ?? '', father: l.guardians.find((g) => g.relation === 'Father')?.name ?? l.guardians[0]?.name ?? '',
    subjects, total: graded.length ? r1(graded.reduce((a, s) => a + s.total!, 0)) : null, max: graded.length * 100, pct, grade: pct === null || pctOnly ? null : gradeFor(pct, tenant.framework).grade,
    columns: COLUMNS[scheme], scheme, primary: l.level === 'PRE_PRIMARY' || l.level === 'PRIMARY', hpc: (l.level === 'PRE_PRIMARY' || l.level === 'PRIMARY') ? hpcFor(db, l) : null,
    complete: !!pt && !!exam && subjects.length > 0 && graded.length === subjects.length,
    coScholastic: co ? { work: co.work, art: co.art, health: co.health, discipline: co.discipline } : null, remark: co?.remark ?? '',
    attendance: { present, total: sheets.length },
    result: term === 2 && subjects.length > 0 && graded.length === subjects.length ? (subjects.every((s) => (s.total ?? 0) >= 33) ? 'Promoted' : 'Essential repeat — re-examination') : null,
    assessments: { pt: pt?.name ?? null, exam: exam?.name ?? null },
  }
}

const sessionLabel = () => { const d = new Date(); const y = d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1; return `${y}–${String(y + 1).slice(2)}` }

export const reportCardHandlers = [
  http.get('/api/exams/report-cards', handle(({ request, url }) => {
    const { db, user, tenant } = auth(request)
    const term = (Number(url.searchParams.get('term')) === 2 ? 2 : 1) as 1 | 2
    const header = { name: tenant!.name, city: tenant!.city, board: tenant!.framework === 'CBSE' ? 'Affiliated to CBSE, New Delhi' : '', session: sessionLabel(), logo: tenant!.logo, motto: tenant!.motto, brandColor: tenant!.brandColor, gradeScale: tenant!.reportCard?.scale === 'PERCENT' ? '' : FRAMEWORKS[tenant!.framework].gradeBands.map((b, i, arr) => `${b.label} ${b.min}${i ? `–${arr[i - 1].min - 1}` : '+'}`).join(' · ') }
    const classTeacherOf = (sid: string) => db.staff.find((s) => s.id === db.sections.find((x) => x.id === sid)?.classTeacherId)?.name ?? ''
    if (user.role === 'GUARDIAN' || user.role === 'STUDENT') {
      const ids = user.role === 'GUARDIAN' ? user.learnerIds ?? [] : [user.personId!]
      return { header, term, cards: db.learners.filter((l) => ids.includes(l.id)).map((l) => ({ ...cardFor(db, tenant!, l, term, true), classTeacher: classTeacherOf(l.sectionId), rank: null })) }
    }
    requireRole(user, 'INST_ADMIN', 'FACULTY')
    const sections = byTenant(db.sections, tenant!.id).filter((s) => staffCanSee(db, user, s.id) && db.learners.some((l) => l.sectionId === s.id && l.status === 'ACTIVE'))
      .sort((a, b) => Number(b.classTeacherId === user.personId) - Number(a.classTeacherId === user.personId) || a.name.localeCompare(b.name, undefined, { numeric: true }))
    const sectionId = url.searchParams.get('sectionId') ?? sections[0]?.id ?? ''
    if (sectionId && !staffCanSee(db, user, sectionId)) throw new ApiError(403, 'Not your class')
    const sec = db.sections.find((s) => s.id === sectionId)
    const cards = db.learners.filter((l) => l.sectionId === sectionId && l.status === 'ACTIVE').sort((a, b) => a.rollNo - b.rollNo).map((l) => cardFor(db, tenant!, l, term, false))
    const ranked = cards.filter((c) => c.pct !== null).sort((a, b) => b.pct! - a.pct!)
    return {
      header, term, sections: sections.map((s) => ({ id: s.id, name: s.name })), sectionId, classTeacher: classTeacherOf(sectionId),
      canEditCo: user.role === 'INST_ADMIN' || sec?.classTeacherId === user.personId,
      cards: cards.map((c) => ({ ...c, classTeacher: classTeacherOf(sectionId), rank: c.pct === null ? null : ranked.findIndex((x) => x.learnerId === c.learnerId) + 1 })),
    }
  })),

  http.put('/api/exams/coscholastic', handle(async ({ request }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN', 'FACULTY')
    const b = (await request.json()) as { learnerId: string; term: 1 | 2; work?: CoGrade; art?: CoGrade; health?: CoGrade; discipline?: CoGrade; remark?: string }
    const l = byTenant(db.learners, tenant!.id).find((x) => x.id === b.learnerId)
    if (!l) throw new ApiError(404, 'Student not found')
    if (user.role === 'FACULTY' && db.sections.find((s) => s.id === l.sectionId)?.classTeacherId !== user.personId) throw new ApiError(403, 'Only the class teacher enters co-scholastic grades and remarks')
    if (![b.work, b.art, b.health, b.discipline].every((g) => g === undefined || ['A', 'B', 'C'].includes(g))) throw new ApiError(400, 'Grades are A, B or C')
    const cur = db.coScholastic.find((x) => x.learnerId === l.id && x.term === b.term) ?? { learnerId: l.id, tenantId: tenant!.id, term: b.term, work: 'B' as CoGrade, art: 'B' as CoGrade, health: 'B' as CoGrade, discipline: 'B' as CoGrade, remark: '', by: user.name, at: '' }
    const next = { ...cur, work: b.work ?? cur.work, art: b.art ?? cur.art, health: b.health ?? cur.health, discipline: b.discipline ?? cur.discipline, remark: (b.remark ?? cur.remark).slice(0, 240), by: user.name, at: new Date().toISOString() }
    db.coScholastic = db.coScholastic.filter((x) => !(x.learnerId === l.id && x.term === b.term))
    db.coScholastic.push(next)
    persist()
    return next
  })),

  http.get('/api/exams/tabulation', handle(({ request, url }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN', 'FACULTY')
    const sections = byTenant(db.sections, tenant!.id).filter((s) => staffCanSee(db, user, s.id) && db.learners.some((l) => l.sectionId === s.id && l.status === 'ACTIVE')).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
    const sectionId = url.searchParams.get('sectionId') ?? sections[0]?.id ?? ''
    const sec = db.sections.find((s) => s.id === sectionId && staffCanSee(db, user, s.id))
    if (!sec) throw new ApiError(403, 'Not your class')
    const exams = db.assessments.filter((a) => a.tenantId === tenant!.id && a.programIds.includes(sec.programId) && a.status !== 'SCHEDULED').sort((a, b) => b.startDate.localeCompare(a.startDate))
    const a = exams.find((x) => x.id === url.searchParams.get('assessmentId')) ?? exams[0]
    const courses = db.courses.filter((c) => c.type !== 'ACTIVITY' && db.slots.some((sl) => sl.sectionId === sec.id && sl.courseId === c.id)).sort((x, y) => x.name.localeCompare(y.name))
    const learners = db.learners.filter((l) => l.sectionId === sec.id && l.status === 'ACTIVE').sort((x, y) => x.rollNo - y.rollNo)
    const rows = learners.map((l) => {
      const marks = courses.map((c) => (a ? db.marks.find((m) => m.id === `${a.id}|${sec.id}|${c.id}`)?.marks[l.id] : undefined))
      const got = marks.filter((m): m is number => typeof m === 'number')
      const total = got.reduce((x, y) => x + y, 0)
      const pct = got.length && a ? r1((total / (got.length * a.maxMarks)) * 100) : null
      return { learnerId: l.id, rollNo: l.rollNo, name: `${l.firstName} ${l.lastName}`, marks: marks.map((m) => (typeof m === 'number' ? m : m === null ? 'AB' : null)), total, pct, grade: pct === null ? null : gradeFor(pct, tenant!.framework).grade, fails: a ? got.filter((m) => (m / a.maxMarks) * 100 < 33).length : 0 }
    })
    const ranked = rows.filter((r) => r.pct !== null).sort((x, y) => y.pct! - x.pct!)
    const subjects = courses.map((c, i) => { const vals = rows.map((r) => r.marks[i]).filter((m): m is number => typeof m === 'number'); return { course: c.name, code: c.code, avg: vals.length ? r1(vals.reduce((x, y) => x + y, 0) / vals.length) : null, high: vals.length ? Math.max(...vals) : null, pass: vals.length && a ? Math.round((vals.filter((v) => (v / a.maxMarks) * 100 >= 33).length / vals.length) * 100) : null, entered: vals.length } })
    return { sections: sections.map((s) => ({ id: s.id, name: s.name })), sectionId: sec.id, exams: exams.map((x) => ({ id: x.id, name: x.name, status: x.status, max: x.maxMarks })), assessment: a ? { id: a.id, name: a.name, max: a.maxMarks, status: a.status } : null, subjects, rows: rows.map((r) => ({ ...r, rank: r.pct === null ? null : ranked.findIndex((x) => x.learnerId === r.learnerId) + 1 })) }
  })),
]
