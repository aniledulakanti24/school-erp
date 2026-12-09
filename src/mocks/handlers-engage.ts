// Phase 7 engagement & research: reading fluency, house points and streaks, research grants,
// lab equipment booking and the co-author / supervision network.
import { http } from 'msw'
import { persist } from './db'
import type { Db } from './seed'
import { ApiError, audit, auth, byTenant, handle, requireRole } from './handlers'
import { HOUSES } from './seed-phase7'
import { PASSAGES } from '@/lib/reference'
import type { EquipmentBooking, ReadingRecord, User } from '@/types'

const now = () => new Date().toISOString()
const today = () => now().slice(0, 10)
const rid = (p: string) => `${p}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`
const teaches = (db: Db, user: User, sectionId: string) => user.role === 'INST_ADMIN' || db.sections.some((s) => s.id === sectionId && s.classTeacherId === user.personId) || db.slots.some((s) => s.sectionId === sectionId && s.staffId === user.personId)

function streaks(db: Db, learnerId: string) {
  const sheets = db.attendance.filter((s) => s.marks[learnerId]).sort((a, b) => b.date.localeCompare(a.date))
  let att = 0
  for (const s of sheets) { if (s.marks[learnerId] === 'A') break; att++ }
  const lessons = db.lessonDone[learnerId]?.length ?? 0
  const badges = [att >= 5 && '5-day attendance streak', att >= 20 && '20-day attendance streak', lessons >= 3 && 'Curious learner (3 lessons)', lessons >= 10 && 'Bookworm (10 lessons)', db.quizAttempts.some((q) => q.learnerId === learnerId && q.score === q.max) && 'Perfect quiz score', db.reading.filter((r) => r.learnerId === learnerId).length >= 3 && 'Reading star'].filter(Boolean) as string[]
  return { attendance: att, lessons, badges }
}

