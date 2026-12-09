// Phase 4 mock API: placements, alumni & mentorship, integration marketplace.
import { http } from 'msw'
import { persist } from './db'
import type { Db } from './seed'
import { cgpaOf } from './seed-phase4'
import { ApiError, audit, auth, byTenant, handle, requireRole } from './handlers'
import { INTEGRATIONS, integrationFits } from '@/lib/integrations'
import type { ApplicationStatus, PlacementDrive, User } from '@/types'

const now = () => new Date().toISOString()
const semesterOf = (db: Db, learnerId: string) => { const l = db.learners.find((x) => x.id === learnerId); return db.sections.find((s) => s.id === l?.sectionId)?.semester ?? 0 }

function eligibility(db: Db, d: PlacementDrive, learnerId: string) {
  const l = db.learners.find((x) => x.id === learnerId)
  if (!l || l.status !== 'ACTIVE') return { ok: false, reason: 'Not an active learner' }
  if (!d.programIds.includes(l.programId)) return { ok: false, reason: 'Programme not eligible' }
  const cgpa = cgpaOf(db, learnerId)
  if (cgpa !== null && cgpa < d.minCgpa) return { ok: false, reason: `CGPA ${cgpa} below ${d.minCgpa}`, cgpa }
  if (semesterOf(db, learnerId) < (l.level === 'PG' ? 3 : 5) && d.kind === 'JOB') return { ok: false, reason: 'Open to final-year learners', cgpa }
  if (d.kind === 'JOB' && db.placementApplications.some((a) => a.learnerId === learnerId && a.status === 'ACCEPTED' && db.placementDrives.find((x) => x.id === a.driveId)?.kind === 'JOB')) return { ok: false, reason: 'Already placed (one-offer policy)', cgpa }
  return { ok: true, reason: cgpa === null ? 'Eligible (no CGPA banked yet)' : `Eligible · CGPA ${cgpa}`, cgpa }
}

function driveView(db: Db, d: PlacementDrive, user: User) {
  const apps = db.placementApplications.filter((a) => a.driveId === d.id)
  const mine = user.role === 'STUDENT' ? apps.find((a) => a.learnerId === user.personId) : undefined
  return {
    ...d, programNames: d.programIds.map((id) => db.programs.find((p) => p.id === id)?.code ?? id),
    counts: { applied: apps.length, shortlisted: apps.filter((a) => a.status === 'SHORTLISTED').length, offered: apps.filter((a) => a.status === 'OFFERED' || a.status === 'ACCEPTED').length },
    mine: mine ?? null,
    eligibility: user.role === 'STUDENT' && user.personId ? eligibility(db, d, user.personId) : null,
  }
}

const NEXT: Record<ApplicationStatus, ApplicationStatus[]> = {
  APPLIED: ['SHORTLISTED', 'REJECTED'], SHORTLISTED: ['OFFERED', 'REJECTED'], OFFERED: [], ACCEPTED: [], REJECTED: [], DECLINED: [],
}

