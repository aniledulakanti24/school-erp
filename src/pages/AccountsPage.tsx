import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link2, Plus, Trash2, Upload, Wand2 } from 'lucide-react'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/queries'
import { useFormat } from '@/lib/session'
import { cn } from '@/lib/utils'
import type { LedgerAccount } from '@/types'
import { DataTable } from '@/components/DataTable'
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Dialog, EmptyState, Field, Input, PageHeader, Select, Skeleton, StatCard, Table, Tabs, Td, Th, useToast } from '@/components/ui'

type Bal = LedgerAccount & { debit: number; credit: number; balance: number }
type Summary = {
  from: string; to: string
  kpis: { cashAndBank: number; receivables: number; payables: number; statutory: number; surplus: number }
  trialBalance: { rows: { code: string; name: string; type: string; debit: number; credit: number }[] }
  incomeExpenditure: { income: Bal[]; expense: Bal[]; surplus: number }
  balanceSheet: { assets: Bal[]; liabilities: Bal[]; equity: Bal[]; surplus: number; totalAssets: number; totalLiabilitiesEquity: number }
}
type JRow = { id: string; date: string; narration: string; source: string; ref?: string; total: number; by?: string; lines: { account: string; name?: string; debit: number; credit: number }[] }
type Bank = {
  lines: { id: string; date: string; description: string; amount: number; reference: string; matchedJournalId?: string; matchedBy?: string; journal?: string; suggestions: { id: string; date: string; narration: string }[] }[]
  openBook: { id: string; date: string; narration: string; amount: number }[]
  summary: { bookBalance: number; statementFrom: string; unmatchedBank: number; unmatchedBook: number; unpresented: number; unrecorded: number; matched: number; total: number }
}
const SRC_TONE: Record<string, 'info' | 'success' | 'warning' | 'outline' | 'danger'> = { FEE: 'info', RECEIPT: 'success', PAYROLL: 'warning', PURCHASE: 'outline', ISSUE: 'outline', VENDOR_PAYMENT: 'warning', MANUAL: 'danger', BANK: 'info', OPENING: 'outline' }
const fyStart = () => { const d = new Date(); const y = d.getMonth() < 3 ? d.getFullYear() - 1 : d.getFullYear(); return `${y}-04-01` }

/** Double-entry books derived from the fee, payroll and store modules, with bank reconciliation. */
export default function AccountsPage() {
  const [tab, setTab] = useState<'statements' | 'journals' | 'ledger' | 'bank'>('statements')
  const [from, setFrom] = useState(fyStart())
  const [to, setTo] = useState(new Date().toISOString().slice(0, 10))
  const [ledger, setLedger] = useState('1000')
  const f = useFormat()
  const q = useQuery({ queryKey: ['accounts', from, to], queryFn: () => api.get<Summary>(`/accounts/summary?from=${from}&to=${to}`) })
  return (
    <>
      <PageHeader title="Accounts" crumbs={[{ label: 'Operations' }, { label: 'Accounts' }]} description="Double-entry books kept automatically from fees, payroll and the store — reconcile with the bank statement"
        actions={<div className="flex flex-wrap items-end gap-2"><Field label="From">{(id) => <Input id={id} type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} />}</Field><Field label="To">{(id) => <Input id={id} type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} />}</Field></div>} />
      {q.data ? (
        <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-3 2xl:grid-cols-5">
          <StatCard label="Cash & bank" value={f.money(Math.round(q.data.kpis.cashAndBank))} tone="success" />
          <StatCard label="Fees receivable" value={f.money(Math.round(q.data.kpis.receivables))} tone="warning" />
          <StatCard label="Payables" value={f.money(Math.round(q.data.kpis.payables))} tone="danger" />
          <StatCard label="Statutory dues" value={f.money(Math.round(q.data.kpis.statutory))} hint="TDS, PF, ESI, PT" tone="info" />
          <StatCard label="Surplus for period" value={f.money(Math.round(q.data.kpis.surplus))} tone={q.data.kpis.surplus >= 0 ? 'success' : 'danger'} />
        </div>
      ) : <Skeleton className="mb-4 h-24" />}
      <Tabs className="mb-4" value={tab} onChange={setTab} items={[{ value: 'statements', label: 'Statements' }, { value: 'journals', label: 'Journals' }, { value: 'ledger', label: 'Ledger' }, { value: 'bank', label: 'Bank reconciliation' }]} />
      {tab === 'statements' && (q.data ? <Statements s={q.data} onOpen={(c) => { setLedger(c); setTab('ledger') }} /> : <Skeleton className="h-64" />)}
      {tab === 'journals' && <Journals from={from} to={to} />}
      {tab === 'ledger' && <Ledger code={ledger} setCode={setLedger} from={from} to={to} />}
      {tab === 'bank' && <BankRec />}
    </>
  )
}

