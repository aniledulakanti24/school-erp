import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckCircle2, Lock, MessageSquareHeart } from 'lucide-react'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/queries'
import { useMe } from '@/lib/session'
import { cn } from '@/lib/utils'
import { DataTable } from '@/components/DataTable'
import { Badge, Button, Card, Dialog, EmptyState, Field, PageHeader, Progress, Skeleton, useToast } from '@/components/ui'

type Q = { id: string; text: string }
type Mine = { term: string; questions: Q[]; courses: { sectionId: string; courseId: string; course?: string; teacher?: string; done: boolean }[] }
type Item = { key: string; course?: string; section?: string; teacher?: string; responses: number; classSize: number; shown: boolean; avg: Record<string, number | null>; overall: number | null; comments: string[] }
type Report = { term: string; questions: Q[]; minResponses: number; items: Item[] }

/** Anonymous end-of-term course feedback (NAAC criterion 1.4). Results stay hidden below a minimum number of responses. */
export default function FeedbackPage() {
  const { user } = useMe()
  return (
    <>
      <PageHeader title="Course feedback" crumbs={[{ label: user.role === 'STUDENT' ? 'My records' : 'Reports' }, { label: 'Course feedback' }]} description={user.role === 'STUDENT' ? 'Anonymous — your name is never stored with your answers' : 'Anonymous student feedback on every course and teacher'} />
      {user.role === 'STUDENT' ? <Give /> : <ReportView />}
    </>
  )
}

function Give() {
  const qc = useQueryClient()
  const toast = useToast()
  const q = useQuery({ queryKey: ['feedback-mine'], queryFn: () => api.get<Mine>('/feedback/mine') })
  const [open, setOpen] = useState<Mine['courses'][number] | null>(null)
  const [ratings, setRatings] = useState<Record<string, number>>({})
  const [comment, setComment] = useState('')
  const send = useMutation({ mutationFn: () => api.post('/feedback', { sectionId: open!.sectionId, courseId: open!.courseId, ratings, comment }), onSuccess: () => { toast('Thank you — submitted anonymously'); setOpen(null); setRatings({}); setComment(''); void qc.invalidateQueries({ queryKey: ['feedback-mine'] }) }, onError: (e) => toast(errorMessage(e), 'error') })
  if (!q.data) return <Skeleton className="h-64" />
  const done = q.data.courses.filter((c) => c.done).length
  return (
    <>
      <Card className="mb-4 flex flex-wrap items-center gap-3 p-4 text-sm"><Lock className="size-4 text-success" /><span className="flex-1">{q.data.term} · {done} of {q.data.courses.length} courses done. Teachers only see averages once at least five classmates have answered.</span><Progress value={(done / Math.max(1, q.data.courses.length)) * 100} className="w-40" /></Card>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{q.data.courses.map((c) => (
        <Card key={c.courseId} className="flex items-center gap-3 p-4">
          <div className="min-w-0 flex-1"><p className="font-medium">{c.course}</p><p className="text-xs text-muted-foreground">{c.teacher}</p></div>
          {c.done ? <Badge variant="success"><CheckCircle2 className="me-1 size-3" />done</Badge> : <Button size="sm" onClick={() => setOpen(c)}>Give feedback</Button>}
        </Card>
      ))}</div>
      {open && (
        <Dialog open wide onClose={() => setOpen(null)} title={`${open.course} · ${open.teacher}`} description="1 = strongly disagree, 5 = strongly agree" footer={<><Button variant="outline" onClick={() => setOpen(null)}>Cancel</Button><Button disabled={q.data.questions.some((x) => !ratings[x.id])} loading={send.isPending} onClick={() => send.mutate()}>Submit anonymously</Button></>}>
          <div className="space-y-3">{q.data.questions.map((x) => (
            <div key={x.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span>{x.text}</span>
              <div className="flex gap-1" role="radiogroup" aria-label={x.text}>{[1, 2, 3, 4, 5].map((n) => <button key={n} role="radio" aria-checked={ratings[x.id] === n} onClick={() => setRatings((r) => ({ ...r, [x.id]: n }))} className={cn('size-9 cursor-pointer rounded-lg border text-sm font-medium', ratings[x.id] === n ? 'border-brand bg-brand text-white' : 'border-border hover:bg-muted')}>{n}</button>)}</div>
            </div>
          ))}</div>
          <Field label="Anything else? (optional — avoid details that identify you)" className="mt-4">{(id) => <textarea id={id} rows={3} className="w-full rounded-lg border border-border bg-card p-2 text-sm" value={comment} onChange={(e) => setComment(e.target.value)} />}</Field>
        </Dialog>
      )}
    </>
  )
}

function ReportView() {
  const q = useQuery({ queryKey: ['feedback-report'], queryFn: () => api.get<Report>('/feedback/report') })
  const [open, setOpen] = useState<Item | null>(null)
  if (!q.data) return <Skeleton className="h-64" />
  const r = q.data
  const tone = (v: number | null) => (v === null ? 'muted' : v >= 4 ? 'success' : v >= 3 ? 'info' : 'danger') as 'muted' | 'success' | 'info' | 'danger'
  return (
    <>
      <p className="mb-3 text-sm text-muted-foreground">{r.term} · averages appear once {r.minResponses} or more students respond.</p>
      <DataTable rows={r.items} rowKey={(x) => x.key} exportName="course-feedback" searchPlaceholder="Search course or teacher" onRowClick={(x) => x.shown && setOpen(x)}
        empty={<EmptyState icon={<MessageSquareHeart />} title="No responses yet" />}
        tabs={[{ id: 'all', label: 'All', test: () => true }, { id: 'low', label: 'Below 3.5', test: (x) => x.overall !== null && x.overall < 3.5 }, { id: 'hidden', label: 'Too few responses', test: (x) => !x.shown }]}
        columns={[
          { key: 'c', header: 'Course', cell: (x) => <><p className="font-medium">{x.course}</p><p className="text-xs text-muted-foreground">{x.section}</p></>, value: (x) => x.course },
          { key: 't', header: 'Teacher', cell: (x) => x.teacher, value: (x) => x.teacher, hideBelow: 'md' },
          { key: 'n', header: 'Responses', cell: (x) => `${x.responses} / ${x.classSize}`, value: (x) => x.responses },
          { key: 'o', header: 'Overall', cell: (x) => x.shown ? <Badge variant={tone(x.overall)}>{x.overall?.toFixed(1)} / 5</Badge> : <span className="text-xs text-muted-foreground">hidden</span>, value: (x) => x.overall },
        ]} />
      {open && (
        <Dialog open wide onClose={() => setOpen(null)} title={`${open.course} · ${open.teacher}`} description={`${open.responses} responses from ${open.classSize} students`}>
          <div className="space-y-2">{r.questions.map((x) => <div key={x.id} className="text-sm"><div className="flex justify-between"><span>{x.text}</span><span className="tabular-nums">{open.avg[x.id]}</span></div><Progress value={((open.avg[x.id] ?? 0) / 5) * 100} className="mt-1" tone={(open.avg[x.id] ?? 0) >= 4 ? 'success' : (open.avg[x.id] ?? 0) >= 3 ? 'brand' : 'danger'} /></div>)}</div>
          {open.comments.length > 0 && <><p className="mb-1 mt-4 text-sm font-semibold">Comments</p><ul className="space-y-1 text-sm">{open.comments.map((c, i) => <li key={i} className="rounded bg-muted p-2">“{c}”</li>)}</ul></>}
        </Dialog>
      )}
    </>
  )
}
