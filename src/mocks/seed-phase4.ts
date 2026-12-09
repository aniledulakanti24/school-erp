// Phase 4 demo data: placement drives and applications, alumni network, installed integrations.
import type { Db } from './seed'
import { gpaInfo } from '@/lib/frameworks'
import type { Alumnus, LevelCode, PlacementDrive } from '@/types'

const iso = (now: Date, days: number) => { const d = new Date(now); d.setDate(d.getDate() + days); return d.toISOString().slice(0, 10) }

/** Credit-weighted CGPA from the learner's credit bank (null when the framework has no grade points or nothing is banked). */
export function cgpaOf(db: Db, learnerId: string): number | null {
  const l = db.learners.find((x) => x.id === learnerId)
  const t = l && db.tenants.find((x) => x.id === l.tenantId)
  const gp = t ? gpaInfo(t.framework) : null
  const recs = db.creditRecords.filter((r) => r.learnerId === learnerId && r.credits > 0)
  if (!gp || !recs.length) return null
  const credits = recs.reduce((a, r) => a + r.credits, 0)
  const pts = recs.reduce((a, r) => a + (gp.points[r.grade] ?? 0) * r.credits, 0) / credits
  return Math.round((pts / gp.scale) * 10 * 100) / 100 // normalised to a 10-point scale
}

const COMPANIES: Record<string, [string, string, number, string, number, LevelCode[], PlacementDrive['kind']][]> = {
  // company, role, CTC (per year, tenant currency), location, min CGPA, levels, kind
  IN: [
    ['Infosys', 'Systems Engineer', 450000, 'Pune · Hybrid', 6, ['UG'], 'JOB'],
    ['Tata Consultancy Services', 'Digital Developer', 700000, 'Bengaluru', 6.5, ['UG', 'PG'], 'JOB'],
    ['Bosch Global Software', 'Embedded Engineer', 1050000, 'Coimbatore', 7, ['UG', 'PG'], 'JOB'],
    ['Zerodha', 'Backend Engineer', 1800000, 'Bengaluru', 8, ['UG'], 'JOB'],
    ['ISRO — SAC', 'Research Intern', 25000, 'Ahmedabad', 7.5, ['UG', 'PG'], 'INTERNSHIP'],
    ['L&T Construction', 'Graduate Engineer Trainee', 600000, 'Chennai', 6, ['UG'], 'JOB'],
  ],
  AE: [
    ['Emirates Group', 'Data Analyst', 168000, 'Dubai', 7, ['UG', 'PG'], 'JOB'],
    ['ADNOC', 'Graduate Engineer', 216000, 'Abu Dhabi', 7.5, ['UG'], 'JOB'],
    ['Careem', 'Product Intern', 9000, 'Dubai · Hybrid', 6.5, ['UG', 'PG'], 'INTERNSHIP'],
    ['Deloitte Middle East', 'Business Consultant', 180000, 'Dubai', 7, ['PG'], 'JOB'],
  ],
}

const ALUMNI: [string, string, string, string, string, string[]][] = [
  ['Ritika Sharma', 'Google', 'Senior Software Engineer', 'Bengaluru', 'IN', ['Distributed systems', 'Interview prep']],
  ['Arjun Menon', 'Tesla', 'Battery Systems Engineer', 'Austin', 'US', ['EV powertrain', 'Higher studies abroad']],
  ['Fatima Al Mansoori', 'Mubadala', 'Investment Associate', 'Abu Dhabi', 'AE', ['Finance', 'Case interviews']],
  ['Karthik Iyer', 'Own startup — FarmSense', 'Founder & CEO', 'Hyderabad', 'IN', ['Entrepreneurship', 'IoT', 'Fund-raising']],
  ['Sofia Rossi', 'CERN', 'Research Fellow', 'Geneva', 'CH', ['PhD applications', 'Physics', 'Research careers']],
  ['Neha Kulkarni', 'Indian Administrative Service', 'District Collector', 'Nashik', 'IN', ['UPSC', 'Public policy']],
  ['Omar Haddad', 'Microsoft', 'Product Manager', 'Seattle', 'US', ['Product management', 'MBA']],
  ['Priya Nair', 'AIIMS Delhi', 'Resident Doctor', 'New Delhi', 'IN', ['NEET', 'Medicine']],
  ['Daniel Okafor', 'McKinsey & Company', 'Engagement Manager', 'London', 'GB', ['Consulting', 'Case interviews']],
  ['Ananya Reddy', 'Infosys', 'Delivery Manager', 'Pune', 'IN', ['Career switch', 'Leadership']],
]

