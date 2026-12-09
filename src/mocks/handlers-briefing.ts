// Role-aware briefing for the dashboards: KPIs with sparkline and change vs the previous period,
// "needs attention", a ranked "what to do first", and (for admins) a getting-started checklist.
import { http } from 'msw'
import type { Db } from './seed'
import { auth, byTenant, handle } from './handlers'
import { invoiceView } from './handlers-phase2'
import type { Tenant, User } from '@/types'

type Kpi = { id: string; label: string; value: string; raw: number | null; delta: { text: string; good: boolean | null } | null; spark: (number | null)[]; to?: string; tone?: 'brand' | 'success' | 'warning' | 'danger' | 'info' }
type Attention = { id: string; label: string; count: number; to: string; tone: 'danger' | 'warning' | 'info' }
type Action = { id: string; title: string; why: string; to: string; score: number }

const day = (d: Date) => d.toISOString().slice(0, 10)
const shift = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return day(d) }
const pctOf = (sheets: Db['attendance'], ids?: Set<string>) => { let p = 0; let n = 0; sheets.forEach((s) => Object.entries(s.marks).forEach(([lid, m]) => { if (ids && !ids.has(lid)) return; n++; if (m !== 'A') p++ })); return n ? (p / n) * 100 : null }
const buckets = <T,>(items: T[], date: (x: T) => string, days: number, n: number, value: (xs: T[]) => number | null) => Array.from({ length: n }, (_, i) => { const from = shift(-days + Math.floor((i * days) / n)); const to = shift(-days + Math.floor(((i + 1) * days) / n)); return value(items.filter((x) => { const d = date(x); return d >= from && d < to })) })
const change = (cur: number | null, prev: number | null, unit: '%' | 'pts', higherIsGood: boolean) => {
  if (cur === null || prev === null) return null
  if (unit === 'pts') { const d = Math.round((cur - prev) * 10) / 10; return { text: `${d >= 0 ? '+' : ''}${d} pts`, good: d === 0 ? null : (d > 0) === higherIsGood } }
  if (!prev) return cur ? { text: 'new', good: higherIsGood } : null
  const d = Math.round(((cur - prev) / prev) * 100)
  return { text: `${d >= 0 ? '+' : ''}${d}%`, good: d === 0 ? null : (d > 0) === higherIsGood }
}

