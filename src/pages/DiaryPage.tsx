import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { BookCheck, CheckCircle2, NotebookPen, Plus } from 'lucide-react'
import { api } from '@/lib/api'
import type { Dashboard } from '@/lib/apiTypes'
import { errorMessage } from '@/lib/queries'
import { useFormat, useMe } from '@/lib/session'
import { cn, isoDate } from '@/lib/utils'
import type { HomeworkEntry } from '@/types'
import { Avatar, Button, Card, Dialog, EmptyState, Field, Input, PageHeader, Progress, Select, Skeleton, useToast } from '@/components/ui'
import { CountUp, stagger } from '@/components/motion'
import { subjectEmoji } from '@/components/ReportCardView'
import { ChildSwitcher, toSwitchKid } from '@/components/ChildSwitcher'

type Entry = HomeworkEntry & { course?: string; acked?: boolean; ackCount?: number }
type Staff = { sections: { id: string; name: string }[]; courses: { id: string; name?: string }[]; sectionId: string; classSize: number; entries: Entry[] }

/** Daily homework diary: teachers post, families see it the same evening and sign it off. */
export default function DiaryPage() {
  const { user } = useMe()
  return (
    <>
      <PageHeader title="Homework diary" crumbs={[{ label: user.role === 'GUARDIAN' ? 'My children' : 'My work' }, { label: 'Diary' }]} description={user.role === 'GUARDIAN' ? 'Today’s homework — tap “Seen” to sign the diary' : user.role === 'STUDENT' ? 'What is due and when' : 'Post homework once; every family sees it and signs it off'} />
      {user.role === 'GUARDIAN' || user.role === 'STUDENT' ? <FamilyDiary /> : <TeacherDiary />}
    </>
  )
}

function FamilyDiary() {
  const { user } = useMe()
  const f = useFormat()
  const qc = useQueryClient()
  const toast = useToast()
  const dash = useQuery({ queryKey: ['dashboard'], queryFn: () => api.get<Dashboard>('/dashboard'), enabled: user.role === 'GUARDIAN' })
  const kids = dash.data?.kind === 'guardian' ? dash.data.children.map((c) => c.learner) : []
  const [kid, setKid] = useState('')
  const learnerId = user.role === 'GUARDIAN' ? kid || kids[0]?.id : undefined
  const q = useQuery({ queryKey: ['diary', learnerId], queryFn: () => api.get<{ entries: Entry[]; learnerId: string }>(`/diary${learnerId ? `?learnerId=${learnerId}` : ''}`), enabled: user.role === 'STUDENT' || !!learnerId })
  const ack = useMutation({ mutationFn: (id: string) => api.post(`/diary/${id}/ack`, { learnerId }), onSuccess: () => { toast('Signed'); void qc.invalidateQueries({ queryKey: ['diary'] }); void qc.invalidateQueries({ queryKey: ['briefing'] }) }, onError: (e) => toast(errorMessage(e), 'error') })
  const entries = q.data?.entries ?? []
  const byDate = entries.reduce<Record<string, Entry[]>>((a, e) => ({ ...a, [e.date]: [...(a[e.date] ?? []), e] }), {})
  const today = isoDate(new Date())
  const tomorrow = isoDate(new Date(Date.now() + 86400_000))
  const toSign = entries.filter((e) => !e.acked).length
  const dueSoon = entries.filter((e) => e.dueDate === today || e.dueDate === tomorrow).length
  const due = (d: string) => d < today ? { t: `Was due ${f.date(d, { day: 'numeric', month: 'short' })}`, c: 'bg-muted text-muted-foreground' } : d === today ? { t: 'Due today', c: 'bg-danger/10 text-danger' } : d === tomorrow ? { t: 'Due tomorrow', c: 'bg-coral-soft text-coral' } : { t: `Due ${f.date(d, { day: 'numeric', month: 'short' })}`, c: 'bg-warning/12 text-warning' }
  let k = 0
  return (
    <>
      <ChildSwitcher className="mb-4" kids={kids.map(toSwitchKid)} value={learnerId ?? ''} onChange={setKid} />
      {q.data && entries.length > 0 && (
        <div className="mb-5 grid grid-cols-3 gap-3">
          {[[entries.length, 'Homework posted', '📚', 'bg-brand-soft'], ...(user.role === 'GUARDIAN' ? [[toSign, 'Waiting for your sign', '✍️', toSign ? 'bg-coral-soft' : 'bg-success/10']] : []), [dueSoon, 'Due today or tomorrow', '⏰', 'bg-warning/10']].map(([n, label, emoji, cls], i) => (
            <div key={String(label)} className={cn('anim-rise flex items-center gap-3 rounded-2xl p-3', String(cls))} style={stagger(i)}>
              <span className="hidden size-11 place-items-center rounded-2xl bg-white text-xl shadow-sm sm:grid">{emoji}</span>
              <div><p className="text-xl font-semibold tabular-nums"><CountUp value={Number(n)} /></p><p className="text-xs text-muted-foreground">{label}</p></div>
            </div>
          ))}
        </div>
      )}
      {!q.data ? <Skeleton className="h-64" /> : !entries.length ? <Card><EmptyState icon={<NotebookPen />} title="No homework posted yet" /></Card> : Object.entries(byDate).map(([date, list]) => (
        <section key={date} className="mb-5">
          <h2 className="mb-2.5 flex items-center gap-2 text-sm font-semibold">
            <span className={cn('rounded-full px-2.5 py-0.5 text-xs', date === today ? 'bg-brand text-white' : 'bg-muted text-muted-foreground')}>{date === today ? 'Today' : f.date(date, { weekday: 'short' })}</span>
            <span className="text-muted-foreground">{f.date(date, { day: 'numeric', month: 'long' })}</span>
            <span className="h-px flex-1 bg-border" />
          </h2>
          <div className="grid gap-3 md:grid-cols-2">{list.map((e) => { const d = due(e.dueDate); return (
            <Card key={e.id} className={cn('anim-rise lift group flex gap-3 p-4', e.acked && 'ring-1 ring-success/25')} style={stagger(k++)}>
              <span className="hover-wiggle grid size-11 shrink-0 place-items-center rounded-2xl bg-brand-soft text-xl">{subjectEmoji(e.course ?? '')}</span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs font-medium text-muted-foreground">{e.course}</span>
                  <span className={cn('ms-auto rounded-full px-2 py-0.5 text-[11px] font-semibold', d.c)}>{d.t}</span>
                </div>
                <p className="mt-0.5 font-semibold">{e.title.replace(`${e.course}: `, '')}</p>
                <p className="mt-1 text-[13px] text-muted-foreground">{e.details}</p>
                <div className="mt-3 flex items-center justify-between gap-2 text-xs text-muted-foreground">
                  <span className="flex items-center gap-1.5"><Avatar name={e.by} className="size-5 text-[9px]" />{e.by}</span>
                  {user.role === 'GUARDIAN' && (e.acked
                    ? <span className="anim-pop flex items-center gap-1 rounded-full bg-success/12 px-2.5 py-1 font-semibold text-success"><CheckCircle2 className="size-3.5" />Signed</span>
                    : <Button size="sm" loading={ack.isPending && ack.variables === e.id} onClick={() => ack.mutate(e.id)}><BookCheck />Mark as seen</Button>)}
                </div>
              </div>
            </Card>
          ) })}</div>
        </section>
      ))}
    </>
  )
}

