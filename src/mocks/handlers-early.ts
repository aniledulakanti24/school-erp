// Phase 10 early years & primary (classroom side): daily reports, moments & portfolio with photo consent,
// development milestones & observations, NIPUN numeracy, permission slips, learning outcomes.
import { http } from 'msw'
import { persist } from './db'
import type { Db } from './seed'
import { ApiError, audit, auth, byTenant, handle, requireRole } from './handlers'
import { scene } from './seed-phase10'
import { DOMAINS, MILESTONES, NIPUN_TARGET, NUMERACY_TASKS, NUM_LEVELS, OUTCOMES, VIDYA_PRAVESH, bandForAge, gradeOf, numeracyLevel } from '@/lib/earlyYears'
import type { DailyLog, DevDomain, Invoice, Learner, Moment, PhotoConsent, Tenant, User } from '@/types'

const now = () => new Date().toISOString()
const localToday = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
const rid = (p: string) => `${p}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`
const fullName = (l?: Learner) => (l ? `${l.firstName} ${l.lastName}` : '')
const secName = (db: Db, id: string) => db.sections.find((s) => s.id === id)?.name ?? ''
const ageYears = (dob: string) => (Date.now() - Date.parse(dob)) / (365.25 * 86400_000)

/** Sections a staff member works with (admin: all), optionally limited to a grade range. */
export function staffSections(db: Db, user: User, maxGrade = 5) {
  const all = byTenant(db.sections, user.tenantId).filter((s) => gradeOf(s.name) <= maxGrade && db.learners.some((l) => l.sectionId === s.id && ['PRE_PRIMARY', 'PRIMARY'].includes(l.level)))
  if (user.role === 'INST_ADMIN') return all
  if (user.role !== 'FACULTY') return []
  return all.filter((s) => s.classTeacherId === user.personId || db.slots.some((x) => x.sectionId === s.id && x.staffId === user.personId))
    .sort((a, b) => Number(b.classTeacherId === user.personId) - Number(a.classTeacherId === user.personId))
}
const canStaff = (db: Db, user: User, sectionId: string, maxGrade = 5) => staffSections(db, user, maxGrade).some((s) => s.id === sectionId)
export function childOf(db: Db, user: User, learnerId: string | null) {
  const l = db.learners.find((x) => x.id === learnerId && x.tenantId === user.tenantId)
  if (!l) throw new ApiError(404, 'Child not found')
  const ok = user.role === 'INST_ADMIN' || (user.role === 'GUARDIAN' && user.learnerIds?.includes(l.id)) || (user.role === 'STUDENT' && user.personId === l.id) || (user.role === 'FACULTY' && canStaff(db, user, l.sectionId, 12))
  if (!ok) throw new ApiError(403, 'You can’t see this child’s records')
  return l
}
const consentOf = (db: Db, learnerId: string): PhotoConsent => db.photoConsent.find((c) => c.learnerId === learnerId)?.level ?? 'CLASS_ONLY'
const kidsIn = (db: Db, sectionId: string) => db.learners.filter((l) => l.sectionId === sectionId && l.status === 'ACTIVE').sort((a, b) => a.rollNo - b.rollNo)

/** Creates an invoice for one-off charges (events, shop, day-care) so it flows through fees, payments and the books. */
export function chargeInvoice(db: Db, tenant: Tenant, learnerId: string, structureId: string, title: string, items: { head: string; amount: number }[], dueDays = 7): Invoice {
  const n = byTenant(db.invoices, tenant.id).length + 1
  const due = new Date(); due.setDate(due.getDate() + dueDays)
  const inv: Invoice = { id: `${tenant.id}-inv-${Date.now().toString(36)}${n}`, tenantId: tenant.id, number: `${tenant.shortName}-${new Date().getFullYear()}-${String(n).padStart(5, '0')}`, learnerId, structureId, title, items, discount: 0, lateFee: 0, dueDate: due.toISOString().slice(0, 10), issuedOn: localToday(), payments: [] }
  db.invoices.push(inv)
  return inv
}

