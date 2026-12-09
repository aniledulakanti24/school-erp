// Phase 10 seed: early years & primary — daily reports, moments with consent, milestones, numeracy, permission slips,
// mid-day meals, medicines, the parent shop, day-care and learning-outcome records. Demo school: gps.
import type { Db } from './seed'
import { MILESTONES, NUMERACY_TASKS, OUTCOMES, bandForAge, gradeOf, numeracyLevel } from '@/lib/earlyYears'
import type { Ate, DailyLog, Invoice, Learner, Mood, Moment, PhotoConsent, ShopItem } from '@/types'

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const shift = (now: Date, days: number) => { const d = new Date(now.getFullYear(), now.getMonth(), now.getDate()); d.setDate(d.getDate() + days); return d }
function rng(seed: number) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 } }
const ageYears = (dob: string, now: Date) => (now.getTime() - Date.parse(dob)) / (365.25 * 86400_000)

/** Illustrative scene (no real photos of children): a colourful SVG with simple figures and a label. */
export function scene(label: string, n: number) {
  const pal = [['#fde68a', '#f97316'], ['#bbf7d0', '#16a34a'], ['#bfdbfe', '#2563eb'], ['#fbcfe8', '#db2777'], ['#ddd6fe', '#7c3aed'], ['#fecaca', '#dc2626']][n % 6]
  const kids = Array.from({ length: 3 + (n % 3) }, (_, i) => { const x = 70 + i * 90 + ((n * 13) % 30); const c = ['#f59e0b', '#10b981', '#3b82f6', '#ec4899', '#8b5cf6'][(i + n) % 5]; return `<circle cx="${x}" cy="150" r="18" fill="#fcd9b6"/><rect x="${x - 20}" y="170" width="40" height="55" rx="14" fill="${c}"/>` }).join('')
  const sun = n % 2 ? '<circle cx="470" cy="60" r="30" fill="#facc15"/>' : '<path d="M420 70 q20-30 40 0 q20-30 40 0 z" fill="#fff" opacity=".9"/>'
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 560 320"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${pal[0]}"/><stop offset="1" stop-color="#ffffff"/></linearGradient></defs><rect width="560" height="320" fill="url(#g)"/>${sun}<rect y="240" width="560" height="80" fill="${pal[1]}" opacity=".25"/>${kids}<text x="24" y="296" font-family="Segoe UI, sans-serif" font-size="22" font-weight="600" fill="${pal[1]}">${label.replace(/[<&>]/g, '')}</text></svg>`
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`
}

