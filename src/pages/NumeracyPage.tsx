import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowRight, Calculator, Check, Flag, Lightbulb, TrendingUp } from 'lucide-react'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/queries'
import { useFormat, useMe } from '@/lib/session'
import { cn } from '@/lib/utils'
import { NUM_LEVELS, numeracyLevel } from '@/lib/earlyYears'
import type { NumeracyCheck } from '@/types'
import { DataTable } from '@/components/DataTable'
import { KidPicker, useKids } from '@/components/KidPicker'
import { Badge, Button, Card, Dialog, EmptyState, Field, PageHeader, SectionHeading, Select, Skeleton, StatCard, useToast } from '@/components/ui'

type Task = { id: string; label: string; example: string }
type Row = { learnerId: string; name: string; level: NumeracyCheck['level'] | null; baseline: NumeracyCheck['level'] | null; date: string | null; onTrack: boolean | null; scores: Record<string, number> | null }
type ClassView = { sections: { id: string; name: string }[]; sectionId: string; grade: number; target: NumeracyCheck['level'] | null; tasks: Task[]; rows: Row[]; distribution: { id: string; label: string; count: number }[] }
const label = (lv?: string | null) => NUM_LEVELS.find((x) => x.id === lv)?.label ?? '—'
const idx = (lv?: string | null) => NUM_LEVELS.findIndex((x) => x.id === lv)

/** Foundational numeracy (NIPUN Bharat): a 5-minute oral check per child, placed on ASER-style levels against the grade target. */
export default function NumeracyPage() {
  const { user } = useMe()
  return user.role === 'GUARDIAN' || user.role === 'STUDENT' ? <Family /> : <Staff />
}

