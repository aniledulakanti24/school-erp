import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, Check, Clock, Pill, Plus, X } from 'lucide-react'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/queries'
import { useFormat, useMe } from '@/lib/session'
import { cn, todayIso } from '@/lib/utils'
import type { MedicineRequest } from '@/types'
import { DataTable } from '@/components/DataTable'
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Dialog, EmptyState, Field, Input, PageHeader, SectionHeading, Select, Skeleton, useToast } from '@/components/ui'
import { LearnerFace } from '@/components/ChildSwitcher'
import { CountUp, stagger } from '@/components/motion'

type Req = MedicineRequest & { child: string; section: string; allergies: string[]; allergyClash: boolean }
type View = { requests: Req[]; due?: { requestId: string; time: string; done: MedicineRequest['doses'][number] | null }[]; canApprove?: boolean; kids?: { id: string; name: string }[] }
const TONE = { PENDING: 'warning', APPROVED: 'success', DECLINED: 'danger', ENDED: 'outline' } as const

/** Medicines given at school: the parent asks and consents, the nurse approves, each dose is recorded and the parent is told. */
export default function MedicinesPage() {
  const { user } = useMe()
  const f = useFormat()
  const qc = useQueryClient()
  const toast = useToast()
  const q = useQuery({ queryKey: ['medicines'], queryFn: () => api.get<View>('/medicines') })
  const [asking, setAsking] = useState(false)
  const [open, setOpen] = useState<Req | null>(null)
  const act = useMutation({ mutationFn: (b: { id: string; action: string }) => api.patch(`/medicines/${b.id}`, { action: b.action }), onSuccess: () => { toast('Updated'); void qc.invalidateQueries({ queryKey: ['medicines'] }); setOpen(null) }, onError: (e) => toast(errorMessage(e), 'error') })
  const dose = useMutation({ mutationFn: (b: { id: string; time: string; given: boolean; note?: string }) => api.post(`/medicines/${b.id}/dose`, b), onSuccess: () => { toast('Dose recorded — parent notified'); void qc.invalidateQueries({ queryKey: ['medicines'] }) }, onError: (e) => toast(errorMessage(e), 'error') })
  if (!q.data) return <Skeleton className="h-64" />
  const v = q.data
  const parent = user.role === 'GUARDIAN'
  return (
    <>
      <PageHeader title="Medicines at school" crumbs={[{ label: parent ? 'My children' : 'Health' }, { label: 'Medicines' }]} description={parent ? 'Ask the school to give your child a medicine during the day — you’ll be told each time a dose is given' : 'Approved medicines due today, with every dose recorded and the parent notified'}
        actions={parent && <Button onClick={() => setAsking(true)}><Plus />Request</Button>} />
      {!parent && v.due && (
        <Card className="mb-4">
          <CardHeader><CardTitle className="flex items-center gap-2"><Pill className="size-4" />Due today</CardTitle></CardHeader>
          <CardContent>{!v.due.length ? <p className="text-sm text-muted-foreground">No medicines due today.</p> : <ul className="space-y-2">{v.due.map((d, di) => { const r = v.requests.find((x) => x.id === d.requestId)!; return (
            <li key={d.requestId + d.time} className="anim-rise flex flex-wrap items-center gap-2 rounded-2xl border border-border/70 p-3 text-sm transition-colors hover:bg-muted/40" style={stagger(di)}>
              <span className="rounded-xl bg-brand-soft px-2.5 py-1 font-semibold tabular-nums text-brand">{d.time}</span>
              <span className="min-w-48 flex-1"><b>{r.child}</b> ({r.section}) — {r.medicine}, {r.dose}{r.allergyClash && <Badge variant="danger" className="ml-2">check allergy</Badge>}</span>
              {d.done ? <Badge variant={d.done.given ? 'success' : 'danger'}>{d.done.given ? `given by ${d.done.by}` : `not given: ${d.done.note}`}</Badge> : <>
                <Button size="sm" onClick={() => dose.mutate({ id: r.id, time: d.time, given: true })}><Check />Given</Button>
                <Button size="sm" variant="outline" onClick={() => { const note = window.prompt('Why was the dose not given? (e.g. child absent, refused)'); if (note) dose.mutate({ id: r.id, time: d.time, given: false, note }) }}><X />Not given</Button>
              </>}
            </li>) })}</ul>}
          </CardContent>
        </Card>
      )}
      {parent ? <ParentMedicines v={v} onOpen={setOpen} onAsk={() => setAsking(true)} /> : <DataTable rows={v.requests} rowKey={(r) => r.id} searchPlaceholder="Search" onRowClick={setOpen} empty={<EmptyState icon={<Pill />} title="No medicine requests" />}
        tabs={[{ id: 'active', label: 'Active', test: (r) => r.status === 'PENDING' || (r.status === 'APPROVED' && r.to >= todayIso()) }, { id: 'all', label: 'All', test: () => true }]}
        columns={[
          { key: 'c', header: 'Child', cell: (r) => <div><p className="font-medium">{r.child}</p><p className="text-xs text-muted-foreground">{r.section}</p></div>, value: (r) => r.child },
          { key: 'm', header: 'Medicine', cell: (r) => <div><p>{r.medicine}</p><p className="text-xs text-muted-foreground">{r.dose} at {r.times.join(', ')}</p></div>, value: (r) => r.medicine },
          { key: 'd', header: 'Dates', cell: (r) => `${f.date(r.from, { day: 'numeric', month: 'short' })} – ${f.date(r.to, { day: 'numeric', month: 'short' })}`, value: (r) => r.from, hideBelow: 'md' },
          { key: 'g', header: 'Doses', cell: (r) => r.doses.filter((x) => x.given).length, value: (r) => r.doses.length, hideBelow: 'sm' },
          { key: 's', header: 'Status', cell: (r) => <Badge variant={TONE[r.status]}>{r.status.toLowerCase()}</Badge>, value: (r) => r.status },
        ]} />}
      {open && (
        <Dialog open wide onClose={() => setOpen(null)} title={`${open.medicine} · ${open.child}`} description={`Requested by ${open.requestedBy} on ${f.date(open.requestedAt)}${open.reviewedBy ? ` · reviewed by ${open.reviewedBy}` : ''}`}
          footer={<>{v.canApprove && open.status === 'PENDING' && <><Button variant="outline" onClick={() => act.mutate({ id: open.id, action: 'decline' })}>Decline</Button><Button onClick={() => act.mutate({ id: open.id, action: 'approve' })}>Approve</Button></>}
            {open.status === 'APPROVED' && (parent || v.canApprove) && <Button variant="outline" onClick={() => act.mutate({ id: open.id, action: 'end' })}>Stop this medicine</Button>}</>}>
          <p className="text-sm"><b>Dose:</b> {open.dose} at {open.times.join(', ')} · {f.date(open.from)} to {f.date(open.to)}</p>
          {open.reason && <p className="mt-1 text-sm"><b>Reason:</b> {open.reason}</p>}
          {open.allergies.length > 0 && <p className="mt-2 flex items-center gap-1 rounded bg-danger/10 p-2 text-sm text-danger"><AlertTriangle className="size-4" />Allergies on record: {open.allergies.join(', ')}</p>}
          <p className="mb-1 mt-3 text-sm font-semibold">Doses</p>
          {!open.doses.length ? <p className="text-sm text-muted-foreground">None yet.</p> : <ul className="space-y-1 text-sm">{open.doses.map((d, i) => <li key={i}>{f.date(d.at, { dateStyle: 'medium', timeStyle: 'short' })} — {d.given ? 'given' : `not given (${d.note})`} by {d.by}</li>)}</ul>}
        </Dialog>
      )}
      {asking && <AskDialog kids={v.kids ?? []} onClose={() => setAsking(false)} />}
    </>
  )
}

