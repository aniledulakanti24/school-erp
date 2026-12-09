// Growth APIs: topic mastery and focus areas, question-wise marks, class topic map, practice sets, goals,
// the weekly summary and the 360° view.
import { http } from 'msw'
import { persist } from './db'
import { ApiError, attendanceStats, audit, auth, canSeeLearner, handle, requireRole } from './handlers'
import { sectionsTaughtBy } from './handlers-phase2'
import { classTopicAverages, coveredTopics, insights, testsOf, topicMastery, topicsOf } from './mastery'
import { buildPractice } from './practice'
import type { Db } from './seed'
import type { GrowthGoal, Learner, User } from '@/types'
import { bandOf, subjectKey } from '@/lib/topics'

const r1 = (x: number) => Math.round(x * 10) / 10
const isFamily = (u: User) => u.role === 'GUARDIAN' || u.role === 'STUDENT'
/** In review mode, families see focus areas and warnings only once a teacher has approved them (with any edits). */
export function reviewFor(db: Db, l: Learner) {
  const t = db.tenants.find((x) => x.id === l.tenantId)
  const r = db.insightReviews.find((x) => x.learnerId === l.id)
  return { required: !!t?.insightReview, review: r ?? null, visible: !t?.insightReview || !!r?.approvedAt }
}
function applyReview<F extends { topicId: string; tips: string[] }>(focus: F[], r: ReturnType<typeof reviewFor>['review']) {
  if (!r) return focus
  return focus.filter((f) => !r.hidden.includes(f.topicId)).map((f) => (r.tips[f.topicId] ? { ...f, tips: [r.tips[f.topicId], ...f.tips.slice(1)] } : f))
}
function learnerFor(db: Db, user: User, id: string) {
  const l = db.learners.find((x) => x.id === id)
  if (!l || !canSeeLearner(db, user, l)) throw new ApiError(404, 'Learner not found')
  return l
}
const teachesOrAdmin = (db: Db, user: User, sectionId: string, courseId: string) =>
  user.role === 'INST_ADMIN' || sectionsTaughtBy(db, user.personId).has(`${sectionId}|${courseId}`) || db.sections.some((s) => s.id === sectionId && s.classTeacherId === user.personId)

/** The six areas of the 360° view, each 0–100 with the evidence behind it. */
function growth360(db: Db, l: Learner, subjects: { name: string; pct: number | null }[]) {
  const avg = (xs: number[]) => (xs.length ? r1(xs.reduce((a, b) => a + b, 0) / xs.length) : null)
  const academic = avg(subjects.filter((s) => !['ARTS', 'PE'].includes(subjectKey(s.name)) && s.pct !== null).map((s) => s.pct!))
  const en = db.activityEnrolments.filter((e) => e.learnerId === l.id && e.status === 'ENROLLED')
  const acts = en.map((e) => db.activities.find((a) => a.id === e.activityId)!).filter(Boolean)
  const assess = db.activityAssessments.filter((x) => x.learnerId === l.id)
  const rubric = (cats: string[]) => avg(assess.filter((x) => cats.includes(db.activities.find((a) => a.id === x.activityId)?.category ?? '')).map((x) => (Object.values(x.scores).reduce((a, b) => a + b, 0) / Math.max(1, Object.values(x.scores).length)) * 25))
  const sessions = db.activitySessions.filter((s) => en.some((e) => e.activityId === s.activityId))
  const actAtt = sessions.length ? (sessions.filter((s) => s.present.includes(l.id)).length / sessions.length) * 100 : null
  const wins = db.competitions.flatMap((c) => c.results.filter((r) => r.learnerId === l.id && r.position).map(() => 1)).length
  const activity = acts.length ? Math.min(100, r1((actAtt ?? 70) * 0.5 + (rubric(['SPORTS', 'ARTS', 'MUSIC', 'DANCE', 'CLUB', 'STEM', 'SERVICE']) ?? 60) * 0.4 + wins * 5)) : null
  const pe = subjects.find((s) => subjectKey(s.name) === 'PE')?.pct ?? null
  const physical = avg([pe, rubric(['SPORTS'])].filter((x): x is number => x !== null))
  const arts = subjects.find((s) => subjectKey(s.name) === 'ARTS')?.pct ?? null
  const creative = avg([arts, rubric(['ARTS', 'MUSIC', 'DANCE', 'STEM'])].filter((x): x is number => x !== null))
  const st = attendanceStats(db, l.tenantId).get(l.id)
  const att = st && st.total ? (st.present / st.total) * 100 : null
  const incidents = db.incidents.filter((x) => x.learnerId === l.id)
  const discipline = att === null ? null : Math.max(0, r1(att - incidents.filter((x) => x.severity === 'MAJOR').length * 12 - incidents.filter((x) => x.severity === 'MINOR').length * 4))
  const co = db.coScholastic.filter((x) => x.learnerId === l.id).at(-1)
  const g = (x?: string) => (x === 'A' ? 90 : x === 'B' ? 72 : x === 'C' ? 55 : null)
  const awards = db.houseAwards.filter((x) => x.learnerId === l.id).length
  const social = avg([g(co?.discipline), g(co?.work), rubric(['CLUB', 'SERVICE']), awards ? Math.min(95, 60 + awards * 6) : null].filter((x): x is number => x !== null))
  return [
    { id: 'academic', label: 'Academics', value: academic, evidence: 'Average of subject marks this year' },
    { id: 'activities', label: 'Activities', value: activity, evidence: acts.length ? `${acts.map((a) => a.name).join(', ')} · ${actAtt === null ? '—' : Math.round(actAtt)}% attendance${wins ? ` · ${wins} podium finish${wins > 1 ? 'es' : ''}` : ''}` : 'Not enrolled in an activity yet' },
    { id: 'physical', label: 'Physical', value: physical, evidence: 'Physical education marks and sports coach ratings' },
    { id: 'creative', label: 'Creative', value: creative, evidence: 'Art and music marks, and arts, music, dance and STEM coach ratings' },
    { id: 'social', label: 'Social & emotional', value: social, evidence: 'Co-scholastic grades, club and service ratings, house awards' },
    { id: 'discipline', label: 'Discipline', value: discipline, evidence: `Attendance${incidents.length ? ` and ${incidents.length} recorded incident${incidents.length > 1 ? 's' : ''}` : ''}` },
  ]
}

