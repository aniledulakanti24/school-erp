import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CalendarPlus, Check, FileText, Landmark, Printer, ReceiptText, Users, Wallet, X } from 'lucide-react'
import { api } from '@/lib/api'
import { LEAVE_ENTITLEMENT, LEAVE_LABEL } from '@/lib/payroll'
import { errorMessage } from '@/lib/queries'
import { useFormat, useMe } from '@/lib/session'
import { EmployeesCard } from '@/pages/StaffDirectoryPage'
import { AttendanceCalendar, HolidaysCard, HrHero, HrKpis, PayTrend, ProfileCard } from '@/pages/hr/MyHrParts'
import { useHrMe } from '@/lib/hrMe'
import { Ring, stagger } from '@/components/motion'
import type { LeaveRequest, LeaveType, Payslip, SalaryStructure } from '@/types'
import { Badge, Button, Card, CardHeader, CardTitle, Dialog, EmptyState, Field, Input, PageHeader, Select, Skeleton, StatCard, Table, Tabs, Td, Th, useToast } from '@/components/ui'

type LeaveRow = LeaveRequest & { staffName: string; department: string }
type Balance = { type: LeaveType; entitled: number; used: number; pending: number; available: number }
type Run = { id: string; month: string; status: 'DRAFT' | 'FINALISED'; currency: string; totals: { gross: number; net: number; employer: number; staff: number }; payslips: (Payslip & { name: string; designation: string })[] }
type SlipRow = { month: string; currency: string; staff: { name: string; designation: string; department: string; employeeNo: string }; payslip: Payslip }

const money = (n: number, c: string, tag: string) => new Intl.NumberFormat(tag, { style: 'currency', currency: c, maximumFractionDigits: 2 }).format(n)
const monthLabel = (m: string, tag: string) => new Intl.DateTimeFormat(tag, { month: 'long', year: 'numeric' }).format(new Date(`${m}-15T12:00:00`))
const LEAVE_EMOJI: Record<LeaveType, string> = { CASUAL: '☕', SICK: '🤒', EARNED: '🏖️', DUTY: '🎓', UNPAID: '📝' }
const LEAVE_COLOR: Record<LeaveType, string> = { CASUAL: 'var(--brand)', SICK: 'var(--danger)', EARNED: 'var(--success)', DUTY: 'var(--info)', UNPAID: 'var(--muted-foreground)' }

export default function HrPage() {
  const { user } = useMe()
  return user.role === 'INST_ADMIN' ? <HrAdmin /> : <MyHr />
}

function HrAdmin() {
  const [tab, setTab] = useState<'payroll' | 'leave' | 'salaries' | 'mine'>('payroll')
  return (
    <>
      <PageHeader title="HR & payroll" description="Salary structures, leave approvals and monthly payroll with statutory deductions" />
      <EmployeesCard className="mb-4" />
      <Tabs className="mb-4" value={tab} onChange={setTab} items={[{ value: 'payroll', label: 'Payroll' }, { value: 'leave', label: 'Leave approvals' }, { value: 'salaries', label: 'Salary structures' }, { value: 'mine', label: 'My payslips & leave' }]} />
      {tab === 'payroll' && <PayrollTab />}
      {tab === 'leave' && <LeaveApprovals />}
      {tab === 'salaries' && <Salaries />}
      {tab === 'mine' && <MyHr embedded />}
    </>
  )
}