function BalRows({ rows, onOpen }: { rows: Bal[]; onOpen: (code: string) => void }) {
  const f = useFormat()
  return <>{rows.filter((r) => r.balance).map((r) => <tr key={r.code} className="cursor-pointer hover:bg-muted/50" onClick={() => onOpen(r.code)}><Td className="font-mono text-xs text-muted-foreground">{r.code}</Td><Td>{r.name}</Td><Td className="text-right tabular-nums">{f.money(r.balance)}</Td></tr>)}</>
}
function TotalRow({ label, v, strong }: { label: string; v: number; strong?: boolean }) {
  const f = useFormat()
  return <tr className={cn('border-t', strong && 'font-semibold')}><Td /><Td>{label}</Td><Td className="text-right tabular-nums">{f.money(v)}</Td></tr>
}

function Statements({ s, onOpen }: { s: Summary; onOpen: (code: string) => void }) {
  const f = useFormat()
  const tbD = s.trialBalance.rows.reduce((a, r) => a + r.debit, 0); const tbC = s.trialBalance.rows.reduce((a, r) => a + r.credit, 0)
  const balanced = Math.abs(s.balanceSheet.totalAssets - s.balanceSheet.totalLiabilitiesEquity) < 1
  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <Card>
        <CardHeader><CardTitle>Income & expenditure</CardTitle><p className="text-xs text-muted-foreground">{f.date(s.from)} – {f.date(s.to)}</p></CardHeader>
        <CardContent className="overflow-x-auto"><Table><tbody>
          <tr><Td colSpan={3} className="font-semibold">Income</Td></tr><BalRows onOpen={onOpen} rows={s.incomeExpenditure.income} />
          <TotalRow label="Total income" v={s.incomeExpenditure.income.reduce((a, r) => a + r.balance, 0)} />
          <tr><Td colSpan={3} className="pt-4 font-semibold">Expenditure</Td></tr><BalRows onOpen={onOpen} rows={s.incomeExpenditure.expense} />
          <TotalRow label="Total expenditure" v={s.incomeExpenditure.expense.reduce((a, r) => a + r.balance, 0)} />
          <TotalRow label={s.incomeExpenditure.surplus >= 0 ? 'Surplus' : 'Deficit'} v={s.incomeExpenditure.surplus} strong />
        </tbody></Table></CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle className="flex items-center gap-2">Balance sheet <Badge variant={balanced ? 'success' : 'danger'}>{balanced ? 'balances' : 'out of balance'}</Badge></CardTitle><p className="text-xs text-muted-foreground">As at {f.date(s.to)}</p></CardHeader>
        <CardContent className="overflow-x-auto"><Table><tbody>
          <tr><Td colSpan={3} className="font-semibold">Assets</Td></tr><BalRows onOpen={onOpen} rows={s.balanceSheet.assets} /><TotalRow label="Total assets" v={s.balanceSheet.totalAssets} strong />
          <tr><Td colSpan={3} className="pt-4 font-semibold">Liabilities</Td></tr><BalRows onOpen={onOpen} rows={s.balanceSheet.liabilities} />
          <tr><Td colSpan={3} className="pt-4 font-semibold">Funds</Td></tr><BalRows onOpen={onOpen} rows={s.balanceSheet.equity} />
          <tr><Td /><Td>Accumulated surplus</Td><Td className="text-right tabular-nums">{f.money(s.balanceSheet.surplus)}</Td></tr>
          <TotalRow label="Total liabilities & funds" v={s.balanceSheet.totalLiabilitiesEquity} strong />
        </tbody></Table></CardContent>
      </Card>
      <Card className="xl:col-span-2">
        <CardHeader><CardTitle className="flex items-center gap-2">Trial balance <Badge variant={Math.abs(tbD - tbC) < 1 ? 'success' : 'danger'}>{Math.abs(tbD - tbC) < 1 ? 'Dr = Cr' : 'mismatch'}</Badge></CardTitle></CardHeader>
        <CardContent className="overflow-x-auto"><Table>
          <thead><tr><Th>Code</Th><Th>Account</Th><Th className="hidden sm:table-cell">Type</Th><Th className="text-right">Debit</Th><Th className="text-right">Credit</Th></tr></thead>
          <tbody>{s.trialBalance.rows.map((r) => <tr key={r.code} className="cursor-pointer hover:bg-muted/50" onClick={() => onOpen(r.code)}><Td className="font-mono text-xs">{r.code}</Td><Td>{r.name}</Td><Td className="hidden text-xs text-muted-foreground sm:table-cell">{r.type.toLowerCase()}</Td><Td className="text-right tabular-nums">{r.debit ? f.money(r.debit) : ''}</Td><Td className="text-right tabular-nums">{r.credit ? f.money(r.credit) : ''}</Td></tr>)}
            <tr className="border-t font-semibold"><Td /><Td>Total</Td><Td className="hidden sm:table-cell" /><Td className="text-right tabular-nums">{f.money(tbD)}</Td><Td className="text-right tabular-nums">{f.money(tbC)}</Td></tr></tbody>
        </Table></CardContent>
      </Card>
    </div>
  )
}

