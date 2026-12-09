// Staff attendance, recruitment, appraisals, admissions follow-ups, the asset register and hostel blocks for schools.
// New collections live on the stored database as optional fields and are seeded on first use, so existing demo data is kept.
import { http } from 'msw'
import { persist } from './db'
import { ApiError, audit, auth, byTenant, handle, requireRole } from './handlers'
import type { Db } from './seed'
import { canManageDirectory, canSeeDirectory, directoryAccessOf, setDirectoryAccess, type DirectoryAccess, type DirectoryRole } from './directoryAccess'
import type { Staff, Tenant, User } from '@/types'
import {
  BLOOD_GROUPS, bookValue, CANDIDATE_LABEL, type HrProfile, type Appraisal, type AppraisalGoal, type Asset, type AssetCategory, type AssetCondition, type Candidate, type CandidateStage,
  type JobOpening, type OpeningStatus, type StaffAttendance, type StaffAttStatus,
} from '@/lib/peopleTypes'

type PDb = Db & { staffAtt?: StaffAttendance[]; jobOpenings?: JobOpening[]; candidates?: Candidate[]; appraisals?: Appraisal[]; assets?: Asset[]; seeded?: string[] }

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const today = () => iso(new Date())
const addDays = (s: string, n: number) => { const d = new Date(`${s}T12:00:00`); d.setDate(d.getDate() + n); return iso(d) }
const hhmm = (d = new Date()) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
const mins = (t: string) => { const [h, m] = t.split(':').map(Number); return h * 60 + m }
const clock = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
/** Deterministic 0..1 from a string, so the demo looks the same on every load. */
const rnd = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) } return ((h >>> 0) % 10000) / 10000 }
const id = (p: string) => `${p}-${Date.now().toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`
const LATE_AFTER = '08:30'
const cycleOf = (t: Tenant) => t.session ?? (() => { const d = new Date(); const y = d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1; return `${y}–${String(y + 1).slice(2)}` })()
const staffOf = (db: Db, tenantId: string) => db.staff.filter((s) => s.tenantId === tenantId)
const seededOnce = (db: PDb, key: string) => { db.seeded ??= []; if (db.seeded.includes(key)) return false; db.seeded.push(key); return true }
const myStaff = (db: Db, user: User) => db.staff.find((s) => s.id === user.personId && s.tenantId === user.tenantId)
/** A working day follows the school’s own working week (Settings), the same rule leave and payroll use. */
const isWorkday = (t: Tenant, d: string) => t.weekDays.includes(((new Date(`${d}T12:00:00`).getDay() + 6) % 7) + 1)

// ---------------- staff attendance ----------------
export function staffAtt(db: PDb, t: Tenant) {
  db.staffAtt ??= []
  if (seededOnce(db, `att:${t.id}`)) {
    const leave = db.leaveRequests.filter((r) => r.tenantId === t.id && r.status === 'APPROVED')
    const now = mins(hhmm())
    for (let back = 30; back >= 0; back--) {
      const date = addDays(today(), -back)
      if (!isWorkday(t, date)) continue
      for (const s of staffOf(db, t.id)) {
        const r = rnd(`${s.id}${date}`)
        if (leave.some((l) => l.staffId === s.id && l.from <= date && date <= l.to)) { db.staffAtt.push({ id: id('sa'), tenantId: t.id, staffId: s.id, date, status: 'LEAVE', by: 'ADMIN' }); continue }
        if (back === 0 && r > 0.72) continue // some still to arrive or be marked today
        if (r < 0.03) { db.staffAtt.push({ id: id('sa'), tenantId: t.id, staffId: s.id, date, status: 'ABSENT', by: 'ADMIN' }); continue }
        const late = r > 0.9
        const inM = late ? 8 * 60 + 35 + Math.floor(rnd(`${s.id}${date}l`) * 35) : 7 * 60 + 50 + Math.floor(rnd(`${s.id}${date}i`) * 38)
        if (back === 0 && inM > now) continue
        const outM = 15 * 60 + 30 + Math.floor(rnd(`${s.id}${date}o`) * 60)
        db.staffAtt.push({ id: id('sa'), tenantId: t.id, staffId: s.id, date, status: late ? 'LATE' : r < 0.05 ? 'HALF_DAY' : 'PRESENT', in: clock(inM), out: back === 0 ? undefined : clock(outM), by: rnd(`${s.id}${date}b`) > 0.4 ? 'RFID' : 'SELF' })
      }
    }
    persist()
  }
  return db.staffAtt.filter((a) => a.tenantId === t.id)
}
const monthSummary = (recs: StaffAttendance[], workingDays: number) => {
  const c = (s: StaffAttStatus) => recs.filter((r) => r.status === s).length
  const present = c('PRESENT') + c('LATE') + c('HALF_DAY') * 0.5
  return { present: c('PRESENT'), late: c('LATE'), halfDay: c('HALF_DAY'), absent: c('ABSENT'), leave: c('LEAVE'), workingDays, lop: c('ABSENT') + c('HALF_DAY') * 0.5, pct: workingDays ? Math.round(((present + c('LEAVE')) / workingDays) * 100) : null }
}
const workdaysIn = (t: Tenant, month: string, upto = today()) => { const out: string[] = []; for (let d = `${month}-01`; d.startsWith(month) && d <= upto; d = addDays(d, 1)) if (isWorkday(t, d)) out.push(d); return out }

