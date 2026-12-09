// Phase 7 growth & intelligence: skills graph and career readiness, auto substitutes, fee-default risk,
// instalment plans, scholarship matching, plain-words analytics and a policy what-if simulator.
import { http } from 'msw'
import { persist } from './db'
import type { Db } from './seed'
import { ApiError, attendanceStats, audit, auth, byTenant, handle, requireRole } from './handlers'
import { invoiceView } from './handlers-phase2'
import { cgpaOf } from './seed-phase4'
import { gpaInfo, passMark } from '@/lib/frameworks'
import { COURSE_SKILLS, ROLE_SKILLS, SCHEMES, SKILLS, skillsFor } from '@/lib/reference'
import type { LeaveRequest, Learner, Substitution, Tenant, User } from '@/types'

const now = () => new Date().toISOString()
const today = () => now().slice(0, 10)
const rid = (p: string) => `${p}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`
const round = (n: number, d = 0) => Math.round(n * 10 ** d) / 10 ** d

// ---------------- performance & skills ----------------
/** Course name → percentage for a learner, from published marks and banked credits. */
function coursePerformance(db: Db, l: Learner, t: Tenant) {
  const out = new Map<string, number[]>()
  const published = db.assessments.filter((a) => a.tenantId === t.id && a.status === 'PUBLISHED')
  db.marks.filter((m) => m.sectionId === l.sectionId && published.some((a) => a.id === m.assessmentId)).forEach((m) => {
    const v = m.marks[l.id]; const a = published.find((x) => x.id === m.assessmentId)!
    const c = db.courses.find((x) => x.id === m.courseId)
    if (typeof v === 'number' && c) out.set(c.name, [...(out.get(c.name) ?? []), (v / a.maxMarks) * 100])
  })
  const gp = gpaInfo(t.framework)
  db.creditRecords.filter((r) => r.learnerId === l.id && r.credits > 0 && !/consolidated/i.test(r.courseName)).forEach((r) => {
    if (gp && gp.points[r.grade] !== undefined) out.set(r.courseName, [...(out.get(r.courseName) ?? []), (gp.points[r.grade] / gp.scale) * 100])
  })
  return new Map([...out].map(([k, v]) => [k, v.reduce((a, x) => a + x, 0) / v.length]))
}
export function skillProfile(db: Db, l: Learner, t: Tenant) {
  const perf = coursePerformance(db, l, t)
  const acc: Record<string, { sum: number; n: number; from: string[] }> = {}
  perf.forEach((pct, course) => skillsFor(course, COURSE_SKILLS).forEach((s) => { acc[s] ??= { sum: 0, n: 0, from: [] }; acc[s].sum += pct; acc[s].n++; acc[s].from.push(course) }))
  return SKILLS.map((s) => ({ ...s, level: acc[s.id] ? round(acc[s.id].sum / acc[s.id].n) : null, evidence: acc[s.id]?.from.slice(0, 4) ?? [] }))
}

// ---------------- substitutes ----------------
export function planSubstitutions(db: Db, r: LeaveRequest) {
  const t = db.tenants.find((x) => x.id === r.tenantId)!
  const absent = db.staff.find((s) => s.id === r.staffId)
  const out: Substitution[] = []
  db.substitutions = db.substitutions.filter((s) => s.leaveId !== r.id)
  for (let d = new Date(r.from); d <= new Date(r.to); d.setDate(d.getDate() + 1)) {
    const date = d.toISOString().slice(0, 10)
    const wd = ((d.getDay() + 6) % 7) + 1
    if (!t.weekDays.includes(wd)) continue
    const onLeave = new Set(db.leaveRequests.filter((x) => x.tenantId === t.id && x.status === 'APPROVED' && x.from <= date && x.to >= date).map((x) => x.staffId))
    for (const slot of db.slots.filter((s) => s.tenantId === t.id && s.staffId === r.staffId && s.day === wd).sort((a, b) => a.period - b.period)) {
      const taken = new Set([...db.slots.filter((s) => s.tenantId === t.id && s.day === wd && s.period === slot.period).map((s) => s.staffId), ...db.substitutions.filter((s) => s.date === date && s.period === slot.period).map((s) => s.substituteId), ...out.filter((s) => s.date === date && s.period === slot.period).map((s) => s.substituteId)])
      const load = (id: string) => db.slots.filter((s) => s.staffId === id && s.day === wd).length + [...db.substitutions, ...out].filter((s) => s.date === date && s.substituteId === id).length
      const cands = db.staff.filter((s) => s.tenantId === t.id && s.id !== r.staffId && !onLeave.has(s.id) && !taken.has(s.id) && s.department !== 'Administration')
        .map((s) => ({ s, score: (s.courseIds.includes(slot.courseId) ? 10 : 0) + (s.department === absent?.department ? 3 : 0) - load(s.id) }))
        .sort((a, b) => b.score - a.score)
      const best = cands[0]?.s
      out.push({ id: rid('sub'), tenantId: t.id, leaveId: r.id, date, slotId: slot.id, sectionId: slot.sectionId, courseId: slot.courseId, period: slot.period, absentStaffId: r.staffId, substituteId: best?.id ?? null,
        reason: !best ? 'Nobody is free — merge with a parallel section or use a study period' : best.courseIds.includes(slot.courseId) ? 'Teaches this course' : best.department === absent?.department ? 'Same department, free this period' : 'Free this period, lightest load' })
    }
  }
  db.substitutions.push(...out)
  return out
}

