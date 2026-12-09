import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { AlertTriangle, ArrowDownRight, ArrowRight, ArrowUpRight, Lightbulb, Minus } from 'lucide-react'
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'
import { Skeleton } from '@/components/ui'
import { Ring, stagger } from '@/components/motion'
import { subjectEmoji } from '@/components/ReportCardView'

type Topic = { id: string; name: string; pct: number | null; classAvg: number | null }
type Mastery = {
  subjects: { courseId: string; name: string; pct: number | null; series: { name: string; pct: number }[]; topics: Topic[] }[]
  focus: { topicId: string; subject: string; topic: string; pct: number; classAvg: number | null; tips: string[] }[]
  strengths: { subject: string; topic: string; pct: number; classAvg: number | null }[]
  warnings: { text: string }[]
  areas: { id: string; label: string; value: number | null; evidence: string }[]
}

const AREA: Record<string, { emoji: string; color: string; tint: string }> = {
  academic: { emoji: '📚', color: 'var(--brand)', tint: 'bg-brand-soft' },
  activities: { emoji: '🏅', color: '#0ea5e9', tint: 'bg-sky-50 dark:bg-sky-950/30' },
  physical: { emoji: '⚽', color: '#10b981', tint: 'bg-emerald-50 dark:bg-emerald-950/30' },
  creative: { emoji: '🎨', color: '#f59e0b', tint: 'bg-amber-50 dark:bg-amber-950/30' },
  social: { emoji: '🤝', color: '#ec4899', tint: 'bg-pink-50 dark:bg-pink-950/30' },
  discipline: { emoji: '⏰', color: '#8b5cf6', tint: 'bg-violet-50 dark:bg-violet-950/30' },
}
const band = (p: number) => p >= 85 ? { label: 'Excellent', cls: 'bg-success/12 text-success', bar: 'bg-success' } : p >= 70 ? { label: 'Good', cls: 'bg-brand-soft text-brand', bar: 'bg-brand' } : p >= 55 ? { label: 'Keep going', cls: 'bg-warning/12 text-warning', bar: 'bg-warning' } : { label: 'Needs work', cls: 'bg-danger/10 text-danger', bar: 'bg-danger' }