// ---------------- recruitment ----------------
const OPENINGS: [string, string, number, JobOpening['type'], string][] = [
  ['PGT Mathematics', 'Mathematics', 1, 'Full-time', 'Teach Grades 11–12, prepare students for board exams and guide the maths club.'],
  ['PRT English', 'English', 2, 'Full-time', 'Primary English teacher for Grades 1–5 with phonics and reading-programme experience.'],
  ['School counsellor', 'Student support', 1, 'Full-time', 'Wellbeing sessions, one-to-one counselling and career guidance for Grades 8–12.'],
  ['Lab assistant (Science)', 'Science', 1, 'Contract', 'Prepare practicals, maintain lab inventory and safety records.'],
  ['Sports coach (Football)', 'Physical education', 1, 'Part-time', 'After-school football programme and inter-school tournaments.'],
]
const NAMES = ['Ananya Rao', 'Vikram Desai', 'Meera Iyer', 'Rohit Bansal', 'Sneha Kulkarni', 'Arjun Nair', 'Pooja Menon', 'Karthik Reddy', 'Divya Sharma', 'Imran Khan', 'Lakshmi Pillai', 'Sanjay Gupta', 'Nisha Verma', 'Farhan Ali', 'Kavya Joshi', 'Rahul Mehta', 'Tanvi Shah', 'Aditya Singh']
const QUALS = ['M.Sc., B.Ed.', 'M.A., B.Ed.', 'B.Sc., B.Ed.', 'M.Sc. Psychology', 'B.P.Ed.', 'M.Ed.', 'B.Sc.']
const SOURCES: Candidate['source'][] = ['Website', 'Referral', 'Job portal', 'Walk-in', 'Campus drive']
function recruitment(db: PDb, t: Tenant) {
  db.jobOpenings ??= []; db.candidates ??= []
  if (seededOnce(db, `rec:${t.id}`)) {
    OPENINGS.forEach(([title, department, positions, type, description], i) => {
      const op: JobOpening = { id: `${t.id}-job-${i}`, tenantId: t.id, title, department, positions, type, description, status: i === 4 ? 'ON_HOLD' : 'OPEN', postedOn: addDays(today(), -20 - i * 4), closesOn: addDays(today(), 10 + i * 3) }
      db.jobOpenings!.push(op)
      const n = 2 + Math.floor(rnd(op.id) * 3)
      for (let k = 0; k < n; k++) {
        const r = rnd(`${op.id}${k}`)
        const stage: CandidateStage = r < 0.3 ? 'APPLIED' : r < 0.55 ? 'SHORTLISTED' : r < 0.8 ? 'INTERVIEW' : r < 0.9 ? 'OFFERED' : 'REJECTED'
        const name = NAMES[(i * 3 + k) % NAMES.length]
        db.candidates!.push({
          id: `${op.id}-c${k}`, tenantId: t.id, openingId: op.id, name, email: `${name.toLowerCase().replace(/\s+/g, '.')}@example.com`, phone: `+91 9${String(Math.floor(r * 1e9)).padStart(9, '0')}`,
          experience: Math.floor(rnd(`${op.id}${k}x`) * 12), qualification: QUALS[(i + k) % QUALS.length], source: SOURCES[(i + k) % SOURCES.length], stage,
          interviewOn: stage === 'INTERVIEW' ? `${addDays(today(), 1 + k)}T${10 + k}:00` : undefined, rating: ['INTERVIEW', 'OFFERED'].includes(stage) ? 3 + Math.round(r * 2) : undefined,
          notes: [], appliedOn: addDays(today(), -15 + k),
        })
      }
    })
    persist()
  }
  return { openings: db.jobOpenings.filter((o) => o.tenantId === t.id), candidates: db.candidates.filter((c) => c.tenantId === t.id) }
}

// ---------------- appraisals ----------------
const GOALS = ['Student learning outcomes and results', 'Lesson planning and classroom practice', 'Attendance and punctuality', 'Professional development (CPD hours)', 'Contribution to school life and parents']
function appraisals(db: PDb, t: Tenant) {
  db.appraisals ??= []
  const cycle = cycleOf(t)
  const mine = db.appraisals.filter((a) => a.tenantId === t.id && a.cycle === cycle)
  for (const s of staffOf(db, t.id)) {
    if (mine.some((a) => a.staffId === s.id)) continue
    const r = rnd(`${s.id}${cycle}`)
    const status: Appraisal['status'] = r < 0.3 ? 'COMPLETED' : r < 0.55 ? 'MANAGER_REVIEW' : r < 0.8 ? 'SELF_REVIEW' : 'NOT_STARTED'
    const goals: AppraisalGoal[] = GOALS.map((text, i) => {
      const self = status === 'NOT_STARTED' || (status === 'SELF_REVIEW' && i > 2) ? undefined : 3 + Math.round(rnd(`${s.id}g${i}`) * 2)
      return { id: `g${i}`, text, weight: [30, 25, 15, 15, 15][i], self, manager: status === 'COMPLETED' ? Math.max(2, Math.min(5, (self ?? 3) + Math.round(rnd(`${s.id}m${i}`) * 2 - 1))) : undefined }
    })
    const a: Appraisal = { id: `${s.id}-ap-${cycle}`, tenantId: t.id, staffId: s.id, cycle, status, goals, selfNote: status === 'NOT_STARTED' ? '' : 'Focused on remedial groups this year and started a weekly reading circle.', managerNote: status === 'COMPLETED' ? 'Consistent and well-prepared; keep mentoring newer colleagues.' : '', updatedAt: addDays(today(), -Math.floor(r * 30)) }
    if (status === 'COMPLETED') a.final = finalScore(a.goals)
    db.appraisals.push(a); mine.push(a)
  }
  return mine
}
const finalScore = (goals: AppraisalGoal[]) => { const w = goals.reduce((s, g) => s + (g.manager ? g.weight : 0), 0); return w ? Math.round((goals.reduce((s, g) => s + (g.manager ?? 0) * g.weight, 0) / w) * 10) / 10 : undefined }

