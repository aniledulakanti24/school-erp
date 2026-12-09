import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { CheckCircle2, FileSignature, Plus, XCircle } from 'lucide-react'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/queries'
import { useFormat, useMe } from '@/lib/session'
import { todayIso } from '@/lib/utils'
import type { PermissionSlip } from '@/types'
import { Badge, Button, Card, Dialog, EmptyState, Field, Input, PageHeader, Progress, Skeleton, Table, Td, Th, useToast } from '@/components/ui'

type StaffSlip = PermissionSlip & { sections: string[]; total: number; yes: number; no: number; roster: { learnerId: string; name: string; section: string; answer: 'YES' | 'NO' | null; by?: string; at?: string; note?: string; paid: boolean | null; allergies: string[] }[] }
type FamilySlip = Omit<PermissionSlip, 'responses'> & { learnerId: string; child: string; response: PermissionSlip['responses'][number] | null; paid: boolean | null }

/** Trips and events: parents give (or refuse) consent online; a fee, if any, becomes an invoice they pay with other fees. */
export default function PermissionsPage() {
  const { user } = useMe()
  return user.role === 'GUARDIAN' ? <Family /> : <Staff />
}

function Staff() {
  const f = useFormat()
  const q = useQuery({ queryKey: ['permissions'], queryFn: () => api.get<StaffSlip[]>('/permissions') })
  const [open, setOpen] = useState<StaffSlip | null>(null)
  const [adding, setAdding] = useState(false)
  if (!q.data) return <Skeleton className="h-64" />
  return (
    <>
      <PageHeader title="Permission slips" crumbs={[{ label: 'Communication' }, { label: 'Permission slips' }]} description="Trips, events and activities — parents reply in the app; fees go on their fee account"
        actions={<Button onClick={() => setAdding(true)}><Plus />New slip</Button>} />
      {!q.data.length ? <EmptyState icon={<FileSignature />} title="No permission slips yet" /> : (
        <div className="grid gap-4 md:grid-cols-2">{q.data.map((s) => (
          <Card key={s.id} className="cursor-pointer p-5 transition hover:border-brand/40" onClick={() => setOpen(s)}>
            <div className="flex items-start justify-between gap-2"><p className="font-semibold">{s.title}</p>{s.fee > 0 && <Badge variant="outline">{f.money(s.fee)}</Badge>}</div>
            <p className="text-xs text-muted-foreground">{f.date(s.eventDate, { dateStyle: 'medium' })} · reply by {f.date(s.deadline)} · {s.sections.join(', ')}</p>
            <Progress className="mt-3" value={((s.yes + s.no) / Math.max(1, s.total)) * 100} />
            <p className="mt-1 text-xs"><span className="text-success">{s.yes} yes</span> · <span className="text-danger">{s.no} no</span> · {s.total - s.yes - s.no} awaiting</p>
          </Card>))}
        </div>
      )}
      {open && (
        <Dialog open wide onClose={() => setOpen(null)} title={open.title} description={`${f.date(open.eventDate, { dateStyle: 'full' })} · by ${open.by}`}>
          <p className="whitespace-pre-wrap text-sm">{open.details}</p>
          <div className="mt-3 overflow-x-auto"><Table><thead><tr><Th>Child</Th><Th>Reply</Th>{open.fee > 0 && <Th>Fee</Th>}<Th className="hidden sm:table-cell">Notes</Th></tr></thead>
            <tbody>{open.roster.map((r) => <tr key={r.learnerId}><Td><p>{r.name}</p><p className="text-xs text-muted-foreground">{r.section}</p></Td>
              <Td>{r.answer ? <Badge variant={r.answer === 'YES' ? 'success' : 'danger'}>{r.answer === 'YES' ? 'yes' : 'no'}</Badge> : <Badge variant="outline">awaiting</Badge>}</Td>
              {open.fee > 0 && <Td>{r.answer === 'YES' ? (r.paid ? <Badge variant="success">paid</Badge> : <Badge variant="warning">due</Badge>) : '—'}</Td>}
              <Td className="hidden text-xs sm:table-cell">{[r.note, ...r.allergies.map((a) => `allergy: ${a}`)].filter(Boolean).join(' · ')}</Td></tr>)}</tbody></Table></div>
        </Dialog>
      )}
      {adding && <NewSlip onClose={() => setAdding(false)} />}
    </>
  )
}

