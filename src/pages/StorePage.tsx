import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { PackageMinus, Plus, ShoppingCart, Trash2 } from 'lucide-react'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/queries'
import { useFormat } from '@/lib/session'
import { cn } from '@/lib/utils'
import type { PurchaseOrder, StockItem, StockMove, Vendor } from '@/types'
import { DataTable } from '@/components/DataTable'
import { Badge, Button, Card, Dialog, Field, Input, PageHeader, Select, Skeleton, StatCard, Table, Tabs, Td, Th, useToast } from '@/components/ui'

type Item = StockItem & { qty: number; value: number; low: boolean; onOrder: number }
type Order = PurchaseOrder & { vendor?: string; base: number; gst: number; total: number; lineItems: { itemId: string; qty: number; rate: number; name?: string }[] }
type Store = { items: Item[]; vendors: Vendor[]; orders: Order[]; moves: (StockMove & { item?: string })[]; stats: { value: number; low: number; openOrders: number; payable: number } }
const PO_TONE = { DRAFT: 'outline', APPROVED: 'info', RECEIVED: 'warning', PAID: 'success', CANCELLED: 'danger' } as const
const NEXT: Partial<Record<PurchaseOrder['status'], { action: string; label: string }>> = { DRAFT: { action: 'approve', label: 'Approve' }, APPROVED: { action: 'receive', label: 'Goods received' }, RECEIVED: { action: 'pay', label: 'Mark paid' } }

