import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Mail, NotebookPen, Users } from 'lucide-react'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/queries'
import { useFormat, useMe } from '@/lib/session'
import type { MentorMeeting } from '@/types'
import { DataTable } from '@/components/DataTable'
import { Badge, Button, Card, Dialog, EmptyState, Field, Input, PageHeader, Progress, Skeleton, StatCard, useToast } from '@/components/ui'

type Mentee = { learnerId: string; name: string; section?: string; cgpa: number | null; attendance: number | null; flags: string[]; meetings: MentorMeeting[] }
type AdminView = { coverage: { learners: number; assigned: number; met: number }; mentors: { staffId: string; name: string; department: string; mentees: number; met: number; flagged: number }[] }
const CONCERNS = ['ACADEMIC', 'ATTENDANCE', 'PERSONAL', 'CAREER', 'FINANCIAL'] as const

/** Mentor–mentee system: every learner has a faculty mentor; meetings and concerns are logged (NAAC criterion 2.3 / 5.1). */
export default function MentoringPage() {
  const { user } = useMe()
  const q = useQuery({ queryKey: ['mentoring'], queryFn: () => api.get<{ mentees?: Mentee[] } & Partial<AdminView> & { mentor?: { name: string; email: string; department: string } | null; meetings?: MentorMeeting[] }>('/mentoring') })
  const f = useFormat()
  const [log, setLog] = useState<Mentee | null>(null)
  if (!q.data) return <Skeleton className="h-64" />
  const d = q.data
  return (
    <>
      <PageHeader title={user.role === 'STUDENT' ? 'My mentor' : user.role === 'FACULTY' ? 'My mentees' : 'Mentoring'} crumbs={[{ label: user.role === 'STUDENT' ? 'Career' : 'My learners' }, { label: 'Mentoring' }]} description="A named faculty mentor for every learner, with a record of every conversation" />
      {user.role === 'STUDENT' ? (
        <div className="grid gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
          <Card className="self-start p-5">{d.mentor ? <><p className="text-lg font-semibold">{d.mentor.name}</p><p className="text-sm text-muted-foreground">{d.mentor.department}</p><a href={`mailto:${d.mentor.email}`} className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-brand"><Mail className="size-4" />{d.mentor.email}</a></> : <EmptyState title="No mentor assigned yet" />}</Card>
          <Card className="p-5"><p className="mb-2 font-semibold">Our meetings</p>{!d.meetings?.length ? <p className="text-sm text-muted-foreground">None yet — your mentor will reach out.</p> : <ul className="space-y-2">{d.meetings.map((m) => <li key={m.id} className="rounded-lg border border-border p-3 text-sm"><p className="font-medium">{f.date(m.date)}</p><p>{m.notes}</p>{m.followUp && <p className="text-xs text-muted-foreground">Next: {m.followUp}</p>}</li>)}</ul>}</Card>
        </div>
      ) : user.role === 'FACULTY' ? (
        <DataTable rows={d.mentees ?? []} rowKey={(m) => m.learnerId} exportName="mentees" searchPlaceholder="Search mentees" onRowClick={setLog}
          empty={<EmptyState icon={<Users />} title="No mentees assigned" />}
          tabs={[{ id: 'flag', label: 'Needs a check-in', test: (m) => m.flags.length > 0 }, { id: 'all', label: 'All', test: () => true }]}
          columns={[
            { key: 'n', header: 'Mentee', cell: (m) => <><p className="font-medium">{m.name}</p><p className="text-xs text-muted-foreground">{m.section}</p></>, value: (m) => m.name },
            { key: 'g', header: 'CGPA', cell: (m) => m.cgpa ?? '—', value: (m) => m.cgpa },
            { key: 'a', header: 'Attendance', cell: (m) => m.attendance === null ? '—' : `${m.attendance}%`, value: (m) => m.attendance },
            { key: 'f', header: 'Flags', cell: (m) => <div className="flex flex-wrap gap-1">{m.flags.map((x) => <Badge key={x} variant="warning">{x}</Badge>)}</div>, value: (m) => m.flags.join('; ') },
            { key: 'l', header: 'Last met', cell: (m) => m.meetings[0] ? f.date(m.meetings[0].date) : '—', value: (m) => m.meetings[0]?.date ?? '', hideBelow: 'md' },
          ]} />
      ) : (
        <>
          <div className="mb-4 grid gap-3 sm:grid-cols-3">
            <StatCard label="Learners with a mentor" value={`${d.coverage!.assigned} / ${d.coverage!.learners}`} icon={<Users />} />
            <StatCard label="Met at least once" value={`${Math.round((d.coverage!.met / Math.max(1, d.coverage!.learners)) * 100)}%`} hint={`${d.coverage!.met} learners`} tone={d.coverage!.met / Math.max(1, d.coverage!.learners) < 0.5 ? 'warning' : 'success'} />
            <StatCard label="Mentors" value={d.mentors!.length} tone="info" />
          </div>
          <DataTable rows={d.mentors!} rowKey={(m) => m.staffId} exportName="mentors" searchPlaceholder="Search mentors"
            columns={[
              { key: 'n', header: 'Mentor', cell: (m) => <><p className="font-medium">{m.name}</p><p className="text-xs text-muted-foreground">{m.department}</p></>, value: (m) => m.name },
              { key: 'c', header: 'Mentees', cell: (m) => m.mentees, value: (m) => m.mentees },
              { key: 'm', header: 'Met', cell: (m) => <div className="flex items-center gap-2"><Progress value={(m.met / Math.max(1, m.mentees)) * 100} className="w-24" /><span className="text-xs tabular-nums">{m.met}/{m.mentees}</span></div>, value: (m) => m.met / Math.max(1, m.mentees) },
              { key: 'f', header: 'Flagged', cell: (m) => m.flagged ? <Badge variant="warning">{m.flagged}</Badge> : '—', value: (m) => m.flagged },
            ]} />
        </>
      )}
      {log && <LogDialog m={log} onClose={() => setLog(null)} />}
    </>
  )
}

function LogDialog({ m, onClose }: { m: Mentee; onClose: () => void }) {
  const f = useFormat()
  const qc = useQueryClient()
  const toast = useToast()
  const [b, setB] = useState({ date: new Date().toISOString().slice(0, 10), notes: '', followUp: '', concerns: [] as string[] })
  const save = useMutation({ mutationFn: () => api.post('/mentoring/meetings', { ...b, learnerId: m.learnerId }), onSuccess: () => { toast('Meeting logged'); void qc.invalidateQueries({ queryKey: ['mentoring'] }); onClose() }, onError: (e) => toast(errorMessage(e), 'error') })
  return (
    <Dialog open wide onClose={onClose} title={m.name} description={`${m.section} · CGPA ${m.cgpa ?? '—'} · attendance ${m.attendance ?? '—'}%`} footer={<><Button variant="outline" onClick={onClose}>Close</Button><Button loading={save.isPending} onClick={() => save.mutate()}><NotebookPen />Log meeting</Button></>}>
      {m.meetings.length > 0 && <ul className="mb-4 space-y-1.5 text-sm">{m.meetings.map((x) => <li key={x.id} className="rounded bg-muted p-2"><span className="text-xs text-muted-foreground">{f.date(x.date)} · {x.concerns.join(', ').toLowerCase()}</span><br />{x.notes}</li>)}</ul>}
      <div className="grid gap-3 sm:grid-cols-2"><Field label="Date">{(id) => <Input id={id} type="date" value={b.date} onChange={(e) => setB({ ...b, date: e.target.value })} />}</Field></div>
      <div className="mt-3 flex flex-wrap gap-2">{CONCERNS.map((c) => <label key={c} className="flex items-center gap-1.5 text-sm"><input type="checkbox" checked={b.concerns.includes(c)} onChange={(e) => setB({ ...b, concerns: e.target.checked ? [...b.concerns, c] : b.concerns.filter((x) => x !== c) })} />{c.toLowerCase()}</label>)}</div>
      <Field label="What you discussed" className="mt-3">{(id) => <textarea id={id} rows={3} className="w-full rounded-lg border border-border bg-card p-2 text-sm" value={b.notes} onChange={(e) => setB({ ...b, notes: e.target.value })} />}</Field>
      <Field label="Follow-up" className="mt-3">{(id) => <Input id={id} value={b.followUp} onChange={(e) => setB({ ...b, followUp: e.target.value })} />}</Field>
    </Dialog>
  )
}