// ---------------- fee risk ----------------
function feeRisk(db: Db, t: Tenant) {
  const stats = attendanceStats(db, t.id)
  const byLearner = new Map<string, ReturnType<typeof invoiceView>[]>()
  byTenant(db.invoices, t.id).forEach((i) => { const v = invoiceView(db, i); byLearner.set(i.learnerId, [...(byLearner.get(i.learnerId) ?? []), v]) })
  const rows: { learnerId: string; name: string; section: string; outstanding: number; probability: number; reasons: string[]; invoiceId: string | null; plan: boolean }[] = []
  byLearner.forEach((invs, lid) => {
    const open = invs.filter((i) => i.balance > 0)
    if (!open.length) return
    const l = db.learners.find((x) => x.id === lid)
    if (!l || l.status !== 'ACTIVE') return
    const overdueDays = Math.max(0, ...open.map((i) => Math.round((Date.now() - Date.parse(i.dueDate)) / 86400_000)))
    const paidLate = invs.flatMap((i) => i.payments.map((p) => p.at.slice(0, 10) > i.dueDate)).filter(Boolean).length
    const payments = invs.reduce((a, i) => a + i.payments.length, 0)
    const lateShare = payments ? paidLate / payments : 0.5
    const outstanding = open.reduce((a, i) => a + i.balance, 0)
    const ratio = outstanding / Math.max(1, invs.reduce((a, i) => a + i.net, 0))
    const s = stats.get(lid); const att = s && s.total ? s.present / s.total : 0.9
    const z = -2.2 + 0.035 * Math.min(overdueDays, 90) + 1.6 * lateShare + 1.8 * ratio - 4 * (att - 0.85)
    const p = 1 / (1 + Math.exp(-z))
    const reasons = [overdueDays > 0 ? `${overdueDays} days overdue` : '', lateShare > 0.4 ? `${Math.round(lateShare * 100)}% of past payments were late` : '', ratio > 0.5 ? `${Math.round(ratio * 100)}% of this year’s fees unpaid` : '', att < 0.8 ? `attendance ${Math.round(att * 100)}%` : ''].filter(Boolean)
    const inv = open.sort((a, b) => a.dueDate.localeCompare(b.dueDate))[0]
    rows.push({ learnerId: lid, name: `${l.firstName} ${l.lastName}`, section: db.sections.find((x) => x.id === l.sectionId)?.name ?? '', outstanding, probability: round(p, 2), reasons, invoiceId: inv?.id ?? null, plan: db.instalmentPlans.some((x) => x.invoiceId === inv?.id) })
  })
  return rows.sort((a, b) => b.probability - a.probability)
}