function Journals({ from, to }: { from: string; to: string }) {
  const f = useFormat()
  const [open, setOpen] = useState<JRow | null>(null)
  const [adding, setAdding] = useState(false)
  const q = useQuery({ queryKey: ['journals', from, to], queryFn: () => api.get<{ chart: LedgerAccount[]; journals: JRow[]; count: number }>(`/accounts/journals?from=${from}&to=${to}`) })
  if (!q.data) return <Skeleton className="h-64" />
  const SRC = ['FEE', 'RECEIPT', 'PAYROLL', 'PURCHASE', 'MANUAL']
  return (
    <>
      <DataTable rows={q.data.journals} rowKey={(r) => r.id} exportName="journals" searchPlaceholder="Search narration or reference" onRowClick={setOpen}
        toolbar={<Button onClick={() => setAdding(true)}><Plus />Journal entry</Button>}
        tabs={[{ id: 'all', label: 'All', test: () => true }, ...SRC.map((s) => ({ id: s, label: s.charAt(0) + s.slice(1).toLowerCase(), test: (r: JRow) => r.source === s }))]}
        columns={[
          { key: 'd', header: 'Date', cell: (r) => f.date(r.date), value: (r) => r.date },
          { key: 'n', header: 'Narration', cell: (r) => <span className="line-clamp-1">{r.narration}</span>, value: (r) => r.narration },
          { key: 'r', header: 'Ref', cell: (r) => <span className="font-mono text-xs">{r.ref}</span>, value: (r) => r.ref, hideBelow: 'lg' },
          { key: 's', header: 'Source', cell: (r) => <Badge variant={SRC_TONE[r.source]}>{r.source.toLowerCase().replace('_', ' ')}</Badge>, value: (r) => r.source, hideBelow: 'md' },
          { key: 't', header: 'Amount', cell: (r) => <span className="tabular-nums">{f.money(r.total)}</span>, value: (r) => r.total, className: 'text-right' },
        ]} />
      {q.data.count > q.data.journals.length && <p className="mt-2 text-xs text-muted-foreground">Showing the latest {q.data.journals.length} of {q.data.count} — narrow the dates to see older entries.</p>}
      {open && (
        <Dialog open wide onClose={() => setOpen(null)} title={open.narration} description={`${f.date(open.date)} · ${open.source.toLowerCase().replace('_', ' ')}${open.ref ? ` · ${open.ref}` : ''}${open.by ? ` · by ${open.by}` : ' · posted automatically'}`}>
          <div className="overflow-x-auto"><Table><thead><tr><Th>Account</Th><Th className="text-right">Debit</Th><Th className="text-right">Credit</Th></tr></thead>
            <tbody>{open.lines.map((l, i) => <tr key={i}><Td><span className="font-mono text-xs text-muted-foreground">{l.account}</span> {l.name}</Td><Td className="text-right tabular-nums">{l.debit ? f.money(l.debit) : ''}</Td><Td className="text-right tabular-nums">{l.credit ? f.money(l.credit) : ''}</Td></tr>)}</tbody></Table></div>
        </Dialog>
      )}
      {adding && <JournalDialog chart={q.data.chart} onClose={() => setAdding(false)} />}
    </>
  )
}

