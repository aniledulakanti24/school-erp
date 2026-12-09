import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CalendarClock, ExternalLink, TrendingDown } from 'lucide-react'
import { api } from '@/lib/api'
import type { InvoiceView } from '@/lib/apiTypes'
import { errorMessage } from '@/lib/queries'
import { useFormat, useMe } from '@/lib/session'
import type { InstalmentPlan, ScholarshipScheme } from '@/types'
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Dialog, EmptyState, Field, Input, PageHeader, Skeleton, Table, Tabs, Td, Th, useToast } from '@/components/ui'
import { LearnerFace } from '@/components/ChildSwitcher'

type Risk = { learnerId: string; name: string; section: string; outstanding: number; probability: number; reasons: string[]; invoiceId: string | null; plan: boolean }
type Admin = { schemes: (ScholarshipScheme & { eligible: { learnerId: string; name: string; section?: string; why: string[] }[] })[] }
type Mine = { mine: { learner: string; matches: { scheme: ScholarshipScheme; eligible: boolean; why: string[]; missing: string[] }[] }[] }

/** Fee intelligence: who is likely to default and why, flexible instalment plans, and scholarship matching. */
export default function FeeInsightsPage() {
  const { user } = useMe()
  const [tab, setTab] = useState<'risk' | 'scholarships'>(user.role === 'INST_ADMIN' ? 'risk' : 'scholarships')
  return (
    <>
      <PageHeader title={user.role === 'INST_ADMIN' ? 'Fee insights & scholarships' : 'Scholarships'} description={user.role === 'INST_ADMIN' ? 'Act early on likely defaults, spread payments, and connect families to the support they qualify for' : 'Government and institution schemes you may qualify for'} />
      {user.role === 'INST_ADMIN' && <Tabs className="mb-4" value={tab} onChange={setTab} items={[{ value: 'risk', label: 'Default risk & plans' }, { value: 'scholarships', label: 'Scholarship matcher' }]} />}
      {tab === 'risk' ? <RiskTab /> : user.role === 'INST_ADMIN' ? <AdminSchemes /> : <MySchemes />}
    </>
  )
}

function RiskTab() {
  const f = useFormat()
  const q = useQuery({ queryKey: ['fee-risk'], queryFn: () => api.get<{ rows: Risk[]; plans: (InstalmentPlan & { invoice: InvoiceView })[] }>('/fees/risk') })
  const [plan, setPlan] = useState<Risk | null>(null)
  if (!q.data) return <Skeleton className="h-80" />
  return (
    <div className="space-y-4">
      <Card className="overflow-x-auto">
        <CardHeader><CardTitle className="flex items-center gap-2 text-base"><TrendingDown className="size-4" />Likely to default · explainable score</CardTitle></CardHeader>
        <Table>
          <thead><tr><Th>Learner</Th><Th className="text-end">Outstanding</Th><Th>Risk</Th><Th className="hidden md:table-cell">Why</Th><Th /></tr></thead>
          <tbody>{q.data.rows.map((r) => (
            <tr key={r.learnerId}>
              <Td><p className="font-medium">{r.name}</p><p className="text-xs text-muted-foreground">{r.section}</p></Td>
              <Td className="text-end tabular-nums">{f.money(r.outstanding)}</Td>
              <Td><Badge variant={r.probability >= 0.6 ? 'danger' : r.probability >= 0.35 ? 'warning' : 'muted'}>{Math.round(r.probability * 100)}%</Badge></Td>
              <Td className="hidden text-xs text-muted-foreground md:table-cell">{r.reasons.join(' · ') || 'Recently invoiced'}</Td>
              <Td>{r.plan ? <Badge variant="success">plan set</Badge> : r.invoiceId && <Button size="sm" variant="outline" onClick={() => setPlan(r)}><CalendarClock />Instalments</Button>}</Td>
            </tr>
          ))}</tbody>
        </Table>
      </Card>
      {q.data.plans.length > 0 && (
        <Card>
          <CardHeader><CardTitle className="text-base">Instalment plans</CardTitle></CardHeader>
          <CardContent className="space-y-2">{q.data.plans.map((p) => (
            <div key={p.id} className="rounded-lg border border-border p-3 text-sm"><p className="font-medium">{p.invoice.learnerName} · {p.invoice.number}</p><div className="mt-1 flex flex-wrap gap-1">{p.instalments.map((i) => <Badge key={i.due} variant={i.paid ? 'success' : 'outline'}>{f.date(i.due)} · {f.money(i.amount)}</Badge>)}</div></div>
          ))}</CardContent>
        </Card>
      )}
      {plan && <PlanDialog r={plan} onClose={() => setPlan(null)} />}
    </div>
  )
}