/** Store & purchasing: stock register, issues to departments, purchase orders with maker–checker approval. Posts to the books. */
export default function StorePage() {
  const f = useFormat()
  const q = useQuery({ queryKey: ['store'], queryFn: () => api.get<Store>('/store') })
  const [tab, setTab] = useState<'stock' | 'orders' | 'moves' | 'vendors'>('stock')
  const [issue, setIssue] = useState<Item | null>(null)
  const [ordering, setOrdering] = useState<Item[] | null>(null)
  const [adding, setAdding] = useState(false)
  const [po, setPo] = useState<Order | null>(null)
  if (!q.data) return <Skeleton className="h-64" />
  const d = q.data
  return (
    <>
      <PageHeader title="Store & purchasing" crumbs={[{ label: 'Operations' }, { label: 'Store' }]} description="Stationery, lab, sports and housekeeping stock — issues are charged to departments and every receipt and payment posts to the accounts"
        actions={<><Button variant="outline" onClick={() => setAdding(true)}><Plus />Item</Button><Button onClick={() => setOrdering(d.items.filter((i) => i.low && !i.onOrder))}><ShoppingCart />Purchase order</Button></>} />
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Stock value" value={f.money(d.stats.value)} tone="brand" />
        <StatCard label="Below reorder level" value={d.stats.low} tone={d.stats.low ? 'danger' : 'success'} />
        <StatCard label="Open purchase orders" value={d.stats.openOrders} tone="info" />
        <StatCard label="Owed to vendors" value={f.money(d.stats.payable)} tone="warning" />
      </div>
      {d.items.some((i) => i.low && !i.onOrder) && (
        <Card className="mb-4 flex flex-wrap items-center gap-3 border-warning/40 bg-warning/5 p-3 text-sm">
          <span className="flex-1"><b>{d.items.filter((i) => i.low && !i.onOrder).length} item(s)</b> are at or below reorder level with nothing on order: {d.items.filter((i) => i.low && !i.onOrder).map((i) => i.name).join(', ')}</span>
          <Button size="sm" onClick={() => setOrdering(d.items.filter((i) => i.low && !i.onOrder))}>Raise order for these</Button>
        </Card>
      )}
      <Tabs className="mb-4" value={tab} onChange={setTab} items={[{ value: 'stock', label: 'Stock' }, { value: 'orders', label: `Purchase orders (${d.orders.length})` }, { value: 'moves', label: 'Movements' }, { value: 'vendors', label: 'Vendors' }]} />
      {tab === 'stock' && (
        <DataTable rows={d.items} rowKey={(r) => r.id} exportName="stock" searchPlaceholder="Search items"
          tabs={[{ id: 'all', label: 'All', test: () => true }, { id: 'low', label: 'Low stock', test: (r) => r.low }, ...[...new Set(d.items.map((i) => i.category))].map((c) => ({ id: c, label: c, test: (r: Item) => r.category === c }))]}
          columns={[
            { key: 'n', header: 'Item', cell: (r) => <div><p className="font-medium">{r.name}</p><p className="text-xs text-muted-foreground">{r.category}</p></div>, value: (r) => r.name },
            { key: 'q', header: 'In stock', cell: (r) => <span className={cn('tabular-nums', r.low && 'font-semibold text-danger')}>{r.qty} {r.unit}</span>, value: (r) => r.qty },
            { key: 'r', header: 'Reorder at', cell: (r) => r.reorderLevel, value: (r) => r.reorderLevel, hideBelow: 'md' },
            { key: 'o', header: 'On order', cell: (r) => r.onOrder || '—', value: (r) => r.onOrder, hideBelow: 'md' },
            { key: 'v', header: 'Value', cell: (r) => <span className="tabular-nums">{f.money(r.value)}</span>, value: (r) => r.value, hideBelow: 'sm' },
            { key: 'a', header: '', cell: (r) => <Button size="sm" variant="outline" disabled={!r.qty} onClick={(e) => { e.stopPropagation(); setIssue(r) }}><PackageMinus />Issue</Button> },
          ]} />
      )}
      {tab === 'orders' && (
        <DataTable rows={d.orders} rowKey={(r) => r.id} exportName="purchase-orders" searchPlaceholder="Search orders" onRowClick={setPo}
          tabs={[{ id: 'open', label: 'Open', test: (r) => r.status !== 'PAID' && r.status !== 'CANCELLED' }, { id: 'all', label: 'All', test: () => true }]}
          columns={[
            { key: 'n', header: 'Order', cell: (r) => <span className="font-mono text-xs">{r.number}</span>, value: (r) => r.number },
            { key: 'v', header: 'Vendor', cell: (r) => r.vendor, value: (r) => r.vendor },
            { key: 'd', header: 'Date', cell: (r) => f.date(r.date), value: (r) => r.date, hideBelow: 'md' },
            { key: 't', header: 'Total', cell: (r) => <span className="tabular-nums">{f.money(r.total)}</span>, value: (r) => r.total },
            { key: 's', header: 'Status', cell: (r) => <Badge variant={PO_TONE[r.status]}>{r.status.toLowerCase()}</Badge>, value: (r) => r.status },
          ]} />
      )}
      {tab === 'moves' && (
        <DataTable rows={d.moves} rowKey={(r) => r.id} exportName="stock-movements" searchPlaceholder="Search movements"
          columns={[
            { key: 'd', header: 'Date', cell: (r) => f.date(r.date), value: (r) => r.date },
            { key: 'i', header: 'Item', cell: (r) => r.item, value: (r) => r.item },
            { key: 'q', header: 'Qty', cell: (r) => <span className={cn('tabular-nums', r.qty < 0 ? 'text-danger' : 'text-success')}>{r.qty > 0 ? '+' : ''}{r.qty}</span>, value: (r) => r.qty },
            { key: 't', header: 'Type', cell: (r) => <Badge variant="outline">{r.type.toLowerCase()}</Badge>, value: (r) => r.type, hideBelow: 'sm' },
            { key: 'x', header: 'To / ref', cell: (r) => <span className="text-xs">{r.department ?? r.ref}</span>, value: (r) => r.department ?? r.ref, hideBelow: 'md' },
            { key: 'b', header: 'By', cell: (r) => r.by, value: (r) => r.by, hideBelow: 'lg' },
          ]} />
      )}
      {tab === 'vendors' && (
        <DataTable rows={d.vendors} rowKey={(r) => r.id} exportName="vendors"
          columns={[
            { key: 'n', header: 'Vendor', cell: (r) => r.name, value: (r) => r.name },
            { key: 'g', header: 'GSTIN / TRN', cell: (r) => <span className="font-mono text-xs">{r.gstin ?? '—'}</span>, value: (r) => r.gstin },
            { key: 'c', header: 'City', cell: (r) => r.city, value: (r) => r.city, hideBelow: 'sm' },
            { key: 'p', header: 'Phone', cell: (r) => r.phone, value: (r) => r.phone, hideBelow: 'md' },
            { key: 'o', header: 'Orders', cell: (r) => d.orders.filter((o) => o.vendorId === r.id).length, value: (r) => d.orders.filter((o) => o.vendorId === r.id).length },
          ]} />
      )}
      {issue && <IssueDialog item={issue} onClose={() => setIssue(null)} />}
      {ordering && <PoDialog store={d} preset={ordering} onClose={() => setOrdering(null)} />}
      {adding && <ItemDialog onClose={() => setAdding(false)} />}
      {po && <PoView po={po} onClose={() => setPo(null)} />}
    </>
  )
}

function useRefresh() {
  const qc = useQueryClient()
  return () => { void qc.invalidateQueries({ queryKey: ['store'] }); void qc.invalidateQueries({ queryKey: ['accounts'] }); void qc.invalidateQueries({ queryKey: ['journals'] }) }
}

