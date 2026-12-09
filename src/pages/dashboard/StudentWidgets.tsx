import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ArrowDownRight, ArrowUpRight, Check, ChevronRight, MapPin } from 'lucide-react'
import type { DashboardExtrasLearner, SlotRow } from '@/lib/apiTypes'
import { useSession } from '@/lib/session'
import { cn } from '@/lib/utils'
import { Skeleton } from '@/components/ui'
import { stagger } from '@/components/motion'
import { subjectEmoji } from '@/components/ReportCardView'
import { WidgetCard } from '@/components/WidgetBoard'
import { useExtras } from './Extras'
import { useBrief } from './widgets'

type Look = { emoji: string; tint: string; ring: string }
const LOOK: Record<string, Look> = {
  att: { emoji: '📅', tint: 'from-emerald-50 to-card dark:from-emerald-950/30', ring: 'bg-emerald-100 dark:bg-emerald-900/40' },
  due: { emoji: '📝', tint: 'from-amber-50 to-card dark:from-amber-950/30', ring: 'bg-amber-100 dark:bg-amber-900/40' },
  fees: { emoji: '💳', tint: 'from-rose-50 to-card dark:from-rose-950/30', ring: 'bg-rose-100 dark:bg-rose-900/40' },
  results: { emoji: '🏆', tint: 'from-indigo-50 to-card dark:from-indigo-950/30', ring: 'bg-indigo-100 dark:bg-indigo-900/40' },
}

/** A colourful at-a-glance tile: emoji badge, big value, change chip and a short hint. */
function GlanceTile({ look, label, value, delta, hint, to, i }: { look: Look; label: string; value: string; delta?: { text: string; good: boolean | null } | null; hint?: string; to?: string; i: number }) {
  const body = (
    <div className={cn('anim-rise lift group flex h-full flex-col rounded-2xl border border-border/70 bg-gradient-to-br p-4 shadow-sm', look.tint)} style={stagger(i)}>
      <div className="flex items-center gap-2.5">
        <span className={cn('hover-wiggle grid size-10 place-items-center rounded-xl text-xl', look.ring)}>{look.emoji}</span>
        <p className="min-w-0 flex-1 truncate text-[13px] font-medium text-muted-foreground">{label}</p>
        {to && <ChevronRight className="size-4 text-muted-foreground/60 transition-transform group-hover:translate-x-0.5 rtl:rotate-180" />}
      </div>
      <p className="mt-3 text-[26px] font-semibold leading-none tracking-tight tabular-nums">{value}</p>
      <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
        {delta && <span className={cn('inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 font-semibold', delta.good === true ? 'bg-success/12 text-success' : delta.good === false ? 'bg-danger/10 text-danger' : 'bg-muted text-muted-foreground')}>{delta.good === false ? <ArrowDownRight className="size-3" /> : <ArrowUpRight className="size-3" />}{delta.text}</span>}
        {hint && <span className="truncate">{hint}</span>}
      </div>
    </div>
  )
  return to ? <Link to={to} className="block h-full rounded-2xl focus-visible:outline-2 focus-visible:outline-brand">{body}</Link> : body
}

export function StudentKpi({ id, days, fallback, i }: { id: 'att' | 'due' | 'fees'; days: number; fallback: string; i: number }) {
  const q = useBrief(days)
  if (!q.data) return <Skeleton className="h-32 rounded-2xl" />
  const k = q.data.kpis.find((x) => x.id === id)
  return <GlanceTile look={LOOK[id]} label={k?.label ?? fallback} value={k?.value ?? '—'} delta={k?.delta} hint={`last ${days} days`} to={k?.to} i={i} />
}

export function StudentResultsKpi({ learnerId, i }: { learnerId: string; i: number }) {
  const q = useExtras()
  if (!q.data) return <Skeleton className="h-32 rounded-2xl" />
  const c = (q.data as DashboardExtrasLearner).children?.find((x) => x.learnerId === learnerId)
  return <GlanceTile look={LOOK.results} label="Latest results" value={c?.overall == null ? '—' : `${c.overall}%`} hint={c?.overallGrade ? `${c.gpaLabel ?? 'Grade'} ${c.gpa ?? c.overallGrade}${c.rank ? ` · rank ${c.rank}/${c.classSize}` : ''}` : 'No results yet'} to="/results" i={i} />
}

const ACTION_EMOJI: [RegExp, string][] = [[/submit|upload/i, '📤'], [/quiz|check|test|take/i, '🧠'], [/pay|fee/i, '💳'], [/read|book/i, '📖'], [/sign/i, '✍️'], [/watch|lesson/i, '🎬']]
const dayDiff = (iso: string, today: Date) => Math.round((Date.parse(iso) - Date.parse(today.toISOString().slice(0, 10))) / 86400_000)
function dueChip(n: number) {
  if (n < 0) return { text: 'Overdue', cls: 'bg-danger/10 text-danger' }
  if (n === 0) return { text: 'Due today', cls: 'bg-danger/10 text-danger' }
  if (n === 1) return { text: 'Tomorrow', cls: 'bg-coral-soft text-coral' }
  return { text: `In ${n} days`, cls: n <= 3 ? 'bg-warning/12 text-warning' : 'bg-muted text-muted-foreground' }
}