function PayrollTab() {
  const f = useFormat()
  const qc = useQueryClient()
  const toast = useToast()
  const { data, isLoading } = useQuery({ queryKey: ['payroll'], queryFn: () => api.get<Run[]>('/hr/payroll') })
  const now = new Date()
  const [month, setMonth] = useState(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`)
  const [openRun, setOpenRun] = useState<string | null>(null)
  const [slip, setSlip] = useState<{ run: Run; p: Run['payslips'][number] } | null>(null)
  const run = useMutation({ mutationFn: () => api.post('/hr/payroll', { month }), onSuccess: () => { toast('Payroll calculated (draft) — review and finalise'); void qc.invalidateQueries({ queryKey: ['payroll'] }) }, onError: (e) => toast(errorMessage(e), 'error') })
  const fin = useMutation({ mutationFn: (id: string) => api.post(`/hr/payroll/${id}/finalise`), onSuccess: () => { toast('Payroll finalised — payslips published to staff'); void qc.invalidateQueries({ queryKey: ['payroll'] }) }, onError: (e) => toast(errorMessage(e), 'error') })
  if (isLoading || !data) return <Skeleton className="h-64" />
  const latest = data[0]
  const current = data.find((r) => r.id === openRun) ?? latest
  return (
    <>
      {latest && (
        <div className="mb-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard label={`Gross — ${monthLabel(latest.month, f.tag)}`} value={money(latest.totals.gross, latest.currency, f.tag)} icon={<Wallet />} />
          <StatCard label="Net pay to staff" value={money(latest.totals.net, latest.currency, f.tag)} icon={<Landmark />} tone="success" />
          <StatCard label="Employer contributions" value={money(latest.totals.employer, latest.currency, f.tag)} icon={<FileText />} tone="info" hint="PF, ESI or gratuity" />
          <StatCard label="Staff on payroll" value={latest.totals.staff} icon={<Users />} tone="warning" />
        </div>
      )}
      <Card className="mb-4 flex flex-wrap items-end gap-3 p-4">
        <Field label="Month">{(id) => <Input id={id} type="month" value={month} max={`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`} onChange={(e) => setMonth(e.target.value)} />}</Field>
        <Button loading={run.isPending} onClick={() => run.mutate()}>Calculate payroll</Button>
        <p className="basis-full text-xs text-muted-foreground order-last">Loss of pay = approved leave without pay + absences and half days from staff attendance (days on approved leave are never deducted).</p>
        <div className="flex flex-wrap gap-1.5">
          {data.map((r) => <Button key={r.id} size="sm" variant={current?.id === r.id ? 'soft' : 'ghost'} onClick={() => setOpenRun(r.id)}>{monthLabel(r.month, f.tag)} <Badge variant={r.status === 'FINALISED' ? 'success' : 'warning'}>{r.status.toLowerCase()}</Badge></Button>)}
        </div>
      </Card>
      {current && (
        <Card>
          <CardHeader>
            <CardTitle>{monthLabel(current.month, f.tag)} · {current.payslips.length} staff</CardTitle>
            {current.status === 'DRAFT' && <Button loading={fin.isPending} onClick={() => confirm('Finalise payroll? Payslips will be published and the run locked.') && fin.mutate(current.id)}><Check />Finalise & publish payslips</Button>}
          </CardHeader>
          <Table>
            <thead><tr><Th>Staff</Th><Th className="text-end">Gross</Th><Th className="text-end">Deductions</Th><Th className="text-end">Net</Th><Th>LOP</Th><Th /></tr></thead>
            <tbody>
              {current.payslips.map((p) => (
                <tr key={p.staffId}>
                  <Td><p className="font-medium">{p.name}</p><p className="text-xs text-muted-foreground">{p.designation}</p></Td>
                  <Td className="text-end tabular-nums">{money(p.gross, current.currency, f.tag)}</Td>
                  <Td className="text-end tabular-nums">{money(p.deductions.reduce((a, d) => a + d.amount, 0), current.currency, f.tag)}</Td>
                  <Td className="text-end font-medium tabular-nums">{money(p.net, current.currency, f.tag)}</Td>
                  <Td>{p.lopDays ? <Badge variant="danger">{p.lopDays} d</Badge> : '—'}</Td>
                  <Td className="text-end"><Button size="sm" variant="ghost" onClick={() => setSlip({ run: current, p })}>Payslip</Button></Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Card>
      )}
      {slip && <PayslipDialog month={slip.run.month} currency={slip.run.currency} staff={{ name: slip.p.name, designation: slip.p.designation, department: '', employeeNo: '' }} p={slip.p} onClose={() => setSlip(null)} />}
    </>
  )
}

export function PayslipDialog({ month, currency, staff, p, onClose }: { month: string; currency: string; staff: SlipRow['staff']; p: Payslip; onClose: () => void }) {
  const f = useFormat()
  const { tenant } = useMe()
  const m = (n: number) => money(n, currency, f.tag)
  return (
    <Dialog open onClose={onClose} wide title={`Payslip — ${monthLabel(month, f.tag)}`} description={staff.name} footer={<Button variant="outline" onClick={() => window.print()}><Printer />Print / PDF</Button>}>
      <div className="print-area space-y-4 text-sm">
        <div className="flex flex-wrap justify-between gap-2">
          <div><p className="font-semibold">{tenant?.name}</p><p className="text-muted-foreground">{tenant?.city}</p></div>
          <div className="text-end"><p className="font-medium">{staff.name}</p><p className="text-muted-foreground">{staff.designation}{staff.employeeNo ? ` · ${staff.employeeNo}` : ''}</p><p className="text-xs text-muted-foreground">Working days {p.workingDays} · LOP {p.lopDays}</p></div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <p className="mb-1 font-semibold">Earnings</p>
            {p.earnings.map((e) => <p key={e.label} className="flex justify-between border-b border-border py-1"><span>{e.label}</span><span className="tabular-nums">{m(e.amount)}</span></p>)}
            <p className="flex justify-between py-1 font-semibold"><span>Gross</span><span className="tabular-nums">{m(p.gross)}</span></p>
          </div>
          <div>
            <p className="mb-1 font-semibold">Deductions</p>
            {p.deductions.length ? p.deductions.map((e) => <p key={e.label} className="flex justify-between border-b border-border py-1"><span>{e.label}</span><span className="tabular-nums">{m(e.amount)}</span></p>) : <p className="py-1 text-muted-foreground">None</p>}
            <p className="flex justify-between py-1 font-semibold"><span>Total</span><span className="tabular-nums">{m(p.deductions.reduce((a, d) => a + d.amount, 0))}</span></p>
          </div>
        </div>
        <div className="rounded-lg bg-brand-soft p-3 text-base font-semibold"><span>Net pay </span><span className="float-end tabular-nums">{m(p.net)}</span></div>
        {p.employer.length > 0 && <p className="text-xs text-muted-foreground">Employer contributions (not deducted from pay): {p.employer.map((e) => `${e.label} ${m(e.amount)}`).join(' · ')}</p>}
        <p className="text-[11px] text-muted-foreground">Computer-generated payslip. Statutory rules are simplified for the demo; production uses the payroll provider’s certified tax engine.</p>
      </div>
    </Dialog>
  )
}

function LeaveApprovals() {
  const f = useFormat()
  const qc = useQueryClient()
  const toast = useToast()
  const { data, isLoading } = useQuery({ queryKey: ['leave'], queryFn: () => api.get<{ requests: LeaveRow[] }>('/hr/leave') })
  const decide = useMutation({
    mutationFn: ({ id, status }: { id: string; status: 'APPROVED' | 'REJECTED' }) => api.patch(`/hr/leave/${id}`, { status }),
    onSuccess: (r, v) => { const sub = r as { substitutions?: number; uncovered?: number }; toast(v.status === 'APPROVED' ? `Leave approved${sub.substitutions ? ` · ${sub.substitutions - (sub.uncovered ?? 0)} of ${sub.substitutions} periods covered by substitutes` : ''}` : 'Leave rejected'); void qc.invalidateQueries({ queryKey: ['leave'] }) },
    onError: (e) => toast(errorMessage(e), 'error'),
  })
  if (isLoading || !data) return <Skeleton className="h-64" />
  const pending = data.requests.filter((r) => r.status === 'PENDING')
  return (
    <div className="space-y-4">
      <Card>
        <CardHeader><CardTitle>Waiting for approval ({pending.length})</CardTitle></CardHeader>
        {!pending.length ? <EmptyState title="Nothing to approve" /> : (
          <ul className="divide-y divide-border">
            {pending.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm">
                <div className="min-w-48 flex-1"><p className="font-medium">{r.staffName}</p><p className="text-xs text-muted-foreground">{r.department}</p></div>
                <div className="min-w-56 flex-1"><p>{LEAVE_LABEL[r.type]} · {r.days} day{r.days > 1 ? 's' : ''}</p><p className="text-xs text-muted-foreground">{f.date(r.from)} – {f.date(r.to)} · “{r.reason}”</p></div>
                {r.type === 'UNPAID' && <Badge variant="warning">reduces pay</Badge>}
                <Button size="sm" variant="ghost" className="text-danger" onClick={() => decide.mutate({ id: r.id, status: 'REJECTED' })}><X />Reject</Button>
                <Button size="sm" onClick={() => decide.mutate({ id: r.id, status: 'APPROVED' })}><Check />Approve</Button>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <Card>
        <CardHeader><CardTitle>History</CardTitle></CardHeader>
        <Table>
          <thead><tr><Th>Staff</Th><Th>Type</Th><Th>Dates</Th><Th>Status</Th></tr></thead>
          <tbody>{data.requests.filter((r) => r.status !== 'PENDING').slice(0, 40).map((r) => <tr key={r.id}><Td>{r.staffName}</Td><Td>{LEAVE_LABEL[r.type]} ({r.days})</Td><Td className="text-muted-foreground">{f.date(r.from)} – {f.date(r.to)}</Td><Td><Badge variant={r.status === 'APPROVED' ? 'success' : 'danger'}>{r.status.toLowerCase()}</Badge></Td></tr>)}</tbody>
        </Table>
      </Card>
    </div>
  )
}

function Salaries() {
  const f = useFormat()
  const qc = useQueryClient()
  const toast = useToast()
  const { data, isLoading } = useQuery({ queryKey: ['salaries'], queryFn: () => api.get<{ staffId: string; name: string; designation: string; department: string; structure?: SalaryStructure; monthlyGross: number }[]>('/hr/salaries') })
  const [edit, setEdit] = useState<SalaryStructure & { name: string } | null>(null)
  const save = useMutation({ mutationFn: () => api.patch(`/hr/salaries/${edit!.staffId}`, edit), onSuccess: () => { toast('Salary structure saved'); setEdit(null); void qc.invalidateQueries({ queryKey: ['salaries'] }) }, onError: (e) => toast(errorMessage(e), 'error') })
  if (isLoading || !data) return <Skeleton className="h-64" />
  return (
    <Card>
      <Table>
        <thead><tr><Th>Staff</Th><Th className="text-end">Basic</Th><Th className="text-end">HRA %</Th><Th className="text-end">DA %</Th><Th className="text-end">Allowance</Th><Th className="text-end">Monthly gross</Th><Th /></tr></thead>
        <tbody>
          {data.map((s) => s.structure && (
            <tr key={s.staffId}>
              <Td><p className="font-medium">{s.name}</p><p className="text-xs text-muted-foreground">{s.designation} · {s.department}</p></Td>
              <Td className="text-end tabular-nums">{money(s.structure.basic, s.structure.currency, f.tag)}</Td>
              <Td className="text-end tabular-nums">{s.structure.hraPct}</Td>
              <Td className="text-end tabular-nums">{s.structure.daPct}</Td>
              <Td className="text-end tabular-nums">{money(s.structure.special, s.structure.currency, f.tag)}</Td>
              <Td className="text-end font-medium tabular-nums">{money(s.monthlyGross, s.structure.currency, f.tag)}</Td>
              <Td className="text-end"><Button size="sm" variant="ghost" onClick={() => setEdit({ ...s.structure!, name: s.name })}>Edit</Button></Td>
            </tr>
          ))}
        </tbody>
      </Table>
      {edit && (
        <Dialog open onClose={() => setEdit(null)} title={`Salary — ${edit.name}`} footer={<><Button variant="outline" onClick={() => setEdit(null)}>Cancel</Button><Button loading={save.isPending} onClick={() => save.mutate()}>Save</Button></>}>
          <div className="grid gap-3 sm:grid-cols-2">
            {(['basic', 'special'] as const).map((k) => <Field key={k} label={k === 'basic' ? `Basic (${edit.currency})` : `Allowance (${edit.currency})`}>{(id) => <Input id={id} type="number" min={0} value={edit[k]} onChange={(e) => setEdit({ ...edit, [k]: Number(e.target.value) })} />}</Field>)}
            {(['hraPct', 'daPct'] as const).map((k) => <Field key={k} label={k === 'hraPct' ? 'HRA % of basic' : 'DA % of basic'}>{(id) => <Input id={id} type="number" min={0} max={100} value={edit[k]} onChange={(e) => setEdit({ ...edit, [k]: Number(e.target.value) })} />}</Field>)}
          </div>
        </Dialog>
      )}
    </Card>
  )
}

function MyHr({ embedded }: { embedded?: boolean }) {
  const f = useFormat()
  const { tenant } = useMe()
  const qc = useQueryClient()
  const toast = useToast()
  const leave = useQuery({ queryKey: ['leave', 'mine'], queryFn: () => api.get<{ requests: LeaveRow[]; balances: Balance[] }>('/hr/leave') })
  const slips = useQuery({ queryKey: ['payslips'], queryFn: () => api.get<SlipRow[]>('/hr/payslips') })
  const me = useHrMe()
  const [applying, setApplying] = useState(() => new URLSearchParams(window.location.search).get('new') === '1')
  const [slip, setSlip] = useState<SlipRow | null>(null)
  const types = Object.keys(LEAVE_ENTITLEMENT[tenant?.country ?? 'DEFAULT'] ?? LEAVE_ENTITLEMENT.DEFAULT) as LeaveType[]
  const [form, setForm] = useState({ type: types[0], from: '', to: '', reason: '' })
  const apply = useMutation({ mutationFn: () => api.post('/hr/leave', form), onSuccess: () => { toast('Leave request sent for approval'); setApplying(false); void qc.invalidateQueries({ queryKey: ['leave'] }) }, onError: (e) => toast(errorMessage(e), 'error') })
  const withdraw = useMutation({ mutationFn: (id: string) => api.patch(`/hr/leave/${id}`, { status: 'CANCELLED' }), onSuccess: () => { toast('Request withdrawn'); void qc.invalidateQueries({ queryKey: ['leave'] }) } })
  const mine = leave.data?.requests.filter((r) => !embedded || r.staffId) ?? []
  const balancesList = leave.data?.balances ?? []
  const leaveLeft = balancesList.filter((b) => b.type !== 'DUTY').reduce((a, b) => a + Math.max(0, b.available), 0)
  const leaveTotal = balancesList.filter((b) => b.type !== 'DUTY').reduce((a, b) => a + b.entitled, 0)
  const latest = slips.data?.[0]
  return (
    <>
      {!embedded && <PageHeader title="My HR" description="Your attendance, leave, pay and profile in one place" />}
      {me.isError ? <Card className="mb-4"><EmptyState title="Your account is not linked to a staff record" description="Ask the HR office to link your login to your employee record." /></Card> : !me.data ? <Skeleton className="mb-5 h-56 rounded-3xl" /> : <>
        <HrHero me={me.data} onApply={() => setApplying(true)} onLatestSlip={latest ? () => setSlip(latest) : undefined} />
        <HrKpis me={me.data} leaveLeft={leaveLeft} leaveTotal={leaveTotal} />
      </>}
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card>
            <CardHeader><CardTitle>Leave balance</CardTitle>{me.data && <span className="text-xs text-muted-foreground">Calendar year {me.data.attendance.month.slice(0, 4)}</span>}</CardHeader>
            <div className="grid gap-3 px-5 pb-5 sm:grid-cols-2 xl:grid-cols-4">
              {balancesList.map((b, i) => (
                <div key={b.type} className="anim-rise flex items-center gap-3 rounded-2xl bg-muted/40 p-3" style={stagger(i)}>
                  <Ring pct={b.entitled ? (b.available / b.entitled) * 100 : 0} size={48} color={LEAVE_COLOR[b.type]}><span className="text-sm font-semibold tabular-nums">{b.available}</span></Ring>
                  <div className="min-w-0"><p className="truncate text-[13px] font-medium">{LEAVE_EMOJI[b.type]} {LEAVE_LABEL[b.type].replace(' (exam, conference)', '')}</p><p className="text-[11px] text-muted-foreground">{b.used} used of {b.entitled}{b.pending > 0 ? ` · ${b.pending} pending` : ''}</p></div>
                </div>
              ))}
            </div>
          </Card>
          <Card>
            <CardHeader><CardTitle>My leave requests</CardTitle><Button size="sm" variant="outline" onClick={() => setApplying(true)}><CalendarPlus />New request</Button></CardHeader>
            {!mine.length ? <EmptyState title="No leave requests yet" description="Plan ahead — requests go to HR for approval." /> : (
              <ul className="space-y-2 px-5 pb-5">
                {mine.slice(0, 8).map((r, i) => (
                  <li key={r.id} className="anim-rise flex flex-wrap items-center gap-3 rounded-xl border border-border/70 p-3" style={stagger(Math.min(i, 8))}>
                    <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-muted/70 text-lg">{LEAVE_EMOJI[r.type]}</span>
                    <div className="min-w-40 flex-1"><p className="text-sm font-medium">{LEAVE_LABEL[r.type]} · {r.days} day{r.days === 1 ? '' : 's'}</p><p className="text-xs text-muted-foreground">{f.date(r.from, { day: 'numeric', month: 'short' })}{r.to !== r.from ? ` – ${f.date(r.to, { day: 'numeric', month: 'short', year: 'numeric' })}` : `, ${new Date(`${r.from}T12:00:00`).getFullYear()}`} · “{r.reason}”</p></div>
                    <Badge variant={r.status === 'APPROVED' ? 'success' : r.status === 'REJECTED' ? 'danger' : 'warning'}>{r.status === 'PENDING' ? 'waiting for HR' : r.status.toLowerCase()}</Badge>
                    {r.status === 'PENDING' && <Button size="sm" variant="ghost" onClick={() => withdraw.mutate(r.id)}>Withdraw</Button>}
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card>
            <CardHeader><CardTitle>Payslips</CardTitle>{me.data && <span className="text-xs text-muted-foreground">Gross {money(me.data.pay.monthlyGross, me.data.pay.currency, f.tag)} / month</span>}</CardHeader>
            {me.data && <PayTrend me={me.data} />}
            {!slips.data?.length ? <EmptyState title="No payslips yet" description="Payslips appear here once HR finalises the month’s payroll." /> : (
              <ul className="divide-y divide-border border-t border-border text-sm">
                {slips.data.map((s) => (
                  <li key={s.month} className="flex items-center gap-3 px-5 py-2.5">
                    <span className="grid size-8 place-items-center rounded-lg bg-success/10 text-success"><ReceiptText className="size-4" /></span>
                    <span className="flex-1 font-medium">{monthLabel(s.month, f.tag)}{s.payslip.lopDays > 0 && <span className="ms-2 rounded-full bg-danger/10 px-2 py-0.5 text-[10px] font-semibold text-danger">{s.payslip.lopDays} LOP</span>}</span>
                    <span className="tabular-nums">{money(s.payslip.net, s.currency, f.tag)}</span>
                    <Button size="sm" variant="ghost" onClick={() => setSlip(s)}>View</Button>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
        <div className="space-y-4">
          {me.data && <>
            <AttendanceCalendar me={me.data} />
            <ProfileCard me={me.data} />
            <HolidaysCard me={me.data} />
          </>}
          {!embedded && <EmployeesCard />}
        </div>
      </div>
      {applying && (
        <Dialog open onClose={() => setApplying(false)} title="Apply for leave" footer={<><Button variant="outline" onClick={() => setApplying(false)}>Cancel</Button><Button disabled={!form.from || !form.to || !form.reason.trim()} loading={apply.isPending} onClick={() => apply.mutate()}>Send request</Button></>}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Type" className="sm:col-span-2">{(id) => <Select id={id} value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value as LeaveType })}>{[...types, 'UNPAID' as LeaveType].map((t) => <option key={t} value={t}>{LEAVE_LABEL[t]}</option>)}</Select>}</Field>
            <Field label="From">{(id) => <Input id={id} type="date" value={form.from} onChange={(e) => setForm({ ...form, from: e.target.value, to: form.to || e.target.value })} />}</Field>
            <Field label="To">{(id) => <Input id={id} type="date" min={form.from} value={form.to} onChange={(e) => setForm({ ...form, to: e.target.value })} />}</Field>
            <Field label="Reason" className="sm:col-span-2">{(id) => <Input id={id} value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} />}</Field>
          </div>
          <p className="mt-3 text-xs text-muted-foreground">Only working days are counted. Leave without pay is deducted in that month’s payroll.</p>
        </Dialog>
      )}
      {slip && <PayslipDialog month={slip.month} currency={slip.currency} staff={slip.staff} p={slip.payslip} onClose={() => setSlip(null)} />}
    </>
  )
}
