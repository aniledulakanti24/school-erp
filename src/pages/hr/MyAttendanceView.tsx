// A staff member's own attendance: today's timeline with punch in/out, month stats, a calendar and a day-by-day log.
import { useEffect, useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ChevronLeft, ChevronRight, LogIn, LogOut } from 'lucide-react'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/queries'
import { useFormat } from '@/lib/session'
import { cn, isoDate } from '@/lib/utils'
import { STAFF_ATT_LABEL, type StaffAttendance, type StaffAttStatus } from '@/lib/peopleTypes'
import { Button, Card, EmptyState, Skeleton, useToast } from '@/components/ui'
import { CountUp, Ring, stagger } from '@/components/motion'

type Summary = { present: number; late: number; halfDay: number; absent: number; leave: number; workingDays: number; lop: number; pct: number | null }
type Self = { staffId: string; monthKey: string; days: string[]; today: StaffAttendance | null; month: StaffAttendance[]; summary: Summary }
type Resp = { lateAfter: string; self: Self | null }

const mins = (t?: string) => { if (!t) return null; const [h, m] = t.split(':').map(Number); return h * 60 + m }
const hm = (m: number) => `${Math.floor(m / 60)}h ${String(Math.round(m % 60)).padStart(2, '0')}m`
const clock = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(Math.round(m % 60)).padStart(2, '0')}`
const START = 7 * 60, END = 18 * 60
const pos = (m: number) => `${Math.min(100, Math.max(0, ((m - START) / (END - START)) * 100))}%`
const TONE: Record<StaffAttStatus, string> = { PRESENT: 'bg-success/12 text-success', LATE: 'bg-warning/15 text-warning', HALF_DAY: 'bg-info/12 text-info', ABSENT: 'bg-danger/10 text-danger', LEAVE: 'bg-lilac text-brand' }
const BAR: Record<StaffAttStatus, string> = { PRESENT: 'bg-success', LATE: 'bg-warning', HALF_DAY: 'bg-info', ABSENT: 'bg-danger', LEAVE: 'bg-brand/50' }
const EMOJI: Record<StaffAttStatus, string> = { PRESENT: '✅', LATE: '⏰', HALF_DAY: '🌗', ABSENT: '🚫', LEAVE: '🌴' }
const SOURCE: Record<StaffAttendance['by'], string> = { SELF: '📱 App', RFID: '🪪 ID card', ADMIN: '✍️ Office' }
const shiftMonth = (m: string, n: number) => { const d = new Date(`${m}-15T12:00:00`); d.setMonth(d.getMonth() + n); return isoDate(d).slice(0, 7) }

export default function MyAttendanceView() {
  const [thisMonth] = useState(() => isoDate(new Date()).slice(0, 7))
  const [month, setMonth] = useState(thisMonth)
  const today = useQuery({ queryKey: ['staff-att', 'today'], queryFn: () => api.get<Resp>('/hr/attendance') })
  const q = useQuery({ queryKey: ['staff-att', 'self', month], queryFn: () => api.get<Resp>(`/hr/attendance?month=${month}`), placeholderData: (p) => p })
  const self = q.data?.self
  if (today.data && !today.data.self) return <Card><EmptyState title="No staff record linked to your account" description="Ask the HR office to link your login to your employee record." /></Card>
  return (
    <>
      {today.data?.self ? <TodayCard self={today.data.self} lateAfter={today.data.lateAfter} /> : <Skeleton className="mb-5 h-52 rounded-3xl" />}
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="flex items-center rounded-full border border-border bg-card shadow-sm">
          <button onClick={() => setMonth(shiftMonth(month, -1))} className="grid size-9 cursor-pointer place-items-center rounded-full hover:bg-muted" aria-label="Previous month"><ChevronLeft className="size-4 rtl:rotate-180" /></button>
          <MonthLabel month={month} />
          <button onClick={() => setMonth(shiftMonth(month, 1))} disabled={month >= thisMonth} className="grid size-9 cursor-pointer place-items-center rounded-full hover:bg-muted disabled:opacity-30" aria-label="Next month"><ChevronRight className="size-4 rtl:rotate-180" /></button>
        </div>
        {month !== thisMonth && <button onClick={() => setMonth(thisMonth)} className="cursor-pointer text-[13px] text-brand hover:underline">Back to this month</button>}
      </div>
      {!self ? <Skeleton className="h-96" /> : <MonthView self={self} lateAfter={q.data!.lateAfter} />}
    </>
  )
}

function MonthLabel({ month }: { month: string }) {
  const f = useFormat()
  return <span className="min-w-36 text-center text-sm font-semibold">{f.date(`${month}-15`, { month: 'long', year: 'numeric' })}</span>
}

/** Today: a live clock, the working-day timeline and the punch button. */
function TodayCard({ self, lateAfter }: { self: Self; lateAfter: string }) {
  const f = useFormat()
  const qc = useQueryClient()
  const toast = useToast()
  const [now, setNow] = useState(() => new Date())
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 30_000); return () => clearInterval(t) }, [])
  const punch = useMutation({ mutationFn: () => api.post<{ action: 'in' | 'out'; at: string; late?: boolean }>('/hr/attendance/check'), onSuccess: (r) => { toast(r.action === 'in' ? `Punched in at ${r.at}${r.late ? ' — marked late' : ''}` : `Punched out at ${r.at}`); void qc.invalidateQueries({ queryKey: ['staff-att'] }); void qc.invalidateQueries({ queryKey: ['hr-me'] }) }, onError: (e) => toast(errorMessage(e), 'error') })
  const t = self.today
  const nowM = now.getHours() * 60 + now.getMinutes()
  const inM = mins(t?.in); const outM = mins(t?.out); const lateM = mins(lateAfter)!
  const worked = inM !== null ? (outM ?? nowM) - inM : 0
  const state = inM === null ? 'in' : outM === null ? 'out' : 'done'
  const title = state === 'in' ? (nowM > lateM ? 'You’re running late — punch in now' : 'Good morning! Punch in when you arrive') : state === 'out' ? 'You’re at work' : 'All done for today'
  return (
    <div className="anim-rise relative mb-5 overflow-hidden rounded-3xl bg-gradient-to-br from-brand via-indigo-500 to-violet-400 p-5 text-white shadow-sm sm:p-6">
      <svg aria-hidden className="pointer-events-none absolute -end-12 -top-12 size-64 opacity-15" viewBox="0 0 200 200"><circle cx="100" cy="100" r="88" fill="none" stroke="white" strokeWidth="14" /><path d="M100 40v60l38 24" stroke="white" strokeWidth="14" strokeLinecap="round" fill="none" /></svg>
      <div className="relative flex flex-wrap items-center gap-5">
        <div>
          <p className="text-4xl font-semibold tabular-nums tracking-tight">{clock(nowM)}</p>
          <p className="text-sm text-white/80">{f.date(isoDate(now), { weekday: 'long', day: 'numeric', month: 'long' })}</p>
        </div>
        <div className="min-w-48 flex-1">
          <p className="text-lg font-semibold">{state === 'in' ? '👋' : state === 'out' ? '🏫' : '🌙'} {title}</p>
          <p className="text-sm text-white/80">{state === 'in' ? `Arrivals after ${lateAfter} are marked late` : `In ${t!.in}${t?.out ? ` · out ${t.out}` : ''} · ${hm(worked)} ${state === 'out' ? 'so far' : 'worked'}`}{t?.status === 'LATE' ? ' · marked late' : ''}</p>
        </div>
        {state !== 'done' ? (
          <Button className="h-11 rounded-full bg-white px-6 text-base text-brand shadow-md hover:bg-white/90" loading={punch.isPending} onClick={() => punch.mutate()}>{state === 'in' ? <><LogIn />Punch in</> : <><LogOut />Punch out</>}</Button>
        ) : <span className="rounded-full bg-white/20 px-4 py-2 text-sm font-medium">✅ Day complete · {hm(worked)}</span>}
      </div>
      {/* working-day timeline, 07:00 – 18:00 */}
      <div className="relative mt-6">
        <div className="relative h-3 rounded-full bg-white/20">
          {inM !== null && <div className="absolute inset-y-0 rounded-full bg-white/90" style={{ left: pos(inM), width: `calc(${pos(outM ?? nowM)} - ${pos(inM)})` }} />}
          <div className="absolute -top-1 h-5 w-0.5 rounded bg-amber-300" style={{ left: pos(lateM) }} title={`Late after ${lateAfter}`} />
          {state !== 'done' && nowM >= START && nowM <= END && <div className="absolute -top-1.5 size-6 -translate-x-1/2 rounded-full border-2 border-white bg-brand shadow" style={{ left: pos(nowM) }} title="Now" />}
        </div>
        <div className="relative mt-1.5 h-3 text-[10px] text-white/70">{[7, 9, 11, 13, 15, 17].map((h) => <span key={h} className="absolute -translate-x-1/2 first:translate-x-0" style={{ left: pos(h * 60) }}>{String(h).padStart(2, '0')}:00</span>)}<span className="absolute end-0">18:00</span></div>
        <p className="mt-1 text-[11px] text-white/75"><span className="me-1 inline-block h-2 w-0.5 bg-amber-300 align-middle" /> late after {lateAfter}</p>
      </div>
    </div>
  )
}

function MonthView({ self, lateAfter }: { self: Self; lateAfter: string }) {
  const f = useFormat()
  const s = self.summary
  const recs = self.month
  const tag = f.tag
  const stats = useMemo(() => {
    const ins = recs.map((r) => mins(r.in)).filter((x): x is number => x !== null)
    const spans = recs.map((r) => (r.in && r.out ? mins(r.out)! - mins(r.in)! : null)).filter((x): x is number => x !== null)
    const came = recs.filter((r) => r.in)
    const onTime = came.filter((r) => r.status !== 'LATE').length
    const byDay = new Map<number, number[]>()
    for (const r of recs) if (r.in) { const d = new Date(`${r.date}T12:00:00`).getDay(); byDay.set(d, [...(byDay.get(d) ?? []), mins(r.in)!]) }
    const best = [...byDay.entries()].map(([d, l]) => [d, l.reduce((a, b) => a + b, 0) / l.length] as const).sort((a, b) => a[1] - b[1])[0]
    return {
      avgIn: ins.length ? ins.reduce((a, b) => a + b, 0) / ins.length : null, earliest: ins.length ? Math.min(...ins) : null, latest: ins.length ? Math.max(...ins) : null,
      avgSpan: spans.length ? spans.reduce((a, b) => a + b, 0) / spans.length : null, totalSpan: spans.reduce((a, b) => a + b, 0),
      onTime, onTimePct: came.length ? Math.round((onTime / came.length) * 100) : null, bestDay: best ? new Date(2026, 1, 1 + best[0]).toLocaleDateString(tag, { weekday: "long" }) : null,
    }
  }, [recs, tag])
  const tiles = [
    { e: '📅', l: 'Attendance', v: s.pct === null ? '—' : <><CountUp value={s.pct} />%</>, h: `${s.present + s.late + s.halfDay} of ${s.workingDays} days`, ring: s.pct, c: (s.pct ?? 100) >= 90 ? 'var(--success)' : 'var(--warning)' },
    { e: '⏱️', l: 'On time', v: stats.onTimePct === null ? '—' : <><CountUp value={stats.onTimePct} />%</>, h: `${stats.onTime} on time · ${s.late} late`, ring: stats.onTimePct, c: 'var(--brand)' },
    { e: '🚪', l: 'Average arrival', v: stats.avgIn === null ? '—' : clock(stats.avgIn), h: stats.earliest !== null ? `earliest ${clock(stats.earliest)} · latest ${clock(stats.latest!)}` : '', ring: null, c: '' },
    { e: '💼', l: 'Average day', v: stats.avgSpan === null ? '—' : hm(stats.avgSpan), h: `${Math.round(stats.totalSpan / 60)} hours this month`, ring: null, c: '' },
    { e: '💸', l: 'Loss-of-pay days', v: <CountUp value={s.lop} />, h: s.lop ? `${s.absent} absent · ${s.halfDay} half day${s.halfDay === 1 ? '' : 's'}` : 'Nothing deducted 🎉', ring: null, c: '' },
  ]
  return (
    <>
      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        {tiles.map((x, i) => (
          <Card key={x.l} className={cn('anim-rise lift flex items-center gap-3 p-3.5', i === 4 && 'col-span-2 md:col-span-1')} style={stagger(i)}>
            {x.ring != null ? <Ring pct={x.ring} size={44} color={x.c}><span>{x.e}</span></Ring> : <span className="grid size-11 shrink-0 place-items-center rounded-full bg-muted/70 text-lg">{x.e}</span>}
            <div className="min-w-0"><p className="truncate text-xs text-muted-foreground">{x.l}</p><p className="text-lg font-semibold tabular-nums">{x.v}</p><p className="truncate text-[11px] text-muted-foreground">{x.h}</p></div>
          </Card>
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="overflow-hidden lg:col-span-2">
          <div className="flex items-center justify-between border-b border-border px-4 py-3"><p className="font-semibold">Day by day</p><div className="hidden gap-3 text-[10px] text-muted-foreground sm:flex">{['07:00', '12:00', '18:00'].map((x) => <span key={x}>{x}</span>)}</div></div>
          {!recs.length ? <EmptyState title="Nothing recorded this month" /> : <ul className="divide-y divide-border">{recs.map((r, i) => {
            const a = mins(r.in); const b = mins(r.out)
            return (
              <li key={r.id} className="anim-rise flex flex-wrap items-center gap-3 px-4 py-3" style={stagger(Math.min(i, 12))}>
                <div className="w-14 shrink-0 text-center leading-tight"><p className="text-[10px] font-semibold uppercase text-muted-foreground">{f.date(r.date, { weekday: 'short' })}</p><p className="text-lg font-semibold tabular-nums">{Number(r.date.slice(8))}</p></div>
                <span className={cn('w-24 shrink-0 rounded-full px-2 py-0.5 text-center text-[11px] font-semibold', TONE[r.status])}>{EMOJI[r.status]} {STAFF_ATT_LABEL[r.status]}</span>
                <div className="relative order-last h-2 min-w-full flex-1 rounded-full bg-muted sm:order-none sm:min-w-32">
                  {a !== null && <div className={cn('absolute inset-y-0 rounded-full', BAR[r.status])} style={{ left: pos(a), width: `calc(${pos(b ?? a + 20)} - ${pos(a)})` }} />}
                  <div className="absolute -top-0.5 h-3 w-px bg-warning" style={{ left: pos(mins(lateAfter)!) }} />
                </div>
                <div className="w-28 shrink-0 text-end text-xs tabular-nums"><p className="font-medium">{r.in ? `${r.in} – ${r.out ?? '…'}` : '—'}</p><p className="text-[11px] text-muted-foreground">{a !== null && b !== null ? hm(b - a) : r.status === 'LEAVE' ? 'Approved leave' : ''}{r.in ? ` · ${SOURCE[r.by]}` : ''}</p></div>
              </li>
            )
          })}</ul>}
        </Card>
        <div className="space-y-4">
          <Calendar self={self} />
          <Card className="p-4">
            <p className="mb-2 font-semibold">💡 Insights</p>
            <ul className="space-y-2 text-[13px]">
              {stats.bestDay && <li>🏆 You arrive earliest on <b>{stats.bestDay}s</b>.</li>}
              {s.late > 0 ? <li>⏰ {s.late} late arrival{s.late > 1 ? 's' : ''} this month. Punch in by <b>{lateAfter}</b> to stay on time.</li> : recs.some((r) => r.in) && <li>🌟 No late arrivals this month — great going!</li>}
              {s.leave > 0 && <li>🌴 {s.leave} day{s.leave > 1 ? 's' : ''} of approved leave (paid).</li>}
              {s.lop > 0 && <li className="text-danger">💸 {s.lop} day{s.lop === 1 ? '' : 's'} will be deducted as loss of pay.</li>}
            </ul>
          </Card>
          <Card className="p-4 text-[13px]">
            <p className="mb-2 font-semibold">How a day is counted</p>
            <ul className="space-y-1.5 text-muted-foreground">
              <li>✅ Punch in by {lateAfter} → <b className="text-foreground">Present</b></li>
              <li>⏰ After {lateAfter} → <b className="text-foreground">Late</b> (still a full day)</li>
              <li>🌗 Half day → ½ day loss of pay</li>
              <li>🚫 Absent without leave → 1 day loss of pay</li>
              <li>🌴 Approved leave → paid, never deducted</li>
            </ul>
          </Card>
        </div>
      </div>
    </>
  )
}

const CELL: Record<StaffAttStatus, string> = { PRESENT: 'bg-success text-white', LATE: 'bg-warning text-white', HALF_DAY: 'bg-info text-white', ABSENT: 'bg-danger text-white', LEAVE: 'bg-brand/60 text-white' }
function Calendar({ self }: { self: Self }) {
  const [todayIso] = useState(() => isoDate(new Date()))
  const m = self.monthKey
  const first = new Date(`${m}-01T12:00:00`)
  const lead = (first.getDay() + 6) % 7
  const len = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate()
  const marks = Object.fromEntries(self.month.map((r) => [r.date, r.status])) as Record<string, StaffAttStatus>
  const work = new Set(self.days)
  return (
    <Card className="p-4">
      <p className="mb-2 font-semibold">Calendar</p>
      <div className="grid grid-cols-7 gap-1 text-center text-[10px] text-muted-foreground">{['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => <span key={i}>{d}</span>)}</div>
      <div className="mt-1 grid grid-cols-7 gap-1">
        {Array.from({ length: lead }, (_, i) => <span key={`x${i}`} />)}
        {Array.from({ length: len }, (_, i) => {
          const d = `${m}-${String(i + 1).padStart(2, '0')}`
          const s = marks[d]
          const off = !work.has(d) && d <= todayIso
          return <span key={d} title={s ? STAFF_ATT_LABEL[s] : off ? 'Weekly off / holiday' : d > todayIso ? 'Upcoming' : 'Not marked'} className={cn('grid aspect-square place-items-center rounded-lg text-[11px] font-medium tabular-nums', s ? CELL[s] : off ? 'bg-muted/40 text-muted-foreground/50' : d > todayIso ? 'text-muted-foreground' : 'bg-muted text-muted-foreground', d === todayIso && 'ring-2 ring-brand ring-offset-1 ring-offset-card')}>{i + 1}</span>
        })}
      </div>
      <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-muted-foreground">{(Object.keys(CELL) as StaffAttStatus[]).map((s) => <span key={s} className="flex items-center gap-1"><span className={cn('size-2 rounded-sm', CELL[s].split(' ')[0])} />{STAFF_ATT_LABEL[s]}</span>)}</div>
    </Card>
  )
}
