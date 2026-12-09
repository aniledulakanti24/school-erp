// Multi-campus schools (one management, several branches) and the guided year-end rollover.
import { http } from 'msw'
import { persist } from './db'
import { ApiError, attendanceStats, audit, auth, handle, requireRole } from './handlers'
import { invoiceView } from './handlers-phase2'
import type { Db } from './seed'
import type { Tenant } from '@/types'

const day = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
export const sectionsOfCampus = (db: Db, tenantId: string, campusId: string | null) => db.sections.filter((s) => s.tenantId === tenantId && (!campusId || s.campusId === campusId))
const nextSession = (s: string) => { const y = Number(/^(\d{4})/.exec(s)?.[1] ?? new Date().getFullYear()); return `${y + 1}–${String(y + 2).slice(2)}` }
const currentSession = (t: Tenant) => t.session ?? (() => { const d = new Date(); const y = d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1; return `${y}–${String(y + 1).slice(2)}` })()

function campusStats(db: Db, t: Tenant, campusId: string | null) {
  const secs = sectionsOfCampus(db, t.id, campusId)
  const ids = new Set(secs.map((s) => s.id))
  const learners = db.learners.filter((l) => l.tenantId === t.id && l.status === 'ACTIVE' && ids.has(l.sectionId))
  const lset = new Set(learners.map((l) => l.id))
  const today = day()
  const sheets = db.attendance.filter((a) => ids.has(a.sectionId) && a.date === today)
  const marks = sheets.flatMap((s) => Object.values(s.marks))
  const stats = attendanceStats(db, t.id)
  const pcts = learners.map((l) => stats.get(l.id)).filter((s): s is NonNullable<typeof s> => !!s && s.total > 0).map((s) => (s.present / s.total) * 100)
  const inv = db.invoices.filter((i) => lset.has(i.learnerId)).map((i) => invoiceView(db, i))
  const paidToday = db.invoices.filter((i) => lset.has(i.learnerId)).flatMap((i) => i.payments).filter((p) => day(new Date(p.at)) === today).reduce((s, p) => s + p.amount, 0)
  const staff = new Set(db.slots.filter((s) => ids.has(s.sectionId)).map((s) => s.staffId))
  const programs = new Set(secs.map((s) => s.programId))
  return {
    learners: learners.length, sections: secs.length, staff: staff.size, girls: learners.filter((l) => l.gender === 'F').length,
    attendanceToday: marks.length ? Math.round((marks.filter((m) => m !== 'A').length / marks.length) * 1000) / 10 : null, registersMarked: sheets.length,
    attendanceAvg: pcts.length ? Math.round((pcts.reduce((a, b) => a + b, 0) / pcts.length) * 10) / 10 : null, below75: pcts.filter((p) => p < 75).length,
    billed: inv.reduce((s, i) => s + i.net, 0), collected: inv.reduce((s, i) => s + i.paid, 0), outstanding: inv.reduce((s, i) => s + i.balance, 0), collectedToday: paidToday,
    admissionsOpen: db.applications.filter((a) => a.tenantId === t.id && programs.has(a.programId) && !['ENROLLED', 'REJECTED'].includes(a.stage)).length,
    seats: secs.reduce((s, x) => s + x.capacity, 0),
  }
}