export function seedPhase4(db: Db, now: Date) {
  const demoLearner = db.users.find((u) => u.id === 'u-iit-student')?.personId
  for (const t of db.tenants.filter((x) => x.type !== 'SCHOOL' && !x.id.startsWith('platform'))) {
    const programs = db.programs.filter((p) => p.tenantId === t.id && (p.level === 'UG' || p.level === 'PG'))
    if (!programs.length) continue
    const list = COMPANIES[t.country] ?? COMPANIES.AE
    list.forEach(([company, role, ctc, location, minCgpa, levels, kind], i) => {
      const past = i < 2
      const drive: PlacementDrive = {
        id: `drv-${t.id}-${i}`, tenantId: t.id, company, role, ctc, location, minCgpa, kind, levels,
        programIds: programs.filter((p) => levels.includes(p.level)).map((p) => p.id),
        date: iso(now, past ? -20 + i * 5 : 7 + i * 4), deadline: iso(now, past ? -30 + i * 5 : 3 + i * 3),
        status: past ? 'COMPLETED' : 'OPEN',
        description: `${company} is hiring ${role}s. Rounds: online assessment, technical interview, HR interview.`,
      }
      db.placementDrives.push(drive)
      // senior learners apply
      const eligible = db.learners.filter((l) => l.tenantId === t.id && l.status === 'ACTIVE' && drive.programIds.includes(l.programId) && (db.sections.find((s) => s.id === l.sectionId)?.semester ?? 0) >= (l.level === 'PG' ? 3 : 5))
      eligible.forEach((l, k) => {
        const g = cgpaOf(db, l.id) ?? 7
        if (g < minCgpa || ((k + i) % 3 === 2 && l.id !== demoLearner) || (l.id === demoLearner && !past)) return
        const status = l.id === demoLearner ? (past ? (i === 0 ? 'OFFERED' : 'REJECTED') : 'APPLIED') : past ? ((k + i) % 4 === 0 ? 'ACCEPTED' : (k + i) % 4 === 1 ? 'REJECTED' : 'OFFERED') : (k % 3 === 0 ? 'SHORTLISTED' : 'APPLIED')
        db.placementApplications.push({ id: `app-${drive.id}-${l.id}`, driveId: drive.id, learnerId: l.id, appliedAt: `${iso(now, past ? -35 : -2)}T09:00:00Z`, status, updatedAt: `${iso(now, past ? -15 : -1)}T09:00:00Z` })
      })
    })
  }
  for (const t of db.tenants.filter((x) => !x.id.startsWith('platform'))) {
    const programs = db.programs.filter((p) => p.tenantId === t.id)
    ALUMNI.forEach(([name, company, title, city, country, skills], i) => {
      const a: Alumnus = {
        id: `alm-${t.id}-${i}`, tenantId: t.id, name, company, title, city, country, skills,
        batch: now.getFullYear() - 2 - (i * 3) % 14,
        program: t.type === 'SCHOOL' ? 'Class XII' : programs[i % programs.length]?.name ?? 'Graduate',
        mentor: i % 3 !== 2,
        bio: `${title} at ${company}. Happy to help ${t.type === 'SCHOOL' ? 'students choosing streams and colleges' : 'juniors with careers and higher studies'}.`,
      }
      db.alumni.push(a)
    })
    for (const id of t.type === 'SCHOOL' ? ['digilocker', 'razorpay', 'whatsapp', 'google-classroom'] : t.country === 'IN' ? ['digilocker', 'abc', 'razorpay', 'zoom', 'orcid'] : ['stripe', 'microsoft-teams', 'orcid', 'europass']) {
      db.integrations.push({ tenantId: t.id, integrationId: id, installedAt: `${iso(now, -90)}T09:00:00Z`, installedBy: 'Institution admin', settings: {} })
    }
  }
  // demo learner's mentorship conversation
  if (demoLearner) db.mentorship.push({ id: 'mnt-demo', tenantId: 'iit', alumnusId: 'alm-iit-0', learnerId: demoLearner, topic: 'Interview prep', message: 'Could you review my resume before the Zerodha drive?', status: 'ACCEPTED', createdAt: `${iso(now, -4)}T09:00:00Z`, reply: 'Sure — send it over and let’s talk on Saturday 11:00.' })
}