// ---------------- assets ----------------
const ASSET_SEED: [string, AssetCategory, string, number, number, number][] = [
  ['Student desk-bench (double)', 'Furniture', 'Block A · classrooms', 4800, 10, 0], ['Teacher table and chair', 'Furniture', 'Block A · staff room', 9500, 10, 0],
  ['Interactive smart board 75"', 'IT & electronics', 'Grade 10-A', 145000, 6, 1], ['Desktop computer (i5)', 'IT & electronics', 'Computer lab', 42000, 5, 2],
  ['Laptop (staff)', 'IT & electronics', 'Staff room', 58000, 4, 1], ['LCD projector', 'IT & electronics', 'Auditorium', 65000, 6, 3],
  ['Wi-Fi access point', 'IT & electronics', 'Corridor · 1st floor', 18000, 5, 0], ['Compound microscope', 'Lab equipment', 'Biology lab', 14500, 10, 2],
  ['Physics experiment kit', 'Lab equipment', 'Physics lab', 32000, 8, 1], ['Fume hood', 'Lab equipment', 'Chemistry lab', 185000, 15, 4],
  ['Football goal posts (pair)', 'Sports', 'Main ground', 76000, 10, 3], ['Table tennis table', 'Sports', 'Indoor sports hall', 28000, 8, 2],
  ['School bus (40-seater)', 'Vehicles', 'Transport yard', 2650000, 12, 4], ['Library book shelf (steel)', 'Library & AV', 'Library', 16500, 15, 3],
  ['PA system with mics', 'Library & AV', 'Assembly area', 54000, 7, 2], ['Water cooler with RO', 'Other', 'Ground floor', 46000, 7, 1],
  ['Generator 62.5 kVA', 'Other', 'Utility block', 780000, 15, 5], ['Visitor sign-in tablet', 'IT & electronics', 'Front office', 24000, 4, 1],
]
const STAFF_ROOMS = ['Computer lab', 'Staff room', 'Front office']
function assets(db: PDb, t: Tenant) {
  db.assets ??= []
  if (seededOnce(db, `assets:${t.id}`)) {
    const staff = staffOf(db, t.id)
    ASSET_SEED.forEach(([name, category, location, cost, lifeYears, age], i) => {
      const r = rnd(`${t.id}${name}`)
      const condition: AssetCondition = r < 0.12 ? 'NEEDS_REPAIR' : r < 0.35 ? 'FAIR' : 'GOOD'
      db.assets!.push({ id: `${t.id}-ast-${i}`, tenantId: t.id, tag: `AST-${String(i + 1).padStart(4, '0')}`, name, category, location, condition, cost, lifeYears, purchasedOn: addDays(today(), -Math.round((age + r) * 365)), assignedTo: STAFF_ROOMS.includes(location) && staff[i % staff.length] ? staff[i % staff.length].name : undefined, vendor: ['Sharma Furnishers', 'TechWorld Systems', 'LabCare Scientific', 'Sports Arena', 'Tata Motors dealer'][i % 5], lastAudit: r > 0.3 ? addDays(today(), -Math.round(r * 200)) : undefined })
    })
    persist()
  }
  return db.assets.filter((a) => a.tenantId === t.id)
}

// ---------------- admissions follow-ups ----------------
export function counsellors(db: Db, t: Tenant) {
  const admins = db.users.filter((u) => u.tenantId === t.id && u.role === 'INST_ADMIN').map((u) => u.name)
  const office = staffOf(db, t.id).filter((s) => /admin|office|admission|counsel/i.test(`${s.department} ${s.designation}`)).map((s) => s.name)
  const pool = [...new Set([...admins, ...office, ...staffOf(db, t.id).slice(0, 3).map((s) => s.name)])]
  return pool.slice(0, 5)
}
function followUps(db: PDb, t: Tenant) {
  const open = db.applications.filter((a) => a.tenantId === t.id && !['ENROLLED', 'REJECTED'].includes(a.stage))
  if (seededOnce(db, `fu:${t.id}`)) {
    const people = counsellors(db, t)
    open.forEach((a, i) => { const r = rnd(a.id); if (r < 0.85) { a.followUpOn ??= addDays(today(), Math.round(r * 10) - 3); a.counsellor ??= people[i % people.length] } })
    persist()
  }
  return open
}

