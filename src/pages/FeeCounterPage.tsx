import { useEffect, useMemo, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Banknote, Building, CreditCard, Landmark, Printer, QrCode, Search, UserRound, X } from 'lucide-react'
import { api } from '@/lib/api'
import type { InvoiceView } from '@/lib/apiTypes'
import { errorMessage } from '@/lib/queries'
import { useFormat } from '@/lib/session'
import { cn, todayIso } from '@/lib/utils'
import type { Payment, PaymentMethod } from '@/types'
import { Avatar, Badge, Button, Card, Dialog, EmptyState, Field, Input, PageHeader, Skeleton, useToast } from '@/components/ui'
import { LearnerFace } from '@/components/ChildSwitcher'

type Hit = { id: string; name: string; admissionNo: string; section: string; guardian?: string; due: number }
type Ledger = { learner: { id: string; name: string; admissionNo: string; section: string; rollNo: number; guardians: { name: string; relation: string; phone: string }[]; category?: string }; invoices: InvoiceView[]; due: number; overdue: number; history: (Payment & { invoice: string; title: string })[] }
type Receipt = { receiptNo: string; at: string; method: PaymentMethod; reference: string; amount: number; words: string; lines: { invoice: string; title: string; amount: number; balanceAfter: number }[]; collectedBy: string; remarks?: string; learner: { name: string; admissionNo: string; section: string; guardian?: string }; balanceAfter: number; institution: { name: string; city: string } }
const METHODS: { id: PaymentMethod; label: string; icon: React.ReactNode }[] = [
  { id: 'CASH', label: 'Cash', icon: <Banknote /> }, { id: 'UPI', label: 'UPI', icon: <QrCode /> }, { id: 'CHEQUE', label: 'Cheque', icon: <Landmark /> },
  { id: 'CARD', label: 'Card', icon: <CreditCard /> }, { id: 'BANK_TRANSFER', label: 'Bank transfer', icon: <Building /> },
]
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

