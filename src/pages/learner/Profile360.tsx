// Extra learner-profile tabs: fees, health, conduct, documents, messages and a full activity timeline.
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { AlertTriangle, Award, BadgeCheck, BookOpen, CalendarX2, CheckCircle2, CreditCard, DoorOpen, FileText, HeartPulse, Mail, MessageCircle, MessageSquareText, Receipt, Shield, Sparkles, Stethoscope, Syringe, UserPlus, Wallet } from 'lucide-react'
import { api } from '@/lib/api'
import type { InvoiceView } from '@/lib/apiTypes'
import { useFormat, useMe } from '@/lib/session'
import { cn } from '@/lib/utils'
import type { HealthRecord, HouseAward, Incident } from '@/types'
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, EmptyState, Progress, Skeleton, StatCard, Tabs } from '@/components/ui'

export type P360 = {
  fees: { invoices: InvoiceView[]; billed: number; paid: number; due: number; overdue: number }
  health: HealthRecord | null; incidents: Incident[]; awards: HouseAward[]
  documents: { name: string; source: string; status: string; at: string }[]
  loans: { id: string; title: string; issuedOn: string; dueOn: string; returnedOn?: string }[]
  messages: { id: string; at: string; channel: 'SMS' | 'WHATSAPP' | 'EMAIL'; to: string; template: string; status: string }[]
  timeline: { at: string; kind: string; title: string; detail?: string; tone: 'brand' | 'success' | 'warning' | 'danger' | 'info' }[]
}
export const useProfile360 = (id: string) => useQuery({ queryKey: ['learner-360', id], queryFn: () => api.get<P360>(`/learners/${id}/360`) })

const Loading = () => <Skeleton className="h-72" />

export function FeesTab({ id }: { id: string }) {
  const f = useFormat()
  const { user } = useMe()
  const q = useProfile360(id)
  if (!q.data) return <Loading />
  const d = q.data.fees
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Billed" value={f.money(d.billed)} icon={<Receipt />} hint={`${d.invoices.length} invoices`} />
        <StatCard label="Paid" value={f.money(d.paid)} icon={<CheckCircle2 />} tone="success" hint={<Progress value={(d.paid / Math.max(1, d.billed)) * 100} tone="success" className="mt-1" />} />
        <StatCard label="Balance due" value={f.money(d.due)} icon={<Wallet />} tone={d.due ? 'warning' : 'success'} hint={d.due ? 'across open invoices' : 'nothing pending'} />
        <StatCard label="Overdue" value={f.money(d.overdue)} icon={<AlertTriangle />} tone={d.overdue ? 'danger' : 'success'} hint={d.overdue ? 'past the due date' : 'on time'} />
      </div>
      <Card className="overflow-hidden">
        <CardHeader><CardTitle>Invoices and payments</CardTitle>{user.role === 'INST_ADMIN' && d.due > 0 && <Link to="/fees/counter"><Button size="sm"><CreditCard />Collect at counter</Button></Link>}</CardHeader>
        {!d.invoices.length ? <EmptyState icon={<Receipt />} title="No invoices" /> : (
          <div className="overflow-x-auto"><table className="w-full text-[13px]">
            <thead className="bg-muted/50 text-xs text-muted-foreground"><tr><th className="px-4 py-2 text-start font-medium">Invoice</th><th className="px-2 py-2 text-start font-medium">Due</th><th className="px-2 py-2 text-end font-medium">Amount</th><th className="px-2 py-2 text-end font-medium">Paid</th><th className="px-4 py-2 text-end font-medium">Status</th></tr></thead>
            <tbody className="divide-y divide-border">{d.invoices.map((i) => (
              <tr key={i.id}>
                <td className="px-4 py-2"><p className="font-medium">{i.title}</p><p className="font-mono text-[11px] text-muted-foreground">{i.number}{i.payments.length ? ` · ${i.payments.map((p) => p.receiptNo ?? p.reference).join(', ')}` : ''}</p></td>
                <td className="px-2 py-2">{f.date(i.dueDate, { day: 'numeric', month: 'short', year: 'numeric' })}</td>
                <td className="px-2 py-2 text-end tabular-nums">{f.money(i.net)}</td>
                <td className="px-2 py-2 text-end tabular-nums">{f.money(i.paid)}</td>
                <td className="px-4 py-2 text-end"><Badge variant={i.status === 'PAID' ? 'success' : i.status === 'OVERDUE' ? 'danger' : 'warning'}>{i.status.toLowerCase()}</Badge></td>
              </tr>))}</tbody>
          </table></div>
        )}
      </Card>
    </div>
  )
}