export const campusHandlers = [
  http.get('/api/campuses', handle(({ request }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN', 'FACULTY')
    const t = tenant!
    const list = t.campuses ?? []
    return { campuses: list.map((c) => ({ ...c, ...campusStats(db, t, c.id) })), total: campusStats(db, t, null), unassigned: db.sections.filter((s) => s.tenantId === t.id && list.length && !list.some((c) => c.id === s.campusId)).length, currency: t.currency }
  })),
  http.put('/api/campuses', handle(async ({ request }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const b = (await request.json()) as { campuses: { id?: string; name: string; city: string }[]; assign?: Record<string, string> }
    const list = b.campuses.filter((c) => c.name?.trim()).map((c, i) => ({ id: c.id || `${tenant!.id}-campus-${Date.now().toString(36)}${i}`, name: c.name.trim().slice(0, 80), city: c.city?.trim() ?? '' }))
    tenant!.campuses = list
    for (const [sid, cid] of Object.entries(b.assign ?? {})) { const s = db.sections.find((x) => x.id === sid && x.tenantId === tenant!.id); if (s) s.campusId = list.some((c) => c.id === cid) ? cid : undefined }
    for (const s of db.sections.filter((x) => x.tenantId === tenant!.id && x.campusId && !list.some((c) => c.id === x.campusId))) s.campusId = undefined
    audit(db, user, `Updated campuses (${list.length})`, 'Tenant')
    persist()
    return { campuses: list }
  })),

  // ---------------- year-end rollover ----------------
  http.get('/api/year-end', handle(({ request }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const t = tenant!
    const final = db.assessments.filter((a) => a.tenantId === t.id && a.kind === 'FINAL')
    const unpublished = db.assessments.filter((a) => a.tenantId === t.id && a.status !== 'PUBLISHED')
    const outstanding = db.invoices.filter((i) => i.tenantId === t.id).map((i) => invoiceView(db, i)).filter((i) => i.balance > 0)
    const runs = db.promotions.filter((p) => p.tenantId === t.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    const structures = db.feeStructures.filter((f) => f.tenantId === t.id)
    const session = currentSession(t)
    const next = nextSession(session)
    const checks = [
      { id: 'exams', label: 'Annual exam results are published', ok: final.length > 0 && final.every((a) => a.status === 'PUBLISHED'), detail: unpublished.length ? `${unpublished.length} assessment(s) not published: ${unpublished.slice(0, 3).map((a) => a.name).join(', ')}` : 'All published', to: '/exams', blocking: true },
      { id: 'promotion', label: 'Promotion list is applied', ok: runs[0]?.status === 'APPLIED', detail: runs[0] ? `${runs[0].status === 'APPLIED' ? 'Applied' : 'Draft'} · ${runs[0].rows.length} learners (${runs[0].rows.filter((r) => r.decision === 'DETAIN').length} detained)` : 'Not started', to: '/certificates?tab=promotion', blocking: true },
      { id: 'fees', label: 'Outstanding fees are carried forward', ok: true, detail: outstanding.length ? `${outstanding.length} invoices with ${t.currency} ${Math.round(outstanding.reduce((s, i) => s + i.balance, 0)).toLocaleString('en-IN')} due stay open and carry into ${next}` : 'Nothing outstanding', to: '/fees/defaulters', blocking: false },
      { id: 'structures', label: `Fee structures for ${next}`, ok: structures.some((f) => f.name.includes(next)), detail: structures.some((f) => f.name.includes(next)) ? 'Ready' : `${structures.length} structures to copy (with an optional increase)`, to: '/fees', blocking: true },
      { id: 'terms', label: `Terms for ${next}`, ok: db.terms.some((x) => x.tenantId === t.id && x.name.includes(next)), detail: db.terms.some((x) => x.tenantId === t.id && x.name.includes(next)) ? 'Created' : 'Not created yet', to: '/academics', blocking: true },
    ]
    return { session, next, checks, ready: checks.filter((c) => c.blocking).every((c) => c.ok), structures: structures.filter((f) => !f.name.includes(next)).map((f) => ({ id: f.id, name: f.name, total: f.items.reduce((s, x) => s + x.amount, 0) })), history: (db as Db & { yearCloses?: { session: string; at: string; by: string }[] }).yearCloses ?? [] }
  })),
  http.post('/api/year-end/fees', handle(async ({ request }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const { increasePct, roundTo } = (await request.json()) as { increasePct: number; roundTo: number }
    const pct = Math.max(-20, Math.min(30, Number(increasePct) || 0)); const rnd = Math.max(1, Number(roundTo) || 100)
    const next = nextSession(currentSession(tenant!))
    const base = db.feeStructures.filter((f) => f.tenantId === tenant!.id && !f.name.includes(next))
    let n = 0
    for (const f of base) {
      const id = `${f.id}-${next}`
      if (db.feeStructures.some((x) => x.id === id)) continue
      const due = new Date(f.dueDate); due.setFullYear(due.getFullYear() + 1)
      db.feeStructures.push({ ...f, id, name: `${f.name.replace(/\s*\d{4}–\d{2}$/, '')} ${next}`, items: f.items.map((x) => ({ head: x.head, amount: Math.round((x.amount * (1 + pct / 100)) / rnd) * rnd })), dueDate: day(due) })
      n++
    }
    audit(db, user, `Copied ${n} fee structure(s) to ${next} (${pct >= 0 ? '+' : ''}${pct}%)`, 'Fees')
    persist()
    return { created: n, next }
  })),
  http.post('/api/year-end/terms', handle(async ({ request }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const next = nextSession(currentSession(tenant!))
    const y = Number(next.slice(0, 4))
    if (db.terms.some((x) => x.tenantId === tenant!.id && x.name.includes(next))) return { created: 0, next }
    db.terms.push(
      { id: `${tenant!.id}-term-${y}-1`, tenantId: tenant!.id, name: `Term 1 ${next}`, start: `${y}-04-01`, end: `${y}-09-30`, current: false },
      { id: `${tenant!.id}-term-${y}-2`, tenantId: tenant!.id, name: `Term 2 ${next}`, start: `${y}-10-01`, end: `${y + 1}-03-31`, current: false },
    )
    audit(db, user, `Created terms for ${next}`, 'Academics')
    persist()
    return { created: 2, next }
  })),
  http.post('/api/year-end/close', handle(async ({ request }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    if (user.roleId) throw new ApiError(403, 'Only the principal can close the academic year')
    const { confirm, dryRun } = (await request.json()) as { confirm: string; dryRun?: boolean }
    const t = tenant!
    const session = currentSession(t); const next = nextSession(session)
    const newTerm = db.terms.find((x) => x.tenantId === t.id && x.name === `Term 1 ${next}`)
    const steps = [`Archive ${session}: marks, attendance and report cards stay readable but locked`, `Start ${next} with ${newTerm ? newTerm.name : 'its first term'} as the current term`, 'Reset class registers and timetables to carry forward (sections and teachers stay as they are)', 'Keep unpaid invoices open so dues carry forward']
    if (dryRun) return { dryRun: true, steps }
    if (!newTerm) throw new ApiError(400, `Create the terms for ${next} first`)
    if ((confirm ?? '').trim().toUpperCase() !== t.shortName.toUpperCase()) throw new ApiError(400, `Type ${t.shortName} to confirm`)
    for (const x of db.terms.filter((x) => x.tenantId === t.id)) x.current = x.id === newTerm.id
    for (const a of db.assessments.filter((x) => x.tenantId === t.id && x.status !== 'PUBLISHED')) a.status = 'PUBLISHED'
    t.session = next
    const log = ((db as Db & { yearCloses?: { session: string; at: string; by: string }[] }).yearCloses ??= [])
    log.push({ session, at: new Date().toISOString(), by: user.name })
    audit(db, user, `Closed academic year ${session} and started ${next}`, 'Tenant')
    persist()
    return { ok: true, session: next, steps }
  })),
]