export const phase4Handlers = [
  // ================= Placements =================
  http.get('/api/placements', handle(({ request }) => {
    const { db, user, tenant } = auth(request)
    if (tenant?.type === 'SCHOOL') throw new ApiError(400, 'Placements are for colleges and universities')
    requireRole(user, 'INST_ADMIN', 'FACULTY', 'STUDENT', 'GUARDIAN')
    const drives = byTenant(db.placementDrives, tenant!.id).sort((a, b) => b.date.localeCompare(a.date))
    const all = db.placementApplications.filter((a) => drives.some((d) => d.id === a.driveId))
    const offers = all.filter((a) => a.status === 'OFFERED' || a.status === 'ACCEPTED')
    const ctcs = offers.map((a) => drives.find((d) => d.id === a.driveId)!).filter((d) => d.kind === 'JOB').map((d) => d.ctc).sort((a, b) => a - b)
    const finalYear = db.learners.filter((l) => l.tenantId === tenant!.id && l.status === 'ACTIVE' && (l.level === 'UG' || l.level === 'PG') && semesterOf(db, l.id) >= (l.level === 'PG' ? 3 : 7))
    const placed = new Set(offers.map((a) => a.learnerId))
    const guardianKids = user.role === 'GUARDIAN' ? new Set(user.learnerIds ?? []) : null
    return {
      drives: drives.map((d) => driveView(db, d, user)),
      stats: {
        drives: drives.length, open: drives.filter((d) => d.status === 'OPEN').length, offers: offers.length,
        placedPct: finalYear.length ? Math.round((finalYear.filter((l) => placed.has(l.id)).length / finalYear.length) * 100) : null,
        highest: ctcs.at(-1) ?? null, median: ctcs.length ? ctcs[Math.floor(ctcs.length / 2)] : null,
      },
      children: guardianKids ? all.filter((a) => guardianKids.has(a.learnerId)).map((a) => ({ ...a, drive: drives.find((d) => d.id === a.driveId)!.company, role: drives.find((d) => d.id === a.driveId)!.role })) : undefined,
    }
  })),

  http.post('/api/placements', handle(async ({ request }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const b = (await request.json()) as Partial<PlacementDrive>
    if (!b.company?.trim() || !b.role?.trim()) throw new ApiError(400, 'Company and role are required')
    if (!b.programIds?.length) throw new ApiError(400, 'Choose at least one eligible programme')
    if (!b.date || !b.deadline || b.deadline > b.date) throw new ApiError(400, 'The application deadline must be on or before the drive date')
    const d: PlacementDrive = {
      id: `drv-${tenant!.id}-${Date.now().toString(36)}`, tenantId: tenant!.id, company: b.company.trim(), role: b.role.trim(),
      ctc: Number(b.ctc) || 0, location: b.location?.trim() || 'On campus', minCgpa: Math.min(10, Math.max(0, Number(b.minCgpa) || 0)),
      programIds: b.programIds, levels: [...new Set(b.programIds.map((id) => db.programs.find((p) => p.id === id)!.level))],
      date: b.date, deadline: b.deadline, status: 'OPEN', description: b.description?.trim() ?? '', kind: b.kind === 'INTERNSHIP' ? 'INTERNSHIP' : 'JOB',
    }
    db.placementDrives.push(d)
    audit(db, user, `Announced placement drive: ${d.company} — ${d.role}`, 'Placements')
    persist()
    return driveView(db, d, user)
  })),

  http.get('/api/placements/:id/applicants', handle<{ id: string }>(({ request, params }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN', 'FACULTY')
    const d = byTenant(db.placementDrives, tenant!.id).find((x) => x.id === params.id)
    if (!d) throw new ApiError(404, 'Drive not found')
    return db.placementApplications.filter((a) => a.driveId === d.id).map((a) => {
      const l = db.learners.find((x) => x.id === a.learnerId)!
      return { ...a, name: `${l.firstName} ${l.lastName}`, admissionNo: l.admissionNo, program: db.programs.find((p) => p.id === l.programId)?.code, cgpa: cgpaOf(db, l.id), next: NEXT[a.status] }
    }).sort((a, b) => (b.cgpa ?? 0) - (a.cgpa ?? 0))
  })),

  http.post('/api/placements/:id/apply', handle<{ id: string }>(({ request, params }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'STUDENT')
    const d = byTenant(db.placementDrives, tenant!.id).find((x) => x.id === params.id)
    if (!d) throw new ApiError(404, 'Drive not found')
    if (d.status !== 'OPEN' || d.deadline < now().slice(0, 10)) throw new ApiError(400, 'Applications for this drive are closed')
    if (db.placementApplications.some((a) => a.driveId === d.id && a.learnerId === user.personId)) throw new ApiError(409, 'You have already applied')
    const accepted = db.placementApplications.find((a) => a.learnerId === user.personId && a.status === 'ACCEPTED' && db.placementDrives.find((x) => x.id === a.driveId)?.kind === 'JOB')
    if (accepted && d.kind === 'JOB') throw new ApiError(400, 'One-offer policy: you have already accepted a job offer')
    const e = eligibility(db, d, user.personId!)
    if (!e.ok) throw new ApiError(400, `Not eligible — ${e.reason}`)
    db.placementApplications.push({ id: `app-${d.id}-${user.personId}`, driveId: d.id, learnerId: user.personId!, appliedAt: now(), status: 'APPLIED', updatedAt: now() })
    persist()
    return driveView(db, d, user)
  })),

  http.patch('/api/placements/applications/:id', handle<{ id: string }>(async ({ request, params }) => {
    const { db, user, tenant } = auth(request)
    const a = db.placementApplications.find((x) => x.id === params.id)
    const d = a && byTenant(db.placementDrives, tenant!.id).find((x) => x.id === a.driveId)
    if (!a || !d) throw new ApiError(404, 'Application not found')
    const { status } = (await request.json()) as { status: ApplicationStatus }
    if (user.role === 'STUDENT') {
      if (a.learnerId !== user.personId) throw new ApiError(403, 'Not your application')
      if (a.status !== 'OFFERED' || !['ACCEPTED', 'DECLINED'].includes(status)) throw new ApiError(400, 'You can only accept or decline an offer')
      if (status === 'ACCEPTED' && d.kind === 'JOB' && db.placementApplications.some((x) => x.learnerId === a.learnerId && x.status === 'ACCEPTED' && db.placementDrives.find((y) => y.id === x.driveId)?.kind === 'JOB')) throw new ApiError(400, 'You have already accepted another job offer')
    } else {
      requireRole(user, 'INST_ADMIN')
      if (!NEXT[a.status].includes(status)) throw new ApiError(400, `Cannot move from ${a.status} to ${status}`)
    }
    a.status = status
    a.updatedAt = now()
    audit(db, user, `Placement application ${a.id} → ${status}`, 'Placements')
    persist()
    return a
  })),

  http.patch('/api/placements/:id', handle<{ id: string }>(async ({ request, params }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const d = byTenant(db.placementDrives, tenant!.id).find((x) => x.id === params.id)
    if (!d) throw new ApiError(404, 'Drive not found')
    const { status } = (await request.json()) as { status: PlacementDrive['status'] }
    if (!['OPEN', 'CLOSED', 'COMPLETED'].includes(status)) throw new ApiError(400, 'Invalid status')
    d.status = status
    if (status === 'COMPLETED') db.placementApplications.filter((a) => a.driveId === d.id && (a.status === 'APPLIED' || a.status === 'SHORTLISTED')).forEach((a) => { a.status = 'REJECTED'; a.updatedAt = now() })
    persist()
    return driveView(db, d, user)
  })),

  // ================= Alumni & mentorship =================
  http.get('/api/alumni', handle(({ request, url }) => {
    const { db, user, tenant } = auth(request)
    const q = (url.searchParams.get('q') ?? '').toLowerCase()
    const list = byTenant(db.alumni, tenant!.id).filter((a) => !q || `${a.name} ${a.company} ${a.title} ${a.city} ${a.skills.join(' ')}`.toLowerCase().includes(q))
    const requests = byTenant(db.mentorship, tenant!.id).filter((m) => user.role === 'INST_ADMIN' || m.learnerId === user.personId).map((m) => {
      const l = db.learners.find((x) => x.id === m.learnerId)
      return { ...m, alumnusName: db.alumni.find((a) => a.id === m.alumnusId)?.name, learnerName: l ? `${l.firstName} ${l.lastName}` : '' }
    }).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    const countries = new Set(byTenant(db.alumni, tenant!.id).map((a) => a.country)).size
    return { alumni: list, requests, stats: { total: byTenant(db.alumni, tenant!.id).length, mentors: byTenant(db.alumni, tenant!.id).filter((a) => a.mentor).length, countries } }
  })),

  http.post('/api/alumni/:id/mentorship', handle<{ id: string }>(async ({ request, params }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'STUDENT')
    const a = byTenant(db.alumni, tenant!.id).find((x) => x.id === params.id)
    if (!a) throw new ApiError(404, 'Alumnus not found')
    if (!a.mentor) throw new ApiError(400, `${a.name} is not taking mentees right now`)
    const b = (await request.json()) as { topic?: string; message?: string }
    if (!b.topic?.trim() || (b.message ?? '').trim().length < 20) throw new ApiError(400, 'Pick a topic and write at least 20 characters')
    if (db.mentorship.some((m) => m.alumnusId === a.id && m.learnerId === user.personId && m.status === 'PENDING')) throw new ApiError(409, 'You already have a pending request with this mentor')
    const m = { id: `mnt-${Date.now().toString(36)}`, tenantId: tenant!.id, alumnusId: a.id, learnerId: user.personId!, topic: b.topic.trim(), message: b.message!.trim(), status: 'PENDING' as const, createdAt: now() }
    db.mentorship.push(m)
    persist()
    return m
  })),

  // Admin (alumni relations office) records the mentor's reply
  http.patch('/api/mentorship/:id', handle<{ id: string }>(async ({ request, params }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const m = byTenant(db.mentorship, tenant!.id).find((x) => x.id === params.id)
    if (!m) throw new ApiError(404, 'Request not found')
    const b = (await request.json()) as { status: 'ACCEPTED' | 'DECLINED'; reply?: string }
    if (m.status !== 'PENDING') throw new ApiError(400, 'Already answered')
    m.status = b.status === 'DECLINED' ? 'DECLINED' : 'ACCEPTED'
    m.reply = b.reply?.trim()
    persist()
    return m
  })),

  // ================= Marketplace =================
  http.get('/api/integrations', handle(({ request }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const installed = byTenant(db.integrations, tenant!.id)
    return INTEGRATIONS.filter((d) => integrationFits(d, tenant!.country, tenant!.type)).map((d) => {
      const i = installed.find((x) => x.integrationId === d.id)
      return { ...d, installed: !!i, installedAt: i?.installedAt ?? null, settings: i ? Object.fromEntries(Object.entries(i.settings).map(([k, v]) => [k, d.fields.find((f) => f.key === k)?.secret ? '••••' : v])) : {} }
    })
  })),

  http.post('/api/integrations/:id', handle<{ id: string }>(async ({ request, params }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const d = INTEGRATIONS.find((x) => x.id === params.id)
    if (!d || !integrationFits(d, tenant!.country, tenant!.type)) throw new ApiError(404, 'Integration not available for this institution')
    const settings = ((await request.json().catch(() => ({}))) as { settings?: Record<string, string> }).settings ?? {}
    const missing = d.fields.filter((f) => !settings[f.key]?.trim())
    if (missing.length) throw new ApiError(400, `Fill in: ${missing.map((f) => f.label).join(', ')}`)
    const existing = db.integrations.find((x) => x.tenantId === tenant!.id && x.integrationId === d.id)
    if (existing) existing.settings = settings
    else db.integrations.push({ tenantId: tenant!.id, integrationId: d.id, installedAt: now(), installedBy: user.name, settings })
    audit(db, user, `${existing ? 'Updated' : 'Installed'} integration ${d.name} (sandbox)`, 'Marketplace')
    persist()
    return { ok: true }
  })),

  http.delete('/api/integrations/:id', handle<{ id: string }>(({ request, params }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const i = db.integrations.findIndex((x) => x.tenantId === tenant!.id && x.integrationId === params.id)
    if (i < 0) throw new ApiError(404, 'Not installed')
    db.integrations.splice(i, 1)
    audit(db, user, `Removed integration ${params.id}`, 'Marketplace')
    persist()
    return { ok: true }
  })),
]
