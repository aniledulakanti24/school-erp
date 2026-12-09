import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, ChevronRight, EyeOff, Scale, Send } from 'lucide-react'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/queries'
import { useFormat, useMe } from '@/lib/session'
import { cn } from '@/lib/utils'
import type { OsmBundle } from '@/types'
import { DataTable } from '@/components/DataTable'
import { Badge, Button, Card, Dialog, EmptyState, Field, Input, PageHeader, Progress, Skeleton, StatCard, useToast } from '@/components/ui'

type Bundle = OsmBundle & { assessment?: string; assessmentStatus?: string; course?: string; section?: string; examiner?: string; scripts: number; evaluated: number; max: number; mean: number | null; histogram: number[] }
type ScriptRow = { id: string; code: string; status: 'PENDING' | 'EVALUATED' | 'MODERATED'; total: number | null; moderated: boolean; name?: string }
type Script = { id: string; code: string; answers: string[]; marks: (number | null)[]; notes: string[]; status: string; moderation?: { by: string; delta: number; note: string }; questions: OsmBundle['questions']; locked: boolean }

/** On-screen evaluation: examiners mark masked scripts question by question; admins moderate a sample and push totals to the gradebook. */
export default function OsmPage() {
  const { user } = useMe()
  const [bundle, setBundle] = useState<string | null>(null)
  const q = useQuery({ queryKey: ['osm'], queryFn: () => api.get<Bundle[]>('/osm') })
  if (!q.data) return <Skeleton className="h-64" />
  const b = q.data.find((x) => x.id === bundle)
  if (b) return <BundleView b={b} admin={user.role === 'INST_ADMIN'} examiner={b.examinerId === user.personId} onBack={() => setBundle(null)} />
  return (
    <>
      <PageHeader title="On-screen marking" crumbs={[{ label: 'Exams' }, { label: 'On-screen marking' }]} description="Answer scripts are scanned, coded and masked — examiners never see whose script they are marking" />
      {!q.data.length ? <EmptyState icon={<EyeOff />} title="No answer-script bundles" description={user.role === 'FACULTY' ? 'Bundles assigned to you for evaluation will appear here.' : 'Scanned bundles appear here once uploaded.'} /> : (
        <div className="grid gap-4 md:grid-cols-2">
          {q.data.map((x) => (
            <Card key={x.id} className="cursor-pointer p-5 transition hover:border-brand/40" onClick={() => setBundle(x.id)}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0"><p className="font-semibold">{x.course}</p><p className="text-sm text-muted-foreground">{x.assessment} · {x.section} · examiner {x.examiner}</p></div>
                <Badge variant={x.pushedAt ? 'success' : x.evaluated === x.scripts ? 'info' : 'warning'}>{x.pushedAt ? 'in gradebook' : x.evaluated === x.scripts ? 'ready to push' : 'marking'}</Badge>
              </div>
              <div className="mt-3 flex items-center gap-2 text-sm"><Progress className="flex-1" value={(x.evaluated / Math.max(1, x.scripts)) * 100} /><span className="tabular-nums">{x.evaluated}/{x.scripts}</span></div>
              <div className="mt-3 flex items-end gap-1" aria-label="Score distribution">{x.histogram.map((n, i) => <div key={i} className="flex flex-1 flex-col items-center gap-1"><div className="w-full rounded-t bg-brand/60" style={{ height: `${4 + (n / Math.max(1, ...x.histogram)) * 40}px` }} /><span className="text-[10px] text-muted-foreground">{i * 20}–{i * 20 + 20}%</span></div>)}</div>
              <p className="mt-2 text-xs text-muted-foreground">Mean {x.mean ?? '—'} / {x.max}</p>
            </Card>
          ))}
        </div>
      )}
    </>
  )
}

