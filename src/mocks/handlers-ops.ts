// Phase 2b mock API: HR (salaries, leave, payroll, payslips), transport, hostel, Holistic Progress Card.
import { http } from 'msw'
import { planSubstitutions } from './handlers-growth'
import { persist } from './db'
import type { Db } from './seed'
import { monthKey } from './seed-ops'
import { attendanceLopDays } from './handlers-people'
import { ApiError, audit, auth, byTenant, canSeeLearner, handle, requireRole } from './handlers'
import { computePayslip, LEAVE_ENTITLEMENT, workingDaysIn } from '@/lib/payroll'
import type { HpcRecord, LeaveRequest, LeaveType, Tenant, User } from '@/types'

const today = () => new Date().toISOString().slice(0, 10)
const staffName = (db: Db, id: string) => db.staff.find((s) => s.id === id)?.name ?? '—'
const learnerName = (db: Db, id: string) => { const l = db.learners.find((x) => x.id === id); return l ? `${l.firstName} ${l.lastName}` : '—' }

function workingDaysBetween(t: Tenant, from: string, to: string) {
  let n = 0
  for (let d = new Date(`${from}T12:00:00`); d <= new Date(`${to}T12:00:00`); d.setDate(d.getDate() + 1)) {
    if (t.weekDays.includes(((d.getDay() + 6) % 7) + 1)) n++
  }
  return n
}

function balances(db: Db, t: Tenant, staffId: string) {
  const ent = LEAVE_ENTITLEMENT[t.country] ?? LEAVE_ENTITLEMENT.DEFAULT
  const year = new Date().getFullYear()
  const mine = db.leaveRequests.filter((r) => r.staffId === staffId && r.from.startsWith(String(year)))
  return (Object.keys(ent) as LeaveType[]).map((type) => {
    const used = mine.filter((r) => r.type === type && r.status === 'APPROVED').reduce((a, r) => a + r.days, 0)
    const pending = mine.filter((r) => r.type === type && r.status === 'PENDING').reduce((a, r) => a + r.days, 0)
    return { type, entitled: ent[type] ?? 0, used, pending, available: (ent[type] ?? 0) - used - pending }
  })
}

const leaveView = (db: Db, r: LeaveRequest) => ({ ...r, staffName: staffName(db, r.staffId), department: db.staff.find((s) => s.id === r.staffId)?.department ?? '' })

/** Loss of pay for a month = approved leave without pay + absences and half days in the staff attendance register.
 *  A date covered by any approved leave is never deducted twice. */
function lopDaysInMonth(db: Db, t: Tenant, staffId: string, month: string) {
  const approved = db.leaveRequests.filter((r) => r.staffId === staffId && r.status === 'APPROVED')
  const unpaid = approved.filter((r) => r.type === 'UNPAID').reduce((acc, r) => {
    let n = 0
    for (let d = new Date(`${r.from}T12:00:00`); d <= new Date(`${r.to}T12:00:00`); d.setDate(d.getDate() + 1)) {
      if (monthKey(d) === month && t.weekDays.includes(((d.getDay() + 6) % 7) + 1)) n++
    }
    return acc + n
  }, 0)
  const onLeave = (date: string) => approved.some((r) => r.from <= date && date <= r.to)
  return unpaid + attendanceLopDays(db, t, staffId, month, onLeave)
}

const hpcTerm = (db: Db, t: Tenant) => db.terms.find((x) => x.tenantId === t.id && x.current)?.name ?? 'Current term'
function teachesLearner(db: Db, user: User, learnerId: string) {
  const l = db.learners.find((x) => x.id === learnerId)
  if (!l) return false
  const s = db.sections.find((x) => x.id === l.sectionId)
  return user.role === 'INST_ADMIN' || (user.role === 'FACULTY' && (s?.classTeacherId === user.personId || db.slots.some((x) => x.sectionId === l.sectionId && x.staffId === user.personId)))
}
function hpcFor(db: Db, t: Tenant, learnerId: string): HpcRecord {
  const term = hpcTerm(db, t)
  return db.hpc.find((h) => h.learnerId === learnerId && h.term === term) ?? { id: `${learnerId}|${term}`, tenantId: t.id, learnerId, term, teacher: {}, teacherNote: '', self: {}, selfNote: '', parentNote: '', parentSupport: '', updatedAt: '' }
}
function saveHpc(db: Db, rec: HpcRecord) {
  rec.updatedAt = new Date().toISOString()
  if (!db.hpc.some((h) => h.id === rec.id)) db.hpc.push(rec)
  persist()
  return rec
}