/** Front-desk fee collection: find a student, see every due, collect against the oldest dues first, print one receipt. */
export default function FeeCounterPage() {
  const f = useFormat()
  const [q, setQ] = useState('')
  const [learnerId, setLearner] = useState<string | null>(null)
  const [receipt, setReceipt] = useState<Receipt | null>(null)
  const search = useRef<HTMLInputElement>(null)
  const hits = useQuery({ queryKey: ['counter-search', q], queryFn: () => api.get<Hit[]>(`/fees/counter/search?q=${encodeURIComponent(q)}`), enabled: q.trim().length >= 2 && !learnerId })
  const today = useQuery({ queryKey: ['daybook', todayIso()], queryFn: () => api.get<{ total: number; rows: { id: string; learnerId: string; learner: string; section: string; amount: number; at: string; method: PaymentMethod }[]; cashInHand: number }>(`/fees/daybook?date=${todayIso()}`) })
  useEffect(() => { search.current?.focus() }, [learnerId])
  const pick = (id: string) => { setLearner(id); setQ('') }
  return (
    <>
      <PageHeader title="Fee counter" crumbs={[{ label: 'Finance' }, { label: 'Fee counter' }]} description="Find a student by name, admission number or parent’s phone, collect against the oldest dues first and print one receipt"
        actions={today.data && <div className="flex gap-4 text-right text-xs text-muted-foreground"><div><p>Collected today</p><p className="text-base font-semibold text-foreground tabular-nums">{f.money(today.data.total)}</p></div><div><p>Cash in hand</p><p className="text-base font-semibold text-foreground tabular-nums">{f.money(today.data.cashInHand)}</p></div></div>} />
      <div className="relative mb-5 max-w-2xl">
        <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input ref={search} className="h-10 ps-9 text-sm" placeholder="Student name, admission number or parent phone" value={q} aria-label="Find student"
          onChange={(e) => { setQ(e.target.value); if (learnerId) setLearner(null) }}
          onKeyDown={(e) => { if (e.key === 'Enter' && hits.data?.[0]) pick(hits.data[0].id) }} />
        {q.trim().length >= 2 && !learnerId && (
          <Card className="absolute inset-x-0 top-full z-20 mt-1 overflow-hidden shadow-pop">
            {!hits.data ? <Skeleton className="m-2 h-10" /> : !hits.data.length ? <p className="p-3 text-[13px] text-muted-foreground">No student found.</p> : (
              <ul className="divide-y divide-border">{hits.data.map((h, i) => (
                <li key={h.id}><button onClick={() => pick(h.id)} className={cn('flex w-full items-center gap-3 px-3 py-2 text-start hover:bg-muted/60', i === 0 && 'bg-muted/40')}>
                  <Avatar name={h.name} />
                  <span className="min-w-0 flex-1"><span className="block truncate text-[13px] font-medium">{h.name}</span><span className="block truncate text-xs text-muted-foreground">{h.admissionNo} · {h.section}{h.guardian ? ` · ${h.guardian}` : ''}</span></span>
                  <span className={cn('text-[13px] font-medium tabular-nums', h.due > 0 ? 'text-danger' : 'text-success')}>{h.due > 0 ? f.money(h.due) : 'No dues'}</span>
                </button></li>))}</ul>
            )}
          </Card>
        )}
      </div>
      {learnerId ? <StudentLedger id={learnerId} onClose={() => setLearner(null)} onReceipt={setReceipt} /> : <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <Card><EmptyState icon={<UserRound />} title="Find a student to start" description="Type part of the name, the admission number or the last digits of the parent’s phone, then press Enter. The amount box is ready as soon as the student opens: press Enter again to collect." /></Card>
        <Card className="overflow-hidden">
          <div className="border-b border-border px-4 py-3"><h2 className="text-sm font-semibold">Today’s receipts</h2><p className="text-xs text-muted-foreground">Click to reopen a student</p></div>
          {!today.data?.rows.length ? <p className="px-4 py-6 text-[13px] text-muted-foreground">No collections yet today.</p> : (
            <ul className="max-h-96 divide-y divide-border overflow-y-auto">{[...today.data.rows].sort((x, y) => y.at.localeCompare(x.at)).slice(0, 12).map((r) => (
              <li key={r.id}><button onClick={() => pick(r.learnerId)} className="flex w-full items-center gap-3 px-4 py-2 text-start text-[13px] hover:bg-muted/60"><span className="w-12 shrink-0 text-xs tabular-nums text-muted-foreground">{f.date(r.at, { hour: '2-digit', minute: '2-digit' })}</span><span className="min-w-0 flex-1 truncate">{r.learner}<span className="text-muted-foreground"> · {r.section}</span></span><span className="font-medium tabular-nums">{f.money(r.amount)}</span></button></li>))}</ul>
          )}
        </Card>
      </div>}
      {receipt && <ReceiptDialog r={receipt} onClose={() => { setReceipt(null); setLearner(null) }} />}
    </>
  )
}