/** The student’s learning snapshot: 360° areas, what they’re good at, what needs work (with tips) and every subject at a glance. */
export function StudentSnapshot({ learnerId }: { learnerId: string }) {
  const q = useQuery({ queryKey: ['mastery', learnerId], queryFn: () => api.get<Mastery>(`/mastery/${learnerId}`) })
  if (!q.data) return <div className="mb-6 grid gap-4 lg:grid-cols-3"><Skeleton className="h-64" /><Skeleton className="h-64" /><Skeleton className="h-64" /></div>
  const m = q.data
  const subjects = m.subjects.filter((s) => s.pct !== null)
  return (
    <section className="mb-7" aria-label="How I’m doing">
      <div className="mb-3 flex items-end justify-between gap-2">
        <div><h2 className="text-lg font-semibold">How I’m doing</h2><p className="text-[13px] text-muted-foreground">From every test, practice and activity this year</p></div>
        <Link to="/growth" className="flex items-center gap-1 text-[13px] font-medium text-brand hover:underline">My growth<ArrowRight className="size-3.5 rtl:rotate-180" /></Link>
      </div>

      {m.warnings[0] && <p className="anim-rise mb-4 flex items-start gap-2 rounded-xl border border-warning/30 bg-warning/8 px-3 py-2 text-[13px] text-warning"><AlertTriangle className="mt-0.5 size-4 shrink-0" /><span><b>Heads up:</b> {m.warnings[0].text}</span></p>}

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="anim-rise rounded-2xl border border-border bg-card p-5 shadow-sm" style={stagger(3)}>
          <Header emoji="💪" title="I’m good at" sub="My strongest topics" tint="bg-success/12" />
          {!m.strengths.length ? <Empty text="Keep taking tests: your strong topics will show here." /> : (
            <ul className="space-y-3">{m.strengths.map((s, i) => (
              <li key={s.topic} className="anim-rise" style={stagger(i + 4)}>
                <div className="flex items-center gap-2.5">
                  <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-success/10 text-lg">{subjectEmoji(s.subject)}</span>
                  <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{s.topic}</p><p className="truncate text-xs text-muted-foreground">{s.subject}{s.classAvg !== null && s.pct > s.classAvg ? ` · ${Math.round(s.pct - s.classAvg)} pts above class` : ''}</p></div>
                  <span className="text-sm font-semibold tabular-nums text-success">{Math.round(s.pct)}%</span>
                </div>
                <Bar pct={s.pct} cls="bg-success" i={i} />
              </li>
            ))}</ul>
          )}
        </div>

        <div className="anim-rise rounded-2xl border border-border bg-card p-5 shadow-sm" style={stagger(4)}>
          <Header emoji="🎯" title="Needs improvement" sub="Practise these next" tint="bg-coral-soft" action={m.focus.length > 0 && <Link to="/growth" aria-label="Practise these topics" title="Practise these topics" className="grid size-8 shrink-0 place-items-center rounded-full bg-brand text-white transition hover:scale-105"><ArrowRight className="size-4 rtl:rotate-180" /></Link>} />
          {!m.focus.length ? <Empty text="🎉 No weak topics right now. Great work!" /> : (
            <ul className="space-y-3">{m.focus.map((f, i) => (
              <li key={f.topicId} className="anim-rise rounded-xl bg-muted/40 p-2.5" style={stagger(i + 5)}>
                <div className="flex items-center gap-2.5">
                  <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-card text-lg shadow-sm">{subjectEmoji(f.subject)}</span>
                  <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{f.topic}</p><p className="truncate text-xs text-muted-foreground">{f.subject}{f.classAvg !== null ? ` · class ${Math.round(f.classAvg)}%` : ''}</p></div>
                  <span className={cn('text-sm font-semibold tabular-nums', f.pct < 50 ? 'text-danger' : 'text-warning')}>{Math.round(f.pct)}%</span>
                </div>
                <Bar pct={f.pct} cls={f.pct < 50 ? 'bg-danger' : 'bg-warning'} i={i} marker={f.classAvg} />
                {f.tips[0] && <p className="mt-1.5 flex gap-1.5 text-xs text-muted-foreground" title={f.tips[0]}><Lightbulb className="mt-px size-3.5 shrink-0 text-amber-500" /><span className="line-clamp-1">{f.tips[0]}</span></p>}
              </li>
            ))}</ul>
          )}
        </div>

        <div className="anim-rise rounded-2xl border border-border bg-card p-5 shadow-sm" style={stagger(5)}>
          <Header emoji="📊" title="My subjects" sub="Score and how it’s moving" tint="bg-brand-soft" />
          {!subjects.length ? <Empty text="No marks yet this year." /> : (
            <ul className="space-y-2">{subjects.map((s, i) => {
              const p = Math.round(s.pct!)
              const b = band(p)
              const [prev, last] = s.series.slice(-2)
              const delta = prev && last ? Math.round(last.pct - prev.pct) : 0
              return (
                <li key={s.courseId} className="anim-rise flex items-center gap-2.5 rounded-xl px-1 py-1" style={stagger(i + 6)}>
                  <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-muted/60 text-lg">{subjectEmoji(s.name)}</span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5"><p className="truncate text-sm font-medium">{s.name}</p><span className={cn('shrink-0 rounded-full px-1.5 py-px text-[10px] font-semibold', b.cls)}>{b.label}</span></div>
                    <Bar pct={p} cls={b.bar} i={i} thin />
                  </div>
                  <div className="w-14 text-end"><p className="text-sm font-semibold tabular-nums">{p}%</p>
                    <p className={cn('flex items-center justify-end gap-0.5 text-[11px] tabular-nums', delta > 2 ? 'text-success' : delta < -2 ? 'text-danger' : 'text-muted-foreground')}>{delta > 2 ? <ArrowUpRight className="size-3" /> : delta < -2 ? <ArrowDownRight className="size-3" /> : <Minus className="size-3" />}{Math.abs(delta) > 2 ? Math.abs(delta) : 'steady'}</p>
                  </div>
                </li>
              )
            })}</ul>
          )}
        </div>
      </div>
      {m.areas.length > 0 && (
        <div className="mt-4 grid grid-cols-3 gap-2 md:grid-cols-6 xl:hidden">
          {m.areas.map((a, i) => { const look = AREA[a.id] ?? AREA.academic; return (
            <div key={a.id} title={a.evidence} className={cn('anim-rise flex flex-col items-center gap-1 rounded-2xl p-2.5 text-center', look.tint)} style={stagger(i)}>
              <Ring pct={a.value ?? 0} size={40} stroke={4} color={look.color}><span className="text-sm">{look.emoji}</span></Ring>
              <p className="text-sm font-semibold tabular-nums">{a.value === null ? '—' : `${Math.round(a.value)}%`}</p>
              <p className="w-full truncate text-[11px] text-muted-foreground">{a.label === 'Social & emotional' ? 'Social' : a.label}</p>
            </div>
          ) })}
        </div>
      )}

    </section>
  )
}

function Header({ emoji, title, sub, tint, action }: { emoji: string; title: string; sub: string; tint: string; action?: React.ReactNode }) {
  return <div className="mb-4 flex items-center gap-3"><span className={cn("grid size-10 shrink-0 place-items-center rounded-xl text-xl", tint)}>{emoji}</span><div className="min-w-0 flex-1"><p className="font-semibold leading-tight">{title}</p><p className="text-xs text-muted-foreground">{sub}</p></div>{action}</div>
}
function Empty({ text }: { text: string }) { return <p className="rounded-xl bg-muted/40 px-3 py-6 text-center text-[13px] text-muted-foreground">{text}</p> }
function Bar({ pct, cls, i, marker, thin }: { pct: number; cls: string; i: number; marker?: number | null; thin?: boolean }) {
  return (
    <div className={cn('relative mt-1.5 overflow-hidden rounded-full bg-muted', thin ? 'h-1' : 'h-1.5')}>
      <span className={cn('anim-fill block h-full rounded-full', cls)} style={{ width: `${Math.min(100, Math.max(0, pct))}%`, ...stagger(i + 2) }} />
      {marker != null && <span className="absolute inset-y-0 w-0.5 bg-foreground/40" style={{ left: `${marker}%` }} title={`Class average ${Math.round(marker)}%`} />}
    </div>
  )
}