export function HealthTab({ id }: { id: string }) {
  const f = useFormat()
  const q = useProfile360(id)
  if (!q.data) return <Loading />
  const h = q.data.health
  if (!h) return <Card><EmptyState icon={<HeartPulse />} title="No health record yet" description="The school nurse can add allergies, conditions, vaccinations and check-ups under Health." /></Card>
  const last = h.checkups.at(-1)
  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <Card className={cn(h.allergies.length || h.conditions.length ? 'border-danger/40' : '')}>
        <CardHeader><CardTitle className="flex items-center gap-2"><Shield className="size-4" />Alerts</CardTitle></CardHeader>
        <CardContent className="space-y-3 text-sm">
          <div><p className="text-xs text-muted-foreground">Allergies</p><div className="mt-1 flex flex-wrap gap-1">{h.allergies.length ? h.allergies.map((a) => <Badge key={a} variant="danger">{a}</Badge>) : <span>None recorded</span>}</div></div>
          <div><p className="text-xs text-muted-foreground">Conditions</p><div className="mt-1 flex flex-wrap gap-1">{h.conditions.length ? h.conditions.map((a) => <Badge key={a} variant="warning">{a}</Badge>) : <span>None recorded</span>}</div></div>
          <div><p className="text-xs text-muted-foreground">Regular medication</p><p className="mt-1">{h.medications.join(', ') || 'None'}</p></div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle className="flex items-center gap-2"><Stethoscope className="size-4" />Latest check-up</CardTitle></CardHeader>
        <CardContent className="text-sm">{!last ? <p className="text-muted-foreground">No check-ups yet.</p> : <dl className="grid grid-cols-2 gap-3">
          <div><dt className="text-xs text-muted-foreground">Date</dt><dd>{f.date(last.date)}</dd></div>
          <div><dt className="text-xs text-muted-foreground">Height / weight</dt><dd>{last.heightCm} cm · {last.weightKg} kg</dd></div>
          <div><dt className="text-xs text-muted-foreground">BMI</dt><dd>{(last.weightKg / (last.heightCm / 100) ** 2).toFixed(1)}</dd></div>
          <div><dt className="text-xs text-muted-foreground">Vision (L / R)</dt><dd>{last.visionL} / {last.visionR}</dd></div>
          {last.notes && <div className="col-span-2"><dt className="text-xs text-muted-foreground">Notes</dt><dd>{last.notes}</dd></div>}
        </dl>}</CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle className="flex items-center gap-2"><Syringe className="size-4" />Vaccinations</CardTitle></CardHeader>
        <CardContent>{!h.vaccinations.length ? <p className="text-sm text-muted-foreground">None recorded.</p> : <ul className="space-y-1.5 text-sm">{h.vaccinations.map((v) => <li key={v.name} className="flex justify-between gap-2"><span>{v.name}</span><span className="text-muted-foreground">{f.date(v.date, { month: 'short', year: 'numeric' })}</span></li>)}</ul>}</CardContent>
      </Card>
      <Card className="lg:col-span-3">
        <CardHeader><CardTitle>Visits to the nurse</CardTitle></CardHeader>
        <CardContent>{!h.visits.length ? <p className="text-sm text-muted-foreground">No visits.</p> : <ul className="divide-y divide-border text-sm">{[...h.visits].reverse().map((v) => <li key={v.id} className="flex flex-wrap items-center gap-3 py-2"><span className="w-28 text-xs text-muted-foreground">{f.date(v.at, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</span><span className="min-w-0 flex-1"><span className="font-medium">{v.complaint}</span> · {v.action}</span>{v.sentHome && <Badge variant="warning">sent home</Badge>}{v.guardianInformed && <Badge variant="muted">parent informed</Badge>}</li>)}</ul>}</CardContent>
      </Card>
    </div>
  )
}

export function ConductTab({ id }: { id: string }) {
  const f = useFormat()
  const q = useProfile360(id)
  if (!q.data) return <Loading />
  const { incidents, awards } = q.data
  const points = awards.reduce((a, x) => a + x.points, 0)
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="House points" value={points} icon={<Award />} tone="success" hint={awards[0] ? `${awards[0].house} house` : 'none yet'} />
        <StatCard label="Awards" value={awards.length} icon={<Sparkles />} tone="info" />
        <StatCard label="Incidents" value={incidents.length} icon={<AlertTriangle />} tone={incidents.length ? 'warning' : 'success'} hint={`${incidents.filter((x) => x.severity === 'MAJOR').length} major`} />
        <StatCard label="Open" value={incidents.filter((x) => !x.resolved).length} icon={<Shield />} tone={incidents.some((x) => !x.resolved) ? 'danger' : 'success'} hint="not yet resolved" />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card><CardHeader><CardTitle>Recognition</CardTitle></CardHeader><CardContent>{!awards.length ? <p className="text-sm text-muted-foreground">No awards yet.</p> : <ul className="divide-y divide-border text-sm">{awards.slice(0, 12).map((a) => <li key={a.id} className="flex items-center gap-3 py-2"><Badge variant="success">+{a.points}</Badge><span className="min-w-0 flex-1 truncate">{a.reason}</span><span className="text-xs text-muted-foreground">{f.date(a.at, { day: 'numeric', month: 'short' })}</span></li>)}</ul>}</CardContent></Card>
        <Card><CardHeader><CardTitle>Incidents</CardTitle></CardHeader><CardContent>{!incidents.length ? <p className="text-sm text-muted-foreground">No incidents recorded.</p> : <ul className="divide-y divide-border text-sm">{incidents.map((x) => <li key={x.id} className="py-2"><div className="flex items-center gap-2"><Badge variant={x.severity === 'MAJOR' ? 'danger' : 'warning'}>{x.category.toLowerCase()}</Badge><span className="text-xs text-muted-foreground">{f.date(x.at, { day: 'numeric', month: 'short', year: 'numeric' })} · {x.reportedBy}</span>{x.resolved ? <Badge variant="success" className="ms-auto">resolved</Badge> : <Badge variant="muted" className="ms-auto">open</Badge>}</div><p className="mt-1">{x.description}</p><p className="text-xs text-muted-foreground">Action: {x.action}{x.guardianInformed ? ' · parent informed' : ''}</p></li>)}</ul>}</CardContent></Card>
      </div>
    </div>
  )
}