function AskDialog({ kids, onClose }: { kids: { id: string; name: string }[]; onClose: () => void }) {
  const qc = useQueryClient()
  const toast = useToast()
  const [b, setB] = useState({ learnerId: kids[0]?.id ?? '', medicine: '', dose: '', times: '11:00', from: todayIso(), to: todayIso(), reason: '', consent: false })
  const save = useMutation({ mutationFn: () => api.post('/medicines', { ...b, times: b.times.split(',').map((t) => t.trim()) }), onSuccess: () => { toast('Sent to the school nurse for approval'); void qc.invalidateQueries({ queryKey: ['medicines'] }); onClose() }, onError: (e) => toast(errorMessage(e), 'error') })
  return (
    <Dialog open wide onClose={onClose} title="Ask the school to give a medicine" description="Send the medicine in its original pharmacy packaging, labelled with your child’s name."
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button loading={save.isPending} disabled={!b.consent} onClick={() => save.mutate()}>Send request</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Child">{(id) => <Select id={id} value={b.learnerId} onChange={(e) => setB({ ...b, learnerId: e.target.value })}>{kids.map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}</Select>}</Field>
        <Field label="Medicine (name & strength)">{(id) => <Input id={id} value={b.medicine} placeholder="e.g. Paracetamol syrup 120 mg/5 ml" onChange={(e) => setB({ ...b, medicine: e.target.value })} />}</Field>
        <Field label="Dose">{(id) => <Input id={id} value={b.dose} placeholder="e.g. 5 ml" onChange={(e) => setB({ ...b, dose: e.target.value })} />}</Field>
        <Field label="Time(s) at school" hint="24-hour, comma-separated, e.g. 11:00, 13:30">{(id) => <Input id={id} value={b.times} onChange={(e) => setB({ ...b, times: e.target.value })} />}</Field>
        <Field label="From">{(id) => <Input id={id} type="date" min={todayIso()} value={b.from} onChange={(e) => setB({ ...b, from: e.target.value })} />}</Field>
        <Field label="To">{(id) => <Input id={id} type="date" min={b.from} value={b.to} onChange={(e) => setB({ ...b, to: e.target.value })} />}</Field>
        <Field className="sm:col-span-2" label="Reason / doctor’s advice">{(id) => <Input id={id} value={b.reason} onChange={(e) => setB({ ...b, reason: e.target.value })} />}</Field>
      </div>
      <label className="mt-3 flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={b.consent} onChange={(e) => setB({ ...b, consent: e.target.checked })} />I am the parent/guardian. This medicine was prescribed or advised by a doctor, and I authorise school staff to give it as described above.</label>
    </Dialog>
  )
}

