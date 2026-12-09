// Seeds extracurricular activities (clubs, sports, arts), attendance, coach assessments, competitions and growth goals.
import type { Db } from './seed'
import type { Activity, ActivityCategory, ActivityLevel, Competition } from '@/types'

const rnd = (seed: string) => { let h = 2166136261; for (let i = 0; i < seed.length; i++) { h ^= seed.charCodeAt(i); h = Math.imul(h, 16777619) } return (h >>> 0) / 4294967295 }
const day = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

const CATALOGUE: [string, ActivityCategory, string, number[], string, number, string, string[], string][] = [
  ['Football', 'SPORTS', 'G3–G12', [2, 4], '15:30–16:30', 30, 'Main ground', ['Ball control', 'Passing', 'Stamina', 'Teamwork'], 'Skills, positions and match play; school team trials each term.'],
  ['Athletics', 'SPORTS', 'G3–G12', [1, 3, 5], '07:00–07:45', 40, 'Track', ['Speed', 'Technique', 'Stamina', 'Discipline'], 'Sprints, relays, long and high jump.'],
  ['Basketball', 'SPORTS', 'G6–G12', [2, 5], '15:30–16:30', 24, 'Court A', ['Dribbling', 'Shooting', 'Defence', 'Teamwork'], 'Fundamentals to competitive play.'],
  ['Chess Club', 'CLUB', 'G2–G12', [3], '14:45–15:45', 30, 'Library hall', ['Openings', 'Tactics', 'Endgames', 'Focus'], 'Weekly games, puzzles and inter-house tournaments.'],
  ['Robotics & Coding', 'STEM', 'G5–G10', [2], '14:45–16:00', 20, 'STEM lab', ['Logic', 'Building', 'Coding', 'Teamwork'], 'LEGO and Arduino builds; national robotics league.'],
  ['Debate & Public Speaking', 'CLUB', 'G6–G12', [4], '14:45–15:45', 25, 'Room 210', ['Content', 'Delivery', 'Rebuttal', 'Confidence'], 'Debates, MUN and elocution.'],
  ['Bharatanatyam', 'DANCE', 'G1–G10', [1, 4], '15:00–16:00', 20, 'Dance studio', ['Adavus', 'Expression', 'Rhythm', 'Posture'], 'Classical dance with annual day performance.'],
  ['Western Music & Choir', 'MUSIC', 'G2–G12', [3, 5], '15:00–16:00', 30, 'Music room', ['Pitch', 'Rhythm', 'Breathing', 'Ensemble'], 'Choir, keyboard and guitar groups.'],
  ['Art & Craft Studio', 'ARTS', 'LKG–G8', [2], '14:45–15:45', 25, 'Art room', ['Drawing', 'Colour', 'Creativity', 'Neatness'], 'Painting, clay and craft; exhibitions twice a year.'],
  ['Yoga', 'SPORTS', 'G1–G12', [1, 3], '07:00–07:40', 40, 'Yoga hall', ['Flexibility', 'Balance', 'Breathing', 'Focus'], 'Asanas, pranayama and mindfulness.'],
  ['Eco Club', 'SERVICE', 'G3–G12', [5], '14:45–15:30', 35, 'School garden', ['Initiative', 'Teamwork', 'Awareness', 'Consistency'], 'Gardening, waste audits and community drives.'],
  ['Scouts & Guides', 'SERVICE', 'G4–G10', [6], '09:00–10:30', 32, 'Ground', ['First aid', 'Knots & camping', 'Leadership', 'Service'], 'Bharat Scouts and Guides unit.'],
]
const LEVELS: ActivityLevel[] = ['BEGINNER', 'INTERMEDIATE', 'ADVANCED', 'COMPETITION']
const gradeNo = (sectionName: string) => { const m = /^G(\d+)/.exec(sectionName); return m ? Number(m[1]) : /UKG/.test(sectionName) ? 0 : -1 }
const inBand = (band: string, g: number) => { const [a, b] = band.split('–').map((x) => (x === 'LKG' ? -1 : x === 'UKG' ? 0 : Number(x.replace('G', '')))); return g >= a && g <= b }