export function seedPhase10(db: Db, now: Date) {
  const t = db.tenants.find((x) => x.id === 'gps')
  if (!t) return
  const r = rng(20261201)
  const pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)]
  const sections = db.sections.filter((s) => s.tenantId === t.id)
  const early = sections.filter((s) => gradeOf(s.name) <= 3) // LKG, UKG, G1–G3
  const kidsOf = (sid: string) => db.learners.filter((l) => l.sectionId === sid && l.status === 'ACTIVE')
  const schoolDays = (back: number) => Array.from({ length: back }, (_, i) => shift(now, -i)).filter((d) => t.weekDays.includes(((d.getDay() + 6) % 7) + 1))
  const teacher = (sid: string) => db.staff.find((s) => s.id === sections.find((x) => x.id === sid)?.classTeacherId)?.name ?? 'Class teacher'

  // photo consent: most families share, a few class-only, a few opt out
  db.learners.filter((l) => l.tenantId === t.id).forEach((l, i) => db.photoConsent.push({ learnerId: l.id, tenantId: t.id, level: (i % 17 === 5 && l.id !== db.users.find((u) => u.id === 'u-gps-kid')?.personId ? 'NONE' : i % 9 === 4 ? 'CLASS_ONLY' : 'SHARE') as PhotoConsent, by: l.guardians[0]?.name ?? 'Parent', at: `${t.createdAt}T09:00:00.000Z` }))

  // ---- daily reports: last 6 school days for LKG–G3
  const HIGHLIGHTS = ['Built a tower with blocks and counted the pieces', 'Sang the rain song with actions', 'Painted a sunflower', 'Sorted leaves by size in the garden', 'Read a picture book with a friend', 'Practised writing the letter “m”', 'Played a number hopscotch game', 'Helped tidy the reading corner']
  const NOTES = ['A cheerful day!', 'Please send a spare set of clothes tomorrow.', 'Was a little quiet after lunch.', 'Made a new friend today.', 'Ate well and rested.', '']
  for (const s of early) for (const d of schoolDays(9).slice(0, 6)) for (const l of kidsOf(s.id)) {
    const pre = gradeOf(s.name) === 0
    const meals: DailyLog['meals'] = [{ meal: 'SNACK', ate: pick<Ate>(['ALL', 'ALL', 'MOST', 'SOME']) }, { meal: 'LUNCH', ate: pick<Ate>(['ALL', 'MOST', 'MOST', 'SOME', 'NONE']) }]
    db.dailyLogs.push({ id: `dl-${l.id}-${ymd(d)}`, tenantId: t.id, learnerId: l.id, sectionId: s.id, date: ymd(d), meals, napMins: pre ? pick([20, 30, 40, 45, null]) : null, toilet: pre ? Math.floor(r() * 3) + 1 : 0, mood: pick<Mood>(['HAPPY', 'HAPPY', 'HAPPY', 'CALM', 'TIRED', 'UPSET']), highlight: pick(HIGHLIGHTS), note: pick(NOTES), by: teacher(s.id), updatedAt: `${ymd(d)}T10:30:00.000Z`, seenAt: d.getTime() < shift(now, -1).getTime() ? `${ymd(d)}T14:00:00.000Z` : undefined })
  }

  // ---- moments (illustrations) for each early section
  const CAPTIONS: [string, Moment['kind']][] = [['Sports day warm-up', 'EVENT'], ['Garden walk: finding leaves', 'PHOTO'], ['Clay animals', 'ARTWORK'], ['Story circle', 'PHOTO'], ['Diwali diyas we painted', 'ARTWORK'], ['Shapes treasure hunt', 'PHOTO'], ['Children’s Day assembly', 'EVENT'], ['My family drawing', 'ARTWORK']]
  early.forEach((s, si) => {
    const kids = kidsOf(s.id).filter((l) => db.photoConsent.find((c) => c.learnerId === l.id)?.level !== 'NONE')
    CAPTIONS.forEach(([caption, kind], i) => {
      const d = shift(now, -(i * 3 + (si % 3)))
      const tagged = kind === 'ARTWORK' ? [kids[(i + si) % kids.length]?.id].filter(Boolean) as string[] : kids.slice((i * 4) % Math.max(1, kids.length - 5), (i * 4) % Math.max(1, kids.length - 5) + 5).map((k) => k.id)
      db.moments.push({ id: `mo-${s.id}-${i}`, tenantId: t.id, sectionId: s.id, date: ymd(d), caption, kind, image: scene(caption, i + si), learnerIds: tagged, by: teacher(s.id), hearts: [], portfolio: kind === 'ARTWORK' })
    })
  })

  // ---- development milestones & observations for LKG / UKG / G1
  const OBS = ['Shared crayons without being asked and helped a friend finish.', 'Counted 12 beads correctly and wanted to keep going.', 'Told the class about a visit to grandparents with lots of detail.', 'Balanced on the beam for the first time today.', 'Hummed the new song all through art time.']
  for (const s of early.filter((x) => gradeOf(x.name) <= 3)) for (const l of kidsOf(s.id)) {
    const band = bandForAge(ageYears(l.dob, now))
    MILESTONES.filter((m) => m.band === band).forEach((m) => { const x = r(); if (x < 0.85) db.milestones.push({ learnerId: l.id, tenantId: t.id, milestoneId: m.id, status: x < 0.55 ? 'ACHIEVED' : x < 0.75 ? 'EMERGING' : 'NOT_YET', at: `${ymd(shift(now, -Math.floor(r() * 40)))}T11:00:00.000Z`, by: teacher(s.id) }) })
    if (r() < 0.5) db.observations.push({ id: `ob-${l.id}`, tenantId: t.id, learnerId: l.id, domain: pick(['PHYSICAL', 'SOCIO_EMOTIONAL', 'LANGUAGE', 'COGNITIVE', 'CULTURAL'] as const), note: pick(OBS), date: ymd(shift(now, -Math.floor(r() * 20))), by: teacher(s.id), shared: r() < 0.6 })
  }

  // ---- numeracy checks for Grades 1–3: a baseline and (for most) a recent check
  for (const s of early.filter((x) => gradeOf(x.name) >= 1)) {
    const g = gradeOf(s.name)
    for (const l of kidsOf(s.id)) {
      const ability = g + r() * 2.2 - 0.6
      const mk = (bonus: number) => Object.fromEntries(NUMERACY_TASKS.map((task, i) => [task.id, Math.max(0, Math.min(5, Math.round(5 - (i - ability - bonus) * 2.2 + (r() - 0.5) * 2)))]))
      const base = mk(-0.6)
      db.numeracy.push({ id: `nu-${l.id}-1`, tenantId: t.id, learnerId: l.id, date: ymd(shift(now, -75)), by: teacher(s.id), scores: base, level: numeracyLevel(base) })
      if (r() < 0.8) { const rec = mk(0); db.numeracy.push({ id: `nu-${l.id}-2`, tenantId: t.id, learnerId: l.id, date: ymd(shift(now, -8)), by: teacher(s.id), scores: rec, level: numeracyLevel(rec) }) }
    }
  }

  // ---- permission slips
  const g3 = sections.filter((s) => gradeOf(s.name) === 3)
  const trip = { id: 'ps-gps-1', tenantId: t.id, title: 'Field trip: Lalbagh Botanical Garden', details: 'Leaving school at 8:30 am by school bus, back by 1:30 pm. Packed lunch and water bottle; wear the house T-shirt and a cap. Teachers and two parent volunteers accompany each bus.', sectionIds: g3.map((s) => s.id), eventDate: ymd(shift(now, 12)), deadline: ymd(shift(now, 6)), fee: 350, by: 'Rahul Fernandes', createdAt: `${ymd(shift(now, -2))}T09:00:00.000Z`, responses: [] as { learnerId: string; answer: 'YES' | 'NO'; by: string; at: string }[] }
  g3.flatMap((s) => kidsOf(s.id)).forEach((l, i) => { if (i % 3 !== 0 && l.id !== db.users.find((u) => u.id === 'u-gps-kid')?.personId) trip.responses.push({ learnerId: l.id, answer: i % 11 === 1 ? 'NO' : 'YES', by: l.guardians[0]?.name ?? 'Parent', at: `${ymd(shift(now, -1))}T19:00:00.000Z` }) })
  db.permissionSlips.push(trip)
  db.permissionSlips.push({ id: 'ps-gps-2', tenantId: t.id, title: 'Annual day: stage participation & photos', details: 'Your child is in the group dance. Rehearsals run after school (3:00–4:00 pm) for two weeks. Photos and video of the performance will be shared with class parents only.', sectionIds: early.map((s) => s.id), eventDate: ymd(shift(now, 20)), deadline: ymd(shift(now, 9)), fee: 0, by: 'Rahul Fernandes', createdAt: `${ymd(shift(now, -4))}T09:00:00.000Z`, responses: [] })

  // ---- mid-day meals: last 20 school days and the coming week's menu
  const MENUS: [string[], string[]][] = [[['Rice', 'Dal tadka', 'Mixed vegetable', 'Banana'], []], [['Vegetable pulao', 'Raita', 'Egg / paneer'], ['Milk', 'Egg']], [['Chapati', 'Chana masala', 'Salad'], ['Gluten']], [['Lemon rice', 'Sambar', 'Peanut chikki'], ['Peanut']], [['Khichdi', 'Curd', 'Seasonal fruit'], ['Milk']], [['Upma', 'Coconut chutney', 'Sprouts'], ['Gluten']]]
  const enrolled = db.learners.filter((l) => l.tenantId === t.id && l.status === 'ACTIVE' && gradeOf(sections.find((s) => s.id === l.sectionId)?.name ?? '') <= 8).length
  schoolDays(30).slice(0, 20).forEach((d, i) => { const [menu, allergens] = MENUS[d.getDay() % MENUS.length]; db.meals.push({ id: `meal-${ymd(d)}`, tenantId: t.id, date: ymd(d), menu, allergens, enrolled, served: i === 0 ? null : Math.round(enrolled * (0.86 + r() * 0.1)), recordedBy: i === 0 ? undefined : 'Mid-day meal in-charge', foodGrainKg: i === 0 ? undefined : Math.round(enrolled * 0.1 * 10) / 10 }) })
  for (let k = 1; k <= 7; k++) { const d = shift(now, k); if (!t.weekDays.includes(((d.getDay() + 6) % 7) + 1)) continue; const [menu, allergens] = MENUS[d.getDay() % MENUS.length]; db.meals.push({ id: `meal-${ymd(d)}`, tenantId: t.id, date: ymd(d), menu, allergens, enrolled, served: null }) }

  // ---- medicines (demo child has a pending request from the parent)
  const kid = db.learners.find((l) => l.id === db.users.find((u) => u.id === 'u-gps-kid')?.personId)
  const kidClass = kid ? kidsOf(kid.sectionId) : []
  const other = kidClass.find((l) => l.id !== kid?.id)
  if (other) db.medicines.push({ id: 'med-gps-1', tenantId: t.id, learnerId: other.id, medicine: 'Amoxicillin syrup 125 mg/5 ml', dose: '5 ml', times: ['12:30'], from: ymd(shift(now, -3)), to: ymd(shift(now, 2)), reason: 'Throat infection — prescribed by family doctor', requestedBy: other.guardians[0]?.name ?? 'Parent', requestedAt: `${ymd(shift(now, -4))}T18:00:00.000Z`, status: 'APPROVED', reviewedBy: 'School nurse', doses: [3, 2, 1].map((b) => ({ at: `${ymd(shift(now, -b))}T07:00:00.000Z`, time: '12:30', by: 'School nurse', given: true })) })
  if (kid) db.medicines.push({ id: 'med-gps-2', tenantId: t.id, learnerId: kid.id, medicine: 'Cetirizine syrup 5 mg/5 ml', dose: '2.5 ml', times: ['11:00'], from: ymd(now), to: ymd(shift(now, 4)), reason: 'Seasonal allergy', requestedBy: db.users.find((u) => u.id === 'u-gps-parent')?.name ?? 'Parent', requestedAt: `${ymd(shift(now, -1))}T20:00:00.000Z`, status: 'PENDING', doses: [] })

  // ---- parent shop
  const sizes = ['22', '24', '26', '28', '30', '32', '34']
  const items: [string, ShopItem['category'], number, string[] | undefined, string[] | undefined][] = [
    ['Uniform shirt (white)', 'UNIFORM', 420, sizes, undefined], ['Uniform shorts / skirt (navy)', 'UNIFORM', 480, sizes, undefined], ['House T-shirt', 'UNIFORM', 350, sizes, undefined],
    ['School tie & belt set', 'UNIFORM', 220, undefined, undefined], ['Winter sweater (navy)', 'UNIFORM', 780, sizes, undefined], ['PE shoes (white)', 'UNIFORM', 650, ['10', '11', '12', '13', '1', '2', '3', '4'], undefined],
    ['Book kit — Grade 1', 'BOOKS', 2350, undefined, ['G1']], ['Book kit — Grade 2', 'BOOKS', 2480, undefined, ['G2']], ['Book kit — Grade 3', 'BOOKS', 2690, undefined, ['G3']], ['Book kit — Grade 4', 'BOOKS', 2840, undefined, ['G4']], ['Book kit — Grade 5', 'BOOKS', 2990, undefined, ['G5']],
    ['Notebook set (12)', 'KIT', 540, undefined, undefined], ['Art & craft kit', 'KIT', 690, undefined, undefined], ['School bag', 'OTHER', 950, undefined, undefined], ['Steel water bottle', 'OTHER', 380, undefined, undefined],
  ]
  items.forEach(([name, category, price, sz, grades], i) => db.shopItems.push({ id: `shop-gps-${i}`, tenantId: t.id, name, category, price, sizes: sz, grades, stock: sz ? Object.fromEntries(sz.map((s, j) => [s, (i * 7 + j * 5) % 23 === 0 ? 0 : 6 + ((i + j) % 9)])) : { '-': i === 13 ? 3 : 25 + i } }))

  // ---- day-care: a few LKG–G2 children on plans, sessions for the last 8 school days
  const daycareKids = early.filter((s) => gradeOf(s.name) <= 2).flatMap((s) => kidsOf(s.id).slice(0, 2))
  daycareKids.forEach((l, i) => {
    db.daycarePlans.push({ learnerId: l.id, tenantId: t.id, plan: i % 3 === 0 ? 'HOURLY' : 'MONTHLY', since: ymd(shift(now, -60)) })
    schoolDays(14).slice(1, 9).forEach((d, k) => { if ((i + k) % 4 === 3) return; const late = (i + k) % 7 === 0; db.daycareSessions.push({ id: `dc-${l.id}-${ymd(d)}`, tenantId: t.id, learnerId: l.id, date: ymd(d), inAt: '14:30', outAt: late ? '18:50' : pick(['16:45', '17:15', '17:40', '18:10']), pickedBy: l.guardians[k % 2]?.name ?? 'Parent', by: 'Day-care staff' }) })
  })

  // ---- learning-outcome records for Grades 1–3 (Maths, English, EVS)
  for (const s of early.filter((x) => gradeOf(x.name) >= 1)) {
    const los = OUTCOMES.filter((o) => o.grade === gradeOf(s.name))
    for (const l of kidsOf(s.id)) los.forEach((o, i) => { if (i % 4 === 3) return; db.outcomes.push({ tenantId: t.id, learnerId: l.id, code: o.code, level: (r() < 0.2 ? 1 : r() < 0.6 ? 2 : 3) as 1 | 2 | 3, at: `${ymd(shift(now, -Math.floor(r() * 30)))}T10:00:00.000Z`, by: teacher(s.id) }) })
  }
}