// ---------------- scholarships ----------------
function avgPct(db: Db, l: Learner, t: Tenant) {
  const perf = [...coursePerformance(db, l, t).values()]
  return perf.length ? perf.reduce((a, x) => a + x, 0) / perf.length : null
}
function matchSchemes(db: Db, l: Learner, t: Tenant) {
  const score = avgPct(db, l, t)
  return SCHEMES.filter((s) => s.country === t.country && s.levels.includes(l.level)).map((s) => {
    const why: string[] = []; const missing: string[] = []
    if (s.categories) (s.categories.includes(l.socialCategory ?? '') ? why : missing).push(`category ${s.categories.join(' / ')}`)
    if (s.incomeMax) { if (l.annualIncome === undefined) missing.push('family income not recorded'); else (l.annualIncome <= s.incomeMax ? why : missing).push(`family income ≤ ${s.incomeMax.toLocaleString('en-IN')}`) }
    if (s.gender) (l.gender === s.gender ? why : missing).push('for girls')
    if (s.disability) (db.ieps.some((i) => i.learnerId === l.id) ? why : missing).push('student with a disability')
    if (s.minScore) { if (score === null) missing.push('no marks yet'); else (score >= s.minScore ? why : missing).push(`average ≥ ${s.minScore}% (has ${Math.round(score)}%)`) }
    return { scheme: s, eligible: !missing.length, why, missing }
  })
}

// ---------------- plain-words analytics ----------------
type Series = { label: string; value: number }[]
function ask(db: Db, t: Tenant, q: string) {
  const s = q.toLowerCase()
  const metric = /fee|due|collect|outstanding|paid|revenue/.test(s) ? 'fees' : /mark|score|result|perform|grade point|pass/.test(s) ? 'marks' : /admission|applica|enquir/.test(s) ? 'admissions' : /absen|attend|present/.test(s) ? 'attendance' : /learner|student|enrol|how many|count/.test(s) ? 'learners' : 'attendance'
  // an explicit "by …" wins; time only when the question asks for a trend or "by month / week / day"
  const by = s.match(/(?:by|per|across|for each)s+(w+)/)?.[1] ?? ''
  const pickDim = (w: string) => /gender|girl|boy|women|men|sex/.test(w) ? 'gender' : /level|stage/.test(w) ? 'level' : /program|course|branch|department|degree/.test(w) ? 'program' : /section|class|grade|division|room/.test(w) ? 'section' : /source|channel/.test(w) ? 'source' : /month|week|day|date|time|term/.test(w) ? 'time' : ''
  const dim = pickDim(by) || (/trend|over time|monthly|weekly|daily/.test(s) ? 'time' : pickDim(s.replace(/last d+ w+|last (month|week|year)|this (month|term|year)/g, '')) || 'section')
  const nDays = Number(s.match(/last (\d+) days?/)?.[1]) || (/last week|past week/.test(s) ? 7 : /last month|past month|this month/.test(s) ? 30 : /term|semester/.test(s) ? 120 : /year/.test(s) ? 365 : 30)
  const since = new Date(Date.now() - nDays * 86400_000).toISOString().slice(0, 10)
  const learners = byTenant(db.learners, t.id).filter((l) => l.status === 'ACTIVE')
  const keyOf = (l: Learner) => dim === 'gender' ? ({ F: 'Girls / women', M: 'Boys / men', X: 'Other' }[l.gender]) : dim === 'level' ? l.level.replace('_', ' ').toLowerCase() : dim === 'program' ? db.programs.find((p) => p.id === l.programId)?.code ?? '—' : db.sections.find((x) => x.id === l.sectionId)?.name ?? '—'
  const group = <T,>(items: T[], key: (x: T) => string, val: (xs: T[]) => number): Series => [...items.reduce((m, x) => m.set(key(x), [...(m.get(key(x)) ?? []), x]), new Map<string, T[]>())].map(([label, xs]) => ({ label, value: round(val(xs), 1) })).sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }))
  let series: Series = []; let unit = '%'; let title = ''
  if (metric === 'attendance') {
    const sheets = db.attendance.filter((x) => x.tenantId === t.id && x.date >= since)
    if (dim === 'time') {
      series = group(sheets, (x) => x.date.slice(0, nDays > 60 ? 7 : 10), (xs) => { const all = xs.flatMap((x) => Object.values(x.marks)); return (all.filter((m) => m !== 'A').length / Math.max(1, all.length)) * 100 })
    } else {
      const per = new Map<string, { p: number; n: number }>()
      sheets.forEach((x) => Object.entries(x.marks).forEach(([lid, m]) => { const l = learners.find((y) => y.id === lid); if (!l) return; const k = keyOf(l)!; const v = per.get(k) ?? { p: 0, n: 0 }; v.n++; if (m !== 'A') v.p++; per.set(k, v) }))
      series = [...per].map(([label, v]) => ({ label, value: round((v.p / Math.max(1, v.n)) * 100, 1) })).sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }))
    }
    title = `Attendance${dim === 'time' ? ' over time' : ` by ${dim}`} · last ${nDays} days`
  } else if (metric === 'fees') {
    const invs = byTenant(db.invoices, t.id).map((i) => ({ i: invoiceView(db, i), l: db.learners.find((x) => x.id === i.learnerId)! })).filter((x) => x.l)
    const out = /collect|paid|revenue/.test(s) && !/outstanding|due/.test(s)
    unit = t.currency
    series = dim === 'time'
      ? group(invs.flatMap((x) => x.i.payments.map((p) => ({ p }))), (x) => x.p.at.slice(0, 7), (xs) => xs.reduce((a, x) => a + x.p.amount, 0))
      : group(invs, (x) => keyOf(x.l)!, (xs) => xs.reduce((a, x) => a + (out ? x.i.paid : x.i.balance), 0))
    title = dim === 'time' ? 'Fees collected by month' : `Fees ${out ? 'collected' : 'outstanding'} by ${dim}`
  } else if (metric === 'marks') {
    const rows = learners.map((l) => { const perf = [...coursePerformance(db, l, t).values()]; return { l, v: perf.length ? perf.reduce((a, x) => a + x, 0) / perf.length : null } }).filter((x) => x.v !== null)
    series = group(rows, (x) => keyOf(x.l)!, (xs) => xs.reduce((a, x) => a + x.v!, 0) / xs.length)
    title = `Average marks by ${dim === 'time' ? 'section' : dim}`
  } else if (metric === 'admissions') {
    unit = 'count'
    const apps = byTenant(db.applications, t.id)
    series = dim === 'time' ? group(apps, (a) => a.createdAt.slice(0, 7), (xs) => xs.length) : /source/.test(s) ? group(apps, (a) => a.source, (xs) => xs.length) : group(apps, (a) => a.stage.replace('_', ' ').toLowerCase(), (xs) => xs.length)
    title = `Admissions ${dim === 'time' ? 'by month' : /source/.test(s) ? 'by source' : 'by stage'}`
  } else {
    unit = 'count'
    series = group(learners, (l) => keyOf(l)!, (xs) => xs.length)
    title = `Learners by ${dim === 'time' ? 'section' : dim}`
  }
  const top = [...series].sort((a, b) => b.value - a.value)
  const fmt = (v: number) => unit === '%' ? `${v}%` : unit === 'count' ? String(v) : v.toLocaleString()
  const insight = series.length > 1 ? `Highest: ${top[0].label} (${fmt(top[0].value)}). Lowest: ${top.at(-1)!.label} (${fmt(top.at(-1)!.value)}).` : series.length ? `${series[0].label}: ${fmt(series[0].value)}` : 'No data for that question.'
  return { title, unit, kind: dim === 'time' ? 'line' : 'bar', series: series.slice(0, 40), insight, understood: { metric, dimension: dim, days: nDays } }
}