function IssueDialog({ item, onClose }: { item: Item; onClose: () => void }) {
  const toast = useToast()
  const refresh = useRefresh()
  const [b, setB] = useState({ qty: '1', department: '' })
  const save = useMutation({ mutationFn: () => api.post<{ left: number; low: boolean }>('/store/issue', { itemId: item.id, qty: Number(b.qty), department: b.department }), onSuccess: (r) => { toast(`Issued. ${r.left} ${item.unit} left${r.low ? ' — below reorder level' : ''}`, r.low ? 'error' : undefined); refresh(); onClose() }, onError: (e) => toast(errorMessage(e), 'error') })
  return (
    <Dialog open onClose={onClose} title={`Issue ${item.name}`} description={`${item.qty} ${item.unit} in stock`} footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button loading={save.isPending} onClick={() => save.mutate()}>Issue</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={`Quantity (${item.unit})`}>{(id) => <Input id={id} type="number" min={1} max={item.qty} value={b.qty} onChange={(e) => setB({ ...b, qty: e.target.value })} />}</Field>
        <Field label="Department / class">{(id) => <Input id={id} list="depts" value={b.department} placeholder="e.g. Science lab" onChange={(e) => setB({ ...b, department: e.target.value })} />}</Field>
      </div>
      <datalist id="depts">{['Science lab', 'Computer lab', 'Sports', 'Library', 'Admin office', 'Housekeeping', 'Art room', 'Primary block'].map((x) => <option key={x} value={x} />)}</datalist>
    </Dialog>
  )
}

function ItemDialog({ onClose }: { onClose: () => void }) {
  const toast = useToast()
  const refresh = useRefresh()
  const [b, setB] = useState({ name: '', category: 'Stationery', unit: 'pcs', reorderLevel: '10', unitCost: '' })
  const save = useMutation({ mutationFn: () => api.post('/store/items', { ...b, reorderLevel: Number(b.reorderLevel), unitCost: Number(b.unitCost) }), onSuccess: () => { toast('Item added'); refresh(); onClose() }, onError: (e) => toast(errorMessage(e), 'error') })
  return (
    <Dialog open onClose={onClose} title="New stock item" footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button loading={save.isPending} onClick={() => save.mutate()}>Add</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field className="sm:col-span-2" label="Name">{(id) => <Input id={id} value={b.name} onChange={(e) => setB({ ...b, name: e.target.value })} />}</Field>
        <Field label="Category">{(id) => <Select id={id} value={b.category} onChange={(e) => setB({ ...b, category: e.target.value })}>{['Stationery', 'Lab', 'Sports', 'Housekeeping', 'IT', 'General'].map((c) => <option key={c}>{c}</option>)}</Select>}</Field>
        <Field label="Unit">{(id) => <Input id={id} value={b.unit} onChange={(e) => setB({ ...b, unit: e.target.value })} />}</Field>
        <Field label="Reorder level">{(id) => <Input id={id} type="number" min={0} value={b.reorderLevel} onChange={(e) => setB({ ...b, reorderLevel: e.target.value })} />}</Field>
        <Field label="Unit cost">{(id) => <Input id={id} inputMode="decimal" value={b.unitCost} onChange={(e) => setB({ ...b, unitCost: e.target.value })} />}</Field>
      </div>
    </Dialog>
  )
}