function admin(db: Db, t: Tenant, days: number) {
  const today = shift(0); const from = shift(-days); const prevFrom = shift(-2 * days)
  const sheets = byTenant(db.attendance, t.id)
  const attCur = pctOf(sheets.filter((s) => s.date >= from)); const attPrev = pctOf(sheets.filter((s) => s.date >= prevFrom && s.date < from))
  const pays = byTenant(db.invoices, t.id).flatMap((i) => i.payments.map((p) => ({ ...p, d: p.at.slice(0, 10) })))
  const sum = (xs: typeof pays) => xs.reduce((a, p) => a + p.amount, 0)
  const feeCur = sum(pays.filter((p) => p.d >= from)); const feePrev = sum(pays.filter((p) => p.d >= prevFrom && p.d < from))
  const apps = byTenant(db.applications, t.id)
  const appCur = apps.filter((a) => a.createdAt.slice(0, 10) >= from).length; const appPrev = apps.filter((a) => a.createdAt.slice(0, 10) >= prevFrom && a.createdAt.slice(0, 10) < from).length
  const invs = byTenant(db.invoices, t.id).map((i) => invoiceView(db, i))
  const overdue = invs.filter((i) => i.status === 'OVERDUE')
  const outstanding = invs.reduce((a, i) => a + i.balance, 0)
  const learners = byTenant(db.learners, t.id).filter((l) => l.status === 'ACTIVE')
  const sections = byTenant(db.sections, t.id).filter((s) => learners.some((l) => l.sectionId === s.id))
  const unmarked = sections.filter((s) => !sheets.some((a) => a.sectionId === s.id && a.date === today))
  const sg = byTenant(db.safeguarding, t.id).filter((c) => c.status !== 'CLOSED')
  const pocsoDue = sg.filter((c) => c.pocso && !c.reportedToAuthorityAt)
  const griev = byTenant(db.grievances, t.id).filter((g) => g.status !== 'RESOLVED')
  const grievLate = griev.filter((g) => g.dueBy < new Date().toISOString())
  const leave = byTenant(db.leaveRequests, t.id).filter((r) => r.status === 'PENDING')
  const gate = byTenant(db.gatePasses, t.id).filter((g) => g.status === 'REQUESTED')
  const ieps = byTenant(db.ieps, t.id).filter((i) => i.reviewDue < today)
  const money = (n: number) => t.currency === 'INR'
    ? (n >= 1e7 ? `₹${(n / 1e7).toFixed(2)} Cr` : n >= 1e5 ? `₹${(n / 1e5).toFixed(1)} L` : `₹${Math.round(n).toLocaleString('en-IN')}`)
    : new Intl.NumberFormat('en', { style: 'currency', currency: t.currency, notation: 'compact', maximumFractionDigits: 1 }).format(n)
  const kpis: Kpi[] = [
    { id: 'att', label: 'Attendance', value: attCur === null ? '—' : `${attCur.toFixed(1)}%`, raw: attCur, delta: change(attCur, attPrev, 'pts', true), spark: buckets(sheets, (s) => s.date, days, 12, (xs) => pctOf(xs)), to: '/attendance', tone: 'success' },
    { id: 'fees', label: 'Fees collected', value: money(feeCur), raw: feeCur, delta: change(feeCur, feePrev, '%', true), spark: buckets(pays, (p) => p.d, days, 12, (xs) => sum(xs)), to: '/fees', tone: 'brand' },
    { id: 'apps', label: 'New applications', value: String(appCur), raw: appCur, delta: change(appCur, appPrev, '%', true), spark: buckets(apps, (a) => a.createdAt.slice(0, 10), days, 12, (xs) => xs.length), to: '/admissions', tone: 'info' },
    { id: 'due', label: 'Fees outstanding', value: money(outstanding), raw: outstanding, delta: null, spark: [], to: '/fees/insights', tone: 'warning' },
  ]
  const attention: Attention[] = [
    { id: 'pocso', label: 'POCSO cases to report to police', count: pocsoDue.length, to: '/wellbeing', tone: 'danger' as const },
    { id: 'grievLate', label: 'Grievances past their due date', count: grievLate.length, to: '/grievances', tone: 'danger' as const },
    { id: 'unmarked', label: 'Registers not marked today', count: unmarked.length, to: '/attendance', tone: 'warning' as const },
    { id: 'overdue', label: 'Overdue invoices', count: overdue.length, to: '/fees', tone: 'warning' as const },
    { id: 'leave', label: 'Leave requests waiting', count: leave.length, to: '/hr', tone: 'info' as const },
    { id: 'gate', label: 'Gate passes to approve', count: gate.length, to: '/front-office', tone: 'info' as const },
    { id: 'iep', label: 'Support-plan reviews overdue', count: ieps.length, to: '/inclusion', tone: 'info' as const },
  ].filter((x) => x.count > 0)
  const actions: Action[] = [
    ...pocsoDue.map((c) => ({ id: c.id, title: `Report ${c.ref} to the police / SJPU`, why: 'POCSO requires reporting without delay', to: '/wellbeing', score: 100 })),
    ...sg.filter((c) => c.status === 'NEW' && !c.pocso).map((c) => ({ id: c.id, title: `Triage safeguarding concern ${c.ref}`, why: `${c.category.toLowerCase().replace('_', ' ')} · received ${c.createdAt.slice(0, 10)}`, to: '/wellbeing', score: 90 })),
    ...grievLate.map((g) => ({ id: g.id, title: `Resolve grievance ${g.ref}`, why: `${g.category.toLowerCase()} · past the 15-day limit`, to: '/grievances', score: 80 })),
    ...gate.map((g) => ({ id: g.id, title: 'Approve an early-leave gate pass', why: g.reason, to: '/front-office', score: 75 })),
    ...(unmarked.length ? [{ id: 'unmarked', title: `Chase ${unmarked.length} unmarked register${unmarked.length > 1 ? 's' : ''}`, why: unmarked.slice(0, 4).map((s) => s.name).join(', '), to: '/attendance', score: new Date().getHours() >= 10 ? 70 : 40 }] : []),
    ...overdue.sort((a, b) => b.balance - a.balance).slice(0, 2).map((i) => ({ id: i.id, title: `Follow up ${i.learnerName}’s fees`, why: `${t.currency} ${i.balance.toLocaleString()} overdue since ${i.dueDate}`, to: '/fees/insights', score: 50 + Math.min(20, i.balance / 10000) })),
    ...leave.slice(0, 2).map((r) => ({ id: r.id, title: 'Decide a leave request', why: `${db.staff.find((s) => s.id === r.staffId)?.name} · ${r.from} → ${r.to}`, to: '/hr', score: 45 })),
  ].sort((a, b) => b.score - a.score).slice(0, 6)
  const setup = [
    { id: 'staff', label: 'Add staff', done: byTenant(db.staff, t.id).length > 0, to: '/staff' },
    { id: 'tt', label: 'Build the timetable', done: byTenant(db.slots, t.id).length > 0, to: '/timetable' },
    { id: 'fees', label: 'Set up fee structures', done: byTenant(db.feeStructures, t.id).length > 0, to: '/fees' },
    { id: 'adm', label: 'Open admissions', done: apps.length > 0, to: '/admissions' },
    { id: 'id', label: 'Issue ID cards', done: byTenant(db.idCards, t.id).length > 0, to: '/idcards' },
    { id: 'app', label: 'Connect an app (payments, WhatsApp…)', done: byTenant(db.integrations, t.id).length > 0, to: '/marketplace' },
    { id: 'cal', label: 'Publish the academic calendar', done: byTenant(db.events, t.id).length > 0, to: '/calendar' },
    { id: 'api', label: 'Create an API key for your tools', done: byTenant(db.apiKeys, t.id).length > 0, to: '/developers' },
  ]
  return { kpis, attention, actions, setup }
}

