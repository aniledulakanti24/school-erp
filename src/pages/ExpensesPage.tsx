import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, ChevronLeft, ChevronRight, Clock, PiggyBank, Plus, Receipt, Settings2, TrendingDown, TrendingUp, X } from 'lucide-react'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/queries'
import { useFormat } from '@/lib/session'
import { cn } from '@/lib/utils'
import { EXPENSE_CATS, PAY_MODES, type Expense, type ExpenseCategory, type PayMode } from '@/lib/expenseTypes'
import { Badge, Button, Card, CardHeader, CardTitle, Dialog, EmptyState, Field, Input, PageHeader, Skeleton, StatCard, useToast } from '@/components/ui'

interface Summary {
  month: string; currency: string; limit: number; spent: number; prev: number; budgetTotal: number; pending: number
  categories: { category: ExpenseCategory; spent: number; budget: number }[]
  trend: { month: string; total: number }[]; topPayees: { payee: string; amount: number }[]; items: Expense[]
}
const shift = (m: string, n: number) => { const d = new Date(`${m}-15T12:00:00`); d.setMonth(d.getMonth() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` }
const thisMonth = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` }

/** Expenditure management: record bills in seconds, keep each category inside its budget, approve big spends. */
export default function ExpensesPage() {
  const f = useFormat()
  const [params, setParams] = useSearchParams()
  const [month, setMonth] = useState(thisMonth())
  const [cat, setCat] = useState<ExpenseCategory | 'ALL' | 'PENDING'>('ALL')
  const [settings, setSettings] = useState(false)
  const adding = params.get('new') === '1'
  const setAdding = (v: boolean) => setParams((p) => { if (v) p.set('new', '1'); else p.delete('new'); return p }, { replace: true })
  const q = useQuery({ queryKey: ['expenses', month], queryFn: () => api.get<Summary>(`/expenses?month=${month}`) })
  const d = q.data
  const label = (m: string, short = false) => f.date(`${m}-15`, short ? { month: 'short' } : { month: 'long', year: 'numeric' })
  if (!d) return <><PageHeader title="Expenses & budgets" /><Skeleton className="h-96" /></>
  const used = d.budgetTotal ? d.spent / d.budgetTotal : 0
  const change = d.prev ? (d.spent - d.prev) / d.prev : 0
  const over = d.categories.filter((c) => c.budget && c.spent > c.budget)
  const max = Math.max(1, ...d.trend.map((t) => t.total))
  const list = d.items.filter((x) => cat === 'ALL' ? x.status !== 'PENDING' || x.date.startsWith(month) : cat === 'PENDING' ? x.status === 'PENDING' : x.category === cat)
  return (
    <>
      <PageHeader title="Expenses & budgets" description="Record every bill, see where the money goes, and stay inside each month’s budget"
        actions={<><Button variant="outline" onClick={() => setSettings(true)}><Settings2 />Budgets</Button><Button onClick={() => setAdding(true)}><Plus />Record expense</Button></>} />

      <div className="mb-4 flex items-center gap-2">
        <Button size="icon" variant="outline" aria-label="Previous month" onClick={() => setMonth(shift(month, -1))}><ChevronLeft /></Button>
        <p className="min-w-36 text-center text-sm font-semibold">{label(month)}</p>
        <Button size="icon" variant="outline" aria-label="Next month" disabled={month >= thisMonth()} onClick={() => setMonth(shift(month, 1))}><ChevronRight /></Button>
      </div>

      <Card className="mb-4 overflow-hidden">
        <div className="grid gap-4 p-4 sm:p-5 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
          <div>
            <p className="text-sm text-muted-foreground">Spent this month</p>
            <p className="mt-0.5 text-3xl font-semibold tabular-nums">{f.money(d.spent)}</p>
            <p className="mt-0.5 text-sm text-muted-foreground">of {f.money(d.budgetTotal)} budget · {f.money(Math.max(0, d.budgetTotal - d.spent))} left</p>
            <div className="mt-3 h-3 overflow-hidden rounded-full bg-muted"><div className={cn('h-full rounded-full transition-all', used > 1 ? 'bg-danger' : used > 0.85 ? 'bg-warning' : 'bg-success')} style={{ width: `${Math.min(100, used * 100)}%` }} /></div>
            <p className={cn('mt-2 text-xs font-medium', used > 1 ? 'text-danger' : used > 0.85 ? 'text-warning' : 'text-success')}>{used > 1 ? `Over budget by ${f.money(d.spent - d.budgetTotal)}` : used > 0.85 ? 'Close to the monthly budget' : 'Well within budget'}</p>
          </div>
          <div>
            <p className="mb-2 text-xs font-medium text-muted-foreground">Last 6 months</p>
            <div className="flex h-24 items-end gap-2">
              {d.trend.map((t) => (
                <button key={t.month} onClick={() => setMonth(t.month)} className="group flex flex-1 cursor-pointer flex-col items-center gap-1" title={`${label(t.month)}: ${f.money(t.total)}`}>
                  <span className={cn('w-full rounded-t-md transition-colors', t.month === month ? 'bg-brand' : 'bg-brand/25 group-hover:bg-brand/45')} style={{ height: `${Math.max(4, (t.total / max) * 80)}px` }} />
                  <span className={cn('text-[10px]', t.month === month ? 'font-semibold' : 'text-muted-foreground')}>{label(t.month, true)}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </Card>

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="vs last month" value={`${change > 0 ? '+' : ''}${Math.round(change * 100)}%`} icon={change > 0 ? <TrendingUp /> : <TrendingDown />} tone={change > 0.1 ? 'warning' : 'success'} hint={`${f.money(d.prev)} in ${label(shift(month, -1), true)}`} />
        <StatCard label="Awaiting approval" value={d.pending} icon={<Clock />} tone={d.pending ? 'warning' : 'success'} hint={`bills above ${f.money(d.limit)}`} onClick={() => setCat('PENDING')} />
        <StatCard label="Over-budget heads" value={over.length} icon={<PiggyBank />} tone={over.length ? 'danger' : 'success'} hint={over.length ? over.map((c) => EXPENSE_CATS[c.category].label).join(', ') : 'all categories on track'} />
        <StatCard label="Bills this month" value={d.items.filter((x) => x.date.startsWith(month) && x.status === 'APPROVED').length} icon={<Receipt />} hint="posted to the accounts automatically" />
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]">
        <Card>
          <CardHeader><CardTitle>By category</CardTitle></CardHeader>
          <ul className="space-y-1 px-2 pb-3">
            {d.categories.map((c) => {
              const meta = EXPENSE_CATS[c.category]
              const p = c.budget ? c.spent / c.budget : 0
              return (
                <li key={c.category}>
                  <button onClick={() => setCat(cat === c.category ? 'ALL' : c.category)} className={cn('w-full cursor-pointer rounded-xl px-2 py-2 text-start transition-colors hover:bg-muted', cat === c.category && 'bg-brand-soft')}>
                    <div className="flex items-center gap-2.5">
                      <span className="grid size-8 shrink-0 place-items-center rounded-lg text-base" style={{ background: `${meta.color}22` }}>{meta.emoji}</span>
                      <span className="min-w-0 flex-1 truncate text-sm font-medium">{meta.label}</span>
                      <span className="text-sm font-semibold tabular-nums">{f.money(c.spent)}</span>
                    </div>
                    {c.budget > 0 && <div className="ms-[42px] mt-1.5 flex items-center gap-2"><div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted"><div className={cn('h-full rounded-full', p > 1 ? 'bg-danger' : p > 0.85 ? 'bg-warning' : 'bg-success')} style={{ width: `${Math.min(100, p * 100)}%` }} /></div><span className={cn('text-[10px] tabular-nums', p > 1 ? 'font-semibold text-danger' : 'text-muted-foreground')}>{Math.round(p * 100)}% of {f.money(c.budget)}</span></div>}
                  </button>
                </li>
              )
            })}
          </ul>
          {d.topPayees.length > 0 && <div className="border-t border-border px-4 py-3"><p className="mb-2 text-xs font-medium text-muted-foreground">Paid most to</p>{d.topPayees.map((t) => <p key={t.payee} className="flex justify-between py-0.5 text-[13px]"><span className="truncate">{t.payee}</span><span className="tabular-nums text-muted-foreground">{f.money(t.amount)}</span></p>)}</div>}
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{cat === 'ALL' ? 'All bills' : cat === 'PENDING' ? 'Awaiting approval' : EXPENSE_CATS[cat].label}</CardTitle>
            {cat !== 'ALL' && <Button size="sm" variant="ghost" onClick={() => setCat('ALL')}><X />Show all</Button>}
          </CardHeader>
          {!list.length ? <EmptyState icon={<Receipt />} title="No bills here" description="Tap “Record expense” to add one." /> : (
            <ul className="divide-y divide-border">{list.map((x) => <ExpenseRow key={x.id} x={x} />)}</ul>
          )}
        </Card>
      </div>

      {adding && <AddExpense limit={d.limit} onClose={() => setAdding(false)} />}
      {settings && <BudgetDialog d={d} onClose={() => setSettings(false)} />}
    </>
  )
}

function ExpenseRow({ x }: { x: Expense }) {
  const f = useFormat()
  const qc = useQueryClient()
  const toast = useToast()
  const [rejecting, setRejecting] = useState(false)
  const [reason, setReason] = useState('')
  const decide = useMutation({
    mutationFn: (action: 'approve' | 'reject') => api.put(`/expenses/${x.id}`, { action, reason }),
    onSuccess: (_, a) => { toast(a === 'approve' ? 'Approved and posted to the accounts' : 'Expense rejected'); setRejecting(false); void qc.invalidateQueries({ queryKey: ['expenses'] }) },
    onError: (e) => toast(errorMessage(e), 'error'),
  })
  const meta = EXPENSE_CATS[x.category]
  return (
    <li className="flex items-start gap-3 px-4 py-3">
      <span className="grid size-9 shrink-0 place-items-center rounded-xl text-base" style={{ background: `${meta.color}22` }}>{meta.emoji}</span>
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2">
          <p className="truncate text-sm font-medium">{x.payee}</p>
          <p className={cn('shrink-0 text-sm font-semibold tabular-nums', x.status === 'REJECTED' && 'text-muted-foreground line-through')}>{f.money(x.amount)}</p>
        </div>
        <p className="truncate text-xs text-muted-foreground">{meta.label} · {f.date(x.date, { day: 'numeric', month: 'short' })} · {PAY_MODES[x.mode].replace(/^\S+ /, '')}{x.billNo ? ` · Bill ${x.billNo}` : ''}</p>
        {x.note && <p className="mt-0.5 text-xs text-muted-foreground">{x.note}</p>}
        {x.status === 'PENDING' && (
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Badge variant="warning">Needs approval</Badge>
            {!rejecting ? <>
              <Button size="sm" loading={decide.isPending && decide.variables === 'approve'} onClick={() => decide.mutate('approve')}><Check />Approve</Button>
              <Button size="sm" variant="outline" onClick={() => setRejecting(true)}>Reject</Button>
            </> : <div className="flex w-full gap-2"><Input autoFocus placeholder="Reason for rejecting" value={reason} onChange={(e) => setReason(e.target.value)} /><Button size="sm" variant="destructive" disabled={!reason.trim()} loading={decide.isPending} onClick={() => decide.mutate('reject')}>Reject</Button></div>}
          </div>
        )}
        {x.status === 'REJECTED' && <p className="mt-1 text-xs text-danger">Rejected by {x.decidedBy}{x.reason ? `: ${x.reason}` : ''}</p>}
      </div>
    </li>
  )
}

function AddExpense({ limit, onClose }: { limit: number; onClose: () => void }) {
  const f = useFormat()
  const qc = useQueryClient()
  const toast = useToast()
  const today = new Date(); const iso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`
  const [v, setV] = useState({ category: '' as ExpenseCategory | '', amount: '', payee: '', mode: 'UPI' as PayMode, date: iso, billNo: '', note: '' })
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV({ ...v, [k]: e.target.value })
  const m = useMutation({
    mutationFn: () => api.post<Expense>('/expenses', { ...v, amount: Number(v.amount) }),
    onSuccess: (x) => { toast(x.status === 'PENDING' ? 'Saved — sent to the principal for approval' : 'Expense recorded and posted to the accounts'); void qc.invalidateQueries({ queryKey: ['expenses'] }); onClose() },
    onError: (e) => toast(errorMessage(e), 'error'),
  })
  return (
    <Dialog open onClose={onClose} title="Record expense" footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button disabled={!v.category || !Number(v.amount) || !v.payee.trim()} loading={m.isPending} onClick={() => m.mutate()}>Save</Button></>}>
      <div className="space-y-3">
        <div>
          <p className="mb-1.5 text-sm font-medium">What was it for?</p>
          <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-5">
            {(Object.keys(EXPENSE_CATS) as ExpenseCategory[]).map((c) => (
              <button key={c} type="button" onClick={() => setV({ ...v, category: c })} className={cn('flex cursor-pointer flex-col items-center gap-0.5 rounded-xl border p-2 text-center transition', v.category === c ? 'border-brand bg-brand-soft ring-1 ring-brand' : 'border-border hover:bg-muted')}>
                <span className="text-lg">{EXPENSE_CATS[c].emoji}</span><span className="line-clamp-2 text-[10.5px] leading-tight">{EXPENSE_CATS[c].label}</span>
              </button>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Amount">{(id) => <Input id={id} inputMode="decimal" autoFocus value={v.amount} onChange={set('amount')} placeholder="0" />}</Field>
          <Field label="Date">{(id) => <Input id={id} type="date" max={iso} value={v.date} onChange={set('date')} />}</Field>
        </div>
        <Field label="Paid to">{(id) => <Input id={id} value={v.payee} onChange={set('payee')} placeholder="Shop, vendor or person" />}</Field>
        <div>
          <p className="mb-1.5 text-sm font-medium">Paid by</p>
          <div className="grid grid-cols-4 gap-1.5">{(Object.keys(PAY_MODES) as PayMode[]).map((p) => <button key={p} type="button" onClick={() => setV({ ...v, mode: p })} className={cn('cursor-pointer rounded-lg border px-1 py-1.5 text-[11.5px] transition', v.mode === p ? 'border-brand bg-brand-soft font-medium' : 'border-border hover:bg-muted')}>{PAY_MODES[p]}</button>)}</div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Bill / invoice no. (optional)">{(id) => <Input id={id} value={v.billNo} onChange={set('billNo')} />}</Field>
          <Field label="Note (optional)">{(id) => <Input id={id} value={v.note} onChange={set('note')} />}</Field>
        </div>
        {Number(v.amount) > limit && <p className="rounded-lg bg-warning/12 px-3 py-2 text-xs">Office staff need the principal’s approval for bills above {f.money(limit)}.</p>}
      </div>
    </Dialog>
  )
}

function BudgetDialog({ d, onClose }: { d: Summary; onClose: () => void }) {
  const qc = useQueryClient()
  const toast = useToast()
  const cats = Object.keys(EXPENSE_CATS) as ExpenseCategory[]
  const [b, setB] = useState<Record<string, string>>(() => Object.fromEntries(cats.map((c) => [c, String(d.categories.find((x) => x.category === c)?.budget ?? 0)])))
  const [limit, setLimit] = useState(String(d.limit))
  const m = useMutation({
    mutationFn: () => api.put('/expenses/settings', { budget: Object.fromEntries(cats.map((c) => [c, Number(b[c]) || 0])), limit: Number(limit) || 0 }),
    onSuccess: () => { toast('Budgets saved'); void qc.invalidateQueries({ queryKey: ['expenses'] }); onClose() },
    onError: (e) => toast(errorMessage(e), 'error'),
  })
  return (
    <Dialog open onClose={onClose} title="Monthly budgets" description="Set how much each category may spend per month" footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button loading={m.isPending} onClick={() => m.mutate()}>Save budgets</Button></>}>
      <div className="space-y-2">
        {cats.map((c) => (
          <label key={c} className="flex items-center gap-2.5"><span className="w-6 text-center">{EXPENSE_CATS[c].emoji}</span><span className="flex-1 text-sm">{EXPENSE_CATS[c].label}</span><Input className="w-32 text-end" inputMode="numeric" value={b[c]} onChange={(e) => setB({ ...b, [c]: e.target.value })} /></label>
        ))}
        <div className="border-t border-border pt-3"><Field label="Bills above this need approval (office staff)">{(id) => <Input id={id} inputMode="numeric" value={limit} onChange={(e) => setLimit(e.target.value)} />}</Field></div>
      </div>
    </Dialog>
  )
}