function JournalDialog({ chart, onClose }: { chart: LedgerAccount[]; onClose: () => void }) {
  const f = useFormat()
  const qc = useQueryClient()
  const toast = useToast()
  const [b, setB] = useState({ date: new Date().toISOString().slice(0, 10), narration: '', lines: [{ account: '5500', debit: '', credit: '' }, { account: '1000', debit: '', credit: '' }] })
  const dr = b.lines.reduce((a, l) => a + (Number(l.debit) || 0), 0); const cr = b.lines.reduce((a, l) => a + (Number(l.credit) || 0), 0)
  const save = useMutation({ mutationFn: () => api.post('/accounts/journals', { ...b, lines: b.lines.map((l) => ({ account: l.account, debit: Number(l.debit) || 0, credit: Number(l.credit) || 0 })) }), onSuccess: () => { toast('Journal posted'); void qc.invalidateQueries({ queryKey: ['journals'] }); void qc.invalidateQueries({ queryKey: ['accounts'] }); onClose() }, onError: (e) => toast(errorMessage(e), 'error') })
  const set = (i: number, k: 'account' | 'debit' | 'credit', v: string) => setB({ ...b, lines: b.lines.map((l, j) => (j === i ? { ...l, [k]: v, ...(k === 'debit' && v ? { credit: '' } : k === 'credit' && v ? { debit: '' } : {}) } : l)) })
  return (
    <Dialog open wide onClose={onClose} title="Journal entry" description="For adjustments the modules don’t post — depreciation, provisions, corrections. Debits must equal credits."
      footer={<><span className={cn('mr-auto text-sm tabular-nums', Math.abs(dr - cr) < 0.01 && dr > 0 ? 'text-success' : 'text-danger')}>Dr {f.money(dr)} · Cr {f.money(cr)}</span><Button variant="outline" onClick={onClose}>Cancel</Button><Button loading={save.isPending} disabled={!(dr > 0) || Math.abs(dr - cr) > 0.005} onClick={() => save.mutate()}>Post</Button></>}>
      <div className="grid gap-3 sm:grid-cols-[10rem_1fr]">
        <Field label="Date">{(id) => <Input id={id} type="date" value={b.date} max={new Date().toISOString().slice(0, 10)} onChange={(e) => setB({ ...b, date: e.target.value })} />}</Field>
        <Field label="Narration">{(id) => <Input id={id} value={b.narration} placeholder="e.g. Provision for audit fee" onChange={(e) => setB({ ...b, narration: e.target.value })} />}</Field>
      </div>
      <div className="mt-3 space-y-2">
        {b.lines.map((l, i) => (
          <div key={i} className="grid grid-cols-[1fr_6rem_6rem_auto] items-center gap-2">
            <Select aria-label={`Line ${i + 1} account`} value={l.account} onChange={(e) => set(i, 'account', e.target.value)}>{chart.map((a) => <option key={a.code} value={a.code}>{a.code} · {a.name}</option>)}</Select>
            <Input aria-label={`Line ${i + 1} debit`} inputMode="decimal" placeholder="Debit" value={l.debit} onChange={(e) => set(i, 'debit', e.target.value)} />
            <Input aria-label={`Line ${i + 1} credit`} inputMode="decimal" placeholder="Credit" value={l.credit} onChange={(e) => set(i, 'credit', e.target.value)} />
            <Button size="icon" variant="ghost" aria-label="Remove line" disabled={b.lines.length <= 2} onClick={() => setB({ ...b, lines: b.lines.filter((_, j) => j !== i) })}><Trash2 /></Button>
          </div>
        ))}
        <Button variant="outline" size="sm" onClick={() => setB({ ...b, lines: [...b.lines, { account: '1010', debit: '', credit: '' }] })}><Plus />Add line</Button>
      </div>
    </Dialog>
  )
}

