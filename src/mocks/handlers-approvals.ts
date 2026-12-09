// Approvals inbox: every pending decision across modules, for the institution admin.
import { http } from 'msw'
import { auth, byTenant, handle, requireRole } from './handlers'

type Item = { id: string; module: string; title: string; detail: string; at: string; to: string }

export const approvalHandlers = [
  http.get('/api/approvals', handle(({ request }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const t = tenant!.id
    const staffName = (id: string) => db.staff.find((s) => s.id === id)?.name ?? 'Staff'
    const learnerName = (id: string) => { const l = db.learners.find((x) => x.id === id); return l ? `${l.firstName} ${l.lastName}` : 'Learner' }
    const items: Item[] = []
    byTenant(db.leaveRequests, t).filter((r) => r.status === 'PENDING').forEach((r) => items.push({ id: r.id, module: 'Leave', title: `${staffName(r.staffId)} · ${r.days} day(s) ${r.type.toLowerCase().replace('_', ' ')} leave`, detail: `${r.from} → ${r.to} · ${r.reason}`, at: r.appliedAt, to: '/hr' }))
    const scored = byTenant(db.applications, t).filter((a) => typeof a.score === 'number' && (a.stage === 'DOCS_VERIFIED' || a.stage === 'ASSESSMENT'))
    Object.entries(scored.reduce<Record<string, number>>((acc, a) => ({ ...acc, [a.programId]: (acc[a.programId] ?? 0) + 1 }), {})).forEach(([pid, n]) => {
      const p = db.programs.find((x) => x.id === pid)
      items.push({ id: `merit-${pid}`, module: 'Admissions', title: `${n} assessed applicant(s) awaiting seat allotment · ${p?.name ?? ''}`, detail: 'Run the next allotment round from the merit list', at: new Date().toISOString(), to: `/admissions/merit?program=${pid}` })
    })
    byTenant(db.applications, t).filter((a) => !scored.includes(a) && (a.stage === 'APPLIED' || a.stage === 'DOCS_VERIFIED' || a.stage === 'ASSESSMENT')).forEach((a) => items.push({ id: a.id, module: 'Admissions', title: `${a.applicantName} · ${db.programs.find((p) => p.id === a.programId)?.name ?? ''}`, detail: `Application ${a.number} is at “${a.stage.replace('_', ' ').toLowerCase()}” and needs a decision`, at: a.createdAt, to: '/admissions' }))
    const drives = byTenant(db.placementDrives, t)
    drives.filter((d) => d.status === 'OPEN').forEach((d) => {
      const n = db.placementApplications.filter((a) => a.driveId === d.id && a.status === 'APPLIED').length
      if (n) items.push({ id: d.id, module: 'Placements', title: `${n} application(s) to shortlist · ${d.company}`, detail: `${d.role} · apply by ${d.deadline}`, at: `${d.deadline}T00:00:00Z`, to: '/placements' })
    })
    byTenant(db.mentorship, t).filter((m) => m.status === 'PENDING').forEach((m) => items.push({ id: m.id, module: 'Alumni', title: `${learnerName(m.learnerId)} asks ${db.alumni.find((a) => a.id === m.alumnusId)?.name ?? 'a mentor'} for mentoring`, detail: m.topic, at: m.createdAt, to: '/alumni' }))
    db.phd.filter((p) => p.tenantId === t).forEach((p) => p.reports.filter((r) => r.status === 'SUBMITTED').forEach((r) => items.push({ id: r.id, module: 'Research', title: `${learnerName(p.learnerId)} · progress report ${r.period}`, detail: 'Waiting for the supervisor’s review', at: r.submittedAt, to: '/research' })))
    db.phd.filter((p) => p.tenantId === t && p.examiners.some((e) => e.status === 'INVITED')).forEach((p) => items.push({ id: `ex-${p.learnerId}`, module: 'Research', title: `${learnerName(p.learnerId)} · examiner report pending`, detail: p.examiners.filter((e) => e.status === 'INVITED').map((e) => e.name).join(', '), at: p.thesis?.submittedAt ?? '', to: '/research' }))
    byTenant(db.printOrders, t).filter((o) => o.status === 'PLACED').forEach((o) => items.push({ id: o.id, module: 'ID cards', title: `Card order ${o.number} awaiting payment`, detail: `${o.quantity} card(s)`, at: o.createdAt, to: '/idcards' }))
    items.sort((a, b) => b.at.localeCompare(a.at))
    return { items, counts: items.reduce<Record<string, number>>((acc, x) => ({ ...acc, [x.module]: (acc[x.module] ?? 0) + 1 }), {}) }
  })),
]