export function seedRte(db: Db, now: Date) {
  const t = db.tenants.find((x) => x.id === 'gps'); if (!t) return
  const lkg = db.programs.find((p) => p.tenantId === t.id && p.code === 'LKG'); const g1 = db.programs.find((p) => p.tenantId === t.id && p.code === 'G1')
  const first = ['Aarav', 'Saanvi', 'Ishaan', 'Myra', 'Vihaan', 'Anika', 'Kabir', 'Diya', 'Arjun', 'Kiara', 'Reyansh', 'Navya', 'Atharv', 'Pari', 'Dhruv', 'Riya', 'Shaurya', 'Aadhya']
  const last = ['Kumar', 'Reddy', 'Gowda', 'Nayak', 'Shetty', 'Rao', 'Hegde', 'Pillai', 'Naidu', 'Das', 'Bhat', 'Iyer', 'Joshi', 'Menon', 'Patil', 'Kulkarni', 'Gupta', 'Singh']
  // more RTE applicants than seats (LKG has 20), so the lottery decides
  const names = Array.from({ length: 40 }, (_, i) => `${first[i % first.length]} ${last[(i * 7 + 3) % last.length]}`)
  // realistic birth dates for the general entry-class applications (most eligible, a few too young)
  const ENTRY: Record<string, number> = { NUR: 3, LKG: 4, UKG: 5, G1: 6 }
  const sess = now.getMonth() >= 3 ? now.getFullYear() + 1 : now.getFullYear()
  db.applications.filter((a) => a.tenantId === t.id && a.category !== 'RTE').forEach((a, i) => { const code = db.programs.find((p) => p.id === a.programId)?.code ?? ''; if (ENTRY[code] === undefined) return; a.dob = `${sess - ENTRY[code] - (i % 6 === 2 ? 0 : 1)}-${String(4 + (i % 9)).padStart(2, '0')}-${String(2 + ((i * 3) % 26)).padStart(2, '0')}` })
  names.forEach((n, i) => {
    const p = i < 34 ? lkg : g1; if (!p) return
    const age = p.code === 'LKG' ? 4 : 6
    const session = now.getMonth() >= 3 ? now.getFullYear() + 1 : now.getFullYear()
    // one in seven is a year too young, to show the age check
    const dob = `${session - age - (i % 7 === 3 ? 0 : 1)}-${String(4 + ((i * 5) % 9)).padStart(2, '0')}-${String(3 + ((i * 7) % 25)).padStart(2, '0')}`
    const created = new Date(now); created.setDate(created.getDate() - 20 + i)
    db.applications.push({ id: `app-rte-${i}`, tenantId: t.id, number: `GPS/ADM/${session}/R${String(i + 1).padStart(3, '0')}`, applicantName: n, dob, gender: i % 2 ? 'F' : 'M', programId: p.id, stage: i % 5 === 4 ? 'APPLIED' : 'DOCS_VERIFIED', category: 'RTE', source: 'Website', guardianName: `Parent of ${n.split(' ')[0]}`, phone: `+91 90000 0${1000 + i}`, email: `rte${i + 1}@mail.example`, documents: [{ name: 'Birth certificate', verified: i % 5 !== 4 }, { name: 'Income / EWS certificate', verified: i % 5 !== 4 }, { name: 'Residence proof (within 1 km)', verified: i % 5 !== 4 }], notes: [], createdAt: created.toISOString(), updatedAt: created.toISOString() })
  })
}