export const masteryHandlers = [
  http.get('/api/mastery/:learnerId', handle<{ learnerId: string }>(({ request, params }) => {
    const { db, user } = auth(request)
    const l = learnerFor(db, user, params.learnerId)
    const ins = insights(db, l)
    const rv = reviewFor(db, l)
    const learner = { id: l.id, name: `${l.firstName} ${l.lastName}`, firstName: l.firstName, section: db.sections.find((s) => s.id === l.sectionId)?.name ?? '', sectionId: l.sectionId, level: l.level, photo: l.photo }
    const areas = growth360(db, l, ins.subjects)
    if (isFamily(user)) {
      // families: only reviewed insights (when the school uses review), with the teacher’s own words
      return { learner, ...ins, focus: rv.visible ? applyReview(ins.focus, rv.review) : [], warnings: rv.visible ? ins.warnings : [], areas, pendingReview: !rv.visible, teacherNote: rv.visible ? rv.review?.note || null : null }
    }
    return { learner, ...ins, areas, review: { required: rv.required, approvedAt: rv.review?.approvedAt ?? null, by: rv.review?.by ?? null, hidden: rv.review?.hidden ?? [], tips: rv.review?.tips ?? {}, note: rv.review?.note ?? '' } }
  })),

  /** Teacher’s class map: every learner × topic for one subject, topics to reteach, and support groups. */
  http.get('/api/mastery-class', handle(({ request, url }) => {
    const { db, user } = auth(request)
    requireRole(user, 'INST_ADMIN', 'FACULTY')
    const sectionId = url.searchParams.get('sectionId') ?? ''
    const courseId = url.searchParams.get('courseId') ?? ''
    // options: the sections and subjects this person can see
    const pairs = [...new Map(db.slots.filter((s) => s.tenantId === user.tenantId && (user.role === 'INST_ADMIN' || s.staffId === user.personId)).map((s) => [`${s.sectionId}|${s.courseId}`, s])).values()]
      .map((s) => ({ sectionId: s.sectionId, section: db.sections.find((x) => x.id === s.sectionId)?.name ?? '', courseId: s.courseId, course: db.courses.find((c) => c.id === s.courseId)?.name ?? '' }))
      .filter((p) => !['ARTS', 'PE'].includes(subjectKey(p.course))).sort((a, b) => a.section.localeCompare(b.section, undefined, { numeric: true }) || a.course.localeCompare(b.course))
    const pick = pairs.find((p) => p.sectionId === sectionId && p.courseId === courseId) ?? pairs.find((p) => db.sections.find((s) => s.id === p.sectionId)?.classTeacherId === user.personId) ?? pairs[0]
    if (!pick) return { options: [], pick: null, topics: [], learners: [], reteach: [], groups: [] }
    if (!teachesOrAdmin(db, user, pick.sectionId, pick.courseId)) throw new ApiError(403, 'You do not teach this class')
    const roster = db.learners.filter((x) => x.sectionId === pick.sectionId && x.status === 'ACTIVE').sort((a, b) => a.rollNo - b.rollNo)
    const first = roster[0]
    const topics = first ? topicsOf(db, first, pick.courseId) : []
    const rows = roster.map((x) => { const tm = topicMastery(db, x, pick.courseId); return { id: x.id, name: `${x.firstName} ${x.lastName}`, rollNo: x.rollNo, topics: Object.fromEntries(tm.map((t) => [t.id, t.pct])) } })
    const avg = classTopicAverages(db, pick.sectionId, pick.courseId)
    const tstats = topics.map((t) => { const vals = rows.map((r) => r.topics[t.id]).filter((v): v is number => v !== null && v !== undefined); return { id: t.id, name: t.name, classAvg: avg.topics[t.id] ?? null, assessed: vals.length, below50: vals.filter((v) => v < 50).length } })
    const reteach = tstats.filter((t) => t.assessed && t.classAvg !== null && (t.classAvg < 62 || t.below50 >= Math.max(3, rows.length * 0.25))).sort((a, b) => (a.classAvg ?? 0) - (b.classAvg ?? 0)).slice(0, 4)
    const groups = tstats.filter((t) => t.below50 >= 2).sort((a, b) => b.below50 - a.below50).slice(0, 5).map((t) => ({ topicId: t.id, topic: t.name, learners: rows.filter((r) => (r.topics[t.id] ?? 100) < 50).map((r) => ({ id: r.id, name: r.name, pct: r.topics[t.id] })) }))
    const estimated = !db.questionMarks.some((q) => q.sectionId === pick.sectionId && q.courseId === pick.courseId)
    return { options: pairs, pick, subjectAvg: avg.subject, topics: tstats, learners: rows, reteach, groups, estimated }
  })),

  /** Question-wise marks: the paper’s questions (each tagged to a topic) and each learner’s mark per question. */
  http.get('/api/exams/:id/questions', handle<{ id: string }>(({ request, params, url }) => {
    const { db, user } = auth(request)
    requireRole(user, 'INST_ADMIN', 'FACULTY')
    const a = db.assessments.find((x) => x.id === params.id && x.tenantId === user.tenantId)
    if (!a) throw new ApiError(404, 'Assessment not found')
    const sectionId = url.searchParams.get('sectionId') ?? ''; const courseId = url.searchParams.get('courseId') ?? ''
    if (!teachesOrAdmin(db, user, sectionId, courseId)) throw new ApiError(403, 'You do not teach this class')
    const roster = db.learners.filter((x) => x.sectionId === sectionId && x.status === 'ACTIVE').sort((x, y) => x.rollNo - y.rollNo)
    const topics = roster[0] ? topicsOf(db, roster[0], courseId) : []
    const saved = db.questionMarks.find((x) => x.id === `${a.id}|${sectionId}|${courseId}`)
    const nth = testsOf(db, user.tenantId).find((x) => x.a.id === a.id)?.nth ?? 0
    const cov = coveredTopics(topics, a, nth)
    // default paper: two questions per covered topic, marks spread to total the test’s maximum
    const n = Math.max(1, cov.length * 2)
    const base = Math.floor(a.maxMarks / n); let rem = a.maxMarks - base * n
    const questions = saved?.questions ?? Array.from({ length: n }, (_, i) => ({ no: i + 1, topicId: cov[Math.floor(i / 2)]?.id ?? topics[0]?.id ?? '', max: base + (rem-- > 0 ? 1 : 0) }))
    return { assessment: { id: a.id, name: a.name, maxMarks: a.maxMarks, status: a.status }, canEdit: a.status === 'MARKS_ENTRY', topics, questions, learners: roster.map((x) => ({ id: x.id, name: `${x.firstName} ${x.lastName}`, rollNo: x.rollNo })), marks: saved?.marks ?? {}, totals: db.marks.find((m) => m.id === `${a.id}|${sectionId}|${courseId}`)?.marks ?? {} }
  })),

  http.put('/api/exams/:id/questions', handle<{ id: string }>(async ({ request, params }) => {
    const { db, user } = auth(request)
    requireRole(user, 'INST_ADMIN', 'FACULTY')
    const a = db.assessments.find((x) => x.id === params.id && x.tenantId === user.tenantId)
    if (!a) throw new ApiError(404, 'Assessment not found')
    if (a.status !== 'MARKS_ENTRY') throw new ApiError(400, a.status === 'PUBLISHED' ? 'Results are published; marks are locked' : 'Marks entry has not opened')
    const b = (await request.json()) as { sectionId: string; courseId: string; questions: { no: number; topicId: string; max: number }[]; marks: Record<string, (number | null)[]> }
    if (!teachesOrAdmin(db, user, b.sectionId, b.courseId)) throw new ApiError(403, 'You do not teach this class')
    const total = b.questions.reduce((s, q) => s + q.max, 0)
    if (Math.abs(total - a.maxMarks) > 0.01) throw new ApiError(400, `Question marks add up to ${total}; the test is out of ${a.maxMarks}`)
    for (const [lid, row] of Object.entries(b.marks)) row.forEach((v, i) => { if (v !== null && (v < 0 || v > b.questions[i].max)) throw new ApiError(400, `Q${i + 1} for ${db.learners.find((x) => x.id === lid)?.firstName ?? 'a learner'} is over ${b.questions[i].max}`) })
    const id = `${a.id}|${b.sectionId}|${b.courseId}`
    const now = new Date().toISOString()
    db.questionMarks = db.questionMarks.filter((x) => x.id !== id)
    db.questionMarks.push({ id, tenantId: user.tenantId, assessmentId: a.id, sectionId: b.sectionId, courseId: b.courseId, questions: b.questions, marks: b.marks, updatedAt: now, updatedBy: user.name })
    // mirror totals into the mark sheet so report cards and results stay in step
    // only rows with at least one mark update the sheet, so learners not yet entered keep their existing total
    const totals = Object.fromEntries(Object.entries(b.marks).filter(([, row]) => row.some((v) => v !== null)).map(([lid, row]) => [lid, r1(row.reduce<number>((s, v) => s + (v ?? 0), 0))]))
    const sheet = db.marks.find((m) => m.id === id)
    if (sheet) { Object.assign(sheet.marks, totals); sheet.updatedAt = now; sheet.enteredBy = user.personId ?? user.id }
    else db.marks.push({ id, tenantId: user.tenantId, assessmentId: a.id, sectionId: b.sectionId, courseId: b.courseId, marks: totals, enteredBy: user.personId ?? user.id, updatedAt: now })
    audit(db, user, `Entered question-wise ${a.name} marks for ${db.sections.find((s) => s.id === b.sectionId)?.name} · ${db.courses.find((c) => c.id === b.courseId)?.name}`, 'Exam')
    persist()
    return { ok: true, learners: Object.keys(totals).length }
  })),

  // ---------------- practice ----------------
  http.get('/api/practice', handle(({ request, url }) => {
    const { db, user } = auth(request)
    const l = learnerFor(db, user, url.searchParams.get('learnerId') ?? user.personId ?? '')
    return db.practice.filter((p) => p.learnerId === l.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 20).map((p) => ({ ...p, course: db.courses.find((c) => c.id === p.courseId)?.name ?? '', questions: p.doneAt ? p.questions : p.questions.map((q) => ({ ...q, answer: -1, explain: '' })) }))
  })),
  http.post('/api/practice', handle(async ({ request }) => {
    const { db, user } = auth(request)
    const b = (await request.json()) as { learnerId: string; courseId: string; topicId: string }
    const l = learnerFor(db, user, b.learnerId)
    const course = db.courses.find((c) => c.id === b.courseId)
    const topic = topicsOf(db, l, b.courseId).find((t) => t.id === b.topicId)
    if (!course || !topic) throw new ApiError(400, 'Choose a subject and topic')
    const open = db.practice.find((p) => p.learnerId === l.id && p.topicId === topic.id && !p.doneAt)
    if (open) return { id: open.id }
    const { questions, mixed } = buildPractice(course.name, topic.name, bandOf(l.level), db.questionBank.filter((q) => q.courseId === course.id), Date.now() % 100000, topic.id)
    if (!questions.length) throw new ApiError(400, `No practice questions are available for ${course.name} yet`)
    const p = { id: `prac-${Date.now().toString(36)}`, tenantId: l.tenantId, learnerId: l.id, courseId: course.id, topicId: topic.id, topicName: topic.name, createdAt: new Date().toISOString(), createdBy: user.name, questions, mixed }
    db.practice.push(p)
    persist()
    return { id: p.id }
  })),
  http.post('/api/practice/:id/submit', handle<{ id: string }>(async ({ request, params }) => {
    const { db, user } = auth(request)
    const p = db.practice.find((x) => x.id === params.id)
    if (!p) throw new ApiError(404, 'Practice set not found')
    learnerFor(db, user, p.learnerId)
    if (p.doneAt) throw new ApiError(400, 'Already submitted')
    const { answers } = (await request.json()) as { answers: number[] }
    if (!Array.isArray(answers) || answers.length !== p.questions.length) throw new ApiError(400, 'Answer every question')
    p.answers = answers; p.score = p.questions.filter((q, i) => q.answer === answers[i]).length; p.doneAt = new Date().toISOString()
    persist()
    return p
  })),

  // ---------------- goals ----------------
  http.get('/api/goals', handle(({ request, url }) => {
    const { db, user } = auth(request)
    const l = learnerFor(db, user, url.searchParams.get('learnerId') ?? user.personId ?? '')
    return db.goals.filter((g) => g.learnerId === l.id && g.status !== 'DROPPED').sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  })),
  http.post('/api/goals', handle(async ({ request }) => {
    const { db, user } = auth(request)
    const b = (await request.json()) as Pick<GrowthGoal, 'learnerId' | 'area' | 'title' | 'measure' | 'due'>
    const l = learnerFor(db, user, b.learnerId)
    if (!b.title?.trim()) throw new ApiError(400, 'Write the goal')
    if (db.goals.filter((g) => g.learnerId === l.id && g.status === 'ACTIVE').length >= 5) throw new ApiError(400, 'Keep it to five active goals at a time')
    const g: GrowthGoal = { id: `goal-${Date.now().toString(36)}`, tenantId: l.tenantId, learnerId: l.id, term: 'Term 2', area: b.area ?? 'ACADEMIC', title: b.title.trim().slice(0, 120), measure: b.measure?.trim().slice(0, 160) ?? '', setBy: user.name, setByRole: user.role, createdAt: new Date().toISOString(), due: b.due, status: 'ACTIVE', checkins: [] }
    db.goals.push(g)
    persist()
    return g
  })),
  http.post('/api/goals/:id/checkin', handle<{ id: string }>(async ({ request, params }) => {
    const { db, user } = auth(request)
    const g = db.goals.find((x) => x.id === params.id)
    if (!g) throw new ApiError(404, 'Goal not found')
    learnerFor(db, user, g.learnerId)
    const b = (await request.json()) as { progress: number; note: string; status?: GrowthGoal['status'] }
    const progress = Math.max(0, Math.min(100, Math.round(Number(b.progress))))
    g.checkins.push({ at: new Date().toISOString(), by: user.name, byRole: user.role, progress, note: (b.note ?? '').trim().slice(0, 200) })
    if (b.status) g.status = b.status
    else if (progress >= 100) g.status = 'DONE'
    persist()
    return g
  })),

  // ---------------- weekly summary ----------------
  http.get('/api/digest/:learnerId', handle<{ learnerId: string }>(({ request, params }) => {
    const { db, user } = auth(request)
    const l = learnerFor(db, user, params.learnerId)
    const since = new Date(Date.now() - 7 * 86400_000)
    const sinceDay = `${since.getFullYear()}-${String(since.getMonth() + 1).padStart(2, '0')}-${String(since.getDate()).padStart(2, '0')}`
    const sheets = db.attendance.filter((s) => s.sectionId === l.sectionId && s.date >= sinceDay && s.marks[l.id])
    const present = sheets.filter((s) => s.marks[l.id] !== 'A').length
    const hw = db.homework.filter((h) => h.sectionId === l.sectionId && h.date >= sinceDay)
    const ins = insights(db, l)
    const en = db.activityEnrolments.filter((e) => e.learnerId === l.id && e.status === 'ENROLLED')
    const sess = db.activitySessions.filter((s) => s.date >= sinceDay && en.some((e) => e.activityId === s.activityId))
    const praise = [...db.houseAwards.filter((a) => a.learnerId === l.id && a.at >= since.toISOString()).map((a) => a.reason), ...db.activityAssessments.filter((a) => a.learnerId === l.id && a.talent).map((a) => a.talent!)].slice(0, 2)
    const latest = ins.subjects.map((s) => ({ subject: s.name, last: s.series.at(-1) })).filter((x) => x.last && x.last.date >= sinceDay)
    return {
      week: `${sinceDay} to today`, learner: `${l.firstName} ${l.lastName}`,
      attendance: { present, days: sheets.length },
      homework: { set: hw.length, signed: hw.filter((h) => h.acks.some((a) => a.learnerId === l.id)).length, subjects: [...new Set(hw.map((h) => db.courses.find((c) => c.id === h.courseId)?.name ?? ''))] },
      tests: latest.map((x) => ({ subject: x.subject, name: x.last!.name, pct: x.last!.pct })),
      focus: (() => { const rv = reviewFor(db, l); return !isFamily(user) || rv.visible ? applyReview(ins.focus, rv.review).slice(0, 2).map((f) => ({ subject: f.subject, topic: f.topic, tip: f.tips[0] })) : [] })(),
      activities: en.map((e) => { const a = db.activities.find((x) => x.id === e.activityId)!; const s = sess.filter((x) => x.activityId === a.id); return { name: a.name, attended: s.filter((x) => x.present.includes(l.id)).length, sessions: s.length } }),
      praise, warnings: !isFamily(user) || reviewFor(db, l).visible ? ins.warnings.slice(0, 2).map((w) => w.text) : [],
    }
  })),

  /** Sends each family in a class this week’s summary by WhatsApp or SMS (simulated, logged under Message delivery). */
  http.post('/api/digest/send', handle(async ({ request }) => {
    const { db, user } = auth(request)
    requireRole(user, 'INST_ADMIN', 'FACULTY')
    const { sectionId, channel } = (await request.json()) as { sectionId: string; channel: 'WHATSAPP' | 'SMS' }
    const sec = db.sections.find((s) => s.id === sectionId && s.tenantId === user.tenantId)
    if (!sec) throw new ApiError(404, 'Class not found')
    if (user.role === 'FACULTY' && sec.classTeacherId !== user.personId) throw new ApiError(403, 'Only the class teacher sends the weekly summary')
    const at = new Date().toISOString()
    let n = 0
    for (const l of db.learners.filter((x) => x.sectionId === sectionId && x.status === 'ACTIVE')) {
      const g = l.guardians[0]; if (!g?.phone) continue
      db.deliveries.push({ id: `digest-${sectionId}-${l.id}-${at.slice(0, 10)}`, tenantId: user.tenantId, announcementId: `digest-${at.slice(0, 10)}`, recipient: `${g.name} (parent of ${l.firstName})`, to: g.phone, channel: channel === 'SMS' ? 'SMS' : 'WHATSAPP', template: 'weekly_summary', status: 'DELIVERED', at, attempts: 1 })
      n++
    }
    audit(db, user, `Sent the weekly summary to ${n} families in ${sec.name}`, 'Communication')
    persist()
    return { sent: n }
  })),

  // ---------------- teacher review of what families see ----------------
  http.get('/api/insight-review', handle(({ request, url }) => {
    const { db, user } = auth(request)
    requireRole(user, 'INST_ADMIN', 'FACULTY')
    const sectionId = url.searchParams.get('sectionId') ?? ''
    const sec = db.sections.find((x) => x.id === sectionId && x.tenantId === user.tenantId)
    if (!sec) throw new ApiError(404, 'Class not found')
    const roster = db.learners.filter((x) => x.sectionId === sectionId && x.status === 'ACTIVE').sort((a, b) => a.rollNo - b.rollNo)
    return { required: !!db.tenants.find((t) => t.id === user.tenantId)?.insightReview, canApprove: user.role === 'INST_ADMIN' || sec.classTeacherId === user.personId,
      learners: roster.map((l) => { const r = db.insightReviews.find((x) => x.learnerId === l.id); return { id: l.id, name: `${l.firstName} ${l.lastName}`, rollNo: l.rollNo, approvedAt: r?.approvedAt ?? null, by: r?.by ?? null, edited: !!r && (r.hidden.length > 0 || Object.keys(r.tips).length > 0 || !!r.note) } }) }
  })),
  http.put('/api/insight-review/:learnerId', handle<{ learnerId: string }>(async ({ request, params }) => {
    const { db, user } = auth(request)
    requireRole(user, 'INST_ADMIN', 'FACULTY')
    const l = learnerFor(db, user, params.learnerId)
    const b = (await request.json()) as { hidden?: string[]; tips?: Record<string, string>; note?: string; approve?: boolean }
    let r = db.insightReviews.find((x) => x.learnerId === l.id)
    if (!r) { r = { learnerId: l.id, tenantId: l.tenantId, approvedAt: null, by: user.name, hidden: [], tips: {}, note: '' }; db.insightReviews.push(r) }
    if (b.hidden) r.hidden = b.hidden.slice(0, 20)
    if (b.tips) r.tips = Object.fromEntries(Object.entries(b.tips).filter(([, v]) => v?.trim()).map(([k, v]) => [k, v.trim().slice(0, 240)]))
    if (b.note !== undefined) r.note = b.note.trim().slice(0, 400)
    if (b.approve) { r.approvedAt = new Date().toISOString(); r.by = user.name }
    persist()
    return r
  })),
  http.post('/api/insight-review/approve-all', handle(async ({ request }) => {
    const { db, user } = auth(request)
    requireRole(user, 'INST_ADMIN', 'FACULTY')
    const { sectionId } = (await request.json()) as { sectionId: string }
    const sec = db.sections.find((x) => x.id === sectionId && x.tenantId === user.tenantId)
    if (!sec || !(user.role === 'INST_ADMIN' || sec.classTeacherId === user.personId)) throw new ApiError(403, 'Only the class teacher approves for the class')
    const at = new Date().toISOString(); let n = 0
    for (const l of db.learners.filter((x) => x.sectionId === sectionId && x.status === 'ACTIVE')) {
      let r = db.insightReviews.find((x) => x.learnerId === l.id)
      if (!r) { r = { learnerId: l.id, tenantId: l.tenantId, approvedAt: null, by: user.name, hidden: [], tips: {}, note: '' }; db.insightReviews.push(r) }
      if (!r.approvedAt) { r.approvedAt = at; r.by = user.name; n++ }
    }
    audit(db, user, `Approved growth insights for ${n} learners in ${sec.name}`, 'Exam')
    persist()
    return { approved: n }
  })),

  // ---------------- school topic lists (syllabus) ----------------
  http.get('/api/topics', handle(({ request, url }) => {
    const { db, user } = auth(request)
    requireRole(user, 'INST_ADMIN', 'FACULTY')
    const taught = sectionsTaughtBy(db, user.personId)
    const courseIds = [...new Set(db.slots.filter((x) => x.tenantId === user.tenantId && (user.role === 'INST_ADMIN' || taught.has(`${x.sectionId}|${x.courseId}`))).map((x) => x.courseId))]
    const options = courseIds.map((id) => { const c = db.courses.find((x) => x.id === id)!; const p = db.programs.find((x) => x.id === c.programId); return { courseId: id, course: c.name, program: p?.name ?? '', level: p?.level ?? 'PRIMARY' } })
      .filter((o) => !['ARTS', 'PE'].includes(subjectKey(o.course))).sort((a, b) => a.program.localeCompare(b.program, undefined, { numeric: true }) || a.course.localeCompare(b.course))
    const pick = options.find((o) => o.courseId === url.searchParams.get('courseId')) ?? options[0]
    if (!pick) return { options: [], pick: null, topics: [], source: 'default', syllabus: [], usage: {} }
    const sample = db.learners.find((l) => l.programId === db.courses.find((c) => c.id === pick.courseId)?.programId) ?? db.learners.find((l) => l.tenantId === user.tenantId)!
    const own = db.topicSets.find((x) => x.courseId === pick.courseId)
    const topics = topicsOf(db, sample, pick.courseId)
    // how many tagged questions use each topic, so the editor can warn before deleting one
    const usage: Record<string, number> = {}
    db.questionMarks.filter((q) => q.courseId === pick.courseId).forEach((q) => q.questions.forEach((x) => { usage[x.topicId] = (usage[x.topicId] ?? 0) + 1 }))
    db.practice.filter((p) => p.courseId === pick.courseId).forEach((p) => { usage[p.topicId] = (usage[p.topicId] ?? 0) + 1 })
    return { options, pick, topics: topics.map((t) => ({ id: t.id, name: t.name })), source: own ? 'school' : 'default', updatedBy: own?.updatedBy ?? null, updatedAt: own?.updatedAt ?? null, syllabus: db.syllabus.filter((u) => u.courseId === pick.courseId).sort((a, b) => a.no - b.no).map((u) => ({ title: u.title, topics: u.topics })), usage }
  })),
  http.put('/api/topics/:courseId', handle<{ courseId: string }>(async ({ request, params }) => {
    const { db, user } = auth(request)
    requireRole(user, 'INST_ADMIN', 'FACULTY')
    const c = db.courses.find((x) => x.id === params.courseId && x.tenantId === user.tenantId)
    if (!c) throw new ApiError(404, 'Course not found')
    if (user.role === 'FACULTY' && ![...sectionsTaughtBy(db, user.personId)].some((k) => k.endsWith(`|${c.id}`))) throw new ApiError(403, 'You do not teach this subject')
    const { topics } = (await request.json()) as { topics: { id?: string; name: string }[] }
    const clean = topics.map((t) => ({ id: t.id, name: t.name.trim().slice(0, 80) })).filter((t) => t.name)
    if (clean.length < 2) throw new ApiError(400, 'Add at least two topics')
    if (clean.length > 40) throw new ApiError(400, 'Keep it to 40 topics or fewer')
    if (new Set(clean.map((t) => t.name.toLowerCase())).size !== clean.length) throw new ApiError(400, 'Two topics have the same name')
    const slug = (x: string) => x.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
    const used = new Set<string>()
    const list = clean.map((t, i) => { let id = t.id && t.id.startsWith(`${c.id}:`) ? t.id : `${c.id}:${slug(t.name) || `t${i}`}`; while (used.has(id)) id += '-2'; used.add(id); return { id, name: t.name } })
    db.topicSets = db.topicSets.filter((x) => x.courseId !== c.id)
    db.topicSets.push({ courseId: c.id, tenantId: user.tenantId, topics: list, updatedBy: user.name, updatedAt: new Date().toISOString() })
    audit(db, user, `Updated the topic list for ${c.name} (${list.length} topics)`, 'Academics')
    persist()
    return { ok: true, topics: list }
  })),
  http.delete('/api/topics/:courseId', handle<{ courseId: string }>(({ request, params }) => {
    const { db, user } = auth(request)
    requireRole(user, 'INST_ADMIN')
    db.topicSets = db.topicSets.filter((x) => !(x.courseId === params.courseId && x.tenantId === user.tenantId))
    persist()
    return { ok: true }
  })),

  // ---------------- question bank by topic ----------------
  http.get('/api/question-bank', handle(({ request, url }) => {
    const { db, user } = auth(request)
    requireRole(user, 'INST_ADMIN', 'FACULTY')
    const courseId = url.searchParams.get('courseId') ?? ''
    const c = db.courses.find((x) => x.id === courseId && x.tenantId === user.tenantId)
    if (!c) throw new ApiError(404, 'Subject not found')
    const sample = db.learners.find((l) => l.programId === c.programId) ?? db.learners.find((l) => l.tenantId === user.tenantId)!
    const topics = topicsOf(db, sample, c.id)
    const qs = db.questionBank.filter((q) => q.courseId === c.id && q.type === 'MCQ')
    return { topics: topics.map((t) => ({ id: t.id, name: t.name, count: qs.filter((q) => q.topicId === t.id).length })), untagged: qs.filter((q) => !q.topicId || !topics.some((t) => t.id === q.topicId)).length,
      questions: qs.sort((a, b) => (a.topicId ?? '').localeCompare(b.topicId ?? '')).map((q) => ({ id: q.id, topicId: q.topicId ?? null, text: q.text, options: q.options ?? [], answer: q.answer, explain: q.scheme, difficulty: q.difficulty, addedBy: q.addedBy ?? 'Question bank' })) }
  })),
  http.post('/api/question-bank', handle(async ({ request }) => {
    const { db, user } = auth(request)
    requireRole(user, 'INST_ADMIN', 'FACULTY')
    const b = (await request.json()) as { courseId: string; items: { topicId: string; text: string; options: string[]; answer: number; explain?: string; difficulty?: 'EASY' | 'MEDIUM' | 'HARD' }[] }
    const c = db.courses.find((x) => x.id === b.courseId && x.tenantId === user.tenantId)
    if (!c) throw new ApiError(404, 'Subject not found')
    if (user.role === 'FACULTY' && ![...sectionsTaughtBy(db, user.personId)].some((k) => k.endsWith(`|${c.id}`))) throw new ApiError(403, 'You do not teach this subject')
    const sample = db.learners.find((l) => l.programId === c.programId) ?? db.learners.find((l) => l.tenantId === user.tenantId)!
    const topicIds = new Set(topicsOf(db, sample, c.id).map((t) => t.id))
    const results: { row: number; ok: boolean; message: string }[] = []
    b.items.slice(0, 500).forEach((it, i) => {
      const opts = (it.options ?? []).map((o) => String(o ?? '').trim()).filter(Boolean)
      const err = !it.text?.trim() ? 'question text is missing' : opts.length < 2 ? 'needs at least two options' : !(it.answer >= 0 && it.answer < opts.length) ? 'the correct answer is not one of the options' : !topicIds.has(it.topicId) ? 'topic not found for this subject' : new Set(opts).size !== opts.length ? 'two options are the same' : null
      if (err) { results.push({ row: i + 1, ok: false, message: err }); return }
      db.questionBank.push({ id: `qb-${c.id}-u${Date.now().toString(36)}${i}`, tenantId: user.tenantId, courseId: c.id, unit: '', topicId: it.topicId, addedBy: user.name, type: 'MCQ', marks: 1, bloom: 'UNDERSTAND', difficulty: it.difficulty ?? 'MEDIUM', text: it.text.trim().slice(0, 500), options: opts, answer: opts[it.answer], scheme: it.explain?.trim() || `The answer is ${opts[it.answer]}.` })
      results.push({ row: i + 1, ok: true, message: it.text.trim().slice(0, 60) })
    })
    const added = results.filter((r) => r.ok).length
    if (added) { audit(db, user, `Added ${added} question(s) to the ${c.name} question bank`, 'Exam'); persist() }
    return { added, failed: results.length - added, results }
  })),
  http.patch('/api/question-bank/:id', handle<{ id: string }>(async ({ request, params }) => {
    const { db, user } = auth(request)
    requireRole(user, 'INST_ADMIN', 'FACULTY')
    const q = db.questionBank.find((x) => x.id === params.id && x.tenantId === user.tenantId)
    if (!q) throw new ApiError(404, 'Question not found')
    const b = (await request.json()) as { topicId?: string | null }
    if ('topicId' in b) q.topicId = b.topicId ?? undefined
    persist()
    return { ok: true }
  })),
  http.delete('/api/question-bank/:id', handle<{ id: string }>(({ request, params }) => {
    const { db, user } = auth(request)
    requireRole(user, 'INST_ADMIN', 'FACULTY')
    const q = db.questionBank.find((x) => x.id === params.id && x.tenantId === user.tenantId)
    if (!q) throw new ApiError(404, 'Question not found')
    db.questionBank = db.questionBank.filter((x) => x.id !== q.id)
    persist()
    return { ok: true }
  })),
]