function TeacherDiary() {
  const f = useFormat()
  const [sectionId, setSectionId] = useState('')
  const q = useQuery({ queryKey: ['diary-staff', sectionId], queryFn: () => api.get<Staff>(`/diary${sectionId ? `?sectionId=${sectionId}` : ''}`) })
  const [posting, setPosting] = useState(false)
  if (!q.data) return <Skeleton className="h-64" />
  const d = q.data
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Select aria-label="Class" className="w-auto" value={d.sectionId} onChange={(e) => setSectionId(e.target.value)}>{d.sections.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>
        <Button onClick={() => setPosting(true)}><Plus />Post homework</Button>
      </div>
      {!d.entries.length ? <Card><EmptyState icon={<NotebookPen />} title="Nothing posted for this class yet" /></Card> : (
        <div className="grid gap-3 md:grid-cols-2">{d.entries.map((e, i) => (
          <Card key={e.id} className="anim-rise lift p-4" style={stagger(i)}>
            <div className="flex items-start justify-between gap-2"><div className="flex items-center gap-2.5"><span className="grid size-9 place-items-center rounded-xl bg-brand-soft text-lg">{subjectEmoji(e.course ?? "")}</span><div><p className="text-xs text-muted-foreground">{e.course}</p><p className="font-semibold">{e.title}</p></div></div><span className="text-xs text-muted-foreground">{f.date(e.date, { day: 'numeric', month: 'short' })} → {f.date(e.dueDate, { day: 'numeric', month: 'short' })}</span></div>
            <p className="mt-2 text-sm text-muted-foreground">{e.details}</p>
            <div className="mt-3 flex items-center gap-2 text-xs"><Progress value={((e.ackCount ?? 0) / Math.max(1, d.classSize)) * 100} className="flex-1" /><span className={cn('tabular-nums', (e.ackCount ?? 0) < d.classSize / 2 && 'text-warning')}>{e.ackCount}/{d.classSize} families signed</span></div>
          </Card>
        ))}</div>
      )}
      {posting && <PostDialog d={d} onClose={() => setPosting(false)} />}
    </>
  )
}

function PostDialog({ d, onClose }: { d: Staff; onClose: () => void }) {
  const qc = useQueryClient()
  const toast = useToast()
  const tomorrow = new Date(Date.now() + 86400_000).toISOString().slice(0, 10)
  const [b, setB] = useState({ courseId: d.courses[0]?.id ?? '', title: '', details: '', dueDate: tomorrow })
  const post = useMutation({ mutationFn: () => api.post('/diary', { ...b, sectionId: d.sectionId }), onSuccess: () => { toast('Posted — families will see it in their diary'); void qc.invalidateQueries({ queryKey: ['diary-staff'] }); onClose() }, onError: (e) => toast(errorMessage(e), 'error') })
  return (
    <Dialog open onClose={onClose} title="Post homework" footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button loading={post.isPending} onClick={() => post.mutate()}>Post</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Subject">{(id) => <Select id={id} value={b.courseId} onChange={(e) => setB({ ...b, courseId: e.target.value })}>{d.courses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>}</Field>
        <Field label="Due">{(id) => <Input id={id} type="date" value={b.dueDate} onChange={(e) => setB({ ...b, dueDate: e.target.value })} />}</Field>
      </div>
      <Field label="Title" className="mt-3">{(id) => <Input id={id} value={b.title} onChange={(e) => setB({ ...b, title: e.target.value })} />}</Field>
      <Field label="Details" className="mt-3">{(id) => <textarea id={id} rows={4} className="w-full rounded-lg border border-border bg-card p-2 text-sm" value={b.details} onChange={(e) => setB({ ...b, details: e.target.value })} />}</Field>
    </Dialog>
  )
}
