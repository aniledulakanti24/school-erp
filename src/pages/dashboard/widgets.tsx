// Widgets shared by the role dashboards (built on WidgetBoard, CRM style).
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { AlertTriangle, BarChart3, CalendarDays, Check, ChevronRight, CircleDot, ListChecks, Megaphone, MessageSquare, PartyPopper, Rocket, ScrollText } from 'lucide-react'
import { api } from '@/lib/api'
import type { ThreadRow } from '@/lib/apiTypes'
import { useFormat } from '@/lib/session'
import { cn } from '@/lib/utils'
import type { AuditEntry, CalendarEvent } from '@/types'
import { ListRow, WidgetCard, WidgetEmpty } from '@/components/WidgetBoard'
import { Progress, Skeleton, StatCard } from '@/components/ui'
import { HBarChart } from '@/components/charts'

export type Kpi = { id: string; label: string; value: string; delta: { text: string; good: boolean | null } | null; spark: (number | null)[]; to?: string; tone?: 'brand' | 'success' | 'warning' | 'danger' | 'info' }
export type Brief = {
  kpis: Kpi[]
  attention: { id: string; label: string; count: number; to: string; tone: 'danger' | 'warning' | 'info' }[]
  actions: { id: string; title: string; why: string; to: string; score: number }[]
  setup: { id: string; label: string; done: boolean; to: string }[]
}
export const useBrief = (days: number) => useQuery({ queryKey: ['briefing', days], queryFn: () => api.get<Brief>(`/briefing?days=${days}`), placeholderData: (p) => p })

/** CRM-style period picker: preset plus the date range it covers. Changes compare with the same number of days before. */
export function PeriodPicker({ days, onChange }: { days: number; onChange: (d: number) => void }) {
  const f = useFormat()
  const from = new Date(); from.setDate(from.getDate() - days + 1)
  return (
    <div className="flex items-center gap-2 rounded-lg border border-border-strong bg-card px-2 py-1 shadow-card">
      <CalendarDays className="size-4 text-muted-foreground" />
      <select aria-label="Period" value={days} onChange={(e) => onChange(Number(e.target.value))} className="bg-transparent text-[13px] font-medium focus:outline-none">
        <option value={7}>Last 7 days</option><option value={30}>Last 30 days</option><option value={90}>Last 90 days</option><option value={180}>This term</option><option value={365}>Academic year</option>
      </select>
      <span className="hidden border-s border-border ps-2 text-xs text-muted-foreground tabular-nums sm:inline">{f.date(from.toISOString(), { day: '2-digit', month: 'short' })} – {f.date(new Date().toISOString(), { day: '2-digit', month: 'short', year: 'numeric' })}</span>
    </div>
  )
}

/** One briefing figure as a CRM card. */
export function BriefKpi({ id, days, icon, fallback }: { id: string; days: number; icon: React.ReactNode; fallback: string }) {
  const q = useBrief(days)
  if (!q.data) return <Skeleton className="h-36" />
  const k = q.data.kpis.find((x) => x.id === id)
  if (!k) return <StatCard label={fallback} value="—" icon={icon} />
  return <StatCard label={k.label} value={k.value} icon={icon} tone={k.tone} delta={k.delta ?? undefined} spark={k.spark} to={k.to} hint={`vs previous ${days} days`} />
}

export function TodoWidget({ days }: { days: number }) {
  const q = useBrief(days)
  const items = q.data?.actions ?? []
  return <WidgetCard title="What to do first" subtitle="Ranked by urgency, using fixed rules">
    {!q.data ? <Skeleton className="h-40" /> : !items.length ? <WidgetEmpty icon={<PartyPopper />} text="Nothing urgent — you’re on top of things." /> : <div className="divide-y divide-border">{items.slice(0, 6).map((a) => (
      <ListRow key={a.id} icon={a.score >= 90 ? <AlertTriangle /> : <ListChecks />} tone={a.score >= 90 ? 'danger' : a.score >= 70 ? 'warning' : 'brand'} title={a.title} sub={a.why} to={a.to} />))}</div>}
  </WidgetCard>
}

export function AttentionWidget({ days }: { days: number }) {
  const q = useBrief(days)
  const items = q.data?.attention ?? []
  return <WidgetCard title="Needs attention" subtitle={`${items.reduce((a, x) => a + x.count, 0)} open items`}>
    {!q.data ? <Skeleton className="h-40" /> : !items.length ? <WidgetEmpty icon={<Check />} text="All clear." /> : <div className="divide-y divide-border">{items.map((a) => (
      <Link key={a.id} to={a.to} className="-mx-2 flex items-center gap-3 rounded-lg px-2 py-2 text-[13px] transition-colors hover:bg-muted/60">
        <CircleDot className={cn('size-3.5 shrink-0', a.tone === 'danger' ? 'text-danger' : a.tone === 'warning' ? 'text-warning' : 'text-info')} />
        <span className="flex-1">{a.label}</span><span className="font-semibold tabular-nums">{a.count}</span><ChevronRight className="size-4 text-muted-foreground" />
      </Link>))}</div>}
  </WidgetCard>
}

