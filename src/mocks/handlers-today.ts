// Principal's "today at school": class-wise attendance, staff away and cover, money in today, birthdays, what's coming up.
import { http } from 'msw'
import { auth, byTenant, handle, requireRole } from './handlers'

const localDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

export const todayHandlers = [
  http.get('/api/dashboard/today', handle(({ request }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const now = new Date(); const today = localDay(now); const md = today.slice(5)
    const week = new Date(now); week.setDate(week.getDate() + 7); const until = localDay(week)
    const sections = byTenant(db.sections, tenant!.id).filter((s) => db.learners.some((l) => l.sectionId === s.id && l.status === 'ACTIVE'))
      .sort((a, b) => { const r = (n: string) => (/^LKG/i.test(n) ? -2 : /^UKG/i.test(n) ? -1 : 0); return r(a.name) - r(b.name) || a.name.localeCompare(b.name, undefined, { numeric: true }) })
    const classes = sections.map((s) => {
      const sheet = db.attendance.find((a) => a.id === `${s.id}|${today}`)
      const strength = db.learners.filter((l) => l.sectionId === s.id && l.status === 'ACTIVE').length
      const present = sheet ? Object.values(sheet.marks).filter((m) => m !== 'A').length : null // late and excused count as present, the same rule as the attendance %
      return { id: s.id, name: s.name, strength, present, pct: present === null ? null : Math.round((present / Math.max(1, strength)) * 100), teacher: db.staff.find((x) => x.id === s.classTeacherId)?.name ?? '' }
    })
    const marked = classes.filter((c) => c.present !== null)
    const away = byTenant(db.leaveRequests, tenant!.id).filter((r) => r.status === 'APPROVED' && r.from <= today && r.to >= today)
    const covers = byTenant(db.substitutions, tenant!.id).filter((s) => s.date === today)
    const collected = byTenant(db.invoices, tenant!.id).reduce((a, i) => a + i.payments.filter((p) => localDay(new Date(p.at)) === today).reduce((s, p) => s + p.amount, 0), 0)
    const visitors = (db.visitors ?? []).filter((v) => v.tenantId === tenant!.id && localDay(new Date(v.inAt)) === today)
    const birthdays = [
      ...byTenant(db.learners, tenant!.id).filter((l) => l.status === 'ACTIVE' && l.dob.slice(5) === md).map((l) => ({ name: `${l.firstName} ${l.lastName}`, who: db.sections.find((s) => s.id === l.sectionId)?.name ?? '' })),
      ...byTenant(db.staff, tenant!.id).filter((s) => (s as { dob?: string }).dob?.slice(5) === md).map((s) => ({ name: s.name, who: s.designation })),
    ]
    const upcoming = byTenant(db.events, tenant!.id).filter((e) => e.date >= today && e.date <= until).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 6).map((e) => ({ id: e.id, title: e.title, date: e.date, kind: e.kind }))
    return {
      date: today,
      attendance: { marked: marked.length, total: classes.length, present: marked.reduce((a, c) => a + (c.present ?? 0), 0), strength: marked.reduce((a, c) => a + c.strength, 0), classes },
      staff: { total: byTenant(db.staff, tenant!.id).length, away: away.map((r) => ({ name: db.staff.find((s) => s.id === r.staffId)?.name ?? '', type: r.type, to: r.to })), covers: covers.length, uncovered: covers.filter((c) => !c.substituteId).length },
      collected, visitors: visitors.length, birthdays: birthdays.slice(0, 8), birthdayCount: birthdays.length, upcoming,
    }
  })),
]