function Ledger({ code, setCode, from, to }: { code: string; setCode: (c: string) => void; from: string; to: string }) {
  const f = useFormat()
  const chart = useQuery({ queryKey: ['journals', '0000', '0000'], queryFn: () => api.get<{ chart: LedgerAccount[] }>('/accounts/journals?from=0000&to=0000') })
  const q = useQuery({ queryKey: ['ledger', code, from, to], queryFn: () => api.get<{ account: LedgerAccount; opening: number; closing: number; rows: { id: string; date: string; narration: string; source: string; debit: number; credit: number; balance: number }[] }>(`/accounts/ledger/${code}?from=${from}&to=${to}`) })
  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
        <Select aria-label="Account" className="max-w-sm" value={code} onChange={(e) => setCode(e.target.value)}>{chart.data?.chart.map((a) => <option key={a.code} value={a.code}>{a.code} · {a.name}</option>)}</Select>
        {q.data && <p className="text-sm">Opening <b className="tabular-nums">{f.money(q.data.opening)}</b> · Closing <b className="tabular-nums">{f.money(q.data.closing)}</b></p>}
      </CardHeader>
      <CardContent className="overflow-x-auto">
        {!q.data ? <Skeleton className="h-48" /> : !q.data.rows.length ? <EmptyState title="No entries in this period" /> : (
          <Table><thead><tr><Th>Date</Th><Th>Narration</Th><Th className="text-right">Debit</Th><Th className="text-right">Credit</Th><Th className="text-right">Balance</Th></tr></thead>
            <tbody>{q.data.rows.map((r) => <tr key={r.id}><Td className="whitespace-nowrap">{f.date(r.date)}</Td><Td><span className="line-clamp-1">{r.narration}</span></Td><Td className="text-right tabular-nums">{r.debit ? f.money(r.debit) : ''}</Td><Td className="text-right tabular-nums">{r.credit ? f.money(r.credit) : ''}</Td><Td className="text-right font-medium tabular-nums">{f.money(r.balance)}</Td></tr>)}</tbody></Table>
        )}
      </CardContent>
    </Card>
  )
}

