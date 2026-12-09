import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Printer, RotateCcw, Ticket } from 'lucide-react'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/queries'
import { useFormat, useMe } from '@/lib/session'
import type { RevalRequest } from '@/types'
import { DataTable } from '@/components/DataTable'
import { Badge, Button, Card, Dialog, EmptyState, Field, Input, PageHeader, Select, Skeleton, StatCard, Tabs, useToast } from '@/components/ui'

type Ht = { learnerId: string; name: string; admissionNo: string; section?: string; photo: string | null; attendance: number | null; condoned: string | null; eligible: boolean; issues: string[]; seat: string | null; subjects: string[]; ticketNo?: string }
type HtData = { assessments: { id: string; name: string; startDate: string }[]; assessment: { id: string; name: string; startDate: string } | null; rows?: Ht[]; tickets?: Ht[]; institution: string }
type Rv = RevalRequest & { learnerName: string; assessment?: string; course?: string; max?: number }

/** Exam services: hall tickets with eligibility checks and condonation, and revaluation / re-totalling. */
export default function ExamServicesPage() {
  const [tab, setTab] = useState<'tickets' | 'reval'>('tickets')
  return (
    <>
      <PageHeader title="Exam services" crumbs={[{ label: 'Academics' }, { label: 'Exam services' }]} description="Hall tickets, attendance condonation, and revaluation of published results" />
      <Tabs className="mb-4" value={tab} onChange={setTab} items={[{ value: 'tickets', label: 'Hall tickets' }, { value: 'reval', label: 'Revaluation' }]} />
      {tab === 'tickets' ? <Tickets /> : <Reval />}
    </>
  )
}

function TicketCard({ t, exam, institution }: { t: Ht; exam: string; institution: string }) {
  const [qr, setQr] = useState('')
  useEffect(() => { QRCode.toDataURL(`${t.ticketNo}|${t.admissionNo}`, { margin: 1, width: 120 }).then(setQr).catch(() => setQr('')) }, [t])
  return (
    <Card className="hall-ticket p-5">
      <div className="flex items-start justify-between gap-3 border-b border-border pb-3"><div><p className="font-semibold">{institution}</p><p className="text-sm">{exam} · Hall ticket</p></div>{qr && <img src={qr} alt="Hall ticket QR code" width={84} height={84} className="rounded bg-white p-1" />}</div>
      <div className="mt-3 grid gap-1 text-sm sm:grid-cols-2"><p>Name: <b>{t.name}</b></p><p>Ticket: <b className="font-mono">{t.ticketNo}</b></p><p>Admission no: {t.admissionNo}</p><p>Class: {t.section}</p><p>Seat: {t.seat ?? 'to be announced'}</p><p>Attendance: {t.attendance ?? '—'}%{t.condoned ? ' (condoned)' : ''}</p></div>
      <p className="mt-3 text-xs text-muted-foreground">Papers: {t.subjects.join(' · ')}</p>
      {t.eligible ? <p className="mt-3 text-xs">Bring this ticket and your ID card. Electronic devices are not allowed in the hall.</p> : <p className="mt-3 rounded bg-danger/10 p-2 text-sm text-danger">Not yet eligible: {t.issues.join('; ')}. Contact the exam office.</p>}
    </Card>
  )
}