function BundleView({ b, admin, examiner, onBack }: { b: Bundle; admin: boolean; examiner: boolean; onBack: () => void }) {
  const f = useFormat()
  const qc = useQueryClient()
  const toast = useToast()
  const [open, setOpen] = useState<string | null>(null)
  const [moderate, setModerate] = useState<ScriptRow | null>(null)
  const q = useQuery({ queryKey: ['osm', b.id, 'scripts'], queryFn: () => api.get<ScriptRow[]>(`/osm/${b.id}/scripts`) })
  const push = useMutation({ mutationFn: () => api.post<{ pushed: number }>(`/osm/${b.id}/push`, {}), onSuccess: (r) => { toast(`${r.pushed} scripts pushed to the marks sheet and unmasked`); void qc.invalidateQueries({ queryKey: ['osm'] }) }, onError: (e) => toast(errorMessage(e), 'error') })
  if (open) return <Marker id={open} canMark={examiner && !b.pushedAt} onBack={() => { setOpen(null); void qc.invalidateQueries({ queryKey: ['osm'] }) }} onNext={setOpen} />
  const rows = q.data ?? []
  return (
    <>
      <PageHeader title={`${b.course} · ${b.assessment}`} crumbs={[{ label: 'Exams' }, { label: 'On-screen marking' }, { label: b.section ?? '' }]} description={`Examiner ${b.examiner} · ${b.questions.length} questions · ${b.max} marks${b.pushedAt ? ` · pushed ${f.date(b.pushedAt)}` : ''}`}
        actions={<><Button variant="outline" onClick={onBack}><ArrowLeft />Bundles</Button>
          {examiner && !b.pushedAt && rows.some((r) => r.status === 'PENDING') && <Button onClick={() => setOpen(rows.find((r) => r.status === 'PENDING')!.id)}>Continue marking<ChevronRight /></Button>}
          {admin && !b.pushedAt && <Button loading={push.isPending} disabled={b.evaluated < b.scripts} title={b.assessmentStatus !== 'MARKS_ENTRY' ? 'The assessment must be open for marks entry' : undefined} onClick={() => push.mutate()}><Send />Push to gradebook</Button>}</>} />
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Evaluated" value={`${b.evaluated}/${b.scripts}`} tone={b.evaluated === b.scripts ? 'success' : 'warning'} />
        <StatCard label="Mean" value={b.mean ?? '—'} hint={`out of ${b.max}`} />
        <StatCard label="Moderated" value={rows.filter((r) => r.moderated).length} hint="aim for a 10% sample" tone="info" />
        <StatCard label="Identity" value={b.pushedAt ? 'Unmasked' : 'Masked'} tone={b.pushedAt ? 'success' : 'brand'} />
      </div>
      {admin && !b.pushedAt && b.assessmentStatus !== 'MARKS_ENTRY' && <Card className="mb-4 border-warning/40 bg-warning/5 p-3 text-sm">The assessment is “{b.assessmentStatus?.toLowerCase().replace('_', ' ')}”. Open it for marks entry on the Exams page before pushing.</Card>}
      <DataTable rows={rows} rowKey={(r) => r.id} searchPlaceholder="Search script code" onRowClick={(r) => setOpen(r.id)}
        tabs={[{ id: 'all', label: 'All', test: () => true }, { id: 'p', label: 'Pending', test: (r) => r.status === 'PENDING' }, { id: 'e', label: 'Evaluated', test: (r) => r.status !== 'PENDING' }]}
        columns={[
          { key: 'c', header: 'Script', cell: (r) => <span className="font-mono">{r.code}</span>, value: (r) => r.code },
          ...(b.pushedAt ? [{ key: 'n', header: 'Student', cell: (r: ScriptRow) => r.name, value: (r: ScriptRow) => r.name }] : []),
          { key: 't', header: 'Total', cell: (r: ScriptRow) => r.total === null ? '—' : <span className="tabular-nums">{r.total} / {b.max}</span>, value: (r: ScriptRow) => r.total },
          { key: 's', header: 'Status', cell: (r: ScriptRow) => <Badge variant={r.status === 'PENDING' ? 'outline' : r.status === 'MODERATED' ? 'info' : 'success'}>{r.status.toLowerCase()}</Badge>, value: (r: ScriptRow) => r.status },
          ...(admin && !b.pushedAt ? [{ key: 'm', header: '', cell: (r: ScriptRow) => r.status !== 'PENDING' && <Button size="sm" variant="outline" onClick={(e) => { e.stopPropagation(); setModerate(r) }}><Scale />Moderate</Button> }] : []),
        ]} />
      {moderate && <ModerateDialog s={moderate} max={b.max} onClose={() => setModerate(null)} />}
    </>
  )
}