export const opsHandlers = [
  // ================= HR =================
  http.get('/api/hr/salaries', handle(({ request }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    return byTenant(db.staff, tenant!.id).map((s) => {
      const st = db.salaries.find((x) => x.staffId === s.id)
      return { staffId: s.id, name: s.name, designation: s.designation, department: s.department, structure: st, monthlyGross: st ? Math.round(st.basic * (1 + st.hraPct / 100 + st.daPct / 100) + st.special) : 0 }
    })
  })),

  http.patch('/api/hr/salaries/:staffId', handle<{ staffId: string }>(async ({ request, params }) => {
    const { db, user } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const st = db.salaries.find((x) => x.staffId === params.staffId && x.tenantId === user.tenantId)
    if (!st) throw new ApiError(404, 'Salary structure not found')
    const b = (await request.json()) as Partial<{ basic: number; hraPct: number; daPct: number; special: number }>
    for (const k of ['basic', 'hraPct', 'daPct', 'special'] as const) {
      if (b[k] === undefined) continue
      const v = Number(b[k])
      if (!(v >= 0) || (k.endsWith('Pct') && v > 100)) throw new ApiError(400, `Invalid ${k}`)
      st[k] = v
    }
    audit(db, user, `Updated salary structure of ${staffName(db, st.staffId)}`, 'HR')
    persist()
    return st
  })),

  http.get('/api/hr/leave', handle(({ request }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN', 'FACULTY')
    const mine = user.role === 'FACULTY'
    const list = byTenant(db.leaveRequests, tenant!.id).filter((r) => !mine || r.staffId === user.personId).map((r) => leaveView(db, r)).sort((a, b) => b.appliedAt.localeCompare(a.appliedAt))
    return { requests: list, balances: user.personId ? balances(db, tenant!, user.personId) : [] }
  })),

  http.post('/api/hr/leave', handle(async ({ request }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN', 'FACULTY')
    if (!user.personId) throw new ApiError(400, 'Your account is not linked to a staff record')
    const b = (await request.json()) as { type: LeaveType; from: string; to: string; reason: string }
    if (!b.from || !b.to || b.to < b.from) throw new ApiError(400, 'Choose a valid date range')
    if (!b.reason?.trim()) throw new ApiError(400, 'Give a short reason')
    const days = workingDaysBetween(tenant!, b.from, b.to)
    if (!days) throw new ApiError(400, 'The selected dates have no working days')
    if (db.leaveRequests.some((r) => r.staffId === user.personId && r.status !== 'REJECTED' && r.from <= b.to && r.to >= b.from)) throw new ApiError(409, 'You already have leave on some of these dates')
    if (b.type !== 'UNPAID') {
      const bal = balances(db, tenant!, user.personId).find((x) => x.type === b.type)
      if (!bal) throw new ApiError(400, 'This leave type is not available')
      if (bal.available < days) throw new ApiError(400, `Only ${bal.available} day(s) of ${b.type.toLowerCase()} leave available — choose leave without pay for the rest`)
    }
    const r: LeaveRequest = { id: `lv-${Date.now().toString(36)}`, tenantId: tenant!.id, staffId: user.personId, type: b.type, from: b.from, to: b.to, days, reason: b.reason.trim(), status: 'PENDING', appliedAt: new Date().toISOString() }
    db.leaveRequests.push(r)
    persist()
    return leaveView(db, r)
  })),

  http.patch('/api/hr/leave/:id', handle<{ id: string }>(async ({ request, params }) => {
    const { db, user } = auth(request)
    const r = db.leaveRequests.find((x) => x.id === params.id && x.tenantId === user.tenantId)
    if (!r) throw new ApiError(404, 'Leave request not found')
    const { status } = (await request.json()) as { status: 'APPROVED' | 'REJECTED' | 'CANCELLED' }
    if (r.status !== 'PENDING') throw new ApiError(409, 'Only pending requests can be changed')
    if (status === 'CANCELLED') {
      if (r.staffId !== user.personId) throw new ApiError(403, 'Only the applicant can withdraw a request')
      db.leaveRequests = db.leaveRequests.filter((x) => x.id !== r.id)
      persist()
      return { ok: true }
    }
    requireRole(user, 'INST_ADMIN')
    if (r.staffId === user.personId) throw new ApiError(403, 'You cannot approve your own leave')
    r.status = status
    r.decidedBy = user.name
    r.decidedAt = new Date().toISOString()
    audit(db, user, `${status === 'APPROVED' ? 'Approved' : 'Rejected'} ${r.days}-day ${r.type.toLowerCase()} leave of ${staffName(db, r.staffId)}`, 'HR')
    const subs = status === 'APPROVED' ? planSubstitutions(db, r) : []
    persist()
    return { ...leaveView(db, r), substitutions: subs.length, uncovered: subs.filter((x) => !x.substituteId).length }
  })),

  http.get('/api/hr/payroll', handle(({ request }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    return byTenant(db.payrollRuns, tenant!.id).sort((a, b) => b.month.localeCompare(a.month)).map((r) => ({
      ...r, currency: db.salaries.find((s) => s.tenantId === tenant!.id)?.currency ?? tenant!.currency,
      totals: { gross: r.payslips.reduce((a, p) => a + p.gross, 0), net: r.payslips.reduce((a, p) => a + p.net, 0), employer: r.payslips.reduce((a, p) => a + p.employer.reduce((x, e) => x + e.amount, 0), 0), staff: r.payslips.length },
      payslips: r.payslips.map((p) => ({ ...p, name: staffName(db, p.staffId), designation: db.staff.find((s) => s.id === p.staffId)?.designation ?? '' })),
    }))
  })),

  http.post('/api/hr/payroll', handle(async ({ request }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const { month } = (await request.json()) as { month: string }
    if (!/^\d{4}-\d{2}$/.test(month ?? '')) throw new ApiError(400, 'Choose a month')
    if (month > monthKey(new Date())) throw new ApiError(400, 'Payroll cannot be run for a future month')
    const existing = db.payrollRuns.find((r) => r.tenantId === tenant!.id && r.month === month)
    if (existing?.status === 'FINALISED') throw new ApiError(409, `${month} payroll is already finalised`)
    const wd = workingDaysIn(month, tenant!.weekDays)
    const payslips = byTenant(db.staff, tenant!.id).flatMap((s) => { const sal = db.salaries.find((x) => x.staffId === s.id); return sal ? [computePayslip(sal, tenant!.country, wd, lopDaysInMonth(db, tenant!, s.id, month))] : [] })
    const run = existing ?? { id: `pay-${tenant!.id}-${month}`, tenantId: tenant!.id, month, status: 'DRAFT' as const, createdAt: new Date().toISOString(), payslips: [] }
    run.payslips = payslips
    if (!existing) db.payrollRuns.push(run)
    audit(db, user, `Calculated ${month} payroll for ${payslips.length} staff (draft)`, 'HR')
    persist()
    return { id: run.id }
  })),

  http.post('/api/hr/payroll/:id/finalise', handle<{ id: string }>(({ request, params }) => {
    const { db, user } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const run = db.payrollRuns.find((r) => r.id === params.id && r.tenantId === user.tenantId)
    if (!run) throw new ApiError(404, 'Payroll run not found')
    if (run.status === 'FINALISED') throw new ApiError(409, 'Already finalised')
    run.status = 'FINALISED'
    run.finalisedAt = new Date().toISOString()
    audit(db, user, `Finalised ${run.month} payroll — payslips published to staff`, 'HR')
    persist()
    return { ok: true }
  })),

  http.get('/api/hr/payslips', handle(({ request, url }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN', 'FACULTY')
    const staffId = user.role === 'INST_ADMIN' ? url.searchParams.get('staffId') ?? user.personId : user.personId
    const s = db.staff.find((x) => x.id === staffId && x.tenantId === tenant!.id)
    if (!s) throw new ApiError(404, 'Staff not found')
    return byTenant(db.payrollRuns, tenant!.id).filter((r) => r.status === 'FINALISED').sort((a, b) => b.month.localeCompare(a.month)).map((r) => ({
      month: r.month, currency: db.salaries.find((x) => x.staffId === s.id)?.currency ?? tenant!.currency,
      staff: { name: s.name, designation: s.designation, department: s.department, employeeNo: s.employeeNo },
      payslip: r.payslips.find((p) => p.staffId === s.id),
    })).filter((x) => x.payslip)
  })),

  // ================= Transport =================
  http.get('/api/transport/routes', handle(({ request }) => {
    const { db, user, tenant } = auth(request)
    const mine = user.role === 'STUDENT' ? [user.personId] : user.role === 'GUARDIAN' ? user.learnerIds ?? [] : null
    return byTenant(db.busRoutes, tenant!.id)
      .filter((r) => !mine || mine.some((id) => id && r.riders[id] !== undefined))
      .map((r) => ({
        ...r, riderCount: Object.keys(r.riders).length,
        riders: mine ? Object.fromEntries(Object.entries(r.riders).filter(([id]) => mine.includes(id))) : r.riders,
        riderList: (mine ? Object.keys(r.riders).filter((id) => mine.includes(id)) : Object.keys(r.riders)).map((id) => ({ learnerId: id, name: learnerName(db, id), stop: r.riders[id], section: db.sections.find((s) => s.id === db.learners.find((l) => l.id === id)?.sectionId)?.name ?? '' })),
      }))
  })),

  http.put('/api/transport/routes/:id/riders', handle<{ id: string }>(async ({ request, params }) => {
    const { db, user } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const r = db.busRoutes.find((x) => x.id === params.id && x.tenantId === user.tenantId)
    if (!r) throw new ApiError(404, 'Route not found')
    const { learnerId, stop } = (await request.json()) as { learnerId: string; stop: number | null }
    const l = db.learners.find((x) => x.id === learnerId && x.tenantId === user.tenantId)
    if (!l) throw new ApiError(404, 'Learner not found')
    if (stop === null) delete r.riders[learnerId]
    else {
      if (!(stop >= 0 && stop < r.stops.length - 1)) throw new ApiError(400, 'Choose a pick-up stop')
      if (r.riders[learnerId] === undefined && Object.keys(r.riders).length >= r.capacity) throw new ApiError(409, `${r.name} is full (${r.capacity} seats)`)
      db.busRoutes.forEach((x) => { if (x.id !== r.id) delete x.riders[learnerId] }) // one route per learner
      r.riders[learnerId] = stop
    }
    audit(db, user, `${stop === null ? 'Removed' : 'Assigned'} ${l.firstName} ${l.lastName} ${stop === null ? 'from' : 'to'} ${r.name}${stop === null ? '' : ` (${r.stops[stop].name})`}`, 'Transport')
    persist()
    return { ok: true }
  })),

  // ================= Hostel =================
  http.get('/api/hostel', handle(({ request }) => {
    const { db, user, tenant } = auth(request)
    const active = byTenant(db.hostelAllocations, tenant!.id).filter((a) => a.status === 'ACTIVE')
    if (user.role === 'STUDENT' || user.role === 'GUARDIAN') {
      const ids = user.role === 'STUDENT' ? [user.personId] : user.learnerIds ?? []
      return { blocks: [], mine: active.filter((a) => ids.includes(a.learnerId)).map((a) => ({ ...a, learnerName: learnerName(db, a.learnerId), block: db.hostelBlocks.find((b) => b.id === a.blockId) })) }
    }
    requireRole(user, 'INST_ADMIN', 'FACULTY')
    return {
      blocks: byTenant(db.hostelBlocks, tenant!.id).map((b) => {
        const allocs = active.filter((a) => a.blockId === b.id)
        return {
          ...b, beds: b.rooms.reduce((s, r) => s + r.beds, 0), occupied: allocs.length,
          occupants: allocs.map((a) => ({ allocationId: a.id, roomNo: a.roomNo, bed: a.bed, learnerId: a.learnerId, name: learnerName(db, a.learnerId), section: db.sections.find((s) => s.id === db.learners.find((l) => l.id === a.learnerId)?.sectionId)?.name ?? '', from: a.from })),
        }
      }), mine: [],
    }
  })),

  http.post('/api/hostel/allocate', handle(async ({ request }) => {
    const { db, user } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const b = (await request.json()) as { blockId: string; roomNo: string; bed: number; learnerId: string }
    const block = db.hostelBlocks.find((x) => x.id === b.blockId && x.tenantId === user.tenantId)
    const room = block?.rooms.find((r) => r.no === b.roomNo)
    const l = db.learners.find((x) => x.id === b.learnerId && x.tenantId === user.tenantId)
    if (!block || !room || !l) throw new ApiError(404, 'Block, room or learner not found')
    if (!(b.bed >= 1 && b.bed <= room.beds)) throw new ApiError(400, 'Invalid bed')
    if (block.gender !== 'MIXED' && l.gender !== block.gender) throw new ApiError(400, `${block.name} is a ${block.gender === 'M' ? 'men’s' : 'women’s'} residence`)
    if (db.hostelAllocations.some((a) => a.status === 'ACTIVE' && a.blockId === block.id && a.roomNo === room.no && a.bed === b.bed)) throw new ApiError(409, 'That bed is already occupied')
    const prev = db.hostelAllocations.find((a) => a.status === 'ACTIVE' && a.learnerId === l.id)
    if (prev) { prev.status = 'VACATED'; prev.vacatedOn = today() }
    db.hostelAllocations.push({ id: `ha-${Date.now().toString(36)}`, tenantId: user.tenantId, learnerId: l.id, blockId: block.id, roomNo: room.no, bed: b.bed, from: today(), status: 'ACTIVE' })
    audit(db, user, `${prev ? 'Moved' : 'Allotted'} ${l.firstName} ${l.lastName} to ${block.name} room ${room.no} bed ${b.bed}`, 'Hostel')
    persist()
    return { ok: true, moved: !!prev }
  })),

  http.post('/api/hostel/vacate', handle(async ({ request }) => {
    const { db, user } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const { allocationId } = (await request.json()) as { allocationId: string }
    const a = db.hostelAllocations.find((x) => x.id === allocationId && x.tenantId === user.tenantId && x.status === 'ACTIVE')
    if (!a) throw new ApiError(404, 'Allocation not found')
    a.status = 'VACATED'
    a.vacatedOn = today()
    audit(db, user, `Vacated room ${a.roomNo} bed ${a.bed} (${learnerName(db, a.learnerId)})`, 'Hostel')
    persist()
    return { ok: true }
  })),

  // ================= Holistic Progress Card =================
  http.get('/api/hpc/section/:sectionId', handle<{ sectionId: string }>(({ request, params }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN', 'FACULTY')
    const learners = db.learners.filter((l) => l.sectionId === params.sectionId && l.tenantId === tenant!.id && l.status === 'ACTIVE').sort((a, b) => a.rollNo - b.rollNo)
    if (learners[0] && !teachesLearner(db, user, learners[0].id)) throw new ApiError(403, 'You do not teach this section')
    return { term: hpcTerm(db, tenant!), learners: learners.map((l) => { const h = hpcFor(db, tenant!, l.id); return { learnerId: l.id, name: `${l.firstName} ${l.lastName}`, rollNo: l.rollNo, teacherDone: Object.keys(h.teacher).length, selfDone: Object.keys(h.self).length > 0, parentDone: !!h.parentNote } }) }
  })),

  http.get('/api/hpc/:learnerId', handle<{ learnerId: string }>(({ request, params }) => {
    const { db, user, tenant } = auth(request)
    const l = db.learners.find((x) => x.id === params.learnerId)
    if (!l || !canSeeLearner(db, user, l)) throw new ApiError(404, 'Learner not found')
    if (tenant!.type !== 'SCHOOL') throw new ApiError(400, 'The Holistic Progress Card is for school learners')
    return { record: hpcFor(db, tenant!, l.id), learner: { name: `${l.firstName} ${l.lastName}`, section: db.sections.find((s) => s.id === l.sectionId)?.name, level: l.level }, canTeacher: teachesLearner(db, user, l.id), canSelf: user.role === 'STUDENT' && user.personId === l.id, canParent: user.role === 'GUARDIAN' }
  })),

  http.put('/api/hpc/:learnerId/:part', handle<{ learnerId: string; part: string }>(async ({ request, params }) => {
    const { db, user, tenant } = auth(request)
    const l = db.learners.find((x) => x.id === params.learnerId && x.tenantId === tenant!.id)
    if (!l) throw new ApiError(404, 'Learner not found')
    const rec = hpcFor(db, tenant!, l.id)
    const b = (await request.json()) as Partial<HpcRecord>
    if (params.part === 'teacher') {
      if (!teachesLearner(db, user, l.id)) throw new ApiError(403, 'Only this learner’s teachers can assess')
      rec.teacher = b.teacher ?? rec.teacher
      rec.teacherNote = (b.teacherNote ?? rec.teacherNote).slice(0, 1000)
    } else if (params.part === 'self') {
      if (!(user.role === 'STUDENT' && user.personId === l.id)) throw new ApiError(403, 'Only the learner can fill the self-assessment')
      rec.self = b.self ?? rec.self
      rec.selfNote = (b.selfNote ?? rec.selfNote).slice(0, 500)
    } else if (params.part === 'parent') {
      if (!(user.role === 'GUARDIAN' && user.learnerIds?.includes(l.id))) throw new ApiError(403, 'Only the learner’s parent can add feedback')
      rec.parentNote = (b.parentNote ?? '').slice(0, 1000)
      rec.parentSupport = (b.parentSupport ?? '').slice(0, 500)
    } else throw new ApiError(404, 'Unknown section of the card')
    return saveHpc(db, rec)
  })),
]
