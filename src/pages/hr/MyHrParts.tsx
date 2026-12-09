// Building blocks of the staff member's own HR hub (My HR): hero, quick stats, attendance calendar, profile, holidays, pay trend.
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Award, BadgeCheck, CalendarPlus, Clock, HeartPulse, Landmark, LogIn, LogOut, Mail, Pencil, Phone, ReceiptText, ShieldCheck, UserCheck } from 'lucide-react'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/queries'
import { useFormat } from '@/lib/session'
import { cn } from '@/lib/utils'
import { APPRAISAL_LABEL, BLOOD_GROUPS, STAFF_ATT_LABEL, type StaffAttendance, type StaffAttStatus } from '@/lib/peopleTypes'
import type { HrMe } from '@/lib/hrMe'
import { Avatar, Button, Card, Dialog, Field, Input, Select, useToast } from '@/components/ui'
import { CountUp, Ring, stagger } from '@/components/motion'


const tenure = (joined: string, now: Date) => {
  const j = new Date(`${joined}T12:00:00`)
  let m = (now.getFullYear() - j.getFullYear()) * 12 + now.getMonth() - j.getMonth()
  if (now.getDate() < j.getDate()) m--
  const y = Math.floor(Math.max(0, m) / 12); const mo = Math.max(0, m) % 12
  return y ? `${y} yr${y > 1 ? 's' : ''}${mo ? ` ${mo} mo` : ''}` : `${mo} month${mo === 1 ? '' : 's'}`
}
const greet = (h: number) => (h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening')

/** Gradient hero: who you are, how long you’ve been here, today’s punch and one-tap actions. */
export function HrHero({ me, onApply, onLatestSlip }: { me: HrMe; onApply: () => void; onLatestSlip?: () => void }) {
  const qc = useQueryClient()
  const toast = useToast()
  const [now] = useState(() => new Date())
  const day = useQuery({ queryKey: ['staff-att', 'today'], queryFn: () => api.get<{ self: { today: StaffAttendance | null } | null }>('/hr/attendance'), staleTime: 60_000 })
  const punch = useMutation({ mutationFn: () => api.post<{ action: 'in' | 'out'; at: string; late?: boolean }>('/hr/attendance/check'), onSuccess: (r) => { toast(r.action === 'in' ? `Punched in at ${r.at}${r.late ? ' — marked late' : ''}` : `Punched out at ${r.at}`); void qc.invalidateQueries({ queryKey: ['staff-att'] }); void qc.invalidateQueries({ queryKey: ['hr-me'] }) }, onError: (e) => toast(errorMessage(e), 'error') })
  const p = me.profile
  const t = day.data?.self?.today
  const first = p.name.split(' ')[0]
  const birthday = me.personal.dob?.slice(5) === `${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
  const actions = [
    { icon: <CalendarPlus />, label: 'Apply leave', onClick: onApply },
    { icon: <ReceiptText />, label: 'Latest payslip', onClick: onLatestSlip, disabled: !onLatestSlip },
    { icon: <UserCheck />, label: 'My attendance', to: '/hr/attendance' },
    { icon: <Award />, label: 'My appraisal', to: '/hr/appraisals' },
  ]
  return (
    <div className="anim-rise relative mb-5 overflow-hidden rounded-3xl bg-gradient-to-br from-brand via-indigo-500 to-violet-400 p-5 text-white shadow-sm sm:p-6">
      <svg aria-hidden className="pointer-events-none absolute -end-10 -top-10 size-64 opacity-15" viewBox="0 0 200 200"><circle cx="100" cy="100" r="90" fill="none" stroke="white" strokeWidth="18" /><circle cx="100" cy="100" r="45" fill="white" /></svg>
      <div className="relative flex flex-wrap items-center gap-4">
        <Avatar name={p.name} className="size-16 text-lg ring-4 ring-white/30" />
        <div className="min-w-0 flex-1">
          <p className="text-sm text-white/80">{birthday ? '🎂 Happy birthday' : greet(now.getHours())}, {first}!</p>
          <h2 className="text-xl font-semibold sm:text-2xl">{p.name}</h2>
          <p className="text-sm text-white/85">{p.designation} · {p.department}</p>
          <div className="mt-2 flex flex-wrap gap-1.5 text-[11px] font-medium">
            <span className="rounded-full bg-white/20 px-2.5 py-0.5">🪪 {p.employeeNo}</span>
            <span className="rounded-full bg-white/20 px-2.5 py-0.5">🏅 {tenure(p.joinedOn, now)} with us</span>
            {p.classTeacherOf.length > 0 && <span className="rounded-full bg-white/20 px-2.5 py-0.5">🏫 Class teacher · {p.classTeacherOf.join(', ')}</span>}
            {p.reportsTo && <span className="rounded-full bg-white/20 px-2.5 py-0.5">👤 Reports to {p.reportsTo.name}</span>}
          </div>
        </div>
        <div className="w-full rounded-2xl bg-white/15 p-3 backdrop-blur-sm sm:w-auto sm:min-w-56">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-white/70">Today</p>
          {!day.data ? <p className="mt-1 text-sm">…</p> : t?.out ? <p className="mt-1 text-sm font-medium">✅ In {t.in} · out {t.out}</p> : (
            <div className="mt-1 flex items-center gap-3">
              <p className="flex-1 text-sm font-medium">{t?.in ? <>🟢 In since {t.in}</> : <>Not punched in yet</>}</p>
              <button onClick={() => punch.mutate()} disabled={punch.isPending} className="flex h-8 cursor-pointer items-center gap-1.5 rounded-full bg-white px-3 text-xs font-semibold text-brand shadow-sm hover:bg-white/90 disabled:opacity-60">{t?.in ? <><LogOut className="size-3.5" />Punch out</> : <><LogIn className="size-3.5" />Punch in</>}</button>
            </div>
          )}
          {me.attendance.streak > 1 && <p className="mt-1 text-[11px] text-white/80">🔥 {me.attendance.streak}-day on-time streak</p>}
        </div>
      </div>
      <div className="relative mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {actions.map((a) => {
          const cls = 'flex h-10 items-center justify-center gap-2 rounded-xl bg-white/15 text-sm font-medium transition hover:bg-white/25 [&_svg]:size-4 disabled:opacity-50'
          return a.to ? <Link key={a.label} to={a.to} className={cls}>{a.icon}{a.label}</Link> : <button key={a.label} onClick={a.onClick} disabled={a.disabled} className={cn(cls, 'cursor-pointer')}>{a.icon}{a.label}</button>
        })}
      </div>
    </div>
  )
}

/** Four quick numbers: attendance, leave left, last net pay, appraisal. */
export function HrKpis({ me, leaveLeft, leaveTotal }: { me: HrMe; leaveLeft: number; leaveTotal: number }) {
  const f = useFormat()
  const a = me.attendance.summary
  const last = me.pay.trend.at(-1)
  const ap = me.appraisal
  const tiles = [
    { e: '📅', label: 'Attendance this month', value: a.pct === null ? '—' : <><CountUp value={a.pct} />%</>, hint: `${a.present + a.late} days in · ${a.late} late${a.lop ? ` · ${a.lop} LOP` : ''}`, ring: a.pct ?? 0, tone: (a.pct ?? 100) >= 90 ? 'var(--success)' : 'var(--warning)' },
    { e: '🌴', label: 'Leave left this year', value: <><CountUp value={leaveLeft} /><span className="text-sm font-normal text-muted-foreground"> / {leaveTotal}</span></>, hint: me.nextLeave ? `Next: ${f.date(me.nextLeave.from, { day: 'numeric', month: 'short' })} (${me.nextLeave.days}d)` : 'No leave planned', ring: leaveTotal ? (leaveLeft / leaveTotal) * 100 : 0, tone: 'var(--brand)' },
    { e: '💰', label: last ? `Net pay · ${f.date(`${last.month}-15`, { month: 'short' })}` : 'Net pay', value: last ? f.money(last.net) : '—', hint: `${f.money(me.pay.ytdNet)} paid this year`, ring: null, tone: '' },
    { e: '⭐', label: `Appraisal ${ap?.cycle ?? ''}`, value: ap?.final ? <>{ap.final}<span className="text-sm font-normal text-muted-foreground"> / 5</span></> : ap ? APPRAISAL_LABEL[ap.status] : '—', hint: ap && !ap.final ? `${ap.selfRated}/${ap.goals} goals self-rated` : ap?.final ? 'Completed' : '', ring: ap?.final ? (ap.final / 5) * 100 : ap ? (ap.selfRated / ap.goals) * 100 : null, tone: 'var(--warning)' },
  ]
  return (
    <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
      {tiles.map((x, i) => (
        <Card key={x.label} className="anim-rise lift flex items-center gap-3 p-4" style={stagger(i)}>
          {x.ring !== null ? <Ring pct={x.ring} size={46} color={x.tone}><span className="text-base">{x.e}</span></Ring> : <span className="grid size-[46px] shrink-0 place-items-center rounded-full bg-success/12 text-lg">{x.e}</span>}
          <div className="min-w-0"><p className="truncate text-xs text-muted-foreground">{x.label}</p><p className="truncate text-xl font-semibold tabular-nums">{x.value}</p><p className="truncate text-[11px] text-muted-foreground">{x.hint}</p></div>
        </Card>
      ))}
    </div>
  )
}

const CELL: Record<StaffAttStatus, string> = { PRESENT: 'bg-success text-white', LATE: 'bg-warning text-white', HALF_DAY: 'bg-info text-white', ABSENT: 'bg-danger text-white', LEAVE: 'bg-brand/60 text-white' }
/** Month calendar of the staff member’s own attendance. */
export function AttendanceCalendar({ me }: { me: HrMe }) {
  const f = useFormat()
  const [todayIso] = useState(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` })
  const m = me.attendance.month
  const first = new Date(`${m}-01T12:00:00`)
  const lead = (first.getDay() + 6) % 7
  const len = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate()
  const work = new Set(me.attendance.days)
  return (
    <Card className="p-4">
      <div className="mb-3 flex items-center justify-between"><p className="font-semibold">{f.date(`${m}-15`, { month: 'long', year: 'numeric' })}</p><Link to="/hr/attendance" className="text-xs text-brand hover:underline">Details</Link></div>
      <div className="grid grid-cols-7 gap-1 text-center text-[10px] text-muted-foreground">{['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => <span key={i}>{d}</span>)}</div>
      <div className="mt-1 grid grid-cols-7 gap-1">
        {Array.from({ length: lead }, (_, i) => <span key={`x${i}`} />)}
        {Array.from({ length: len }, (_, i) => {
          const d = `${m}-${String(i + 1).padStart(2, '0')}`
          const s = me.attendance.marks[d]
          const off = !work.has(d) && d <= todayIso
          return <span key={d} title={s ? STAFF_ATT_LABEL[s] : off ? 'Holiday / weekly off' : d > todayIso ? 'Upcoming' : 'Not marked'}
            className={cn('grid aspect-square place-items-center rounded-lg text-[11px] font-medium tabular-nums', s ? CELL[s] : off ? 'bg-muted/40 text-muted-foreground/50' : d > todayIso ? 'text-muted-foreground' : 'bg-muted text-muted-foreground', d === todayIso && 'ring-2 ring-brand ring-offset-1 ring-offset-card')}>{i + 1}</span>
        })}
      </div>
      <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-muted-foreground">{(Object.keys(CELL) as StaffAttStatus[]).map((s) => <span key={s} className="flex items-center gap-1"><span className={cn('size-2 rounded-sm', CELL[s].split(' ')[0])} />{STAFF_ATT_LABEL[s]}</span>)}</div>
      <p className="mt-2 text-[11px] text-muted-foreground">Punch in by {me.attendance.lateAfter} to be on time. Absences and half days count as loss of pay.</p>
    </Card>
  )
}

/** Work details plus personal details the staff member can edit. */
export function ProfileCard({ me }: { me: HrMe }) {
  const f = useFormat()
  const [edit, setEdit] = useState(false)
  const p = me.profile; const x = me.personal
  const row = (icon: React.ReactNode, label: string, value: React.ReactNode, missing = false) => (
    <li className="flex items-start gap-2.5 py-1.5 text-[13px]"><span className="mt-0.5 text-muted-foreground [&_svg]:size-3.5">{icon}</span><span className="w-28 shrink-0 text-muted-foreground">{label}</span><span className={cn('min-w-0 flex-1 break-words', missing && 'text-warning')}>{value}</span></li>
  )
  const missing = [!x.emergencyName || !x.emergencyPhone ? 'emergency contact' : '', !x.address ? 'address' : ''].filter(Boolean)
  return (
    <Card className="p-4">
      <div className="mb-2 flex items-center justify-between"><p className="font-semibold">My profile</p><Button size="sm" variant="ghost" onClick={() => setEdit(true)}><Pencil />Edit</Button></div>
      {missing.length > 0 && <button onClick={() => setEdit(true)} className="mb-2 w-full cursor-pointer rounded-xl bg-warning/10 px-3 py-2 text-start text-xs text-warning">⚠️ Please add your {missing.join(' and ')} — HR needs it in an emergency.</button>}
      <p className="mt-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Work</p>
      <ul>
        {row(<BadgeCheck />, 'Qualification', p.qualification || '—')}
        {row(<Clock />, 'Joined', f.date(p.joinedOn, { day: 'numeric', month: 'long', year: 'numeric' }))}
        {p.subjects.length > 0 && row(<Award />, 'Subjects', <span className="flex flex-wrap gap-1">{p.subjects.slice(0, 6).map((s) => <span key={s} className="rounded-full bg-muted px-2 py-0.5 text-[11px]">{s}</span>)}</span>)}
        {p.teaches.length > 0 && row(<UserCheck />, 'Classes', `${p.teaches.slice(0, 6).join(', ')}${p.teaches.length > 6 ? ` +${p.teaches.length - 6}` : ''} · ${p.periods} periods/week`)}
        {row(<Mail />, 'Work email', p.email || '—')}
        {row(<Phone />, 'Mobile', p.phone || '—')}
      </ul>
      <p className="mt-3 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Personal</p>
      <ul>
        {row('🎂', 'Date of birth', x.dob ? f.date(x.dob, { day: 'numeric', month: 'long', year: 'numeric' }) : '—')}
        {row(<HeartPulse />, 'Blood group', x.bloodGroup || '—')}
        {row('🏠', 'Address', x.address || 'Not added', !x.address)}
        {row('🆘', 'Emergency', x.emergencyName && x.emergencyPhone ? `${x.emergencyName} (${x.emergencyRelation}) · ${x.emergencyPhone}` : 'Not added', !(x.emergencyName && x.emergencyPhone))}
      </ul>
      <p className="mt-3 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Salary account</p>
      <ul>
        {row(<Landmark />, 'Bank', x.bankName ? `${x.bankName} ···· ${x.bankLast4}` : '—')}
        {row(<ShieldCheck />, x.idLabel ?? 'Tax ID', x.idLast4 ? `······${x.idLast4}` : '—')}
        {row('💼', 'Annual CTC', f.money(me.pay.annualCtc))}
      </ul>
      <p className="mt-2 text-[11px] text-muted-foreground">Bank and ID numbers are masked. To change them, ask the HR office.</p>
      {edit && <EditDialog me={me} onClose={() => setEdit(false)} />}
    </Card>
  )
}

function EditDialog({ me, onClose }: { me: HrMe; onClose: () => void }) {
  const qc = useQueryClient()
  const toast = useToast()
  const x = me.personal
  const [b, setB] = useState({ phone: me.profile.phone, dob: x.dob ?? '', bloodGroup: x.bloodGroup ?? '', gender: x.gender ?? '', address: x.address ?? '', emergencyName: x.emergencyName ?? '', emergencyRelation: x.emergencyRelation ?? 'Spouse', emergencyPhone: x.emergencyPhone ?? '' })
  const save = useMutation({ mutationFn: () => api.put('/hr/me/profile', b), onSuccess: () => { toast('Details saved'); void qc.invalidateQueries({ queryKey: ['hr-me'] }); onClose() }, onError: (e) => toast(errorMessage(e), 'error') })
  const set = (k: keyof typeof b) => (e: { target: { value: string } }) => setB({ ...b, [k]: e.target.value })
  return (
    <Dialog open onClose={onClose} title="My personal details" description="Only you and HR can see these." footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button loading={save.isPending} onClick={() => save.mutate()}>Save</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Mobile">{(id) => <Input id={id} value={b.phone} onChange={set('phone')} />}</Field>
        <Field label="Date of birth">{(id) => <Input id={id} type="date" value={b.dob} onChange={set('dob')} />}</Field>
        <Field label="Blood group">{(id) => <Select id={id} value={b.bloodGroup} onChange={set('bloodGroup')}><option value="">—</option>{BLOOD_GROUPS.map((g) => <option key={g}>{g}</option>)}</Select>}</Field>
        <Field label="Gender">{(id) => <Select id={id} value={b.gender} onChange={set('gender')}><option value="">Prefer not to say</option><option>Female</option><option>Male</option><option>Other</option></Select>}</Field>
        <Field label="Home address" className="sm:col-span-2">{(id) => <Input id={id} value={b.address} onChange={set('address')} />}</Field>
      </div>
      <p className="mb-2 mt-4 text-sm font-semibold">🆘 Emergency contact</p>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Name">{(id) => <Input id={id} value={b.emergencyName} onChange={set('emergencyName')} />}</Field>
        <Field label="Relation">{(id) => <Select id={id} value={b.emergencyRelation} onChange={set('emergencyRelation')}>{['Spouse', 'Father', 'Mother', 'Brother', 'Sister', 'Friend', 'Other'].map((r) => <option key={r}>{r}</option>)}</Select>}</Field>
        <Field label="Phone">{(id) => <Input id={id} value={b.emergencyPhone} onChange={set('emergencyPhone')} />}</Field>
      </div>
    </Dialog>
  )
}

/** Upcoming school holidays. */
export function HolidaysCard({ me }: { me: HrMe }) {
  const f = useFormat()
  if (!me.holidays.length) return null
  return (
    <Card className="p-4">
      <p className="mb-2 font-semibold">Upcoming holidays</p>
      <ul className="space-y-2">{me.holidays.map((h, i) => (
        <li key={h.date + h.title} className="anim-rise flex items-center gap-3" style={stagger(i)}>
          <span className="grid w-11 shrink-0 rounded-xl bg-brand-soft py-1 text-center leading-tight"><span className="text-[10px] font-semibold uppercase text-brand">{f.date(h.date, { month: 'short' })}</span><span className="text-base font-semibold tabular-nums">{Number(h.date.slice(8))}</span></span>
          <div className="min-w-0"><p className="truncate text-sm font-medium">{h.title}</p><p className="text-[11px] text-muted-foreground">{f.date(h.date, { weekday: 'long' })}{h.endDate && h.endDate !== h.date ? ` – ${f.date(h.endDate, { day: 'numeric', month: 'short' })}` : ''}</p></div>
        </li>
      ))}</ul>
    </Card>
  )
}

/** Bars of the last few months’ net pay. */
export function PayTrend({ me }: { me: HrMe }) {
  const f = useFormat()
  const t = me.pay.trend
  if (t.length < 2) return null
  const max = Math.max(...t.map((x) => x.net))
  return (
    <div className="flex h-24 items-end gap-2 px-5 pb-3 pt-2">
      {t.map((x, i) => (
        <div key={x.month} className="group flex flex-1 flex-col items-center gap-1" title={`${f.date(`${x.month}-15`, { month: 'long' })}: ${f.money(x.net)}`}>
          <div className={cn('anim-fill w-full rounded-t-md transition', i === t.length - 1 ? 'bg-brand' : 'bg-brand/30 group-hover:bg-brand/50')} style={{ height: `${Math.max(8, (x.net / max) * 64)}px` }} />
          <span className="text-[10px] text-muted-foreground">{f.date(`${x.month}-15`, { month: 'short' })}</span>
        </div>
      ))}
    </div>
  )
}

