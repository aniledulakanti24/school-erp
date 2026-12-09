// Timetable editing at competitor depth: drag a period to another cell (swap), and a clash / load check for a section.
import { http } from 'msw'
import { persist } from './db'
import { ApiError, audit, auth, byTenant, handle, requireRole } from './handlers'
import type { Db } from './seed'
import type { TimetableSlot } from '@/types'

const sec = (db: Db, id: string) => db.sections.find((s) => s.id === id)?.name ?? 'another class'
const teacher = (db: Db, id: string) => db.staff.find((s) => s.id === id)?.name ?? 'The teacher'

/** Why this teacher / room cannot be at day+period (ignoring the given slots, which are moving). */
function clashFor(db: Db, tenantId: string, s: Pick<TimetableSlot, 'staffId' | 'room' | 'sectionId'>, day: number, period: number, ignore: string[]): string | null {
  const others = byTenant(db.slots, tenantId).filter((x) => x.day === day && x.period === period && !ignore.includes(x.id) && x.sectionId !== s.sectionId)
  const t = others.find((x) => x.staffId === s.staffId)
  if (t) return `${teacher(db, s.staffId)} already teaches ${sec(db, t.sectionId)} then`
  const r = s.room && others.find((x) => x.room === s.room)
  if (r) return `Room ${s.room} is used by ${sec(db, r.sectionId)} then`
  return null
}

export const timetableHandlers = [
  http.post('/api/timetable/move', handle(async ({ request }) => {
    const { db, user } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const { slotId, day, period } = (await request.json()) as { slotId: string; day: number; period: number }
    const a = db.slots.find((x) => x.id === slotId && x.tenantId === user.tenantId)
    if (!a) throw new ApiError(404, 'Period not found')
    if (a.day === day && a.period === period) return { ok: true, swapped: false }
    const b = db.slots.find((x) => x.tenantId === user.tenantId && x.sectionId === a.sectionId && x.day === day && x.period === period)
    const ignore = [a.id, ...(b ? [b.id] : [])]
    const c1 = clashFor(db, user.tenantId, a, day, period, ignore)
    if (c1) throw new ApiError(409, c1)
    if (b) { const c2 = clashFor(db, user.tenantId, b, a.day, a.period, ignore); if (c2) throw new ApiError(409, `Can’t swap: ${c2}`) }
    const from = { day: a.day, period: a.period }
    a.day = day; a.period = period; a.id = `${a.sectionId}-${day}-${period}`
    if (b) { b.day = from.day; b.period = from.period; b.id = `${b.sectionId}-${from.day}-${from.period}` }
    audit(db, user, `Moved ${db.courses.find((c) => c.id === a.courseId)?.name ?? 'a period'} in ${sec(db, a.sectionId)}${b ? ' (swapped)' : ''}`, 'Timetable')
    persist()
    return { ok: true, swapped: !!b }
  })),

  /** Issues in one section’s week: teacher or room double-booked, a subject more than twice a day, a teacher with too many periods in a day. */
  http.get('/api/timetable/conflicts', handle(({ request, url }) => {
    const { db, user } = auth(request)
    requireRole(user, 'INST_ADMIN', 'FACULTY')
    const sectionId = url.searchParams.get('sectionId') ?? ''
    const mine = byTenant(db.slots, user.tenantId).filter((s) => s.sectionId === sectionId)
    const all = byTenant(db.slots, user.tenantId)
    const issues: { slotId: string; kind: 'clash' | 'room' | 'repeat' | 'load'; message: string }[] = []
    for (const s of mine) {
      const t = all.find((x) => x.id !== s.id && x.staffId === s.staffId && x.day === s.day && x.period === s.period)
      if (t) issues.push({ slotId: s.id, kind: 'clash', message: `${teacher(db, s.staffId)} is also in ${sec(db, t.sectionId)}` })
      const r = s.room && all.find((x) => x.id !== s.id && x.room === s.room && x.day === s.day && x.period === s.period && x.sectionId !== s.sectionId)
      if (r) issues.push({ slotId: s.id, kind: 'room', message: `Room ${s.room} double-booked with ${sec(db, r.sectionId)}` })
      const sameDay = mine.filter((x) => x.day === s.day && x.courseId === s.courseId)
      if (sameDay.length > 2 && sameDay[2].id === s.id) issues.push({ slotId: s.id, kind: 'repeat', message: `${db.courses.find((c) => c.id === s.courseId)?.name} ${sameDay.length} times this day` })
      const teacherDay = all.filter((x) => x.staffId === s.staffId && x.day === s.day).length
      if (teacherDay > 7) issues.push({ slotId: s.id, kind: 'load', message: `${teacher(db, s.staffId)} has ${teacherDay} periods this day` })
    }
    return { issues }
  })),
]