function faculty(db: Db, user: User, days: number) {
  const today = shift(0); const wd = ((new Date().getDay() + 6) % 7) + 1
  const mine = db.slots.filter((s) => s.staffId === user.personId)
  const todays = mine.filter((s) => s.day === wd).sort((a, b) => a.period - b.period)
  const myClassSections = db.sections.filter((s) => s.classTeacherId === user.personId)
  const learnerIds = new Set(db.learners.filter((l) => mine.some((s) => s.sectionId === l.sectionId)).map((l) => l.id))
  const sheets = db.attendance.filter((s) => mine.some((m) => m.sectionId === s.sectionId))
  const from = shift(-days); const prevFrom = shift(-2 * days)
  const attCur = pctOf(sheets.filter((s) => s.date >= from), learnerIds); const attPrev = pctOf(sheets.filter((s) => s.date >= prevFrom && s.date < from), learnerIds)
  const myAssign = db.assignments.filter((a) => mine.some((s) => s.sectionId === a.sectionId && s.courseId === a.courseId))
  const toGrade = db.submissions.filter((s) => s.status === 'SUBMITTED' && myAssign.some((a) => a.id === s.assignmentId))
  const unmarked = myClassSections.filter((s) => !db.attendance.some((a) => a.sectionId === s.id && a.date === today))
  const cover = db.substitutions.filter((s) => s.substituteId === user.personId && s.date === today)
  const marksOpen = db.assessments.filter((a) => a.tenantId === user.tenantId && a.status === 'MARKS_ENTRY')
  const blankSheets = marksOpen.flatMap((a) => [...new Map(mine.map((s) => [`${s.sectionId}|${s.courseId}`, s])).values()].filter((s) => a.programIds.includes(db.sections.find((x) => x.id === s.sectionId)?.programId ?? '')).filter((s) => !db.marks.some((m) => m.id === `${a.id}|${s.sectionId}|${s.courseId}`)).map((s) => ({ a, s })))
  const homeworkToday = db.homework.filter((h) => h.date === today && mine.some((s) => s.sectionId === h.sectionId && s.courseId === h.courseId)).length
  const course = (id: string) => db.courses.find((c) => c.id === id)?.name ?? ''
  const section = (id: string) => db.sections.find((s) => s.id === id)?.name ?? ''
  const kpis: Kpi[] = [
    { id: 'today', label: 'Classes today', value: String(todays.length + cover.length), raw: todays.length, delta: null, spark: [], to: '/timetable', tone: 'brand' },
    { id: 'att', label: 'My learners’ attendance', value: attCur === null ? '—' : `${attCur.toFixed(1)}%`, raw: attCur, delta: change(attCur, attPrev, 'pts', true), spark: buckets(sheets, (s) => s.date, days, 12, (xs) => pctOf(xs, learnerIds)), to: '/attendance', tone: 'success' },
    { id: 'grade', label: 'To grade', value: String(toGrade.length), raw: toGrade.length, delta: null, spark: [], to: '/learn', tone: toGrade.length ? 'warning' : 'success' },
    { id: 'hw', label: 'Homework set today', value: String(homeworkToday), raw: homeworkToday, delta: null, spark: [], to: '/diary', tone: 'info' },
  ]
  const attention: Attention[] = [
    { id: 'unmarked', label: 'Your registers not marked today', count: unmarked.length, to: '/attendance', tone: 'warning' as const },
    { id: 'marks', label: 'Mark sheets still empty', count: blankSheets.length, to: '/exams', tone: 'warning' as const },
    { id: 'cover', label: 'Cover duties today', count: cover.length, to: '/substitutions', tone: 'info' as const },
  ].filter((x) => x.count > 0)
  const actions: Action[] = [
    ...unmarked.map((s) => ({ id: s.id, title: `Mark attendance for ${s.name}`, why: 'Guardians of absent learners get an alert once it is saved', to: '/attendance', score: 90 })),
    ...cover.map((c) => ({ id: c.id, title: `Cover period ${c.period}: ${section(c.sectionId)} · ${course(c.courseId)}`, why: 'Substitution for a colleague on leave', to: '/substitutions', score: 85 })),
    ...todays.slice(0, 3).map((s) => ({ id: s.id, title: `Period ${s.period}: ${section(s.sectionId)} · ${course(s.courseId)}`, why: s.room, to: `/learn/${s.sectionId}/${s.courseId}`, score: 60 - s.period })),
    ...blankSheets.slice(0, 2).map(({ a, s }) => ({ id: `${a.id}${s.id}`, title: `Enter ${a.name} marks`, why: `${section(s.sectionId)} · ${course(s.courseId)}`, to: '/exams', score: 55 })),
    ...(toGrade.length ? [{ id: 'grade', title: `Grade ${toGrade.length} submission${toGrade.length > 1 ? 's' : ''}`, why: 'AI suggestions are ready for review', to: '/learn', score: 50 }] : []),
  ].sort((a, b) => b.score - a.score).slice(0, 6)
  return { kpis, attention, actions, setup: [] }
}