export function DocumentsTab({ id }: { id: string }) {
  const f = useFormat()
  const q = useProfile360(id)
  if (!q.data) return <Loading />
  const docs = q.data.documents
  return (
    <Card className="overflow-hidden">
      <CardHeader><CardTitle>Documents and certificates</CardTitle><Link to="/certificates"><Button size="sm" variant="outline"><BadgeCheck />Issue certificate</Button></Link></CardHeader>
      {!docs.length ? <EmptyState icon={<FileText />} title="No documents on file" description="Documents collected at admission and certificates issued by the school appear here." /> : (
        <ul className="divide-y divide-border">{docs.map((d, i) => <li key={i} className="flex items-center gap-3 px-4 py-2.5 text-[13px]"><span className="flex size-8 items-center justify-center rounded-lg bg-brand-soft text-brand"><FileText className="size-4" /></span><span className="min-w-0 flex-1"><span className="block font-medium capitalize">{d.name}</span><span className="text-xs text-muted-foreground">{d.source} · {f.date(d.at, { day: 'numeric', month: 'short', year: 'numeric' })}</span></span><Badge variant={d.status === 'Verified' || d.status === 'Issued' || d.status === 'On file' ? 'success' : d.status === 'Cancelled' ? 'danger' : 'warning'}>{d.status}</Badge></li>)}</ul>
      )}
    </Card>
  )
}

