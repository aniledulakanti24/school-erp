import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckCheck, ChevronLeft, ChevronRight, LogIn, LogOut, Search } from 'lucide-react'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/queries'
import { useFormat, useMe } from '@/lib/session'
import { cn, isoDate } from '@/lib/utils'
import { STAFF_ATT_LABEL, type StaffAttendance, type StaffAttStatus } from '@/lib/peopleTypes'
import { Avatar, Button, Card, EmptyState, Input, PageHeader, Skeleton, Tabs, useToast } from '@/components/ui'
import { CountUp, stagger } from '@/components/motion'
import MyAttendanceView from './MyAttendanceView'

type Summary = { present: number; late: number; halfDay: number; absent: number; leave: number; workingDays: number; lop: number; pct: number | null }
type Self = { staffId: string; today: StaffAttendance | null; month: StaffAttendance[]; summary: Summary }
type Day = { date: string; lateAfter: string; workday: boolean; self: Self | null; rows: { staffId: string; name: string; designation: string; department: string; photo?: string; status: StaffAttStatus | null; in?: string; out?: string; by?: string }[]; summary: { total: number; present: number; late: number; absent: number; leave: number; unmarked: number } }
type Month = { month: string; days: string[]; rows: ({ staffId: string; name: string; designation: string; marks: Record<string, StaffAttStatus> } & Summary)[] }

const TONE: Record<StaffAttStatus, string> = { PRESENT: 'bg-success/12 text-success', LATE: 'bg-warning/15 text-warning', HALF_DAY: 'bg-info/12 text-info', ABSENT: 'bg-danger/10 text-danger', LEAVE: 'bg-lilac text-brand' }
const CELL: Record<StaffAttStatus, string> = { PRESENT: 'bg-success', LATE: 'bg-warning', HALF_DAY: 'bg-info', ABSENT: 'bg-danger', LEAVE: 'bg-brand/60' }
const SHORT: Record<StaffAttStatus, string> = { PRESENT: 'P', LATE: 'L', HALF_DAY: '½', ABSENT: 'A', LEAVE: 'LV' }

/** Staff attendance: self check-in for everyone on staff; a daily register and monthly summary (feeding payroll loss-of-pay) for admins. */
export default function StaffAttendancePage() {
  const { user } = useMe()
  const [tab, setTab] = useState<'day' | 'month'>('day')
  const admin = user.role === 'INST_ADMIN'
  return (
    <>
      <PageHeader title={admin ? 'Staff attendance' : 'My attendance'} crumbs={[{ label: admin ? 'HR & payroll' : 'My HR' }, { label: 'Attendance' }]} description={admin ? 'Who is in today, late arrivals and the monthly register that feeds payroll' : 'Punch in when you arrive, punch out when you leave — your month at a glance'} />
      {admin ? <CheckInCard /> : <MyAttendanceView />}
      {admin && <>
        <Tabs className="mb-4" value={tab} onChange={setTab} items={[{ value: 'day', label: 'Daily register' }, { value: 'month', label: 'Monthly summary' }]} />
        {tab === 'day' ? <DailyRegister /> : <MonthlySummary />}
      </>}
    </>
  )
}

function useDay(date?: string) {
  return useQuery({ queryKey: ['staff-att', date ?? 'today'], queryFn: () => api.get<Day>(`/hr/attendance${date ? `?date=${date}` : ''}`) })
}

function CheckInCard() {
  const qc = useQueryClient()
  const toast = useToast()
  const q = useDay()
  const check = useMutation({ mutationFn: () => api.post<{ action: 'in' | 'out'; at: string; late?: boolean }>('/hr/attendance/check'), onSuccess: (r) => { toast(r.action === 'in' ? `Checked in at ${r.at}${r.late ? ' — marked late' : ''}` : `Checked out at ${r.at}`); void qc.invalidateQueries({ queryKey: ['staff-att'] }) }, onError: (e) => toast(errorMessage(e), 'error') })
  if (!q.data) return <Skeleton className="mb-5 h-28 rounded-3xl" />
  const s = q.data.self
  if (!s) return null
  const t = s.today
  const state = !t?.in ? 'in' : !t.out ? 'out' : 'done'
  return (
    <div className="anim-rise mb-5 flex flex-wrap items-center gap-4 rounded-3xl bg-gradient-to-br from-brand to-indigo-400 p-5 text-white shadow-sm">
      <span className="grid size-14 place-items-center rounded-2xl bg-white/20 text-3xl">{state === 'in' ? '👋' : state === 'out' ? '🏫' : '🌙'}</span>
      <div className="min-w-0 flex-1">
        <p className="text-lg font-semibold">{state === 'in' ? 'Good morning! Check in when you arrive' : state === 'out' ? `You’re in since ${t!.in}` : 'All done for today'}</p>
        <p className="text-sm text-white/80">{state === 'done' ? `In ${t!.in} · out ${t!.out}` : `Arrivals after ${q.data.lateAfter} are marked late`}{t?.status === 'LATE' ? ' · marked late today' : ''}</p>
      </div>
      <div className="flex gap-4 text-center text-sm">
        {([['Present', s.summary.present + s.summary.late], ['Late', s.summary.late], ['Leave', s.summary.leave]] as const).map(([l, n]) => <div key={l}><p className="text-xl font-semibold tabular-nums"><CountUp value={n} /></p><p className="text-xs text-white/75">{l}</p></div>)}
      </div>
      {state !== 'done' && <Button className="bg-white text-brand hover:bg-white/90" loading={check.isPending} onClick={() => check.mutate()}>{state === 'in' ? <><LogIn />Check in</> : <><LogOut />Check out</>}</Button>}
    </div>
  )
}