function BankRec() {
  const f = useFormat()
  const qc = useQueryClient()
  const toast = useToast()
  const q = useQuery({ queryKey: ['bank'], queryFn: () => api.get<Bank>('/bank') })
  const [posting, setPosting] = useState<Bank['lines'][number] | null>(null)
  const [importing, setImporting] = useState(false)
  const refresh = () => { void qc.invalidateQueries({ queryKey: ['bank'] }); void qc.invalidateQueries({ queryKey: ['accounts'] }); void qc.invalidateQueries({ queryKey: ['journals'] }) }
  const auto = useMutation({ mutationFn: () => api.post<{ matchedNow: number; unmatchedBank: number }>('/bank/auto-match', {}), onSuccess: (r) => { toast(r.matchedNow ? `Matched ${r.matchedNow} line(s) automatically` : 'Nothing new to match'); refresh() }, onError: (e) => toast(errorMessage(e), 'error') })
  const match = useMutation({ mutationFn: ({ id, journalId }: { id: string; journalId: string | null }) => api.post(`/bank/lines/${id}/match`, { journalId }), onSuccess: refresh, onError: (e) => toast(errorMessage(e), 'error') })
  if (!q.data) return <Skeleton className="h-64" />
  const s = q.data.summary
  const statement = q.data.lines.reduce((a, l) => a + l.amount, 0)
  return (
    <>
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Matched" value={`${s.matched} / ${s.total}`} tone="success" />
        <StatCard label="On statement, not in books" value={s.unmatchedBank} hint={f.money(s.unrecorded)} tone={s.unmatchedBank ? 'warning' : 'success'} />
        <StatCard label="In books, not on statement" value={s.unmatchedBook} hint={`${f.money(s.unpresented)} in transit`} tone={s.unmatchedBook ? 'info' : 'success'} />
        <StatCard label="Book balance (bank)" value={f.money(Math.round(s.bookBalance))} />
      </div>
      <Card className="mb-4 p-4 text-sm">
        <p className="font-semibold">Reconciliation statement</p>
        <dl className="mt-2 grid gap-1 sm:max-w-md">
          {[['Statement movement since ' + f.date(s.statementFrom), statement], ['Add: book entries not yet on statement', s.unpresented], ['Less: statement items not yet in books', -s.unrecorded]].map(([k, v]) => <div key={k as string} className="flex justify-between gap-4"><dt className="text-muted-foreground">{k}</dt><dd className="tabular-nums">{f.money(v as number)}</dd></div>)}
          <div className="flex justify-between gap-4 border-t pt-1 font-semibold"><dt>Book movement for the same period</dt><dd className="tabular-nums">{f.money(statement + s.unpresented - s.unrecorded)}</dd></div>
        </dl>
      </Card>
      <DataTable rows={q.data.lines} rowKey={(r) => r.id} searchPlaceholder="Search statement"
        toolbar={<><Button variant="outline" onClick={() => setImporting(true)}><Upload />Import statement</Button><Button loading={auto.isPending} onClick={() => auto.mutate()}><Wand2 />Auto-match</Button></>}
        tabs={[{ id: 'open', label: 'Unmatched', test: (r) => !r.matchedJournalId }, { id: 'done', label: 'Matched', test: (r) => !!r.matchedJournalId }, { id: 'all', label: 'All', test: () => true }]}
        columns={[
          { key: 'd', header: 'Date', cell: (r) => <span className="whitespace-nowrap">{f.date(r.date)}</span>, value: (r) => r.date },
          { key: 'x', header: 'Statement line', cell: (r) => <div><p className="line-clamp-1">{r.description}</p><p className="font-mono text-xs text-muted-foreground">{r.reference}</p></div>, value: (r) => `${r.description} ${r.reference}` },
          { key: 'a', header: 'Amount', cell: (r) => <span className={cn('tabular-nums', r.amount < 0 ? 'text-danger' : 'text-success')}>{f.money(r.amount)}</span>, value: (r) => r.amount, className: 'text-right' },
          { key: 'm', header: 'Book entry', cell: (r) => r.matchedJournalId ? (
            <div className="flex items-center gap-2"><Badge variant="success">{r.matchedBy === 'AUTO' ? 'auto' : 'manual'}</Badge><span className="line-clamp-1 text-xs">{r.journal}</span><Button size="sm" variant="ghost" onClick={() => match.mutate({ id: r.id, journalId: null })}>Unmatch</Button></div>
          ) : (
            <div className="flex flex-wrap gap-1">
              {r.suggestions.map((sg) => <Button key={sg.id} size="sm" variant="outline" title={sg.narration} onClick={() => match.mutate({ id: r.id, journalId: sg.id })}><Link2 /><span className="max-w-40 truncate">{f.date(sg.date)} · {sg.narration}</span></Button>)}
              <Button size="sm" variant="ghost" onClick={() => setPosting(r)}>Record in books</Button>
            </div>
          ), value: (r) => r.journal ?? '' },
        ]} />
      {posting && <PostDialog line={posting} onClose={() => setPosting(null)} onDone={refresh} />}
      {importing && <ImportDialog onClose={() => setImporting(false)} onDone={refresh} />}
    </>
  )
}

