// Phase 5 demo data: class discussion threads (other Phase 5 data is created by using the app).
import type { Db } from './seed'
import type { Application } from '@/types'

const iso = (now: Date, days: number, h = 10) => { const d = new Date(now); d.setDate(d.getDate() + days); d.setHours(h, 0, 0, 0); return d.toISOString() }

const FIRST = ['Aarav', 'Diya', 'Vihaan', 'Ananya', 'Arjun', 'Isha', 'Kabir', 'Meera', 'Rohan', 'Saanvi', 'Aditya', 'Kavya', 'Reyansh', 'Myra', 'Ishaan', 'Tara', 'Omar', 'Layla', 'Yusuf', 'Noor']
const LAST = ['Sharma', 'Iyer', 'Reddy', 'Patil', 'Khan', 'Das', 'Menon', 'Gupta', 'Nair', 'Joshi', 'Bose', 'Kulkarni', 'Haddad', 'Rahman']

/** A realistic pool of assessed applicants so merit lists and allotment rounds have something to rank. */
function seedApplicants(db: Db, now: Date) {
  const pools: [string, string, number, string[]][] = [
    ['iit', 'iit-p-btcse', 48, ['GENERAL', 'GENERAL', 'GENERAL', 'OBC', 'OBC', 'OBC', 'SC', 'SC', 'ST', 'EWS', 'EWS']],
    ['mru', '', 24, ['INTERNATIONAL', 'INTERNATIONAL', 'DOMESTIC', 'GCC NATIONAL']],
  ]
  for (const [tid, pid, n, cats] of pools) {
    const t = db.tenants.find((x) => x.id === tid)
    const program = db.programs.find((p) => p.id === pid) ?? db.programs.find((p) => p.tenantId === tid && p.level === 'UG')
    if (!t || !program) continue
    for (let i = 0; i < n; i++) {
      const first = FIRST[(i * 7) % FIRST.length]
      const last = LAST[(i * 5 + 3) % LAST.length]
      const score = 98 - ((i * 37) % 55) - (i % 3) * 0.5
      const app: Application = {
        id: `${tid}-mapp-${i}`, tenantId: tid, number: `${t.shortName}/ADM/${now.getFullYear() + 1}/M${String(i + 1).padStart(3, '0')}`,
        applicantName: `${first} ${last}`, dob: `${now.getFullYear() - 18}-${String((i % 12) + 1).padStart(2, '0')}-${String((i % 27) + 1).padStart(2, '0')}`,
        gender: i % 2 ? 'F' : 'M', programId: program.id, stage: i % 4 === 0 ? 'DOCS_VERIFIED' : 'ASSESSMENT', category: cats[(i * 3) % cats.length],
        source: 'Website', guardianName: `${first} ${last}`, phone: t.country === 'IN' ? `+91 98${String(10000000 + i * 7919).slice(0, 8)}` : `+971 50${String(1000000 + i * 7919).slice(0, 7)}`,
        email: `${first.toLowerCase()}.${last.toLowerCase()}.m${i}@mail.example`, score,
        documents: [{ name: 'Mark sheet', verified: true }, { name: 'Identity proof', verified: true }, ...(cats[(i * 3) % cats.length] !== 'GENERAL' && t.country === 'IN' ? [{ name: 'Category certificate', verified: true }] : [])],
        notes: [{ at: now.toISOString(), by: 'Admissions office', text: `Entrance score ${score} recorded.` }],
        createdAt: `${now.toISOString().slice(0, 10)}T09:00:00`, updatedAt: `${now.toISOString().slice(0, 10)}T09:00:00`,
      }
      db.applications.push(app)
    }
  }
}

export function seedPhase5(db: Db, now: Date) {
  seedApplicants(db, now)
  // one discussion board per class that has lessons
  const classes = [...new Map(db.lessons.map((l) => [`${l.sectionId}|${l.courseId}`, l])).values()]
  for (const l of classes) {
    const learners = db.learners.filter((x) => x.sectionId === l.sectionId).slice(0, 3)
    const teacherId = db.slots.find((s) => s.sectionId === l.sectionId && s.courseId === l.courseId)?.staffId ?? db.sections.find((s) => s.id === l.sectionId)?.classTeacherId
    const teacher = db.staff.find((s) => s.id === teacherId)
    if (!learners.length || !teacher) continue
    const course = db.courses.find((c) => c.id === l.courseId)?.name ?? 'this course'
    const kid = learners[0].level === 'PRE_PRIMARY' || learners[0].level === 'PRIMARY'
    db.forum.push(
      {
        id: `th-${l.sectionId}-${l.courseId}-1`, tenantId: l.tenantId, sectionId: l.sectionId, courseId: l.courseId,
        title: kid ? 'Can we do the activity at home with our family?' : `Doubt in “${l.title}”`,
        body: kid ? 'I want to show my mummy and papa what we learnt today.' : `I didn't fully understand the main idea in “${l.title}”. Could someone explain it with an example?`,
        authorName: `${learners[0].firstName} ${learners[0].lastName}`, authorRole: 'STUDENT', authorId: learners[0].id, createdAt: iso(now, -3), pinned: false, resolved: true,
        replies: [
          ...(learners[1] ? [{ id: 'r1', authorName: `${learners[1].firstName} ${learners[1].lastName}`, authorRole: 'STUDENT' as const, body: 'I had the same question! I think the example in the second paragraph helps.', at: iso(now, -3, 14), endorsed: false }] : []),
          { id: 'r2', authorName: teacher.name, authorRole: 'FACULTY', body: kid ? 'Yes! Try it with your family and tell us tomorrow. ⭐' : 'Good question. Read it again with the worked example, then try quiz question 2 — it uses the same idea. Ask again if it is still unclear.', at: iso(now, -2), endorsed: true },
        ],
      },
      {
        id: `th-${l.sectionId}-${l.courseId}-0`, tenantId: l.tenantId, sectionId: l.sectionId, courseId: l.courseId,
        title: `Welcome to the ${course} discussion board`, body: 'Ask questions, share resources and help each other. Be kind, stay on topic and never share personal contact details.',
        authorName: teacher.name, authorRole: 'FACULTY', authorId: teacher.id, createdAt: iso(now, -20), pinned: true, resolved: false, replies: [],
      },
    )
  }
}
