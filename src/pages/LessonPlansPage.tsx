import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckCircle2, MessageSquareWarning, Plus } from 'lucide-react'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/queries'
import { useFormat, useMe } from '@/lib/session'
import { cn } from '@/lib/utils'
import type { LessonPlan, SyllabusUnit } from '@/types'
import { OUTCOMES, gradeOf, outcomeSubject } from '@/lib/earlyYears'
import { DataTable } from '@/components/DataTable'
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Dialog, EmptyState, Field, Input, PageHeader, Progress, Select, Skeleton, StatCard, Tabs, useToast } from '@/components/ui'

type Plan = LessonPlan & { unit?: string; teacher?: string; label?: string }
type Unit = SyllabusUnit & { done: string[]; pct: number }
type View = { classes: { sectionId: string; courseId: string; label: string }[]; sectionId: string; courseId: string; canEdit: boolean; termPct: number | null; coverage: { units: Unit[]; pct: number; done: number; total: number } | null; plans: Plan[]; reviewQueue: Plan[] }
type Cov = { termPct: number | null; rows: { key: string; section?: string; course?: string; teacher?: string; pct: number; behind: boolean; pending: number }[] }
const TONE = { DRAFT: 'outline', SUBMITTED: 'info', APPROVED: 'success', CHANGES: 'warning' } as const
const ymd = (x: Date) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`
const local = (iso: string) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d) }
const monday = (d = new Date()) => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return ymd(x) }

/** Weekly lesson plans tied to the syllabus, reviewed by the HoD / coordinator, with topic-level coverage against term progress. */
export default function LessonPlansPage() {
  const { user } = useMe()
  const admin = user.role === 'INST_ADMIN'
  const [cls, setCls] = useState<{ sectionId: string; courseId: string } | null>(null)
  const [tab, setTab] = useState<'class' | 'review' | 'coverage'>(admin ? 'coverage' : 'class')
  const q = useQuery({ queryKey: ['lesson-plans', cls], queryFn: () => api.get<View>(`/lesson-plans${cls ? `?sectionId=${cls.sectionId}&courseId=${cls.courseId}` : ''}`) })
  if (!q.data) return <Skeleton className="h-64" />
  const v = q.data
  const tabs = [...(admin ? [{ value: 'coverage' as const, label: 'Coverage across classes' }] : []), { value: 'class' as const, label: 'Class plans' }, ...(v.reviewQueue.length || admin ? [{ value: 'review' as const, label: `To review (${v.reviewQueue.length})` }] : [])]
  return (
    <>
      <PageHeader title="Lesson plans" crumbs={[{ label: 'Teaching' }, { label: 'Lesson plans' }]} description="Plan each week against the syllabus, get it approved, tick topics as you teach them — coverage is tracked against how far the term has run" />
      {tabs.length > 1 && <Tabs className="mb-4" value={tab} onChange={setTab} items={tabs} />}
      {tab === 'coverage' && admin && <Coverage onOpen={(sectionId, courseId) => { setCls({ sectionId, courseId }); setTab('class') }} />}
      {tab === 'review' && <Review queue={v.reviewQueue} />}
      {tab === 'class' && <ClassPlans v={v} setCls={setCls} />}
    </>
  )
}

function Coverage({ onOpen }: { onOpen: (s: string, c: string) => void }) {
  const q = useQuery({ queryKey: ['lesson-plans', 'coverage'], queryFn: () => api.get<Cov>('/lesson-plans/coverage') })
  if (!q.data) return <Skeleton className="h-64" />
  const rows = q.data.rows
  return (
    <>
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Term elapsed" value={q.data.termPct === null ? '—' : `${q.data.termPct}%`} />
        <StatCard label="Average coverage" value={`${rows.length ? Math.round(rows.reduce((a, r) => a + r.pct, 0) / rows.length) : 0}%`} tone="success" />
        <StatCard label="Behind schedule" value={rows.filter((r) => r.behind).length} hint="more than 15 points behind the term" tone={rows.some((r) => r.behind) ? 'danger' : 'success'} />
        <StatCard label="Plans awaiting review" value={rows.reduce((a, r) => a + r.pending, 0)} tone="info" />
      </div>
      <DataTable rows={rows} rowKey={(r) => r.key} exportName="syllabus-coverage" searchPlaceholder="Search class, subject or teacher" onRowClick={(r) => { const [s, c] = r.key.split('|'); onOpen(s, c) }}
        tabs={[{ id: 'all', label: 'All', test: () => true }, { id: 'behind', label: 'Behind', test: (r) => r.behind }]}
        columns={[
          { key: 's', header: 'Class', cell: (r) => r.section, value: (r) => r.section },
          { key: 'c', header: 'Subject', cell: (r) => r.course, value: (r) => r.course },
          { key: 't', header: 'Teacher', cell: (r) => r.teacher, value: (r) => r.teacher, hideBelow: 'md' },
          { key: 'p', header: 'Coverage', cell: (r) => <div className="flex min-w-32 items-center gap-2"><Progress className="flex-1" value={r.pct} tone={r.behind ? 'danger' : r.pct >= (q.data.termPct ?? 0) ? 'success' : 'warning'} /><span className="w-9 text-right text-xs tabular-nums">{r.pct}%</span></div>, value: (r) => r.pct },
          { key: 'r', header: 'Pending', cell: (r) => r.pending ? <Badge variant="info">{r.pending}</Badge> : '—', value: (r) => r.pending, hideBelow: 'sm' },
        ]} />
    </>
  )
}

function Review({ queue }: { queue: Plan[] }) {
  const f = useFormat()
  const [open, setOpen] = useState<Plan | null>(null)
  if (!queue.length) return <EmptyState icon={<CheckCircle2 />} title="Nothing to review" description="Submitted plans from your department appear here." />
  return (
    <>
      <div className="grid gap-3 md:grid-cols-2">
        {queue.map((p) => (
          <Card key={p.id} className="cursor-pointer p-4 transition hover:border-brand/40" onClick={() => setOpen(p)}>
            <p className="text-xs text-muted-foreground">{p.label} · week of {f.date(p.weekOf)}</p>
            <p className="mt-1 font-medium">{p.unit}</p>
            <p className="line-clamp-2 text-sm text-muted-foreground">{p.objectives}</p>
            <p className="mt-2 text-xs">{p.teacher} · {p.topics.length} topic(s)</p>
          </Card>
        ))}
      </div>
      {open && <PlanDialog plan={open} review onClose={() => setOpen(null)} />}
    </>
  )
}

function ClassPlans({ v, setCls }: { v: View; setCls: (c: { sectionId: string; courseId: string }) => void }) {
  const f = useFormat()
  const [open, setOpen] = useState<Plan | null>(null)
  const [writing, setWriting] = useState<Plan | 'new' | null>(null)
  if (!v.classes.length) return <EmptyState title="No classes with a syllabus" description="Syllabus units come from the course’s lesson modules." />
  const c = v.coverage
  return (
    <>
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <Field label="Class & subject">{(id) => <Select id={id} value={`${v.sectionId}|${v.courseId}`} onChange={(e) => { const [sectionId, courseId] = e.target.value.split('|'); setCls({ sectionId, courseId }) }}>{v.classes.map((x) => <option key={`${x.sectionId}|${x.courseId}`} value={`${x.sectionId}|${x.courseId}`}>{x.label}</option>)}</Select>}</Field>
        {v.canEdit && <Button className="ml-auto" onClick={() => setWriting('new')}><Plus />Plan a week</Button>}
      </div>
      {c && (
        <Card className="mb-4">
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
            <CardTitle>Syllabus coverage</CardTitle>
            <p className="text-sm">{c.done}/{c.total} topics · <b>{c.pct}%</b>{v.termPct !== null && <span className={cn('ml-2', c.pct < v.termPct - 15 ? 'text-danger' : 'text-muted-foreground')}>term {v.termPct}% elapsed</span>}</p>
          </CardHeader>
          <CardContent className="grid gap-3 md:grid-cols-2">
            {c.units.map((u) => (
              <div key={u.id} className="rounded-lg border p-3">
                <div className="flex items-center justify-between gap-2 text-sm"><span className="font-medium">Unit {u.no}. {u.title}</span><span className="tabular-nums text-muted-foreground">{u.pct}%</span></div>
                <Progress className="my-2" value={u.pct} tone={u.pct === 100 ? 'success' : 'brand'} />
                <div className="flex flex-wrap gap-1">{u.topics.map((t) => <Badge key={t} variant={u.done.includes(t) ? 'success' : 'outline'}>{t}</Badge>)}</div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
      <DataTable rows={v.plans} rowKey={(r) => r.id} searchPlaceholder="Search plans" onRowClick={setOpen} empty={<EmptyState title="No plans yet" description={v.canEdit ? 'Plan your first week.' : undefined} />}
        columns={[
          { key: 'w', header: 'Week of', cell: (r) => f.date(r.weekOf), value: (r) => r.weekOf },
          { key: 'u', header: 'Unit', cell: (r) => r.unit, value: (r) => r.unit },
          { key: 'd', header: 'Taught', cell: (r) => `${r.delivered.length}/${r.topics.length}`, value: (r) => r.delivered.length / Math.max(1, r.topics.length), hideBelow: 'sm' },
          { key: 's', header: 'Status', cell: (r) => <Badge variant={TONE[r.status]}>{r.status === 'CHANGES' ? 'changes asked' : r.status.toLowerCase()}</Badge>, value: (r) => r.status },
        ]} />
      {open && <PlanDialog plan={open} canEdit={v.canEdit} onEdit={() => { setWriting(open); setOpen(null) }} onClose={() => setOpen(null)} />}
      {writing && c && <WriteDialog v={v} units={c.units} plan={writing === 'new' ? null : writing} onClose={() => setWriting(null)} />}
    </>
  )
}

function PlanDialog({ plan, review, canEdit, onEdit, onClose }: { plan: Plan; review?: boolean; canEdit?: boolean; onEdit?: () => void; onClose: () => void }) {
  const f = useFormat()
  const qc = useQueryClient()
  const toast = useToast()
  const [note, setNote] = useState('')
  const [delivered, setDelivered] = useState(plan.delivered)
  const patch = useMutation({ mutationFn: (body: object) => api.patch(`/lesson-plans/${plan.id}`, body), onSuccess: () => { toast('Saved'); void qc.invalidateQueries({ queryKey: ['lesson-plans'] }); onClose() }, onError: (e) => toast(errorMessage(e), 'error') })
  const teach = canEdit && plan.status === 'APPROVED'
  return (
    <Dialog open wide onClose={onClose} title={plan.unit ?? 'Lesson plan'} description={`${plan.label ? `${plan.label} · ` : ''}week of ${f.date(plan.weekOf)}${plan.teacher ? ` · ${plan.teacher}` : ''}`}
      footer={review ? <><Button variant="outline" disabled={!note.trim()} onClick={() => patch.mutate({ action: 'changes', note })}><MessageSquareWarning />Ask for changes</Button><Button loading={patch.isPending} onClick={() => patch.mutate({ action: 'approve', note })}><CheckCircle2 />Approve</Button></>
        : <>{canEdit && plan.status !== 'APPROVED' && <Button variant="outline" className="mr-auto" onClick={onEdit}>Edit</Button>}<Button variant="outline" onClick={onClose}>Close</Button>{teach && <Button loading={patch.isPending} onClick={() => patch.mutate({ delivered })}>Save taught topics</Button>}</>}>
      <Badge variant={TONE[plan.status]}>{plan.status === 'CHANGES' ? 'changes asked' : plan.status.toLowerCase()}</Badge>
      {plan.reviewNote && <p className="mt-2 rounded bg-muted p-2 text-sm"><b>{plan.reviewer}:</b> {plan.reviewNote}</p>}
      <dl className="mt-3 space-y-3 text-sm">
        <div><dt className="font-semibold">Topics{teach && ' — tick what you taught'}</dt><dd className="mt-1 flex flex-wrap gap-2">{plan.topics.map((t) => teach ? (
          <label key={t} className="flex items-center gap-1.5 rounded border px-2 py-1"><input type="checkbox" checked={delivered.includes(t)} onChange={(e) => setDelivered(e.target.checked ? [...delivered, t] : delivered.filter((x) => x !== t))} />{t}</label>
        ) : <Badge key={t} variant={plan.delivered.includes(t) ? 'success' : 'outline'}>{t}</Badge>)}</dd></div>
        <div><dt className="font-semibold">Learning objectives</dt><dd className="whitespace-pre-wrap">{plan.objectives}</dd></div>
        {plan.activities && <div><dt className="font-semibold">Activities & resources</dt><dd className="whitespace-pre-wrap">{plan.activities}</dd></div>}
        {plan.assessment && <div><dt className="font-semibold">Assessment</dt><dd className="whitespace-pre-wrap">{plan.assessment}</dd></div>}
      </dl>
      {review && <Field className="mt-4" label="Note to the teacher (required to ask for changes)">{(id) => <Input id={id} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>}
    </Dialog>
  )
}

function WriteDialog({ v, units, plan, onClose }: { v: View; units: Unit[]; plan: Plan | null; onClose: () => void }) {
  const qc = useQueryClient()
  const toast = useToast()
  const nextUnit = units.find((u) => u.pct < 100) ?? units[0]
  const freeWeek = () => { const d = local(monday()); while (v.plans.some((p) => p.weekOf === ymd(d))) d.setDate(d.getDate() + 7); return ymd(d) }
  const [b, setB] = useState({ weekOf: plan?.weekOf ?? freeWeek(), unitId: plan?.unitId ?? nextUnit?.id ?? '', topics: plan?.topics ?? nextUnit?.topics.filter((t) => !nextUnit.done.includes(t)).slice(0, 3) ?? [], objectives: plan?.objectives ?? '', activities: plan?.activities ?? '', assessment: plan?.assessment ?? '', outcomes: plan?.outcomes ?? [] as string[] })
  const label = v.classes.find((c) => c.sectionId === v.sectionId && c.courseId === v.courseId)?.label ?? ''
  const los = OUTCOMES.filter((o) => o.grade === gradeOf(label.split('·')[0]) && o.subject === outcomeSubject(label.split('·')[1] ?? ''))
  const unit = units.find((u) => u.id === b.unitId)
  const save = useMutation({ mutationFn: (submit: boolean) => api.post('/lesson-plans', { ...b, sectionId: v.sectionId, courseId: v.courseId, submit }), onSuccess: (_r, submit) => { toast(submit ? 'Submitted for review' : 'Draft saved'); void qc.invalidateQueries({ queryKey: ['lesson-plans'] }); onClose() }, onError: (e) => toast(errorMessage(e), 'error') })
  const ta = 'min-h-20 w-full rounded-lg border bg-background p-2 text-sm'
  return (
    <Dialog open wide onClose={onClose} title={plan ? 'Edit lesson plan' : 'Plan a week'}
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button variant="outline" loading={save.isPending} onClick={() => save.mutate(false)}>Save draft</Button><Button loading={save.isPending} onClick={() => save.mutate(true)}>Submit for review</Button></>}>
      <div className="grid gap-3 sm:grid-cols-[10rem_1fr]">
        <Field label="Week of (Monday)">{(id) => <Input id={id} type="date" value={b.weekOf} onChange={(e) => e.target.value && setB({ ...b, weekOf: monday(local(e.target.value)) })} />}</Field>
        <Field label="Syllabus unit">{(id) => <Select id={id} value={b.unitId} onChange={(e) => { const u = units.find((x) => x.id === e.target.value); setB({ ...b, unitId: e.target.value, topics: u ? u.topics.filter((t) => !u.done.includes(t)).slice(0, 3) : [] }) }}>{units.map((u) => <option key={u.id} value={u.id}>Unit {u.no}. {u.title} ({u.pct}% done)</option>)}</Select>}</Field>
      </div>
      {unit && <fieldset className="mt-3"><legend className="text-sm font-medium">Topics this week</legend><div className="mt-1 flex flex-wrap gap-2 text-sm">{unit.topics.map((t) => <label key={t} className={cn('flex items-center gap-1.5 rounded border px-2 py-1', unit.done.includes(t) && 'text-muted-foreground')}><input type="checkbox" checked={b.topics.includes(t)} onChange={(e) => setB({ ...b, topics: e.target.checked ? [...b.topics, t] : b.topics.filter((x) => x !== t) })} />{t}{unit.done.includes(t) && ' (taught)'}</label>)}</div></fieldset>}
      <Field className="mt-3" label="Learning objectives — students will be able to…">{(id) => <textarea id={id} className={ta} value={b.objectives} onChange={(e) => setB({ ...b, objectives: e.target.value })} />}</Field>
      <Field className="mt-3" label="Activities & resources">{(id) => <textarea id={id} className={ta} value={b.activities} onChange={(e) => setB({ ...b, activities: e.target.value })} />}</Field>
      <Field className="mt-3" label="How you will check understanding">{(id) => <Input id={id} value={b.assessment} placeholder="e.g. exit ticket, 5-question quiz" onChange={(e) => setB({ ...b, assessment: e.target.value })} />}</Field>
      {los.length > 0 && <fieldset className="mt-3"><legend className="text-sm font-medium">Learning outcomes this week</legend><div className="mt-1 space-y-1 text-sm">{los.map((o) => <label key={o.code} className="flex items-start gap-2"><input type="checkbox" className="mt-1" checked={b.outcomes.includes(o.code)} onChange={(e) => setB({ ...b, outcomes: e.target.checked ? [...b.outcomes, o.code] : b.outcomes.filter((x) => x !== o.code) })} /><span><span className="font-mono text-xs text-muted-foreground">{o.code}</span> {o.text}</span></label>)}</div></fieldset>}
    </Dialog>
  )
}
