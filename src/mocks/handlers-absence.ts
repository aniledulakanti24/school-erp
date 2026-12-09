// Parents tell the class teacher in advance that a child will be away; the register pre-marks them as excused.
import { http } from 'msw'
import { persist } from './db'
import { ApiError, audit, auth, handle, requireRole } from './handlers'
import type { Db } from './seed'

export interface AbsenceNote { id: string; tenantId: string; learnerId: string; from: string; to: string; reason: string; by: string; at: string }
const notes = (db: Db) => ((db as Db & { absenceNotes?: AbsenceNote[] }).absenceNotes ??= [])
const day = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

export const absenceHandlers = [
  http.get('/api/absence-notes', handle(({ request, url }) => {
    const { db, user } = auth(request)
    const sectionId = url.searchParams.get('sectionId')
    const all = notes(db).filter((n) => n.tenantId === user.tenantId && n.to >= day(new Date(Date.now() - 7 * 86400_000)))
    const name = (id: string) => { const l = db.learners.find((x) => x.id === id); return l ? `${l.firstName} ${l.lastName}` : '' }
    let list = all
    if (user.role === 'GUARDIAN') list = all.filter((n) => user.learnerIds?.includes(n.learnerId))
    else if (user.role === 'STUDENT') list = all.filter((n) => n.learnerId === user.personId)
    else {
      requireRole(user, 'INST_ADMIN', 'FACULTY')
      const mine = new Set(db.sections.filter((s) => s.tenantId === user.tenantId && (user.role === 'INST_ADMIN' || s.classTeacherId === user.personId || db.slots.some((x) => x.sectionId === s.id && x.staffId === user.personId))).map((s) => s.id))
      list = all.filter((n) => { const l = db.learners.find((x) => x.id === n.learnerId); return !!l && mine.has(l.sectionId) && (!sectionId || l.sectionId === sectionId) })
    }
    return list.sort((a, b) => a.from.localeCompare(b.from)).map((n) => ({ ...n, learnerName: name(n.learnerId), section: db.sections.find((s) => s.id === db.learners.find((l) => l.id === n.learnerId)?.sectionId)?.name ?? '' }))
  })),

  http.post('/api/absence-notes', handle(async ({ request }) => {
    const { db, user } = auth(request)
    requireRole(user, 'GUARDIAN')
    const b = (await request.json()) as { learnerId: string; from: string; to: string; reason: string }
    if (!user.learnerIds?.includes(b.learnerId)) throw new ApiError(403, 'Not your child')
    if (!b.from || !b.to || b.to < b.from) throw new ApiError(400, 'Choose valid dates')
    if (b.to < day()) throw new ApiError(400, 'The dates are in the past')
    if (!b.reason?.trim()) throw new ApiError(400, 'Give a short reason')
    const n: AbsenceNote = { id: `abn-${Date.now().toString(36)}`, tenantId: user.tenantId, learnerId: b.learnerId, from: b.from, to: b.to, reason: b.reason.trim().slice(0, 200), by: user.name, at: new Date().toISOString() }
    notes(db).push(n)
    audit(db, user, `Absence note for ${db.learners.find((l) => l.id === b.learnerId)?.firstName} (${b.from} to ${b.to})`, 'Attendance')
    persist()
    return n
  })),
]
