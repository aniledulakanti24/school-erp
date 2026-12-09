import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { LogIn, LogOut, Plus, Receipt } from 'lucide-react'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/queries'
import { useFormat, useMe } from '@/lib/session'
import { cn } from '@/lib/utils'
import type { DaycareSession } from '@/types'
import { Badge, Button, Card, Dialog, EmptyState, Field, Input, PageHeader, Select, Skeleton, StatCard, Table, Td, Th, useToast } from '@/components/ui'

type Cfg = { closing: string; hourly: number; monthly: number; late15: number }
type Bill = { plan: 'HOURLY' | 'MONTHLY' | null; sessions: number; hours: number; lateSlots: number; base: number; late: number; total: number; billed: boolean }
type StaffView = { cfg: Cfg; month: string; children: { learnerId: string; name: string; section: string; plan: 'HOURLY' | 'MONTHLY'; guardians: string[]; today: DaycareSession | null; bill: Bill }[]; candidates: { id: string; name: string; section: string }[] }
type FamilyView = { cfg: Cfg; month: string; kids: { learnerId: string; name: string; plan: string; bill: Bill; sessions: DaycareSession[] }[] }
const lastMonth = () => { const d = new Date(); if (d.getDate() <= 7) d.setMonth(d.getMonth() - 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` }

/** After-school day-care: check-in / check-out to authorised adults, hourly or monthly plans, late pick-up fees and monthly invoices. */
export default function DaycarePage() {
  const { user } = useMe()
  const f = useFormat()
  const qc = useQueryClient()
  const toast = useToast()
  const [month, setMonth] = useState(lastMonth())
  const q = useQuery({ queryKey: ['daycare', month], queryFn: () => api.get<StaffView & FamilyView>(`/daycare?month=${month}`) })
  const [out, setOut] = useState<StaffView['children'][number] | null>(null)
  const [enrolling, setEnrolling] = useState(false)
  const act = useMutation({ mutationFn: (b: { action: string; learnerId?: string; pickedBy?: string; month?: string }) => api.post<{ invoices?: number; total?: number }>(`/daycare/${b.action}`, b),
    onSuccess: (r, b) => { toast(b.action === 'bill' ? `${r.invoices} invoice(s) raised for ${month} (${f.money(r.total ?? 0)})` : b.action === 'checkout' ? 'Checked out — parent notified' : 'Checked in'); setOut(null); void qc.invalidateQueries({ queryKey: ['daycare'] }) }, onError: (e) => toast(errorMessage(e), 'error') })
  if (!q.data) return <Skeleton className="h-96" />
  const v = q.data
  const monthPicker = <Field label="Billing month">{(id) => <Input id={id} type="month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} />}</Field>
  if (user.role === 'GUARDIAN') return (
    <>
      <PageHeader title="Day-care" crumbs={[{ label: 'My children' }, { label: 'Day-care' }]} description={`After-school care until ${v.cfg.closing}. Pick-ups after that are charged ${f.money(v.cfg.late15)} per 15 minutes.`} />
      <div className="mb-4 max-w-xs">{monthPicker}</div>
      {!v.kids.length ? <EmptyState title="Not enrolled in day-care" description="Ask the school office to enrol your child." /> : v.kids.map((k) => (
        <Card key={k.learnerId} className="mb-4 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2"><p className="font-semibold">{k.name}</p><Badge variant="info">{k.plan.toLowerCase()} plan</Badge></div>
          <p className="mt-1 text-sm">{k.bill.sessions} day(s) · {k.bill.hours} h{k.bill.lateSlots > 0 && <span className="text-danger"> · late pick-up × {k.bill.lateSlots}</span>} · <b>{f.money(k.bill.total)}</b> {k.bill.billed ? '(invoiced)' : '(estimate)'}</p>
          <div className="mt-3 overflow-x-auto"><Table><thead><tr><Th>Date</Th><Th>In</Th><Th>Out</Th><Th>Picked up by</Th></tr></thead><tbody>{k.sessions.map((s) => <tr key={s.id}><Td>{f.date(s.date, { weekday: 'short', day: 'numeric', month: 'short' })}</Td><Td>{s.inAt}</Td><Td className={cn(s.outAt && s.outAt > v.cfg.closing && 'font-semibold text-danger')}>{s.outAt ?? 'still here'}</Td><Td>{s.pickedBy ?? '—'}</Td></tr>)}</tbody></Table></div>
        </Card>))}
    </>
  )
  const kids = v.children
  const unbilled = kids.filter((k) => !k.bill.billed && (k.bill.plan === 'MONTHLY' || k.bill.sessions))
  return (
    <>
      <PageHeader title="Day-care" crumbs={[{ label: 'Operations' }, { label: 'Day-care' }]} description={`Check children in after school and hand them only to authorised adults. Closes ${v.cfg.closing}; ${f.money(v.cfg.hourly)}/hour or ${f.money(v.cfg.monthly)}/month; late pick-up ${f.money(v.cfg.late15)} per 15 min.`}
        actions={user.role === 'INST_ADMIN' && <Button variant="outline" onClick={() => setEnrolling(true)}><Plus />Enrol</Button>} />
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Enrolled" value={kids.length} />
        <StatCard label="Here now" value={kids.filter((k) => k.today && !k.today.outAt).length} tone="info" />
        <StatCard label={`Late pick-ups (${month})`} value={kids.reduce((a, k) => a + (k.bill.lateSlots ? 1 : 0), 0)} tone="warning" />
        <StatCard label={`To invoice (${month})`} value={f.money(unbilled.reduce((a, k) => a + k.bill.total, 0))} tone="success" />
      </div>
      <Card className="mb-4 overflow-x-auto">
        <Table><thead><tr><Th>Child</Th><Th>Today</Th><Th className="hidden md:table-cell">{month}</Th><Th /></tr></thead>
          <tbody>{kids.map((k) => <tr key={k.learnerId}>
            <Td><p className="font-medium">{k.name}</p><p className="text-xs text-muted-foreground">{k.section} · {k.plan.toLowerCase()}</p></Td>
            <Td>{!k.today ? <span className="text-muted-foreground">—</span> : k.today.outAt ? <span className="text-sm">{k.today.inAt}–{k.today.outAt} · {k.today.pickedBy}</span> : <Badge variant="info">in since {k.today.inAt}</Badge>}</Td>
            <Td className="hidden text-sm md:table-cell">{k.bill.sessions} days · {k.bill.hours} h{k.bill.lateSlots > 0 && <span className="text-danger"> · late × {k.bill.lateSlots}</span>} · {f.money(k.bill.total)}{k.bill.billed && <Badge variant="success" className="ml-1">invoiced</Badge>}</Td>
            <Td className="text-right">{!k.today ? <Button size="sm" variant="outline" onClick={() => act.mutate({ action: 'checkin', learnerId: k.learnerId })}><LogIn />Check in</Button> : !k.today.outAt ? <Button size="sm" onClick={() => setOut(k)}><LogOut />Check out</Button> : null}</Td>
          </tr>)}</tbody></Table>
      </Card>
      {user.role === 'INST_ADMIN' && <Card className="flex flex-wrap items-end gap-3 p-4">{monthPicker}<p className="flex-1 text-sm text-muted-foreground">{unbilled.length} child(ren) not yet invoiced for {month}.</p><Button disabled={!unbilled.length} loading={act.isPending} onClick={() => act.mutate({ action: 'bill', month })}><Receipt />Raise invoices</Button></Card>}
      {out && <Dialog open onClose={() => setOut(null)} title={`Check out ${out.name}`} description="Hand over only to a parent on record or someone with today’s Safe pick-up pass."
        footer={<><Button variant="outline" onClick={() => setOut(null)}>Cancel</Button></>}>
        <div className="flex flex-wrap gap-2">{out.guardians.map((g) => <Button key={g} variant="outline" onClick={() => act.mutate({ action: 'checkout', learnerId: out.learnerId, pickedBy: g })}>{g}</Button>)}</div>
        <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); const n = (new FormData(e.currentTarget).get('who') as string)?.trim(); if (n) act.mutate({ action: 'checkout', learnerId: out.learnerId, pickedBy: n }) }}>
          <Input name="who" aria-label="Someone else" placeholder="Someone else (name on today’s pick-up pass)" /><Button variant="outline">Verify</Button>
        </form>
      </Dialog>}
      {enrolling && <EnrolDialog candidates={v.candidates} onClose={() => setEnrolling(false)} />}
    </>
  )
}

function EnrolDialog({ candidates, onClose }: { candidates: StaffView['candidates']; onClose: () => void }) {
  const qc = useQueryClient()
  const toast = useToast()
  const [b, setB] = useState({ learnerId: candidates[0]?.id ?? '', plan: 'MONTHLY' as 'HOURLY' | 'MONTHLY' })
  const save = useMutation({ mutationFn: () => api.post('/daycare/enrol', b), onSuccess: () => { toast('Enrolled'); void qc.invalidateQueries({ queryKey: ['daycare'] }); onClose() }, onError: (e) => toast(errorMessage(e), 'error') })
  return (
    <Dialog open onClose={onClose} title="Enrol in day-care" footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button loading={save.isPending} onClick={() => save.mutate()}>Enrol</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Child">{(id) => <Select id={id} value={b.learnerId} onChange={(e) => setB({ ...b, learnerId: e.target.value })}>{candidates.map((c) => <option key={c.id} value={c.id}>{c.name} · {c.section}</option>)}</Select>}</Field>
        <Field label="Plan">{(id) => <Select id={id} value={b.plan} onChange={(e) => setB({ ...b, plan: e.target.value as 'HOURLY' | 'MONTHLY' })}><option value="MONTHLY">Monthly</option><option value="HOURLY">Hourly</option></Select>}</Field>
      </div>
    </Dialog>
  )
}