export const peopleHandlers = [
  // ---------- staff attendance ----------
  http.get('/api/hr/attendance', handle(({ request, url }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN', 'FACULTY')
    const recs = staffAtt(db as PDb, tenant!)
    const date = url.searchParams.get('date') ?? today()
    const me = myStaff(db, user)
    const asked = url.searchParams.get('month') ?? ''
    const month = /^\d{4}-\d{2}$/.test(asked) && asked <= today().slice(0, 7) ? asked : today().slice(0, 7)
    const mineRecs = me ? recs.filter((r) => r.staffId === me.id && r.date.startsWith(month)) : []
    const self = me ? { staffId: me.id, monthKey: month, days: workdaysIn(tenant!, month), today: recs.find((r) => r.staffId === me.id && r.date === today()) ?? null, month: mineRecs.sort((a, b) => b.date.localeCompare(a.date)), summary: monthSummary(mineRecs, workdaysIn(tenant!, month).length) } : null
    if (user.role !== 'INST_ADMIN' || url.searchParams.get('self') === '1') return { lateAfter: LATE_AFTER, self }
    const onLeave = db.leaveRequests.filter((r) => r.tenantId === tenant!.id && r.status === 'APPROVED' && r.from <= date && date <= r.to)
    const rows = staffOf(db, tenant!.id).map((s) => { const r = recs.find((x) => x.staffId === s.id && x.date === date); return { staffId: s.id, name: s.name, designation: s.designation, department: s.department, photo: s.photo, status: r?.status ?? (onLeave.some((l) => l.staffId === s.id) ? 'LEAVE' : null), in: r?.in, out: r?.out, by: r?.by } })
    const n = (st: StaffAttStatus | null) => rows.filter((r) => r.status === st).length
    return { date, lateAfter: LATE_AFTER, workday: isWorkday(tenant!, date), rows, summary: { total: rows.length, present: n('PRESENT') + n('HALF_DAY'), late: n('LATE'), absent: n('ABSENT'), leave: n('LEAVE'), unmarked: n(null) }, self }
  })),
  http.get('/api/hr/attendance/month', handle(({ request, url }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const month = url.searchParams.get('month') ?? today().slice(0, 7)
    const recs = staffAtt(db as PDb, tenant!).filter((r) => r.date.startsWith(month))
    const days = workdaysIn(tenant!, month)
    return { month, days, rows: staffOf(db, tenant!.id).map((s) => { const mine = recs.filter((r) => r.staffId === s.id); return { staffId: s.id, name: s.name, designation: s.designation, ...monthSummary(mine, days.length), marks: Object.fromEntries(mine.map((r) => [r.date, r.status])) } }) }
  })),
  http.put('/api/hr/attendance', handle(async ({ request }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const b = (await request.json()) as { date: string; staffId?: string; status: StaffAttStatus | null; all?: boolean }
    const recs = staffAtt(db as PDb, tenant!)
    const pdb = db as PDb
    const targets = b.all ? staffOf(db, tenant!.id).filter((s) => !recs.some((r) => r.staffId === s.id && r.date === b.date)).map((s) => s.id) : [b.staffId!]
    for (const sid of targets) {
      if (!db.staff.some((s) => s.id === sid && s.tenantId === tenant!.id)) throw new ApiError(404, 'Staff member not found')
      const ex = pdb.staffAtt!.find((r) => r.staffId === sid && r.date === b.date)
      if (b.status === null) { if (ex) pdb.staffAtt = pdb.staffAtt!.filter((r) => r !== ex); continue }
      if (ex) { ex.status = b.status; ex.by = 'ADMIN' } else pdb.staffAtt!.push({ id: id('sa'), tenantId: tenant!.id, staffId: sid, date: b.date, status: b.status, by: 'ADMIN' })
    }
    audit(db, user, b.all ? `Marked ${targets.length} staff present for ${b.date}` : `Set staff attendance for ${b.date}`, 'StaffAttendance')
    persist()
    return { ok: true, count: targets.length }
  })),
  http.post('/api/hr/attendance/check', handle(({ request }) => {
    const { db, user, tenant } = auth(request)
    const me = myStaff(db, user)
    if (!me) throw new ApiError(403, 'Only staff can check in')
    staffAtt(db as PDb, tenant!)
    const pdb = db as PDb
    const now = hhmm()
    const ex = pdb.staffAtt!.find((r) => r.staffId === me.id && r.date === today())
    if (ex?.out) throw new ApiError(409, 'You have already checked out today')
    if (ex && ex.in) { ex.out = now; persist(); return { action: 'out', at: now } }
    const status: StaffAttStatus = mins(now) > mins(LATE_AFTER) ? 'LATE' : 'PRESENT'
    if (ex) { ex.in = now; ex.status = status; ex.by = 'SELF' } else pdb.staffAtt!.push({ id: id('sa'), tenantId: tenant!.id, staffId: me.id, date: today(), status, in: now, by: 'SELF' })
    persist()
    return { action: 'in', at: now, late: status === 'LATE' }
  })),

  // ---------- recruitment ----------
  http.get('/api/hr/recruitment', handle(({ request }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const { openings, candidates } = recruitment(db as PDb, tenant!)
    return {
      openings: openings.sort((a, b) => b.postedOn.localeCompare(a.postedOn)).map((o) => { const c = candidates.filter((x) => x.openingId === o.id); return { ...o, applicants: c.length, inProcess: c.filter((x) => !['HIRED', 'REJECTED'].includes(x.stage)).length, hired: c.filter((x) => x.stage === 'HIRED').length } }),
      candidates: candidates.sort((a, b) => b.appliedOn.localeCompare(a.appliedOn)),
    }
  })),
  http.post('/api/hr/recruitment/openings', handle(async ({ request }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const b = (await request.json()) as Partial<JobOpening>
    if (!b.title?.trim() || !b.department?.trim()) throw new ApiError(400, 'Title and department are required')
    recruitment(db as PDb, tenant!)
    const op: JobOpening = { id: id('job'), tenantId: tenant!.id, title: b.title.trim().slice(0, 80), department: b.department.trim().slice(0, 60), positions: Math.max(1, Math.min(50, Number(b.positions) || 1)), type: b.type ?? 'Full-time', status: 'OPEN', postedOn: today(), closesOn: b.closesOn || addDays(today(), 21), description: (b.description ?? '').slice(0, 600) }
    ;(db as PDb).jobOpenings!.push(op)
    audit(db, user, `Posted opening: ${op.title}`, 'Recruitment')
    persist()
    return op
  })),
  http.put('/api/hr/recruitment/openings/:id', handle<{ id: string }>(async ({ request, params }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const { status } = (await request.json()) as { status: OpeningStatus }
    const op = recruitment(db as PDb, tenant!).openings.find((o) => o.id === params.id)
    if (!op) throw new ApiError(404, 'Opening not found')
    op.status = status
    persist()
    return op
  })),
  http.post('/api/hr/recruitment/candidates', handle(async ({ request }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const b = (await request.json()) as Partial<Candidate>
    const { openings } = recruitment(db as PDb, tenant!)
    if (!b.name?.trim() || !openings.some((o) => o.id === b.openingId)) throw new ApiError(400, 'Name and opening are required')
    const c: Candidate = { id: id('cand'), tenantId: tenant!.id, openingId: b.openingId!, name: b.name.trim().slice(0, 80), email: b.email?.trim() ?? '', phone: b.phone?.trim() ?? '', experience: Math.max(0, Number(b.experience) || 0), qualification: b.qualification?.trim() ?? '', source: b.source ?? 'Website', stage: 'APPLIED', notes: [], appliedOn: today() }
    ;(db as PDb).candidates!.push(c)
    persist()
    return c
  })),
  http.put('/api/hr/recruitment/candidates/:id', handle<{ id: string }>(async ({ request, params }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const b = (await request.json()) as { stage?: CandidateStage; interviewOn?: string | null; rating?: number; note?: string }
    const { openings, candidates } = recruitment(db as PDb, tenant!)
    const c = candidates.find((x) => x.id === params.id)
    if (!c) throw new ApiError(404, 'Candidate not found')
    const at = new Date().toISOString()
    if (b.interviewOn !== undefined) c.interviewOn = b.interviewOn || undefined
    if (b.rating) c.rating = Math.max(1, Math.min(5, b.rating))
    if (b.note?.trim()) c.notes.unshift({ at, by: user.name, text: b.note.trim().slice(0, 500) })
    let staffId: string | undefined
    if (b.stage && b.stage !== c.stage) {
      c.notes.unshift({ at, by: user.name, text: `Moved to ${CANDIDATE_LABEL[b.stage]}` })
      c.stage = b.stage
      if (b.stage === 'HIRED' && !c.staffId) {
        const op = openings.find((o) => o.id === c.openingId)
        const n = staffOf(db, tenant!.id).length + 1
        const s: Staff = { id: `${tenant!.id}-staff-new-${Date.now().toString(36)}`, tenantId: tenant!.id, employeeNo: `EMP-${String(1000 + n)}`, name: c.name, email: c.email, phone: c.phone, designation: op?.title ?? 'Staff', department: op?.department ?? 'General', qualification: c.qualification, courseIds: [], isSupervisor: false, joinedOn: addDays(today(), 14) }
        db.staff.push(s)
        c.staffId = staffId = s.id
        audit(db, user, `Hired ${c.name} as ${s.designation} — added to staff`, 'Recruitment')
      }
    }
    persist()
    return { ...c, staffId: staffId ?? c.staffId }
  })),

  // ---------- appraisals ----------
  http.get('/api/hr/appraisals', handle(({ request }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN', 'FACULTY')
    const list = appraisals(db as PDb, tenant!)
    const recs = staffAtt(db as PDb, tenant!)
    const facts = (sid: string) => { const mine = recs.filter((r) => r.staffId === sid); const ok = mine.filter((r) => r.status !== 'ABSENT').length; return { attendancePct: mine.length ? Math.round((ok / mine.length) * 100) : null, lateDays: mine.filter((r) => r.status === 'LATE').length, leaveDays: db.leaveRequests.filter((l) => l.staffId === sid && l.status === 'APPROVED').reduce((s, l) => s + l.days, 0) } }
    const view = (a: Appraisal) => { const s = db.staff.find((x) => x.id === a.staffId); return { ...a, name: s?.name ?? '', designation: s?.designation ?? '', department: s?.department ?? '', photo: s?.photo, facts: facts(a.staffId) } }
    const me = myStaff(db, user)
    const mine = me ? list.find((a) => a.staffId === me.id) : undefined
    return { cycle: cycleOf(tenant!), mine: mine ? view(mine) : null, all: user.role === 'INST_ADMIN' ? list.map(view).sort((a, b) => a.name.localeCompare(b.name)) : [] }
  })),
  http.put('/api/hr/appraisals/:id', handle<{ id: string }>(async ({ request, params }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN', 'FACULTY')
    const b = (await request.json()) as { ratings?: Record<string, number>; note?: string; submit?: boolean }
    const a = appraisals(db as PDb, tenant!).find((x) => x.id === params.id)
    if (!a) throw new ApiError(404, 'Appraisal not found')
    const own = myStaff(db, user)?.id === a.staffId
    const asReviewer = user.role === 'INST_ADMIN' && !own
    if (!asReviewer && !own) throw new ApiError(403, 'You can only review your own appraisal')
    if (a.status === 'COMPLETED') throw new ApiError(409, 'This appraisal is already completed')
    if (!asReviewer && a.status === 'MANAGER_REVIEW') throw new ApiError(409, 'Your self review is with the reviewer')
    for (const g of a.goals) { const v = b.ratings?.[g.id]; if (v) { if (asReviewer) g.manager = Math.max(1, Math.min(5, v)); else g.self = Math.max(1, Math.min(5, v)) } }
    if (b.note !== undefined) { if (asReviewer) a.managerNote = b.note.slice(0, 1000); else a.selfNote = b.note.slice(0, 1000) }
    if (!asReviewer && a.status === 'NOT_STARTED') a.status = 'SELF_REVIEW'
    if (b.submit) {
      if (asReviewer) { if (a.goals.some((g) => !g.manager)) throw new ApiError(400, 'Rate every goal before completing'); a.status = 'COMPLETED'; a.final = finalScore(a.goals) }
      else { if (a.goals.some((g) => !g.self)) throw new ApiError(400, 'Rate every goal before submitting'); a.status = 'MANAGER_REVIEW' }
    }
    a.updatedAt = today()
    audit(db, user, `${b.submit ? (asReviewer ? 'Completed' : 'Submitted') : 'Updated'} appraisal (${a.cycle})`, 'Appraisal')
    persist()
    return a
  })),

  // ---------- admissions follow-ups ----------
  http.get('/api/admission-follow-ups', handle(({ request }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const open = followUps(db as PDb, tenant!)
    const t = today(); const week = addDays(t, 7)
    const row = (a: (typeof open)[number]) => ({ id: a.id, number: a.number, applicantName: a.applicantName, guardianName: a.guardianName, phone: a.phone, stage: a.stage, source: a.source, followUpOn: a.followUpOn, counsellor: a.counsellor, lastNote: a.notes[0]?.text, program: db.programs.find((p) => p.id === a.programId)?.name ?? '' })
    const all = byTenant(db.applications, tenant!.id)
    const sources = [...new Set(all.map((a) => a.source))].map((s) => { const list = all.filter((a) => a.source === s); const enrolled = list.filter((a) => a.stage === 'ENROLLED').length; return { source: s, leads: list.length, enrolled, open: list.filter((a) => !['ENROLLED', 'REJECTED'].includes(a.stage)).length, rate: list.length ? Math.round((enrolled / list.length) * 100) : 0 } }).sort((a, b) => b.leads - a.leads)
    const people = counsellors(db, tenant!)
    return {
      overdue: open.filter((a) => a.followUpOn && a.followUpOn < t).sort((a, b) => a.followUpOn!.localeCompare(b.followUpOn!)).map(row),
      today: open.filter((a) => a.followUpOn === t).map(row),
      upcoming: open.filter((a) => a.followUpOn && a.followUpOn > t && a.followUpOn <= week).sort((a, b) => a.followUpOn!.localeCompare(b.followUpOn!)).map(row),
      unplanned: open.filter((a) => !a.followUpOn).map(row),
      counsellors: people.map((name) => ({ name, open: open.filter((a) => a.counsellor === name).length, due: open.filter((a) => a.counsellor === name && a.followUpOn && a.followUpOn <= t).length })),
      sources,
    }
  })),
  http.put('/api/admission-follow-ups/:id', handle<{ id: string }>(async ({ request, params }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const b = (await request.json()) as { followUpOn?: string | null; counsellor?: string; done?: string }
    const a = db.applications.find((x) => x.id === params.id && x.tenantId === tenant!.id)
    if (!a) throw new ApiError(404, 'Application not found')
    if (b.counsellor !== undefined) a.counsellor = b.counsellor || undefined
    if (b.followUpOn !== undefined) a.followUpOn = b.followUpOn || undefined
    if (b.done?.trim()) a.notes.unshift({ at: new Date().toISOString(), by: user.name, text: `Follow-up: ${b.done.trim().slice(0, 400)}` })
    a.updatedAt = new Date().toISOString()
    persist()
    return { ok: true }
  })),

  // ---------- asset register ----------
  http.get('/api/assets', handle(({ request }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    return { currency: tenant!.currency, items: assets(db as PDb, tenant!).map((a) => ({ ...a, bookValue: bookValue(a) })).sort((a, b) => a.tag.localeCompare(b.tag)) }
  })),
  http.post('/api/assets', handle(async ({ request }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const b = (await request.json()) as Partial<Asset> & { quantity?: number }
    if (!b.name?.trim() || !b.category) throw new ApiError(400, 'Name and category are required')
    const list = assets(db as PDb, tenant!)
    const qty = Math.max(1, Math.min(200, Number(b.quantity) || 1))
    let n = list.reduce((m, a) => Math.max(m, Number(a.tag.replace(/\D/g, '')) || 0), 0)
    const made: Asset[] = []
    for (let k = 0; k < qty; k++) {
      const a: Asset = { id: id('ast'), tenantId: tenant!.id, tag: `AST-${String(++n).padStart(4, '0')}`, name: b.name.trim().slice(0, 80), category: b.category, location: b.location?.trim() || 'Store room', condition: 'GOOD', purchasedOn: b.purchasedOn || today(), cost: Math.max(0, Number(b.cost) || 0), lifeYears: Math.max(1, Number(b.lifeYears) || 5), vendor: b.vendor?.trim(), assignedTo: b.assignedTo?.trim() || undefined, lastAudit: today() }
      ;(db as PDb).assets!.push(a); made.push(a)
    }
    audit(db, user, `Added ${qty} × ${b.name.trim()} to the asset register`, 'Asset')
    persist()
    return { created: made.length }
  })),
  http.put('/api/assets/:id', handle<{ id: string }>(async ({ request, params }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const b = (await request.json()) as Partial<Pick<Asset, 'location' | 'condition' | 'assignedTo' | 'notes'>> & { audit?: boolean }
    const a = assets(db as PDb, tenant!).find((x) => x.id === params.id)
    if (!a) throw new ApiError(404, 'Asset not found')
    if (b.location !== undefined) a.location = b.location.trim().slice(0, 80) || a.location
    if (b.condition) a.condition = b.condition
    if (b.assignedTo !== undefined) a.assignedTo = b.assignedTo.trim() || undefined
    if (b.notes !== undefined) a.notes = b.notes.slice(0, 400)
    if (b.audit) a.lastAudit = today()
    audit(db, user, `Updated asset ${a.tag}${b.condition ? ` (${b.condition.toLowerCase().replace('_', ' ')})` : ''}`, 'Asset')
    persist()
    return { ...a, bookValue: bookValue(a) }
  })),

  // ---------- hostel blocks (boarding schools too) ----------
  http.post('/api/hostel/blocks', handle(async ({ request }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const b = (await request.json()) as { name: string; gender: 'M' | 'F' | 'MIXED'; warden: string; floors: number; roomsPerFloor: number; bedsPerRoom: number }
    if (!b.name?.trim()) throw new ApiError(400, 'Give the block a name')
    const floors = Math.max(1, Math.min(10, Number(b.floors) || 1)); const per = Math.max(1, Math.min(40, Number(b.roomsPerFloor) || 1)); const beds = Math.max(1, Math.min(12, Number(b.bedsPerRoom) || 1))
    const rooms = Array.from({ length: floors * per }, (_, i) => { const f = Math.floor(i / per); return { no: `${f + 1}${String((i % per) + 1).padStart(2, '0')}`, floor: f + 1, beds } })
    db.hostelBlocks.push({ id: id('hb'), tenantId: tenant!.id, name: b.name.trim().slice(0, 60), gender: b.gender ?? 'MIXED', warden: b.warden?.trim() ?? '', rooms })
    audit(db, user, `Added hostel block ${b.name.trim()} (${rooms.length} rooms)`, 'Hostel')
    persist()
    return { ok: true, rooms: rooms.length }
  })),
]

