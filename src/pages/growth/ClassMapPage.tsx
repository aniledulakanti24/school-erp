import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { MessageSquare, PencilLine, PlayCircle, RotateCcw, Send, ShieldCheck, Users } from 'lucide-react'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/queries'
import { cn } from '@/lib/utils'
import { masteryBand, topicLabel } from '@/lib/topics'
import { BulkMessageDialog } from '@/components/Bulk'
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, EmptyState, PageHeader, Select, Skeleton, StatCard, useToast } from '@/components/ui'

type ClassMap = {
  options: { sectionId: string; section: string; courseId: string; course: string }[]
  pick: { sectionId: string; section: string; courseId: string; course: string } | null
  subjectAvg: number | null
  topics: { id: string; name: string; classAvg: number | null; assessed: number; below50: number }[]
  learners: { id: string; name: string; rollNo: number; topics: Record<string, number | null> }[]
  reteach: { id: string; name: string; classAvg: number | null; below50: number }[]
  groups: { topicId: string; topic: string; learners: { id: string; name: string; pct: number | null }[] }[]
  estimated?: boolean
}
const CELL: Record<string, string> = { strong: 'bg-success/20 text-success', developing: 'bg-warning/20 text-warning', 'needs-work': 'bg-danger/20 text-danger', none: 'bg-muted text-muted-foreground' }
const short = topicLabel

/** Which topics a class is weak in, who needs help with what, and one click to assign practice or message parents. */
export default function ClassMapPage() {
  const toast = useToast()
  const [sel, setSel] = useState('')
  const [sectionId, courseId] = sel.split('|')
  const q = useQuery({ queryKey: ['mastery-class', sel], queryFn: () => api.get<ClassMap>(`/mastery-class${sel ? `?sectionId=${sectionId}&courseId=${courseId}` : ''}`), placeholderData: (p) => p })
  const [msg, setMsg] = useState<string[] | null>(null)
  const assign = useMutation({
    mutationFn: async (g: ClassMap['groups'][number]) => { for (const l of g.learners) await api.post('/practice', { learnerId: l.id, courseId: q.data!.pick!.courseId, topicId: g.topicId }); return g },
    onSuccess: (g) => toast(`Practice on ${short(g.topic)} assigned to ${g.learners.length} learners. It appears on their Growth page.`, 'success'),
    onError: (e) => toast(errorMessage(e), 'error'),
  })
  const digest = useMutation({ mutationFn: (sectionId: string) => api.post<{ sent: number }>('/digest/send', { sectionId, channel: 'WHATSAPP' }), onSuccess: (r) => toast(`Weekly summary sent to ${r.sent} families (WhatsApp, simulated)`, 'success'), onError: (e) => toast(errorMessage(e), 'error') })
  const d = q.data
  return (
    <>
      <PageHeader title="Class topic map" description="Topic-by-topic results for a class, built from question-wise marks, tests and practice"
        actions={d?.pick && <><Button variant="outline" loading={digest.isPending} onClick={() => confirm(`Send this week’s summary to every family in ${d.pick!.section} by WhatsApp?`) && digest.mutate(d.pick!.sectionId)}><Send />Send weekly summary</Button><Link to={`/exams/questions?section=${d.pick.sectionId}&course=${d.pick.courseId}`}><Button variant="outline"><PencilLine />Enter question-wise marks</Button></Link></>} />
      {!d ? <Skeleton className="h-96" /> : !d.pick ? <Card><EmptyState icon={<Users />} title="No classes" description="You don’t teach a subject with assessments yet." /></Card> : (
        <>
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <Select aria-label="Class and subject" className="w-auto min-w-64" value={`${d.pick.sectionId}|${d.pick.courseId}`} onChange={(e) => setSel(e.target.value)}>
              {d.options.map((o) => <option key={`${o.sectionId}|${o.courseId}`} value={`${o.sectionId}|${o.courseId}`}>{o.section} · {o.course}</option>)}
            </Select>
            <span className="text-xs text-muted-foreground">Colours: green 75%+, amber 50–74%, red below 50%</span>
            {d.estimated && <Link to={`/exams/questions?section=${d.pick.sectionId}&course=${d.pick.courseId}`} className="rounded-full bg-warning/10 px-2.5 py-0.5 text-xs font-medium text-warning hover:underline" title="No question-wise marks yet: topic results are spread from each test total">Estimated from test totals — enter question-wise marks for exact results</Link>}
          </div>
          <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard label="Class average" value={d.subjectAvg === null ? '—' : `${Math.round(d.subjectAvg)}%`} icon={<Users />} hint={`${d.learners.length} learners`} />
            <StatCard label="Topics assessed" value={`${d.topics.filter((t) => t.assessed).length}/${d.topics.length}`} icon={<PencilLine />} tone="info" />
            <StatCard label="Topics to reteach" value={d.reteach.length} icon={<RotateCcw />} tone={d.reteach.length ? 'warning' : 'success'} hint={d.reteach[0] ? short(d.reteach[0].name) : 'none right now'} />
            <StatCard label="Learners needing support" value={new Set(d.groups.flatMap((g) => g.learners.map((l) => l.id))).size} icon={<PlayCircle />} tone="danger" hint="below 50% in at least one topic" />
          </div>
          <ReviewCard sectionId={d.pick.sectionId} section={d.pick.section} />
          <div className="mb-4 grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader><CardTitle>Reteach these topics</CardTitle></CardHeader>
              <CardContent>{!d.reteach.length ? <p className="text-sm text-muted-foreground">No topic is weak for the class as a whole.</p> : <ul className="space-y-2">{d.reteach.map((t) => <li key={t.id} className="flex items-center gap-3 text-[13px]"><span className="min-w-0 flex-1 font-medium">{t.name}</span><span className="text-xs text-muted-foreground">{t.below50} below 50%</span><Badge variant={(t.classAvg ?? 0) < 55 ? 'danger' : 'warning'}>{Math.round(t.classAvg ?? 0)}%</Badge></li>)}</ul>}</CardContent>
            </Card>
            <Card>
              <CardHeader><CardTitle>Support groups</CardTitle></CardHeader>
              <CardContent>{!d.groups.length ? <p className="text-sm text-muted-foreground">No group needs extra support.</p> : <ul className="space-y-3">{d.groups.map((g) => (
                <li key={g.topicId} className="rounded-lg border border-border p-2.5">
                  <div className="flex items-center gap-2"><p className="min-w-0 flex-1 text-[13px] font-semibold">{short(g.topic)} · {g.learners.length}</p>
                    <Button size="sm" variant="outline" loading={assign.isPending && assign.variables?.topicId === g.topicId} onClick={() => assign.mutate(g)}><PlayCircle />Assign practice</Button>
                    <Button size="sm" variant="ghost" onClick={() => setMsg(g.learners.map((l) => l.id))}><MessageSquare />Parents</Button></div>
                  <p className="mt-1 text-xs text-muted-foreground">{g.learners.map((l) => `${l.name.split(' ')[0]} ${Math.round(l.pct ?? 0)}%`).join(' · ')}</p>
                </li>))}</ul>}</CardContent>
            </Card>
          </div>
          <Card className="overflow-x-auto">
            <table className="w-full min-w-[640px] border-separate border-spacing-0.5 text-xs">
              <thead><tr><th className="sticky start-0 bg-card px-2 py-2 text-start font-medium text-muted-foreground">Learner</th>{d.topics.map((t) => <th key={t.id} className="w-20 px-1 py-2 align-bottom font-medium text-muted-foreground"><span className="line-clamp-3" title={t.name}>{short(t.name)}</span></th>)}</tr>
                <tr><td className="sticky start-0 bg-card px-2 py-1 font-semibold">Class average</td>{d.topics.map((t) => <td key={t.id} className={cn('rounded px-1 py-1 text-center font-semibold tabular-nums', CELL[masteryBand(t.classAvg)])}>{t.classAvg === null ? '—' : Math.round(t.classAvg)}</td>)}</tr></thead>
              <tbody>{d.learners.map((l) => (
                <tr key={l.id}><td className="sticky start-0 bg-card px-2 py-1"><Link to={`/growth/${l.id}`} className="hover:text-brand hover:underline"><span className="tabular-nums text-muted-foreground">{l.rollNo}</span> {l.name}</Link></td>
                  {d.topics.map((t) => { const v = l.topics[t.id] ?? null; return <td key={t.id} className={cn('rounded px-1 py-1 text-center tabular-nums', CELL[masteryBand(v)])}>{v === null ? '·' : Math.round(v)}</td> })}</tr>))}</tbody>
            </table>
          </Card>
        </>
      )}
      {msg && <BulkMessageDialog learnerIds={msg} onClose={() => setMsg(null)} />}
    </>
  )
}

