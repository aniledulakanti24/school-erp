import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ClipboardCheck, Download, Plus, Search } from 'lucide-react'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/queries'
import { useFormat } from '@/lib/session'
import { cn, isoDate } from '@/lib/utils'
import { ASSET_CATEGORIES, CONDITION_LABEL, type Asset, type AssetCategory, type AssetCondition } from '@/lib/peopleTypes'
import { Button, Card, Dialog, EmptyState, Field, Input, PageHeader, Select, Skeleton, useToast } from '@/components/ui'
import { CountUp, stagger } from '@/components/motion'

type Row = Asset & { bookValue: number }
const CAT_EMOJI: Record<AssetCategory, string> = { Furniture: '🪑', 'IT & electronics': '💻', 'Lab equipment': '🔬', Sports: '⚽', Vehicles: '🚌', 'Library & AV': '📚', Other: '📦' }
const COND_TONE: Record<AssetCondition, string> = { GOOD: 'bg-success/12 text-success', FAIR: 'bg-info/12 text-info', NEEDS_REPAIR: 'bg-warning/15 text-warning', DISPOSED: 'bg-muted text-muted-foreground' }

/** Asset register: every item the school owns, where it is, its condition and its depreciated (book) value. */
export default function AssetsPage() {
  const f = useFormat()
  const q = useQuery({ queryKey: ['assets'], queryFn: () => api.get<{ currency: string; items: Row[] }>('/assets') })
  const [search, setSearch] = useState('')
  const [cat, setCat] = useState<AssetCategory | ''>('')
  const [cond, setCond] = useState<AssetCondition | ''>('')
  const [adding, setAdding] = useState(false)
  const [open, setOpen] = useState<string | null>(null)
  const [yearAgo] = useState(() => isoDate(new Date(Date.now() - 365 * 86400_000)))
  const items = useMemo(() => (q.data?.items ?? []).filter((a) => (!cat || a.category === cat) && (!cond || a.condition === cond) && (!search || `${a.tag} ${a.name} ${a.location} ${a.assignedTo ?? ''}`.toLowerCase().includes(search.toLowerCase()))), [q.data, cat, cond, search])
  if (!q.data) return <><PageHeader title="Asset register" /><Skeleton className="h-96" /></>
  const all = q.data.items.filter((a) => a.condition !== 'DISPOSED')
  const money = (n: number) => f.money(n)
  const cost = all.reduce((s, a) => s + a.cost, 0)
  const book = all.reduce((s, a) => s + a.bookValue, 0)
  const repair = all.filter((a) => a.condition === 'NEEDS_REPAIR').length
  const unaudited = all.filter((a) => !a.lastAudit || a.lastAudit < yearAgo).length
  const byCat = ASSET_CATEGORIES.map((c) => ({ c, n: all.filter((a) => a.category === c).length, v: all.filter((a) => a.category === c).reduce((s, a) => s + a.bookValue, 0) })).filter((x) => x.n)
  const exportCsv = () => {
    const rows = [['Tag', 'Name', 'Category', 'Location', 'Assigned to', 'Condition', 'Purchased', 'Cost', 'Life (yrs)', 'Book value', 'Last audit'], ...items.map((a) => [a.tag, a.name, a.category, a.location, a.assignedTo ?? '', CONDITION_LABEL[a.condition], a.purchasedOn, a.cost, a.lifeYears, a.bookValue, a.lastAudit ?? ''])]
    const blob = new Blob([rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n')], { type: 'text/csv' })
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `asset-register-${isoDate(new Date())}.csv`; a.click(); URL.revokeObjectURL(a.href)
  }
  const current = q.data.items.find((a) => a.id === open)
  return (
    <>
      <PageHeader title="Asset register" crumbs={[{ label: 'Finance' }, { label: 'Asset register' }]} description="Furniture, IT, lab and sports equipment, vehicles — location, condition and depreciated value"
        actions={<><Button variant="outline" onClick={exportCsv}><Download />Export</Button><Button onClick={() => setAdding(true)}><Plus />Add asset</Button></>} />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {([['🏷️', 'Assets in use', <CountUp key="n" value={all.length} />, 'bg-brand-soft', ''], ['💰', 'Book value', money(book), 'bg-success/10', `of ${money(cost)} purchase cost`], ['🛠️', 'Need repair', <CountUp key="r" value={repair} />, 'bg-warning/10', 'NEEDS_REPAIR'], ['📋', 'Not audited in a year', <CountUp key="u" value={unaudited} />, 'bg-muted/70', '']] as const).map(([e, l, v, cls, hint], i) => (
          <button key={l} onClick={() => hint === 'NEEDS_REPAIR' && setCond(cond === 'NEEDS_REPAIR' ? '' : 'NEEDS_REPAIR')} className={cn('anim-rise flex items-center gap-3 rounded-2xl p-3 text-start', cls, hint === 'NEEDS_REPAIR' && 'cursor-pointer hover:ring-2 hover:ring-warning/30', cond === 'NEEDS_REPAIR' && hint === 'NEEDS_REPAIR' && 'ring-2 ring-warning/50')} style={stagger(i)}>
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-card text-lg shadow-sm">{e}</span>
            <div className="min-w-0"><p className="truncate text-xl font-semibold tabular-nums">{v}</p><p className="truncate text-xs text-muted-foreground">{l}{hint && hint !== 'NEEDS_REPAIR' ? ` · ${hint}` : ''}</p></div>
          </button>
        ))}
      </div>
      <div className="-mx-1 mb-4 flex gap-2 overflow-x-auto px-1 pb-1">
        <button onClick={() => setCat('')} className={cn('shrink-0 cursor-pointer rounded-full px-3 py-1.5 text-[13px] font-medium', !cat ? 'bg-brand text-white' : 'bg-card ring-1 ring-border hover:bg-muted')}>All</button>
        {byCat.map(({ c, n }) => <button key={c} onClick={() => setCat(cat === c ? '' : c)} className={cn('shrink-0 cursor-pointer rounded-full px-3 py-1.5 text-[13px] font-medium', cat === c ? 'bg-brand text-white' : 'bg-card ring-1 ring-border hover:bg-muted')}>{CAT_EMOJI[c]} {c} <span className="opacity-70">{n}</span></button>)}
      </div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="relative"><Search className="absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input aria-label="Search assets" placeholder="Tag, item, room, person…" className="w-64 ps-8" value={search} onChange={(e) => setSearch(e.target.value)} /></div>
        <Select aria-label="Condition" className="w-auto" value={cond} onChange={(e) => setCond(e.target.value as AssetCondition | '')}><option value="">Any condition</option>{(Object.keys(CONDITION_LABEL) as AssetCondition[]).map((c) => <option key={c} value={c}>{CONDITION_LABEL[c]}</option>)}</Select>
        <span className="ms-auto text-xs text-muted-foreground">{items.length} shown · straight-line depreciation</span>
      </div>
      <Card className="overflow-x-auto">
        <table className="w-full min-w-[760px] text-sm">
          <thead><tr className="border-b border-border text-start text-xs text-muted-foreground">{['Item', 'Location', 'Condition', 'Purchased', 'Cost', 'Book value', ''].map((h, i) => <th key={i} className={cn('px-4 py-2.5 font-medium', i >= 4 ? 'text-end' : 'text-start')}>{h}</th>)}</tr></thead>
          <tbody>{items.map((a, i) => {
            const pct = a.cost ? Math.round((a.bookValue / a.cost) * 100) : 0
            return (
              <tr key={a.id} onClick={() => setOpen(a.id)} className="anim-rise cursor-pointer border-b border-border/60 last:border-0 hover:bg-muted/30" style={stagger(Math.min(i, 12))}>
                <td className="px-4 py-2.5"><div className="flex items-center gap-2.5"><span className="grid size-8 shrink-0 place-items-center rounded-lg bg-muted/70">{CAT_EMOJI[a.category]}</span><div><p className="font-medium">{a.name}</p><p className="text-xs text-muted-foreground">{a.tag}{a.assignedTo ? ` · ${a.assignedTo}` : ''}</p></div></div></td>
                <td className="px-4 text-[13px]">{a.location}</td>
                <td className="px-4"><span className={cn('rounded-full px-2 py-0.5 text-[11px] font-semibold', COND_TONE[a.condition])}>{CONDITION_LABEL[a.condition]}</span></td>
                <td className="px-4 text-[13px] text-muted-foreground">{f.date(a.purchasedOn, { month: 'short', year: 'numeric' })}</td>
                <td className="px-4 text-end tabular-nums">{money(a.cost)}</td>
                <td className="px-4 text-end"><p className="tabular-nums font-medium">{money(a.bookValue)}</p><div className="ms-auto mt-1 h-1 w-20 overflow-hidden rounded-full bg-muted"><div className={cn('h-full rounded-full', pct > 50 ? 'bg-success' : pct > 20 ? 'bg-warning' : 'bg-danger')} style={{ width: `${pct}%` }} /></div></td>
                <td className="px-4 text-end text-xs text-muted-foreground">{a.lastAudit ? `Checked ${f.date(a.lastAudit, { day: 'numeric', month: 'short' })}` : 'Never audited'}</td>
              </tr>
            )
          })}</tbody>
        </table>
        {!items.length && <EmptyState title="No assets match" />}
      </Card>
      {adding && <AddDialog onClose={() => setAdding(false)} />}
      {current && <AssetDialog a={current} money={money} onClose={() => setOpen(null)} />}
    </>
  )
}

function AddDialog({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient()
  const toast = useToast()
  const [b, setB] = useState(() => ({ name: '', category: 'Furniture' as AssetCategory, location: '', quantity: 1, cost: 0, lifeYears: 5, purchasedOn: isoDate(new Date()), vendor: '', assignedTo: '' }))
  const save = useMutation({ mutationFn: () => api.post<{ created: number }>('/assets', b), onSuccess: (r) => { toast(`${r.created} asset${r.created > 1 ? 's' : ''} tagged and added`); void qc.invalidateQueries({ queryKey: ['assets'] }); onClose() }, onError: (e) => toast(errorMessage(e), 'error') })
  return (
    <Dialog open onClose={onClose} title="Add asset" description="Each unit gets its own tag number" footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button loading={save.isPending} onClick={() => save.mutate()}>Add</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Item" className="sm:col-span-2">{(id) => <Input id={id} placeholder="e.g. Student desk-bench" value={b.name} onChange={(e) => setB({ ...b, name: e.target.value })} />}</Field>
        <Field label="Category">{(id) => <Select id={id} value={b.category} onChange={(e) => setB({ ...b, category: e.target.value as AssetCategory })}>{ASSET_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</Select>}</Field>
        <Field label="Location">{(id) => <Input id={id} placeholder="e.g. Grade 6-B" value={b.location} onChange={(e) => setB({ ...b, location: e.target.value })} />}</Field>
        <Field label="Quantity">{(id) => <Input id={id} type="number" min={1} value={b.quantity} onChange={(e) => setB({ ...b, quantity: Number(e.target.value) })} />}</Field>
        <Field label="Cost per unit">{(id) => <Input id={id} type="number" min={0} value={b.cost} onChange={(e) => setB({ ...b, cost: Number(e.target.value) })} />}</Field>
        <Field label="Purchased on">{(id) => <Input id={id} type="date" value={b.purchasedOn} onChange={(e) => setB({ ...b, purchasedOn: e.target.value })} />}</Field>
        <Field label="Useful life (years)" hint="Used for depreciation">{(id) => <Input id={id} type="number" min={1} value={b.lifeYears} onChange={(e) => setB({ ...b, lifeYears: Number(e.target.value) })} />}</Field>
        <Field label="Vendor">{(id) => <Input id={id} value={b.vendor} onChange={(e) => setB({ ...b, vendor: e.target.value })} />}</Field>
        <Field label="Assigned to (optional)">{(id) => <Input id={id} value={b.assignedTo} onChange={(e) => setB({ ...b, assignedTo: e.target.value })} />}</Field>
      </div>
    </Dialog>
  )
}

function AssetDialog({ a, money, onClose }: { a: Row; money: (n: number) => string; onClose: () => void }) {
  const f = useFormat()
  const qc = useQueryClient()
  const toast = useToast()
  const [b, setB] = useState({ location: a.location, condition: a.condition, assignedTo: a.assignedTo ?? '', notes: a.notes ?? '' })
  const save = useMutation({ mutationFn: (audit: boolean) => api.put(`/assets/${a.id}`, { ...b, audit }), onSuccess: (_r, audit) => { toast(audit ? 'Marked as physically verified' : 'Asset updated'); void qc.invalidateQueries({ queryKey: ['assets'] }); onClose() }, onError: (e) => toast(errorMessage(e), 'error') })
  const [age] = useState(() => Math.max(0, (Date.now() - Date.parse(a.purchasedOn)) / (365.25 * 86400_000)))
  return (
    <Dialog open onClose={onClose} title={`${CAT_EMOJI[a.category]} ${a.name}`} description={`${a.tag} · ${a.category}${a.vendor ? ` · ${a.vendor}` : ''}`}
      footer={<><Button variant="outline" loading={save.isPending && save.variables === true} onClick={() => save.mutate(true)}><ClipboardCheck />Verified today</Button><Button loading={save.isPending && save.variables === false} onClick={() => save.mutate(false)}>Save</Button></>}>
      <div className="mb-4 grid grid-cols-3 gap-2 text-center">
        {[['Cost', money(a.cost)], ['Book value', money(a.bookValue)], ['Age', `${age.toFixed(1)} / ${a.lifeYears} yrs`]].map(([l, v]) => <div key={l} className="rounded-xl bg-muted/50 p-2.5"><p className="text-sm font-semibold tabular-nums">{v}</p><p className="text-[11px] text-muted-foreground">{l}</p></div>)}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Location">{(id) => <Input id={id} value={b.location} onChange={(e) => setB({ ...b, location: e.target.value })} />}</Field>
        <Field label="Condition">{(id) => <Select id={id} value={b.condition} onChange={(e) => setB({ ...b, condition: e.target.value as AssetCondition })}>{(Object.keys(CONDITION_LABEL) as AssetCondition[]).map((c) => <option key={c} value={c}>{CONDITION_LABEL[c]}</option>)}</Select>}</Field>
        <Field label="Assigned to">{(id) => <Input id={id} value={b.assignedTo} onChange={(e) => setB({ ...b, assignedTo: e.target.value })} />}</Field>
        <Field label="Last verified">{(id) => <Input id={id} disabled value={a.lastAudit ? f.date(a.lastAudit, { day: 'numeric', month: 'short', year: 'numeric' }) : 'Never'} />}</Field>
      </div>
      <Field label="Notes" className="mt-3">{(id) => <Input id={id} placeholder="Repair history, warranty, serial number…" value={b.notes} onChange={(e) => setB({ ...b, notes: e.target.value })} />}</Field>
    </Dialog>
  )
}
