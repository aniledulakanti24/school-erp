// Phase 7 care: safeguarding (POCSO-aware), mood check-ins with pattern alerts, verified child pick-up, and IEPs.
import { http } from 'msw'
import { persist } from './db'
import type { Db } from './seed'
import { ApiError, audit, auth, byTenant, handle, requireRole } from './handlers'
import type { Iep, MoodCheckin, SafeguardingCase, User } from '@/types'

const now = () => new Date().toISOString()
const today = () => now().slice(0, 10)
const rid = (p: string) => `${p}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`
const code = (n: number) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => String(b % 10)).join('')
const learnerName = (db: Db, id?: string) => { const l = db.learners.find((x) => x.id === id); return l ? `${l.firstName} ${l.lastName}` : undefined }
const WORRY = /bull|hurt|hit|scared|afraid|alone|nobody|sad|cry|don.?t want|hate|kill|die|touch/i
const failedVerifies = new Map<string, number[]>() // tenant -> timestamps (rate limit OTP guesses)

function teachesSection(db: Db, user: User, sectionId: string) {
  return user.role === 'INST_ADMIN' || db.sections.some((s) => s.id === sectionId && s.classTeacherId === user.personId) || db.slots.some((s) => s.sectionId === sectionId && s.staffId === user.personId)
}
function moodAlerts(list: MoodCheckin[]) {
  const s = [...list].sort((a, b) => a.date.localeCompare(b.date))
  const reasons: string[] = []
  const last3 = s.slice(-3)
  if (last3.length === 3 && last3.every((m) => m.mood <= 2)) reasons.push('Low mood three check-ins in a row')
  const recent = s.slice(-5); const before = s.slice(-10, -5)
  const avg = (x: MoodCheckin[]) => x.reduce((a, m) => a + m.mood, 0) / Math.max(1, x.length)
  if (recent.length >= 4 && before.length >= 4 && avg(before) - avg(recent) >= 1.2) reasons.push(`Mood dropped from ${avg(before).toFixed(1)} to ${avg(recent).toFixed(1)}`)
  const worrying = s.slice(-5).find((m) => m.note && WORRY.test(m.note))
  if (worrying) reasons.push(`Note on ${worrying.date}: “${worrying.note}”`)
  return reasons
}

