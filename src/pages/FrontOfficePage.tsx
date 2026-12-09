import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { DoorOpen, LogOut, Plus, UserCheck } from 'lucide-react'
import { api } from '@/lib/api'
import type { Dashboard } from '@/lib/apiTypes'
import { errorMessage } from '@/lib/queries'
import { useFormat, useMe } from '@/lib/session'
import type { GatePass, Visitor } from '@/types'
import { DataTable } from '@/components/DataTable'
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Dialog, Field, Input, PageHeader, Skeleton, StatCard, useToast } from '@/components/ui'
import { ChildSwitcher, toSwitchKid } from '@/components/ChildSwitcher'

type Pass = GatePass & { learnerName: string; section: string }
const TONE = { REQUESTED: 'warning', APPROVED: 'info', REJECTED: 'danger', LEFT: 'success' } as const

/** Front office: visitor register with badges, and early-leave gate passes approved before a child leaves. */
export default function FrontOfficePage() {
  const { user } = useMe()
  const f = useFormat()
  const qc = useQueryClient()
  const toast = useToast()
  const q = useQuery({ queryKey: ['front'], queryFn: () => api.get<{ visitors: Visitor[]; passes: Pass[] }>('/front-office'), refetchInterval: 20_000 })
  const [newVisitor, setNewVisitor] = useState(false)
  const [newPass, setNewPass] = useState(false)
  const out = useMutation({ mutationFn: (id: string) => api.post(`/visitors/${id}/out`), onSuccess: () => void qc.invalidateQueries({ queryKey: ['front'] }) })
  const decide = useMutation({ mutationFn: ({ id, status }: { id: string; status: string }) => api.patch(`/gate-passes/${id}`, { status }), onSuccess: () => { void qc.invalidateQueries({ queryKey: ['front'] }); void qc.invalidateQueries({ queryKey: ['briefing'] }) }, onError: (e) => toast(errorMessage(e), 'error') })
  if (!q.data) return <Skeleton className="h-96" />
  const today = new Date().toISOString().slice(0, 10)
  const onCampus = q.data.visitors.filter((v) => !v.outAt && v.inAt.slice(0, 10) === today)
  const admin = user.role === 'INST_ADMIN'
  return (
    <>
      <PageHeader title={admin ? 'Front office' : 'Early leave'} crumbs={[{ label: 'Communication' }, { label: admin ? 'Front office' : 'Early leave' }]} description={admin ? 'Who is on campus, and which learners may leave early today' : 'Ask the school to let your child leave early'}
        actions={<>{admin && <Button variant="outline" onClick={() => setNewVisitor(true)}><UserCheck />Sign in a visitor</Button>}{user.role !== 'FACULTY' && <Button onClick={() => setNewPass(true)}><Plus />Gate pass</Button>}</>} />
      {admin && (
        <div className="mb-4 grid gap-3 sm:grid-cols-3">
          <StatCard label="Visitors on campus" value={onCampus.length} icon={<DoorOpen />} tone="info" />
          <StatCard label="Visitors today" value={q.data.visitors.filter((v) => v.inAt.slice(0, 10) === today).length} icon={<UserCheck />} />
          <StatCard label="Gate passes waiting" value={q.data.passes.filter((p) => p.status === 'REQUESTED').length} icon={<LogOut />} tone="warning" />
        </div>
      )}
      <Card className="mb-4">
        <CardHeader><CardTitle className="text-base">Gate passes (last 7 days)</CardTitle></CardHeader>
        <CardContent className="space-y-2">
          {!q.data.passes.length ? <p className="text-sm text-muted-foreground">None.</p> : q.data.passes.map((p) => (
            <div key={p.id} className="flex flex-wrap items-center gap-3 rounded-lg border border-border p-3 text-sm">
              <div className="min-w-48 flex-1"><p className="font-medium">{p.learnerName} <span className="font-normal text-muted-foreground">· {p.section}</span></p><p className="text-xs text-muted-foreground">{p.reason} · collected by {p.collector} · asked by {p.requestedBy} {f.date(p.requestedAt, { timeStyle: 'short', dateStyle: 'short' })}</p></div>
              <Badge variant={TONE[p.status]}>{p.status.toLowerCase()}</Badge>
              {user.role !== 'GUARDIAN' && p.status === 'REQUESTED' && <><Button size="sm" onClick={() => decide.mutate({ id: p.id, status: 'APPROVED' })}>Approve</Button><Button size="sm" variant="ghost" onClick={() => decide.mutate({ id: p.id, status: 'REJECTED' })}>Reject</Button></>}
              {admin && p.status === 'APPROVED' && <Button size="sm" variant="outline" onClick={() => decide.mutate({ id: p.id, status: 'LEFT' })}>Mark left (ID checked)</Button>}
            </div>
          ))}
        </CardContent>
      </Card>
      {admin && (
        <DataTable rows={q.data.visitors} rowKey={(r) => r.id} exportName="visitor-register" searchPlaceholder="Search visitors"
          tabs={[{ id: 'on', label: 'On campus', test: (v) => !v.outAt && v.inAt.slice(0, 10) === today }, { id: 'today', label: 'Today', test: (v) => v.inAt.slice(0, 10) === today }, { id: 'all', label: 'All', test: () => true }]}
          columns={[
            { key: 'b', header: 'Badge', cell: (v) => <span className="font-mono text-xs">{v.badge}</span>, value: (v) => v.badge },
            { key: 'n', header: 'Visitor', cell: (v) => <><p className="font-medium">{v.name}</p><p className="text-xs text-muted-foreground">{v.phone} · {v.idProof}</p></>, value: (v) => v.name },
            { key: 'p', header: 'Purpose · meeting', cell: (v) => <><p>{v.purpose}</p><p className="text-xs text-muted-foreground">{v.host}</p></>, value: (v) => `${v.purpose} ${v.host}`, hideBelow: 'md' },
            { key: 'i', header: 'In', cell: (v) => f.date(v.inAt, { timeStyle: 'short' }), value: (v) => v.inAt },
            { key: 'o', header: 'Out', cell: (v) => v.outAt ? f.date(v.outAt, { timeStyle: 'short' }) : <Button size="sm" variant="outline" onClick={() => out.mutate(v.id)}>Sign out</Button>, value: (v) => v.outAt ?? '' },
          ]} />
      )}
      {newVisitor && <VisitorDialog onClose={() => setNewVisitor(false)} />}
      {newPass && <PassDialog onClose={() => setNewPass(false)} />}
    </>
  )
}