function DailyRegister() {
  const f = useFormat()
  const qc = useQueryClient()
  const toast = useToast()
  const [todayIso] = useState(() => isoDate(new Date()))
  const [date, setDate] = useState(todayIso)
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState<'all' | 'unmarked' | 'late' | 'absent'>('all')
  const day = useDay(date)
  const set = useMutation({ mutationFn: (b: { staffId?: string; status: StaffAttStatus | null; all?: boolean }) => api.put<{ count: number }>('/hr/attendance', { date, ...b }), onSuccess: (r, b) => { if (b.all) toast(`Marked ${r.count} present`); void qc.invalidateQueries({ queryKey: ['staff-att'] }) }, onError: (e) => toast(errorMessage(e), 'error') })
  const shift = (n: number) => { const d = new Date(`${date}T12:00:00`); d.setDate(d.getDate() + n); setDate(isoDate(d)) }
  const isToday = date === todayIso
  if (!day.data) return <Skeleton className="h-96" />
  const d = day.data
  const rows = d.rows.filter((r) => (!q || `${r.name} ${r.department}`.toLowerCase().includes(q.toLowerCase())) && (filter === 'all' || (filter === 'unmarked' ? !r.status : filter === 'late' ? r.status === 'LATE' : r.status === 'ABSENT')))
  const counters = [['✅', 'Present', d.summary.present, 'bg-success/10'], ['⏰', 'Late', d.summary.late, 'bg-warning/10'], ['🚫', 'Absent', d.summary.absent, 'bg-danger/8'], ['🌴', 'On leave', d.summary.leave, 'bg-lilac'], ['❔', 'Not marked', d.summary.unmarked, 'bg-muted/70']] as const
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="flex items-center rounded-full border border-border bg-card shadow-sm">
          <button onClick={() => shift(-1)} className="grid size-9 cursor-pointer place-items-center rounded-full hover:bg-muted" aria-label="Previous day"><ChevronLeft className="size-4 rtl:rotate-180" /></button>
          <span className="min-w-40 text-center text-sm font-medium">{isToday ? 'Today · ' : ''}{f.date(date, { weekday: 'short', day: 'numeric', month: 'short' })}</span>
          <button onClick={() => shift(1)} disabled={isToday} className="grid size-9 cursor-pointer place-items-center rounded-full hover:bg-muted disabled:opacity-30" aria-label="Next day"><ChevronRight className="size-4 rtl:rotate-180" /></button>
        </div>
        <div className="relative"><Search className="absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input aria-label="Search staff" placeholder="Search staff…" className="w-52 ps-8" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        {d.summary.unmarked > 0 && d.workday && <Button className="ms-auto" loading={set.isPending && !!set.variables?.all} onClick={() => set.mutate({ all: true, status: 'PRESENT' })}><CheckCheck />Mark {d.summary.unmarked} unmarked present</Button>}
      </div>
      <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {counters.map(([e, l, n, cls], i) => (
          <button key={l} onClick={() => setFilter(l === 'Late' ? 'late' : l === 'Absent' ? 'absent' : l === 'Not marked' ? 'unmarked' : 'all')} className={cn('anim-rise flex cursor-pointer items-center gap-3 rounded-2xl p-3 text-start transition hover:ring-2 hover:ring-brand/20', cls)} style={stagger(i)}>
            <span className="grid size-10 place-items-center rounded-xl bg-card text-lg shadow-sm">{e}</span>
            <div><p className="text-xl font-semibold tabular-nums"><CountUp value={n} /></p><p className="text-xs text-muted-foreground">{l}</p></div>
          </button>
        ))}
      </div>
      {!d.workday ? <Card><EmptyState title="Sunday — no register" description="Pick a working day to see attendance." /></Card> : (
        <Card className="overflow-hidden">
          {filter !== 'all' && <div className="flex items-center justify-between border-b border-border bg-muted/40 px-4 py-2 text-[13px]"><span>Showing <b>{filter === 'unmarked' ? 'not marked' : filter}</b> only</span><button onClick={() => setFilter('all')} className="cursor-pointer text-brand hover:underline">Show everyone</button></div>}
          <ul className="divide-y divide-border">{rows.map((r, i) => (
            <li key={r.staffId} className="anim-rise flex flex-wrap items-center gap-3 px-4 py-3" style={stagger(Math.min(i, 12))}>
              <Avatar name={r.name} className="size-9" />
              <div className="min-w-40 flex-1"><p className="text-sm font-medium">{r.name}</p><p className="text-xs text-muted-foreground">{r.designation} · {r.department}</p></div>
              <p className="w-28 text-xs tabular-nums text-muted-foreground">{r.in ? <>In {r.in}{r.out ? ` · out ${r.out}` : ''}{r.by === 'RFID' ? ' · card' : r.by === 'SELF' ? ' · app' : ''}</> : '—'}</p>
              <div className="flex flex-wrap gap-1" role="group" aria-label={`${r.name} attendance`}>
                {(['PRESENT', 'LATE', 'HALF_DAY', 'ABSENT', 'LEAVE'] as StaffAttStatus[]).map((s) => (
                  <button key={s} onClick={() => set.mutate({ staffId: r.staffId, status: r.status === s ? null : s })} aria-pressed={r.status === s} title={STAFF_ATT_LABEL[s]}
                    className={cn('h-7 cursor-pointer rounded-full px-2.5 text-[11px] font-semibold transition', r.status === s ? TONE[s] + ' ring-1 ring-current' : 'bg-muted/50 text-muted-foreground hover:bg-muted')}>{STAFF_ATT_LABEL[s]}</button>
                ))}
              </div>
            </li>
          ))}</ul>
          {!rows.length && <EmptyState title="No staff match" />}
        </Card>
      )}
    </>
  )
}