function StudentLedger({ id, onClose, onReceipt }: { id: string; onClose: () => void; onReceipt: (r: Receipt) => void }) {
  const f = useFormat()
  const qc = useQueryClient()
  const toast = useToast()
  const q = useQuery({ queryKey: ['counter', id], queryFn: () => api.get<Ledger>(`/fees/counter/${id}`) })
  const [sel, setSel] = useState<string[] | null>(null)
  const [b, setB] = useState({ amount: '', method: 'CASH' as PaymentMethod, reference: '', chequeNo: '', bank: '', chequeDate: todayIso(), remarks: '' })
  const open = useMemo(() => (q.data?.invoices ?? []).filter((i) => i.balance > 0), [q.data])
  const chosen = sel ?? open.map((i) => i.id)
  const selectedDue = open.filter((i) => chosen.includes(i.id)).reduce((a, i) => a + i.balance, 0)
  const overdueDue = open.filter((i) => chosen.includes(i.id) && i.status === 'OVERDUE').reduce((a, i) => a + i.balance, 0)
  useEffect(() => { setB((x) => ({ ...x, amount: selectedDue ? String(selectedDue) : '' })) }, [selectedDue])
  const collect = useMutation({
    mutationFn: () => api.post<Receipt>(`/fees/counter/${id}/collect`, { ...b, amount: Number(b.amount), invoiceIds: chosen }),
    onSuccess: (r) => { toast(`Receipt ${r.receiptNo} — ${f.money(r.amount)}`); void qc.invalidateQueries(); onReceipt(r) },
    onError: (e) => toast(errorMessage(e), 'error'),
  })
  if (!q.data) return <Skeleton className="h-80" />
  const d = q.data
  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="space-y-5">
        <Card className="flex flex-wrap items-center gap-4 p-4">
          <LearnerFace name={d.learner.name} className="size-11" />
          <div className="min-w-0 flex-1">
            <p className="text-base font-semibold">{d.learner.name}</p>
            <p className="text-xs text-muted-foreground">{d.learner.admissionNo} · {d.learner.section} · roll {d.learner.rollNo}{d.learner.category ? ` · ${d.learner.category}` : ''}</p>
            <p className="mt-1 text-xs text-muted-foreground">{d.learner.guardians.map((g) => `${g.name} (${g.relation.toLowerCase()}) ${g.phone}`).join(' · ')}</p>
          </div>
          <div className="text-right"><p className="text-xs text-muted-foreground">Total due</p><p className={cn('text-xl font-semibold tabular-nums', d.due > 0 ? 'text-danger' : 'text-success')}>{f.money(d.due)}</p>{d.overdue > 0 && <p className="text-xs text-danger">{f.money(d.overdue)} overdue</p>}</div>
          <Button variant="ghost" size="icon" aria-label="Change student" onClick={onClose}><X /></Button>
        </Card>
        <Card className="overflow-hidden">
          <div className="border-b border-border px-4 py-3"><h2 className="text-sm font-semibold">Fee card</h2></div>
          <div className="overflow-x-auto"><table className="w-full text-[13px]">
            <thead className="bg-muted/50 text-xs text-muted-foreground"><tr><th className="w-8 px-4 py-2" /><th className="px-2 py-2 text-start font-medium">Invoice</th><th className="hidden px-2 py-2 text-start font-medium sm:table-cell">Due date</th><th className="px-2 py-2 text-end font-medium">Amount</th><th className="hidden px-2 py-2 text-end font-medium sm:table-cell">Paid</th><th className="px-4 py-2 text-end font-medium">Balance</th></tr></thead>
            <tbody className="divide-y divide-border">{d.invoices.map((i) => (
              <tr key={i.id} className={cn(i.balance <= 0 && 'text-muted-foreground')}>
                <td className="px-4 py-2">{i.balance > 0 && <input type="checkbox" aria-label={`Collect ${i.number}`} checked={chosen.includes(i.id)} onChange={(e) => setSel(e.target.checked ? [...chosen, i.id] : chosen.filter((x) => x !== i.id))} />}</td>
                <td className="px-2 py-2"><p className="font-medium text-foreground">{i.title}</p><p className="font-mono text-[11px] text-muted-foreground">{i.number}{i.discount ? ` · concession ${f.money(i.discount)}` : ''}</p></td>
                <td className="hidden px-2 py-2 sm:table-cell">{f.date(i.dueDate)} {i.status === 'OVERDUE' && <Badge variant="danger">overdue</Badge>}</td>
                <td className="px-2 py-2 text-end tabular-nums">{f.money(i.net)}</td>
                <td className="hidden px-2 py-2 text-end tabular-nums sm:table-cell">{f.money(i.paid)}</td>
                <td className="px-4 py-2 text-end font-medium tabular-nums">{i.balance > 0 ? f.money(i.balance) : <Badge variant="success">paid</Badge>}</td>
              </tr>))}</tbody>
          </table></div>
        </Card>
        <Card className="overflow-hidden">
          <div className="border-b border-border px-4 py-3"><h2 className="text-sm font-semibold">Payment history</h2></div>
          {!d.history.length ? <p className="px-4 py-6 text-[13px] text-muted-foreground">No payments yet.</p> : (
            <ul className="divide-y divide-border">{d.history.slice(0, 8).map((p) => <li key={p.id} className="flex items-center gap-3 px-4 py-2 text-[13px]"><span className="w-24 shrink-0 text-muted-foreground">{f.date(p.at, { day: 'numeric', month: 'short', year: 'numeric' })}</span><span className="min-w-0 flex-1 truncate">{p.title}<span className="text-muted-foreground"> · {p.method.toLowerCase().replace('_', ' ')} · {p.receiptNo ?? p.reference}</span></span><span className="font-medium tabular-nums">{f.money(p.amount)}</span></li>)}</ul>
          )}
        </Card>
      </div>
      <Card className="h-fit p-4 xl:sticky xl:top-16">
        <h2 className="text-sm font-semibold">Collect payment</h2>
        {!open.length ? <p className="mt-3 text-[13px] text-success">All fees are paid.</p> : (
          <form className="mt-3 space-y-3" onSubmit={(e) => { e.preventDefault(); collect.mutate() }}>
            <Field label={`Amount (selected dues ${f.money(selectedDue)})`}>{(fid) => <Input id={fid} autoFocus className="h-10 text-base font-semibold tabular-nums" inputMode="decimal" value={b.amount} onChange={(e) => setB({ ...b, amount: e.target.value })} />}</Field>
            <div className="flex flex-wrap gap-1.5">{[
              { label: 'All selected', v: selectedDue },
              ...(overdueDue > 0 && overdueDue < selectedDue ? [{ label: 'Overdue only', v: overdueDue }] : []),
              ...(open.length > 1 ? [{ label: 'Oldest due', v: [...open].sort((x, y) => x.dueDate.localeCompare(y.dueDate))[0].balance }] : []),
            ].map((x) => <button type="button" key={x.label} onClick={() => setB({ ...b, amount: String(x.v) })} className={cn('rounded-full border px-2.5 py-1 text-xs font-medium', Number(b.amount) === x.v ? 'border-brand bg-brand-soft text-brand' : 'border-border-strong text-muted-foreground hover:bg-muted')}>{x.label} · {f.money(x.v)}</button>)}</div>
            <div><p className="mb-1.5 text-xs font-medium text-foreground/80">Mode</p>
              <div className="grid grid-cols-3 gap-1.5">{METHODS.map((m) => <button type="button" key={m.id} onClick={() => setB({ ...b, method: m.id })} aria-pressed={b.method === m.id} className={cn('flex flex-col items-center gap-1 rounded-md border px-2 py-2 text-xs font-medium transition-colors [&_svg]:size-4', b.method === m.id ? 'border-brand bg-brand-soft text-brand' : 'border-border-strong text-muted-foreground hover:bg-muted')}>{m.icon}{m.label}</button>)}</div>
            </div>
            {b.method === 'CHEQUE' && <div className="grid grid-cols-2 gap-2">
              <Field label="Cheque no.">{(fid) => <Input id={fid} value={b.chequeNo} onChange={(e) => setB({ ...b, chequeNo: e.target.value })} />}</Field>
              <Field label="Cheque date">{(fid) => <Input id={fid} type="date" value={b.chequeDate} onChange={(e) => setB({ ...b, chequeDate: e.target.value })} />}</Field>
              <Field className="col-span-2" label="Bank">{(fid) => <Input id={fid} value={b.bank} placeholder="e.g. SBI, Jayanagar" onChange={(e) => setB({ ...b, bank: e.target.value })} />}</Field>
            </div>}
            {(b.method === 'UPI' || b.method === 'CARD' || b.method === 'BANK_TRANSFER') && <Field label={b.method === 'UPI' ? 'UPI reference (UTR)' : 'Transaction reference'}>{(fid) => <Input id={fid} value={b.reference} onChange={(e) => setB({ ...b, reference: e.target.value })} />}</Field>}
            <Field label="Remarks (optional)">{(fid) => <Input id={fid} value={b.remarks} onChange={(e) => setB({ ...b, remarks: e.target.value })} />}</Field>
            <Button className="h-10 w-full" loading={collect.isPending} disabled={!(Number(b.amount) > 0) || !chosen.length}><Printer />Collect & print receipt</Button>
            <p className="text-[11px] text-muted-foreground">Applied to the oldest selected dues first. Partial payments are fine.</p>
          </form>
        )}
      </Card>
    </div>
  )
}

