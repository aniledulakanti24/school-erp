// Extracurricular activities: catalogue, enrolment with waitlist, coach attendance and skill assessments, competitions.
import { http } from 'msw'
import { persist } from './db'
import { ApiError, audit, auth, canSeeLearner, handle, requireRole } from './handlers'
import type { Db } from './seed'
import type { Activity, ActivityLevel, Competition, User } from '@/types'

const nameOf = (db: Db, id: string) => { const l = db.learners.find((x) => x.id === id); return l ? `${l.firstName} ${l.lastName}` : '' }
const secOf = (db: Db, id: string) => db.sections.find((s) => s.id === db.learners.find((l) => l.id === id)?.sectionId)?.name ?? ''
const isCoach = (user: User, a: Activity) => user.role === 'INST_ADMIN' || (user.role === 'FACULTY' && a.coachId === user.personId)
const day = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
function myKids(user: User) {
  if (user.role === 'GUARDIAN') return user.learnerIds ?? []
  if (user.role === 'STUDENT' && user.personId) return [user.personId]
  return []
}
/** Bills a paid activity: one invoice per child per activity, due in 14 days; nothing for free activities. */
function billActivity(db: Db, a: Activity, learnerId: string) {
  if (!a.fee) return null
  const id = `${a.id}-fee-${learnerId}`
  if (db.invoices.some((i) => i.id === id)) return db.invoices.find((i) => i.id === id)!
  const t = db.tenants.find((x) => x.id === a.tenantId)!
  const n = db.invoices.filter((i) => i.tenantId === t.id).length + 1
  const due = new Date(Date.now() + 14 * 86400_000)
  const inv = { id, tenantId: t.id, number: `${t.shortName}-ACT-${new Date().getFullYear()}-${String(n).padStart(5, '0')}`, learnerId, structureId: 'activity', title: `Activity fee — ${a.name}`, items: [{ head: `${a.name} (this term)`, amount: a.fee }], discount: 0, lateFee: 0, dueDate: day(due), issuedOn: day(), payments: [] }
  db.invoices.push(inv)
  return inv
}
/** Leaving before paying cancels the unpaid activity invoice (as a full concession, so the record stays). */
function unbillActivity(db: Db, a: Activity, learnerId: string) {
  const inv = db.invoices.find((i) => i.id === `${a.id}-fee-${learnerId}`)
  if (inv && !inv.payments.length) { inv.discount = inv.items.reduce((s, x) => s + x.amount, 0); inv.discountReason = 'Left the activity before paying' }
}
const attendanceOf = (db: Db, activityId: string, learnerId: string) => {
  const s = db.activitySessions.filter((x) => x.activityId === activityId)
  return { present: s.filter((x) => x.present.includes(learnerId)).length, total: s.length }
}