// ---------- staff directory (every role in the institution) ----------
peopleHandlers.push(
  http.get('/api/staff/directory', handle(({ request }) => {
    const { db, user, tenant } = auth(request)
    if (!tenant) throw new ApiError(403, 'Pick an institution first')
    if (!canSeeDirectory(db, user)) throw new ApiError(403, 'The staff list is only open to HR and the people the school has shared it with')
    return staffOf(db, tenant.id).map((s) => {
      const subjects = [...new Set(s.courseIds.map((cid) => db.courses.find((c) => c.id === cid)?.name).filter((n): n is string => !!n))].sort()
      const periods = db.slots.filter((x) => x.staffId === s.id).length
      return { id: s.id, name: s.name, employeeNo: s.employeeNo, designation: s.designation, department: s.department || 'General', qualification: s.qualification, email: s.email, phone: s.phone, joinedOn: s.joinedOn, subjects, periods, teaching: subjects.length > 0 || periods > 0, me: s.id === user.personId }
    }).sort((a, b) => a.name.localeCompare(b.name))
  })),
)

/** Loss-of-pay days from the attendance register for one month: each absence is a full day, each half day is half. */
export function attendanceLopDays(db: Db, t: Tenant, staffId: string, month: string, skip: (date: string) => boolean = () => false) {
  return staffAtt(db as PDb, t).filter((r) => r.staffId === staffId && r.date.startsWith(month) && isWorkday(t, r.date) && !skip(r.date))
    .reduce((n, r) => n + (r.status === 'ABSENT' ? 1 : r.status === 'HALF_DAY' ? 0.5 : 0), 0)
}