export function seedGrowth(db: Db, now: Date) {
  for (const t of db.tenants.filter((x) => x.type === 'SCHOOL')) {
    const staff = db.staff.filter((s) => s.tenantId === t.id)
    if (!staff.length) continue
    const learners = db.learners.filter((l) => l.tenantId === t.id && l.status === 'ACTIVE')
    const secName = (id: string) => db.sections.find((s) => s.id === id)?.name ?? ''
    const acts: Activity[] = CATALOGUE.map(([name, category, grades, days, time, cap, venue, skills, description], i) => {
      const capacity = cap * 2 // two batches per activity in a school of this size
      // the demo teacher account coaches the chess club, so the coach view has something to show
      const demo = db.users.find((u) => u.tenantId === t.id && u.role === 'FACULTY')?.personId
      const coach = (name === 'Chess Club' && staff.find((x) => x.id === demo)) || staff[(i * 7 + 3) % staff.length]
      return { id: `${t.id}-act-${i + 1}`, tenantId: t.id, name, category, coachId: coach.id, coachName: coach.name, days, time, venue, capacity, fee: category === 'STEM' ? 1500 : category === 'DANCE' || category === 'MUSIC' ? 1200 : 0, grades, description, skills }
    })
    db.activities.push(...acts)
    // enrolments: most children do 1–2 activities, some none
    for (const l of learners) {
      const g = gradeNo(secName(l.sectionId))
      const options = acts.filter((a) => inBand(a.grades, g))
      const n = rnd(`${l.id}|n`) < 0.32 ? 0 : rnd(`${l.id}|n2`) < 0.75 ? 1 : 2
      const picks = [...options].sort((a, b) => rnd(`${l.id}|${a.id}`) - rnd(`${l.id}|${b.id}`)).slice(0, n)
      for (const a of picks) {
        const taken = db.activityEnrolments.filter((e) => e.activityId === a.id && e.status === 'ENROLLED').length
        if (taken >= a.capacity && rnd(`${l.id}|${a.id}|wl`) > 0.08) continue // most families pick something else when it is full
        const lv = LEVELS[Math.min(3, Math.floor(rnd(`${l.id}|${a.id}|lv`) * (g >= 8 ? 4 : g >= 4 ? 3 : 2)))]
        db.activityEnrolments.push({ id: `${a.id}-${l.id}`, tenantId: t.id, activityId: a.id, learnerId: l.id, status: taken >= a.capacity ? 'WAITLIST' : 'ENROLLED', level: lv, joinedOn: day(new Date(now.getFullYear(), 5, 15 + Math.floor(rnd(l.id) * 30))), consentBy: l.guardians[0]?.name })
      }
    }
    // term fees for paid activities, most already paid
    let inv = db.invoices.filter((i) => i.tenantId === t.id).length
    for (const a of acts.filter((x) => x.fee)) for (const e of db.activityEnrolments.filter((x) => x.activityId === a.id && x.status === 'ENROLLED')) {
      inv++
      const paid = rnd(`${e.id}|paid`) < 0.72
      db.invoices.push({ id: `${a.id}-fee-${e.learnerId}`, tenantId: t.id, number: `${t.shortName}-ACT-${now.getFullYear()}-${String(inv).padStart(5, '0')}`, learnerId: e.learnerId, structureId: 'activity', title: `Activity fee — ${a.name}`, items: [{ head: `${a.name} (this term)`, amount: a.fee }], discount: 0, lateFee: 0, dueDate: day(new Date(now.getFullYear(), now.getMonth(), 20)), issuedOn: day(new Date(now.getFullYear(), now.getMonth(), 1)),
        payments: paid ? [{ id: `${a.id}-fee-${e.learnerId}-p1`, amount: a.fee, method: 'UPI', reference: `UPI${Math.floor(rnd(e.id) * 1e9)}`, at: new Date(now.getFullYear(), now.getMonth(), 3 + Math.floor(rnd(e.learnerId) * 4), 10).toISOString(), receivedBy: 'Online gateway' }] : [] })
    }
    // last 8 weeks of sessions with attendance
    for (const a of acts) {
      const roster = db.activityEnrolments.filter((e) => e.activityId === a.id && e.status === 'ENROLLED').map((e) => e.learnerId)
      for (let w = 8; w >= 0; w--) for (const d of a.days) {
        const dt = new Date(now); dt.setDate(dt.getDate() - w * 7 - ((dt.getDay() + 6) % 7) + (d - 1))
        if (dt > now || (d === 7)) continue
        const date = day(dt)
        db.activitySessions.push({ id: `${a.id}-${date}`, tenantId: t.id, activityId: a.id, date, present: roster.filter((id) => rnd(`${id}|${date}|${a.id}`) < 0.86 - (rnd(id) < 0.1 ? 0.35 : 0)) })
      }
      // term-1 coach assessments
      for (const id of roster) {
        const e = db.activityEnrolments.find((x) => x.activityId === a.id && x.learnerId === id)!
        const base = LEVELS.indexOf(e.level) + 1
        const scores = Object.fromEntries(a.skills.map((s) => [s, Math.max(1, Math.min(4, Math.round(base + (rnd(`${id}|${s}`) - 0.45) * 2)))]))
        const avg = Object.values(scores).reduce((x, y) => x + y, 0) / a.skills.length
        const strong = a.skills.filter((s) => scores[s] >= 3)
        const work = a.skills.filter((s) => scores[s] <= 2)
        db.activityAssessments.push({
          id: `${a.id}-${id}-t1`, tenantId: t.id, activityId: a.id, learnerId: id, term: 'Term 1', level: e.level, scores, by: a.coachName, at: `${now.getFullYear()}-09-30T15:00:00`,
          note: `${strong.length ? `Good ${strong.slice(0, 2).join(' and ').toLowerCase()}.` : 'Shows effort every session.'}${work.length ? ` Should work on ${work.slice(0, 2).join(' and ').toLowerCase()}.` : ''}`,
          talent: avg >= 3.5 && rnd(`${id}|talent`) < 0.6 ? `Strong potential in ${a.name.toLowerCase()} — recommend ${a.category === 'SPORTS' ? 'district trials' : 'the school competition team'}.` : undefined,
        })
      }
    }
    // competitions with results
    const comps: [string, number, Competition['level'], number][] = [['Inter-house athletics meet', 1, 'INTER_HOUSE', -60], ['Zonal football tournament (U-14)', 0, 'ZONAL', -45], ['Inter-school chess championship', 3, 'INTER_SCHOOL', -30], ['National robotics league — regional round', 4, 'STATE', -20], ['Annual elocution and debate', 5, 'INTER_HOUSE', -12], ['District yoga championship', 9, 'DISTRICT', -6]]
    comps.forEach(([name, ai, level, d], i) => {
      const a = acts[ai]
      const roster = db.activityEnrolments.filter((e) => e.activityId === a.id && e.status === 'ENROLLED').map((e) => e.learnerId).sort((x, y) => rnd(`${x}|${name}`) - rnd(`${y}|${name}`))
      const dt = new Date(now); dt.setDate(dt.getDate() + d)
      db.competitions.push({ id: `${t.id}-comp-${i + 1}`, tenantId: t.id, name, activityId: a.id, category: a.category, level, date: day(dt), venue: level === 'INTER_HOUSE' ? 'School campus' : 'Bengaluru',
        results: roster.slice(0, Math.min(8, roster.length)).map((id, k) => ({ learnerId: id, position: (k < 3 ? k + 1 : null) as 1 | 2 | 3 | null, award: k < 3 ? ['Gold', 'Silver', 'Bronze'][k] : 'Participation' })) })
    })
    // teacher review of what families see: on for the demo school, most learners already reviewed this week
    if (t.id === 'gps') {
      t.insightReview = true
      for (const l of learners) {
        const ct = db.staff.find((s) => s.id === db.sections.find((x) => x.id === l.sectionId)?.classTeacherId)
        const done = rnd(`${l.id}|rev`) < 0.8 || l.guardians.length === 0 || ['UKG', 'G3', 'G10'].some((g) => secName(l.sectionId).startsWith(g))
        db.insightReviews.push({ learnerId: l.id, tenantId: t.id, approvedAt: done ? new Date(now.getTime() - 2 * 86400_000).toISOString() : null, by: ct?.name ?? 'Class teacher', hidden: [], tips: {}, note: '' })
      }
    }
    // a few goals per section for primary to secondary, set by class teachers
    for (const l of learners.filter((x) => rnd(`${x.id}|goal`) < 0.35)) {
      const ct = db.staff.find((s) => s.id === db.sections.find((x) => x.id === l.sectionId)?.classTeacherId)
      const created = new Date(now); created.setDate(created.getDate() - 40)
      const prog = Math.round(rnd(`${l.id}|gp`) * 70) + 15
      db.goals.push({ id: `goal-${l.id}-1`, tenantId: t.id, learnerId: l.id, term: 'Term 2', area: 'HABIT', title: 'Read for 20 minutes every day', measure: 'Reading log signed by a parent, 5 days a week', setBy: ct?.name ?? 'Class teacher', setByRole: 'FACULTY', createdAt: created.toISOString(), due: day(new Date(now.getFullYear(), now.getMonth() + 2, 1)), status: 'ACTIVE',
        checkins: [{ at: new Date(now.getTime() - 20 * 86400_000).toISOString(), by: ct?.name ?? 'Class teacher', byRole: 'FACULTY', progress: Math.max(10, prog - 25), note: 'Has started the reading log.' }, { at: new Date(now.getTime() - 5 * 86400_000).toISOString(), by: l.guardians[0]?.name ?? 'Parent', byRole: 'GUARDIAN', progress: prog, note: 'Reading most evenings now.' }] })
    }
  }
}