function PostDialog({ line, onClose, onDone }: { line: Bank['lines'][number]; onClose: () => void; onDone: () => void }) {
  const f = useFormat()
  const toast = useToast()
  const guess = /charge|fee|gst on|sms/i.test(line.description) ? '5200' : /interest/i.test(line.description) ? '4100' : line.amount > 0 ? '1100' : '5500'
  const [account, setAccount] = useState(guess)
  const [narration, setNarration] = useState(line.description)
  const opts = [['1100', 'Fees receivable (unidentified fee deposit)'], ['4100', 'Interest & other income'], ['5200', 'Bank charges'], ['5400', 'Electricity & utilities'], ['5500', 'Repairs & maintenance'], ['1010', 'Cash in hand (cash deposit / withdrawal)'], ['2000', 'Accounts payable (vendors)'], ['3000', 'Corpus fund']]
  const save = useMutation({ mutationFn: () => api.post(`/bank/lines/${line.id}/post`, { account, narration }), onSuccess: () => { toast('Recorded and matched'); onDone(); onClose() }, onError: (e) => toast(errorMessage(e), 'error') })
  return (
    <Dialog open onClose={onClose} title="Record in books" description={`${f.date(line.date)} · ${f.money(line.amount)} · ${line.reference}`}
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button loading={save.isPending} onClick={() => save.mutate()}>Post & match</Button></>}>
      <Field label={line.amount > 0 ? 'Credit to' : 'Debit to'}>{(id) => <Select id={id} value={account} onChange={(e) => setAccount(e.target.value)}>{opts.map(([c, n]) => <option key={c} value={c}>{c} · {n}</option>)}</Select>}</Field>
      <Field className="mt-3" label="Narration">{(id) => <Input id={id} value={narration} onChange={(e) => setNarration(e.target.value)} />}</Field>
    </Dialog>
  )
}

function ImportDialog({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const toast = useToast()
  const [csv, setCsv] = useState('')
  const save = useMutation({ mutationFn: () => api.post<{ added: number; skipped: number }>('/bank/import', { csv }), onSuccess: (r) => { toast(`${r.added} line(s) imported${r.skipped ? `, ${r.skipped} duplicate(s) skipped` : ''}`); onDone(); onClose() }, onError: (e) => toast(errorMessage(e), 'error') })
  return (
    <Dialog open wide onClose={onClose} title="Import bank statement" description="CSV from net banking: Date (YYYY-MM-DD), Description, Amount (+ deposit, − withdrawal), Reference. Duplicates are skipped."
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button loading={save.isPending} disabled={!csv.trim()} onClick={() => save.mutate()}>Import</Button></>}>
      <Input type="file" accept=".csv,text/csv" aria-label="Statement file" onChange={async (e) => { const file = e.target.files?.[0]; if (file) setCsv(await file.text()) }} />
      <textarea aria-label="Statement CSV" className="mt-3 h-40 w-full rounded-lg border bg-background p-2 font-mono text-xs" value={csv} placeholder={'2026-11-28,NEFT CR STATE SCHOLARSHIP,12000,NEFT889122\n2026-11-29,ATM CASH WDL,-5000,ATM4471'} onChange={(e) => setCsv(e.target.value)} />
    </Dialog>
  )
}
