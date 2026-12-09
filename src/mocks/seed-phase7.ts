// Phase 7 demo data: question bank, houses, scholarship profiles, IEPs, mood check-ins, safeguarding cases,
// reading-fluency records, research grants and lab equipment.
import type { Db } from './seed'
import type { BankQuestion, Bloom } from '@/types'
import { MCQ_SETS } from './mcq-bank'

const iso = (now: Date, days: number) => { const d = new Date(now); d.setDate(d.getDate() + days); return d.toISOString().slice(0, 10) }
export const HOUSES = ['Ruby', 'Sapphire', 'Emerald', 'Topaz'] as const

const SHORT: [Bloom, string, number][] = [
  ['REMEMBER', 'Define the key terms introduced in “{t}”.', 2],
  ['UNDERSTAND', 'Explain the main idea of “{t}” in your own words.', 3],
  ['APPLY', 'Give one real-life example that uses the ideas in “{t}” and explain it.', 3],
]
const LONG: [Bloom, string, number][] = [
  ['ANALYSE', 'Analyse “{t}”: identify its parts and how they relate. Use a labelled diagram where helpful.', 5],
  ['EVALUATE', 'Evaluate the strengths and limitations of the approach in “{t}”. Justify your view.', 5],
  ['CREATE', 'Design a small project or experiment that applies “{t}”. Describe the steps and expected result.', 5],
]
const MCQ_BLOOM: Bloom[] = ['REMEMBER', 'UNDERSTAND', 'APPLY']

