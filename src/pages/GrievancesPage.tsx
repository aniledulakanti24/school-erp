import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertOctagon, Megaphone, Star } from 'lucide-react'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/queries'
import { useFormat, useMe } from '@/lib/session'
import { cn } from '@/lib/utils'
import type { Grievance } from '@/types'
import { DataTable } from '@/components/DataTable'
import { Badge, Button, Card, Dialog, EmptyState, Field, Input, PageHeader, Select, Skeleton, StatCard, useToast } from '@/components/ui'

type Row = Omit<Grievance, 'raisedBy' | 'trackCode'> & { raiser: string; overdue: boolean }
const TONE = { OPEN: 'warning', IN_PROGRESS: 'info', RESOLVED: 'success', ESCALATED: 'danger' } as const
const CATS: Grievance['category'][] = ['ACADEMIC', 'EXAM', 'FEES', 'HOSTEL', 'TRANSPORT', 'INFRASTRUCTURE', 'RAGGING', 'HARASSMENT', 'OTHER']

/** Grievance redressal (UGC Redressal of Grievances of Students Regulations, 2023): 15-day resolution, ragging & harassment escalated at once. */
export default function GrievancesPage() {
  const { user } = useMe()
  const f = useFormat()
  const qc = useQueryClient()
  const toast = useToast()
  const [track, setTrack] = useState({ ref: '', code: '' })
  const q = useQuery({ queryKey: ['grievances', track], queryFn: () => api.get<Row[]>(`/grievances${track.ref && track.code ? `?ref=${encodeURIComponent(track.ref)}&code=${encodeURIComponent(track.code)}` : ''}`) })
  const [raising, setRaising] = useState(false)
  const [open, setOpen] = useState<Row | null>(null)
  const admin = user.role === 'INST_ADMIN'
  const rate = useMutation({ mutationFn: ({ id, rating }: { id: string; rating: number }) => api.patch(`/grievances/${id}`, { rating }), onSuccess: () => { toast('Thanks for the rating'); void qc.invalidateQueries({ queryKey: ['grievances'] }) }, onError: (e) => toast(errorMessage(e), 'error') })
  if (!q.data) return <Skeleton className="h-64" />
  const rows = q.data
  return (
    <>
      <PageHeader title="Grievances" crumbs={[{ label: 'Communication' }, { label: 'Grievances' }]} description={admin ? 'Every complaint answered within 15 days; ragging and harassment go to the committee at once' : 'Raise a problem — you’ll get a reference and updates'}
        actions={!admin && <Button onClick={() => setRaising(true)}><Megaphone />Raise a grievance</Button>} />
      <Card className="mb-4 flex flex-wrap items-center gap-3 border-danger/30 bg-danger/5 p-3 text-sm"><AlertOctagon className="size-4 text-danger" /><span className="flex-1">Ragging is a crime. National anti-ragging helpline <b>1800-180-5522</b> (24×7, free) · helpline@antiragging.in</span></Card>
      {admin && (
        <div className="mb-4 grid gap-3 sm:grid-cols-4">
          <StatCard label="Open" value={rows.filter((r) => r.status !== 'RESOLVED').length} tone="warning" />
          <StatCard label="Past 15 days" value={rows.filter((r) => r.overdue).length} tone="danger" />
          <StatCard label="Escalated" value={rows.filter((r) => r.status === 'ESCALATED').length} tone="danger" />
          <StatCard label="Satisfaction" value={(() => { const rs = rows.filter((r) => r.rating); return rs.length ? `${(rs.reduce((a, r) => a + (r.rating ?? 0), 0) / rs.length).toFixed(1)} / 5` : '—' })()} tone="success" />
        </div>
      )}
      {!admin && (
        <Card className="mb-4 flex flex-wrap items-end gap-2 p-3">
          <Field label="Track an anonymous grievance">{(id) => <Input id={id} placeholder="GR-2026-…" value={track.ref} onChange={(e) => setTrack({ ...track, ref: e.target.value })} />}</Field>
          <Field label="Tracking code">{(id) => <Input id={id} placeholder="6 digits" value={track.code} onChange={(e) => setTrack({ ...track, code: e.target.value })} />}</Field>
        </Card>
      )}
      <DataTable rows={rows} rowKey={(r) => r.id} exportName={admin ? 'grievances' : undefined} searchPlaceholder="Search grievances" onRowClick={setOpen}
        empty={<EmptyState title="No grievances" description={admin ? undefined : 'Raise one if something is wrong.'} />}
        tabs={[{ id: 'open', label: 'Open', test: (r) => r.status !== 'RESOLVED' }, { id: 'late', label: 'Overdue', test: (r) => r.overdue }, { id: 'all', label: 'All', test: () => true }]}
        columns={[
          { key: 'r', header: 'Ref', cell: (r) => <span className="font-mono text-xs">{r.ref}</span>, value: (r) => r.ref },
          { key: 'c', header: 'Category', cell: (r) => <Badge variant={r.category === 'RAGGING' || r.category === 'HARASSMENT' ? 'danger' : 'outline'}>{r.category.toLowerCase()}</Badge>, value: (r) => r.category },
          { key: 'd', header: 'Grievance', cell: (r) => <p className="line-clamp-2">{r.description}</p>, value: (r) => r.description, hideBelow: 'md' },
          ...(admin ? [{ key: 'by', header: 'Raised by', cell: (r: Row) => r.raiser, value: (r: Row) => r.raiser, hideBelow: 'lg' as const }] : []),
          { key: 'due', header: 'Due', cell: (r: Row) => <span className={cn(r.overdue && 'font-semibold text-danger')}>{f.date(r.dueBy)}</span>, value: (r: Row) => r.dueBy },
          { key: 's', header: 'Status', cell: (r: Row) => <Badge variant={TONE[r.status]}>{r.status.toLowerCase().replace('_', ' ')}</Badge>, value: (r: Row) => r.status },
        ]} />
      {raising && <RaiseDialog onClose={() => setRaising(false)} />}
      {open && (
        <Dialog open wide onClose={() => setOpen(null)} title={`${open.ref} · ${open.category.toLowerCase()}`} description={`${f.date(open.at, { dateStyle: 'medium', timeStyle: 'short' })} · ${open.raiser} · assigned to ${open.assignedTo ?? 'grievance cell'}`}>
          <p className="whitespace-pre-wrap text-sm">{open.description}</p>
          <p className="mb-1 mt-4 text-sm font-semibold">Updates</p>
          <ul className="space-y-1.5 text-sm">{open.updates.map((u, i) => <li key={i} className="rounded bg-muted p-2"><span className="text-xs text-muted-foreground">{f.date(u.at, { dateStyle: 'short', timeStyle: 'short' })} · {u.by}{!u.public && ' · internal'}</span><br />{u.text}</li>)}{!open.updates.length && <li className="text-muted-foreground">No updates yet.</li>}</ul>
          {admin ? <AdminActions g={open} onDone={() => setOpen(null)} /> : open.status === 'RESOLVED' && !open.anonymous && (
            <div className="mt-4"><p className="text-sm font-medium">How satisfied are you with the resolution?</p><div className="mt-1 flex gap-1">{[1, 2, 3, 4, 5].map((n) => <button key={n} aria-label={`${n} stars`} onClick={() => { rate.mutate({ id: open.id, rating: n }); setOpen(null) }} className="cursor-pointer"><Star className={cn('size-6', (open.rating ?? 0) >= n ? 'fill-amber-400 text-amber-400' : 'text-muted-foreground')} /></button>)}</div></div>
          )}
        </Dialog>
      )}
    </>
  )
}