const STATUS: Record<MedicineRequest['status'], { label: string; cls: string }> = {
  PENDING: { label: 'Waiting for the nurse', cls: 'bg-warning/12 text-warning' },
  APPROVED: { label: 'Approved', cls: 'bg-success/12 text-success' },
  DECLINED: { label: 'Declined', cls: 'bg-danger/10 text-danger' },
  ENDED: { label: 'Finished', cls: 'bg-muted text-muted-foreground' },
}

function ParentMedicines({ v, onOpen, onAsk }: { v: View; onOpen: (r: Req) => void; onAsk: () => void }) {
  const f = useFormat()
  const today = todayIso()
  const active = v.requests.filter((r) => r.status === 'PENDING' || (r.status === 'APPROVED' && r.to >= today))
  const past = v.requests.filter((r) => !active.includes(r))
  const card = (r: Req, i: number) => {
    const days = Math.max(1, Math.round((new Date(r.to).getTime() - new Date(r.from).getTime()) / 86400_000) + 1)
    const planned = days * r.times.length
    const given = r.doses.filter((d) => d.given).length
    const pct = Math.min(100, Math.round((given / planned) * 100))
    return (
      <button key={r.id} onClick={() => onOpen(r)} className="anim-rise block text-start" style={stagger(i)}>
        <Card className="lift group h-full p-4">
          <div className="flex items-start gap-3">
            <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-coral-soft text-2xl transition-transform duration-300 group-hover:-rotate-12 group-hover:scale-110">💊</span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5"><p className="font-semibold">{r.medicine}</p><span className={cn('ms-auto rounded-full px-2 py-0.5 text-[11px] font-semibold', STATUS[r.status].cls)}>{STATUS[r.status].label}</span></div>
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground"><LearnerFace name={r.child} className="size-4" />{r.child} · {r.section}</p>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap gap-1.5">
            <span className="rounded-full bg-muted px-2.5 py-1 text-[11px] font-medium">{r.dose}</span>
            {r.times.map((t) => <span key={t} className="flex items-center gap-1 rounded-full bg-brand-soft px-2.5 py-1 text-[11px] font-medium text-brand"><Clock className="size-3" />{t}</span>)}
            <span className="rounded-full bg-muted px-2.5 py-1 text-[11px] text-muted-foreground">{f.date(r.from, { day: 'numeric', month: 'short' })} – {f.date(r.to, { day: 'numeric', month: 'short' })}</span>
          </div>
          {r.allergyClash && <p className="mt-2 flex items-center gap-1.5 rounded-xl bg-danger/10 px-3 py-1.5 text-xs font-medium text-danger"><AlertTriangle className="size-3.5" />The nurse will check this against allergies on record</p>}
          {r.status !== 'PENDING' && r.status !== 'DECLINED' && (
            <div className="mt-3">
              <div className="mb-1 flex justify-between text-[11px] text-muted-foreground"><span>Doses given</span><span className="tabular-nums">{given} of {planned}</span></div>
              <div className="h-2 overflow-hidden rounded-full bg-muted"><div className="anim-fill h-full rounded-full bg-gradient-to-r from-success/70 to-success" style={{ width: `${pct}%`, ...stagger(i) }} /></div>
            </div>
          )}
        </Card>
      </button>
    )
  }
  return (
    <>
      <div className="mb-5 grid grid-cols-3 gap-3">
        {[[active.length, 'Active requests', '💊', 'bg-coral-soft'], [v.requests.filter((r) => r.status === 'PENDING').length, 'Waiting for the nurse', '⏳', 'bg-warning/10'], [v.requests.reduce((s, r) => s + r.doses.filter((d) => d.given).length, 0), 'Doses given at school', '✅', 'bg-success/10']].map(([n, l, e, c], i) => (
          <div key={String(l)} className={cn('anim-rise flex items-center gap-3 rounded-2xl p-3', String(c))} style={stagger(i)}>
            <span className="hidden size-11 place-items-center rounded-2xl bg-white text-xl shadow-sm sm:grid">{e}</span>
            <div><p className="text-xl font-semibold tabular-nums"><CountUp value={Number(n)} /></p><p className="text-xs text-muted-foreground">{l}</p></div>
          </div>
        ))}
      </div>
      {!v.requests.length ? (
        <Card className="anim-rise"><div className="flex flex-col items-center gap-2 py-10 text-center"><span className="text-4xl">🩺</span><p className="font-semibold">No medicine requests</p><p className="max-w-sm text-sm text-muted-foreground">If your child needs a medicine during school hours, ask here. The nurse checks it against allergies and tells you after every dose.</p><Button className="mt-2" onClick={onAsk}><Plus />Request a medicine</Button></div></Card>
      ) : (
        <>
          {active.length > 0 && <><SectionHeading>Now</SectionHeading><div className="mb-6 grid gap-3 md:grid-cols-2 xl:grid-cols-3">{active.map(card)}</div></>}
          {past.length > 0 && <><SectionHeading>Earlier</SectionHeading><div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{past.map((r, i) => card(r, i + active.length))}</div></>}
        </>
      )}
    </>
  )
}