export function seedPhase7(db: Db, now: Date) {
  // ---- question bank: quiz MCQs + structured questions per lesson
  const classes = [...new Map(db.lessons.map((l) => [`${l.sectionId}|${l.courseId}`, l])).values()]
  const done = new Set<string>()
  for (const c of classes) {
    if (done.has(c.courseId)) continue
    done.add(c.courseId)
    const lessons = db.lessons.filter((l) => l.courseId === c.courseId)
    const kid = db.learners.find((l) => l.sectionId === c.sectionId)?.level === 'PRIMARY' || db.learners.find((l) => l.sectionId === c.sectionId)?.level === 'PRE_PRIMARY'
    let n = 0
    const push = (q: Omit<BankQuestion, 'id' | 'tenantId' | 'courseId'>) => db.questionBank.push({ id: `qb-${c.courseId}-${n++}`, tenantId: c.tenantId, courseId: c.courseId, ...q })
    db.quizzes.filter((q) => q.courseId === c.courseId).forEach((quiz) => quiz.questions.forEach((x, i) => push({
      unit: lessons.find((l) => quiz.title.toLowerCase().includes(l.module.toLowerCase().split('·').pop()!.trim().split(' ')[0]))?.module ?? lessons[0]?.module ?? 'General',
      type: 'MCQ', marks: 1, bloom: MCQ_BLOOM[i % 3], difficulty: (['EASY', 'MEDIUM', 'HARD'] as const)[i % 3], text: x.prompt, options: x.options, answer: x.options[x.answer], scheme: x.explanation,
    })))
    for (const l of lessons) {
      SHORT.forEach(([bloom, tpl, marks], i) => push({ unit: l.module, type: 'SHORT', marks: kid ? Math.min(marks, 2) : marks, bloom, difficulty: i === 0 ? 'EASY' : 'MEDIUM', text: tpl.replace('{t}', l.title), answer: `Key points from “${l.title}”.`, scheme: `${marks} marks: correct idea (${Math.ceil(marks / 2)}), explanation / example (${Math.floor(marks / 2)}).` }))
      if (!kid) LONG.forEach(([bloom, tpl, marks], i) => push({ unit: l.module, type: 'LONG', marks, bloom, difficulty: i === 0 ? 'MEDIUM' : 'HARD', text: tpl.replace('{t}', l.title), answer: `Structured answer on “${l.title}”.`, scheme: '5 marks: concepts (2), reasoning / analysis (2), presentation (1).' }))
    }
  }

  // ---- curated MCQs for every course that matches a subject set (also courses without lessons yet)
  for (const course of db.courses) {
    const set = MCQ_SETS.find(([re]) => re.test(course.name))?.[1]
    if (!set) continue
    const units = [...new Set(db.lessons.filter((l) => l.courseId === course.id).map((l) => l.module))]
    set.forEach(([text, options, ans, bloom, difficulty], k) => db.questionBank.push({
      id: `qb-${course.id}-m${k}`, tenantId: course.tenantId, courseId: course.id, unit: units.length ? units[k % units.length] : 'General', type: 'MCQ', marks: 1, bloom, difficulty,
      text, options: [...options], answer: options[ans], scheme: `1 mark for (${'ABCD'[ans]}) ${options[ans]}.`,
    }))
  }

  // ---- learner profile extras
  for (const l of db.learners) {
    const t = db.tenants.find((x) => x.id === l.tenantId)!
    if (t.type === 'SCHOOL') l.house = HOUSES[l.rollNo % 4]
    if (t.country === 'IN') {
      const h = [...l.id].reduce((a, ch) => a + ch.charCodeAt(0), 0)
      l.socialCategory = ['GENERAL', 'GENERAL', 'OBC', 'OBC', 'SC', 'ST', 'EWS', 'GENERAL', 'OBC', 'SC'][h % 10]
      l.annualIncome = [180000, 240000, 320000, 450000, 600000, 850000, 1200000, 2000000][h % 8]
    }
  }

  // ---- houses: a few awards
  const gps = db.learners.filter((l) => l.tenantId === 'gps' && l.house)
  const teacher = db.users.find((u) => u.id === 'u-gps-faculty')?.name ?? 'Class teacher'
  const reasons = ['Helped a classmate', 'Won the quiz bee', 'Clean classroom drive', 'Science fair entry', 'Kindness week', 'Sports day relay']
  gps.slice(0, 60).forEach((l, i) => db.houseAwards.push({ id: `ha-${i}`, tenantId: 'gps', learnerId: l.id, house: l.house!, points: [5, 10, 3, 15][i % 4], reason: reasons[i % reasons.length], by: teacher, at: `${iso(now, -(i % 20))}T10:00:00Z` }))

  // ---- IEPs (RPwD Act 2016 categories)
  const kidSection = db.learners.find((l) => l.id === db.users.find((u) => u.id === 'u-gps-kid')?.personId)?.sectionId
  const iepPicks: [string | undefined, string, Partial<Db['ieps'][number]['accommodations']>, string[][]][] = [
    [db.learners.find((l) => l.sectionId === kidSection && l.rollNo === 5)?.id, 'Specific learning disability (dyslexia)', { extraTimePct: 25, largePrint: true, rest: true }, [['Reading', 'Read a grade-2 passage at 60 words per minute'], ['Writing', 'Write 5 sentences with correct spelling of common words']]],
    [db.learners.find((l) => l.tenantId === 'gps' && l.level === 'SECONDARY' && l.rollNo === 3)?.id, 'Low vision', { extraTimePct: 20, largePrint: true, screenReader: true }, [['Access', 'Use the screen reader for all online quizzes'], ['Mobility', 'Navigate the labs independently']]],
    [db.learners.find((l) => l.tenantId === 'iit' && l.rollNo === 7)?.id, 'Locomotor disability', { extraTimePct: 33, scribe: true, separateRoom: true }, [['Exams', 'Ground-floor exam room with a scribe'], ['Labs', 'Adjustable workstation in every lab']]],
  ]
  iepPicks.forEach(([learnerId, disability, acc, goals], i) => {
    if (!learnerId) return
    const l = db.learners.find((x) => x.id === learnerId)!
    db.ieps.push({ learnerId, tenantId: l.tenantId, disability, udid: `UDID-${27 + i}${String(100000 + i * 7331).slice(-6)}`, reviewDue: iso(now, 40 + i * 20), coordinator: db.staff.find((s) => s.tenantId === l.tenantId && /special|counsel|coordinator/i.test(s.designation))?.name ?? 'Inclusion coordinator',
      accommodations: { extraTimePct: 0, scribe: false, largePrint: false, separateRoom: false, screenReader: false, rest: false, ...acc },
      goals: goals.map(([area, goal], k) => ({ id: `g${k}`, area, goal, progress: 30 + k * 25, updatedAt: iso(now, -10) })) })
  })

  // ---- mood check-ins for the demo class (last 14 school days); one learner trending down
  const classLearners = db.learners.filter((l) => l.sectionId === kidSection)
  classLearners.forEach((l, k) => {
    for (let d = 13; d >= 0; d--) {
      const date = new Date(now); date.setDate(date.getDate() - d)
      if (date.getDay() === 0 || date.getDay() === 6) continue
      const mood = (k === 2 ? Math.max(1, 4 - Math.floor((13 - d) / 3)) : 3 + ((k + d) % 3)) as 1 | 2 | 3 | 4 | 5
      db.moods.push({ id: `md-${l.id}-${d}`, tenantId: l.tenantId, learnerId: l.id, date: date.toISOString().slice(0, 10), mood: Math.min(5, mood) as 1 | 2 | 3 | 4 | 5, note: k === 2 && d < 4 ? 'I don’t want to sit with them at lunch' : undefined })
    }
  })

  // ---- safeguarding (restricted to the designated safeguarding lead)
  const about = classLearners[2]
  if (about) {
    db.safeguarding.push(
      { id: 'sg-1', tenantId: 'gps', ref: 'SG-2026-014', createdAt: `${iso(now, -3)}T11:20:00Z`, category: 'BULLYING', pocso: false, anonymous: true, aboutLearnerId: about.id, description: 'A child from another class keeps taking their lunch and calling them names near the water cooler.', status: 'TRIAGED', assignedTo: 'School counsellor', actions: [{ at: `${iso(now, -3)}T12:00:00Z`, by: 'Safeguarding lead', text: 'Triaged. Counsellor to speak with the child privately; playground duty adjusted.' }] },
      { id: 'sg-2', tenantId: 'gps', ref: 'SG-2026-015', createdAt: `${now.toISOString().slice(0, 10)}T08:05:00Z`, category: 'ABUSE', pocso: true, anonymous: false, reporterRole: 'FACULTY', description: 'A Grade 7 learner disclosed something that may fall under POCSO. Details recorded verbally with the safeguarding lead only.', status: 'NEW', reportDueBy: new Date(now.getTime() + 24 * 3600_000).toISOString(), actions: [] },
    )
  }

  // ---- reading fluency (ASER-style levels) for primary learners
  db.learners.filter((l) => l.tenantId === 'gps' && l.level === 'PRIMARY').slice(0, 40).forEach((l, i) => {
    for (const [k, back] of [[0, 60], [1, 30], [2, 5]] as const) {
      const wcpm = Math.max(8, 25 + (i % 7) * 9 + k * 6)
      db.reading.push({ id: `rd-${l.id}-${k}`, tenantId: 'gps', learnerId: l.id, date: iso(now, -back), passageId: 'en-g2-1', language: 'en', wcpm, accuracy: Math.min(99, 80 + (i % 5) * 3 + k * 2), level: wcpm < 20 ? 'WORD' : wcpm < 45 ? 'PARAGRAPH' : 'STORY', mode: 'MANUAL', by: teacher })
    }
  })

  // ---- research: grants, equipment, bookings
  for (const tid of ['iit', 'mru']) {
    const pis = db.staff.filter((s) => s.tenantId === tid && s.isSupervisor).slice(0, 3)
    const scholars = db.research.filter((r) => r.tenantId === tid)
    const cur = db.tenants.find((t) => t.id === tid)!.currency
    const big = cur === 'INR' ? 1 : 0.045
    pis.forEach((pi, i) => db.grants.push({
      id: `gr-${tid}-${i}`, tenantId: tid, title: ['AI for early dropout prediction', 'Low-cost sensor network for air quality', 'Verifiable credentials for skilling'][i], funder: cur === 'INR' ? ['ANRF (SERB) CRG', 'DST INSPIRE', 'MeitY'][i] : ['MBRF', 'Khalifa Fund', 'ASPIRE'][i], piId: pi.id,
      scholarIds: scholars.filter((s) => s.supervisorId === pi.id).map((s) => s.learnerId), amount: Math.round([3200000, 1800000, 2500000][i] * big), start: iso(now, -400 + i * 90), end: iso(now, 400 + i * 120),
      heads: [['Equipment', 0.4, 0.7], ['Manpower', 0.35, 0.55], ['Consumables', 0.1, 0.8], ['Travel', 0.05, 0.3], ['Overheads', 0.1, 0.5]].map(([head, share, used]) => ({ head: head as string, budget: Math.round([3200000, 1800000, 2500000][i] * big * (share as number)), spent: Math.round([3200000, 1800000, 2500000][i] * big * (share as number) * ((used as number) - i * 0.1)) })),
      ucDue: iso(now, 20 + i * 30), status: 'ACTIVE',
    }))
    const eq = [['GPU workstation (4× A100)', 'AI lab', 1200, true], ['3D printer', 'Maker lab', 300, true], ['Oscilloscope 500 MHz', 'Electronics lab', 150, false], ['Spectrophotometer', 'Chemistry lab', 400, true]] as const
    eq.forEach(([name, lab, rate, training], i) => db.equipment.push({ id: `eq-${tid}-${i}`, tenantId: tid, name, lab, ratePerHour: Math.round(rate * big), trainingRequired: training }))
    db.equipmentBookings.push({ id: `eb-${tid}-1`, tenantId: tid, equipmentId: `eq-${tid}-0`, userName: pis[0]?.name ?? 'PI', userId: pis[0]?.id ?? '', date: iso(now, 1), from: '10:00', to: '13:00', purpose: 'Model training run', grantId: `gr-${tid}-0` })
  }
}
