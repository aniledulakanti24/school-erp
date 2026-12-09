import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { BarChart3, CalendarDays, Check, ChevronRight, ClipboardCheck, GraduationCap, NotebookPen, PencilLine, Printer, UserPlus, Wallet, X } from 'lucide-react'
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'
import { Button, Card, Skeleton, StatCard } from './ui'

type Kpi = { id: string; label: string; value: string; delta: { text: string; good: boolean | null } | null; spark: (number | null)[]; to?: string; tone?: 'brand' | 'success' | 'warning' | 'danger' | 'info' }
type Brief = {
  kpis: Kpi[]
  attention: { id: string; label: string; count: number; to: string; tone: 'danger' | 'warning' | 'info' }[]
  actions: { id: string; title: string; why: string; to: string; score: number }[]
  setup: { id: string; label: string; done: boolean; to: string }[]
}
const DOT = { danger: 'bg-danger', warning: 'bg-warning', info: 'bg-info' }
const SETUP_KEY = 'unifiedtree-erp-hide-setup'

/** The top of every dashboard: period switch, a metric strip, what to do first and what needs attention. */
export function Briefing() {
  const [days, setDays] = useState(30)
  const [hideSetup, setHideSetup] = useState(() => { try { return localStorage.getItem(SETUP_KEY) === '1' } catch { return false } })
  const q = useQuery({ queryKey: ['briefing', days], queryFn: () => api.get<Brief>(`/briefing?days=${days}`), placeholderData: (p) => p })
  if (!q.data) return <Skeleton className="mb-6 h-44" />
  const d = q.data
  const doneCount = d.setup.filter((s) => s.done).length
  const next = d.setup.find((s) => !s.done)
  return (
    <section aria-label="Briefing" className="mb-6 space-y-4">
      <div className="flex flex-wrap items-center gap-2 print:hidden">
        <div className="inline-flex rounded-md border border-border bg-muted/70 p-0.5 text-[13px]" role="radiogroup" aria-label="Period">
          {[7, 30, 90].map((n) => <button key={n} role="radio" aria-checked={days === n} onClick={() => setDays(n)} className={cn('cursor-pointer rounded px-2.5 py-0.5 font-medium transition-colors', days === n ? 'bg-card text-foreground shadow-card ring-1 ring-border' : 'text-muted-foreground hover:text-foreground')}>{n === 7 ? '7 days' : n === 30 ? '30 days' : '90 days'}</button>)}
        </div>
        <span className="text-xs text-muted-foreground">vs the previous {days} days</span>
        <Button variant="ghost" size="sm" className="ms-auto text-muted-foreground" onClick={() => window.print()}><Printer />Print</Button>
      </div>

      {next && !hideSetup && (
        <div className="flex items-center gap-3 rounded-lg border border-border bg-card px-3 py-2 text-[13px] shadow-card print:hidden">
          <div className="flex items-center gap-1" aria-hidden>{d.setup.map((s) => <span key={s.id} className={cn('h-1.5 w-3 rounded-full', s.done ? 'bg-brand' : 'bg-border-strong')} />)}</div>
          <span className="text-muted-foreground">Setup {doneCount}/{d.setup.length}</span>
          <Link to={next.to} className="flex min-w-0 flex-1 items-center gap-1 font-medium hover:underline"><span className="truncate">Next: {next.label}</span><ChevronRight className="size-3.5 shrink-0" /></Link>
          <button aria-label="Hide setup checklist" className="rounded p-1 text-muted-foreground hover:bg-muted" onClick={() => { setHideSetup(true); try { localStorage.setItem(SETUP_KEY, '1') } catch { /* private mode */ } }}><X className="size-3.5" /></button>
        </div>
      )}

      <div className={cn('grid grid-cols-2 gap-3 sm:gap-4', d.kpis.length >= 4 ? 'lg:grid-cols-4' : 'lg:grid-cols-3')}>
        {d.kpis.map((k, i) => <div key={k.id} className={cn(d.kpis.length % 2 === 1 && i === d.kpis.length - 1 && 'col-span-2 lg:col-span-1')}><StatCard label={k.label} value={k.value} icon={kpiIcon(k.label)} tone={k.tone} delta={k.delta ?? undefined} spark={k.spark} to={k.to} /></div>)}
      </div>

      {(d.actions.length > 0 || d.attention.length > 0) && (
        <div className={cn('grid grid-cols-[minmax(0,1fr)] gap-4', d.attention.length > 0 && d.actions.length > 0 && 'lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]')}>
          {d.actions.length > 0 && <Card>
            <div className="flex items-center justify-between border-b border-border px-4 py-3"><h2 className="text-sm font-semibold">What to do first</h2><span className="text-xs text-muted-foreground">{d.actions.length} items</span></div>
            {!d.actions.length ? <p className="flex items-center gap-2 px-4 py-6 text-sm text-muted-foreground"><Check className="size-4 text-success" />Nothing urgent — you’re on top of things.</p> : (
              <ol className="divide-y divide-border">{d.actions.map((a, i) => (
                <li key={a.id}><Link to={a.to} className="group flex items-center gap-3 px-4 py-2.5 transition-colors hover:bg-muted/50">
                  <span className="w-4 shrink-0 text-xs tabular-nums text-muted-foreground">{i + 1}</span>
                  <span className="min-w-0 flex-1"><span className="block truncate text-[13px] font-medium">{a.title}</span><span className="block truncate text-xs text-muted-foreground">{a.why}</span></span>
                  <ChevronRight className="size-4 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 rtl:rotate-180" />
                </Link></li>
              ))}</ol>
            )}
          </Card>}
          {d.attention.length > 0 && <Card>
            <div className="flex items-center justify-between border-b border-border px-4 py-3"><h2 className="text-sm font-semibold">Needs attention</h2><span className="text-xs text-muted-foreground">{d.attention.reduce((a, x) => a + x.count, 0)} open</span></div>
            {!d.attention.length ? <p className="flex items-center gap-2 px-4 py-6 text-sm text-muted-foreground"><Check className="size-4 text-success" />All clear.</p> : (
              <ul className="divide-y divide-border">{d.attention.map((a) => (
                <li key={a.id}><Link to={a.to} className="flex items-center gap-3 px-4 py-2.5 text-[13px] transition-colors hover:bg-muted/50"><span className={cn('size-1.5 shrink-0 rounded-full', DOT[a.tone])} /><span className="flex-1">{a.label}</span><span className="font-medium tabular-nums">{a.count}</span></Link></li>
              ))}</ul>
            )}
          </Card>}
        </div>
      )}
    </section>
  )
}

/** Icon chip for a briefing figure, chosen from its label. */
function kpiIcon(label: string) {
  const l = label.toLowerCase()
  if (/attend/.test(l)) return <ClipboardCheck />
  if (/fee|collect|outstanding|paid/.test(l)) return <Wallet />
  if (/application|admission|enquir/.test(l)) return <UserPlus />
  if (/class|period|timetable/.test(l)) return <CalendarDays />
  if (/grade|mark|result/.test(l)) return <PencilLine />
  if (/homework|due this week|assignment/.test(l)) return <NotebookPen />
  if (/learner|student/.test(l)) return <GraduationCap />
  return <BarChart3 />
}