peopleHandlers.push(
  http.get('/api/staff/directory/access', handle(({ request }) => {
    const { db, user, tenant } = auth(request)
    if (!tenant || !canManageDirectory(db, user)) throw new ApiError(403, 'Only HR administrators can change who sees the staff list')
    return { ...directoryAccessOf(db, tenant.id), staff: staffOf(db, tenant.id).map((s) => ({ id: s.id, name: s.name, designation: s.designation, department: s.department })).sort((a, b) => a.name.localeCompare(b.name)) }
  })),
  http.put('/api/staff/directory/access', handle(async ({ request }) => {
    const { db, user, tenant } = auth(request)
    if (!tenant || !canManageDirectory(db, user)) throw new ApiError(403, 'Only HR administrators can change who sees the staff list')
    const b = (await request.json()) as Partial<DirectoryAccess>
    const ok: DirectoryRole[] = ['FACULTY', 'STUDENT', 'GUARDIAN']
    const ids = new Set(staffOf(db, tenant.id).map((s) => s.id))
    const next: DirectoryAccess = { roles: (b.roles ?? []).filter((r) => ok.includes(r)), staffIds: (b.staffIds ?? []).filter((id) => ids.has(id)) }
    setDirectoryAccess(db, tenant.id, next)
    audit(db, user, `Staff list shared with: ${[...next.roles.map((r) => ({ FACULTY: 'all teachers', STUDENT: 'students', GUARDIAN: 'parents' })[r]), next.staffIds.length ? `${next.staffIds.length} named staff` : ''].filter(Boolean).join(', ') || 'HR only'}`, 'HR')
    persist()
    return next
  })),
)

