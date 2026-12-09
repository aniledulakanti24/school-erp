import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Search, Star } from 'lucide-react'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/queries'
import { useFormat, useMe } from '@/lib/session'
import { cn } from '@/lib/utils'
import { APPRAISAL_LABEL, RATING_LABEL, type Appraisal, type AppraisalStatus } from '@/lib/peopleTypes'
import { Avatar, Button, Card, Dialog, EmptyState, Input, PageHeader, Skeleton, useToast } from '@/components/ui'
import { CountUp, Ring, stagger } from '@/components/motion'

type Row = Appraisal & { name: string; designation: string; department: string; facts: { attendancePct: number | null; lateDays: number; leaveDays: number } }
type Data = { cycle: string; mine: Row | null; all: Row[] }
const TONE: Record<AppraisalStatus, string> = { NOT_STARTED: 'bg-muted text-muted-foreground', SELF_REVIEW: 'bg-info/12 text-info', MANAGER_REVIEW: 'bg-warning/15 text-warning', COMPLETED: 'bg-success/12 text-success' }
const GOAL_EMOJI = ['📈', '📝', '⏰', '🎓', '🤝']
const scoreTone = (s: number) => (s >= 4.5 ? 'text-success' : s >= 3.5 ? 'text-brand' : s >= 2.5 ? 'text-warning' : 'text-danger')

