import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Cake, CalendarDays } from 'lucide-react'
import { api } from '@/lib/api'
import { useFormat } from '@/lib/session'
import { cn } from '@/lib/utils'
import { Badge, Card, Skeleton } from '@/components/ui'

type Today = {
  date: string
  attendance: { marked: number; total: number; present: number; strength: number; classes: { id: string; name: string; strength: number; present: number | null; pct: number | null; teacher: string }[] }
  staff: { total: number; away: { name: string; type: string; to: string }[]; covers: number; uncovered: number }
  collected: number; visitors: number; birthdays: { name: string; who: string }[]; birthdayCount: number
  upcoming: { id: string; title: string; date: string; kind: string }[]
}
const tone = (pct: number | null) => (pct === null ? 'border-dashed text-muted-foreground' : pct >= 95 ? 'border-success/30 bg-success/8 text-success' : pct >= 85 ? 'border-border bg-card text-foreground' : 'border-warning/40 bg-warning/10 text-warning')

/** The principal's view of today: every class's attendance at a glance, staff away, money in, visitors, birthdays and the week ahead. */
export function TodayAtSchool() {
  const f = useFormat()
  const q = useQuery({ queryKey: ['dashboard-today'], queryFn: () => api.get<Today>('/dashboard/today'), refetchInterval: 60_000 })
  if (!q.data) return <Skeleton className="mb-6 h-56" />
  const d = q.data
  const pct = d.attendance.strength ? Math.round((d.attendance.present / d.attendance.strength) * 1000) / 10 : null
  const unmarked = d.attendance.classes.filter((c) => c.present === null)
  return (
    <section aria-label="Today at school" className="mb-6">
      <div className="mb-2 flex items-baseline justify-between"><h2 className="text-sm font-semibold">Today at school</h2><span className="text-xs text-muted-foreground">{f.date(d.date, { weekday: 'long', day: 'numeric', month: 'long' })}</span></div>
      <Card className="overflow-hidden">
        <div className="grid grid-cols-2 gap-px border-b border-border bg-border sm:grid-cols-4">
          {[
            { label: 'Students present', value: pct === null ? '—' : `${pct}%`, hint: `${d.attendance.present} of ${d.attendance.strength} in marked classes`, to: '/attendance' },
            { label: 'Registers marked', value: `${d.attendance.marked}/${d.attendance.total}`, hint: unmarked.length ? `${unmarked.length} still to mark` : 'all done', warn: unmarked.length > 0, to: '/attendance' },
            { label: 'Staff away', value: d.staff.away.length, hint: d.staff.covers ? `${d.staff.covers} periods covered${d.staff.uncovered ? ` · ${d.staff.uncovered} open` : ''}` : 'no cover needed', warn: d.staff.uncovered > 0, to: '/substitutions' },
            { label: 'Fees collected today', value: f.money(d.collected), hint: `${d.visitors} visitor${d.visitors === 1 ? '' : 's'} at the gate`, to: '/fees/daybook' },
          ].map((x) => (
            <Link key={x.label} to={x.to} className="bg-card px-4 py-3 transition-colors hover:bg-muted/40">
              <p className="text-xs font-medium text-muted-foreground">{x.label}</p>
              <p className="mt-0.5 text-lg font-semibold tracking-tight tabular-nums">{x.value}</p>
              <p className={cn('truncate text-xs', x.warn ? 'text-warning' : 'text-muted-foreground')}>{x.hint}</p>
            </Link>
          ))}
        </div>
        <div className="grid gap-px bg-border lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <div className="bg-card px-4 py-3">
            <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground"><span className="font-medium text-foreground">Attendance by class</span><span className="flex items-center gap-1"><span className="size-2 rounded-sm bg-success/60" />95%+</span><span className="flex items-center gap-1"><span className="size-2 rounded-sm bg-warning/60" />below 85%</span><span className="flex items-center gap-1"><span className="size-2 rounded-sm border border-dashed border-muted-foreground" />not marked</span></div>
            <div className="grid grid-cols-[repeat(auto-fill,minmax(4.5rem,1fr))] gap-1.5">
              {d.attendance.classes.map((c) => (
                <Link key={c.id} to={`/attendance?section=${c.id}`} title={`${c.name} · ${c.teacher}${c.present === null ? ' · not marked' : ` · ${c.present}/${c.strength}`}`} className={cn('rounded-md border px-2 py-1.5 text-center transition-colors hover:border-border-strong', tone(c.pct))}>
                  <p className="text-[11px] font-medium text-foreground">{c.name}</p>
                  <p className="text-[13px] font-semibold tabular-nums">{c.pct === null ? '—' : `${c.pct}%`}</p>
                </Link>
              ))}
            </div>
          </div>
          <div className="space-y-4 bg-card px-4 py-3">
            <div>
              <p className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-muted-foreground"><CalendarDays className="size-3.5" />Next 7 days</p>
              {!d.upcoming.length ? <p className="text-[13px] text-muted-foreground">Nothing scheduled.</p> : <ul className="space-y-1 text-[13px]">{d.upcoming.map((e) => <li key={e.id} className="flex items-center gap-2"><span className="w-14 shrink-0 text-xs tabular-nums text-muted-foreground">{f.date(e.date, { day: 'numeric', month: 'short' })}</span><span className="min-w-0 flex-1 truncate">{e.title}</span>{e.kind === 'HOLIDAY' && <Badge variant="info">holiday</Badge>}{e.kind === 'EXAM' && <Badge variant="warning">exam</Badge>}</li>)}</ul>}
            </div>
            {d.staff.away.length > 0 && <div><p className="mb-1 text-xs font-medium text-muted-foreground">On leave</p><p className="text-[13px]">{d.staff.away.map((a) => a.name).join(', ')}</p></div>}
            {d.birthdayCount > 0 && <div><p className="mb-1 flex items-center gap-1.5 text-xs font-medium text-muted-foreground"><Cake className="size-3.5" />Birthdays today ({d.birthdayCount})</p><p className="text-[13px]">{d.birthdays.map((b) => `${b.name.split(' ')[0]} (${b.who})`).join(', ')}{d.birthdayCount > d.birthdays.length ? ' …' : ''}</p></div>}
          </div>
        </div>
      </Card>
    </section>
  )
}