function Tickets() {
  const { user } = useMe()
  const f = useFormat()
  const qc = useQueryClient()
  const toast = useToast()
  const [aid, setAid] = useState('')
  const q = useQuery({ queryKey: ['hall-tickets', aid], queryFn: () => api.get<HtData>(`/hall-tickets${aid ? `?assessmentId=${aid}` : ''}`) })
  const [condone, setCondone] = useState<Ht | null>(null)
  const [reason, setReason] = useState('')
  const save = useMutation({ mutationFn: () => api.post('/condonations', { learnerId: condone!.learnerId, assessmentId: q.data!.assessment!.id, reason }), onSuccess: () => { toast('Condoned — hall ticket released'); setCondone(null); setReason(''); void qc.invalidateQueries({ queryKey: ['hall-tickets'] }) }, onError: (e) => toast(errorMessage(e), 'error') })
  if (!q.data) return <Skeleton className="h-64" />
  const d = q.data
  if (!d.assessment) return <Card><EmptyState icon={<Ticket />} title="No upcoming examinations" /></Card>
  const picker = <Select aria-label="Examination" className="w-auto" value={d.assessment.id} onChange={(e) => setAid(e.target.value)}>{d.assessments.map((a) => <option key={a.id} value={a.id}>{a.name} · {f.date(a.startDate)}</option>)}</Select>
  if (d.tickets) return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-2 print:hidden">{picker}<Button variant="outline" onClick={() => window.print()}><Printer />Print</Button></div>
      <div className="grid gap-4 lg:grid-cols-2">{d.tickets.map((t) => <TicketCard key={t.learnerId} t={t} exam={d.assessment!.name} institution={d.institution} />)}</div>
    </>
  )
  const rows = d.rows ?? []
  return (
    <>
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <StatCard label="Candidates" value={rows.length} />
        <StatCard label="Eligible" value={rows.filter((r) => r.eligible).length} tone="success" />
        <StatCard label="Blocked" value={rows.filter((r) => !r.eligible).length} tone="danger" hint="attendance below 75% or overdue fees" />
      </div>
      <DataTable rows={rows} rowKey={(r) => r.learnerId} exportName="hall-ticket-eligibility" searchPlaceholder="Search candidate" toolbar={picker}
        tabs={[{ id: 'blocked', label: 'Blocked', test: (r) => !r.eligible }, { id: 'condonable', label: 'Can be condoned', test: (r) => !r.eligible && r.attendance !== null && r.attendance >= 65 && r.attendance < 75 }, { id: 'all', label: 'All', test: () => true }]}
        columns={[
          { key: 'n', header: 'Candidate', cell: (r) => <><p className="font-medium">{r.name}</p><p className="text-xs text-muted-foreground">{r.admissionNo} · {r.section}</p></>, value: (r) => r.name },
          { key: 'a', header: 'Attendance', cell: (r) => <span className={r.attendance !== null && r.attendance < 75 ? 'text-danger' : ''}>{r.attendance ?? '—'}%{r.condoned && <Badge variant="info" className="ms-1">condoned</Badge>}</span>, value: (r) => r.attendance },
          { key: 'i', header: 'Issues', cell: (r) => r.eligible ? <Badge variant="success">eligible</Badge> : <span className="text-xs text-danger">{r.issues.join('; ')}</span>, value: (r) => r.issues.join('; ') },
          { key: 'x', header: '', cell: (r) => user.role === 'INST_ADMIN' && !r.condoned && r.attendance !== null && r.attendance >= 65 && r.attendance < 75 ? <Button size="sm" variant="outline" onClick={() => setCondone(r)}>Condone</Button> : null },
        ]} />
      {condone && <Dialog open onClose={() => setCondone(null)} title={`Condone attendance · ${condone.name}`} description={`${condone.attendance}% — between 65% and 75%`} footer={<><Button variant="outline" onClick={() => setCondone(null)}>Cancel</Button><Button loading={save.isPending} onClick={() => save.mutate()}>Condone</Button></>}><Field label="Reason and supporting document">{(id) => <Input id={id} placeholder="e.g. Medical certificate, 3 weeks hospitalised" value={reason} onChange={(e) => setReason(e.target.value)} />}</Field></Dialog>}
    </>
  )
}

const RV_TONE = { REQUESTED: 'warning', UNDER_REVIEW: 'info', CHANGED: 'success', NO_CHANGE: 'muted' } as const