export const engageHandlers = [
  // ---------------- reading fluency ----------------
  http.get('/api/reading/passages', handle(() => PASSAGES)),

  http.get('/api/reading/section/:sectionId', handle<{ sectionId: string }>(({ request, params }) => {
    const { db, user } = auth(request)
    requireRole(user, 'INST_ADMIN', 'FACULTY')
    if (!teaches(db, user, params.sectionId)) throw new ApiError(403, 'Not your class')
    const learners = db.learners.filter((l) => l.sectionId === params.sectionId && l.status === 'ACTIVE').sort((a, b) => a.rollNo - b.rollNo)
    return learners.map((l) => { const recs = db.reading.filter((r) => r.learnerId === l.id).sort((a, b) => a.date.localeCompare(b.date)); return { learnerId: l.id, name: `${l.firstName} ${l.lastName}`, records: recs, latest: recs.at(-1) ?? null } })
  })),

  http.get('/api/reading/mine', handle(({ request }) => {
    const { db, user } = auth(request)
    const ids = user.role === 'STUDENT' ? [user.personId] : user.learnerIds ?? []
    return db.reading.filter((r) => ids.includes(r.learnerId)).sort((a, b) => a.date.localeCompare(b.date))
  })),

  http.post('/api/reading', handle(async ({ request }) => {
    const { db, user } = auth(request)
    requireRole(user, 'INST_ADMIN', 'FACULTY')
    const b = (await request.json()) as { learnerId: string; passageId: string; seconds: number; wordsRead: number; errors: number; mode: ReadingRecord['mode'] }
    const l = db.learners.find((x) => x.id === b.learnerId && x.tenantId === user.tenantId)
    const p = PASSAGES.find((x) => x.id === b.passageId)
    if (!l || !p) throw new ApiError(404, 'Learner or passage not found')
    if (!teaches(db, user, l.sectionId)) throw new ApiError(403, 'Not your class')
    const secs = Math.max(5, Math.min(600, Number(b.seconds)))
    const read = Math.max(0, Math.min(p.text.split(/\s+/).length, Math.round(b.wordsRead)))
    const correct = Math.max(0, read - Math.max(0, Math.round(b.errors)))
    const wcpm = Math.round((correct / secs) * 60)
    const accuracy = read ? Math.round((correct / read) * 100) : 0
    // ASER-style level
    const level: ReadingRecord['level'] = wcpm < 10 ? 'LETTER' : wcpm < 25 || accuracy < 70 ? 'WORD' : wcpm < 50 ? 'PARAGRAPH' : 'STORY'
    const r: ReadingRecord = { id: rid('rd'), tenantId: user.tenantId, learnerId: l.id, date: today(), passageId: p.id, language: p.language, wcpm, accuracy, level, mode: b.mode === 'SPEECH' ? 'SPEECH' : 'MANUAL', by: user.name }
    db.reading.push(r)
    persist()
    return r
  })),

  // ---------------- houses & streaks ----------------
  http.get('/api/houses', handle(({ request }) => {
    const { db, user, tenant } = auth(request)
    if (tenant?.type !== 'SCHOOL') throw new ApiError(400, 'Houses are for schools')
    const awards = byTenant(db.houseAwards, tenant.id)
    const board = HOUSES.map((h) => ({ house: h, points: awards.filter((a) => a.house === h).reduce((s, a) => s + a.points, 0), members: db.learners.filter((l) => l.tenantId === tenant.id && l.house === h).length })).sort((a, b) => b.points - a.points)
    const me = user.role === 'STUDENT' ? db.learners.find((l) => l.id === user.personId) : user.role === 'GUARDIAN' ? db.learners.find((l) => user.learnerIds?.includes(l.id)) : undefined
    const stars = Object.entries(awards.reduce<Record<string, number>>((m, a) => ({ ...m, [a.learnerId]: (m[a.learnerId] ?? 0) + a.points }), {})).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([id, pts]) => { const l = db.learners.find((x) => x.id === id); return { name: l ? `${l.firstName} ${l.lastName.slice(0, 1)}.` : '', house: l?.house, points: pts } })
    return {
      board, stars, recent: awards.sort((a, b) => b.at.localeCompare(a.at)).slice(0, 15).map((a) => ({ ...a, name: (() => { const l = db.learners.find((x) => x.id === a.learnerId); return l ? `${l.firstName} ${l.lastName.slice(0, 1)}.` : '' })() })),
      me: me ? { name: me.firstName, house: me.house, points: awards.filter((a) => a.learnerId === me.id).reduce((s, a) => s + a.points, 0), ...streaks(db, me.id) } : null,
    }
  })),

  http.post('/api/houses/award', handle(async ({ request }) => {
    const { db, user } = auth(request)
    requireRole(user, 'INST_ADMIN', 'FACULTY')
    const b = (await request.json()) as { learnerId: string; points: number; reason: string }
    const l = db.learners.find((x) => x.id === b.learnerId && x.tenantId === user.tenantId)
    if (!l?.house) throw new ApiError(404, 'Learner has no house')
    const pts = Math.round(Number(b.points))
    if (!pts || Math.abs(pts) > 25) throw new ApiError(400, 'Award between 1 and 25 points')
    if (!b.reason?.trim()) throw new ApiError(400, 'Say what it is for — children love to know')
    db.houseAwards.push({ id: rid('ha'), tenantId: user.tenantId, learnerId: l.id, house: l.house, points: pts, reason: b.reason.trim(), by: user.name, at: now() })
    persist()
    return { ok: true, house: l.house }
  })),

  // ---------------- research: grants, equipment, network ----------------
  http.get('/api/research/grants', handle(({ request }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN', 'FACULTY', 'STUDENT')
    const name = (id: string) => db.staff.find((s) => s.id === id)?.name ?? (() => { const l = db.learners.find((x) => x.id === id); return l ? `${l.firstName} ${l.lastName}` : id })()
    return byTenant(db.grants, tenant!.id).filter((g) => user.role === 'INST_ADMIN' || g.piId === user.personId || g.scholarIds.includes(user.personId ?? '')).map((g) => {
      const budget = g.heads.reduce((a, h) => a + h.budget, 0); const spent = g.heads.reduce((a, h) => a + h.spent, 0)
      const elapsed = Math.max(0, Math.min(1, (Date.now() - Date.parse(g.start)) / (Date.parse(g.end) - Date.parse(g.start))))
      return { ...g, piName: name(g.piId), scholars: g.scholarIds.map(name), budget, spent, burn: Math.round((spent / Math.max(1, budget)) * 100), elapsed: Math.round(elapsed * 100), ucOverdue: g.ucDue < today() }
    })
  })),

  http.post('/api/research/grants/:id/expense', handle<{ id: string }>(async ({ request, params }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN', 'FACULTY')
    const g = byTenant(db.grants, tenant!.id).find((x) => x.id === params.id)
    if (!g || (user.role === 'FACULTY' && g.piId !== user.personId)) throw new ApiError(404, 'Grant not found')
    const b = (await request.json()) as { head: string; amount: number; note: string }
    const h = g.heads.find((x) => x.head === b.head)
    const amt = Math.round(Number(b.amount))
    if (!h || !(amt > 0)) throw new ApiError(400, 'Choose a budget head and a positive amount')
    if (h.spent + amt > h.budget) throw new ApiError(400, `Exceeds the ${h.head} head by ${(h.spent + amt - h.budget).toLocaleString()} — request re-appropriation from the funder`)
    h.spent += amt
    audit(db, user, `Grant ${g.title}: ${amt} booked to ${h.head}${b.note ? ` (${b.note})` : ''}`, 'Research')
    persist()
    return g
  })),

  http.get('/api/research/equipment', handle(({ request, url }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN', 'FACULTY', 'STUDENT')
    const date = url.searchParams.get('date') ?? today()
    return byTenant(db.equipment, tenant!.id).map((e) => ({ ...e, bookings: byTenant(db.equipmentBookings, tenant!.id).filter((b) => b.equipmentId === e.id && b.date === date).sort((a, b) => a.from.localeCompare(b.from)) }))
  })),

  http.post('/api/research/equipment/:id/book', handle<{ id: string }>(async ({ request, params }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN', 'FACULTY', 'STUDENT')
    const e = byTenant(db.equipment, tenant!.id).find((x) => x.id === params.id)
    if (!e) throw new ApiError(404, 'Equipment not found')
    const b = (await request.json()) as { date: string; from: string; to: string; purpose: string; grantId?: string }
    if (!b.date || !b.from || !b.to || b.from >= b.to) throw new ApiError(400, 'Choose a date and a valid time range')
    if (b.date < today()) throw new ApiError(400, 'Bookings cannot be in the past')
    if (b.from < '08:00' || b.to > '22:00') throw new ApiError(400, 'Labs are open 08:00–22:00')
    const clash = byTenant(db.equipmentBookings, tenant!.id).find((x) => x.equipmentId === e.id && x.date === b.date && x.from < b.to && b.from < x.to)
    if (clash) throw new ApiError(409, `Clashes with ${clash.userName} (${clash.from}–${clash.to})`)
    if (user.role === 'STUDENT' && e.trainingRequired && !db.research.some((r) => r.learnerId === user.personId)) throw new ApiError(403, 'Training sign-off is required — ask your supervisor to book')
    const booking: EquipmentBooking = { id: rid('eb'), tenantId: tenant!.id, equipmentId: e.id, userName: user.name, userId: user.personId ?? user.id, date: b.date, from: b.from, to: b.to, purpose: b.purpose?.trim() || 'Research', grantId: b.grantId || undefined }
    db.equipmentBookings.push(booking)
    persist()
    return booking
  })),

  http.get('/api/research/network', handle(({ request }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN', 'FACULTY', 'STUDENT')
    const nodes = new Map<string, { id: string; label: string; kind: 'FACULTY' | 'SCHOLAR' | 'EXTERNAL'; weight: number }>()
    const links = new Map<string, { a: string; b: string; kind: string; n: number }>()
    const node = (id: string, label: string, kind: 'FACULTY' | 'SCHOLAR' | 'EXTERNAL') => { const n = nodes.get(id) ?? { id, label, kind, weight: 0 }; n.weight++; nodes.set(id, n) }
    const link = (a: string, b: string, kind: string) => { const k = [a, b].sort().join('|') + kind; const l = links.get(k) ?? { a, b, kind, n: 0 }; l.n++; links.set(k, l) }
    for (const r of byTenant(db.research, tenant!.id)) {
      const l = db.learners.find((x) => x.id === r.learnerId); const sup = db.staff.find((s) => s.id === r.supervisorId)
      if (!l || !sup) continue
      node(l.id, `${l.firstName} ${l.lastName}`, 'SCHOLAR'); node(sup.id, sup.name, 'FACULTY'); link(sup.id, l.id, 'supervises')
      const co = db.staff.find((s) => s.id === r.coSupervisorId)
      if (co) { node(co.id, co.name, 'FACULTY'); link(co.id, l.id, 'co-supervises'); link(sup.id, co.id, 'co-authors') }
      const rec = db.phd.find((p) => p.learnerId === r.learnerId)
      rec?.publications.forEach(() => link(sup.id, l.id, 'co-authors'))
      rec?.examiners.forEach((e) => { node(`x-${e.name}`, `${e.name} (${e.affiliation})`, 'EXTERNAL'); link(sup.id, `x-${e.name}`, 'examiner') })
    }
    return { nodes: [...nodes.values()], links: [...links.values()] }
  })),
]