function learner(db: Db, user: User, days: number) {
  const lid = user.role === 'STUDENT' ? user.personId! : user.learnerIds?.[0] ?? ''
  const l = db.learners.find((x) => x.id === lid)
  if (!l) return { kpis: [], attention: [], actions: [], setup: [] }
  const ids = new Set([lid])
  const sheets = db.attendance.filter((s) => s.marks[lid])
  const from = shift(-days); const prevFrom = shift(-2 * days)
  const attCur = pctOf(sheets.filter((s) => s.date >= from), ids); const attPrev = pctOf(sheets.filter((s) => s.date >= prevFrom && s.date < from), ids)
  const now = new Date().toISOString(); const week = new Date(Date.now() + 7 * 86400_000).toISOString()
  const assigns = db.assignments.filter((a) => a.sectionId === l.sectionId && a.dueAt >= now && a.dueAt <= week && !db.submissions.some((s) => s.assignmentId === a.id && s.learnerId === lid))
  const quizzes = db.quizzes.filter((q) => q.sectionId === l.sectionId && q.dueAt >= now && !db.quizAttempts.some((a) => a.quizId === q.id && a.learnerId === lid))
  const hw = db.homework.filter((h) => h.sectionId === l.sectionId && h.dueDate >= shift(0))
  const unacked = user.role === 'GUARDIAN' ? hw.filter((h) => !h.acks.some((a) => a.learnerId === lid)) : []
  const invs = db.invoices.filter((i) => i.learnerId === lid).map((i) => invoiceView(db, i))
  const due = invs.reduce((a, i) => a + i.balance, 0)
  const course = (id: string) => db.courses.find((c) => c.id === id)?.name ?? ''
  const ptm = db.events.find((e) => e.tenantId === l.tenantId && e.kind === 'PTM' && e.date >= shift(0))
  const booked = ptm && db.ptmSlots.some((s) => s.eventId === ptm.id && s.booking?.learnerId === lid)
  const kpis: Kpi[] = [
    { id: 'att', label: user.role === 'GUARDIAN' ? `${l.firstName}’s attendance` : 'My attendance', value: attCur === null ? '—' : `${attCur.toFixed(0)}%`, raw: attCur, delta: change(attCur, attPrev, 'pts', true), spark: buckets(sheets, (s) => s.date, days, 12, (xs) => pctOf(xs, ids)), tone: (attCur ?? 100) < 75 ? 'danger' : 'success' },
    { id: 'due', label: 'Due this week', value: String(assigns.length + quizzes.length + hw.length), raw: assigns.length + quizzes.length, delta: null, spark: [], to: user.role === 'GUARDIAN' ? '/diary' : '/learn', tone: 'warning' },
    { id: 'fees', label: 'Fees due', value: due ? `${db.tenants.find((t) => t.id === l.tenantId)?.currency} ${due.toLocaleString()}` : 'All paid', raw: due, delta: null, spark: [], to: '/fees', tone: due ? 'danger' : 'success' },
  ]
  const actions: Action[] = [
    ...(ptm && !booked && user.role === 'GUARDIAN' ? [{ id: 'ptm', title: `Book your ${ptm.title} slot`, why: ptm.date, to: '/calendar', score: 80 }] : []),
    ...unacked.slice(0, 2).map((h) => ({ id: h.id, title: `Sign today’s diary: ${h.title}`, why: `Due ${h.dueDate}`, to: '/diary', score: 70 })),
    ...assigns.map((a) => ({ id: a.id, title: `Submit “${a.title}”`, why: `${course(a.courseId)} · due ${a.dueAt.slice(0, 10)}`, to: `/learn/${a.sectionId}/${a.courseId}`, score: 65 })),
    ...quizzes.slice(0, 2).map((q) => ({ id: q.id, title: `Take “${q.title}”`, why: `${course(q.courseId)} · due ${q.dueAt.slice(0, 10)}`, to: `/learn/${q.sectionId}/${q.courseId}`, score: 60 })),
    ...(due ? [{ id: 'fees', title: 'Pay outstanding fees', why: 'Online payment is available', to: '/fees', score: 40 }] : []),
  ].sort((a, b) => b.score - a.score).slice(0, 6)
  const attention: Attention[] = (attCur !== null && attCur < 75) ? [{ id: 'att', label: 'Attendance is below 75% — exams may be barred', count: 1, to: '/results', tone: 'danger' }] : []
  return { kpis, attention, actions, setup: [] }
}

export const briefingHandlers = [
  http.get('/api/briefing', handle(({ request, url }) => {
    const { db, user, tenant } = auth(request)
    const days = [7, 30, 90].includes(Number(url.searchParams.get('days'))) ? Number(url.searchParams.get('days')) : 30
    if (!tenant) return { kpis: [], attention: [], actions: [], setup: [] }
    if (user.role === 'INST_ADMIN') return admin(db, tenant, days)
    if (user.role === 'FACULTY') return faculty(db, user, days)
    return learner(db, user, days)
  })),
]