function NewSlip({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient()
  const toast = useToast()
  const sections = useQuery({ queryKey: ['permission-sections'], queryFn: () => api.get<{ sections: { id: string; name: string }[] }>('/moments') })
  const later = (d: number) => { const x = new Date(); x.setDate(x.getDate() + d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}` }
  const [b, setB] = useState({ title: '', details: '', sectionIds: [] as string[], eventDate: later(10), deadline: later(5), fee: '0' })
  const save = useMutation({ mutationFn: () => api.post('/permissions', { ...b, fee: Number(b.fee) }), onSuccess: () => { toast('Sent to parents'); void qc.invalidateQueries({ queryKey: ['permissions'] }); onClose() }, onError: (e) => toast(errorMessage(e), 'error') })
  return (
    <Dialog open wide onClose={onClose} title="New permission slip" footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button loading={save.isPending} onClick={() => save.mutate()}>Send to parents</Button></>}>
      <Field label="Title">{(id) => <Input id={id} value={b.title} placeholder="e.g. Visit to the planetarium" onChange={(e) => setB({ ...b, title: e.target.value })} />}</Field>
      <Field className="mt-3" label="Details for parents">{(id) => <textarea id={id} className="min-h-24 w-full rounded-lg border bg-background p-2 text-sm" value={b.details} placeholder="Timings, transport, what to bring, who supervises" onChange={(e) => setB({ ...b, details: e.target.value })} />}</Field>
      <div className="mt-3 grid gap-3 sm:grid-cols-3">
        <Field label="Event date">{(id) => <Input id={id} type="date" min={todayIso()} value={b.eventDate} onChange={(e) => setB({ ...b, eventDate: e.target.value })} />}</Field>
        <Field label="Reply by">{(id) => <Input id={id} type="date" min={todayIso()} max={b.eventDate} value={b.deadline} onChange={(e) => setB({ ...b, deadline: e.target.value })} />}</Field>
        <Field label="Fee (0 if free)">{(id) => <Input id={id} type="number" min={0} value={b.fee} onChange={(e) => setB({ ...b, fee: e.target.value })} />}</Field>
      </div>
      <p className="mb-1 mt-3 text-sm font-medium">Classes</p>
      <div className="flex flex-wrap gap-2 text-sm">{sections.data?.sections.map((s) => <label key={s.id} className="flex items-center gap-1.5 rounded border px-2 py-1"><input type="checkbox" checked={b.sectionIds.includes(s.id)} onChange={(e) => setB({ ...b, sectionIds: e.target.checked ? [...b.sectionIds, s.id] : b.sectionIds.filter((x) => x !== s.id) })} />{s.name}</label>)}</div>
    </Dialog>
  )
}

function Family() {
  const f = useFormat()
  const qc = useQueryClient()
  const toast = useToast()
  const q = useQuery({ queryKey: ['permissions'], queryFn: () => api.get<FamilySlip[]>('/permissions') })
  const [note, setNote] = useState<Record<string, string>>({})
  const reply = useMutation({ mutationFn: (b: { id: string; learnerId: string; answer: 'YES' | 'NO' }) => api.post<{ invoiceId: string | null }>(`/permissions/${b.id}/respond`, { learnerId: b.learnerId, answer: b.answer, note: note[b.id + b.learnerId] }),
    onSuccess: (r, b) => { toast(b.answer === 'YES' ? (r.invoiceId ? 'Thank you — the fee is now on your Fees page' : 'Thank you — consent given') : 'Noted — your child will stay in school'); void qc.invalidateQueries({ queryKey: ['permissions'] }); void qc.invalidateQueries({ queryKey: ['invoices'] }) }, onError: (e) => toast(errorMessage(e), 'error') })
  if (!q.data) return <Skeleton className="h-64" />
  return (
    <>
      <PageHeader title="Permission slips" crumbs={[{ label: 'My children' }, { label: 'Permission slips' }]} description="Trips and events that need your OK" />
      {!q.data.length ? <EmptyState icon={<FileSignature />} title="Nothing to sign" /> : (
        <div className="space-y-3">{q.data.map((s) => { const k = s.id + s.learnerId; const closed = s.deadline < todayIso(); return (
          <Card key={k} className="p-5">
            <div className="flex flex-wrap items-start justify-between gap-2"><div><p className="font-semibold">{s.title}</p><p className="text-xs text-muted-foreground">For {s.child} · {f.date(s.eventDate, { dateStyle: 'full' })} · reply by {f.date(s.deadline)}</p></div>
              {s.fee > 0 && <Badge variant="outline">{f.money(s.fee)}</Badge>}</div>
            <p className="mt-2 whitespace-pre-wrap text-sm">{s.details}</p>
            {s.response && <p className="mt-3 flex items-center gap-2 text-sm">{s.response.answer === 'YES' ? <CheckCircle2 className="size-4 text-success" /> : <XCircle className="size-4 text-danger" />}You said <b>{s.response.answer === 'YES' ? 'yes' : 'no'}</b> on {f.date(s.response.at)}{s.response.answer === 'YES' && s.fee > 0 && (s.paid ? <Badge variant="success">paid</Badge> : <Link to="/fees" className="text-brand underline">pay on the Fees page</Link>)}</p>}
            {!closed && <div className="mt-3 flex flex-wrap items-center gap-2">
              <Input className="max-w-sm" aria-label="Note for the teacher" placeholder="Anything the teacher should know? (optional)" value={note[k] ?? ''} onChange={(e) => setNote({ ...note, [k]: e.target.value })} />
              <Button variant={s.response?.answer === 'YES' ? 'default' : 'outline'} onClick={() => reply.mutate({ id: s.id, learnerId: s.learnerId, answer: 'YES' })}><CheckCircle2 />I give permission</Button>
              <Button variant="outline" onClick={() => reply.mutate({ id: s.id, learnerId: s.learnerId, answer: 'NO' })}><XCircle />No</Button>
            </div>}
            {closed && !s.response && <p className="mt-3 text-sm text-muted-foreground">The reply date has passed — please contact the class teacher.</p>}
          </Card>) })}
        </div>
      )}
    </>
  )
}
