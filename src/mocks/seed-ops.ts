// Phase 2b demo data: salaries, leave, a finalised payroll run, bus routes, hostels and Holistic Progress Cards.
import type { Db } from './seed'
import { computePayslip, workingDaysIn } from '@/lib/payroll'
import type { BusStop, HpcDomain, HpcLevel, LeaveRequest, Tenant } from '@/types'

let rand = mulberry32(31)
function mulberry32(seed: number) {
  return () => {
    seed |= 0
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const addDays = (now: Date, n: number) => { const d = new Date(now); d.setDate(d.getDate() + n); return iso(d) }
export const monthKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`

function salaryFor(t: Tenant, designation: string) {
  const d = designation.toLowerCase()
  if (t.country === 'AE') {
    const basic = d.includes('chancellor') ? 45000 : d.startsWith('professor') ? 28000 : d.includes('associate') ? 22000 : 16000
    return { basic, hraPct: 0, daPct: 0, special: Math.round(basic * 0.6), currency: 'AED' }
  }
  const basic = d.includes('principal') || d.includes('director') ? 95000 : d.includes('professor & hod') ? 85000 : d.startsWith('professor') ? 80000
    : d.includes('associate') ? 62000 : d.includes('assistant') ? 48000 : d === 'pgt' ? 42000 : d === 'tgt' ? 34000 : 24000
  return { basic, hraPct: t.city === 'Bengaluru' || t.city === 'Pune' ? 40 : 20, daPct: 10, special: Math.round(basic * 0.15), currency: 'INR' }
}

const BENGALURU: [string, string][] = [['Indiranagar 100 ft Rd', '07:05'], ['Domlur Flyover', '07:13'], ['HAL Old Airport Rd', '07:22'], ['Marathahalli Bridge', '07:34'], ['Kundalahalli Gate', '07:43'], ['Brookefield', '07:51'], ['Greenfield Public School', '08:05']]
const BENGALURU2: [string, string][] = [['Jayanagar 4th Block', '07:00'], ['BTM Layout', '07:12'], ['Silk Board', '07:24'], ['HSR Layout Sector 2', '07:35'], ['Sarjapur Rd', '07:47'], ['Greenfield Public School', '08:05']]
const BENGALURU3: [string, string][] = [['Hebbal', '06:55'], ['Manyata Tech Park', '07:08'], ['KR Puram', '07:25'], ['Mahadevapura', '07:39'], ['Whitefield', '07:52'], ['Greenfield Public School', '08:05']]
const PUNE: [string, string][] = [['Shivajinagar', '07:30'], ['Deccan Gymkhana', '07:40'], ['Kothrud', '07:52'], ['Warje', '08:05'], ['Hinjewadi Phase 1', '08:25'], ['Indus Institute of Technology', '08:40']]
const PUNE2: [string, string][] = [['Pune Station', '07:35'], ['Koregaon Park', '07:47'], ['Viman Nagar', '08:00'], ['Wakad', '08:22'], ['Indus Institute of Technology', '08:40']]
const DUBAI: [string, string][] = [['Dubai Marina', '07:20'], ['JLT Metro', '07:28'], ['Al Barsha 1', '07:40'], ['Mall of the Emirates', '07:47'], ['Al Quoz', '07:58'], ['Meridian Research University', '08:20']]
const DUBAI2: [string, string][] = [['Deira City Centre', '07:25'], ['Al Qusais', '07:38'], ['Mirdif', '07:50'], ['Dubai Silicon Oasis', '08:05'], ['Meridian Research University', '08:20']]

function stopsOf(list: [string, string][]): BusStop[] {
  // lay stops out on a schematic map (0–100 × 0–60) with a gentle wander, ending at campus
  return list.map(([name, time], i) => ({ name, time, x: Math.round(8 + (i / (list.length - 1)) * 84), y: Math.round(30 + Math.sin(i * 1.3 + list.length) * 18 + (rand() - 0.5) * 6) }))
}

export function seedOps(db: Db, now: Date) {
  rand = mulberry32(31)
  // ---- HR ----
  for (const st of db.staff) {
    const t = db.tenants.find((x) => x.id === st.tenantId)!
    db.salaries.push({ staffId: st.id, tenantId: st.tenantId, ...salaryFor(t, st.designation) })
  }
  const types: LeaveRequest['type'][] = ['CASUAL', 'SICK', 'EARNED', 'DUTY', 'CASUAL', 'SICK']
  let n = 0
  for (const t of db.tenants.filter((x) => ['gps', 'iit', 'mru'].includes(x.id))) {
    const staff = db.staff.filter((s) => s.tenantId === t.id)
    const admin = db.users.find((u) => u.tenantId === t.id && u.role === 'INST_ADMIN')!
    staff.forEach((s, i) => {
      if (i % 3) return
      const type = t.country === 'AE' && types[i % types.length] === 'CASUAL' ? 'EARNED' : types[i % types.length]
      const start = -40 + (i % 25)
      const days = 1 + (i % 3)
      n++
      db.leaveRequests.push({ id: `lv-${n}`, tenantId: t.id, staffId: s.id, type, from: addDays(now, start), to: addDays(now, start + days - 1), days, reason: type === 'SICK' ? 'Fever' : type === 'DUTY' ? 'Board exam invigilation duty' : 'Family function', status: 'APPROVED', appliedAt: `${addDays(now, start - 5)}T09:00:00Z`, decidedBy: admin.name, decidedAt: `${addDays(now, start - 4)}T10:00:00Z` })
    })
    // pending requests (one from each demo faculty)
    const fac = db.users.find((u) => u.tenantId === t.id && u.role === 'FACULTY')
    for (const [k, st] of [fac?.personId, staff[4]?.id, staff[7]?.id].filter(Boolean).entries()) {
      n++
      db.leaveRequests.push({ id: `lv-${n}`, tenantId: t.id, staffId: st as string, type: k === 1 ? 'UNPAID' : k === 0 ? (t.country === 'AE' ? 'EARNED' : 'CASUAL') : 'DUTY', from: addDays(now, 3 + k * 4), to: addDays(now, 4 + k * 4), days: 2, reason: k === 0 ? 'Sister’s wedding' : k === 1 ? 'Personal travel' : 'Conference presentation', status: 'PENDING', appliedAt: `${addDays(now, -1 - k)}T09:00:00Z` })
    }
    // last month: finalised payroll
    const last = new Date(now.getFullYear(), now.getMonth() - 1, 1)
    const wd = workingDaysIn(monthKey(last), t.weekDays)
    db.payrollRuns.push({
      id: `pay-${t.id}-${monthKey(last)}`, tenantId: t.id, month: monthKey(last), status: 'FINALISED', createdAt: `${addDays(now, -now.getDate() - 2)}T10:00:00Z`, finalisedAt: `${addDays(now, -now.getDate())}T10:00:00Z`,
      payslips: staff.map((s) => computePayslip(db.salaries.find((x) => x.staffId === s.id)!, t.country, wd, 0)),
    })
  }

  // ---- Transport ----
  const routes: [string, string, [string, string][], string][] = [
    ['gps', 'Route 1 — Indiranagar / Whitefield Rd', BENGALURU, 'KA-03-AB-1234'], ['gps', 'Route 2 — Jayanagar / HSR', BENGALURU2, 'KA-05-CD-5678'], ['gps', 'Route 3 — Hebbal / Whitefield', BENGALURU3, 'KA-04-EF-9012'],
    ['iit', 'Route A — Shivajinagar / Hinjewadi', PUNE, 'MH-12-GH-3456'], ['iit', 'Route B — Station / Wakad', PUNE2, 'MH-12-JK-7890'],
    ['mru', 'Line 1 — Marina / Al Quoz', DUBAI, 'DXB-K-48213'], ['mru', 'Line 2 — Deira / Silicon Oasis', DUBAI2, 'DXB-L-55107'],
  ]
  const drivers = ['Ramesh Gowda', 'Suresh Patil', 'Manjunath K', 'Prakash Jadhav', 'Santosh More', 'Abdul Rahman', 'Joseph Mathew']
  routes.forEach(([tid, name, list, vehicle], i) => {
    db.busRoutes.push({ id: `bus-${tid}-${i + 1}`, tenantId: tid, name, vehicleNo: vehicle, driver: drivers[i], driverPhone: tid === 'mru' ? `+971 50 ${4100000 + i * 1371}` : `+91 98${45000000 + i * 23117}`, capacity: tid === 'gps' ? 52 : 50, stops: stopsOf(list), riders: {} })
  })
  for (const t of ['gps', 'iit', 'mru']) {
    const rs = db.busRoutes.filter((r) => r.tenantId === t)
    db.learners.filter((l) => l.tenantId === t && l.status === 'ACTIVE' && l.level !== 'PHD').forEach((l, i) => {
      if (rand() < (t === 'gps' ? 0.45 : 0.25)) return
      const r = rs[i % rs.length]
      if (Object.keys(r.riders).length >= r.capacity) return
      r.riders[l.id] = Math.floor(rand() * (r.stops.length - 1))
    })
  }
  // demo learners ride a bus
  for (const uid of ['u-gps-kid', 'u-gps-teen', 'u-iit-student']) {
    const u = db.users.find((x) => x.id === uid)
    const r = db.busRoutes.find((x) => x.tenantId === u?.tenantId)
    if (u?.personId && r) {
      db.busRoutes.forEach((x) => { delete x.riders[u.personId!] }) // one route per learner
      r.riders[u.personId] = 1
    }
  }

  // ---- Hostels ----
  const blocks: [string, string, 'M' | 'F', number, string][] = [['iit', 'Aryabhata Hall (boys)', 'M', 3, 'Mr. Vinod Kale'], ['iit', 'Kalpana Chawla Hall (girls)', 'F', 2, 'Dr. Sunita Rao'], ['mru', 'Al Noor Residence (men)', 'M', 2, 'Mr. Hassan Ali'], ['mru', 'Al Yasmin Residence (women)', 'F', 2, 'Ms. Fatima Said']]
  blocks.forEach(([tid, name, gender, floors, warden], i) => {
    const rooms = []
    for (let f = 1; f <= floors; f++) for (let r = 1; r <= 8; r++) rooms.push({ no: `${f}${String(r).padStart(2, '0')}`, floor: f, beds: tid === 'mru' ? (r <= 4 ? 1 : 2) : r <= 2 ? 2 : 3 })
    db.hostelBlocks.push({ id: `hb-${tid}-${i + 1}`, tenantId: tid, name, gender, warden, rooms })
  })
  let a = 0
  for (const b of db.hostelBlocks) {
    const candidates = db.learners.filter((l) => l.tenantId === b.tenantId && l.status === 'ACTIVE' && l.gender === b.gender && !db.hostelAllocations.some((x) => x.learnerId === l.id))
    let ci = 0
    for (const room of b.rooms) {
      for (let bed = 1; bed <= room.beds; bed++) {
        if (rand() < 0.35 || ci >= candidates.length) continue
        a++
        db.hostelAllocations.push({ id: `ha-${a}`, tenantId: b.tenantId, learnerId: candidates[ci++].id, blockId: b.id, roomNo: room.no, bed, from: addDays(now, -100 - (a % 40)), status: 'ACTIVE' })
      }
    }
  }

  // ---- Holistic Progress Card ----
  const domains: HpcDomain[] = ['PHYSICAL', 'SOCIO_EMOTIONAL', 'COGNITIVE', 'LANGUAGE', 'AESTHETIC', 'LEARNING_HABITS']
  const levels: HpcLevel[] = ['BEGINNER', 'PROFICIENT', 'PROFICIENT', 'ADVANCED']
  const term = db.terms.find((t) => t.tenantId === 'gps' && t.current)?.name ?? 'Term 2'
  const kidId = db.users.find((u) => u.id === 'u-gps-kid')?.personId
  for (const l of db.learners.filter((x) => ['gps-p-g3-s-g3a', 'gps-p-g10-s-g10a'].includes(x.sectionId))) {
    const teacher = Object.fromEntries(domains.map((d) => [d, levels[Math.floor(rand() * levels.length)]]))
    const kid = l.id === kidId
    db.hpc.push({
      id: `${l.id}|${term}`, tenantId: 'gps', learnerId: l.id, term, teacher,
      teacherNote: `${l.firstName} is ${rand() < 0.5 ? 'curious and asks thoughtful questions' : 'a kind classmate who works well in groups'}. ${rand() < 0.5 ? 'Daily reading at home will build fluency.' : 'More practice with word problems will help.'}`,
      self: kid ? {} : Object.fromEntries(domains.map((d) => [d, 1 + Math.floor(rand() * 3)])) as HpcRecordSelf, selfNote: kid ? '' : 'I am proud of my drawing and I want to read more books.',
      parentNote: '', parentSupport: '', updatedAt: `${addDays(now, -30)}T10:00:00Z`,
    })
  }
}
type HpcRecordSelf = Partial<Record<HpcDomain, 1 | 2 | 3>>
