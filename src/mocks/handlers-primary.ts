// Phase 10 early years & primary (school operations): entry-age checks & RTE lottery, mid-day meals (PM POSHAN),
// medicines given at school, parent shop (uniforms, books, kits), day-care sessions & billing.
import { http } from 'msw'
import { persist } from './db'
import type { Db } from './seed'
import { ApiError, audit, auth, byTenant, handle, requireRole } from './handlers'
import { chargeInvoice, childOf } from './handlers-early'
import { gradeOf } from '@/lib/earlyYears'
import type { MedicineRequest, ShopOrder, Tenant } from '@/types'

const now = () => new Date().toISOString()
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const localToday = () => ymd(new Date())
const hhmm = () => { const d = new Date(); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` }
const mins = (t: string) => { const [h, m] = t.split(':').map(Number); return h * 60 + m }
const rid = (p: string) => `${p}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`
const fullName = (db: Db, id: string) => { const l = db.learners.find((x) => x.id === id); return l ? `${l.firstName} ${l.lastName}` : '' }
const secName = (db: Db, id: string) => db.sections.find((s) => s.id === id)?.name ?? ''

// ---------------- entry age (NEP 2020 foundational stage) ----------------
export const ENTRY_AGE: Record<string, number> = { NUR: 3, LKG: 4, UKG: 5, G1: 6 }
/** Age in completed years on the cut-off date (31 March of the session's start year, as most Indian states use). */
export function entryAgeCheck(tenant: Tenant, programCode: string, dob: string) {
  const min = ENTRY_AGE[programCode]
  if (min === undefined) return null
  const session = new Date().getMonth() >= 3 ? new Date().getFullYear() + 1 : new Date().getFullYear()
  const cutoff = `${session}-03-31`
  const b = new Date(dob); const c = new Date(cutoff)
  let years = c.getFullYear() - b.getFullYear(); if (c.getMonth() < b.getMonth() || (c.getMonth() === b.getMonth() && c.getDate() < b.getDate())) years--
  const months = Math.floor((c.getTime() - b.getTime()) / (30.44 * 86400_000)) % 12
  return { min, max: min + 1, years, months, cutoff, status: years < min ? 'UNDER' : years > min + 1 ? 'OVER' : 'OK' as 'UNDER' | 'OVER' | 'OK', tenantCountry: tenant.country }
}
/** Deterministic, publishable shuffle: anyone with the seed and the application numbers can re-run the draw. */
function hashRank(seed: string, key: string) { let h = 2166136261; for (const ch of `${seed}|${key}`) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619) } return h >>> 0 }

const DAYCARE = (t: Tenant) => (t.currency === 'INR' ? { closing: '18:30', hourly: 120, monthly: 4500, late15: 100 } : t.currency === 'AED' ? { closing: '18:30', hourly: 15, monthly: 600, late15: 15 } : { closing: '18:00', hourly: 9, monthly: 450, late15: 8 })

export const primaryHandlers = [
  // ---------------- entry checks & RTE lottery ----------------
  http.get('/api/admissions/entry', handle(({ request }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    if (tenant!.type !== 'SCHOOL') throw new ApiError(400, 'Entry-age checks and the RTE lottery apply to schools')
    const progs = byTenant(db.programs, tenant!.id).filter((p) => ENTRY_AGE[p.code] !== undefined)
    const apps = byTenant(db.applications, tenant!.id).filter((a) => progs.some((p) => p.id === a.programId) && a.stage !== 'REJECTED' && a.stage !== 'ENROLLED')
    return {
      programmes: progs.map((p) => {
        const capacity = db.sections.filter((s) => s.programId === p.id).reduce((a, s) => a + s.capacity, 0)
        const rte = apps.filter((a) => a.programId === p.id && a.category === 'RTE')
        return { id: p.id, name: p.name, code: p.code, minAge: ENTRY_AGE[p.code], capacity, rteSeats: Math.floor(capacity * 0.25), rteApplicants: rte.length, draw: db.rteDraws.filter((d) => d.programId === p.id).sort((a, b) => b.at.localeCompare(a.at))[0] ?? null }
      }),
      applications: apps.map((a) => ({ id: a.id, number: a.number, name: a.applicantName, dob: a.dob, category: a.category, stage: a.stage, programme: progs.find((p) => p.id === a.programId)?.code, check: entryAgeCheck(tenant!, progs.find((p) => p.id === a.programId)!.code, a.dob) })),
    }
  })),

  http.post('/api/admissions/rte-draw', handle(async ({ request }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const { programId, seed } = (await request.json()) as { programId: string; seed?: string }
    const p = byTenant(db.programs, tenant!.id).find((x) => x.id === programId && ENTRY_AGE[x.code] !== undefined)
    if (!p) throw new ApiError(400, 'Choose an entry class (Nursery, LKG, UKG or Grade 1)')
    if (db.rteDraws.some((d) => d.programId === p.id)) throw new ApiError(409, 'The lottery for this class has already been drawn — results are final and published')
    const eligible = byTenant(db.applications, tenant!.id).filter((a) => a.programId === p.id && a.category === 'RTE' && ['APPLIED', 'DOCS_VERIFIED', 'ASSESSMENT'].includes(a.stage) && entryAgeCheck(tenant!, p.code, a.dob)?.status === 'OK')
    if (!eligible.length) throw new ApiError(400, 'No age-eligible RTE applications to draw from')
    const capacity = db.sections.filter((s) => s.programId === p.id).reduce((a, s) => a + s.capacity, 0)
    const seats = Math.floor(capacity * 0.25)
    const s = (seed ?? '').trim() || `${tenant!.shortName}-${p.code}-${localToday()}`
    const order = [...eligible].sort((a, b) => hashRank(s, a.number) - hashRank(s, b.number)).map((a, i) => ({ applicationId: a.id, rank: i + 1, selected: i < seats }))
    order.filter((o) => o.selected).forEach((o) => { const a = db.applications.find((x) => x.id === o.applicationId)!; a.stage = 'OFFERED'; a.updatedAt = now(); a.notes.push({ at: now(), by: user.name, text: `Selected in the RTE 25% lottery (rank ${o.rank}, seed “${s}”). Fee waived under the RTE Act.` }) })
    order.filter((o) => !o.selected).forEach((o) => db.applications.find((x) => x.id === o.applicationId)!.notes.push({ at: now(), by: user.name, text: `RTE lottery waiting list position ${o.rank - seats}.` }))
    const draw = { id: rid('rte'), tenantId: tenant!.id, programId: p.id, seats, seed: s, at: now(), by: user.name, order }
    db.rteDraws.push(draw)
    audit(db, user, `RTE lottery drawn for ${p.name}: ${Math.min(seats, order.length)} of ${order.length} selected (seed “${s}”)`, 'Admissions')
    persist()
    return draw
  })),

  // ---------------- mid-day meal ----------------
  http.get('/api/meals', handle(({ request, url }) => {
    const { db, user, tenant } = auth(request)
    const month = url.searchParams.get('month')
    const since = (() => { const d = new Date(); d.setDate(d.getDate() - 30); return ymd(d) })()
    const inRange = (date: string) => (month ? date.startsWith(month) : date >= since)
    const days = byTenant(db.meals, tenant!.id).filter((m) => inRange(m.date) || m.date >= localToday()).sort((a, b) => a.date.localeCompare(b.date))
    const today = byTenant(db.meals, tenant!.id).find((m) => m.date === localToday())
    const family = user.role === 'GUARDIAN' || user.role === 'STUDENT'
    const kidIds = user.role === 'GUARDIAN' ? user.learnerIds ?? [] : user.role === 'STUDENT' ? [user.personId!] : null
    const alertsFor = (allergens: string[]) => db.health.filter((h) => h.tenantId === tenant!.id && (!kidIds || kidIds.includes(h.learnerId)) && h.allergies.some((a) => allergens.some((x) => a.toLowerCase().includes(x.toLowerCase()) || x.toLowerCase().includes(a.toLowerCase())))).map((h) => ({ learnerId: h.learnerId, name: fullName(db, h.learnerId), section: secName(db, db.learners.find((l) => l.id === h.learnerId)?.sectionId ?? ''), allergies: h.allergies }))
    // expected headcount from today's attendance in classes up to Grade 8
    const secIds = new Set(byTenant(db.sections, tenant!.id).filter((s) => gradeOf(s.name) <= 8).map((s) => s.id))
    const sheets = db.attendance.filter((a) => a.tenantId === tenant!.id && secIds.has(a.sectionId) && a.date === localToday())
    const present = sheets.reduce((a, s) => a + Object.values(s.marks).filter((m) => m === 'P' || m === 'L').length, 0)
    const past = days.filter((d) => d.date < localToday() && d.served !== null && inRange(d.date))
    return {
      month, days: family ? days.filter((d) => d.date >= localToday()).slice(0, 7).map((d) => ({ date: d.date, menu: d.menu, allergens: d.allergens })) : days,
      today: today ? { ...today, presentToday: sheets.length ? present : null, sheetsMarked: sheets.length, sectionsTotal: secIds.size, alerts: alertsFor(today.allergens) } : null,
      alertsByDay: family ? days.filter((d) => d.date >= localToday()).slice(0, 7).map((d) => ({ date: d.date, alerts: alertsFor(d.allergens) })) : undefined,
      stats: family ? undefined : { days: past.length, meals: past.reduce((a, d) => a + (d.served ?? 0), 0), avgPct: past.length ? Math.round((past.reduce((a, d) => a + (d.served ?? 0) / d.enrolled, 0) / past.length) * 100) : null, grainKg: Math.round(past.reduce((a, d) => a + (d.foodGrainKg ?? 0), 0) * 10) / 10, unrecorded: days.filter((d) => d.date < localToday() && d.served === null).length },
    }
  })),

  http.put('/api/meals/:date', handle<{ date: string }>(async ({ request, params }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const b = (await request.json()) as { served?: number; foodGrainKg?: number; menu?: string[]; allergens?: string[] }
    let m = byTenant(db.meals, tenant!.id).find((x) => x.date === params.date)
    if (!m) {
      if (!b.menu?.length) throw new ApiError(404, 'No meal day — add a menu first')
      const enrolled = byTenant(db.meals, tenant!.id).at(-1)?.enrolled ?? 0
      m = { id: `meal-${params.date}`, tenantId: tenant!.id, date: params.date, menu: [], allergens: [], enrolled, served: null }; db.meals.push(m)
    }
    if (b.menu) { if (params.date < localToday()) throw new ApiError(400, 'Past menus can’t be changed'); m.menu = b.menu.map((x) => x.trim()).filter(Boolean).slice(0, 8); m.allergens = (b.allergens ?? []).map((x) => x.trim()).filter(Boolean) }
    if (b.served !== undefined) {
      if (params.date > localToday()) throw new ApiError(400, 'Record meals on or after the day')
      if (!(b.served >= 0 && b.served <= m.enrolled)) throw new ApiError(400, `Meals served must be between 0 and ${m.enrolled} (enrolled)`)
      m.served = Math.round(b.served); m.foodGrainKg = b.foodGrainKg !== undefined ? Math.max(0, Number(b.foodGrainKg)) : m.foodGrainKg; m.recordedBy = user.name
    }
    persist()
    return m
  })),

  // ---------------- medicines at school ----------------
  http.get('/api/medicines', handle(({ request }) => {
    const { db, user, tenant } = auth(request)
    const view = (r: MedicineRequest) => { const l = db.learners.find((x) => x.id === r.learnerId); const allergies = db.health.find((h) => h.learnerId === r.learnerId)?.allergies ?? []; return { ...r, child: l ? `${l.firstName} ${l.lastName}` : '', section: l ? secName(db, l.sectionId) : '', allergies, allergyClash: allergies.some((a) => r.medicine.toLowerCase().includes(a.toLowerCase())) } }
    if (user.role === 'GUARDIAN') return { requests: byTenant(db.medicines, tenant!.id).filter((r) => user.learnerIds?.includes(r.learnerId)).sort((a, b) => b.requestedAt.localeCompare(a.requestedAt)).map(view), kids: db.learners.filter((l) => user.learnerIds?.includes(l.id)).map((l) => ({ id: l.id, name: l.firstName })) }
    requireRole(user, 'INST_ADMIN', 'FACULTY')
    const mine = user.role === 'INST_ADMIN' ? null : new Set(db.sections.filter((s) => s.classTeacherId === user.personId).map((s) => s.id))
    const all = byTenant(db.medicines, tenant!.id).filter((r) => !mine || mine.has(db.learners.find((l) => l.id === r.learnerId)?.sectionId ?? ''))
    const today = localToday()
    const due = all.filter((r) => r.status === 'APPROVED' && r.from <= today && r.to >= today).flatMap((r) => r.times.map((time) => ({ requestId: r.id, time, done: r.doses.find((d) => d.at.slice(0, 10) === today && d.time === time) ?? null }))).sort((a, b) => a.time.localeCompare(b.time))
    return { requests: all.sort((a, b) => b.requestedAt.localeCompare(a.requestedAt)).map(view), due, canApprove: user.role === 'INST_ADMIN' }
  })),

  http.post('/api/medicines', handle(async ({ request }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'GUARDIAN')
    const b = (await request.json()) as Partial<MedicineRequest> & { consent?: boolean }
    const l = childOf(db, user, b.learnerId ?? null)
    if (!b.consent) throw new ApiError(400, 'Tick the consent box to authorise the school to give this medicine')
    if (!b.medicine?.trim() || !b.dose?.trim() || !b.times?.length) throw new ApiError(400, 'Medicine, dose and at least one time are required')
    if (b.times.some((t) => !/^\d{2}:\d{2}$/.test(t) || mins(t) < mins('08:00') || mins(t) > mins('15:30'))) throw new ApiError(400, 'Times must be during the school day (08:00–15:30)')
    if (!b.from || !b.to || b.to < b.from || b.from < localToday()) throw new ApiError(400, 'Check the dates — start today or later and end on or after the start')
    if ((Date.parse(b.to) - Date.parse(b.from)) / 86400_000 > 30) throw new ApiError(400, 'For more than 30 days, please send a doctor’s letter to the school nurse')
    const r: MedicineRequest = { id: rid('med'), tenantId: tenant!.id, learnerId: l.id, medicine: b.medicine.trim(), dose: b.dose.trim(), times: [...new Set(b.times)].sort(), from: b.from, to: b.to, reason: (b.reason ?? '').trim(), requestedBy: user.name, requestedAt: now(), status: 'PENDING', doses: [] }
    db.medicines.push(r)
    persist()
    return r
  })),

  http.patch('/api/medicines/:id', handle<{ id: string }>(async ({ request, params }) => {
    const { db, user, tenant } = auth(request)
    const r = byTenant(db.medicines, tenant!.id).find((x) => x.id === params.id)
    if (!r) throw new ApiError(404, 'Request not found')
    const { action } = (await request.json()) as { action: 'approve' | 'decline' | 'end' }
    if (action === 'end' && user.role === 'GUARDIAN' && user.learnerIds?.includes(r.learnerId)) { r.status = 'ENDED'; persist(); return r }
    requireRole(user, 'INST_ADMIN')
    if (action !== 'end' && r.status !== 'PENDING') throw new ApiError(400, 'Already reviewed')
    r.status = action === 'approve' ? 'APPROVED' : action === 'decline' ? 'DECLINED' : 'ENDED'; r.reviewedBy = user.name
    audit(db, user, `Medicine request for ${fullName(db, r.learnerId)}: ${r.status.toLowerCase()}`, 'Health')
    persist()
    return r
  })),

  http.post('/api/medicines/:id/dose', handle<{ id: string }>(async ({ request, params }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN', 'FACULTY')
    const r = byTenant(db.medicines, tenant!.id).find((x) => x.id === params.id)
    const today = localToday()
    if (!r || r.status !== 'APPROVED' || r.from > today || r.to < today) throw new ApiError(400, 'This medicine is not approved for today')
    if (user.role === 'FACULTY' && db.sections.find((s) => s.id === db.learners.find((l) => l.id === r.learnerId)?.sectionId)?.classTeacherId !== user.personId) throw new ApiError(403, 'Only the nurse or the class teacher records doses')
    const { time, given, note } = (await request.json()) as { time: string; given: boolean; note?: string }
    if (!r.times.includes(time)) throw new ApiError(400, 'Not a scheduled time')
    if (r.doses.some((d) => d.at.slice(0, 10) === today && d.time === time)) throw new ApiError(409, 'Already recorded for this time — check before giving another dose')
    if (!given && !note?.trim()) throw new ApiError(400, 'Say why the dose was not given')
    r.doses.push({ at: now(), time, by: user.name, given, note: note?.trim() || undefined })
    persist()
    return { ok: true, parentNotified: true }
  })),

  // ---------------- parent shop ----------------
  http.get('/api/shop', handle(({ request }) => {
    const { db, user, tenant } = auth(request)
    const items = byTenant(db.shopItems, tenant!.id)
    const orderView = (o: ShopOrder) => { const inv = db.invoices.find((i) => i.id === o.invoiceId); const total = o.lines.reduce((a, l) => a + l.qty * l.price, 0); return { ...o, child: fullName(db, o.learnerId), section: secName(db, db.learners.find((l) => l.id === o.learnerId)?.sectionId ?? ''), total, paid: !!inv && inv.payments.reduce((a, p) => a + p.amount, 0) >= total, invoiceNumber: inv?.number, lineItems: o.lines.map((l) => ({ ...l, name: items.find((i) => i.id === l.itemId)?.name })) } }
    if (user.role === 'GUARDIAN') return { items, orders: byTenant(db.shopOrders, tenant!.id).filter((o) => o.guardianUserId === user.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map(orderView), kids: db.learners.filter((l) => user.learnerIds?.includes(l.id)).map((l) => ({ id: l.id, name: l.firstName, grade: db.programs.find((p) => p.id === l.programId)?.code })) }
    requireRole(user, 'INST_ADMIN')
    return { items, orders: byTenant(db.shopOrders, tenant!.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map(orderView), lowStock: items.flatMap((i) => Object.entries(i.stock).filter(([, q]) => q <= 2).map(([size, q]) => ({ itemId: i.id, name: i.name, size, qty: q }))) }
  })),

  http.post('/api/shop/orders', handle(async ({ request }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'GUARDIAN')
    const b = (await request.json()) as { learnerId: string; lines: { itemId: string; size?: string; qty: number }[] }
    const l = childOf(db, user, b.learnerId)
    const lines = (b.lines ?? []).filter((x) => x.qty > 0).map((x) => {
      const it = byTenant(db.shopItems, tenant!.id).find((i) => i.id === x.itemId)
      if (!it) throw new ApiError(400, 'Item not found')
      const size = it.sizes ? x.size : '-'
      if (!size || it.stock[size] === undefined) throw new ApiError(400, `Choose a size for ${it.name}`)
      const qty = Math.min(10, Math.round(x.qty))
      if (it.stock[size] < qty) throw new ApiError(409, `${it.name}${it.sizes ? ` (size ${size})` : ''}: only ${it.stock[size]} left`)
      return { it, size, qty }
    })
    if (!lines.length) throw new ApiError(400, 'Your cart is empty')
    lines.forEach(({ it, size, qty }) => { it.stock[size] -= qty })
    const n = byTenant(db.shopOrders, tenant!.id).length + 1
    const number = `${tenant!.shortName}/SHOP/${String(n).padStart(4, '0')}`
    const inv = chargeInvoice(db, tenant!, l.id, 'SHOP', `School shop order ${number}`, lines.map(({ it, size, qty }) => ({ head: `${it.name}${it.sizes ? ` (size ${size})` : ''} × ${qty}`, amount: it.price * qty })), 3)
    const o: ShopOrder = { id: rid('so'), tenantId: tenant!.id, number, learnerId: l.id, guardianUserId: user.id, lines: lines.map(({ it, size, qty }) => ({ itemId: it.id, size: it.sizes ? size : undefined, qty, price: it.price })), status: 'PLACED', invoiceId: inv.id, createdAt: now() }
    db.shopOrders.push(o)
    persist()
    return { ...o, invoiceNumber: inv.number }
  })),

  http.patch('/api/shop/orders/:id', handle<{ id: string }>(async ({ request, params }) => {
    const { db, user, tenant } = auth(request)
    const o = byTenant(db.shopOrders, tenant!.id).find((x) => x.id === params.id)
    if (!o) throw new ApiError(404, 'Order not found')
    const { action } = (await request.json()) as { action: 'ready' | 'collected' | 'cancel' }
    const inv = db.invoices.find((i) => i.id === o.invoiceId)
    const paid = !!inv && inv.payments.length > 0
    if (action === 'cancel') {
      if (!(user.role === 'INST_ADMIN' || o.guardianUserId === user.id)) throw new ApiError(403, 'Not your order')
      if (o.status === 'COLLECTED' || o.status === 'CANCELLED') throw new ApiError(400, `Order is ${o.status.toLowerCase()}`)
      if (paid) throw new ApiError(409, 'Paid orders are cancelled at the school office (refund or exchange)')
      o.lines.forEach((l) => { const it = db.shopItems.find((i) => i.id === l.itemId); if (it) it.stock[l.size ?? '-'] += l.qty })
      db.invoices = db.invoices.filter((i) => i.id !== o.invoiceId); o.status = 'CANCELLED'
    } else {
      requireRole(user, 'INST_ADMIN')
      if (action === 'ready') { if (o.status !== 'PLACED') throw new ApiError(400, 'Only new orders can be packed'); o.status = 'READY'; o.readyAt = now() }
      if (action === 'collected') { if (o.status !== 'READY') throw new ApiError(400, 'Pack the order first'); if (!paid) throw new ApiError(400, 'Collect payment before handing over'); o.status = 'COLLECTED'; o.collectedAt = now() }
    }
    persist()
    return o
  })),

  http.put('/api/shop/items/:id/stock', handle<{ id: string }>(async ({ request, params }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const it = byTenant(db.shopItems, tenant!.id).find((i) => i.id === params.id)
    const { size, add } = (await request.json()) as { size: string; add: number }
    if (!it || it.stock[size] === undefined || !(add > 0)) throw new ApiError(400, 'Choose a size and a positive quantity')
    it.stock[size] += Math.round(add)
    persist()
    return it
  })),

  // ---------------- day-care ----------------
  http.get('/api/daycare', handle(({ request, url }) => {
    const { db, user, tenant } = auth(request)
    const cfg = DAYCARE(tenant!)
    const month = url.searchParams.get('month') ?? localToday().slice(0, 7)
    const bill = (learnerId: string) => {
      const plan = db.daycarePlans.find((p) => p.learnerId === learnerId)
      const ss = db.daycareSessions.filter((s) => s.learnerId === learnerId && s.date.startsWith(month) && s.outAt)
      const hours = ss.reduce((a, s) => a + Math.ceil((mins(s.outAt!) - mins(s.inAt)) / 30) / 2, 0)
      const lateSlots = ss.reduce((a, s) => a + Math.max(0, Math.ceil((mins(s.outAt!) - mins(cfg.closing)) / 15)), 0)
      const base = plan?.plan === 'HOURLY' ? hours * cfg.hourly : cfg.monthly
      return { plan: plan?.plan ?? null, sessions: ss.length, hours, lateSlots, base, late: lateSlots * cfg.late15, total: base + lateSlots * cfg.late15, billed: db.invoices.some((i) => i.learnerId === learnerId && i.structureId === 'DAYCARE' && i.title.endsWith(month)) }
    }
    if (user.role === 'GUARDIAN') return { cfg, month, kids: db.daycarePlans.filter((p) => user.learnerIds?.includes(p.learnerId)).map((p) => ({ learnerId: p.learnerId, name: fullName(db, p.learnerId), plan: p.plan, bill: bill(p.learnerId), sessions: db.daycareSessions.filter((s) => s.learnerId === p.learnerId && s.date.startsWith(month)).sort((a, b) => b.date.localeCompare(a.date)) })) }
    requireRole(user, 'INST_ADMIN', 'FACULTY')
    const today = localToday()
    return {
      cfg, month,
      children: byTenant(db.daycarePlans, tenant!.id).map((p) => { const l = db.learners.find((x) => x.id === p.learnerId)!; const s = db.daycareSessions.find((x) => x.learnerId === p.learnerId && x.date === today); return { learnerId: p.learnerId, name: fullName(db, p.learnerId), section: secName(db, l.sectionId), plan: p.plan, guardians: l.guardians.map((g) => g.name), today: s ?? null, bill: bill(p.learnerId) } }),
      candidates: user.role === 'INST_ADMIN' ? byTenant(db.learners, tenant!.id).filter((l) => l.status === 'ACTIVE' && gradeOf(secName(db, l.sectionId)) <= 5 && !db.daycarePlans.some((p) => p.learnerId === l.id)).slice(0, 400).map((l) => ({ id: l.id, name: `${l.firstName} ${l.lastName}`, section: secName(db, l.sectionId) })) : [],
    }
  })),

  http.post('/api/daycare/:action', handle<{ action: string }>(async ({ request, params }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN', 'FACULTY')
    const b = (await request.json()) as { learnerId?: string; pickedBy?: string; plan?: 'HOURLY' | 'MONTHLY'; month?: string }
    const today = localToday()
    if (params.action === 'enrol') {
      requireRole(user, 'INST_ADMIN')
      const l = db.learners.find((x) => x.id === b.learnerId && x.tenantId === tenant!.id)
      if (!l || !b.plan) throw new ApiError(400, 'Choose a child and a plan')
      db.daycarePlans = db.daycarePlans.filter((p) => p.learnerId !== l.id)
      db.daycarePlans.push({ learnerId: l.id, tenantId: tenant!.id, plan: b.plan, since: today })
    } else if (params.action === 'checkin') {
      if (!db.daycarePlans.some((p) => p.learnerId === b.learnerId && p.tenantId === tenant!.id)) throw new ApiError(400, 'Child is not enrolled in day-care')
      if (db.daycareSessions.some((s) => s.learnerId === b.learnerId && s.date === today)) throw new ApiError(409, 'Already checked in today')
      db.daycareSessions.push({ id: rid('dc'), tenantId: tenant!.id, learnerId: b.learnerId!, date: today, inAt: hhmm(), by: user.name })
    } else if (params.action === 'checkout') {
      const s = db.daycareSessions.find((x) => x.learnerId === b.learnerId && x.date === today && !x.outAt)
      if (!s) throw new ApiError(400, 'Not checked in')
      const l = db.learners.find((x) => x.id === s.learnerId)!
      const pass = db.pickupPasses?.find((p) => p.learnerId === l.id && p.date === today && !p.usedAt && p.personName === b.pickedBy)
      if (!b.pickedBy || !(l.guardians.some((g) => g.name === b.pickedBy) || pass)) throw new ApiError(403, 'Not an authorised adult for this child — check Safe pick-up before handing over')
      if (pass) { pass.usedAt = now(); pass.usedBy = user.name }
      s.outAt = hhmm(); s.pickedBy = b.pickedBy
    } else if (params.action === 'bill') {
      requireRole(user, 'INST_ADMIN')
      const month = b.month ?? today.slice(0, 7)
      const cfg = DAYCARE(tenant!)
      let made = 0; let total = 0
      for (const p of byTenant(db.daycarePlans, tenant!.id)) {
        if (db.invoices.some((i) => i.learnerId === p.learnerId && i.structureId === 'DAYCARE' && i.title.endsWith(month))) continue
        const ss = db.daycareSessions.filter((s) => s.learnerId === p.learnerId && s.date.startsWith(month) && s.outAt)
        if (!ss.length && p.plan === 'HOURLY') continue
        const hours = ss.reduce((a, s) => a + Math.ceil((mins(s.outAt!) - mins(s.inAt)) / 30) / 2, 0)
        const late = ss.reduce((a, s) => a + Math.max(0, Math.ceil((mins(s.outAt!) - mins(cfg.closing)) / 15)), 0)
        const items = [{ head: p.plan === 'HOURLY' ? `Day-care ${hours} h × ${cfg.hourly}` : 'Day-care (monthly plan)', amount: p.plan === 'HOURLY' ? hours * cfg.hourly : cfg.monthly }, ...(late ? [{ head: `Late pick-up (${late} × 15 min after ${cfg.closing})`, amount: late * cfg.late15 }] : [])]
        chargeInvoice(db, tenant!, p.learnerId, 'DAYCARE', `Day-care ${month}`, items, 10)
        made++; total += items.reduce((a, x) => a + x.amount, 0)
      }
      audit(db, user, `Day-care invoices for ${month}: ${made}`, 'Fees')
      persist()
      return { invoices: made, total }
    } else throw new ApiError(404, 'Unknown action')
    persist()
    return { ok: true }
  })),
]
export type { MedicineRequest }