// ---------- My HR (a staff member's own hub) ----------
type HDb = PDb & { hrProfiles?: HrProfile[] }
const RELATIONS = ['Spouse', 'Father', 'Mother', 'Brother', 'Sister']
export function hrProfile(db: HDb, t: Tenant, s: Staff): HrProfile {
  db.hrProfiles ??= []
  let p = db.hrProfiles.find((x) => x.staffId === s.id)
  if (!p) {
    const r = rnd(`${s.id}hr`)
    const year = 1970 + Math.floor(r * 28)
    p = { staffId: s.id, tenantId: t.id, dob: `${year}-${String(1 + Math.floor(rnd(`${s.id}m`) * 12)).padStart(2, '0')}-${String(1 + Math.floor(rnd(`${s.id}d`) * 28)).padStart(2, '0')}`, bloodGroup: BLOOD_GROUPS[Math.floor(r * BLOOD_GROUPS.length)],
      address: '', emergencyName: '', emergencyRelation: RELATIONS[Math.floor(rnd(`${s.id}rel`) * RELATIONS.length)], emergencyPhone: '',
      bankName: t.country === 'AE' ? 'Emirates NBD' : ['State Bank of India', 'HDFC Bank', 'ICICI Bank', 'Canara Bank'][Math.floor(r * 4)], bankLast4: String(1000 + Math.floor(rnd(`${s.id}b`) * 8999)),
      idLabel: t.country === 'AE' ? 'Emirates ID' : 'PAN', idLast4: String(1000 + Math.floor(rnd(`${s.id}i`) * 8999)) }
    db.hrProfiles.push(p)
  }
  return p
}