function VisitorDialog({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient()
  const toast = useToast()
  const [b, setB] = useState({ name: '', phone: '', purpose: '', host: '', idProof: '' })
  const save = useMutation({ mutationFn: () => api.post<Visitor>('/visitors', b), onSuccess: (v) => { toast(`Badge ${v.badge} issued`); void qc.invalidateQueries({ queryKey: ['front'] }); onClose() }, onError: (e) => toast(errorMessage(e), 'error') })
  return (
    <Dialog open onClose={onClose} title="Sign in a visitor" description="Only the last four digits of an ID number are stored." footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button loading={save.isPending} onClick={() => save.mutate()}>Issue badge</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        {(['name', 'phone', 'purpose', 'host', 'idProof'] as const).map((k) => <Field key={k} label={{ name: 'Name', phone: 'Phone', purpose: 'Purpose', host: 'Meeting whom', idProof: 'ID shown (type and number)' }[k]}>{(id) => <Input id={id} value={b[k]} onChange={(e) => setB({ ...b, [k]: e.target.value })} />}</Field>)}
      </div>
    </Dialog>
  )
}

function PassDialog({ onClose }: { onClose: () => void }) {
  const { user } = useMe()
  const qc = useQueryClient()
  const toast = useToast()
  const dash = useQuery({ queryKey: ['dashboard'], queryFn: () => api.get<Dashboard>('/dashboard'), enabled: user.role === 'GUARDIAN' })
  const kids = dash.data?.kind === 'guardian' ? dash.data.children.map((c) => c.learner) : []
  const [b, setB] = useState({ learnerId: '', reason: '', collector: user.role === 'GUARDIAN' ? user.name : '' })
  const save = useMutation({ mutationFn: () => api.post('/gate-passes', { ...b, learnerId: b.learnerId || kids[0]?.id }), onSuccess: () => { toast('Requested — the class teacher will approve it'); void qc.invalidateQueries({ queryKey: ['front'] }); onClose() }, onError: (e) => toast(errorMessage(e), 'error') })
  return (
    <Dialog open onClose={onClose} title="Early-leave gate pass" footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button loading={save.isPending} onClick={() => save.mutate()}>Request</Button></>}>
      {kids.length > 1 && <div><p className="mb-1.5 text-sm font-medium">Child</p><ChildSwitcher mode="small" kids={kids.map(toSwitchKid)} value={b.learnerId || kids[0]?.id} onChange={(id) => setB({ ...b, learnerId: id })} /></div>}
      <Field label="Reason" className="mt-3">{(id) => <Input id={id} placeholder="e.g. Doctor’s appointment at 12:30" value={b.reason} onChange={(e) => setB({ ...b, reason: e.target.value })} />}</Field>
      <Field label="Who will collect" className="mt-3">{(id) => <Input id={id} value={b.collector} onChange={(e) => setB({ ...b, collector: e.target.value })} />}</Field>
    </Dialog>
  )
}