export const activityHandlers = [
  http.get('/api/activities', handle(({ request }) => {
    const { db, user } = auth(request)
    const kids = myKids(user)
    return db.activities.filter((a) => a.tenantId === user.tenantId).map((a) => {
      const en = db.activityEnrolments.filter((e) => e.activityId === a.id)
      return { ...a, enrolled: en.filter((e) => e.status === 'ENROLLED').length, waitlist: en.filter((e) => e.status === 'WAITLIST').length, coach: user.role === 'FACULTY' && a.coachId === user.personId,
        mine: Object.fromEntries(en.filter((e) => kids.includes(e.learnerId) && e.status !== 'LEFT').map((e) => [e.learnerId, e.status])) }
    })
  })),

  http.get('/api/activities/:id', handle<{ id: string }>(({ request, params }) => {
    const { db, user } = auth(request)
    const a = db.activities.find((x) => x.id === params.id && x.tenantId === user.tenantId)
    if (!a) throw new ApiError(404, 'Activity not found')
    const staff = isCoach(user, a)
    const sessions = db.activitySessions.filter((s) => s.activityId === a.id).sort((x, y) => y.date.localeCompare(x.date))
    const roster = staff ? db.activityEnrolments.filter((e) => e.activityId === a.id && e.status !== 'LEFT').map((e) => {
      const as = db.activityAssessments.filter((x) => x.activityId === a.id && x.learnerId === e.learnerId).at(-1)
      return { learnerId: e.learnerId, name: nameOf(db, e.learnerId), section: secOf(db, e.learnerId), status: e.status, level: e.level, attendance: attendanceOf(db, a.id, e.learnerId), assessment: as ?? null }
    }).sort((x, y) => Number(x.status === 'WAITLIST') - Number(y.status === 'WAITLIST') || x.name.localeCompare(y.name)) : []
    return { activity: a, canManage: staff, roster, sessions: staff ? sessions.slice(0, 12) : [], competitions: db.competitions.filter((c) => c.activityId === a.id).map((c) => ({ ...c, results: c.results.map((r) => ({ ...r, name: nameOf(db, r.learnerId) })) })) }
  })),

  http.post('/api/activities', handle(async ({ request }) => {
    const { db, user } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const b = (await request.json()) as Partial<Activity>
    if (!b.name?.trim() || !b.coachId) throw new ApiError(400, 'Name and coach are required')
    const coach = db.staff.find((s) => s.id === b.coachId && s.tenantId === user.tenantId)
    if (!coach) throw new ApiError(400, 'Choose a coach from staff')
    const a: Activity = { id: `${user.tenantId}-act-${Date.now().toString(36)}`, tenantId: user.tenantId, name: b.name.trim(), category: b.category ?? 'CLUB', coachId: coach.id, coachName: coach.name, days: b.days?.length ? b.days : [3], time: b.time || '15:00–16:00', venue: b.venue || 'School', capacity: Math.max(1, Number(b.capacity) || 25), fee: Math.max(0, Number(b.fee) || 0), grades: b.grades || 'All', description: b.description ?? '', skills: b.skills?.length ? b.skills.slice(0, 5) : ['Skill', 'Effort', 'Teamwork', 'Progress'] }
    db.activities.push(a)
    audit(db, user, `Created activity ${a.name}`, 'Activities')
    persist()
    return a
  })),

  http.post('/api/activities/:id/enrol', handle<{ id: string }>(async ({ request, params }) => {
    const { db, user } = auth(request)
    const a = db.activities.find((x) => x.id === params.id && x.tenantId === user.tenantId)
    if (!a) throw new ApiError(404, 'Activity not found')
    const { learnerId } = (await request.json()) as { learnerId: string }
    const l = db.learners.find((x) => x.id === learnerId)
    if (!l || !canSeeLearner(db, user, l) || user.role === 'FACULTY') throw new ApiError(403, 'You cannot enrol this learner')
    const current = db.activityEnrolments.find((e) => e.activityId === a.id && e.learnerId === l.id && e.status !== 'LEFT')
    if (current) return { status: current.status }
    if (db.activityEnrolments.filter((e) => e.learnerId === l.id && e.status === 'ENROLLED').length >= 3) throw new ApiError(400, 'A learner can join up to three activities — leave one first')
    const clash = db.activityEnrolments.filter((e) => e.learnerId === l.id && e.status === 'ENROLLED').map((e) => db.activities.find((x) => x.id === e.activityId)!).find((x) => x && x.time === a.time && x.days.some((d) => a.days.includes(d)))
    if (clash) throw new ApiError(409, `Clashes with ${clash.name} at the same time`)
    const full = db.activityEnrolments.filter((e) => e.activityId === a.id && e.status === 'ENROLLED').length >= a.capacity
    const status = full ? 'WAITLIST' : 'ENROLLED'
    db.activityEnrolments = db.activityEnrolments.filter((e) => !(e.activityId === a.id && e.learnerId === l.id))
    db.activityEnrolments.push({ id: `${a.id}-${l.id}`, tenantId: user.tenantId, activityId: a.id, learnerId: l.id, status, level: 'BEGINNER', joinedOn: day(), consentBy: user.role === 'GUARDIAN' ? user.name : undefined })
    const inv = status === 'ENROLLED' ? billActivity(db, a, l.id) : null
    audit(db, user, `${status === 'WAITLIST' ? 'Wait-listed' : 'Enrolled'} ${l.firstName} in ${a.name}${inv ? ` · invoice ${inv.number}` : ''}`, 'Activities')
    persist()
    return { status, fee: a.fee, invoice: inv?.number ?? null }
  })),

  http.post('/api/activities/:id/leave', handle<{ id: string }>(async ({ request, params }) => {
    const { db, user } = auth(request)
    const a = db.activities.find((x) => x.id === params.id && x.tenantId === user.tenantId)
    if (!a) throw new ApiError(404, 'Activity not found')
    const { learnerId } = (await request.json()) as { learnerId: string }
    const l = db.learners.find((x) => x.id === learnerId)
    if (!l || !(canSeeLearner(db, user, l) && user.role !== 'FACULTY' || isCoach(user, a))) throw new ApiError(403, 'Not allowed')
    const e = db.activityEnrolments.find((x) => x.activityId === a.id && x.learnerId === l.id && x.status !== 'LEFT')
    if (!e) throw new ApiError(404, 'Not enrolled')
    const wasIn = e.status === 'ENROLLED'
    e.status = 'LEFT'
    unbillActivity(db, a, l.id)
    let promoted: string | null = null
    if (wasIn) { const next = db.activityEnrolments.filter((x) => x.activityId === a.id && x.status === 'WAITLIST').sort((x, y) => x.joinedOn.localeCompare(y.joinedOn))[0]; if (next) { next.status = 'ENROLLED'; promoted = nameOf(db, next.learnerId); billActivity(db, a, next.learnerId) } }
    persist()
    return { ok: true, promoted }
  })),

  http.put('/api/activities/:id/attendance', handle<{ id: string }>(async ({ request, params }) => {
    const { db, user } = auth(request)
    const a = db.activities.find((x) => x.id === params.id && x.tenantId === user.tenantId)
    if (!a || !isCoach(user, a)) throw new ApiError(403, 'Only the coach can mark attendance')
    const { date, present, note } = (await request.json()) as { date: string; present: string[]; note?: string }
    if (date > day()) throw new ApiError(400, 'Cannot mark a future session')
    const id = `${a.id}-${date}`
    db.activitySessions = db.activitySessions.filter((s) => s.id !== id)
    db.activitySessions.push({ id, tenantId: user.tenantId, activityId: a.id, date, present, note })
    persist()
    return { ok: true, present: present.length }
  })),

  http.put('/api/activities/:id/assess', handle<{ id: string }>(async ({ request, params }) => {
    const { db, user } = auth(request)
    const a = db.activities.find((x) => x.id === params.id && x.tenantId === user.tenantId)
    if (!a || !isCoach(user, a)) throw new ApiError(403, 'Only the coach can assess')
    const b = (await request.json()) as { learnerId: string; level: ActivityLevel; scores: Record<string, number>; note: string; talent?: string }
    const e = db.activityEnrolments.find((x) => x.activityId === a.id && x.learnerId === b.learnerId && x.status === 'ENROLLED')
    if (!e) throw new ApiError(404, 'Not enrolled')
    for (const v of Object.values(b.scores)) if (!(v >= 1 && v <= 4)) throw new ApiError(400, 'Each skill is rated 1 to 4')
    e.level = b.level
    const term = new Date().getMonth() >= 9 || new Date().getMonth() <= 2 ? 'Term 2' : 'Term 1'
    db.activityAssessments = db.activityAssessments.filter((x) => !(x.activityId === a.id && x.learnerId === b.learnerId && x.term === term))
    db.activityAssessments.push({ id: `${a.id}-${b.learnerId}-${term}`, tenantId: user.tenantId, activityId: a.id, learnerId: b.learnerId, term, level: b.level, scores: b.scores, note: b.note?.trim().slice(0, 240) ?? '', talent: b.talent?.trim() || undefined, by: user.name, at: new Date().toISOString() })
    persist()
    return { ok: true }
  })),

  /** Everything about one child’s activities, for the Growth page and the parent app. */
  http.get('/api/activities/learner/:id', handle<{ id: string }>(({ request, params }) => {
    const { db, user } = auth(request)
    const l = db.learners.find((x) => x.id === params.id)
    if (!l || !canSeeLearner(db, user, l)) throw new ApiError(404, 'Learner not found')
    const enrolments = db.activityEnrolments.filter((e) => e.learnerId === l.id && e.status !== 'LEFT').map((e) => {
      const a = db.activities.find((x) => x.id === e.activityId)!
      const as = db.activityAssessments.filter((x) => x.activityId === a.id && x.learnerId === l.id).sort((x, y) => x.at.localeCompare(y.at))
      return { activity: { id: a.id, name: a.name, category: a.category, coachName: a.coachName, days: a.days, time: a.time, venue: a.venue, skills: a.skills }, status: e.status, level: e.level, joinedOn: e.joinedOn, attendance: attendanceOf(db, a.id, l.id), assessments: as }
    })
    const results = db.competitions.flatMap((c) => c.results.filter((r) => r.learnerId === l.id).map((r) => ({ competitionId: c.id, name: c.name, level: c.level, date: c.date, category: c.category, position: r.position, award: r.award }))).sort((a, b) => b.date.localeCompare(a.date))
    return { enrolments, results, house: l.house ?? null, housePoints: db.houseAwards.filter((x) => x.learnerId === l.id).reduce((s, x) => s + x.points, 0) }
  })),

  http.get('/api/competitions', handle(({ request }) => {
    const { db, user } = auth(request)
    const kids = new Set(myKids(user))
    return db.competitions.filter((c) => c.tenantId === user.tenantId).sort((a, b) => b.date.localeCompare(a.date)).map((c) => ({ ...c, activity: db.activities.find((a) => a.id === c.activityId)?.name ?? '', results: c.results.filter((r) => user.role === 'INST_ADMIN' || user.role === 'FACULTY' || r.position || kids.has(r.learnerId)).map((r) => ({ ...r, name: nameOf(db, r.learnerId), section: secOf(db, r.learnerId) })) }))
  })),

  http.post('/api/competitions', handle(async ({ request }) => {
    const { db, user } = auth(request)
    requireRole(user, 'INST_ADMIN', 'FACULTY')
    const b = (await request.json()) as Partial<Competition>
    if (!b.name?.trim() || !b.date) throw new ApiError(400, 'Name and date are required')
    const a = b.activityId ? db.activities.find((x) => x.id === b.activityId) : undefined
    if (user.role === 'FACULTY' && (!a || a.coachId !== user.personId)) throw new ApiError(403, 'Coaches add competitions for their own activity')
    const c: Competition = { id: `${user.tenantId}-comp-${Date.now().toString(36)}`, tenantId: user.tenantId, name: b.name.trim(), activityId: a?.id, category: a?.category ?? b.category ?? 'CLUB', level: b.level ?? 'INTER_SCHOOL', date: b.date, venue: b.venue ?? '', results: [] }
    db.competitions.push(c)
    persist()
    return c
  })),

  http.put('/api/competitions/:id/results', handle<{ id: string }>(async ({ request, params }) => {
    const { db, user } = auth(request)
    requireRole(user, 'INST_ADMIN', 'FACULTY')
    const c = db.competitions.find((x) => x.id === params.id && x.tenantId === user.tenantId)
    if (!c) throw new ApiError(404, 'Competition not found')
    const a = db.activities.find((x) => x.id === c.activityId)
    if (user.role === 'FACULTY' && (!a || a.coachId !== user.personId)) throw new ApiError(403, 'Only the coach can record results')
    const { results } = (await request.json()) as { results: Competition['results'] }
    c.results = results.filter((r) => db.learners.some((l) => l.id === r.learnerId && l.tenantId === user.tenantId))
    // podium finishes earn house points
    for (const r of c.results.filter((x) => x.position)) {
      const l = db.learners.find((x) => x.id === r.learnerId)!
      const id = `hp-${c.id}-${r.learnerId}`
      if (l.house && !db.houseAwards.some((h) => h.id === id)) db.houseAwards.push({ id, tenantId: user.tenantId, learnerId: l.id, house: l.house, points: r.position === 1 ? 10 : r.position === 2 ? 7 : 5, reason: `${r.award} — ${c.name}`, by: user.name, at: new Date().toISOString() })
    }
    audit(db, user, `Recorded results for ${c.name}`, 'Activities')
    persist()
    return c
  })),
]