export const learnerSection = (db: Db, l: Learner) => db.sections.find((s) => s.id === l.sectionId)

/** Fee history the way Indian schools bill: Term 1 (mostly settled), Term 2 (seeded earlier) and monthly transport. */
export function seedFeeHistory(db: Db, now: Date) {
  const t = db.tenants.find((x) => x.id === 'gps'); if (!t) return
  const r = rng(4471)
  const day = (off: number) => { const d = shift(now, off); return ymd(d) }
  let n = db.invoices.filter((i) => i.tenantId === t.id).length
  const term2 = db.invoices.filter((i) => i.tenantId === t.id)
  const at = (off: number) => `${day(off)}T${String(9 + Math.floor(r() * 8)).padStart(2, '0')}:${String(Math.floor(r() * 60)).padStart(2, '0')}:00`
  const methods = ['UPI', 'UPI', 'NET_BANKING', 'CASH', 'CHEQUE', 'CARD'] as const
  for (const inv of term2) {
    // Term 1, due ~4 months ago: 90% paid on time, 4% part-paid, 6% still unpaid
    n++
    const items = inv.items.map((x) => ({ ...x, amount: Math.round(x.amount * 0.95 / 50) * 50 }))
    const t1 = { id: `${t.id}-inv-t1-${n}`, tenantId: t.id, number: `${t.shortName}-${now.getFullYear()}-${String(n).padStart(5, '0')}`, learnerId: inv.learnerId, structureId: inv.structureId, title: inv.title.replace('Term 2', 'Term 1'), items, discount: Math.round(inv.discount * 0.95 / 50) * 50, discountReason: inv.discountReason, lateFee: 0, dueDate: day(-125), issuedOn: day(-155), payments: [] as Invoice['payments'] }
    const net = items.reduce((a, x) => a + x.amount, 0) - t1.discount
    const p = r()
    const m = methods[Math.floor(r() * methods.length)]
    if (net > 0 && p < 0.9) t1.payments.push({ id: `${t1.id}-p1`, amount: net, method: m, reference: `${m.slice(0, 3)}${Math.floor(r() * 1e9)}`, at: at(-125 - Math.floor(r() * 25)), receivedBy: m === 'CASH' || m === 'CHEQUE' ? 'Accounts office' : 'Online gateway' })
    else if (net > 0 && p < 0.94) { t1.payments.push({ id: `${t1.id}-p1`, amount: Math.round(net * 0.5 / 100) * 100, method: m, reference: `${m.slice(0, 3)}${Math.floor(r() * 1e9)}`, at: at(-120), receivedBy: 'Accounts office' }); t1.lateFee = 500 }
    else if (net > 0) t1.lateFee = 500
    db.invoices.push(t1)
  }
  // this morning at the fee counter: a handful of receipts so the day book is not empty
  const open = db.invoices.filter((i) => i.tenantId === t.id && i.title.includes('Term 2') && i.payments.reduce((x, p) => x + p.amount, 0) === 0 && i.items.reduce((x, it) => x + it.amount, 0) - i.discount > 0).slice(0, 14)
  open.forEach((inv, k) => {
    const net = inv.items.reduce((x, it) => x + it.amount, 0) - inv.discount
    const m = (['CASH', 'UPI', 'CASH', 'CHEQUE', 'UPI', 'CARD'] as const)[k % 6]
    const hh = 8 + Math.floor(k / 3); const mm = (k * 11) % 60
    const when = new Date(now.getFullYear(), now.getMonth(), now.getDate(), Math.min(hh, now.getHours() || hh), mm).toISOString()
    const receiptNo = `${t.shortName}/RCT/${now.getFullYear()}/${String(901 + k).padStart(5, '0')}`
    inv.payments.push({ id: `${inv.id}-pc${k}`, amount: k % 4 === 3 ? Math.round(net / 2 / 100) * 100 : net, method: m, reference: m === 'CHEQUE' ? `CHQ ${400100 + k} · SBI` : m === 'CASH' ? receiptNo : `${m}${Math.floor(r() * 1e9)}`, at: when, receivedBy: 'Accounts office', receiptNo })
  })
  // monthly transport for bus riders: Oct paid, Nov mostly paid, Dec just issued
  const riders = new Set(db.busRoutes.filter((b) => b.tenantId === t.id).flatMap((b) => Object.keys(b.riders)))
  for (const learnerId of riders) {
    ;[['October', -55, 0.97], ['November', -25, 0.85], ['December', 8, 0.2]].forEach(([month, due, payP]) => {
      n++
      const inv = { id: `${t.id}-inv-tr-${n}`, tenantId: t.id, number: `${t.shortName}-${now.getFullYear()}-${String(n).padStart(5, '0')}`, learnerId, structureId: `${t.id}-transport`, title: `Transport fee — ${month}`, items: [{ head: 'Transport', amount: 1800 }], discount: 0, lateFee: 0, dueDate: day(due as number), issuedOn: day((due as number) - 10), payments: [] as Invoice['payments'] }
      if (r() < (payP as number)) { const mm = methods[Math.floor(r() * methods.length)]; inv.payments.push({ id: `${inv.id}-p1`, amount: 1800, method: mm, reference: `${mm.slice(0, 3)}${Math.floor(r() * 1e9)}`, at: at(Math.min(-1, (due as number) - Math.floor(r() * 8))), receivedBy: 'Online gateway' }) }
      db.invoices.push(inv)
    })
  }
}