/** Yearly staff appraisals: weighted goals, a self review, then the reviewer’s ratings and a final score. */
export default function AppraisalsPage() {
  const { user } = useMe()
  const q = useQuery({ queryKey: ['appraisals'], queryFn: () => api.get<Data>('/hr/appraisals') })
  const [open, setOpen] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState<AppraisalStatus | 'ALL'>('ALL')
  const admin = user.role === 'INST_ADMIN'
  if (!q.data) return <><PageHeader title="Appraisals" /><Skeleton className="h-96" /></>
  const d = q.data
  const all = [...d.all, ...(d.mine && !d.all.some((a) => a.id === d.mine!.id) ? [d.mine] : [])]
  const current = all.find((a) => a.id === open)
  if (!admin) return (
    <>
      <PageHeader title="My appraisal" crumbs={[{ label: 'My HR' }, { label: 'Appraisal' }]} description="Your goals, ratings and feedback for this year" />
      {d.mine ? <AppraisalForm a={d.mine} asReviewer={false} hero /> : <Card><EmptyState title="No appraisal for your account" /></Card>}
    </>
  )
  const count = (s: AppraisalStatus) => d.all.filter((a) => a.status === s).length
  const done = d.all.filter((a) => a.final)
  const avg = done.length ? Math.round((done.reduce((s, a) => s + a.final!, 0) / done.length) * 10) / 10 : null
  const rows = d.all.filter((a) => (status === 'ALL' || a.status === status) && (!search || `${a.name} ${a.department}`.toLowerCase().includes(search.toLowerCase())))
  return (
    <>
      <PageHeader title="Appraisals" crumbs={[{ label: 'HR & payroll' }, { label: 'Appraisals' }]} description={`Cycle ${d.cycle} · staff rate themselves first, then you review and complete`} />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-5">
        {([['⏳', 'Not started', 'NOT_STARTED', 'bg-muted/70'], ['✍️', 'Self review', 'SELF_REVIEW', 'bg-info/10'], ['📋', 'Waiting for you', 'MANAGER_REVIEW', 'bg-warning/10'], ['✅', 'Completed', 'COMPLETED', 'bg-success/10']] as const).map(([e, l, s, cls], i) => (
          <button key={s} onClick={() => setStatus(status === s ? 'ALL' : s)} className={cn('anim-rise flex cursor-pointer items-center gap-3 rounded-2xl p-3 text-start transition', cls, status === s && 'ring-2 ring-brand/40')} style={stagger(i)}>
            <span className="grid size-10 place-items-center rounded-xl bg-card text-lg shadow-sm">{e}</span><div><p className="text-xl font-semibold tabular-nums"><CountUp value={count(s)} /></p><p className="text-xs text-muted-foreground">{l}</p></div>
          </button>
        ))}
        <div className="anim-rise col-span-2 flex items-center gap-3 rounded-2xl bg-brand-soft p-3 lg:col-span-1" style={stagger(4)}>
          <Ring pct={avg ? (avg / 5) * 100 : 0} size={44}><span className="text-[11px] font-bold">{avg ?? '—'}</span></Ring><div><p className="text-sm font-semibold">Average score</p><p className="text-xs text-muted-foreground">out of 5 · {done.length} done</p></div>
        </div>
      </div>
      {d.mine && <button onClick={() => setOpen(d.mine!.id)} className="mb-4 flex w-full cursor-pointer items-center gap-3 rounded-2xl border border-dashed border-brand/40 bg-card p-3 text-start text-sm hover:bg-brand-soft/40"><span className="text-lg">🙋</span><span className="flex-1">Your own appraisal is <b>{APPRAISAL_LABEL[d.mine.status].toLowerCase()}</b></span><span className="text-brand">Open</span></button>}
      <div className="mb-3 flex items-center gap-2"><div className="relative"><Search className="absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input aria-label="Search staff" placeholder="Search staff…" className="w-60 ps-8" value={search} onChange={(e) => setSearch(e.target.value)} /></div>{status !== 'ALL' && <button onClick={() => setStatus('ALL')} className="cursor-pointer text-[13px] text-brand hover:underline">Show all</button>}</div>
      <Card className="overflow-hidden">
        <ul className="divide-y divide-border">{rows.map((a, i) => {
          const rated = a.goals.filter((g) => (a.status === 'COMPLETED' || a.status === 'MANAGER_REVIEW' ? g.self : g.self)).length
          return (
            <li key={a.id}><button onClick={() => setOpen(a.id)} className="anim-rise flex w-full cursor-pointer flex-wrap items-center gap-3 px-4 py-3 text-start hover:bg-muted/40" style={stagger(Math.min(i, 12))}>
              <Avatar name={a.name} className="size-9" />
              <div className="min-w-40 flex-1"><p className="text-sm font-medium">{a.name}</p><p className="text-xs text-muted-foreground">{a.designation} · {a.department}</p></div>
              <span className="hidden w-36 text-xs text-muted-foreground md:block">Attendance {a.facts.attendancePct ?? '—'}% · {a.facts.lateDays} late</span>
              <span className="w-24 text-xs text-muted-foreground">{rated}/{a.goals.length} self-rated</span>
              <span className={cn('w-28 rounded-full px-2 py-0.5 text-center text-[11px] font-semibold', TONE[a.status])}>{APPRAISAL_LABEL[a.status]}</span>
              <span className={cn('w-12 text-end text-sm font-semibold tabular-nums', a.final ? scoreTone(a.final) : 'text-muted-foreground')}>{a.final ?? '—'}</span>
            </button></li>
          )
        })}</ul>
        {!rows.length && <EmptyState title="No appraisals match" />}
      </Card>
      {current && <Dialog open onClose={() => setOpen(null)} title={`${current.name} — ${d.cycle}`} description={`${current.designation} · ${current.department}`} wide><AppraisalForm a={current} asReviewer={current.id !== d.mine?.id} onDone={() => setOpen(null)} /></Dialog>}
    </>
  )
}

