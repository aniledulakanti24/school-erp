// Phase 9 demo data: opening balances & utility bills, store & purchases, a bank statement to reconcile,
// syllabus & lesson plans, answer scripts for on-screen marking, and affiliation applications.
import type { Db } from './seed'
import { journalsFor } from './ledger'
import type { AffiliationApp, AnswerScript, PurchaseOrder, StockItem } from '@/types'

const iso = (now: Date, days: number) => { const d = new Date(now); d.setDate(d.getDate() + days); return d.toISOString().slice(0, 10) }
const at = (now: Date, days: number) => `${iso(now, days)}T10:00:00.000Z`
const hash = (s: string) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7)

export function seedPhase9(db: Db, now: Date) {
  for (const t of db.tenants.filter((x) => x.id !== 'platform')) {
    const k = t.currency === 'INR' ? 1 : 0.045
    const money = (n: number) => Math.round(n * k)
    // ---- opening balance and monthly bills (stored journals)
    db.journals.push({ id: `j-open-${t.id}`, tenantId: t.id, date: iso(now, -240), narration: 'Opening balance brought forward', source: 'OPENING', ref: 'OB', lines: [{ account: '1000', debit: money(t.type === 'SCHOOL' ? 4500000 : 12000000), credit: 0 }, { account: '1010', debit: money(50000), credit: 0 }, { account: '3000', debit: 0, credit: money(t.type === 'SCHOOL' ? 4550000 : 12050000) }] })
    for (let m = 1; m <= 6; m++) {
      const elec = money((t.type === 'SCHOOL' ? 85000 : 240000) + (m % 3) * 9000)
      db.journals.push({ id: `j-elec-${t.id}-${m}`, tenantId: t.id, date: iso(now, -30 * m + 5), narration: `Electricity bill — ${t.country === 'IN' ? 'BESCOM / MSEDCL' : 'DEWA'}`, source: 'MANUAL', ref: `EB-${m}`, lines: [{ account: '5400', debit: elec, credit: 0 }, { account: '1000', debit: 0, credit: elec }], by: 'Accounts office' })
      if (m % 2) db.journals.push({ id: `j-rep-${t.id}-${m}`, tenantId: t.id, date: iso(now, -30 * m + 12), narration: 'Building & equipment repairs', source: 'MANUAL', ref: `RM-${m}`, lines: [{ account: '5500', debit: money(32000 + m * 4100), credit: 0 }, { account: '1000', debit: 0, credit: money(32000 + m * 4100) }], by: 'Accounts office' })
    }

    // ---- store: vendors, items, purchase orders, issues
    const vendors = (t.country === 'IN' ? [['Sri Lakshmi Stationers', '29ABCDE1234F1Z5', 'Bengaluru'], ['Labline Scientific', '27AAACL9876K1ZQ', 'Pune'], ['CleanPro Supplies', '29AAGCC4521M1Z2', 'Bengaluru']] : [['Gulf Office Supplies', '', 'Dubai'], ['Emirates Lab Equipment', '', 'Sharjah'], ['Desert Clean LLC', '', 'Dubai']]).map(([name, gstin, city], i) => ({ id: `ven-${t.id}-${i}`, tenantId: t.id, name, gstin: gstin || undefined, phone: t.country === 'IN' ? `+91 80${4000 + i * 37}${1000 + i}` : `+971 4 ${300 + i}${1000 + i}`, city }))
    db.vendors.push(...vendors)
    const ITEMS: [string, string, string, number, number][] = [
      ['A4 paper (ream)', 'Stationery', 'ream', 40, 280], ['Whiteboard markers (box of 10)', 'Stationery', 'box', 15, 350], ['Chalk (box)', 'Stationery', 'box', 20, 60],
      ['Answer booklets (pack of 100)', 'Exams', 'pack', 10, 900], ['Printer toner', 'IT', 'unit', 4, 3200], ['Hand wash (5 L)', 'Housekeeping', 'can', 6, 650],
      ['Floor cleaner (5 L)', 'Housekeeping', 'can', 6, 540], [t.type === 'SCHOOL' ? 'Science lab beakers (set)' : 'Lab glassware kit', 'Laboratory', 'set', 5, 1800], ['First-aid refill kit', 'Health', 'kit', 3, 1200],
    ]
    const items: StockItem[] = ITEMS.map(([name, category, unit, reorder, cost], i) => ({ id: `itm-${t.id}-${i}`, tenantId: t.id, name, category, unit, reorderLevel: reorder, unitCost: money(cost) }))
    db.stockItems.push(...items)
    const pos: PurchaseOrder[] = [
      { id: `po-${t.id}-1`, tenantId: t.id, number: `${t.shortName}/PO/0101`, vendorId: vendors[0].id, date: iso(now, -75), lines: [{ itemId: items[0].id, qty: 120, rate: items[0].unitCost }, { itemId: items[1].id, qty: 30, rate: items[1].unitCost }, { itemId: items[2].id, qty: 40, rate: items[2].unitCost }], gstPct: t.country === 'IN' ? 12 : 5, status: 'PAID', approvedBy: 'Principal', receivedAt: at(now, -70), paidAt: at(now, -55), by: 'Store keeper' },
      { id: `po-${t.id}-2`, tenantId: t.id, number: `${t.shortName}/PO/0102`, vendorId: vendors[1].id, date: iso(now, -40), lines: [{ itemId: items[7].id, qty: 12, rate: items[7].unitCost }, { itemId: items[3].id, qty: 25, rate: items[3].unitCost }], gstPct: t.country === 'IN' ? 18 : 5, status: 'RECEIVED', approvedBy: 'Principal', receivedAt: at(now, -33), by: 'Store keeper' },
      { id: `po-${t.id}-3`, tenantId: t.id, number: `${t.shortName}/PO/0103`, vendorId: vendors[2].id, date: iso(now, -6), lines: [{ itemId: items[5].id, qty: 20, rate: items[5].unitCost }, { itemId: items[6].id, qty: 20, rate: items[6].unitCost }], gstPct: t.country === 'IN' ? 18 : 5, status: 'APPROVED', approvedBy: 'Principal', by: 'Store keeper' },
      { id: `po-${t.id}-4`, tenantId: t.id, number: `${t.shortName}/PO/0104`, vendorId: vendors[0].id, date: iso(now, -1), lines: [{ itemId: items[4].id, qty: 6, rate: items[4].unitCost }], gstPct: t.country === 'IN' ? 18 : 5, status: 'DRAFT', by: 'Store keeper' },
    ]
    db.purchaseOrders.push(...pos)
    // receipts for received POs, plus opening stock for the rest
    pos.filter((p) => p.receivedAt).forEach((p) => p.lines.forEach((l, i) => db.stockMoves.push({ id: `mv-${p.id}-${i}`, tenantId: t.id, itemId: l.itemId, date: p.receivedAt!.slice(0, 10), qty: l.qty, type: 'RECEIPT', rate: l.rate, ref: p.number, by: 'Store keeper' })))
    items.forEach((it, i) => { db.stockMoves.push({ id: `mv-ob-${it.id}`, tenantId: t.id, itemId: it.id, date: iso(now, -200), qty: i === 4 ? 5 : i === 8 ? 2 : i === 3 ? 22 : it.reorderLevel * 3, type: 'ADJUST', rate: it.unitCost, ref: 'Opening stock', by: 'Store keeper' }) })
    const depts = t.type === 'SCHOOL' ? ['Primary wing', 'Senior wing', 'Exam cell', 'Science lab', 'Housekeeping'] : ['CSE department', 'ECE department', 'Exam cell', 'Chemistry lab', 'Housekeeping']
    ;[[0, 70], [1, 22], [2, 31], [3, 20], [7, 9], [5, 10], [6, 9], [0, 34], [8, 1]].forEach(([i, q], n) => db.stockMoves.push({ id: `mv-iss-${t.id}-${n}`, tenantId: t.id, itemId: items[i].id, date: iso(now, -60 + n * 6), qty: -q, type: 'ISSUE', rate: items[i].unitCost, ref: `ISS-${String(n + 1).padStart(3, '0')}`, department: depts[n % depts.length], by: 'Store keeper' }))

    // ---- bank statement: mirrors bank journals, with timing differences and unrecorded items
    const js = journalsFor(db, t.id).filter((j) => j.date >= iso(now, -60) && j.lines.some((l) => l.account === '1000'))
    js.forEach((j, i) => {
      const l = j.lines.find((x) => x.account === '1000')!
      const amt = l.debit - l.credit
      if (hash(j.id) % 11 === 3 && amt > 0) return // deposit still in transit
      const d = new Date(`${j.date}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + (hash(j.id) % 3))
      db.bankLines.push({ id: `bl-${t.id}-${i}`, tenantId: t.id, date: d.toISOString().slice(0, 10), description: amt > 0 ? `NEFT/UPI CR ${j.ref}` : `${j.source === 'PAYROLL' ? 'SALARY BULK DR' : 'DR'} ${j.ref}`, amount: Math.round(amt * 100) / 100, reference: j.ref })
    })
    db.bankLines.push(
      { id: `bl-${t.id}-chg`, tenantId: t.id, date: iso(now, -20), description: 'SMS ALERT & SERVICE CHARGES', amount: -money(590), reference: 'CHG-QTR' },
      { id: `bl-${t.id}-int`, tenantId: t.id, date: iso(now, -2), description: 'INTEREST CREDIT — SAVINGS SWEEP', amount: money(18420), reference: 'INT-Q3' },
      { id: `bl-${t.id}-unk`, tenantId: t.id, date: iso(now, -9), description: 'UPI CR 9876XXXX12 UNKNOWN', amount: money(12500), reference: 'UPI-UNID' },
    )

    // ---- syllabus & lesson plans for courses that have lessons
    const courses = [...new Set(db.lessons.filter((l) => l.tenantId === t.id).map((l) => l.courseId))]
    for (const cid of courses) {
      const mods = [...new Set(db.lessons.filter((l) => l.courseId === cid).map((l) => l.module))]
      const names = [...mods, ...['Revision & application', 'Projects & assessment', 'Applications & case studies', 'Exam preparation'].slice(0, Math.max(0, 6 - mods.length))]
      names.forEach((m, u) => db.syllabus.push({ id: `syl-${cid}-${u}`, tenantId: t.id, courseId: cid, no: u + 1, title: m, topics: [...new Set([...db.lessons.filter((l) => l.courseId === cid && l.module === m).map((l) => l.title), `${m}: practice`, `${m}: review`])].slice(0, 4), hours: 6 + (u % 3) * 2 }))
    }
    const slots = [...new Map(db.slots.filter((s) => s.tenantId === t.id && courses.includes(s.courseId)).map((s) => [`${s.sectionId}|${s.courseId}`, s])).values()]
    slots.forEach((s, k) => {
      const lag = k % 5 // some classes fall behind the term
      const units = db.syllabus.filter((u) => u.courseId === s.courseId)
      for (let w = 6; w >= 0; w--) {
        const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate()); monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7) - w * 7)
        const unit = units[Math.min(units.length - 1, Math.floor((6 - w) / 2))]
        if (!unit) continue
        const topics = unit.topics.slice(((6 - w) % 2) * 2, ((6 - w) % 2) * 2 + 2)
        db.lessonPlans.push({ id: `lp-${s.sectionId}-${s.courseId}-${w}`, tenantId: t.id, sectionId: s.sectionId, courseId: s.courseId, staffId: s.staffId, weekOf: `${monday.getFullYear()}-${String(monday.getMonth() + 1).padStart(2, '0')}-${String(monday.getDate()).padStart(2, '0')}`, unitId: unit.id, topics, objectives: `Learners can explain and apply ${topics.join(' and ').toLowerCase()}.`, activities: 'Warm-up questions (5 min), guided explanation with examples, pair practice, exit ticket.', assessment: 'Exit ticket and two homework questions.', status: w === 0 ? 'SUBMITTED' : 'APPROVED', reviewer: w === 0 ? undefined : t.type === 'SCHOOL' ? 'Academic coordinator' : 'Head of department', reviewNote: w === 0 ? undefined : 'Approved.', delivered: w === 0 || w <= lag ? [] : w === lag + 1 ? topics.slice(0, 1) : topics, updatedAt: at(now, -w * 7) })
      }
    })
  }

  // ---- on-screen marking: one bundle for the demo engineering section
  const eng = db.learners.find((l) => l.id === db.users.find((u) => u.id === 'u-iit-student')?.personId)
  const asmt = db.assessments.find((a) => a.tenantId === 'iit' && a.status === 'MARKS_ENTRY') ?? db.assessments.find((a) => a.tenantId === 'iit' && a.status === 'SCHEDULED')
  const slot = eng && (db.slots.find((s) => s.sectionId === eng.sectionId && /operating/i.test(db.courses.find((c) => c.id === s.courseId)?.name ?? '')) ?? db.slots.find((s) => s.sectionId === eng.sectionId))
  const examiner = db.users.find((u) => u.id === 'u-iit-faculty')?.personId
  if (eng && asmt && slot) {
    const questions = [
      { no: 1, text: 'Define a process and list the states in its life cycle.', max: 4 },
      { no: 2, text: 'Compare FCFS and Round Robin scheduling with an example.', max: 6 },
      { no: 3, text: 'What are the four necessary conditions for deadlock?', max: 4 },
      { no: 4, text: 'Explain paging and how a page table maps a logical address.', max: 6 },
    ]
    const bundle = { id: 'osm-iit-1', tenantId: 'iit', assessmentId: asmt.id, sectionId: eng.sectionId, courseId: slot.courseId, questions, examinerId: examiner ?? slot.staffId, createdAt: at(now, -3) }
    db.osmBundles.push(bundle)
    const A = [
      ['A process is a program in execution. States: new, ready, running, waiting, terminated.', 'A process is a running program. It can be ready or running.'],
      ['FCFS runs jobs in arrival order, so a long job delays short ones (convoy effect). Round Robin gives each process a time quantum, e.g. q = 4 ms, so response time is better.', 'FCFS is first come first serve. RR uses time slices. RR is better.'],
      ['Mutual exclusion, hold and wait, no preemption, circular wait.', 'Mutual exclusion and circular wait.'],
      ['Paging divides memory into fixed frames and the process into pages. The page number indexes the page table to get the frame, and the offset is added.', 'Memory is divided into pages and a table stores them.'],
    ]
    db.learners.filter((l) => l.sectionId === eng.sectionId && l.status === 'ACTIVE').forEach((l, i) => {
      const good = (hash(l.id) % 3) !== 0
      const evaluated = i % 2 === 1
      const marks = evaluated ? questions.map((q, n) => (good ? q.max - (n % 2) : Math.ceil(q.max / 2) - (n % 2))) : questions.map(() => null)
      const s: AnswerScript = { id: `as-${l.id}`, tenantId: 'iit', bundleId: bundle.id, learnerId: l.id, code: `OS-${String(48210 + i * 7).padStart(6, '0')}`, answers: A.map((a) => a[good ? 0 : 1]), marks, notes: questions.map(() => ''), status: evaluated ? 'EVALUATED' : 'PENDING', evaluatedAt: evaluated ? at(now, -1) : undefined }
      db.answerScripts.push(s)
    })
  }

  // ---- affiliation applications (university)
  const uni = db.tenants.find((t) => t.type === 'UNIVERSITY')
  if (uni) {
    const docs = ['Society / trust registration', 'Land & building documents', 'Fire & structural safety certificate', 'Faculty list with qualifications', 'Library & lab inventory', 'Fee structure', 'Audited accounts (3 years)']
    const APPS: [string, string, AffiliationApp['kind'], [string, number][], AffiliationApp['stage'], number][] = [
      ['Al Noor College of Engineering', 'Sharjah', 'NEW', [['BSc Computer Science', 60], ['BSc Data Science', 40]], 'SCRUTINY', -12],
      ['Gulf Institute of Management', 'Ajman', 'RENEWAL', [['BBA', 120]], 'INSPECTION', -30],
      ['Crescent Arts & Science College', 'Ras Al Khaimah', 'NEW_COURSE', [['BSc Psychology', 40]], 'COMMITTEE', -48],
      ['Horizon Women’s College', 'Fujairah', 'RENEWAL', [['BCom', 90], ['BSc Mathematics', 40]], 'APPROVED', -95],
      ['Sunrise Polytechnic', 'Umm Al Quwain', 'NEW', [['Diploma in Computer Engineering', 60]], 'APPLIED', -3],
    ]
    APPS.forEach(([college, city, kind, progs, stage, back], i) => {
      const order = ['APPLIED', 'SCRUTINY', 'INSPECTION', 'COMMITTEE', 'APPROVED']
      const reached = order.indexOf(stage)
      const a: AffiliationApp = {
        id: `aff-${i}`, tenantId: uni.id, number: `AFF/${now.getFullYear()}/${String(31 + i).padStart(3, '0')}`, college, city, principal: ['Dr. Fatima Haddad', 'Dr. Omar Siddiqui', 'Dr. Leena Thomas', 'Dr. Mariam Al Ali', 'Eng. Ravi Menon'][i], kind,
        programmes: progs.map(([name, intake]) => ({ name, intake })), documents: docs.map((d, n) => ({ name: d, ok: reached >= 1 ? !(i === 0 && n === 2) : null })),
        stage, fee: kind === 'NEW' ? 50000 : kind === 'RENEWAL' ? 15000 : 20000, feePaid: reached >= 1 || i === 4,
        inspection: reached >= 3 ? { date: iso(now, back + 20), team: ['Prof. Elena Al Hashimi', 'Dr. Ahmed Rahman', 'External: Prof. K. Iyer'], scores: { infrastructure: 8, faculty: 7, library: 7, labs: 8, governance: 9 }, report: 'Adequate classrooms and labs; two faculty vacancies to be filled before admissions.' } : reached === 2 ? { date: iso(now, 4), team: ['Prof. Elena Al Hashimi', 'Dr. Ahmed Rahman'], scores: {}, report: '' } : undefined,
        decision: stage === 'APPROVED' ? 'Affiliation renewed for three years.' : undefined, certificateNo: stage === 'APPROVED' ? `${uni.shortName}/AFF/${now.getFullYear()}/0${17 + i}` : undefined, validUntil: stage === 'APPROVED' ? iso(now, 365 * 3) : undefined,
        timeline: order.slice(0, reached + 1).map((_s, n) => ({ at: at(now, back + n * 10), by: n === 0 ? college : 'Affiliation cell', text: ['Application submitted', 'Documents under scrutiny', 'Inspection scheduled', 'Placed before the affiliation committee', 'Approved by the Academic Council'][n] })),
        createdAt: at(now, back),
      }
      db.affiliations.push(a)
    })
  }
}