function Reval() {
  const { user } = useMe()
  const f = useFormat()
  const qc = useQueryClient()
  const toast = useToast()
  const q = useQuery({ queryKey: ['reval'], queryFn: () => api.get<{ results?: { assessmentId: string; assessment?: string; courseId: string; course?: string; marks: number; max: number; requested: boolean }[]; requests: Rv[]; fees?: Record<string, number>; currency: string }>('/revaluation') })
  const [apply, setApply] = useState<{ assessmentId: string; courseId: string; course?: string } | null>(null)
  const [b, setB] = useState({ kind: 'REVALUATION', reason: '' })
  const [decide, setDecide] = useState<Rv | null>(null)
  const [revised, setRevised] = useState('')
  const send = useMutation({ mutationFn: () => api.post('/revaluation', { ...apply, ...b }), onSuccess: () => { toast('Applied — pay the fee at the accounts office'); setApply(null); void qc.invalidateQueries({ queryKey: ['reval'] }) }, onError: (e) => toast(errorMessage(e), 'error') })
  const set = useMutation({ mutationFn: ({ id, status, rev }: { id: string; status: string; rev?: number }) => api.patch(`/revaluation/${id}`, { status, revised: rev }), onSuccess: () => { setDecide(null); void qc.invalidateQueries({ queryKey: ['reval'] }) }, onError: (e) => toast(errorMessage(e), 'error') })
  if (!q.data) return <Skeleton className="h-64" />
  const d = q.data
  return (
    <>
      {d.results && (
        <DataTable rows={d.results} rowKey={(r) => `${r.assessmentId}${r.courseId}`} searchPlaceholder="Search results"
          columns={[
            { key: 'a', header: 'Exam', cell: (r) => r.assessment, value: (r) => r.assessment },
            { key: 'c', header: 'Paper', cell: (r) => r.course, value: (r) => r.course },
            { key: 'm', header: 'Marks', cell: (r) => `${r.marks} / ${r.max}`, value: (r) => r.marks },
            { key: 'x', header: '', cell: (r) => r.requested ? <Badge variant="info">applied</Badge> : <Button size="sm" variant="outline" onClick={() => setApply(r)}><RotateCcw />Apply</Button> },
          ]} />
      )}
      <h2 className="mb-2 mt-6 text-sm font-semibold">{user.role === 'STUDENT' ? 'My requests' : 'Requests'}</h2>
      <DataTable rows={d.requests} rowKey={(r) => r.id} exportName={user.role === 'INST_ADMIN' ? 'revaluation' : undefined} searchPlaceholder="Search requests" empty={<EmptyState title="No requests" />}
        columns={[
          ...(user.role === 'INST_ADMIN' ? [{ key: 'n', header: 'Student', cell: (r: Rv) => r.learnerName, value: (r: Rv) => r.learnerName }] : []),
          { key: 'p', header: 'Paper', cell: (r: Rv) => <><p>{r.course}</p><p className="text-xs text-muted-foreground">{r.assessment} · {r.kind === 'RETOTAL' ? 're-totalling' : 'revaluation'}</p></>, value: (r: Rv) => r.course },
          { key: 'm', header: 'Marks', cell: (r: Rv) => r.revised !== undefined ? <span>{r.original} → <b className={r.revised > r.original ? 'text-success' : 'text-danger'}>{r.revised}</b></span> : r.original, value: (r: Rv) => r.original },
          { key: 'd', header: 'Applied', cell: (r: Rv) => f.date(r.at), value: (r: Rv) => r.at, hideBelow: 'md' as const },
          { key: 's', header: 'Status', cell: (r: Rv) => <Badge variant={RV_TONE[r.status]}>{r.status.toLowerCase().replace('_', ' ')}</Badge>, value: (r: Rv) => r.status },
          ...(user.role === 'INST_ADMIN' ? [{ key: 'x', header: '', cell: (r: Rv) => (r.status === 'REQUESTED' || r.status === 'UNDER_REVIEW') ? <Button size="sm" variant="outline" onClick={() => { setDecide(r); setRevised(String(r.original)) }}>Decide</Button> : null }] : []),
        ]} />
      {apply && (
        <Dialog open onClose={() => setApply(null)} title={`Apply · ${apply.course}`} footer={<><Button variant="outline" onClick={() => setApply(null)}>Cancel</Button><Button loading={send.isPending} onClick={() => send.mutate()}>Apply</Button></>}>
          <Field label="Type">{(id) => <Select id={id} value={b.kind} onChange={(e) => setB({ ...b, kind: e.target.value })}><option value="RETOTAL">Re-totalling ({d.currency} {d.fees?.RETOTAL})</option><option value="REVALUATION">Revaluation ({d.currency} {d.fees?.REVALUATION})</option></Select>}</Field>
          <Field label="Reason (optional)" className="mt-3">{(id) => <Input id={id} value={b.reason} onChange={(e) => setB({ ...b, reason: e.target.value })} />}</Field>
        </Dialog>
      )}
      {decide && (
        <Dialog open onClose={() => setDecide(null)} title={`${decide.learnerName} · ${decide.course}`} description={`Original ${decide.original} / ${decide.max}. ${decide.reason}`} footer={<><Button variant="outline" onClick={() => set.mutate({ id: decide.id, status: 'UNDER_REVIEW' })}>Mark under review</Button><Button variant="outline" onClick={() => set.mutate({ id: decide.id, status: 'NO_CHANGE' })}>No change</Button><Button onClick={() => set.mutate({ id: decide.id, status: 'CHANGED', rev: Number(revised) })}>Change marks</Button></>}>
          <Field label="Revised marks">{(id) => <Input id={id} type="number" value={revised} onChange={(e) => setRevised(e.target.value)} />}</Field>
          <p className="mt-2 text-xs text-muted-foreground">Changing marks updates the gradebook and the report card. It is recorded in the audit log.</p>
        </Dialog>
      )}
    </>
  )
}