const CH = { SMS: <MessageSquareText />, WHATSAPP: <MessageCircle />, EMAIL: <Mail /> }
export function MessagesTab({ id }: { id: string }) {
  const f = useFormat()
  const q = useProfile360(id)
  if (!q.data) return <Loading />
  const m = q.data.messages
  return (
    <Card className="overflow-hidden">
      <CardHeader><CardTitle>Messages sent to the family</CardTitle><span className="text-xs text-muted-foreground">SMS, WhatsApp and email · last {m.length}</span></CardHeader>
      {!m.length ? <EmptyState icon={<Mail />} title="No messages sent yet" /> : (
        <ul className="divide-y divide-border">{m.map((x) => <li key={x.id} className="flex items-center gap-3 px-4 py-2.5 text-[13px]"><span className="flex size-8 items-center justify-center rounded-lg bg-info/10 text-info [&_svg]:size-4">{CH[x.channel]}</span><span className="min-w-0 flex-1"><span className="block font-medium capitalize">{x.template.replace(/_/g, ' ')}</span><span className="text-xs text-muted-foreground">{x.to}</span></span><span className="text-xs text-muted-foreground">{f.date(x.at, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</span><Badge variant={x.status === 'DELIVERED' || x.status === 'READ' ? 'success' : x.status === 'FAILED' ? 'danger' : 'muted'}>{x.status.toLowerCase()}</Badge></li>)}</ul>
      )}
    </Card>
  )
}

const KIND_ICON: Record<string, React.ReactNode> = { enrolled: <UserPlus />, absence: <CalendarX2 />, payment: <CreditCard />, invoice: <Receipt />, health: <Stethoscope />, incident: <AlertTriangle />, award: <Award />, certificate: <BadgeCheck />, message: <Mail />, library: <BookOpen />, gatepass: <DoorOpen /> }
const TONE = { brand: 'bg-brand-soft text-brand', success: 'bg-success/10 text-success', warning: 'bg-warning/10 text-warning', danger: 'bg-danger/10 text-danger', info: 'bg-info/10 text-info' }
const FILTERS = [{ value: 'all', label: 'Everything' }, { value: 'school', label: 'Attendance & conduct' }, { value: 'money', label: 'Fees' }, { value: 'care', label: 'Health' }, { value: 'contact', label: 'Messages' }] as const
const GROUP: Record<string, (typeof FILTERS)[number]['value']> = { absence: 'school', incident: 'school', award: 'school', gatepass: 'school', enrolled: 'school', certificate: 'school', library: 'school', payment: 'money', invoice: 'money', health: 'care', message: 'contact' }

/** Everything that happened to this learner, newest first, grouped by month. */
export function TimelineTab({ id, limit }: { id: string; limit?: number }) {
  const f = useFormat()
  const q = useProfile360(id)
  const [filter, setFilter] = useState<(typeof FILTERS)[number]['value']>('all')
  if (!q.data) return <Loading />
  const items = q.data.timeline.filter((e) => filter === 'all' || GROUP[e.kind] === filter).slice(0, limit ?? 120)
  let month = ''
  const Wrap = limit ? 'div' : Card
  return (
    <Wrap className={limit ? '' : 'p-4'}>
      {!limit && <Tabs value={filter} onChange={setFilter} items={FILTERS.map((x) => ({ ...x }))} className="mb-4" />}
      {!items.length ? <EmptyState title="Nothing here yet" /> : (
        <ol className="relative ms-3 border-s border-border">{items.map((e, i) => {
          const m = f.date(e.at, { month: 'long', year: 'numeric' })
          const head = m !== month && !limit; month = m
          return (
            <li key={i} className="mb-3 ms-5">
              {head && <p className="-ms-8 mb-2 mt-1 bg-card text-xs font-semibold uppercase tracking-wide text-muted-foreground">{m}</p>}
              <span className={cn('absolute -start-3.5 flex size-7 items-center justify-center rounded-full ring-4 ring-card [&_svg]:size-3.5', TONE[e.tone])}>{KIND_ICON[e.kind]}</span>
              <p className="text-[13px] font-medium first-letter:uppercase">{e.title}<span className="ms-2 text-xs font-normal text-muted-foreground">{f.date(e.at, { day: 'numeric', month: 'short' })}</span></p>
              {e.detail && <p className="text-xs text-muted-foreground">{e.detail}</p>}
            </li>)
        })}</ol>
      )}
    </Wrap>
  )
}
