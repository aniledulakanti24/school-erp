// Bulk actions on selected learners / staff: message, move section, change status.
import { http } from 'msw'
import { persist } from './db'
import { ApiError, audit, auth, handle, requireRole } from './handlers'
import type { MessageDelivery } from '@/types'

type Channel = MessageDelivery['channel']

export const bulkHandlers = [
  /** Sends one message to the first guardian of each selected learner (or to selected staff). Delivery is simulated and logged. */
  http.post('/api/bulk/message', handle(async ({ request }) => {
    const { db, user } = auth(request)
    requireRole(user, 'INST_ADMIN', 'FACULTY')
    const b = (await request.json()) as { learnerIds?: string[]; staffIds?: string[]; subject: string; body: string; channels: Channel[] }
    if (!b.body?.trim()) throw new ApiError(400, 'Write a message first')
    const channels = (b.channels ?? []).filter((c) => ['SMS', 'WHATSAPP', 'EMAIL'].includes(c))
    if (!channels.length) throw new ApiError(400, 'Choose at least one channel')
    if (user.role === 'FACULTY' && b.staffIds?.length) throw new ApiError(403, 'Teachers can message parents only')
    const at = new Date().toISOString()
    const batch = `bulk-${Date.now().toString(36)}`
    const targets: { name: string; phone: string; email: string }[] = []
    let noContact = 0
    for (const id of b.learnerIds ?? []) {
      const l = db.learners.find((x) => x.id === id && x.tenantId === user.tenantId)
      const g = l?.guardians[0]
      if (!l) continue
      if (!g) { noContact++; continue }
      targets.push({ name: `${g.name} (parent of ${l.firstName})`, phone: g.phone, email: g.email })
    }
    for (const id of b.staffIds ?? []) {
      const s = db.staff.find((x) => x.id === id && x.tenantId === user.tenantId)
      if (s) targets.push({ name: s.name, phone: s.phone, email: s.email })
    }
    if (!targets.length) throw new ApiError(400, 'None of the selected people have contact details')
    let sent = 0
    targets.forEach((t, i) => channels.forEach((c) => {
      const to = c === 'EMAIL' ? t.email : t.phone
      if (!to) return
      db.deliveries.push({ id: `${batch}-${i}-${c}`, tenantId: user.tenantId, announcementId: batch, recipient: t.name, to, channel: c, template: b.subject?.trim() || b.body.trim().slice(0, 60), status: 'DELIVERED', at, attempts: 1 })
      sent++
    }))
    audit(db, user, `Sent “${b.subject?.trim() || b.body.trim().slice(0, 40)}” to ${targets.length} recipient(s) by ${channels.join(', ').toLowerCase()}`, 'Communication')
    persist()
    return { recipients: targets.length, messages: sent, noContact }
  })),

  http.post('/api/bulk/learners/move', handle(async ({ request }) => {
    const { db, user } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const { learnerIds, sectionId } = (await request.json()) as { learnerIds: string[]; sectionId: string }
    const s = db.sections.find((x) => x.id === sectionId && x.tenantId === user.tenantId)
    if (!s) throw new ApiError(400, 'Choose a section')
    const p = db.programs.find((x) => x.id === s.programId)!
    let moved = 0
    for (const id of learnerIds) {
      const l = db.learners.find((x) => x.id === id && x.tenantId === user.tenantId)
      if (!l || l.sectionId === s.id) continue
      l.sectionId = s.id; l.programId = p.id; l.level = p.level
      l.rollNo = db.learners.filter((x) => x.sectionId === s.id).length
      moved++
    }
    audit(db, user, `Moved ${moved} learner(s) to ${s.name}`, 'Learner')
    persist()
    return { moved, section: s.name }
  })),

  http.post('/api/bulk/learners/status', handle(async ({ request }) => {
    const { db, user } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const { learnerIds, status } = (await request.json()) as { learnerIds: string[]; status: 'ACTIVE' | 'ON_LEAVE' | 'WITHDRAWN' }
    if (!['ACTIVE', 'ON_LEAVE', 'WITHDRAWN'].includes(status)) throw new ApiError(400, 'Unknown status')
    let n = 0
    for (const id of learnerIds) { const l = db.learners.find((x) => x.id === id && x.tenantId === user.tenantId); if (l) { l.status = status; n++ } }
    audit(db, user, `Set ${n} learner(s) to ${status.toLowerCase().replace('_', ' ')}`, 'Learner')
    persist()
    return { updated: n }
  })),
]