export const careHandlers = [
  // ---------------- safeguarding ----------------
  http.post('/api/safeguarding', handle(async ({ request }) => {
    const { db, user, tenant } = auth(request)
    if (!tenant) throw new ApiError(400, 'Reports are made to an institution')
    const b = (await request.json()) as { category: SafeguardingCase['category']; description: string; anonymous: boolean; aboutLearnerId?: string; pocso?: boolean }
    if ((b.description ?? '').trim().length < 15) throw new ApiError(400, 'Please describe what happened (at least a sentence)')
    const created = now()
    const pocso = !!b.pocso || b.category === 'ABUSE'
    const c: SafeguardingCase = {
      id: rid('sg'), tenantId: tenant.id, ref: `SG-${new Date().getFullYear()}-${String(byTenant(db.safeguarding, tenant.id).length + 16).padStart(3, '0')}`, createdAt: created,
      category: b.category ?? 'OTHER', pocso, anonymous: !!b.anonymous, reporterId: b.anonymous ? undefined : user.id, reporterRole: b.anonymous ? undefined : user.role,
      aboutLearnerId: b.aboutLearnerId || (user.role === 'STUDENT' ? user.personId : undefined), description: b.description.trim(), status: 'NEW',
      // POCSO s.19–21: report to the Special Juvenile Police Unit or local police without delay — tracked as 24 hours
      reportDueBy: pocso ? new Date(Date.parse(created) + 24 * 3600_000).toISOString() : undefined, actions: [], followUpCode: b.anonymous ? code(6) : undefined,
    }
    db.safeguarding.push(c)
    // the audit log records that a report exists, never its content
    audit(db, user, `Safeguarding report ${c.ref} received${pocso ? ' (POCSO — 24 h reporting clock started)' : ''}`, 'Safeguarding')
    persist()
    return { ref: c.ref, followUpCode: c.followUpCode, pocso }
  })),

  http.get('/api/safeguarding/status', handle(({ request, url }) => {
    const { db, user } = auth(request)
    const ref = url.searchParams.get('ref'); const fc = url.searchParams.get('code')
    const mine = byTenant(db.safeguarding, user.tenantId).filter((c) => c.reporterId === user.id || (ref && fc && c.ref === ref && c.followUpCode === fc))
    return mine.map((c) => ({ ref: c.ref, createdAt: c.createdAt, status: c.status, category: c.category }))
  })),

  http.get('/api/safeguarding', handle(({ request }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN') // designated safeguarding lead
    return byTenant(db.safeguarding, tenant!.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map(({ followUpCode: _f, ...c }) => ({ ...c, aboutName: learnerName(db, c.aboutLearnerId), reporter: c.anonymous ? 'Anonymous' : db.users.find((u) => u.id === c.reporterId)?.name ?? c.reporterRole, overdue: !!c.reportDueBy && !c.reportedToAuthorityAt && c.reportDueBy < now() }))
  })),

  http.patch('/api/safeguarding/:id', handle<{ id: string }>(async ({ request, params }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const c = byTenant(db.safeguarding, tenant!.id).find((x) => x.id === params.id)
    if (!c) throw new ApiError(404, 'Case not found')
    const b = (await request.json()) as { status?: SafeguardingCase['status']; assignedTo?: string; note?: string; reportedToAuthority?: boolean }
    if (b.status) c.status = b.status
    if (b.assignedTo !== undefined) c.assignedTo = b.assignedTo
    if (b.reportedToAuthority) { c.reportedToAuthorityAt = now(); c.actions.push({ at: now(), by: user.name, text: 'Reported to the Special Juvenile Police Unit / local police (POCSO s.19)' }) }
    if (b.note?.trim()) c.actions.push({ at: now(), by: user.name, text: b.note.trim() })
    audit(db, user, `Safeguarding case ${c.ref} updated`, 'Safeguarding')
    persist()
    return c
  })),

  // ---------------- mood check-ins ----------------
  http.post('/api/wellbeing/mood', handle(async ({ request }) => {
    const { db, user } = auth(request)
    requireRole(user, 'STUDENT')
    const b = (await request.json()) as { mood: number; note?: string }
    const mood = Math.round(Number(b.mood))
    if (mood < 1 || mood > 5) throw new ApiError(400, 'Pick how you feel')
    db.moods = db.moods.filter((m) => !(m.learnerId === user.personId && m.date === today()))
    const m: MoodCheckin = { id: rid('md'), tenantId: user.tenantId, learnerId: user.personId!, date: today(), mood: mood as MoodCheckin['mood'], note: b.note?.trim().slice(0, 280) || undefined }
    db.moods.push(m)
    persist()
    return { saved: m, followUp: mood <= 2 || !!(m.note && WORRY.test(m.note)) }
  })),

  http.get('/api/wellbeing/mine', handle(({ request }) => {
    const { db, user } = auth(request)
    requireRole(user, 'STUDENT')
    return db.moods.filter((m) => m.learnerId === user.personId).sort((a, b) => a.date.localeCompare(b.date)).slice(-14)
  })),

  http.get('/api/wellbeing/section/:sectionId', handle<{ sectionId: string }>(({ request, params }) => {
    const { db, user } = auth(request)
    requireRole(user, 'INST_ADMIN', 'FACULTY')
    if (!teachesSection(db, user, params.sectionId)) throw new ApiError(403, 'Only the class teacher, subject teachers or counsellor can see check-ins')
    const learners = db.learners.filter((l) => l.sectionId === params.sectionId && l.status === 'ACTIVE').sort((a, b) => a.rollNo - b.rollNo)
    const days = [...new Set(db.moods.filter((m) => learners.some((l) => l.id === m.learnerId)).map((m) => m.date))].sort().slice(-10)
    return {
      days,
      rows: learners.map((l) => { const list = db.moods.filter((m) => m.learnerId === l.id); return { learnerId: l.id, name: `${l.firstName} ${l.lastName}`, moods: days.map((d) => list.find((m) => m.date === d)?.mood ?? null), alerts: moodAlerts(list), checkedInToday: list.some((m) => m.date === today()) } }),
    }
  })),

  // ---------------- verified pick-up ----------------
  http.post('/api/pickup/passes', handle(async ({ request }) => {
    const { db, user } = auth(request)
    requireRole(user, 'GUARDIAN')
    const b = (await request.json()) as { learnerId: string; personName: string; relation: string }
    if (!user.learnerIds?.includes(b.learnerId)) throw new ApiError(403, 'You can only create passes for your own child')
    if (!b.personName?.trim() || !b.relation?.trim()) throw new ApiError(400, 'Who is collecting, and how are they related?')
    db.pickupPasses = db.pickupPasses.filter((p) => !(p.learnerId === b.learnerId && p.date === today() && !p.usedAt))
    const p = { id: rid('pk'), tenantId: user.tenantId, learnerId: b.learnerId, guardianUserId: user.id, date: today(), personName: b.personName.trim(), relation: b.relation.trim(), otp: code(6), createdAt: now() }
    db.pickupPasses.push(p)
    persist()
    return p
  })),

  http.get('/api/pickup/passes', handle(({ request }) => {
    const { db, user } = auth(request)
    requireRole(user, 'GUARDIAN', 'INST_ADMIN')
    const list = byTenant(db.pickupPasses, user.tenantId).filter((p) => p.date === today() && (user.role === 'INST_ADMIN' || p.guardianUserId === user.id))
    return list.map((p) => ({ ...p, otp: user.role === 'GUARDIAN' ? p.otp : '••••••', learnerName: learnerName(db, p.learnerId) }))
  })),

  http.post('/api/pickup/verify', handle(async ({ request }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const recent = (failedVerifies.get(tenant!.id) ?? []).filter((t) => Date.now() - t < 60_000)
    if (recent.length >= 5) throw new ApiError(429, 'Too many wrong codes — wait a minute and call the parent to confirm')
    const { code: raw, confirm } = (await request.json()) as { code: string; confirm?: boolean }
    const [, id, otp] = raw.startsWith('UTPICK:') ? raw.split(':') : [null, null, raw.trim()]
    const p = byTenant(db.pickupPasses, tenant!.id).find((x) => x.date === today() && x.otp === otp && (!id || x.id === id))
    if (!p) { failedVerifies.set(tenant!.id, [...recent, Date.now()]); throw new ApiError(404, 'No valid pick-up pass for that code today') }
    if (p.usedAt) throw new ApiError(409, `Already used at ${new Date(p.usedAt).toLocaleTimeString()} by ${p.usedBy}`)
    const l = db.learners.find((x) => x.id === p.learnerId)!
    if (confirm) {
      p.usedAt = now(); p.usedBy = user.name
      db.gateEvents.unshift({ id: rid('ge'), tenantId: tenant!.id, at: p.usedAt, reader: 'MAIN_GATE', uid: p.id, kind: 'PICKUP', holderId: l.id, holderType: 'LEARNER', holderName: `${l.firstName} ${l.lastName}`, direction: 'OUT', result: 'OK', reason: `Collected by ${p.personName} (${p.relation}) — verified pass` })
      audit(db, user, `Child handed over: ${l.firstName} ${l.lastName} to ${p.personName} (${p.relation})`, 'Safety')
      persist()
    }
    return { pass: { ...p, otp: '••••••' }, learner: { name: `${l.firstName} ${l.lastName}`, section: db.sections.find((s) => s.id === l.sectionId)?.name, photo: l.photo ?? null, guardians: l.guardians.map((g) => `${g.name} (${g.relation})`) }, confirmed: !!confirm }
  })),

  // ---------------- IEPs ----------------
  http.get('/api/inclusion', handle(({ request }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN', 'FACULTY')
    return byTenant(db.ieps, tenant!.id).filter((i) => { const l = db.learners.find((x) => x.id === i.learnerId); return l && teachesSection(db, user, l.sectionId) }).map((i) => {
      const l = db.learners.find((x) => x.id === i.learnerId)!
      return { ...i, name: `${l.firstName} ${l.lastName}`, section: db.sections.find((s) => s.id === l.sectionId)?.name, overdue: i.reviewDue < today() }
    })
  })),

  http.put('/api/inclusion/:learnerId', handle<{ learnerId: string }>(async ({ request, params }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const l = byTenant(db.learners, tenant!.id).find((x) => x.id === params.learnerId)
    if (!l) throw new ApiError(404, 'Learner not found')
    const b = (await request.json()) as Partial<Iep>
    if (!b.disability?.trim()) throw new ApiError(400, 'Record the need (RPwD Act category or learning need)')
    const existing = db.ieps.find((x) => x.learnerId === l.id)
    const acc = { extraTimePct: 0, scribe: false, largePrint: false, separateRoom: false, screenReader: false, rest: false, ...(existing?.accommodations ?? {}), ...(b.accommodations ?? {}) }
    acc.extraTimePct = Math.max(0, Math.min(100, Math.round(Number(acc.extraTimePct) || 0)))
    const iep: Iep = { learnerId: l.id, tenantId: tenant!.id, disability: b.disability.trim(), udid: b.udid?.trim() || existing?.udid, reviewDue: b.reviewDue || existing?.reviewDue || today(), coordinator: b.coordinator?.trim() || existing?.coordinator || user.name, accommodations: acc, goals: b.goals ?? existing?.goals ?? [] }
    db.ieps = db.ieps.filter((x) => x.learnerId !== l.id)
    db.ieps.push(iep)
    audit(db, user, `Support plan updated for ${l.firstName} ${l.lastName}`, 'Inclusion')
    persist()
    return iep
  })),

  http.patch('/api/inclusion/:learnerId/goals/:goalId', handle<{ learnerId: string; goalId: string }>(async ({ request, params }) => {
    const { db, user } = auth(request)
    requireRole(user, 'INST_ADMIN', 'FACULTY')
    const i = db.ieps.find((x) => x.learnerId === params.learnerId && x.tenantId === user.tenantId)
    const l = db.learners.find((x) => x.id === params.learnerId)
    if (!i || !l || !teachesSection(db, user, l.sectionId)) throw new ApiError(404, 'Support plan not found')
    const g = i.goals.find((x) => x.id === params.goalId)
    if (!g) throw new ApiError(404, 'Goal not found')
    const { progress } = (await request.json()) as { progress: number }
    g.progress = Math.max(0, Math.min(100, Math.round(progress)))
    g.updatedAt = today()
    persist()
    return i
  })),
]