const canSeeLearner = (user: User, id: string) => user.role === 'INST_ADMIN' || (user.role === 'STUDENT' && user.personId === id) || (user.role === 'GUARDIAN' && !!user.learnerIds?.includes(id))

export const growthHandlers = [
  // ---------------- skills & career readiness ----------------
  http.get('/api/skills/:learnerId', handle<{ learnerId: string }>(({ request, params }) => {
    const { db, user, tenant } = auth(request)
    const id = params.learnerId === 'me' ? user.personId ?? '' : params.learnerId
    if (!canSeeLearner(user, id) && user.role !== 'FACULTY') throw new ApiError(403, 'Not your learner')
    const l = byTenant(db.learners, tenant!.id).find((x) => x.id === id)
    if (!l) throw new ApiError(404, 'Learner not found')
    const profile = skillProfile(db, l, tenant!)
    const level = Object.fromEntries(profile.map((s) => [s.id, s.level]))
    const cgpa = cgpaOf(db, l.id)
    const drives = byTenant(db.placementDrives, tenant!.id).filter((d) => d.status === 'OPEN' && d.programIds.includes(l.programId)).map((d) => {
      const req = skillsFor(d.role, ROLE_SKILLS).length ? skillsFor(d.role, ROLE_SKILLS) : ['problem', 'comm']
      const cover = req.map((s) => Math.min(1, (level[s] ?? 0) / 75))
      const skillScore = cover.reduce((a, x) => a + x, 0) / req.length
      const cgpaOk = cgpa === null || cgpa >= d.minCgpa
      const readiness = Math.round((skillScore * 0.8 + (cgpaOk ? 0.2 : 0)) * 100)
      const gaps = req.filter((s) => (level[s] ?? 0) < 60)
      const courses = byTenant(db.courses, tenant!.id).filter((c) => gaps.some((g) => skillsFor(c.name, COURSE_SKILLS).includes(g))).slice(0, 4).map((c) => c.name)
      return { id: d.id, company: d.company, role: d.role, readiness, required: req.map((s) => SKILLS.find((x) => x.id === s)!.name), gaps: gaps.map((s) => SKILLS.find((x) => x.id === s)!.name), cgpaOk, minCgpa: d.minCgpa, courses }
    }).sort((a, b) => b.readiness - a.readiness)
    return { learner: { id: l.id, name: `${l.firstName} ${l.lastName}`, level: l.level }, cgpa, profile, drives }
  })),

  http.get('/api/skills-cohort', handle(({ request, url }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN', 'FACULTY')
    const programId = url.searchParams.get('programId')
    const learners = byTenant(db.learners, tenant!.id).filter((l) => l.status === 'ACTIVE' && (!programId || l.programId === programId)).slice(0, 150)
    const profiles = learners.map((l) => skillProfile(db, l, tenant!))
    return SKILLS.map((s, i) => { const vals = profiles.map((p) => p[i].level).filter((x): x is number => x !== null); return { ...s, avg: vals.length ? round(vals.reduce((a, x) => a + x, 0) / vals.length) : null, n: vals.length, below60: vals.filter((v) => v < 60).length } }).filter((s) => s.n > 0)
  })),

  // ---------------- substitutions ----------------
  http.get('/api/substitutions', handle(({ request, url }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN', 'FACULTY')
    const from = url.searchParams.get('from') ?? today()
    const list = byTenant(db.substitutions, tenant!.id).filter((s) => s.date >= from && (user.role === 'INST_ADMIN' || s.substituteId === user.personId || s.absentStaffId === user.personId)).sort((a, b) => a.date.localeCompare(b.date) || a.period - b.period)
    const staff = (id: string | null) => db.staff.find((s) => s.id === id)?.name ?? null
    return list.map((s) => ({ ...s, absentName: staff(s.absentStaffId), substituteName: staff(s.substituteId), section: db.sections.find((x) => x.id === s.sectionId)?.name, course: db.courses.find((c) => c.id === s.courseId)?.name }))
  })),

  http.patch('/api/substitutions/:id', handle<{ id: string }>(async ({ request, params }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const s = byTenant(db.substitutions, tenant!.id).find((x) => x.id === params.id)
    if (!s) throw new ApiError(404, 'Substitution not found')
    const { substituteId } = (await request.json()) as { substituteId: string | null }
    const wd = ((new Date(s.date).getDay() + 6) % 7) + 1
    if (substituteId && db.slots.some((x) => x.staffId === substituteId && x.day === wd && x.period === s.period)) throw new ApiError(409, 'That teacher has their own class in this period')
    s.substituteId = substituteId; s.reason = 'Assigned by the timetable office'
    persist()
    return s
  })),

  // ---------------- fees: risk, instalments, scholarships ----------------
  http.get('/api/fees/risk', handle(({ request }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    return { rows: feeRisk(db, tenant!).slice(0, 60), plans: byTenant(db.instalmentPlans, tenant!.id).map((p) => ({ ...p, invoice: invoiceView(db, db.invoices.find((i) => i.id === p.invoiceId)!) })) }
  })),

  http.post('/api/fees/plans', handle(async ({ request }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const b = (await request.json()) as { invoiceId: string; count: number; firstDue: string }
    const inv = byTenant(db.invoices, tenant!.id).find((i) => i.id === b.invoiceId)
    if (!inv) throw new ApiError(404, 'Invoice not found')
    const v = invoiceView(db, inv)
    const n = Math.max(2, Math.min(12, Math.round(b.count)))
    if (v.balance <= 0) throw new ApiError(400, 'Nothing outstanding on this invoice')
    if (!b.firstDue || b.firstDue < today()) throw new ApiError(400, 'The first instalment must be due today or later')
    const each = Math.floor(v.balance / n)
    const instalments = Array.from({ length: n }, (_, i) => { const d = new Date(b.firstDue); d.setMonth(d.getMonth() + i); return { due: d.toISOString().slice(0, 10), amount: i === n - 1 ? v.balance - each * (n - 1) : each, paid: false } })
    db.instalmentPlans = db.instalmentPlans.filter((p) => p.invoiceId !== inv.id)
    const plan = { id: rid('ip'), tenantId: tenant!.id, invoiceId: inv.id, createdAt: now(), createdBy: user.name, instalments }
    db.instalmentPlans.push(plan)
    audit(db, user, `Instalment plan (${n} × ~${each}) for invoice ${inv.number}`, 'Fees')
    persist()
    return plan
  })),

  http.get('/api/scholarships', handle(({ request }) => {
    const { db, user, tenant } = auth(request)
    if (user.role === 'INST_ADMIN') {
      const learners = byTenant(db.learners, tenant!.id).filter((l) => l.status === 'ACTIVE')
      const matches = learners.flatMap((l) => matchSchemes(db, l, tenant!).filter((m) => m.eligible).map((m) => ({ learnerId: l.id, name: `${l.firstName} ${l.lastName}`, section: db.sections.find((s) => s.id === l.sectionId)?.name, schemeId: m.scheme.id, why: m.why })))
      return { schemes: SCHEMES.filter((s) => s.country === tenant!.country).map((s) => ({ ...s, eligible: matches.filter((m) => m.schemeId === s.id) })) }
    }
    const ids = user.role === 'STUDENT' ? [user.personId!] : user.learnerIds ?? []
    return { mine: ids.map((id) => db.learners.find((l) => l.id === id)).filter((l): l is Learner => !!l).map((l) => ({ learner: `${l.firstName} ${l.lastName}`, matches: matchSchemes(db, l, tenant!) })) }
  })),

  // ---------------- analytics ----------------
  http.post('/api/analytics/ask', handle(async ({ request }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const { q } = (await request.json()) as { q: string }
    if (!q?.trim()) throw new ApiError(400, 'Ask a question, e.g. “attendance by grade last month”')
    return ask(db, tenant!, q)
  })),

  http.get('/api/analytics/whatif', handle(({ request, url }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const t = tenant!
    const attMin = Number(url.searchParams.get('attendance') ?? 75)
    const pm = Number(url.searchParams.get('pass') ?? passMark(t.framework))
    const stats = attendanceStats(db, t.id)
    const learners = byTenant(db.learners, t.id).filter((l) => l.status === 'ACTIVE')
    const rows = learners.map((l) => { const s = stats.get(l.id); const att = s && s.total ? (s.present / s.total) * 100 : null; const perf = [...coursePerformance(db, l, t).values()]; return { l, att, fails: perf.filter((p) => p < pm).length, courses: perf.length } })
    const barred = rows.filter((r) => r.att !== null && r.att < attMin)
    const failing = rows.filter((r) => r.fails > 0)
    const bySection = (xs: typeof rows) => Object.entries(xs.reduce<Record<string, number>>((a, r) => { const k = db.sections.find((s) => s.id === r.l.sectionId)?.name ?? '—'; a[k] = (a[k] ?? 0) + 1; return a }, {})).sort((a, b) => b[1] - a[1]).slice(0, 8)
    return {
      attendance: { threshold: attMin, barred: barred.length, of: rows.filter((r) => r.att !== null).length, bySection: bySection(barred), nearMiss: rows.filter((r) => r.att !== null && r.att >= attMin && r.att < attMin + 5).length },
      pass: { mark: pm, current: passMark(t.framework), failing: failing.length, of: rows.filter((r) => r.courses).length, courses: failing.reduce((a, r) => a + r.fails, 0), bySection: bySection(failing) },
    }
  })),
]