function PlanDialog({ r, onClose }: { r: Risk; onClose: () => void }) {
  const f = useFormat()
  const qc = useQueryClient()
  const toast = useToast()
  const [count, setCount] = useState(3)
  const [first, setFirst] = useState(new Date().toISOString().slice(0, 10))
  const save = useMutation({ mutationFn: () => api.post('/fees/plans', { invoiceId: r.invoiceId, count, firstDue: first }), onSuccess: () => { toast('Instalment plan saved'); void qc.invalidateQueries({ queryKey: ['fee-risk'] }); onClose() }, onError: (e) => toast(errorMessage(e), 'error') })
  return (
    <Dialog open onClose={onClose} title={`Instalments · ${r.name}`} description={`${f.money(r.outstanding)} outstanding`} footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button loading={save.isPending} onClick={() => save.mutate()}>Create plan</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Number of instalments">{(id) => <Input id={id} type="number" min={2} max={12} value={count} onChange={(e) => setCount(Number(e.target.value))} />}</Field>
        <Field label="First due">{(id) => <Input id={id} type="date" value={first} onChange={(e) => setFirst(e.target.value)} />}</Field>
      </div>
      <p className="mt-2 text-sm text-muted-foreground">About {f.money(Math.floor(r.outstanding / Math.max(2, count)))} a month.</p>
    </Dialog>
  )
}

function AdminSchemes() {
  const q = useQuery({ queryKey: ['schemes'], queryFn: () => api.get<Admin>('/scholarships') })
  if (!q.data) return <Skeleton className="h-80" />
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">Matching uses category, family income, gender, support plans and marks on record. Always confirm the current rules on the official portal before applying.</p>
      {q.data.schemes.map((s) => (
        <Card key={s.id} className="p-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div><p className="font-semibold">{s.name}</p><p className="text-xs text-muted-foreground">{s.body} · {s.amount} · deadline {s.deadline}</p></div>
            <div className="flex items-center gap-2"><Badge variant={s.eligible.length ? 'success' : 'muted'}>{s.eligible.length} eligible</Badge>{s.url && <a href={s.url} target="_blank" rel="noreferrer" className="text-brand" aria-label={`${s.name} portal`}><ExternalLink className="size-4" /></a>}</div>
          </div>
          {s.eligible.length > 0 && <div className="mt-2 flex flex-wrap gap-1">{s.eligible.slice(0, 30).map((e) => <Badge key={e.learnerId} variant="outline" title={e.why.join(', ')}>{e.name} · {e.section}</Badge>)}{s.eligible.length > 30 && <Badge variant="muted">+{s.eligible.length - 30}</Badge>}</div>}
        </Card>
      ))}
    </div>
  )
}

function MySchemes() {
  const q = useQuery({ queryKey: ['schemes-mine'], queryFn: () => api.get<Mine>('/scholarships') })
  if (!q.data) return <Skeleton className="h-80" />
  return (
    <div className="space-y-4">
      {q.data.mine.map((m) => (
        <Card key={m.learner}>
          <CardHeader><CardTitle className="flex items-center gap-2 text-base"><LearnerFace name={m.learner} className="size-8" />{m.learner}</CardTitle></CardHeader>
          <CardContent className="space-y-2">
            {!m.matches.length ? <EmptyState title="No schemes for this level in our list yet" /> : m.matches.sort((a, b) => Number(b.eligible) - Number(a.eligible)).map((x) => (
              <div key={x.scheme.id} className="rounded-lg border border-border p-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2"><span className="font-medium">{x.scheme.name}</span><Badge variant={x.eligible ? 'success' : 'muted'}>{x.eligible ? 'likely eligible' : 'not yet'}</Badge></div>
                <p className="text-xs text-muted-foreground">{x.scheme.body} · {x.scheme.amount} · apply by {x.scheme.deadline}</p>
                {x.missing.length > 0 && <p className="mt-1 text-xs">Needs: {x.missing.join(' · ')}</p>}
                {x.eligible && x.scheme.url && <a href={x.scheme.url} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-brand">Apply on the official portal <ExternalLink className="size-3" /></a>}
              </div>
            ))}
          </CardContent>
        </Card>
      ))}
    </div>
  )
}