function Marker({ id, canMark, onBack, onNext }: { id: string; canMark: boolean; onBack: () => void; onNext: (id: string) => void }) {
  const qc = useQueryClient()
  const toast = useToast()
  const q = useQuery({ queryKey: ['osm', 'script', id], queryFn: () => api.get<Script>(`/osm/scripts/${id}`) })
  const [marks, setMarks] = useState<string[]>([])
  const [notes, setNotes] = useState<string[]>([])
  const [active, setActive] = useState(0)
  useEffect(() => { if (q.data) { setMarks(q.data.marks.map((m) => (m === null ? '' : String(m)))); setNotes(q.data.questions.map((_, i) => q.data.notes[i] ?? '')); setActive(0) } }, [q.data])
  const save = useMutation({
    mutationFn: () => api.put<{ next: string | null }>(`/osm/scripts/${id}`, { marks: marks.map((m) => (m === '' ? null : Number(m))), notes }),
    onSuccess: (r) => { void qc.invalidateQueries({ queryKey: ['osm'] }); if (r.next) { toast('Saved — next script'); onNext(r.next) } else { toast('Saved. Bundle complete'); onBack() } },
    onError: (e) => toast(errorMessage(e), 'error'),
  })
  if (!q.data) return <Skeleton className="h-96" />
  const s = q.data
  const total = marks.reduce((a, m) => a + (Number(m) || 0), 0)
  const max = s.questions.reduce((a, x) => a + x.max, 0)
  const editable = canMark && !s.locked
  return (
    <>
      <PageHeader title={`Script ${s.code}`} crumbs={[{ label: 'On-screen marking' }, { label: s.code }]} description="Candidate identity is hidden. Mark each answer against the scheme; half marks allowed."
        actions={<Button variant="outline" onClick={onBack}><ArrowLeft />Back to bundle</Button>} />
      <div className="grid gap-4 lg:grid-cols-[1fr_20rem]">
        <Card className="overflow-hidden">
          <div className="flex items-center justify-between border-b bg-muted/40 px-4 py-2 text-xs"><span className="font-mono">{s.code}</span><span className="flex items-center gap-1 text-muted-foreground"><EyeOff className="size-3.5" />Name, roll number & barcode masked</span></div>
          <div className="space-y-6 p-4 sm:p-6" style={{ backgroundImage: 'repeating-linear-gradient(transparent, transparent 31px, color-mix(in oklab, var(--color-info) 25%, transparent) 32px)', backgroundAttachment: 'local' }}>
            {s.questions.map((qq, i) => (
              <section key={qq.no} onClick={() => setActive(i)} className={cn('relative cursor-pointer rounded-lg border-l-4 pl-4 pr-12 transition', active === i ? 'border-brand' : 'border-transparent')}>
                <p className="text-xs font-semibold text-muted-foreground">Q{qq.no}. {qq.text} <span className="font-normal">[{qq.max}]</span></p>
                <p className="mt-1 whitespace-pre-wrap text-lg leading-8 text-[#1d3a8a] dark:text-sky-200" style={{ fontFamily: '"Segoe Print", "Bradley Hand", "Comic Sans MS", cursive' }}>{s.answers[i] || '— not attempted —'}</p>
                {marks[i] !== '' && marks[i] !== undefined && <span className="absolute right-0 top-0 rotate-6 rounded-full border-2 border-danger px-2 font-bold text-danger" aria-hidden>{marks[i]}</span>}
              </section>
            ))}
          </div>
        </Card>
        <Card className="h-fit p-4 lg:sticky lg:top-4">
          <p className="font-semibold">Marks</p>
          <div className="mt-2 space-y-3">
            {s.questions.map((qq, i) => (
              <div key={qq.no} className={cn('rounded-lg border p-2', active === i && 'border-brand')}>
                <div className="flex items-center gap-2">
                  <label htmlFor={`m${i}`} className="w-10 text-sm font-medium">Q{qq.no}</label>
                  <Input id={`m${i}`} className="w-20" inputMode="decimal" disabled={!editable} value={marks[i] ?? ''} onFocus={() => setActive(i)}
                    onChange={(e) => setMarks(marks.map((m, j) => (j === i ? e.target.value : m)))} aria-invalid={marks[i] !== '' && !(Number(marks[i]) >= 0 && Number(marks[i]) <= qq.max)} />
                  <span className="text-sm text-muted-foreground">/ {qq.max}</span>
                  {editable && <div className="ml-auto flex gap-1">{[0, qq.max].map((v) => <button key={v} type="button" className="rounded border px-1.5 text-xs hover:bg-muted" onClick={() => setMarks(marks.map((m, j) => (j === i ? String(v) : m)))}>{v}</button>)}</div>}
                </div>
                <Input className="mt-1.5 h-8 text-xs" placeholder="Comment (optional)" disabled={!editable} value={notes[i] ?? ''} onChange={(e) => setNotes(notes.map((n, j) => (j === i ? e.target.value : n)))} aria-label={`Comment on question ${qq.no}`} />
              </div>
            ))}
          </div>
          <p className="mt-3 flex justify-between border-t pt-2 font-semibold"><span>Total</span><span className="tabular-nums">{total} / {max}</span></p>
          {s.moderation && <p className="mt-2 rounded bg-info/10 p-2 text-xs">Moderated {s.moderation.delta >= 0 ? '+' : ''}{s.moderation.delta} by {s.moderation.by}: {s.moderation.note}</p>}
          {editable && <Button className="mt-3 w-full" loading={save.isPending} disabled={marks.some((m) => m === '')} onClick={() => save.mutate()}>Save & next script<ChevronRight /></Button>}
        </Card>
      </div>
    </>
  )
}