type ReviewList = { required: boolean; canApprove: boolean; learners: { id: string; name: string; rollNo: number; approvedAt: string | null; by: string | null; edited: boolean }[] }
/** Review mode: which families still wait for this week’s focus areas, and one click to approve the rest. */
function ReviewCard({ sectionId, section }: { sectionId: string; section: string }) {
  const qc = useQueryClient()
  const toast = useToast()
  const q = useQuery({ queryKey: ['insight-review', sectionId], queryFn: () => api.get<ReviewList>(`/insight-review?sectionId=${sectionId}`) })
  const all = useMutation({ mutationFn: () => api.post<{ approved: number }>('/insight-review/approve-all', { sectionId }), onSuccess: (r) => { toast(`Shared with ${r.approved} families`, 'success'); void qc.invalidateQueries({ queryKey: ['insight-review', sectionId] }) }, onError: (e) => toast(errorMessage(e), 'error') })
  const d = q.data
  if (!d?.required) return null
  const pending = d.learners.filter((l) => !l.approvedAt)
  return (
    <Card className="mb-4 p-4">
      <div className="flex flex-wrap items-center gap-3">
        <ShieldCheck className="size-5 text-brand" />
        <div className="min-w-0 flex-1"><p className="text-sm font-semibold">Review before families see it</p><p className="text-xs text-muted-foreground">{pending.length ? `${pending.length} of ${d.learners.length} learners in ${section} are waiting for your review. Open a learner to hide a topic, reword a tip or add a note.` : `All ${d.learners.length} families in ${section} can see this week’s focus areas.`}</p></div>
        {d.canApprove && pending.length > 0 && <Button size="sm" loading={all.isPending} onClick={() => confirm(`Share focus areas with all ${pending.length} waiting families as they are?`) && all.mutate()}>Approve all {pending.length}</Button>}
      </div>
      {pending.length > 0 && <div className="mt-2 flex flex-wrap gap-1.5">{pending.slice(0, 16).map((l) => <Link key={l.id} to={`/growth/${l.id}`} className="rounded-full border border-border-strong px-2.5 py-0.5 text-xs hover:bg-muted">{l.rollNo}. {l.name.split(' ')[0]}</Link>)}{pending.length > 16 && <span className="text-xs text-muted-foreground">+{pending.length - 16} more</span>}</div>}
    </Card>
  )
}