export function SetupWidget() {
  const q = useBrief(30)
  const s = q.data?.setup ?? []
  const done = s.filter((x) => x.done).length
  const next = s.find((x) => !x.done)
  return <WidgetCard title={`Getting started: ${done} of ${s.length} done`} subtitle={next ? `Next: ${next.label}` : 'All set up'}>
    <Progress value={(done / Math.max(1, s.length)) * 100} className="mb-3" />
    <div className="flex flex-wrap gap-1.5">{s.map((x) => <Link key={x.id} to={x.to} className={cn('inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs', x.done ? 'border-success/30 bg-success/8 text-success' : 'border-border-strong hover:bg-muted')}>{x.done ? <Check className="size-3" /> : <Rocket className="size-3" />}{x.label}</Link>)}</div>
  </WidgetCard>
}

export function UpcomingWidget() {
  const q = useQuery({ queryKey: ['calendar-upcoming'], queryFn: () => api.get<{ upcoming: CalendarEvent[] }>('/calendar') })
  const list = q.data?.upcoming ?? []
  return <WidgetCard title="Coming up" subtitle="Events, exams, holidays and PTMs" to="/calendar">
    {!list.length ? <WidgetEmpty icon={<CalendarDays />} text="Nothing scheduled." /> : <div className="space-y-1">{list.slice(0, 5).map((e) => (
      <Link key={e.id} to="/calendar" className="-mx-2 flex items-center gap-3 rounded-lg px-2 py-1.5 hover:bg-muted/60">
        <span className="flex w-11 shrink-0 flex-col items-center rounded-lg border border-border py-1 leading-none"><span className="text-[10px] uppercase text-muted-foreground">{new Date(e.date + 'T12:00:00').toLocaleDateString('en', { month: 'short' })}</span><span className="text-base font-semibold">{Number(e.date.slice(8))}</span></span>
        <span className="min-w-0 flex-1"><span className="block truncate text-[13px] font-medium">{e.title}</span><span className="text-xs text-muted-foreground">{e.kind.toLowerCase()}</span></span>
      </Link>))}</div>}
  </WidgetCard>
}

export function NoticesWidget() {
  const f = useFormat()
  const q = useQuery({ queryKey: ['announcements'], queryFn: () => api.get<{ id: string; title: string; body: string; createdAt: string; read: boolean }[]>('/announcements') })
  const list = (q.data ?? []).slice(0, 4)
  return <WidgetCard title="Notices" to="/communication">
    {!list.length ? <WidgetEmpty icon={<Megaphone />} text="No notices." /> : <div className="divide-y divide-border">{list.map((a) => <ListRow key={a.id} icon={<Megaphone />} tone={a.read ? 'brand' : 'info'} title={a.title} sub={`${f.date(a.createdAt, { day: 'numeric', month: 'short' })} · ${a.body}`} to="/communication" />)}</div>}
  </WidgetCard>
}

export function InboxWidget() {
  const f = useFormat()
  const q = useQuery({ queryKey: ['messages'], queryFn: () => api.get<ThreadRow[]>('/messages') })
  const list = (q.data ?? []).slice(0, 4)
  return <WidgetCard title="Messages" to="/communication?tab=messages">
    {!list.length ? <WidgetEmpty icon={<MessageSquare />} text="No messages." /> : <div className="divide-y divide-border">{list.map((t) => <ListRow key={t.id} icon={<MessageSquare />} tone={t.unread ? 'info' : 'brand'} title={t.with.map((w) => w.name).join(', ')} sub={t.last?.body ?? t.subject} right={t.last && <span className="text-xs text-muted-foreground">{f.date(t.last.at, { day: 'numeric', month: 'short' })}</span>} to="/communication?tab=messages" />)}</div>}
  </WidgetCard>
}

export function AuditWidget({ items }: { items: AuditEntry[] }) {
  const f = useFormat()
  return <WidgetCard title="Recent activity" to="/audit">
    {!items.length ? <WidgetEmpty icon={<ScrollText />} text="No activity yet." /> : <div className="divide-y divide-border">{items.slice(0, 6).map((a) => <ListRow key={a.id} icon={<ScrollText />} title={a.action} sub={`${a.actor} · ${f.date(a.at, { dateStyle: 'medium', timeStyle: 'short' })}`} />)}</div>}
  </WidgetCard>
}