function Staff() {
  const [sectionId, setSection] = useState<string>()
  const q = useQuery({ queryKey: ['numeracy', sectionId], queryFn: () => api.get<ClassView>(`/numeracy${sectionId ? `?sectionId=${sectionId}` : ''}`) })
  const [checking, setChecking] = useState<Row | null>(null)
  if (!q.data) return <Skeleton className="h-96" />
  const v = q.data
  const assessed = v.rows.filter((r) => r.level)
  return (
    <>
      <PageHeader title="Numeracy" crumbs={[{ label: 'Early years' }, { label: 'Numeracy' }]} description="NIPUN Bharat foundational numeracy — a quick one-to-one check placing each child on a level, compared with the grade’s target" />
      <Field className="mb-4 max-w-xs" label="Class">{(id) => <Select id={id} value={v.sectionId} onChange={(e) => setSection(e.target.value)}>{v.sections.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>}</Field>
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Assessed" value={`${assessed.length}/${v.rows.length}`} />
        <StatCard label={`Grade ${v.grade} target`} value={v.target ? label(v.target) : 'Beyond foundational'} tone="info" />
        <StatCard label="On track" value={v.target ? `${assessed.filter((r) => r.onTrack).length}/${assessed.length}` : '—'} tone="success" />
        <StatCard label="Moved up since baseline" value={v.rows.filter((r) => r.baseline && idx(r.level) > idx(r.baseline)).length} tone="success" />
      </div>
      <Card className="mb-4 p-4">
        <p className="mb-2 text-sm font-semibold">Where the class is</p>
        <div className="flex items-end gap-2">{v.distribution.map((d) => (
          <div key={d.id} className="flex flex-1 flex-col items-center gap-1">
            <span className="text-xs tabular-nums">{d.count}</span>
            <div className={cn('w-full rounded-t', v.target && idx(d.id) >= idx(v.target) ? 'bg-success/70' : 'bg-warning/70')} style={{ height: `${6 + (d.count / Math.max(1, ...v.distribution.map((x) => x.count))) * 70}px` }} />
            <span className="text-center text-[10px] leading-tight text-muted-foreground">{d.label}</span>
          </div>))}
        </div>
      </Card>
      <DataTable rows={v.rows} rowKey={(r) => r.learnerId} exportName="numeracy" searchPlaceholder="Search children" onRowClick={setChecking}
        tabs={[{ id: 'all', label: 'All', test: () => true }, { id: 'behind', label: 'Below target', test: (r) => r.onTrack === false }, { id: 'none', label: 'Not assessed', test: (r) => !r.level }]}
        columns={[
          { key: 'n', header: 'Child', cell: (r) => r.name, value: (r) => r.name },
          { key: 'b', header: 'Baseline', cell: (r) => r.baseline ? label(r.baseline) : '—', value: (r) => idx(r.baseline), hideBelow: 'md' },
          { key: 'l', header: 'Latest level', cell: (r) => r.level ? <span className="flex items-center gap-1">{r.baseline && idx(r.level) > idx(r.baseline) && <ArrowRight className="size-3 text-success" />}<Badge variant={r.onTrack ? 'success' : r.onTrack === false ? 'warning' : 'outline'}>{label(r.level)}</Badge></span> : '—', value: (r) => idx(r.level) },
          { key: 'd', header: 'Checked', cell: (r) => r.date ?? '—', value: (r) => r.date, hideBelow: 'sm' },
          { key: 'a', header: '', cell: (r) => <Button size="sm" variant="outline" onClick={(e) => { e.stopPropagation(); setChecking(r) }}><Calculator />Check</Button> },
        ]} />
      {checking && <CheckDialog row={checking} tasks={v.tasks} onClose={() => setChecking(null)} />}
    </>
  )
}

function CheckDialog({ row, tasks, onClose }: { row: Row; tasks: Task[]; onClose: () => void }) {
  const qc = useQueryClient()
  const toast = useToast()
  const [scores, setScores] = useState<Record<string, number>>(Object.fromEntries(tasks.map((t) => [t.id, 0])))
  const save = useMutation({ mutationFn: () => api.post<NumeracyCheck>('/numeracy', { learnerId: row.learnerId, scores }), onSuccess: (r) => { toast(`Saved — ${label(r.level)}`); void qc.invalidateQueries({ queryKey: ['numeracy'] }); onClose() }, onError: (e) => toast(errorMessage(e), 'error') })
  return (
    <Dialog open onClose={onClose} title={`Numeracy check · ${row.name}`} description="Ask 5 items for each task, one to one. Stop when the child gets fewer than 4 right."
      footer={<><span className="mr-auto text-sm">Level: <b>{label(numeracyLevel(scores))}</b></span><Button variant="outline" onClick={onClose}>Cancel</Button><Button loading={save.isPending} onClick={() => save.mutate()}>Save</Button></>}>
      <ul className="space-y-2">{tasks.map((t) => (
        <li key={t.id} className="rounded-lg border p-2">
          <div className="flex items-center justify-between gap-2"><div><p className="text-sm font-medium">{t.label}</p><p className="text-xs text-muted-foreground">e.g. {t.example}</p></div>
            <div className="flex gap-1" role="radiogroup" aria-label={`${t.label} correct`}>{[0, 1, 2, 3, 4, 5].map((n) => <button key={n} role="radio" aria-checked={scores[t.id] === n} onClick={() => setScores({ ...scores, [t.id]: n })} className={cn('size-7 rounded-full border text-xs', scores[t.id] === n ? (n >= 4 ? 'border-success bg-success text-white' : 'border-warning bg-warning text-white') : 'hover:bg-muted')}>{n}</button>)}</div>
          </div>
        </li>))}</ul>
    </Dialog>
  )
}

const LEVEL_LOOK: Record<NumeracyCheck['level'], { emoji: string; hint: string }> = {
  BEGINNER: { emoji: '🌱', hint: 'Getting ready with numbers' },
  NUM_1_9: { emoji: '🔢', hint: 'Reads numbers 1 to 9' },
  NUM_10_99: { emoji: '💯', hint: 'Reads numbers 10 to 99' },
  ADDITION: { emoji: '➕', hint: 'Adds two numbers' },
  SUBTRACTION: { emoji: '➖', hint: 'Takes away one number from another' },
  MULT_DIV: { emoji: '🧮', hint: 'Multiplies and divides' },
}
const PRACTICE: Record<NumeracyCheck['level'], string[]> = {
  BEGINNER: ['Count spoons, steps or toys together every day', 'Point to numbers on clocks, buses and price tags'],
  NUM_1_9: ['Play “find the number” on calendars and lift buttons', 'Count out 10–20 grains, coins or buttons'],
  NUM_10_99: ['Read house numbers and prices aloud', 'Make “tens” bundles with sticks or straws'],
  ADDITION: ['Add up two prices while shopping', 'Play dice games and add the two numbers'],
  SUBTRACTION: ['Ask “how much change?” after shopping', 'Share sweets equally among family members'],
  MULT_DIV: ['Practise tables with a fun daily challenge', 'Split a recipe in half or double it together'],
}

function Family() {
  const f = useFormat()
  const { kids } = useKids()
  const [kid, setKid] = useState('')
  const id = kid || kids[0]?.id
  const q = useQuery({ queryKey: ['numeracy', 'child', id], queryFn: () => api.get<{ learner: { name: string; grade: number }; history: NumeracyCheck[]; target: NumeracyCheck['level'] | null }>(`/numeracy?learnerId=${id}`), enabled: !!id })
  const d = q.data
  const latest = d?.history.at(-1)
  const now = idx(latest?.level)
  const goal = idx(d?.target)
  const next = NUM_LEVELS[Math.min(now + 1, NUM_LEVELS.length - 1)]
  return (
    <>
      <PageHeader title="Numeracy" crumbs={[{ label: 'My children' }, { label: 'Numeracy' }]} description="Your child’s number skills, checked by the teacher during the year" />
      <KidPicker kids={kids} value={id ?? ''} onChange={setKid} />
      {!d ? <Skeleton className="h-48" /> : !d.history.length || !latest ? <Card><EmptyState icon={<Calculator />} title="No numeracy checks yet" description="The teacher does a short number check in Grades 1–3." /></Card> : (
        <>
          <div className="mb-5 grid gap-3 sm:grid-cols-3">
            <div className="flex items-center gap-3 rounded-2xl bg-brand-soft p-4">
              <span className="grid size-12 place-items-center rounded-2xl bg-white text-2xl shadow-sm">{LEVEL_LOOK[latest.level].emoji}</span>
              <div className="min-w-0"><p className="text-xs text-muted-foreground">Can do now</p><p className="truncate text-lg font-semibold">{label(latest.level)}</p></div>
            </div>
            <div className="flex items-center gap-3 rounded-2xl border bg-card p-4">
              <span className="grid size-12 place-items-center rounded-2xl bg-lilac text-brand"><Flag className="size-5" /></span>
              <div className="min-w-0"><p className="text-xs text-muted-foreground">Grade {d.learner.grade} goal</p><p className="truncate text-lg font-semibold">{d.target ? label(d.target) : 'Beyond foundational'}</p></div>
            </div>
            <div className={cn('flex items-center gap-3 rounded-2xl p-4', goal < 0 || now >= goal ? 'bg-success/10' : 'bg-coral-soft')}>
              <span className={cn('grid size-12 place-items-center rounded-2xl bg-white shadow-sm', goal < 0 || now >= goal ? 'text-success' : 'text-coral')}>{goal < 0 || now >= goal ? <Check className="size-5" /> : <TrendingUp className="size-5" />}</span>
              <div className="min-w-0"><p className="text-xs text-muted-foreground">Status</p><p className="truncate text-lg font-semibold">{goal < 0 || now >= goal ? 'Goal reached' : `${goal - now} step${goal - now > 1 ? 's' : ''} to go`}</p></div>
            </div>
          </div>

          <Card className="mb-5 p-5">
            <SectionHeading>Learning path</SectionHeading>
            <ol className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
              {NUM_LEVELS.map((l, i) => {
                const done = i < now, current = i === now, isGoal = i === goal
                return (
                  <li key={l.id} className={cn('relative flex flex-col rounded-2xl border p-3 transition', current ? 'border-brand bg-brand-soft ring-2 ring-brand/30' : done ? 'border-transparent bg-success/10' : 'bg-muted/40')}>
                    <div className="flex items-center justify-between">
                      <span className={cn('grid size-8 place-items-center rounded-full text-sm font-semibold', current ? 'bg-brand text-white' : done ? 'bg-success text-white' : 'bg-card text-muted-foreground')}>{done ? <Check className="size-4" /> : i + 1}</span>
                      <span className="text-xl">{LEVEL_LOOK[l.id].emoji}</span>
                    </div>
                    <p className={cn('mt-2 text-sm font-semibold', !done && !current && 'text-muted-foreground')}>{l.label}</p>
                    <p className="text-xs text-muted-foreground">{LEVEL_LOOK[l.id].hint}</p>
                    <div className="mt-auto flex flex-wrap gap-1 pt-2">
                      {current && <span className="rounded-full bg-brand px-2 py-0.5 text-[11px] font-medium text-white">Now</span>}
                      {isGoal && <span className="flex items-center gap-1 rounded-full bg-lilac px-2 py-0.5 text-[11px] font-medium text-brand"><Flag className="size-3" />Grade {d.learner.grade} goal</span>}
                    </div>
                  </li>
                )
              })}
            </ol>
          </Card>

          <div className="grid gap-5 lg:grid-cols-[1fr_22rem]">
            <Card className="p-5">
              <SectionHeading>Check history</SectionHeading>
              <ul className="space-y-3">{[...d.history].reverse().map((h, i, arr) => {
                const prev = arr[i + 1]
                const up = prev && idx(h.level) > idx(prev.level)
                return (
                  <li key={h.id} className="flex items-center gap-3 rounded-2xl bg-muted/40 p-3">
                    <div className="grid w-12 shrink-0 place-items-center rounded-xl bg-card py-1.5 text-center shadow-sm">
                      <span className="text-[10px] uppercase text-muted-foreground">{f.date(h.date, { month: 'short' })}</span>
                      <span className="text-lg font-semibold leading-none">{f.date(h.date, { day: 'numeric' })}</span>
                    </div>
                    <span className="text-2xl">{LEVEL_LOOK[h.level].emoji}</span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">{label(h.level)}</p>
                      <p className="truncate text-xs text-muted-foreground">Checked by {h.by}</p>
                    </div>
                    {up ? <span className="flex items-center gap-1 rounded-full bg-success/15 px-2.5 py-1 text-xs font-medium text-success"><TrendingUp className="size-3.5" />Moved up</span>
                      : !prev ? <span className="rounded-full bg-card px-2.5 py-1 text-xs text-muted-foreground">First check</span>
                      : <span className="rounded-full bg-card px-2.5 py-1 text-xs text-muted-foreground">Same level</span>}
                  </li>
                )
              })}</ul>
            </Card>
            <Card className="p-5">
              <SectionHeading>Practise at home</SectionHeading>
              <div className="rounded-2xl bg-coral-soft p-4">
                <p className="flex items-center gap-2 text-sm font-semibold"><Lightbulb className="size-4 text-coral" />{now >= NUM_LEVELS.length - 1 ? 'Keep it fun' : `Next: ${next.label}`}</p>
                <ul className="mt-3 space-y-2">{PRACTICE[now >= NUM_LEVELS.length - 1 ? latest.level : next.id].map((t) => (
                  <li key={t} className="flex gap-2 text-sm"><span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-coral" />{t}</li>
                ))}</ul>
              </div>
              <p className="mt-3 text-xs text-muted-foreground">Five minutes a day with real things — coins, dice, cards — helps more than worksheets.</p>
            </Card>
          </div>
        </>
      )}
    </>
  )
}
