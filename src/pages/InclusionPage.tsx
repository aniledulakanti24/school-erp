import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Accessibility, Plus } from 'lucide-react'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/queries'
import { useFormat, useMe } from '@/lib/session'
import type { Iep } from '@/types'
import { Badge, Button, Card, Dialog, EmptyState, Field, Input, PageHeader, Progress, Skeleton, useToast } from '@/components/ui'

type Row = Iep & { name: string; section?: string; overdue: boolean }
const ACC: [keyof Omit<Iep['accommodations'], 'extraTimePct'>, string][] = [['scribe', 'Scribe / reader'], ['largePrint', 'Large print (18 pt+)'], ['separateRoom', 'Separate room'], ['screenReader', 'Screen reader'], ['rest', 'Rest breaks']]

/** Individual education plans (RPwD Act 2016): accommodations flow automatically into quizzes and exam seating. */
export default function InclusionPage() {
  const { user } = useMe()
  const f = useFormat()
  const qc = useQueryClient()
  const toast = useToast()
  const q = useQuery({ queryKey: ['ieps'], queryFn: () => api.get<Row[]>('/inclusion') })
  const [edit, setEdit] = useState<Row | 'new' | null>(null)
  const goal = useMutation({ mutationFn: ({ l, g, p }: { l: string; g: string; p: number }) => api.patch(`/inclusion/${l}/goals/${g}`, { progress: p }), onSuccess: () => void qc.invalidateQueries({ queryKey: ['ieps'] }), onError: (e) => toast(errorMessage(e), 'error') })
  return (
    <>
      <PageHeader title="Inclusion & support plans" description="Extra time, scribes and separate rooms are applied automatically in quizzes and exam seating"
        actions={user.role === 'INST_ADMIN' && <Button onClick={() => setEdit('new')}><Plus />New plan</Button>} />
      {!q.data ? <Skeleton className="h-64" /> : !q.data.length ? <Card><EmptyState icon={<Accessibility />} title="No support plans" /></Card> : (
        <div className="grid gap-3 lg:grid-cols-2">
          {q.data.map((i) => (
            <Card key={i.learnerId} className="p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div><p className="font-semibold">{i.name} <span className="text-sm font-normal text-muted-foreground">· {i.section}</span></p><p className="text-sm">{i.disability}{i.udid ? ` · ${i.udid}` : ''}</p></div>
                <div className="flex items-center gap-2"><Badge variant={i.overdue ? 'danger' : 'muted'}>review {f.date(i.reviewDue)}</Badge>{user.role === 'INST_ADMIN' && <Button size="sm" variant="ghost" onClick={() => setEdit(i)}>Edit</Button>}</div>
              </div>
              <div className="mt-2 flex flex-wrap gap-1">
                {i.accommodations.extraTimePct > 0 && <Badge variant="info">+{i.accommodations.extraTimePct}% time</Badge>}
                {ACC.filter(([k]) => i.accommodations[k]).map(([k, l]) => <Badge key={k} variant="info">{l}</Badge>)}
              </div>
              <ul className="mt-3 space-y-2">{i.goals.map((g) => (
                <li key={g.id} className="text-sm">
                  <div className="flex justify-between gap-2"><span><b>{g.area}:</b> {g.goal}</span><span className="tabular-nums">{g.progress}%</span></div>
                  <input type="range" min={0} max={100} step={5} defaultValue={g.progress} className="mt-1 w-full" aria-label={`Progress on ${g.goal}`} onMouseUp={(e) => goal.mutate({ l: i.learnerId, g: g.id, p: Number((e.target as HTMLInputElement).value) })} onKeyUp={(e) => goal.mutate({ l: i.learnerId, g: g.id, p: Number((e.target as HTMLInputElement).value) })} />
                  <Progress value={g.progress} className="sr-only" />
                </li>
              ))}</ul>
              <p className="mt-2 text-xs text-muted-foreground">Coordinator: {i.coordinator}</p>
            </Card>
          ))}
        </div>
      )}
      {edit && <EditDialog row={edit === 'new' ? null : edit} onClose={() => setEdit(null)} />}
    </>
  )
}

