import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckCircle2, Plus, Target } from 'lucide-react'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/queries'
import { useFormat } from '@/lib/session'
import { cn, isoDate } from '@/lib/utils'
import type { GrowthGoal } from '@/types'
import { Badge, Button, Card, Dialog, Field, Input, Select, Skeleton, useToast } from '@/components/ui'
import { CountUp, stagger } from '@/components/motion'

const AREA: Record<GrowthGoal['area'], string> = { ACADEMIC: 'Studies', ACTIVITY: 'Activity', SOCIAL: 'Social', HEALTH: 'Health', HABIT: 'Habit' }
const ROLE: Record<string, string> = { FACULTY: 'teacher', GUARDIAN: 'parent', STUDENT: 'student', INST_ADMIN: 'school' }

/** Shared goals that the teacher, parent and child set together, with check-ins from any of them. */
export function GoalsCard({ learnerId }: { learnerId: string }) {
  const f = useFormat()
  const q = useQuery({ queryKey: ['goals', learnerId], queryFn: () => api.get<GrowthGoal[]>(`/goals?learnerId=${learnerId}`) })
  const [adding, setAdding] = useState(false)
  const [checking, setChecking] = useState<GrowthGoal | null>(null)
  return (
    <Card className="anim-rise p-4" style={stagger(1)}>
      <div className="mb-3 flex items-center gap-2"><p className="flex-1 text-sm font-semibold">Goals</p><Button size="sm" variant="outline" onClick={() => setAdding(true)}><Plus />Add goal</Button></div>
      {!q.data ? <Skeleton className="h-40" /> : !q.data.length ? (
        <div className="flex flex-col items-center gap-2 py-6 text-center text-sm text-muted-foreground"><span className="grid size-12 place-items-center rounded-full bg-brand-soft text-brand"><Target className="size-6" /></span>No goals yet. Agree one or two at the next PTM, or add one now.</div>
      ) : (
        <ul className="space-y-3">{q.data.map((g, gi) => { const p = g.checkins.at(-1)?.progress ?? 0; return (
          <li key={g.id} className="anim-rise lift rounded-2xl border border-border/70 bg-gradient-to-br from-brand-soft/50 to-transparent p-3" style={stagger(gi + 2)}>
            <div className="flex items-start gap-2">
              <div className="min-w-0 flex-1"><p className="text-[13px] font-semibold">{g.title}</p><p className="text-xs text-muted-foreground">{AREA[g.area]} · set by {g.setBy} ({ROLE[g.setByRole] ?? 'school'}){g.due ? ` · by ${f.date(g.due, { day: 'numeric', month: 'short' })}` : ''}</p>{g.measure && <p className="text-xs text-muted-foreground">How we’ll know: {g.measure}</p>}</div>
              {g.status === 'DONE' ? <Badge variant="success"><CheckCircle2 className="size-3" />Done</Badge> : <Button size="sm" variant="ghost" onClick={() => setChecking(g)}>Update</Button>}
            </div>
            <div className="mt-2.5 flex items-center gap-2"><div className="h-2 flex-1 overflow-hidden rounded-full bg-muted"><div className={cn("anim-fill h-full rounded-full", p >= 100 ? "bg-success" : "bg-gradient-to-r from-brand/70 to-brand")} style={{ width: `${Math.min(100, p)}%` }} /></div><span className="text-xs font-semibold tabular-nums"><CountUp value={p} />%</span></div>
            {g.checkins.length > 0 && <p className="mt-1.5 text-xs text-muted-foreground">Last update: “{g.checkins.at(-1)!.note || 'no note'}” — {g.checkins.at(-1)!.by}, {f.date(g.checkins.at(-1)!.at, { day: 'numeric', month: 'short' })}</p>}
          </li>) })}</ul>
      )}
      {adding && <AddGoal learnerId={learnerId} onClose={() => setAdding(false)} />}
      {checking && <CheckIn goal={checking} onClose={() => setChecking(null)} />}
    </Card>
  )
}

function AddGoal({ learnerId, onClose }: { learnerId: string; onClose: () => void }) {
  const qc = useQueryClient()
  const toast = useToast()
  const [b, setB] = useState({ title: '', measure: '', area: 'ACADEMIC' as GrowthGoal['area'], due: isoDate(new Date(Date.now() + 42 * 86400_000)) })
  const ideas = ['Score 70% or more in fractions', 'Read 20 minutes every day', 'Complete all homework on time', 'Join one sports activity', 'Speak up once in every class']
  const m = useMutation({ mutationFn: () => api.post('/goals', { learnerId, ...b }), onSuccess: () => { toast('Goal added', 'success'); void qc.invalidateQueries({ queryKey: ['goals', learnerId] }); onClose() }, onError: (e) => toast(errorMessage(e), 'error') })
  return (
    <Dialog open onClose={onClose} title="Add a goal" description="Small, specific and checkable goals work best."
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button disabled={!b.title.trim()} loading={m.isPending} onClick={() => m.mutate()}>Add goal</Button></>}>
      <div className="space-y-3">
        <div className="flex flex-wrap gap-1.5">{ideas.map((x) => <button key={x} type="button" onClick={() => setB({ ...b, title: x })} className={cn('rounded-full border px-2.5 py-1 text-xs', b.title === x ? 'border-brand bg-brand-soft text-brand' : 'border-border-strong text-muted-foreground hover:bg-muted')}>{x}</button>)}</div>
        <Field label="Goal">{(id) => <Input id={id} value={b.title} onChange={(e) => setB({ ...b, title: e.target.value })} placeholder="e.g. Score 70% or more in fractions" />}</Field>
        <Field label="How we’ll know">{(id) => <Input id={id} value={b.measure} onChange={(e) => setB({ ...b, measure: e.target.value })} placeholder="e.g. Next periodic test and two practice sets" />}</Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Area">{(id) => <Select id={id} value={b.area} onChange={(e) => setB({ ...b, area: e.target.value as GrowthGoal['area'] })}>{Object.entries(AREA).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>}</Field>
          <Field label="By">{(id) => <Input id={id} type="date" value={b.due} onChange={(e) => setB({ ...b, due: e.target.value })} />}</Field>
        </div>
      </div>
    </Dialog>
  )
}

function CheckIn({ goal, onClose }: { goal: GrowthGoal; onClose: () => void }) {
  const qc = useQueryClient()
  const toast = useToast()
  const [progress, setProgress] = useState(goal.checkins.at(-1)?.progress ?? 0)
  const [note, setNote] = useState('')
  const m = useMutation({ mutationFn: () => api.post(`/goals/${goal.id}/checkin`, { progress, note }), onSuccess: () => { toast(progress >= 100 ? 'Goal completed — well done!' : 'Progress saved', 'success'); void qc.invalidateQueries({ queryKey: ['goals', goal.learnerId] }); onClose() }, onError: (e) => toast(errorMessage(e), 'error') })
  return (
    <Dialog open onClose={onClose} title="Update progress" description={goal.title} footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button loading={m.isPending} onClick={() => m.mutate()}>Save</Button></>}>
      <div className="space-y-3">
        <div><p className="mb-1 flex justify-between text-xs font-medium"><span>Progress</span><span className="tabular-nums">{progress}%</span></p><input type="range" min={0} max={100} step={5} value={progress} onChange={(e) => setProgress(Number(e.target.value))} className="w-full accent-[var(--brand)]" aria-label="Progress" /></div>
        <Field label="Note">{(id) => <Input id={id} value={note} onChange={(e) => setNote(e.target.value)} placeholder="What went well, what is next" />}</Field>
      </div>
    </Dialog>
  )
}