function MonthlySummary() {
  const f = useFormat()
  const [thisMonth] = useState(() => isoDate(new Date()).slice(0, 7))
  const [month, setMonth] = useState(thisMonth)
  const q = useQuery({ queryKey: ['staff-att-month', month], queryFn: () => api.get<Month>(`/hr/attendance/month?month=${month}`) })
  if (!q.data) return <Skeleton className="h-96" />
  const m = q.data
  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <Input type="month" aria-label="Month" className="w-44" value={month} max={thisMonth} onChange={(e) => e.target.value && setMonth(e.target.value)} />
        <p className="text-[13px] text-muted-foreground">{m.days.length} working days so far · loss-of-pay days flow into payroll for this month</p>
        <div className="ms-auto flex flex-wrap gap-2 text-[11px]">{(Object.keys(CELL) as StaffAttStatus[]).map((s) => <span key={s} className="flex items-center gap-1"><span className={cn('size-2.5 rounded-sm', CELL[s])} />{STAFF_ATT_LABEL[s]}</span>)}</div>
      </div>
      <Card className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead><tr className="border-b border-border text-xs text-muted-foreground">
            <th className="sticky start-0 bg-card px-4 py-2 text-start font-medium">Staff</th>
            {m.days.map((d) => <th key={d} className="px-0.5 py-2 text-center font-normal" title={f.date(d, { weekday: 'long', day: 'numeric', month: 'long' })}>{Number(d.slice(8))}</th>)}
            <th className="px-2 py-2 text-center font-medium">Present</th><th className="px-2 py-2 text-center font-medium">Late</th><th className="px-2 py-2 text-center font-medium">Leave</th><th className="px-2 py-2 text-center font-medium">LOP</th><th className="px-3 py-2 text-center font-medium">%</th>
          </tr></thead>
          <tbody>{m.rows.map((r) => (
            <tr key={r.staffId} className="border-b border-border/60 last:border-0 hover:bg-muted/30">
              <td className="sticky start-0 bg-card px-4 py-2"><p className="whitespace-nowrap font-medium">{r.name}</p><p className="whitespace-nowrap text-xs text-muted-foreground">{r.designation}</p></td>
              {m.days.map((d) => { const s = r.marks[d]; return <td key={d} className="px-0.5 py-2 text-center"><span title={s ? STAFF_ATT_LABEL[s] : 'Not marked'} className={cn('mx-auto grid size-5 place-items-center rounded text-[9px] font-bold text-white', s ? CELL[s] : 'bg-muted text-muted-foreground')}>{s ? SHORT[s] : ''}</span></td> })}
              <td className="px-2 text-center tabular-nums">{r.present + r.late}</td><td className={cn('px-2 text-center tabular-nums', r.late > 3 && 'font-semibold text-warning')}>{r.late}</td><td className="px-2 text-center tabular-nums">{r.leave}</td>
              <td className={cn('px-2 text-center tabular-nums', r.lop > 0 && 'font-semibold text-danger')}>{r.lop}</td>
              <td className="px-3 text-center"><span className={cn('rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums', (r.pct ?? 0) >= 90 ? 'bg-success/12 text-success' : (r.pct ?? 0) >= 75 ? 'bg-warning/15 text-warning' : 'bg-danger/10 text-danger')}>{r.pct ?? '—'}</span></td>
            </tr>
          ))}</tbody>
        </table>
      </Card>
    </>
  )
}