function EditDialog({ row, onClose }: { row: Row | null; onClose: () => void }) {
  const qc = useQueryClient()
  const toast = useToast()
  const [learnerId, setLearnerId] = useState(row?.learnerId ?? '')
  const [search, setSearch] = useState('')
  const found = useQuery({ queryKey: ['iep-search', search], queryFn: () => api.get<{ items: { id: string; firstName: string; lastName: string }[] }>(`/learners?q=${encodeURIComponent(search)}&pageSize=6`), enabled: !row && search.length >= 2 })
  const [form, setForm] = useState({ disability: row?.disability ?? '', udid: row?.udid ?? '', reviewDue: row?.reviewDue ?? new Date(Date.now() + 90 * 86400_000).toISOString().slice(0, 10), accommodations: row?.accommodations ?? { extraTimePct: 25, scribe: false, largePrint: false, separateRoom: false, screenReader: false, rest: false }, goals: row?.goals ?? [] })
  const [newGoal, setNewGoal] = useState({ area: '', goal: '' })
  const save = useMutation({ mutationFn: () => api.put(`/inclusion/${learnerId}`, form), onSuccess: () => { toast('Support plan saved'); void qc.invalidateQueries({ queryKey: ['ieps'] }); onClose() }, onError: (e) => toast(errorMessage(e), 'error') })
  return (
    <Dialog open wide onClose={onClose} title={row ? `Support plan · ${row.name}` : 'New support plan'} footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button disabled={!learnerId} loading={save.isPending} onClick={() => save.mutate()}>Save</Button></>}>
      {!row && (
        <div className="mb-3">
          <Field label="Learner">{(id) => <Input id={id} placeholder="Type a name" value={search} onChange={(e) => setSearch(e.target.value)} />}</Field>
          <div className="mt-2 flex flex-wrap gap-2">{found.data?.items.map((l) => <button key={l.id} onClick={() => { setLearnerId(l.id); setSearch(`${l.firstName} ${l.lastName}`) }} className={`cursor-pointer rounded-full border px-3 py-1 text-sm ${learnerId === l.id ? 'border-brand bg-brand-soft' : 'border-border'}`}>{l.firstName} {l.lastName}</button>)}</div>
        </div>
      )}
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Need (RPwD Act category)" className="sm:col-span-2">{(id) => <Input id={id} placeholder="e.g. Specific learning disability (dyslexia)" value={form.disability} onChange={(e) => setForm({ ...form, disability: e.target.value })} />}</Field>
        <Field label="UDID number">{(id) => <Input id={id} value={form.udid} onChange={(e) => setForm({ ...form, udid: e.target.value })} />}</Field>
        <Field label="Extra time %">{(id) => <Input id={id} type="number" min={0} max={100} value={form.accommodations.extraTimePct} onChange={(e) => setForm({ ...form, accommodations: { ...form.accommodations, extraTimePct: Number(e.target.value) } })} />}</Field>
        <Field label="Next review">{(id) => <Input id={id} type="date" value={form.reviewDue} onChange={(e) => setForm({ ...form, reviewDue: e.target.value })} />}</Field>
      </div>
      <div className="mt-3 flex flex-wrap gap-3">{ACC.map(([k, l]) => <label key={k} className="flex items-center gap-1.5 text-sm"><input type="checkbox" checked={form.accommodations[k]} onChange={(e) => setForm({ ...form, accommodations: { ...form.accommodations, [k]: e.target.checked } })} />{l}</label>)}</div>
      <p className="mb-1 mt-4 text-sm font-semibold">Goals</p>
      <ul className="space-y-1 text-sm">{form.goals.map((g) => <li key={g.id}>• <b>{g.area}:</b> {g.goal}</li>)}</ul>
      <div className="mt-2 flex gap-2"><Input aria-label="Goal area" placeholder="Area" className="w-32" value={newGoal.area} onChange={(e) => setNewGoal({ ...newGoal, area: e.target.value })} /><Input aria-label="Goal" placeholder="Measurable goal" value={newGoal.goal} onChange={(e) => setNewGoal({ ...newGoal, goal: e.target.value })} /><Button variant="outline" disabled={!newGoal.area || !newGoal.goal} onClick={() => { setForm({ ...form, goals: [...form.goals, { id: `g${Date.now()}`, ...newGoal, progress: 0, updatedAt: new Date().toISOString().slice(0, 10) }] }); setNewGoal({ area: '', goal: '' }) }}>Add</Button></div>
    </Dialog>
  )
}
