// Notification feed for the bell: what needs each person's attention, built from live data for their role.
import { http } from 'msw'
import { auth, byTenant, handle } from './handlers'
import { canSeeAnnouncement, invoiceView } from './handlers-phase2'
import { subjectDrops } from './mastery'
import { reviewFor } from './handlers-mastery'

export type Category = 'attendance' | 'fees' | 'academic' | 'messages' | 'admin'
type Note = { id: string; category: Category; title: string; body: string; at: string; to: string; urgent?: boolean }

const localDay = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

export const notifyHandlers = [
  http.get('/api/notifications', handle(({ request }) => {
    const { db, user, tenant } = auth(request)
    if (!tenant) return { items: [] }
    const t = tenant.id
    const today = localDay()
    const nowIso = new Date().toISOString()
    const items: Note[] = []

    // everyone: unread notices and messages
    byTenant(db.announcements, t).filter((a) => canSeeAnnouncement(db, user, a) && !a.readBy.includes(user.id)).slice(0, 6)
      .forEach((a) => items.push({ id: `ann-${a.id}`, category: 'messages', title: a.title, body: a.body.slice(0, 120), at: a.createdAt, to: '/communication' }))
    byTenant(db.threads, t).filter((th) => th.participantIds.includes(user.id)).forEach((th) => {
      const unread = th.messages.filter((m) => m.authorId !== user.id && m.at > (th.readBy[user.id] ?? ''))
      const last = unread.at(-1)
      if (last) items.push({ id: `msg-${th.id}-${last.id}`, category: 'messages', title: `${db.users.find((u) => u.id === last.authorId)?.name ?? 'Someone'} · ${th.subject}`, body: last.body.slice(0, 120), at: last.at, to: '/communication?tab=messages' })
    })

    if (user.role === 'INST_ADMIN') {
      const pendingLeave = byTenant(db.leaveRequests, t).filter((r) => r.status === 'PENDING')
      if (pendingLeave.length) items.push({ id: `leave-${pendingLeave.map((r) => r.id).join('').length}-${pendingLeave.length}`, category: 'admin', title: `${pendingLeave.length} leave request${pendingLeave.length === 1 ? '' : 's'} to approve`, body: pendingLeave.slice(0, 3).map((r) => db.staff.find((s) => s.id === r.staffId)?.name).join(', '), at: pendingLeave.map((r) => r.appliedAt).sort().at(-1)!, to: '/approvals' })
      const unmarked = byTenant(db.sections, t).filter((s) => db.learners.some((l) => l.sectionId === s.id && l.status === 'ACTIVE' && l.level !== 'PHD') && !db.attendance.some((a) => a.id === `${s.id}|${today}`))
      if (unmarked.length && new Date().getHours() >= 10 && tenant.weekDays.includes(((new Date().getDay() + 6) % 7) + 1)) items.push({ id: `unmarked-${today}-${unmarked.length}`, category: 'attendance', title: `${unmarked.length} register${unmarked.length === 1 ? '' : 's'} not marked after 10 am`, body: unmarked.slice(0, 5).map((s) => s.name).join(', '), at: `${today}T10:00:00`, to: '/attendance', urgent: true })
      const paidToday = byTenant(db.invoices, t).flatMap((i) => i.payments).filter((p) => localDay(new Date(p.at)) === today)
      if (paidToday.length) items.push({ id: `paid-${today}-${paidToday.length}`, category: 'fees', title: `${paidToday.length} fee payment${paidToday.length === 1 ? '' : 's'} received today`, body: `${tenant.currency} ${paidToday.reduce((a, p) => a + p.amount, 0).toLocaleString('en-IN')} collected so far`, at: paidToday.map((p) => p.at).sort().at(-1)!, to: '/fees/daybook' })
      const fresh = byTenant(db.applications, t).filter((a) => a.createdAt >= new Date(Date.now() - 3 * 86400_000).toISOString())
      if (fresh.length) items.push({ id: `apps-${fresh.length}-${fresh.at(-1)!.id}`, category: 'admin', title: `${fresh.length} new admission enquir${fresh.length === 1 ? 'y' : 'ies'}`, body: fresh.slice(0, 3).map((a) => a.applicantName).join(', '), at: fresh.map((a) => a.createdAt).sort().at(-1)!, to: '/admissions' })
      const gp = byTenant(db.gatePasses, t).filter((g) => g.status === 'REQUESTED')
      if (gp.length) items.push({ id: `gp-${gp.map((g) => g.id).join('').length}`, category: 'admin', title: `${gp.length} early-leave request${gp.length === 1 ? '' : 's'} at the gate`, body: 'A parent is waiting to collect a child', at: gp.map((g) => g.requestedAt).sort().at(-1)!, to: '/front-office', urgent: true })
      const overdueLoans = byTenant(db.loans, t).filter((l) => !l.returnedOn && l.dueOn < today)
      if (overdueLoans.length > 5) items.push({ id: `lib-${today}`, category: 'academic', title: `${overdueLoans.length} library books overdue`, body: 'Send reminders from the Library page', at: `${today}T08:00:00`, to: '/library' })
    }

    if (user.role === 'FACULTY') {
      const mine = byTenant(db.sections, t).filter((s) => s.classTeacherId === user.personId)
      mine.filter((s) => !db.attendance.some((a) => a.id === `${s.id}|${today}`)).forEach((s) => items.push({ id: `reg-${s.id}-${today}`, category: 'attendance', title: `Mark today’s register for ${s.name}`, body: 'Parents of absent learners are alerted when you save', at: `${today}T08:30:00`, to: `/attendance?section=${s.id}`, urgent: new Date().getHours() >= 10 }))
      for (const s of mine) {
        const flagged = db.learners.filter((l) => l.sectionId === s.id && l.status === 'ACTIVE').map((l) => ({ l, d: subjectDrops(db, l) })).filter((x) => x.d.length)
        if (flagged.length) items.push({ id: `drops-${s.id}-${flagged.length}`, category: 'academic', title: `${flagged.length} learner${flagged.length === 1 ? '' : 's'} in ${s.name} dropped 10+ points in a subject`, body: flagged.slice(0, 4).map((x) => `${x.l.firstName} (${x.d[0].subject})`).join(', '), at: new Date().toISOString(), to: '/growth/class' })
      }
      byTenant(db.substitutions, t).filter((x) => x.substituteId === user.personId && x.date >= today).slice(0, 4).forEach((x) => items.push({ id: `sub-${x.id}`, category: 'academic', title: `Cover period ${x.period} · ${db.sections.find((s) => s.id === x.sectionId)?.name ?? ''}`, body: `${db.courses.find((c) => c.id === x.courseId)?.name ?? ''} on ${x.date} for ${db.staff.find((s) => s.id === x.absentStaffId)?.name ?? 'a colleague'}`, at: `${x.date}T07:30:00`, to: '/substitutions' }))
      byTenant(db.leaveRequests, t).filter((r) => r.staffId === user.personId && r.status !== 'PENDING' && r.decidedAt).slice(-2).forEach((r) => items.push({ id: `leaved-${r.id}`, category: 'admin', title: `Leave ${r.status.toLowerCase()}`, body: `${r.from} to ${r.to}`, at: r.decidedAt!, to: '/hr' }))
    }

    if (user.role === 'GUARDIAN' || user.role === 'STUDENT') {
      const kids = db.learners.filter((l) => (user.role === 'STUDENT' ? l.id === user.personId : user.learnerIds?.includes(l.id)))
      for (const k of kids) {
        const who = user.role === 'GUARDIAN' ? `${k.firstName}: ` : ''
        const sheet = db.attendance.find((a) => a.id === `${k.sectionId}|${today}`)
        if (sheet?.marks[k.id] === 'A' && user.role === 'GUARDIAN') items.push({ id: `abs-${k.id}-${today}`, category: 'attendance', title: `${k.firstName} was marked absent today`, body: 'If this is unexpected, please call the school office', at: sheet.markedAt, to: `/learners/${k.id}`, urgent: true })
        if (sheet?.marks[k.id] === 'L' && user.role === 'GUARDIAN') items.push({ id: `late-${k.id}-${today}`, category: 'attendance', title: `${k.firstName} arrived late today`, body: 'Marked late in the morning register', at: sheet.markedAt, to: `/learners/${k.id}` })
        db.invoices.filter((i) => i.learnerId === k.id).map((i) => invoiceView(db, i)).filter((i) => i.balance > 0 && i.dueDate <= localDay(new Date(Date.now() + 7 * 86400_000)))
          .forEach((i) => items.push({ id: `fee-${i.id}-${i.status}`, category: 'fees', title: `${who}${i.status === 'OVERDUE' ? 'Fee overdue' : 'Fee due soon'} · ${i.title}`, body: `${tenant.currency} ${i.balance.toLocaleString('en-IN')} ${i.status === 'OVERDUE' ? 'was' : 'is'} due on ${i.dueDate}`, at: i.status === 'OVERDUE' ? nowIso : `${i.dueDate}T00:00:00`, to: '/fees', urgent: i.status === 'OVERDUE' }))
        const hw = db.homework.filter((h) => h.sectionId === k.sectionId && h.date >= localDay(new Date(Date.now() - 86400_000)))
        if (hw.length) {
          const subjects = [...new Set(hw.map((h) => db.courses.find((c) => c.id === h.courseId)?.name ?? ''))]
          const unsigned = user.role === 'GUARDIAN' ? hw.filter((h) => !h.acks.some((a) => a.learnerId === k.id)).length : 0
          items.push({ id: `hw-${k.id}-${hw.map((h) => h.id).sort().join('|').length}-${hw.length}`, category: 'academic', title: `${who}${hw.length} new homework`, body: `${subjects.join(', ')}${unsigned ? ` · ${unsigned} to sign in the diary` : ''}`, at: `${hw.map((h) => h.date).sort().at(-1)}T15:00:00`, to: '/diary' })
        }
        if (reviewFor(db, k).visible) for (const d of subjectDrops(db, k)) items.push({ id: `drop-${k.id}-${d.subject}-${d.test}`, category: 'academic', title: `${who}${d.subject} dropped ${Math.round(d.from - d.to)} points`, body: `${Math.round(d.from)}% → ${Math.round(d.to)}% in ${d.test}. See which topics need work on the Growth page.`, at: new Date().toISOString(), to: '/growth' })
        for (const p of db.practice.filter((x) => x.learnerId === k.id && !x.doneAt)) items.push({ id: `prac-${p.id}`, category: 'academic', title: `${who}Practice set: ${p.topicName}`, body: `5 questions from ${p.createdBy}. It takes about 10 minutes.`, at: p.createdAt, to: '/growth' })
        db.dailyLogs.filter((d) => d.learnerId === k.id && d.date === today && user.role === 'GUARDIAN').forEach((d) => items.push({ id: `daily-${d.id}`, category: 'academic', title: `${k.firstName}’s daily report is ready`, body: d.highlight || 'See meals, nap and mood', at: d.updatedAt, to: '/daily' }))
        byTenant(db.assessments, t).filter((a) => a.status === 'PUBLISHED' && a.startDate >= localDay(new Date(Date.now() - 21 * 86400_000))).forEach((a) => items.push({ id: `res-${a.id}-${k.id}`, category: 'academic', title: `${who}Results published · ${a.name}`, body: 'See marks and the report card', at: `${a.startDate}T12:00:00`, to: '/results' }))
      }
    }

    items.sort((a, b) => Number(!!b.urgent) - Number(!!a.urgent) || b.at.localeCompare(a.at))
    return { items: items.slice(0, 40) }
  })),
]
