import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Printer } from 'lucide-react'
import { api } from '@/lib/api'
import { useFormat } from '@/lib/session'
import { cn, todayIso } from '@/lib/utils'
import type { Payment, PaymentMethod } from '@/types'
import { DataTable } from '@/components/DataTable'
import { Button, Card, EmptyState, FactGrid, Field, Input, PageHeader, Skeleton } from '@/components/ui'

type Row = Payment & { invoice: string; title: string; learner: string; admissionNo: string; section: string }
type Book = { date: string; rows: Row[]; byMethod: { method: PaymentMethod; count: number; amount: number }[]; total: number; cashInHand: number; cheques: number; week: { date: string; amount: number }[]; collectors: string[] }
const LABEL: Record<string, string> = { CASH: 'Cash', UPI: 'UPI', CHEQUE: 'Cheque', CARD: 'Card', NET_BANKING: 'Net banking', BANK_TRANSFER: 'Bank transfer' }

/** Daily collection register: every receipt of the day by mode, cash to deposit and cheques to bank. */
export default function DayBookPage() {
  const f = useFormat()
  const [date, setDate] = useState(todayIso())
  const q = useQuery({ queryKey: ['daybook', date], queryFn: () => api.get<Book>(`/fees/daybook?date=${date}`) })
  const max = Math.max(1, ...(q.data?.week.map((w) => w.amount) ?? [1]))
  return (
    <>
      <PageHeader title="Day book" crumbs={[{ label: 'Finance' }, { label: 'Day book' }]} description="All fee receipts for the day by payment mode — reconcile the cash drawer and bank the cheques"
        actions={<><Field label="Date">{(id) => <Input id={id} type="date" max={todayIso()} value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />}</Field><Button variant="outline" className="self-end" onClick={() => window.print()}><Printer />Print</Button></>} />
      {!q.data ? <Skeleton className="h-96" /> : <>
        <FactGrid className="mb-5" items={[
          { label: 'Collected', value: f.money(q.data.total), hint: `${q.data.rows.length} payments` },
          { label: 'Cash to deposit', value: f.money(q.data.cashInHand), hint: 'count the drawer against this' },
          { label: 'Cheques to bank', value: q.data.cheques, hint: f.money(q.data.byMethod.find((m) => m.method === 'CHEQUE')?.amount ?? 0) },
          { label: 'Digital', value: f.money(q.data.byMethod.filter((m) => m.method !== 'CASH' && m.method !== 'CHEQUE').reduce((a, m) => a + m.amount, 0)), hint: 'UPI, card, bank' },
        ]} />
        <div className="mb-5 grid gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <Card className="p-4">
            <h2 className="mb-3 text-sm font-semibold">Last 7 days</h2>
            <div className="flex h-32 items-end gap-2">{q.data.week.map((w) => (
              <button key={w.date} onClick={() => setDate(w.date)} className="group flex min-w-0 flex-1 flex-col items-center gap-1" aria-label={`${w.date}: ${f.money(w.amount)}`}>
                <span className="hidden max-w-full truncate text-[10px] tabular-nums text-muted-foreground opacity-0 group-hover:opacity-100 sm:block">{f.money(w.amount)}</span>
                <span className={cn('w-full rounded-t', w.date === date ? 'bg-brand' : 'bg-brand/30 group-hover:bg-brand/50')} style={{ height: `${Math.max(3, (w.amount / max) * 96)}px` }} />
                <span className="text-[11px] text-muted-foreground">{f.date(w.date, { weekday: 'short' })}</span>
              </button>))}
            </div>
          </Card>
          <Card className="overflow-hidden">
            <div className="border-b border-border px-4 py-3"><h2 className="text-sm font-semibold">By mode</h2></div>
            {!q.data.byMethod.length ? <p className="px-4 py-6 text-[13px] text-muted-foreground">Nothing collected.</p> : <ul className="divide-y divide-border">{q.data.byMethod.map((m) => <li key={m.method} className="flex items-center justify-between px-4 py-2 text-[13px]"><span>{LABEL[m.method]} <span className="text-muted-foreground">× {m.count}</span></span><span className="font-medium tabular-nums">{f.money(m.amount)}</span></li>)}
              <li className="flex items-center justify-between bg-muted/40 px-4 py-2 text-[13px] font-semibold"><span>Total</span><span className="tabular-nums">{f.money(q.data.total)}</span></li></ul>}
          </Card>
        </div>
        <DataTable rows={q.data.rows} rowKey={(r) => r.id} exportName={`daybook-${date}`} searchPlaceholder="Search receipts"
          empty={<EmptyState title="No receipts on this day" />}
          tabs={[{ id: 'all', label: 'All', test: () => true }, ...q.data.byMethod.map((m) => ({ id: m.method, label: LABEL[m.method], test: (r: Row) => r.method === m.method }))]}
          columns={[
            { key: 't', header: 'Time', cell: (r) => <span className="tabular-nums">{f.date(r.at, { hour: '2-digit', minute: '2-digit' })}</span>, value: (r) => r.at },
            { key: 'r', header: 'Receipt', cell: (r) => <span className="font-mono text-xs">{r.receiptNo ?? r.reference}</span>, value: (r) => r.receiptNo ?? r.reference, hideBelow: 'md' },
            { key: 's', header: 'Student', cell: (r) => <div><p className="font-medium">{r.learner}</p><p className="text-xs text-muted-foreground">{r.admissionNo} · {r.section}</p></div>, value: (r) => `${r.learner} ${r.admissionNo}` },
            { key: 'p', header: 'Towards', cell: (r) => <span className="text-xs">{r.title}</span>, value: (r) => r.title, hideBelow: 'lg' },
            { key: 'm', header: 'Mode', cell: (r) => LABEL[r.method], value: (r) => r.method, hideBelow: 'sm' },
            { key: 'b', header: 'By', cell: (r) => <span className="text-xs">{r.receivedBy}</span>, value: (r) => r.receivedBy, hideBelow: 'lg' },
            { key: 'a', header: 'Amount', cell: (r) => <span className="font-medium tabular-nums">{f.money(r.amount)}</span>, value: (r) => r.amount, className: 'text-right' },
          ]} />
      </>}
    </>
  )
}