function ReceiptDialog({ r, onClose }: { r: Receipt; onClose: () => void }) {
  const f = useFormat()
  const print = () => {
    const w = window.open('', '_blank'); if (!w) return
    const rows = r.lines.map((l, i) => `<tr><td>${i + 1}</td><td>${esc(l.title)}<br><small>${esc(l.invoice)}</small></td><td class="r">${esc(f.money(l.amount))}</td></tr>`).join('')
    const copy = (label: string) => `<div class="rc"><div class="hd"><div><b>${esc(r.institution.name)}</b><br><small>${esc(r.institution.city)}</small></div><div class="r"><b>FEE RECEIPT</b><br><small>${label}</small></div></div><div class="meta"><span>Receipt <b>${esc(r.receiptNo)}</b></span><span>${esc(new Date(r.at).toLocaleString('en-IN'))}</span></div><div class="meta"><span>${esc(r.learner.name)} · ${esc(r.learner.admissionNo)} · ${esc(r.learner.section)}</span><span>${esc(r.learner.guardian ?? '')}</span></div><table><tr><th>#</th><th>Particulars</th><th class="r">Amount</th></tr>${rows}<tr class="t"><td></td><td>Total</td><td class="r">${esc(f.money(r.amount))}</td></tr></table><p><i>${esc(r.words)}</i></p><p class="small">Mode: ${esc(r.method.replace('_', ' '))} · ${esc(r.reference)}${r.remarks ? ` · ${esc(r.remarks)}` : ''}<br>Balance after this receipt: ${esc(f.money(r.balanceAfter))}</p><div class="sg"><span>Received by ${esc(r.collectedBy)}</span><span>Signature / seal</span></div></div>`
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(r.receiptNo)}</title><style>body{font-family:system-ui,sans-serif;margin:16px;color:#111;font-size:12px}.rc{border:1px solid #999;padding:14px;margin-bottom:14px;page-break-inside:avoid}.hd,.meta,.sg{display:flex;justify-content:space-between;gap:8px}.meta{margin-top:6px;border-top:1px dashed #bbb;padding-top:6px}table{width:100%;border-collapse:collapse;margin-top:8px}th,td{border-bottom:1px solid #ddd;padding:4px;text-align:left}.r{text-align:right}.t td{font-weight:bold;border-top:2px solid #333}.small{color:#444}.sg{margin-top:28px}@page{size:A4;margin:10mm}</style></head><body>${copy('Parent copy')}${copy('Office copy')}<script>onload=()=>print()</script></body></html>`)
    w.document.close()
  }
  return (
    <Dialog open onClose={onClose} title={`Receipt ${r.receiptNo}`} description={`${r.learner.name} · ${r.learner.section}`}
      footer={<><Button variant="outline" onClick={onClose}>Next student</Button><Button onClick={print}><Printer />Print (2 copies)</Button></>}>
      <div className="space-y-3 text-[13px]">
        <div className="flex items-baseline justify-between"><span className="text-muted-foreground">Received</span><span className="text-2xl font-semibold tabular-nums">{f.money(r.amount)}</span></div>
        <p className="italic text-muted-foreground">{r.words}</p>
        <ul className="divide-y divide-border rounded-lg border border-border">{r.lines.map((l) => <li key={l.invoice} className="flex justify-between gap-3 px-3 py-2"><span>{l.title}<span className="block font-mono text-[11px] text-muted-foreground">{l.invoice}</span></span><span className="tabular-nums">{f.money(l.amount)}</span></li>)}</ul>
        <p className="text-muted-foreground">{r.method.replace('_', ' ').toLowerCase()} · {r.reference} · balance now {f.money(r.balanceAfter)}</p>
      </div>
    </Dialog>
  )
}