export const earlyHandlers = [
  // ---------------- daily reports ----------------
  http.get('/api/daily', handle(({ request, url }) => {
    const { db, user } = auth(request)
    requireRole(user, 'INST_ADMIN', 'FACULTY')
    const sections = staffSections(db, user, 3)
    const sectionId = url.searchParams.get('sectionId') ?? sections[0]?.id ?? ''
    const date = url.searchParams.get('date') ?? localToday()
    if (sectionId && !sections.some((s) => s.id === sectionId)) throw new ApiError(403, 'Not your class')
    const pre = gradeOf(secName(db, sectionId)) === 0
    return {
      sections: sections.map((s) => ({ id: s.id, name: s.name })), sectionId, date, preschool: pre,
      rows: kidsIn(db, sectionId).map((l) => { const log = db.dailyLogs.find((d) => d.learnerId === l.id && d.date === date); return { learnerId: l.id, name: fullName(l), rollNo: l.rollNo, allergies: db.health.find((h) => h.learnerId === l.id)?.allergies ?? [], log: log ?? null } }),
    }
  })),

  http.put('/api/daily', handle(async ({ request }) => {
    const { db, user } = auth(request)
    requireRole(user, 'INST_ADMIN', 'FACULTY')
    const b = (await request.json()) as { sectionId: string; date: string; entries: Partial<DailyLog>[] }
    if (!canStaff(db, user, b.sectionId, 3)) throw new ApiError(403, 'Not your class')
    if (!b.date || b.date > localToday()) throw new ApiError(400, 'Reports can’t be written for a future date')
    let n = 0
    for (const e of b.entries ?? []) {
      const l = db.learners.find((x) => x.id === e.learnerId && x.sectionId === b.sectionId)
      if (!l) continue
      const id = `dl-${l.id}-${b.date}`
      const prev = db.dailyLogs.find((d) => d.id === id)
      const log: DailyLog = { id, tenantId: user.tenantId, learnerId: l.id, sectionId: b.sectionId, date: b.date, meals: (e.meals ?? []).slice(0, 3), napMins: e.napMins ?? null, toilet: Math.max(0, Math.min(9, Number(e.toilet) || 0)), mood: e.mood ?? 'HAPPY', highlight: (e.highlight ?? '').slice(0, 200), note: (e.note ?? '').slice(0, 300), by: user.name, updatedAt: now(), reply: prev?.reply }
      db.dailyLogs = db.dailyLogs.filter((d) => d.id !== id)
      db.dailyLogs.push(log); n++
    }
    persist()
    return { saved: n }
  })),

  http.get('/api/daily/child', handle(({ request, url }) => {
    const { db, user } = auth(request)
    const l = childOf(db, user, url.searchParams.get('learnerId') ?? user.learnerIds?.[0] ?? user.personId ?? null)
    const logs = db.dailyLogs.filter((d) => d.learnerId === l.id).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 20)
    if (user.role === 'GUARDIAN') { logs.forEach((d) => { if (!d.seenAt) d.seenAt = now() }); persist() }
    return { learner: { id: l.id, name: fullName(l), section: secName(db, l.sectionId) }, logs }
  })),

  http.post('/api/daily/:id/reply', handle<{ id: string }>(async ({ request, params }) => {
    const { db, user } = auth(request)
    requireRole(user, 'GUARDIAN')
    const d = db.dailyLogs.find((x) => x.id === params.id && user.learnerIds?.includes(x.learnerId))
    if (!d) throw new ApiError(404, 'Report not found')
    const { text } = (await request.json()) as { text: string }
    if (!text?.trim()) throw new ApiError(400, 'Write a reply')
    d.reply = text.trim().slice(0, 300)
    persist()
    return d
  })),

  // ---------------- moments, portfolio & photo consent ----------------
  http.get('/api/moments', handle(({ request, url }) => {
    const { db, user, tenant } = auth(request)
    const map = (m: Moment) => ({ ...m, section: secName(db, m.sectionId), tagged: m.learnerIds.map((id) => ({ id, name: fullName(db.learners.find((l) => l.id === id)) })), hearted: m.hearts.includes(user.id), heartCount: m.hearts.length })
    if (user.role === 'GUARDIAN' || user.role === 'STUDENT') {
      const kids = db.learners.filter((l) => (user.role === 'GUARDIAN' ? user.learnerIds?.includes(l.id) : l.id === user.personId))
      const secs = new Set(kids.map((k) => k.sectionId))
      const classFeed = byTenant(db.moments, tenant!.id).filter((m) => secs.has(m.sectionId))
      // school-wide highlights: events where every tagged child's family agreed to wider sharing
      const school = byTenant(db.moments, tenant!.id).filter((m) => !secs.has(m.sectionId) && m.kind === 'EVENT' && m.learnerIds.every((id) => consentOf(db, id) === 'SHARE'))
      return { feed: [...classFeed, ...school.map((m) => ({ ...m, highlight: true }))].sort((a, b) => b.date.localeCompare(a.date)).map((m) => ({ ...map(m), highlight: 'highlight' in m })), kids: kids.map((k) => ({ id: k.id, name: k.firstName, consent: consentOf(db, k.id) })) }
    }
    requireRole(user, 'INST_ADMIN', 'FACULTY')
    const sections = staffSections(db, user)
    const sectionId = url.searchParams.get('sectionId') ?? sections[0]?.id ?? ''
    return { sections: sections.map((s) => ({ id: s.id, name: s.name })), sectionId, feed: db.moments.filter((m) => m.sectionId === sectionId).sort((a, b) => b.date.localeCompare(a.date)).map(map), roster: kidsIn(db, sectionId).map((l) => ({ id: l.id, name: fullName(l), consent: consentOf(db, l.id) })) }
  })),

  http.post('/api/moments', handle(async ({ request }) => {
    const { db, user } = auth(request)
    requireRole(user, 'INST_ADMIN', 'FACULTY')
    const b = (await request.json()) as { sectionId: string; caption: string; kind: Moment['kind']; image?: string; learnerIds: string[]; portfolio?: boolean }
    if (!canStaff(db, user, b.sectionId)) throw new ApiError(403, 'Not your class')
    if (!b.caption?.trim()) throw new ApiError(400, 'Add a caption')
    if (b.image && (!/^data:image\/(png|jpe?g|webp|svg\+xml)[;,]/.test(b.image) || b.image.length > 1_500_000)) throw new ApiError(400, 'Use a JPG, PNG or WebP image under 1 MB')
    const ids = [...new Set(b.learnerIds ?? [])].filter((id) => db.learners.some((l) => l.id === id && l.sectionId === b.sectionId))
    const blocked = ids.filter((id) => consentOf(db, id) === 'NONE')
    if (blocked.length) throw new ApiError(400, `No photo consent for ${blocked.map((id) => db.learners.find((l) => l.id === id)?.firstName).join(', ')} — remove them or choose a picture without them`)
    if (b.portfolio && ids.length !== 1) throw new ApiError(400, 'A portfolio item belongs to one child — tag exactly one')
    const m: Moment = { id: rid('mo'), tenantId: user.tenantId, sectionId: b.sectionId, date: localToday(), caption: b.caption.trim().slice(0, 140), kind: b.kind ?? 'PHOTO', image: b.image || scene(b.caption.trim(), db.moments.length), learnerIds: ids, by: user.name, hearts: [], portfolio: !!b.portfolio }
    db.moments.push(m)
    persist()
    return m
  })),

  http.post('/api/moments/:id/heart', handle<{ id: string }>(({ request, params }) => {
    const { db, user } = auth(request)
    const m = byTenant(db.moments, user.tenantId).find((x) => x.id === params.id)
    if (!m) throw new ApiError(404, 'Not found')
    m.hearts = m.hearts.includes(user.id) ? m.hearts.filter((h) => h !== user.id) : [...m.hearts, user.id]
    persist()
    return { hearts: m.hearts.length }
  })),

  http.delete('/api/moments/:id', handle<{ id: string }>(({ request, params }) => {
    const { db, user } = auth(request)
    const m = byTenant(db.moments, user.tenantId).find((x) => x.id === params.id)
    if (!m || !(user.role === 'INST_ADMIN' || (user.role === 'FACULTY' && m.by === user.name))) throw new ApiError(403, 'Only the person who posted it or an admin can remove it')
    db.moments = db.moments.filter((x) => x.id !== m.id)
    persist()
    return { ok: true }
  })),

  http.put('/api/consent/photo', handle(async ({ request }) => {
    const { db, user } = auth(request)
    requireRole(user, 'GUARDIAN')
    const { learnerId, level } = (await request.json()) as { learnerId: string; level: PhotoConsent }
    if (!user.learnerIds?.includes(learnerId) || !['SHARE', 'CLASS_ONLY', 'NONE'].includes(level)) throw new ApiError(400, 'Invalid consent')
    db.photoConsent = db.photoConsent.filter((c) => c.learnerId !== learnerId)
    db.photoConsent.push({ learnerId, tenantId: user.tenantId, level, by: user.name, at: now() })
    // withdrawing consent removes the child's tags from existing posts
    let untagged = 0
    if (level === 'NONE') db.moments.filter((m) => m.learnerIds.includes(learnerId)).forEach((m) => { m.learnerIds = m.learnerIds.filter((x) => x !== learnerId); untagged++ })
    audit(db, user, `Photo consent for ${fullName(db.learners.find((l) => l.id === learnerId))} set to ${level.toLowerCase().replace('_', ' ')}`, 'Consent')
    persist()
    return { level, untagged }
  })),

  // ---------------- development (NCF-FS domains) ----------------
  http.get('/api/development', handle(({ request, url }) => {
    const { db, user } = auth(request)
    const learnerId = url.searchParams.get('learnerId')
    if (learnerId) {
      const l = childOf(db, user, learnerId)
      const band = (url.searchParams.get('band') as ReturnType<typeof bandForAge>) ?? bandForAge(ageYears(l.dob))
      const st = db.milestones.filter((m) => m.learnerId === l.id)
      const items = MILESTONES.filter((m) => m.band === band).map((m) => ({ ...m, status: st.find((s) => s.milestoneId === m.id)?.status ?? null, at: st.find((s) => s.milestoneId === m.id)?.at }))
      const family = user.role === 'GUARDIAN' || user.role === 'STUDENT'
      return {
        learner: { id: l.id, name: fullName(l), age: Math.floor(ageYears(l.dob) * 10) / 10, section: secName(db, l.sectionId), grade: gradeOf(secName(db, l.sectionId)) }, band,
        domains: DOMAINS.map((d) => { const mine = items.filter((i) => i.domain === d.id); return { ...d, achieved: mine.filter((i) => i.status === 'ACHIEVED').length, emerging: mine.filter((i) => i.status === 'EMERGING').length, total: mine.length } }),
        items, observations: db.observations.filter((o) => o.learnerId === l.id && (!family || o.shared)).sort((a, b) => b.date.localeCompare(a.date)),
        readiness: gradeOf(secName(db, l.sectionId)) === 1 ? VIDYA_PRAVESH : null,
      }
    }
    requireRole(user, 'INST_ADMIN', 'FACULTY')
    const sections = staffSections(db, user, 2)
    const sectionId = url.searchParams.get('sectionId') ?? sections[0]?.id ?? ''
    return {
      sections: sections.map((s) => ({ id: s.id, name: s.name })), sectionId,
      rows: kidsIn(db, sectionId).map((l) => {
        const band = bandForAge(ageYears(l.dob)); const ms = MILESTONES.filter((m) => m.band === band); const st = db.milestones.filter((m) => m.learnerId === l.id)
        return { learnerId: l.id, name: fullName(l), band, byDomain: Object.fromEntries(DOMAINS.map((d) => { const mine = ms.filter((m) => m.domain === d.id); return [d.id, Math.round((mine.filter((m) => st.find((s) => s.milestoneId === m.id)?.status === 'ACHIEVED').length / Math.max(1, mine.length)) * 100)] })), observations: db.observations.filter((o) => o.learnerId === l.id).length, notYet: ms.filter((m) => st.find((s) => s.milestoneId === m.id)?.status === 'NOT_YET').length }
      }),
    }
  })),

  http.put('/api/development/:learnerId/milestone', handle<{ learnerId: string }>(async ({ request, params }) => {
    const { db, user } = auth(request)
    requireRole(user, 'INST_ADMIN', 'FACULTY')
    const l = childOf(db, user, params.learnerId)
    const { milestoneId, status } = (await request.json()) as { milestoneId: string; status: 'NOT_YET' | 'EMERGING' | 'ACHIEVED' | null }
    if (!MILESTONES.some((m) => m.id === milestoneId)) throw new ApiError(400, 'Unknown milestone')
    db.milestones = db.milestones.filter((m) => !(m.learnerId === l.id && m.milestoneId === milestoneId))
    if (status) db.milestones.push({ learnerId: l.id, tenantId: user.tenantId, milestoneId, status, at: now(), by: user.name })
    persist()
    return { ok: true }
  })),

  http.post('/api/development/:learnerId/observations', handle<{ learnerId: string }>(async ({ request, params }) => {
    const { db, user } = auth(request)
    requireRole(user, 'INST_ADMIN', 'FACULTY')
    const l = childOf(db, user, params.learnerId)
    const b = (await request.json()) as { domain: DevDomain; note: string; shared?: boolean }
    if (!DOMAINS.some((d) => d.id === b.domain) || !b.note?.trim()) throw new ApiError(400, 'Choose an area and write what you saw')
    const o = { id: rid('ob'), tenantId: user.tenantId, learnerId: l.id, domain: b.domain, note: b.note.trim().slice(0, 500), date: localToday(), by: user.name, shared: !!b.shared }
    db.observations.push(o)
    persist()
    return o
  })),

  // ---------------- numeracy (NIPUN Bharat) ----------------
  http.get('/api/numeracy', handle(({ request, url }) => {
    const { db, user } = auth(request)
    const learnerId = url.searchParams.get('learnerId')
    const histOf = (id: string) => db.numeracy.filter((n) => n.learnerId === id).sort((a, b) => a.date.localeCompare(b.date))
    if (learnerId) { const l = childOf(db, user, learnerId); return { learner: { id: l.id, name: fullName(l), grade: gradeOf(secName(db, l.sectionId)) }, history: histOf(l.id), tasks: NUMERACY_TASKS, levels: NUM_LEVELS, target: NIPUN_TARGET[gradeOf(secName(db, l.sectionId))] ?? null } }
    requireRole(user, 'INST_ADMIN', 'FACULTY')
    const sections = staffSections(db, user).filter((s) => gradeOf(s.name) >= 1)
    const sectionId = url.searchParams.get('sectionId') ?? sections[0]?.id ?? ''
    const grade = gradeOf(secName(db, sectionId))
    const target = NIPUN_TARGET[grade] ?? null
    const idx = (lv?: string) => NUM_LEVELS.findIndex((x) => x.id === lv)
    const rows = kidsIn(db, sectionId).map((l) => { const h = histOf(l.id); const last = h[h.length - 1]; const first = h[0]; return { learnerId: l.id, name: fullName(l), level: last?.level ?? null, baseline: first && first !== last ? first.level : null, date: last?.date ?? null, onTrack: target && last ? idx(last.level) >= idx(target) : null, scores: last?.scores ?? null } })
    return { sections: sections.map((s) => ({ id: s.id, name: s.name })), sectionId, grade, target, tasks: NUMERACY_TASKS, levels: NUM_LEVELS, rows, distribution: NUM_LEVELS.map((lv) => ({ ...lv, count: rows.filter((r) => r.level === lv.id).length })) }
  })),

  http.post('/api/numeracy', handle(async ({ request }) => {
    const { db, user } = auth(request)
    requireRole(user, 'INST_ADMIN', 'FACULTY')
    const { learnerId, scores } = (await request.json()) as { learnerId: string; scores: Record<string, number> }
    const l = childOf(db, user, learnerId)
    const clean = Object.fromEntries(NUMERACY_TASKS.map((t) => { const v = Number(scores?.[t.id]); if (!(v >= 0 && v <= 5) || !Number.isInteger(v)) throw new ApiError(400, `${t.label}: enter 0–5 correct`); return [t.id, v] }))
    const c = { id: rid('nu'), tenantId: user.tenantId, learnerId: l.id, date: localToday(), by: user.name, scores: clean, level: numeracyLevel(clean) }
    db.numeracy.push(c)
    persist()
    return c
  })),

  // ---------------- permission slips ----------------
  http.get('/api/permissions', handle(({ request }) => {
    const { db, user, tenant } = auth(request)
    const slips = byTenant(db.permissionSlips, tenant!.id).sort((a, b) => b.eventDate.localeCompare(a.eventDate))
    if (user.role === 'GUARDIAN') {
      const kids = db.learners.filter((l) => user.learnerIds?.includes(l.id))
      return slips.flatMap((s) => kids.filter((k) => s.sectionIds.includes(k.sectionId)).map((k) => { const r = s.responses.find((x) => x.learnerId === k.id); const inv = r?.invoiceId ? db.invoices.find((i) => i.id === r.invoiceId) : undefined; return { ...s, responses: undefined, learnerId: k.id, child: k.firstName, response: r ?? null, paid: inv ? inv.payments.reduce((a, p) => a + p.amount, 0) >= inv.items.reduce((a, x) => a + x.amount, 0) : null } }))
    }
    requireRole(user, 'INST_ADMIN', 'FACULTY')
    const mine = user.role === 'INST_ADMIN' ? null : new Set(staffSections(db, user, 12).map((s) => s.id))
    return slips.filter((s) => !mine || s.sectionIds.some((id) => mine.has(id))).map((s) => {
      const kids = db.learners.filter((l) => s.sectionIds.includes(l.sectionId) && l.status === 'ACTIVE' && (!mine || mine.has(l.sectionId)))
      return { ...s, sections: s.sectionIds.map((id) => secName(db, id)), total: kids.length, yes: kids.filter((k) => s.responses.find((r) => r.learnerId === k.id)?.answer === 'YES').length, no: kids.filter((k) => s.responses.find((r) => r.learnerId === k.id)?.answer === 'NO').length,
        roster: kids.sort((a, b) => a.sectionId.localeCompare(b.sectionId) || a.rollNo - b.rollNo).map((k) => { const r = s.responses.find((x) => x.learnerId === k.id); const inv = r?.invoiceId ? db.invoices.find((i) => i.id === r.invoiceId) : undefined; return { learnerId: k.id, name: fullName(k), section: secName(db, k.sectionId), answer: r?.answer ?? null, by: r?.by, at: r?.at, note: r?.note, paid: inv ? inv.payments.length > 0 : null, allergies: db.health.find((h) => h.learnerId === k.id)?.allergies ?? [] } }) }
    })
  })),

  http.post('/api/permissions', handle(async ({ request }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN', 'FACULTY')
    const b = (await request.json()) as { title: string; details: string; sectionIds: string[]; eventDate: string; deadline: string; fee: number }
    const allowed = new Set(staffSections(db, user, 12).map((s) => s.id))
    const secs = (b.sectionIds ?? []).filter((id) => user.role === 'INST_ADMIN' ? db.sections.some((s) => s.id === id && s.tenantId === tenant!.id) : allowed.has(id))
    if (!b.title?.trim() || !secs.length) throw new ApiError(400, 'Add a title and at least one of your classes')
    if (!b.eventDate || !b.deadline || b.deadline > b.eventDate || b.deadline < localToday()) throw new ApiError(400, 'The reply deadline must be today or later, and on or before the event')
    const s = { id: rid('ps'), tenantId: tenant!.id, title: b.title.trim(), details: (b.details ?? '').trim(), sectionIds: secs, eventDate: b.eventDate, deadline: b.deadline, fee: Math.max(0, Number(b.fee) || 0), by: user.name, createdAt: now(), responses: [] }
    db.permissionSlips.push(s)
    audit(db, user, `Permission slip sent: ${s.title} (${secs.length} class(es))`, 'Permissions')
    persist()
    return s
  })),

  http.post('/api/permissions/:id/respond', handle<{ id: string }>(async ({ request, params }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'GUARDIAN')
    const s = byTenant(db.permissionSlips, tenant!.id).find((x) => x.id === params.id)
    const { learnerId, answer, note } = (await request.json()) as { learnerId: string; answer: 'YES' | 'NO'; note?: string }
    const k = db.learners.find((l) => l.id === learnerId && user.learnerIds?.includes(l.id))
    if (!s || !k || !s.sectionIds.includes(k.sectionId)) throw new ApiError(404, 'Permission slip not found')
    if (s.deadline < localToday()) throw new ApiError(400, 'The reply deadline has passed — please contact the class teacher')
    const prev = s.responses.find((r) => r.learnerId === k.id)
    const prevInv = prev?.invoiceId ? db.invoices.find((i) => i.id === prev.invoiceId) : undefined
    if (answer === 'NO' && prevInv?.payments.length) throw new ApiError(409, 'You have already paid — contact the office to withdraw and get a refund')
    let invoiceId = prev?.invoiceId
    if (answer === 'NO' && prevInv) { db.invoices = db.invoices.filter((i) => i.id !== prevInv.id); invoiceId = undefined }
    if (answer === 'YES' && s.fee > 0 && !prevInv) invoiceId = chargeInvoice(db, tenant!, k.id, 'EVENT', s.title, [{ head: s.title, amount: s.fee }], Math.max(1, Math.round((Date.parse(s.deadline) - Date.now()) / 86400_000))).id
    s.responses = s.responses.filter((r) => r.learnerId !== k.id)
    s.responses.push({ learnerId: k.id, answer, by: user.name, at: now(), invoiceId, note: note?.trim().slice(0, 200) || undefined })
    persist()
    return { answer, invoiceId: invoiceId ?? null }
  })),

  // ---------------- learning outcomes ----------------
  http.get('/api/outcomes', handle(({ request, url }) => {
    const { db, user } = auth(request)
    const learnerId = url.searchParams.get('learnerId')
    if (learnerId) {
      const l = childOf(db, user, learnerId); const g = gradeOf(secName(db, l.sectionId))
      return { learner: { id: l.id, name: fullName(l), grade: g }, outcomes: OUTCOMES.filter((o) => o.grade === g).map((o) => ({ ...o, level: db.outcomes.find((r) => r.learnerId === l.id && r.code === o.code)?.level ?? null })) }
    }
    requireRole(user, 'INST_ADMIN', 'FACULTY')
    const sections = staffSections(db, user).filter((s) => gradeOf(s.name) >= 1)
    const sectionId = url.searchParams.get('sectionId') ?? sections[0]?.id ?? ''
    const grade = gradeOf(secName(db, sectionId))
    const subject = url.searchParams.get('subject') ?? 'Mathematics'
    const los = OUTCOMES.filter((o) => o.grade === grade && o.subject === subject)
    const kids = kidsIn(db, sectionId)
    const taught = new Set(db.lessonPlans.filter((p) => p.sectionId === sectionId).flatMap((p) => p.outcomes ?? []))
    return {
      sections: sections.map((s) => ({ id: s.id, name: s.name })), sectionId, grade, subject, subjects: ['Mathematics', 'English', 'EVS'],
      outcomes: los.map((o) => { const lv = kids.map((k) => db.outcomes.find((r) => r.learnerId === k.id && r.code === o.code)?.level).filter(Boolean) as number[]; return { ...o, taught: taught.has(o.code), assessed: lv.length, secure: lv.filter((x) => x === 3).length } }),
      rows: kids.map((k) => ({ learnerId: k.id, name: fullName(k), levels: Object.fromEntries(los.map((o) => [o.code, db.outcomes.find((r) => r.learnerId === k.id && r.code === o.code)?.level ?? null])) })),
    }
  })),

  http.put('/api/outcomes', handle(async ({ request }) => {
    const { db, user } = auth(request)
    requireRole(user, 'INST_ADMIN', 'FACULTY')
    const { learnerId, code, level } = (await request.json()) as { learnerId: string; code: string; level: 1 | 2 | 3 | null }
    const l = childOf(db, user, learnerId)
    if (!OUTCOMES.some((o) => o.code === code)) throw new ApiError(400, 'Unknown outcome')
    db.outcomes = db.outcomes.filter((r) => !(r.learnerId === l.id && r.code === code))
    if (level) db.outcomes.push({ tenantId: user.tenantId, learnerId: l.id, code, level, at: now(), by: user.name })
    persist()
    return { ok: true }
  })),
]