function Stars({ value, onChange, disabled }: { value?: number; onChange?: (n: number) => void; disabled?: boolean }) {
  return <div className="flex gap-0.5">{[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" disabled={disabled} onClick={() => onChange?.(n)} aria-label={`${n} — ${RATING_LABEL[n]}`} title={RATING_LABEL[n]} className={cn(!disabled && 'cursor-pointer')}><Star className={cn('size-5 transition', (value ?? 0) >= n ? 'fill-amber-400 text-amber-400' : 'text-muted-foreground/30', !disabled && 'hover:text-amber-400')} /></button>)}</div>
}

const STEPS: AppraisalStatus[] = ['NOT_STARTED', 'SELF_REVIEW', 'MANAGER_REVIEW', 'COMPLETED']
const STEP_TEXT: Record<AppraisalStatus, string> = { NOT_STARTED: 'Goals set', SELF_REVIEW: 'Self review', MANAGER_REVIEW: 'Reviewer rates', COMPLETED: 'Final score' }
const NEXT_STEP: Record<AppraisalStatus, string> = { NOT_STARTED: 'Start by rating yourself on each goal below.', SELF_REVIEW: 'Rate every goal and add a short reflection, then submit to your reviewer.', MANAGER_REVIEW: 'Your self review is with the reviewer. You’ll see their ratings here once they finish.', COMPLETED: 'Your appraisal for this cycle is complete.' }

/** Score, progress stepper and next step for the staff member’s own appraisal. */
function AppraisalHero({ a }: { a: Row }) {
  const idx = STEPS.indexOf(a.status)
  const selfRated = a.goals.filter((g) => g.self).length
  const pct = a.final ? (a.final / 5) * 100 : (selfRated / a.goals.length) * 100
  return (
    <div className="anim-rise relative mb-5 overflow-hidden rounded-3xl bg-gradient-to-br from-brand via-indigo-500 to-violet-400 p-5 text-white shadow-sm sm:p-6">
      <svg aria-hidden className="pointer-events-none absolute -end-10 -top-10 size-60 opacity-15" viewBox="0 0 24 24"><path fill="white" d="M12 2l2.9 6.6 7.1.6-5.4 4.7 1.6 7-6.2-3.8-6.2 3.8 1.6-7L2 9.2l7.1-.6z" /></svg>
      <div className="relative flex flex-wrap items-center gap-5">
        <Ring pct={pct} size={96} stroke={9} color="white">
          <div className="text-center leading-tight">{a.final ? <><p className="text-2xl font-bold tabular-nums">{a.final}</p><p className="text-[10px] text-white/80">out of 5</p></> : <><p className="text-xl font-bold tabular-nums">{selfRated}/{a.goals.length}</p><p className="text-[10px] text-white/80">rated</p></>}</div>
        </Ring>
        <div className="min-w-48 flex-1">
          <p className="text-sm text-white/80">Appraisal · {a.cycle}</p>
          <p className="text-2xl font-semibold">{a.final ? RATING_LABEL[Math.round(a.final)] : APPRAISAL_LABEL[a.status]}</p>
          <p className="mt-1 text-sm text-white/85">{NEXT_STEP[a.status]}</p>
        </div>
      </div>
      <ol className="relative mt-5 grid grid-cols-4 gap-2">
        {STEPS.map((s, i) => (
          <li key={s} className="text-center">
            <div className="flex items-center">
              <span className={cn('h-0.5 flex-1', i === 0 ? 'opacity-0' : i <= idx ? 'bg-white' : 'bg-white/30')} />
              <span className={cn('grid size-7 shrink-0 place-items-center rounded-full text-xs font-bold', i < idx || a.status === 'COMPLETED' ? 'bg-white text-brand' : i === idx ? 'bg-white/90 text-brand ring-4 ring-white/30' : 'bg-white/20 text-white/80')}>{i < idx || a.status === 'COMPLETED' ? '✓' : i + 1}</span>
              <span className={cn('h-0.5 flex-1', i === STEPS.length - 1 ? 'opacity-0' : i < idx ? 'bg-white' : 'bg-white/30')} />
            </div>
            <p className={cn('mt-1.5 text-[11px]', i <= idx ? 'font-semibold' : 'text-white/70')}>{STEP_TEXT[s]}</p>
          </li>
        ))}
      </ol>
    </div>
  )
}

function AppraisalForm({ a, asReviewer, hero, onDone }: { a: Row; asReviewer: boolean; hero?: boolean; onDone?: () => void }) {
  const f = useFormat()
  const qc = useQueryClient()
  const toast = useToast()
  const [ratings, setRatings] = useState<Record<string, number>>(() => Object.fromEntries(a.goals.flatMap((g) => { const v = asReviewer ? g.manager : g.self; return v ? [[g.id, v]] : [] })))
  const [note, setNote] = useState(asReviewer ? a.managerNote : a.selfNote)
  const save = useMutation({ mutationFn: (submit: boolean) => api.put(`/hr/appraisals/${a.id}`, { ratings, note, submit }), onSuccess: (_r, submit) => { toast(submit ? (asReviewer ? 'Appraisal completed' : 'Sent to your reviewer') : 'Saved'); void qc.invalidateQueries({ queryKey: ['appraisals'] }); void qc.invalidateQueries({ queryKey: ['hr-me'] }); if (submit) onDone?.() }, onError: (e) => toast(errorMessage(e), 'error') })
  const locked = a.status === 'COMPLETED' || (!asReviewer && a.status === 'MANAGER_REVIEW') || (asReviewer && a.status !== 'MANAGER_REVIEW')
  const weighted = (() => { const w = a.goals.reduce((s, g) => s + (ratings[g.id] ? g.weight : 0), 0); return w ? Math.round((a.goals.reduce((s, g) => s + (ratings[g.id] ?? 0) * g.weight, 0) / w) * 10) / 10 : null })()
  const strengths = a.goals.map((g, i) => ({ g, i })).filter(({ g }) => (g.manager ?? 0) >= 4)
  const grow = a.goals.map((g, i) => ({ g, i })).filter(({ g }) => g.manager !== undefined && g.manager <= 3)
  const facts = [['📅', 'Attendance', `${a.facts.attendancePct ?? '—'}%`], ['⏰', 'Late days', a.facts.lateDays], ['🌴', 'Leave days', a.facts.leaveDays], ['🕒', 'Last updated', f.date(a.updatedAt, { day: 'numeric', month: 'short' })]] as const
  return (
    <div>
      {hero && <AppraisalHero a={a} />}
      <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {facts.map(([e, l, v], i) => (
          <div key={l} className="anim-rise flex items-center gap-2.5 rounded-2xl border border-border/70 bg-card p-3" style={stagger(i)}>
            <span className="grid size-9 place-items-center rounded-xl bg-muted/70 text-base">{e}</span>
            <div><p className="text-[11px] text-muted-foreground">{l}</p><p className="text-sm font-semibold tabular-nums">{v}</p></div>
          </div>
        ))}
      </div>
      {!hero && <div className="mb-3"><span className={cn('rounded-full px-2.5 py-1 text-xs font-semibold', TONE[a.status])}>{APPRAISAL_LABEL[a.status]}</span></div>}
      {asReviewer && a.status === 'SELF_REVIEW' && <p className="mb-3 rounded-xl bg-info/10 px-3 py-2 text-[13px] text-info">Waiting for {a.name.split(' ')[0]} to finish the self review. You can rate once it’s submitted.</p>}

      {a.status === 'COMPLETED' && (strengths.length > 0 || grow.length > 0) && (
        <div className="mb-4 grid gap-3 sm:grid-cols-2">
          <div className="rounded-2xl bg-success/8 p-4"><p className="mb-2 text-sm font-semibold text-success">💪 Strengths</p><ul className="space-y-1 text-[13px]">{strengths.length ? strengths.map(({ g, i }) => <li key={g.id}>{GOAL_EMOJI[i]} {g.text}</li>) : <li className="text-muted-foreground">—</li>}</ul></div>
          <div className="rounded-2xl bg-warning/10 p-4"><p className="mb-2 text-sm font-semibold text-warning">🌱 Room to grow</p><ul className="space-y-1 text-[13px]">{grow.length ? grow.map(({ g, i }) => <li key={g.id}>{GOAL_EMOJI[i]} {g.text}</li>) : <li className="text-muted-foreground">Nothing flagged — keep it up!</li>}</ul></div>
        </div>
      )}

      <div className="mb-2 flex items-center justify-between"><p className="text-sm font-semibold">Goals</p><p className="text-xs text-muted-foreground">Weights add up to 100%</p></div>
      <ul className="space-y-2.5">{a.goals.map((g, i) => {
        const mine = asReviewer ? g.self : ratings[g.id]
        const theirs = asReviewer ? ratings[g.id] : g.manager
        const diff = mine && theirs ? theirs - mine : null
        return (
          <li key={g.id} className="anim-rise lift rounded-2xl border border-border/70 bg-card p-4" style={stagger(i)}>
            <div className="flex flex-wrap items-center gap-3">
              <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-brand-soft text-xl">{GOAL_EMOJI[i % GOAL_EMOJI.length]}</span>
              <div className="min-w-48 flex-1">
                <p className="text-sm font-semibold">{g.text}</p>
                <div className="mt-1.5 flex items-center gap-2"><div className="h-1.5 w-24 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-brand/60" style={{ width: `${g.weight * 3}%` }} /></div><span className="text-[11px] text-muted-foreground">Weight {g.weight}%{g.manager ? ` · adds ${((g.manager * g.weight) / 100).toFixed(2)} to the score` : ''}</span></div>
              </div>
              <div className="flex flex-wrap items-center gap-4">
                <div><p className="mb-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{asReviewer ? 'Self' : 'You'}</p>{asReviewer ? <Stars value={g.self} disabled /> : <Stars value={ratings[g.id]} disabled={locked} onChange={(n) => setRatings({ ...ratings, [g.id]: n })} />}<p className="mt-0.5 h-3.5 text-[10px] text-muted-foreground">{mine ? RATING_LABEL[mine] : ''}</p></div>
                <div><p className="mb-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Reviewer</p>{asReviewer ? <Stars value={ratings[g.id]} disabled={locked} onChange={(n) => setRatings({ ...ratings, [g.id]: n })} /> : <Stars value={g.manager} disabled />}<p className="mt-0.5 h-3.5 text-[10px] text-muted-foreground">{theirs ? RATING_LABEL[theirs] : asReviewer ? '' : 'Not yet'}</p></div>
                <span className="w-20 text-center">{diff !== null && <span className={cn('inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold', diff === 0 ? 'bg-success/12 text-success' : diff > 0 ? 'bg-info/12 text-info' : 'bg-warning/15 text-warning')}>{diff === 0 ? '🤝 Agreed' : diff > 0 ? `▲ +${diff}` : `▼ ${diff}`}</span>}</span>
              </div>
            </div>
          </li>
        )
      })}</ul>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <div className="rounded-2xl border border-border/70 bg-card p-4">
          <p className="mb-1.5 text-sm font-semibold">✍️ {asReviewer ? `${a.name.split(' ')[0]}’s reflection` : 'Your reflection'}</p>
          {!asReviewer && !locked
            ? <textarea aria-label="Your reflection" rows={4} placeholder="What went well this year and what you’d like to develop…" className="w-full rounded-xl border border-border bg-muted/30 p-3 text-sm" value={note} onChange={(e) => setNote(e.target.value)} />
            : <p className="text-[13px] text-muted-foreground">{(asReviewer ? a.selfNote : note) || 'Nothing written yet.'}</p>}
        </div>
        <div className={cn('rounded-2xl border p-4', a.managerNote || asReviewer ? 'border-success/30 bg-success/5' : 'border-dashed border-border bg-card')}>
          <p className="mb-1.5 text-sm font-semibold">💬 Reviewer’s feedback</p>
          {asReviewer && !locked
            ? <textarea aria-label="Reviewer comments" rows={4} placeholder="Strengths, areas to grow and support you’ll offer…" className="w-full rounded-xl border border-border bg-card p-3 text-sm" value={note} onChange={(e) => setNote(e.target.value)} />
            : <p className="text-[13px] text-muted-foreground">{(asReviewer ? note : a.managerNote) || 'Your reviewer’s comments will appear here.'}</p>}
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-3 rounded-2xl bg-muted/40 p-3">
        <p className="text-sm">{a.final ? <>Final score <b className={cn('text-base', scoreTone(a.final))}>{a.final} / 5</b> · {RATING_LABEL[Math.round(a.final)]}</> : weighted ? <>Weighted so far <b>{weighted} / 5</b></> : <span className="text-muted-foreground">Tap the stars to rate each goal</span>}</p>
        {!locked && <div className="ms-auto flex gap-2"><Button variant="outline" loading={save.isPending && save.variables === false} onClick={() => save.mutate(false)}>Save draft</Button><Button loading={save.isPending && save.variables === true} onClick={() => save.mutate(true)}>{asReviewer ? 'Complete appraisal' : 'Submit to reviewer'}</Button></div>}
        {locked && !asReviewer && a.status === 'COMPLETED' && <Button variant="outline" className="ms-auto" onClick={() => window.print()}>🖨️ Print</Button>}
      </div>
    </div>
  )
}