/** Wraps an existing dashboard block (that brings its own heading) so it can live in the widget grid. */
export function Block({ children }: { children: React.ReactNode }) {
  return <div className="h-full [&>section]:mb-0">{children}</div>
}

type ResultReport = { overall: number | null; overallGrade: string | null; gpa: number | null; gpaLabel: string | null; term: string; rows: { courseName: string; percent: number | null }[] }
/** Subject marks from the same report as the “Latest results” card, so the chart and the card always agree. */
export function SubjectMarksWidget({ learnerId }: { learnerId: string }) {
  const q = useQuery({ queryKey: ['results', learnerId], queryFn: () => api.get<ResultReport>(`/results/${learnerId}`) })
  const r = q.data
  const data = (r?.rows ?? []).filter((x) => x.percent !== null).map((x) => ({ label: x.courseName, value: x.percent! }))
  return <WidgetCard title="Marks by subject" subtitle={r?.overall != null ? `${r.term ? `${r.term} · ` : ''}${r.overall}% overall · ${r.gpa !== null ? `${r.gpaLabel ?? 'GPA'} ${r.gpa}` : `grade ${r.overallGrade}`}` : 'Published assessments'} to="/results">
    {!q.data ? <Skeleton className="h-40" /> : !data.length ? <WidgetEmpty icon={<BarChart3 />} text="Subject results appear once published." /> : <HBarChart data={data} percent name="Score" />}
  </WidgetCard>
}

type FocusData = { focus: { topicId: string; subject: string; topic: string; pct: number; tips: string[] }[]; strengths: { subject: string; topic: string; pct: number }[]; warnings: { text: string }[] }
/** Top topics to work on (and the best strength) from the Growth engine, linking to the full Growth page. */
export function FocusWidget({ learnerId }: { learnerId: string }) {
  const q = useQuery({ queryKey: ['mastery', learnerId], queryFn: () => api.get<FocusData>(`/mastery/${learnerId}`) })
  const d = q.data
  return <WidgetCard title="Where to focus" subtitle="Topics to work on, from every test and practice" to="/growth">
    {!d ? <Skeleton className="h-40" /> : <div className="space-y-2">
      {d.warnings[0] && <p className="rounded-lg bg-warning/10 px-2.5 py-1.5 text-xs text-warning">{d.warnings[0].text}</p>}
      {!d.focus.length ? <WidgetEmpty icon={<PartyPopper />} text="No weak topics right now." /> : <div className="divide-y divide-border">{d.focus.map((f) => <ListRow key={f.topicId} icon={<AlertTriangle />} tone={f.pct < 50 ? 'danger' : 'warning'} title={`${f.topic} · ${Math.round(f.pct)}%`} sub={`${f.subject} · ${f.tips[0]}`} to="/growth" />)}</div>}
      {d.strengths[0] && <p className="text-xs text-muted-foreground">Strongest: <span className="font-medium text-success">{d.strengths[0].topic}</span> ({d.strengths[0].subject}, {Math.round(d.strengths[0].pct)}%)</p>}
    </div>}
  </WidgetCard>
}

type ExamsLite = { items: { entered: number; expected: number; status: string }[] }
/** Marks-entry progress across open assessments (for the home right panel). */
export function useMarksProgress(enabled = true) {
  const q = useQuery({ queryKey: ['exams'], queryFn: () => api.get<ExamsLite>('/exams'), enabled })
  const open = (q.data?.items ?? []).filter((e) => e.status !== 'SCHEDULED')
  const exp = open.reduce((a, e) => a + e.expected, 0); const ent = open.reduce((a, e) => a + e.entered, 0)
  return exp ? Math.round((ent / exp) * 100) : null
}
type MasteryLite = { subjects: { name: string; pct: number | null; topics: { pct: number | null }[] }[]; focus: { topic: string }[] }
/** Subject progress and topic counts for a learner (home banner and right panel). */
export function useLearnerProgress(learnerId: string | undefined) {
  const q = useQuery({ queryKey: ['mastery', learnerId], queryFn: () => api.get<MasteryLite>(`/mastery/${learnerId}`), enabled: !!learnerId })
  const subjects = q.data?.subjects ?? []
  const topics = subjects.flatMap((s) => s.topics.filter((t) => t.pct !== null))
  return { progress: subjects.map((s) => ({ label: s.name, pct: s.pct })), strong: topics.filter((t) => (t.pct ?? 0) >= 75).length, assessed: topics.length, focus: q.data?.focus[0]?.topic.replace(/\s*\(.*\)/, '') ?? null }
}