function PoDialog({ store, preset, onClose }: { store: Store; preset: Item[]; onClose: () => void }) {
  const f = useFormat()
  const toast = useToast()
  const refresh = useRefresh()
  const [vendorId, setVendor] = useState(store.vendors[0]?.id ?? '')
  const [gst, setGst] = useState('18')
  const first = store.items[0]
  const [lines, setLines] = useState(preset.length ? preset.map((i) => ({ itemId: i.id, qty: String(Math.max(i.reorderLevel * 2 - i.qty, 1)), rate: String(i.unitCost) })) : first ? [{ itemId: first.id, qty: '10', rate: String(first.unitCost) }] : [])
  const base = lines.reduce((a, l) => a + (Number(l.qty) || 0) * (Number(l.rate) || 0), 0)
  const save = useMutation({ mutationFn: () => api.post('/store/po', { vendorId, gstPct: Number(gst), lines: lines.map((l) => ({ itemId: l.itemId, qty: Number(l.qty), rate: Number(l.rate) })) }), onSuccess: () => { toast('Purchase order drafted — it now needs approval'); refresh(); onClose() }, onError: (e) => toast(errorMessage(e), 'error') })
  return (
    <Dialog open wide onClose={onClose} title="New purchase order"
      footer={<><span className="mr-auto text-sm tabular-nums">{f.money(base)} + GST {f.money((base * Number(gst || 0)) / 100)} = <b>{f.money(base * (1 + Number(gst || 0) / 100))}</b></span><Button variant="outline" onClick={onClose}>Cancel</Button><Button loading={save.isPending} disabled={!lines.length} onClick={() => save.mutate()}>Save draft</Button></>}>
      <div className="grid gap-3 sm:grid-cols-[1fr_8rem]">
        <Field label="Vendor">{(id) => <Select id={id} value={vendorId} onChange={(e) => setVendor(e.target.value)}>{store.vendors.map((v) => <option key={v.id} value={v.id}>{v.name} · {v.city}</option>)}</Select>}</Field>
        <Field label="GST / VAT %">{(id) => <Select id={id} value={gst} onChange={(e) => setGst(e.target.value)}>{['0', '5', '12', '18', '28'].map((g) => <option key={g}>{g}</option>)}</Select>}</Field>
      </div>
      <div className="mt-3 space-y-2">
        {lines.map((l, i) => (
          <div key={i} className="grid grid-cols-[1fr_5rem_6rem_auto] items-center gap-2">
            <Select aria-label="Item" value={l.itemId} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, itemId: e.target.value, rate: String(store.items.find((it) => it.id === e.target.value)?.unitCost ?? x.rate) } : x)))}>{store.items.map((it) => <option key={it.id} value={it.id}>{it.name}</option>)}</Select>
            <Input aria-label="Quantity" type="number" min={1} value={l.qty} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, qty: e.target.value } : x)))} />
            <Input aria-label="Rate" inputMode="decimal" value={l.rate} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, rate: e.target.value } : x)))} />
            <Button size="icon" variant="ghost" aria-label="Remove" onClick={() => setLines(lines.filter((_, j) => j !== i))}><Trash2 /></Button>
          </div>
        ))}
        {first && <Button variant="outline" size="sm" onClick={() => setLines([...lines, { itemId: first.id, qty: '10', rate: String(first.unitCost) }])}><Plus />Add item</Button>}
      </div>
    </Dialog>
  )
}

function PoView({ po, onClose }: { po: Order; onClose: () => void }) {
  const f = useFormat()
  const toast = useToast()
  const refresh = useRefresh()
  const act = useMutation({ mutationFn: (action: string) => api.patch(`/store/po/${po.id}`, { action }), onSuccess: (_r, a) => { toast(a === 'receive' ? 'Stock received and posted to the books' : a === 'pay' ? 'Payment recorded — it will appear on the bank statement for reconciliation' : `Order ${a === 'cancel' ? 'cancelled' : 'approved'}`); refresh(); onClose() }, onError: (e) => toast(errorMessage(e), 'error') })
  const next = NEXT[po.status]
  return (
    <Dialog open wide onClose={onClose} title={po.number} description={`${po.vendor} · ${f.date(po.date)} · raised by ${po.by}${po.approvedBy ? ` · approved by ${po.approvedBy}` : ''}`}
      footer={<>{(po.status === 'DRAFT' || po.status === 'APPROVED') && <Button variant="ghost" className="mr-auto text-danger" onClick={() => act.mutate('cancel')}>Cancel order</Button>}<Button variant="outline" onClick={onClose}>Close</Button>{next && <Button loading={act.isPending} onClick={() => act.mutate(next.action)}>{next.label}</Button>}</>}>
      <Badge variant={PO_TONE[po.status]}>{po.status.toLowerCase()}</Badge>
      <div className="mt-3 overflow-x-auto"><Table><thead><tr><Th>Item</Th><Th className="text-right">Qty</Th><Th className="text-right">Rate</Th><Th className="text-right">Amount</Th></tr></thead>
        <tbody>{po.lineItems.map((l, i) => <tr key={i}><Td>{l.name}</Td><Td className="text-right">{l.qty}</Td><Td className="text-right tabular-nums">{f.money(l.rate)}</Td><Td className="text-right tabular-nums">{f.money(l.qty * l.rate)}</Td></tr>)}
          <tr className="border-t"><Td colSpan={3} className="text-right">GST {po.gstPct}%</Td><Td className="text-right tabular-nums">{f.money(po.gst)}</Td></tr>
          <tr className="font-semibold"><Td colSpan={3} className="text-right">Total</Td><Td className="text-right tabular-nums">{f.money(po.total)}</Td></tr></tbody></Table></div>
      {po.status === 'DRAFT' && po.total > 2500 && <p className="mt-3 text-xs text-muted-foreground">Orders above the limit need a different person to approve than the one who raised them (maker–checker).</p>}
    </Dialog>
  )
}
