import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowDown, ArrowUp, BookOpen, Plus, RotateCcw, Save, Trash2 } from 'lucide-react'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/queries'
import { useFormat, useMe } from '@/lib/session'
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, EmptyState, Input, PageHeader, Select, Skeleton, useToast } from '@/components/ui'

type Data = { options: { courseId: string; course: string; program: string }[]; pick: { courseId: string; course: string; program: string } | null; topics: { id: string; name: string }[]; source: 'default' | 'school'; updatedBy: string | null; updatedAt: string | null; syllabus: { title: string; topics: string[] }[]; usage: Record<string, number> }

/** Each school’s own topic list per subject and class, in teaching order. Growth, question tagging and practice use it. */
export default function TopicsPage() {
  const f = useFormat()
  const { user } = useMe()
  const qc = useQueryClient()
  const toast = useToast()
  const [courseId, setCourseId] = useState('')
  const q = useQuery({ queryKey: ['topics', courseId], queryFn: () => api.get<Data>(`/topics${courseId ? `?courseId=${courseId}` : ''}`), placeholderData: (p) => p })
  const [list, setList] = useState<{ id?: string; name: string }[] | null>(null)
  const [loaded, setLoaded] = useState('')
  const [adding, setAdding] = useState('')
  const d = q.data
  if (d?.pick && loaded !== d.pick.courseId + d.updatedAt) { setLoaded(d.pick.courseId + d.updatedAt); setList(null) }
  const topics = list ?? d?.topics ?? []
  const dirty = list !== null
  const save = useMutation({ mutationFn: () => api.put(`/topics/${d!.pick!.courseId}`, { topics }), onSuccess: () => { toast('Topic list saved. Growth pages and question tagging now use it.', 'success'); setList(null); void qc.invalidateQueries() }, onError: (e) => toast(errorMessage(e), 'error') })
  const reset = useMutation({ mutationFn: () => api.del(`/topics/${d!.pick!.courseId}`), onSuccess: () => { toast('Back to the built-in list', 'success'); setList(null); void qc.invalidateQueries() }, onError: (e) => toast(errorMessage(e), 'error') })
  const move = (i: number, dir: -1 | 1) => { const n = [...topics]; const j = i + dir; if (j < 0 || j >= n.length) return; [n[i], n[j]] = [n[j], n[i]]; setList(n) }
  return (
    <>
      <PageHeader title="Topics & syllabus" crumbs={[{ label: 'Exams', to: '/exams' }, { label: 'Topics & syllabus' }]} description="Match topics to your own textbooks and board. Tests cover topics in this order; growth reports, question tagging and practice use these names."
        actions={dirty && <Button loading={save.isPending} onClick={() => save.mutate()}><Save />Save topic list</Button>} />
      {!d ? <Skeleton className="h-96" /> : !d.pick ? <Card><EmptyState icon={<BookOpen />} title="No subjects" description="You don’t teach a subject with assessments yet." /></Card> : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <Card>
            <CardHeader>
              <div className="min-w-0"><CardTitle>{d.pick.program} · {d.pick.course}</CardTitle><p className="mt-0.5 text-xs text-muted-foreground">{d.source === 'school' ? `Your school’s list · last changed by ${d.updatedBy} on ${f.date(d.updatedAt!, { day: 'numeric', month: 'short' })}` : 'Built-in list for this subject and stage — edit it to match your books'}</p></div>
              <Select aria-label="Subject" className="w-auto min-w-56" value={d.pick.courseId} onChange={(e) => { if (dirty && !confirm('Discard unsaved changes?')) return; setCourseId(e.target.value) }}>{d.options.map((o) => <option key={o.courseId} value={o.courseId}>{o.program} · {o.course}</option>)}</Select>
            </CardHeader>
            <CardContent>
              <ol className="space-y-1.5">{topics.map((t, i) => { const used = t.id ? d.usage[t.id] ?? 0 : 0; return (
                <li key={t.id ?? `new-${i}`} className="flex items-center gap-2">
                  <span className="w-6 text-end text-xs tabular-nums text-muted-foreground">{i + 1}</span>
                  <Input aria-label={`Topic ${i + 1}`} value={t.name} onChange={(e) => setList(topics.map((x, k) => (k === i ? { ...x, name: e.target.value } : x)))} className="flex-1" />
                  {used > 0 && <Badge variant="muted">{used} tagged</Badge>}
                  <Button size="icon" variant="ghost" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp /></Button>
                  <Button size="icon" variant="ghost" aria-label="Move down" disabled={i === topics.length - 1} onClick={() => move(i, 1)}><ArrowDown /></Button>
                  <Button size="icon" variant="ghost" aria-label="Remove" className="text-danger" onClick={() => (!used || confirm(`${used} tagged question(s) use “${t.name}”. Their marks will no longer count towards a topic. Remove it?`)) && setList(topics.filter((_, k) => k !== i))}><Trash2 /></Button>
                </li>) })}</ol>
              <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (adding.trim()) { setList([...topics, { name: adding.trim() }]); setAdding('') } }}>
                <Input aria-label="New topic" value={adding} onChange={(e) => setAdding(e.target.value)} placeholder="Add a topic, e.g. Chapter 7: Fractions" className="flex-1" />
                <Button type="submit" variant="outline" disabled={!adding.trim()}><Plus />Add</Button>
              </form>
              <div className="mt-4 flex flex-wrap gap-2 border-t border-border pt-3">
                {dirty && <Button variant="ghost" onClick={() => setList(null)}>Discard changes</Button>}
                {d.source === 'school' && user.role === 'INST_ADMIN' && <Button variant="ghost" loading={reset.isPending} onClick={() => confirm('Go back to the built-in topic list for this subject?') && reset.mutate()}><RotateCcw />Use built-in list</Button>}
              </div>
            </CardContent>
          </Card>
          <div className="space-y-4">
            <Card className="p-4 text-[13px]">
              <p className="font-semibold">How topics are used</p>
              <ul className="mt-2 list-disc space-y-1 ps-4 text-muted-foreground">
                <li>Periodic tests cover the first and middle parts of the list; half-yearly and annual exams cover more.</li>
                <li>Teachers tag each question to a topic in <b>Question-wise marks</b>; those marks give exact topic results.</li>
                <li>Until then, topic results are <b>estimated</b> from the test total and labelled so.</li>
              </ul>
            </Card>
            {d.syllabus.length > 0 && (
              <Card className="p-4">
                <p className="text-[13px] font-semibold">From your lesson plans</p>
                <p className="mb-2 text-xs text-muted-foreground">Units already planned for this subject. Use them as the topic list in one click.</p>
                <ul className="mb-3 space-y-1 text-xs">{d.syllabus.map((u) => <li key={u.title}>{u.title}</li>)}</ul>
                <Button size="sm" variant="outline" onClick={() => setList(d.syllabus.map((u) => ({ name: u.title })))}>Use these units</Button>
              </Card>
            )}
          </div>
        </div>
      )}
    </>
  )
}
