// Phase 8 demo data: certificates, homework diary, health, incidents, front office, calendar & PTM,
// course feedback, mentoring, electives, grievances and revaluation.
import type { Db } from './seed'
import type { ElectiveOffer, Grievance } from '@/types'

const iso = (now: Date, days: number) => { const d = new Date(now); d.setDate(d.getDate() + days); return d.toISOString().slice(0, 10) }
const at = (now: Date, days: number, h: number, m = 0) => { const d = new Date(now); d.setDate(d.getDate() + days); d.setHours(h, m, 0, 0); return d.toISOString() }
const pick = <T,>(xs: T[], i: number) => xs[i % xs.length]
export const currentTerm = (db: Db, tenantId: string) => db.terms.find((t) => t.tenantId === tenantId && t.current)?.name ?? String(new Date().getFullYear())

export function seedPhase8(db: Db, now: Date) {
  const userOf = (id: string) => db.users.find((u) => u.id === id)
  const kid = db.learners.find((l) => l.id === userOf('u-gps-kid')?.personId)
  const teen = db.learners.find((l) => l.id === userOf('u-gps-teen')?.personId)
  const eng = db.learners.find((l) => l.id === userOf('u-iit-student')?.personId)
  const principal = db.staff.find((s) => s.tenantId === 'gps' && /principal/i.test(s.designation))?.name ?? 'Principal'

  // ---- homework diary for the demo classes
  for (const l of [kid, teen].filter(Boolean)) {
    const slots = db.slots.filter((s) => s.sectionId === l!.sectionId)
    const courses = [...new Set(slots.map((s) => s.courseId))].slice(0, 5)
    const learners = db.learners.filter((x) => x.sectionId === l!.sectionId)
    courses.forEach((cid, k) => {
      const c = db.courses.find((x) => x.id === cid)!
      const teacher = db.staff.find((s) => s.id === slots.find((x) => x.courseId === cid)?.staffId)?.name ?? 'Teacher'
      for (const back of [0, 1, 3]) {
        const date = iso(now, -back - k)
        db.homework.push({
          id: `hw-${l!.sectionId}-${cid}-${back}`, tenantId: 'gps', sectionId: l!.sectionId, courseId: cid, date, dueDate: iso(now, 2 - back),
          title: `${c.name}: ${['Practice sheet', 'Read and summarise', 'Revise and answer'][back % 3]}`,
          details: [`Complete exercise ${3 + k}.${back + 1} in the ${c.name} workbook (questions 1–8).`, `Read the next chapter of ${c.name} and write five key points in your notebook.`, `Revise today’s ${c.name} lesson and answer the three questions written on the board.`][back % 3],
          by: teacher, acks: learners.filter((_, i) => (i + back) % 3 !== 0).map((x) => ({ learnerId: x.id, at: at(now, -back, 19), by: x.guardians[0]?.name ?? 'Parent' })),
        })
      }
    })
  }

  // ---- health records (school)
  const allergens = ['Peanuts', 'Dust', 'Penicillin', 'Lactose', 'Pollen']
  db.learners.filter((l) => l.tenantId === 'gps' && (l.sectionId === kid?.sectionId || l.sectionId === teen?.sectionId)).forEach((l, i) => {
    const base = l.level === 'PRIMARY' ? 125 : 160
    db.health.push({
      learnerId: l.id, tenantId: l.tenantId, allergies: i % 5 === 1 ? [pick(allergens, i)] : [], conditions: i % 9 === 4 ? ['Asthma (mild) — inhaler in school bag'] : [], medications: i % 9 === 4 ? ['Salbutamol inhaler as needed'] : [],
      vaccinations: [{ name: 'MMR', date: iso(now, -365 * 6) }, { name: 'DPT booster', date: iso(now, -365 * 4) }, { name: 'Typhoid', date: iso(now, -400 - i * 3) }],
      checkups: [0, 1].map((k) => ({ date: iso(now, -180 * (2 - k)), heightCm: base + (i % 7) + k * 3, weightKg: Math.round((base - 100) * 0.9 + (i % 5) + k * 1.5), visionL: i % 11 === 3 ? '6/9' : '6/6', visionR: '6/6', notes: k ? 'Healthy. Dental hygiene reminder.' : 'Healthy.' })),
      visits: i % 6 === 2 ? [{ id: `v-${l.id}`, at: at(now, -i % 10, 11, 20), complaint: ['Headache', 'Scraped knee at play', 'Stomach ache'][i % 3], action: ['Rested 20 min, water', 'Cleaned and dressed', 'Rested; parent called'][i % 3], sentHome: i % 3 === 2, guardianInformed: true, by: 'School nurse' }] : [],
    })
  })

  // ---- incidents (restorative, not punitive)
  const inc: [string, 'LATE' | 'DISRUPTION' | 'UNIFORM' | 'BULLYING', 'MINOR' | 'MAJOR', string, string][] = [
    ['gps', 'LATE', 'MINOR', 'Arrived after the first bell three days this week.', 'Spoke with parent about the morning bus timing.'],
    ['gps', 'DISRUPTION', 'MINOR', 'Talking repeatedly during the maths test.', 'Moved seat; reflection note written.'],
    ['gps', 'BULLYING', 'MAJOR', 'Took a classmate’s lunch and called names (linked to safeguarding case).', 'Restorative meeting with counsellor; parents informed.'],
    ['iit', 'UNIFORM', 'MINOR', 'No lab coat in the chemistry lab.', 'Reminder; lab entry allowed with spare coat.'],
  ]
  inc.forEach(([tid, cat, sev, desc, action], i) => {
    const l = db.learners.filter((x) => x.tenantId === tid && x.status === 'ACTIVE')[7 + i * 11]
    if (l) db.incidents.push({ id: `inc-${i}`, tenantId: tid, learnerId: l.id, at: at(now, -i * 4 - 1, 10), category: cat, severity: sev, description: desc, action, reportedBy: tid === 'gps' ? 'Class teacher' : 'Lab in-charge', guardianInformed: sev === 'MAJOR' || i % 2 === 0, resolved: i !== 2 })
  })

  // ---- front office
  ;[['Ramesh Gupta', 'Admission enquiry for Grade 6', 'Admissions office'], ['Sunita Rao', 'Meeting with class teacher', 'Aanya Nair'], ['Aqua Services (vendor)', 'RO water filter maintenance', 'Estate manager']].forEach(([name, purpose, host], i) =>
    db.visitors.push({ id: `vis-${i}`, tenantId: 'gps', name, phone: `+91 98${String(45000000 + i * 1371).slice(0, 8)}`, purpose, host, idProof: ['Aadhaar ••••4821', 'Driving licence ••••0912', 'Company ID'][i], badge: `V-${101 + i}`, inAt: at(now, 0, 9 + i, 15), outAt: i === 0 ? at(now, 0, 10, 5) : undefined }))
  if (teen) db.gatePasses.push({ id: 'gp-1', tenantId: 'gps', learnerId: teen.id, reason: 'Dental appointment at 12:30', collector: teen.guardians[0]?.name ?? 'Parent', requestedBy: teen.guardians[0]?.name ?? 'Parent', requestedAt: at(now, 0, 8, 10), status: 'REQUESTED' })

  // ---- calendar & PTM
  for (const t of db.tenants.filter((x) => x.id !== 'platform')) {
    const yr = now.getFullYear()
    const hol: [string, string][] = t.country === 'IN' ? [[`${yr + 1}-01-26`, 'Republic Day'], [`${yr}-12-25`, 'Christmas'], [`${yr + 1}-03-04`, 'Holi'], [`${yr + 1}-01-14`, 'Makar Sankranti / Pongal']] : [[`${yr}-12-02`, 'UAE National Day'], [`${yr}-12-03`, 'UAE National Day (holiday)'], [`${yr + 1}-01-01`, 'New Year’s Day']]
    hol.forEach(([d, n], i) => db.events.push({ id: `ev-${t.id}-h${i}`, tenantId: t.id, title: n, date: d, kind: 'HOLIDAY', audience: ['INST_ADMIN', 'FACULTY', 'STUDENT', 'GUARDIAN'] }))
    db.assessments.filter((a) => a.tenantId === t.id && a.status === 'SCHEDULED').forEach((a) => db.events.push({ id: `ev-${a.id}`, tenantId: t.id, title: a.name, date: a.startDate, kind: 'EXAM', audience: ['INST_ADMIN', 'FACULTY', 'STUDENT', 'GUARDIAN'] }))
    db.events.push({ id: `ev-${t.id}-annual`, tenantId: t.id, title: t.type === 'SCHOOL' ? 'Annual Day' : 'Tech fest', date: iso(now, 18), endDate: t.type === 'SCHOOL' ? undefined : iso(now, 20), kind: 'EVENT', audience: ['INST_ADMIN', 'FACULTY', 'STUDENT', 'GUARDIAN'] })
    db.events.push({ id: `ev-${t.id}-staff`, tenantId: t.id, title: 'Staff council meeting', date: iso(now, 3), kind: 'MEETING', audience: ['INST_ADMIN', 'FACULTY'] })
  }
  const ptm = { id: 'ev-gps-ptm', tenantId: 'gps', title: 'Parent–teacher meeting (Term 2)', date: iso(now, 6), kind: 'PTM' as const, audience: ['INST_ADMIN', 'FACULTY', 'GUARDIAN'] as Db['events'][number]['audience'], notes: 'Book a 10-minute slot with your child’s class teacher.' }
  db.events.push(ptm)
  for (const sec of [kid?.sectionId, teen?.sectionId]) {
    const ct = db.sections.find((s) => s.id === sec)?.classTeacherId
    if (!ct) continue
    for (let k = 0; k < 15; k++) {
      const start = `${ptm.date}T${String(9 + Math.floor((k * 10) / 60)).padStart(2, '0')}:${String((k * 10) % 60).padStart(2, '0')}:00`
      const booker = k === 2 && sec === kid?.sectionId ? db.learners.filter((l) => l.sectionId === sec)[3] : k === 5 ? db.learners.filter((l) => l.sectionId === sec)[6] : undefined
      db.ptmSlots.push({ id: `ptm-${sec}-${k}`, tenantId: 'gps', eventId: ptm.id, staffId: ct, start, minutes: 10, mode: k >= 12 ? 'ONLINE' : 'IN_PERSON', booking: booker ? { guardianUserId: `guardian-of-${booker.id}`, learnerId: booker.id, note: 'Would like to discuss reading progress.', at: at(now, -1, 20) } : undefined })
    }
  }

  // ---- higher education: mentors, feedback, electives, grievances, revaluation
  for (const t of db.tenants.filter((x) => x.type !== 'SCHOOL' && x.id !== 'platform')) {
    const faculty = db.staff.filter((s) => s.tenantId === t.id && s.department !== 'Administration')
    const learners = db.learners.filter((l) => l.tenantId === t.id && l.status === 'ACTIVE' && l.level !== 'PHD')
    learners.forEach((l, i) => {
      const prog = db.programs.find((p) => p.id === l.programId)
      const pool = faculty.filter((f) => f.department === prog?.department)
      db.mentors[l.id] = (pool.length ? pick(pool, i) : pick(faculty, i)).id
    })
    learners.slice(0, 30).forEach((l, i) => {
      if (i % 3) return
      db.mentorMeetings.push({ id: `mm-${l.id}`, tenantId: t.id, learnerId: l.id, mentorId: db.mentors[l.id], date: iso(now, -10 - i), concerns: [pick(['ACADEMIC', 'ATTENDANCE', 'CAREER', 'PERSONAL'] as const, i)], notes: pick(['Discussed backlog in mathematics; joined peer tutoring.', 'Attendance dipped after illness; condonation guidance given.', 'Interested in data science internships; shared two openings.', 'Adjusting to hostel life; referred to the counsellor.'], i), followUp: 'Check in after the mid-semester test.' })
    })
    // anonymous course feedback (some already submitted)
    const term = currentTerm(db, t.id)
    const qs = ['clarity', 'preparation', 'pace', 'engagement', 'fairness', 'availability', 'materials', 'overall']
    const taught = [...new Map(db.slots.filter((s) => s.tenantId === t.id).map((s) => [`${s.sectionId}|${s.courseId}`, s])).values()].slice(0, 25)
    taught.forEach((s, k) => {
      const ls = learners.filter((l) => l.sectionId === s.sectionId).slice(0, 6 + (k % 5))
      ls.forEach((l, j) => {
        const base = 3 + ((k + j) % 3) * 0.6
        db.feedback.push({ id: `fb-${s.sectionId}-${s.courseId}-${j}`, tenantId: t.id, term, sectionId: s.sectionId, courseId: s.courseId, staffId: s.staffId, ratings: Object.fromEntries(qs.map((q, n) => [q, Math.max(1, Math.min(5, Math.round(base + ((n + j) % 3) - 1)))])), comment: j % 4 === 0 ? pick(['More worked examples please.', 'Very clear explanations.', 'Slides could be shared before class.', 'Labs were the best part.'], k + j) : '', at: at(now, -j, 18) })
        if (l.id !== eng?.id) db.feedbackReceipts.push({ tenantId: t.id, term, learnerId: l.id, key: `${s.sectionId}|${s.courseId}` })
      })
    })
    // electives for the next semester (offered to semester 5 → 6, and 3 → 4)
    const ug = db.programs.filter((p) => p.tenantId === t.id && p.level === 'UG')
    const OFF: [string, string, ElectiveOffer['basket'], string][] = [
      ['CS601', 'Cloud Computing', 'PROFESSIONAL', 'Virtualisation, containers, serverless, cost management.'],
      ['CS602', 'Deep Learning', 'PROFESSIONAL', 'CNNs, transformers, training at scale.'],
      ['CS603', 'Cyber Security', 'PROFESSIONAL', 'Threat modelling, cryptography in practice, secure coding.'],
      ['CS604', 'Blockchain Technologies', 'PROFESSIONAL', 'Consensus, smart contracts, verifiable credentials.'],
      ['OE601', 'Entrepreneurship & Innovation', 'OPEN', 'From idea to pitch: customer discovery and business models.'],
      ['OE602', t.country === 'IN' ? 'Japanese Language I' : 'Mandarin Language I', 'OPEN', 'Everyday conversation and script basics.'],
      ['OE603', 'Environmental Law & Policy', 'OPEN', 'Climate law, EIA and policy design.'],
    ]
    OFF.forEach(([code, name, basket, desc], k) => db.electives.push({ id: `el-${t.id}-${code}`, tenantId: t.id, programIds: ug.map((p) => p.id), semester: 6, code, name, faculty: pick(faculty, k + 3).name, capacity: basket === 'OPEN' ? 25 : 12 + (k % 2) * 6, description: desc, basket }))
    const sem5 = learners.filter((l) => db.sections.find((s) => s.id === l.sectionId)?.semester === 5 && l.id !== eng?.id)
    sem5.forEach((l, i) => {
      if (i % 4 === 3) return
      const prof = OFF.filter((o) => o[2] === 'PROFESSIONAL').map((o) => `el-${t.id}-${o[0]}`)
      db.electiveChoices.push({ tenantId: t.id, learnerId: l.id, basket: 'PROFESSIONAL', preferences: [prof[(i + 1) % 4], prof[i % 4], prof[(i + 2) % 4]], at: at(now, -2, 12) })
    })
    // grievances (UGC Redressal of Grievances of Students Regulations, 2023)
    const g: [Grievance['category'], string, Grievance['status'], number][] = [
      ['HOSTEL', 'No hot water in Block B bathrooms for the past four days.', 'IN_PROGRESS', -3],
      ['EXAM', 'My internal marks for Data Structures are not showing on the portal.', 'RESOLVED', -12],
      ['INFRASTRUCTURE', 'Wi-Fi drops frequently in the library reading hall.', 'OPEN', -1],
    ]
    g.forEach(([cat, desc, status, back], i) => {
      const by = learners[5 + i * 9]
      db.grievances.push({ id: `gr-${t.id}-${i}`, tenantId: t.id, ref: `GR-${now.getFullYear()}-${String(40 + i).padStart(3, '0')}`, category: cat, description: desc, anonymous: i === 2, raisedBy: i === 2 ? undefined : by?.id, raisedRole: i === 2 ? undefined : 'STUDENT', at: at(now, back, 10), dueBy: at(now, back + 15, 10), status, assignedTo: cat === 'HOSTEL' ? 'Chief warden' : cat === 'EXAM' ? 'Controller of examinations' : 'Estate office', updates: status === 'OPEN' ? [] : [{ at: at(now, back + 1, 11), by: 'Grievance cell', text: status === 'RESOLVED' ? 'Marks were uploaded late by the department; now visible. Closing.' : 'Plumber assigned; heater element ordered.', public: true }] })
    })
  }
  // a school complaint too
  db.grievances.push({ id: 'gr-gps-0', tenantId: 'gps', ref: `GR-${now.getFullYear()}-007`, category: 'TRANSPORT', description: 'Route B bus has been 20 minutes late three mornings this week.', anonymous: false, raisedBy: kid?.id, raisedRole: 'GUARDIAN', at: at(now, -2, 8), dueBy: at(now, 13, 8), status: 'IN_PROGRESS', assignedTo: 'Transport in-charge', updates: [{ at: at(now, -1, 12), by: 'Transport in-charge', text: 'Driver briefed; departure moved 10 minutes earlier from tomorrow.', public: true }] })

  // revaluation sample
  const pub = db.assessments.find((a) => a.tenantId === 'iit' && a.status === 'PUBLISHED')
  const sheet = pub && db.marks.find((m) => m.assessmentId === pub.id && eng && m.sectionId === eng.sectionId)
  const other = sheet && Object.keys(sheet.marks).find((id) => id !== eng?.id)
  if (pub && sheet && other) db.revaluations.push({ id: 'rv-1', tenantId: 'iit', learnerId: other, assessmentId: pub.id, sectionId: sheet.sectionId, courseId: sheet.courseId, kind: 'REVALUATION', original: Number(sheet.marks[other]) || 0, reason: 'I expected higher marks for question 4.', fee: 500, status: 'UNDER_REVIEW', at: at(now, -2, 15) })

  // certificates already issued
  const leaver = db.learners.find((l) => l.tenantId === 'gps' && l.status === 'WITHDRAWN') ?? db.learners.find((l) => l.tenantId === 'gps' && l.level === 'SENIOR_SECONDARY')
  if (teen) db.certificates.push({ id: 'cert-1', tenantId: 'gps', kind: 'BONAFIDE', serial: `GPS/BON/${now.getFullYear()}/0001`, learnerId: teen.id, issuedAt: at(now, -9, 11), issuedBy: principal, fields: { purpose: 'Passport application' }, status: 'ISSUED' })
  if (leaver) db.certificates.push({ id: 'cert-2', tenantId: 'gps', kind: 'CHARACTER', serial: `GPS/CHR/${now.getFullYear()}/0001`, learnerId: leaver.id, issuedAt: at(now, -30, 11), issuedBy: principal, fields: { conduct: 'Good' }, status: 'ISSUED' })
}