const stars = (p: number) => (p >= 85 ? 3 : p >= 65 ? 2 : 1)
const KID_TIPS = ['Practise for 10 minutes with a grown-up 🧑‍🏫', 'Try it again tomorrow — you’ve got this! 💪', 'Ask your teacher to show you once more 🙋']

/** Child-friendly snapshot (under 11): stars instead of percentages, big emoji, kind words. */
export function KidsSnapshot({ learnerId }: { learnerId: string }) {
  const q = useQuery({ queryKey: ['mastery', learnerId], queryFn: () => api.get<Mastery>(`/mastery/${learnerId}`) })
  if (!q.data) return <Skeleton className="h-64 rounded-3xl" />
  const m = q.data
  const subjects = m.subjects.filter((s) => s.pct !== null)
  const Stars = ({ n, size = 'size-5' }: { n: number; size?: string }) => <span className="flex gap-0.5" aria-label={`${n} of 3 stars`}>{[1, 2, 3].map((i) => <span key={i} className={cn(size, 'anim-pop grid place-items-center leading-none', i > n && 'opacity-25 grayscale')} style={stagger(i)}>⭐</span>)}</span>
  return (
    <section className="space-y-4">
      <h2 className="text-2xl font-bold">How am I doing? 🌈</h2>
      <div className="grid gap-4 md:grid-cols-2">
        <div className="anim-rise rounded-3xl bg-gradient-to-br from-emerald-100 to-emerald-50 p-5 shadow-sm dark:from-emerald-950/40 dark:to-emerald-950/10" style={stagger(0)}>
          <p className="mb-3 text-xl font-bold">I’m a star at 🌟</p>
          {!m.strengths.length ? <p className="text-lg text-muted-foreground">Keep learning — your stars are on the way! ✨</p> : (
            <ul className="space-y-2.5">{m.strengths.map((s, i) => (
              <li key={s.topic} className="anim-rise lift flex items-center gap-3 rounded-2xl bg-white/80 p-3 shadow-sm dark:bg-card" style={stagger(i + 1)}>
                <span className="hover-wiggle text-3xl">{subjectEmoji(s.subject)}</span>
                <div className="min-w-0 flex-1"><p className="truncate text-lg font-bold leading-tight">{s.topic}</p><p className="text-sm text-muted-foreground">{s.subject}</p></div>
                <Stars n={stars(s.pct)} />
              </li>
            ))}</ul>
          )}
        </div>
        <div className="anim-rise rounded-3xl bg-gradient-to-br from-amber-100 to-orange-50 p-5 shadow-sm dark:from-amber-950/40 dark:to-amber-950/10" style={stagger(1)}>
          <p className="mb-3 text-xl font-bold">Let’s practise 🌱</p>
          {!m.focus.length ? <p className="text-lg text-muted-foreground">🎉 Nothing to practise right now. Super work!</p> : (
            <ul className="space-y-2.5">{m.focus.map((f, i) => (
              <li key={f.topicId} className="anim-rise rounded-2xl bg-white/80 p-3 shadow-sm dark:bg-card" style={stagger(i + 2)}>
                <div className="flex items-center gap-3">
                  <span className="text-3xl">{subjectEmoji(f.subject)}</span>
                  <div className="min-w-0 flex-1"><p className="truncate text-lg font-bold leading-tight">{f.topic}</p><p className="text-sm text-muted-foreground">{f.subject}</p></div>
                  <Stars n={stars(f.pct)} />
                </div>
                <p className="mt-2 rounded-xl bg-amber-50 px-3 py-1.5 text-sm dark:bg-amber-950/30">💡 {KID_TIPS[i % KID_TIPS.length]}</p>
              </li>
            ))}</ul>
          )}
        </div>
      </div>
      {subjects.length > 0 && (
        <div className="anim-rise rounded-3xl border-2 border-dashed border-brand/30 bg-card p-5" style={stagger(3)}>
          <p className="mb-3 text-xl font-bold">My subjects 📚</p>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">{subjects.map((s, i) => (
            <div key={s.courseId} className="anim-pop lift group flex flex-col items-center gap-1.5 rounded-2xl bg-brand-soft/60 p-4 text-center" style={stagger(i + 4)}>
              <span className="hover-wiggle text-4xl">{subjectEmoji(s.name)}</span>
              <p className="text-base font-bold leading-tight">{s.name}</p>
              <Stars n={stars(s.pct!)} size="size-4" />
            </div>
          ))}</div>
          <p className="mt-3 text-sm text-muted-foreground">⭐⭐⭐ super · ⭐⭐ good · ⭐ keep practising</p>
        </div>
      )}
    </section>
  )
}