peopleHandlers.push(
  http.get('/api/hr/me', handle(({ request }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN', 'FACULTY')
    const s = myStaff(db, user)
    if (!s || !tenant) throw new ApiError(404, 'Your account is not linked to a staff record')
    const hdb = db as HDb
    const t = tenant
    const month = today().slice(0, 7)
    const recs = staffAtt(hdb, t).filter((r) => r.staffId === s.id)
    const monthRecs = recs.filter((r) => r.date.startsWith(month))
    const days = workdaysIn(t, month)
    let streak = 0
    for (const d of [...workdaysIn(t, month)].reverse()) { const r = recs.find((x) => x.date === d); if (!r) { if (d === today()) continue; break } if (r.status === 'PRESENT') streak++; else if (r.status !== 'LEAVE') break }
    const sections = db.sections.filter((x) => x.tenantId === t.id)
    const teaches = [...new Set(db.slots.filter((x) => x.staffId === s.id).map((x) => sections.find((y) => y.id === x.sectionId)?.name).filter((n): n is string => !!n))].sort()
    const classTeacherOf = sections.filter((x) => x.classTeacherId === s.id).map((x) => x.name)
    const head = db.users.find((u) => u.tenantId === t.id && u.role === 'INST_ADMIN' && !u.roleId && u.personId !== s.id)
    const ap = appraisals(hdb, t).find((a) => a.staffId === s.id)
    const sal = db.salaries.find((x) => x.staffId === s.id)
    const runs = db.payrollRuns.filter((r) => r.tenantId === t.id && r.status === 'FINALISED').sort((a, b) => a.month.localeCompare(b.month))
    const paid = runs.map((r) => ({ month: r.month, net: r.payslips.find((p) => p.staffId === s.id)?.net })).filter((x): x is { month: string; net: number } => x.net !== undefined)
    const fyStart = (() => { const d = new Date(); const y = d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1; return t.country === 'IN' ? `${y}-04` : `${d.getFullYear()}-01` })()
    const monthlyGross = sal ? sal.basic * (1 + (sal.hraPct + sal.daPct) / 100) + sal.special : 0
    const leaveAhead = db.leaveRequests.filter((l) => l.staffId === s.id && l.status === 'APPROVED' && l.to >= today()).sort((a, b) => a.from.localeCompare(b.from))[0]
    return {
      profile: { staffId: s.id, name: s.name, employeeNo: s.employeeNo, designation: s.designation, department: s.department, qualification: s.qualification, email: s.email, phone: s.phone, joinedOn: s.joinedOn,
        subjects: [...new Set(s.courseIds.map((cid) => db.courses.find((c) => c.id === cid)?.name).filter((n): n is string => !!n))].sort(), periods: db.slots.filter((x) => x.staffId === s.id).length, teaches, classTeacherOf, reportsTo: head ? { name: head.name, title: head.title ?? 'Principal' } : null },
      personal: hrProfile(hdb, t, s),
      attendance: { month, days, marks: Object.fromEntries(monthRecs.map((r) => [r.date, r.status])), summary: monthSummary(monthRecs, workdaysIn(t, month).length), streak, lateAfter: LATE_AFTER },
      appraisal: ap ? { status: ap.status, final: ap.final, cycle: ap.cycle, goals: ap.goals.length, selfRated: ap.goals.filter((g) => g.self).length } : null,
      pay: { currency: sal?.currency ?? t.currency, monthlyGross: Math.round(monthlyGross), annualCtc: Math.round(monthlyGross * 12), trend: paid.slice(-6), ytdNet: Math.round(paid.filter((p) => p.month >= fyStart).reduce((a, p) => a + p.net, 0)) },
      holidays: db.events.filter((e) => e.tenantId === t.id && e.kind === 'HOLIDAY' && (e.endDate ?? e.date) >= today()).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 4).map((e) => ({ title: e.title, date: e.date, endDate: e.endDate })),
      nextLeave: leaveAhead ? { type: leaveAhead.type, from: leaveAhead.from, to: leaveAhead.to, days: leaveAhead.days } : null,
    }
  })),
  http.put('/api/hr/me/profile', handle(async ({ request }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN', 'FACULTY')
    const s = myStaff(db, user)
    if (!s || !tenant) throw new ApiError(404, 'Your account is not linked to a staff record')
    const b = (await request.json()) as Partial<HrProfile> & { phone?: string }
    const p = hrProfile(db as HDb, tenant, s)
    const clip = (v: unknown, n: number) => (typeof v === 'string' ? v.trim().slice(0, n) : undefined)
    if (b.phone !== undefined) s.phone = clip(b.phone, 20) ?? s.phone
    if (b.dob !== undefined) p.dob = /^\d{4}-\d{2}-\d{2}$/.test(b.dob) ? b.dob : p.dob
    if (b.bloodGroup !== undefined) p.bloodGroup = BLOOD_GROUPS.includes(b.bloodGroup) ? b.bloodGroup : p.bloodGroup
    if (b.gender !== undefined) p.gender = b.gender
    for (const k of ['address', 'emergencyName', 'emergencyRelation', 'emergencyPhone'] as const) if (b[k] !== undefined) p[k] = clip(b[k], k === 'address' ? 200 : 60)
    p.updatedAt = new Date().toISOString()
    audit(db, user, 'Updated own personal details', 'HR')
    persist()
    return p
  })),
)