function AdminActions({ g, onDone }: { g: Row; onDone: () => void }) {
  const qc = useQueryClient()
  const toast = useToast()
  const [b, setB] = useState({ status: g.status, assignedTo: g.assignedTo ?? '', update: '', public: true })
  const save = useMutation({ mutationFn: () => api.patch(`/grievances/${g.id}`, b), onSuccess: () => { toast('Updated'); void qc.invalidateQueries({ queryKey: ['grievances'] }); void qc.invalidateQueries({ queryKey: ['briefing'] }); onDone() }, onError: (e) => toast(errorMessage(e), 'error') })
  return (
    <div className="mt-4 space-y-3 border-t border-border pt-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Status">{(id) => <Select id={id} value={b.status} onChange={(e) => setB({ ...b, status: e.target.value as Grievance['status'] })}>{['OPEN', 'IN_PROGRESS', 'ESCALATED', 'RESOLVED'].map((s) => <option key={s} value={s}>{s.toLowerCase().replace('_', ' ')}</option>)}</Select>}</Field>
        <Field label="Assigned to">{(id) => <Input id={id} value={b.assignedTo} onChange={(e) => setB({ ...b, assignedTo: e.target.value })} />}</Field>
      </div>
      <Field label="Update">{(id) => <textarea id={id} rows={2} className="w-full rounded-lg border border-border bg-card p-2 text-sm" value={b.update} onChange={(e) => setB({ ...b, update: e.target.value })} />}</Field>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={b.public} onChange={(e) => setB({ ...b, public: e.target.checked })} />Visible to the person who raised it</label>
      <Button loading={save.isPending} onClick={() => save.mutate()}>Save</Button>
    </div>
  )
}

function RaiseDialog({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient()
  const toast = useToast()
  const [b, setB] = useState({ category: 'ACADEMIC' as Grievance['category'], description: '', anonymous: false })
  const [done, setDone] = useState<{ ref: string; trackCode?: string; urgent: boolean } | null>(null)
  const send = useMutation({ mutationFn: () => api.post<{ ref: string; trackCode?: string; dueBy: string; urgent: boolean }>('/grievances', b), onSuccess: (r) => { setDone(r); void qc.invalidateQueries({ queryKey: ['grievances'] }) }, onError: (e) => toast(errorMessage(e), 'error') })
  return (
    <Dialog open onClose={onClose} title="Raise a grievance" footer={done ? <Button onClick={onClose}>Done</Button> : <><Button variant="outline" onClick={onClose}>Cancel</Button><Button loading={send.isPending} onClick={() => send.mutate()}>Submit</Button></>}>
      {done ? (
        <div className="space-y-2 text-sm"><p>Received — reference <b>{done.ref}</b>.</p>{done.trackCode && <p>Tracking code (keep it safe): <span className="font-mono text-lg font-semibold">{done.trackCode}</span></p>}<p>{done.urgent ? 'This has gone straight to the committee and will be acted on within 24 hours.' : 'You will get a response within 15 days.'}</p></div>
      ) : (
        <>
          <Field label="Category">{(id) => <Select id={id} value={b.category} onChange={(e) => setB({ ...b, category: e.target.value as Grievance['category'] })}>{CATS.map((c) => <option key={c} value={c}>{c.toLowerCase()}</option>)}</Select>}</Field>
          <Field label="What is the problem?" className="mt-3">{(id) => <textarea id={id} rows={4} className="w-full rounded-lg border border-border bg-card p-2 text-sm" value={b.description} onChange={(e) => setB({ ...b, description: e.target.value })} />}</Field>
          <label className="mt-3 flex items-center gap-2 text-sm"><input type="checkbox" checked={b.anonymous} onChange={(e) => setB({ ...b, anonymous: e.target.checked })} />Don’t show my name (you’ll get a tracking code)</label>
        </>
      )}
    </Dialog>
  )
}