/** “What to do first” for students: an emoji per kind of task and a plain due chip instead of a raw date. */
export function StudentTodo({ days }: { days: number }) {
  const q = useBrief(days)
  const [today] = useState(() => new Date())
  const items = q.data?.actions ?? []
  return (
    <WidgetCard title="What to do first" subtitle={items.length ? `${items.length} thing${items.length > 1 ? 's' : ''} waiting · most urgent first` : 'Most urgent first'}>
      {!q.data ? <Skeleton className="h-40" /> : !items.length ? <p className="rounded-xl bg-success/8 px-3 py-8 text-center text-sm text-success">🎉 Nothing urgent — you’re on top of things.</p> : (
        <ul className="space-y-2">{items.slice(0, 5).map((a, i) => {
          const date = a.why.match(/\d{4}-\d{2}-\d{2}/)?.[0]
          const chip = date ? dueChip(dayDiff(date, today)) : a.score >= 90 ? { text: 'Urgent', cls: 'bg-danger/10 text-danger' } : null
          const sub = a.why.replace(/\s*·?\s*due \d{4}-\d{2}-\d{2}/, '')
          return (
            <li key={a.id} className="anim-rise" style={stagger(i)}>
              <Link to={a.to} className="group flex items-center gap-3 rounded-xl border border-border/70 bg-card px-3 py-2.5 transition-colors hover:border-brand/40 hover:bg-brand-soft/40">
                <span className="hover-wiggle grid size-9 shrink-0 place-items-center rounded-xl bg-muted/70 text-lg">{ACTION_EMOJI.find(([re]) => re.test(a.title))?.[1] ?? '✅'}</span>
                <span className="min-w-0 flex-1"><span className="block truncate text-[13px] font-medium">{a.title}</span><span className="block truncate text-xs text-muted-foreground">{sub}</span></span>
                {chip && <span className={cn('shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold', chip.cls)}>{chip.text}</span>}
                <ChevronRight className="size-4 shrink-0 text-muted-foreground/60 transition-transform group-hover:translate-x-0.5 rtl:rotate-180" />
              </Link>
            </li>
          )
        })}</ul>
      )}
    </WidgetCard>
  )
}

/** Today’s classes as a timeline: done, now and up next at a glance. */
export function StudentClasses({ classes }: { classes: SlotRow[] }) {
  const { me } = useSession()
  const [now] = useState(() => new Date())
  const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
  const periods = me?.periods ?? []
  const rows = classes.map((c) => { const p = periods.find((x) => x.no === c.period); return { c, p, state: !p ? 'later' : p.end <= hhmm ? 'done' : p.start <= hhmm ? 'now' : 'later' } as const })
  const nextId = rows.find((r) => r.state === 'later')?.c.id
  const done = rows.filter((r) => r.state === 'done').length
  let content: ReactNode
  if (!classes.length) content = <p className="rounded-xl bg-muted/40 px-3 py-8 text-center text-sm text-muted-foreground">🎈 No classes today.</p>
  else content = (
    <>
      <div className="mb-3 flex items-center gap-2 text-xs text-muted-foreground">
        <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted"><span className="anim-fill block h-full rounded-full bg-brand" style={{ width: `${(done / classes.length) * 100}%` }} /></span>
        <span className="tabular-nums">{done}/{classes.length} done</span>
      </div>
      <ol className="relative space-y-1.5 before:absolute before:inset-y-3 before:start-[3.4rem] before:w-px before:bg-border">
        {rows.map(({ c, p, state }, i) => (
          <li key={c.id} className="anim-rise relative flex items-center gap-3" style={stagger(i)}>
            <span className={cn('w-11 shrink-0 text-end text-xs tabular-nums', state === 'now' ? 'font-semibold text-brand' : 'text-muted-foreground')}>{p?.start ?? `P${c.period}`}</span>
            <span className={cn('relative z-10 grid size-3 shrink-0 place-items-center rounded-full ring-4 ring-card', state === 'done' ? 'bg-success' : state === 'now' ? 'bg-brand' : 'bg-border-strong')}>{state === 'now' && <span className="absolute inset-0 animate-ping rounded-full bg-brand/60" />}</span>
            <div className={cn('flex min-w-0 flex-1 items-center gap-2.5 rounded-xl px-2.5 py-2 transition-colors', state === 'now' ? 'bg-brand-soft ring-1 ring-brand/30' : 'hover:bg-muted/50', state === 'done' && 'opacity-60')}>
              <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-card text-base shadow-sm">{subjectEmoji(c.courseName)}</span>
              <span className="min-w-0 flex-1"><span className="block truncate text-[13px] font-medium">{c.courseName}</span><span className="block truncate text-[11px] text-muted-foreground">{c.staffName} · <MapPin className="inline size-3 -translate-y-px" /> {c.room}</span></span>
              {state === 'now' ? <span className="rounded-full bg-brand px-2 py-0.5 text-[10px] font-semibold text-white">Now</span> : c.id === nextId ? <span className="rounded-full bg-brand-soft px-2 py-0.5 text-[10px] font-semibold text-brand">Up next</span> : state === 'done' ? <Check className="size-4 text-success" /> : null}
            </div>
          </li>
        ))}
      </ol>
    </>
  )
  return <WidgetCard title="Today’s classes" subtitle={now.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })} to="/timetable">{content}</WidgetCard>
}