function ModerateDialog({ s, max, onClose }: { s: ScriptRow; max: number; onClose: () => void }) {
  const qc = useQueryClient()
  const toast = useToast()
  const [delta, setDelta] = useState('0')
  const [note, setNote] = useState('')
  const save = useMutation({ mutationFn: () => api.post(`/osm/scripts/${s.id}/moderate`, { delta: Number(delta), note }), onSuccess: () => { toast('Moderation recorded'); void qc.invalidateQueries({ queryKey: ['osm'] }); onClose() }, onError: (e) => toast(errorMessage(e), 'error') })
  return (
    <Dialog open onClose={onClose} title={`Moderate ${s.code}`} description={`Examiner total ${s.total} / ${max}. Adjust after re-checking the script.`}
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button loading={save.isPending} onClick={() => save.mutate()}>Record</Button></>}>
      <div className="grid gap-3 sm:grid-cols-[8rem_1fr]">
        <Field label="Adjustment (±)">{(id) => <Input id={id} type="number" step={0.5} value={delta} onChange={(e) => setDelta(e.target.value)} />}</Field>
        <Field label="Reason">{(id) => <Input id={id} value={note} placeholder="e.g. Q3 under-marked against scheme" onChange={(e) => setNote(e.target.value)} />}</Field>
      </div>
    </Dialog>
  )
}