/** Term 1 internal assessment (notebook, subject enrichment) and co-scholastic grades for the CBSE report card. */
export function seedReportInputs(db: Db) {
  const t = db.tenants.find((x) => x.id === 'gps'); if (!t) return
  const r = rng(9001)
  const g = (): 'A' | 'B' | 'C' => { const x = r(); return x < 0.55 ? 'A' : x < 0.9 ? 'B' : 'C' }
  const REMARKS = ['A sincere and well-behaved student.', 'Participates actively in class; can read more at home.', 'Shows good progress; needs to work on neatness.', 'Helpful to classmates and curious to learn.', 'Capable — should practise regularly to improve in Mathematics.', 'Confident speaker; keep up the reading habit.']
  for (const s of db.sections.filter((x) => x.tenantId === t.id && /^G\d/.test(x.name))) {
    const courses = db.courses.filter((c) => db.slots.some((sl) => sl.sectionId === s.id && sl.courseId === c.id) && c.type !== 'ACTIVITY')
    const teacher = db.staff.find((x) => x.id === s.classTeacherId)?.name ?? 'Class teacher'
    for (const l of db.learners.filter((x) => x.sectionId === s.id && x.status === 'ACTIVE')) {
      db.coScholastic.push({ learnerId: l.id, tenantId: t.id, term: 1, work: g(), art: g(), health: g(), discipline: g(), remark: REMARKS[Math.floor(r() * REMARKS.length)], by: teacher, at: '2026-10-05T10:00:00.000Z' })
      for (const c of courses) db.internalMarks.push({ learnerId: l.id, tenantId: t.id, courseId: c.id, term: 1, notebook: 3 + Math.round(r() * 4) / 2, enrichment: 3 + Math.round(r() * 4) / 2 })
    }
  }
}
