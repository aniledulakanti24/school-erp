import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Minus, Package, Plus, ShoppingBag } from 'lucide-react'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/queries'
import { useFormat, useMe } from '@/lib/session'
import { cn } from '@/lib/utils'
import type { ShopItem, ShopOrder } from '@/types'
import { DataTable } from '@/components/DataTable'
import { Badge, Button, Card, Dialog, EmptyState, Field, Input, PageHeader, Select, Skeleton, StatCard, Tabs, useToast } from '@/components/ui'
import { ChildSwitcher } from '@/components/ChildSwitcher'

type Order = ShopOrder & { child: string; section: string; total: number; paid: boolean; invoiceNumber?: string; lineItems: (ShopOrder['lines'][number] & { name?: string })[] }
type View = { items: ShopItem[]; orders: Order[]; kids?: { id: string; name: string; grade?: string }[]; lowStock?: { itemId: string; name: string; size: string; qty: number }[] }
const TONE = { PLACED: 'info', READY: 'warning', COLLECTED: 'success', CANCELLED: 'outline' } as const
const CATS = { all: 'All', UNIFORM: 'Uniform', BOOKS: 'Books', KIT: 'Kits', OTHER: 'Other' }

/** School shop for parents: uniforms, book kits and supplies. Orders become invoices paid with other fees, then are collected at school. */
export default function ShopPage() {
  const { user } = useMe()
  const q = useQuery({ queryKey: ['shop'], queryFn: () => api.get<View>('/shop') })
  if (!q.data) return <Skeleton className="h-96" />
  return user.role === 'GUARDIAN' ? <Parent v={q.data} /> : <Admin v={q.data} />
}

function Parent({ v }: { v: View }) {
  const f = useFormat()
  const qc = useQueryClient()
  const toast = useToast()
  const [kid, setKid] = useState(v.kids?.[0]?.id ?? '')
  const [cat, setCat] = useState<keyof typeof CATS>('all')
  const [size, setSize] = useState<Record<string, string>>({})
  const [cart, setCart] = useState<Record<string, number>>({}) // key itemId|size
  const grade = v.kids?.find((k) => k.id === kid)?.grade
  const items = v.items.filter((i) => (cat === 'all' || i.category === cat) && (!i.grades || !grade || i.grades.includes(grade)))
  const lines = Object.entries(cart).filter(([, n]) => n > 0).map(([k, qty]) => { const [itemId, sz] = k.split('|'); return { itemId, size: sz === '-' ? undefined : sz, qty, item: v.items.find((i) => i.id === itemId)! } })
  const total = lines.reduce((a, l) => a + l.qty * l.item.price, 0)
  const order = useMutation({ mutationFn: () => api.post<Order>('/shop/orders', { learnerId: kid, lines }), onSuccess: (o) => { toast(`Order ${o.number} placed — invoice ${o.invoiceNumber} is on your Fees page`); setCart({}); void qc.invalidateQueries({ queryKey: ['shop'] }); void qc.invalidateQueries({ queryKey: ['invoices'] }) }, onError: (e) => toast(errorMessage(e), 'error') })
  const cancel = useMutation({ mutationFn: (id: string) => api.patch(`/shop/orders/${id}`, { action: 'cancel' }), onSuccess: () => { toast('Order cancelled'); void qc.invalidateQueries({ queryKey: ['shop'] }) }, onError: (e) => toast(errorMessage(e), 'error') })
  const add = (it: ShopItem, d: number) => { const sz = it.sizes ? size[it.id] : '-'; if (!sz) { toast('Choose a size first', 'error'); return } const k = `${it.id}|${sz}`; setCart({ ...cart, [k]: Math.max(0, Math.min(it.stock[sz] ?? 0, (cart[k] ?? 0) + d)) }) }
  return (
    <>
      <PageHeader title="School shop" crumbs={[{ label: 'Payments' }, { label: 'School shop' }]} description="Uniforms, book kits and supplies — pay with your fees and collect at school" />
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <ChildSwitcher className="w-full" kids={(v.kids ?? []).map((k) => ({ id: k.id, name: k.name, section: k.grade }))} value={kid} onChange={setKid} />
        <Tabs value={cat} onChange={setCat} items={Object.entries(CATS).map(([value, label]) => ({ value: value as keyof typeof CATS, label }))} />
      </div>
      <div className="grid gap-4 lg:grid-cols-[1fr_20rem]">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{items.map((it) => { const sz = it.sizes ? size[it.id] : '-'; const inCart = sz ? cart[`${it.id}|${sz}`] ?? 0 : 0; const left = sz ? it.stock[sz] : undefined; return (
          <Card key={it.id} className="flex flex-col p-4">
            <p className="font-medium">{it.name}</p><p className="text-lg font-semibold">{f.money(it.price)}</p>
            {it.sizes && <Select className="mt-2" aria-label={`${it.name} size`} value={size[it.id] ?? ''} onChange={(e) => setSize({ ...size, [it.id]: e.target.value })}><option value="">Size…</option>{it.sizes.map((s) => <option key={s} value={s} disabled={!it.stock[s]}>{s}{!it.stock[s] ? ' — out of stock' : it.stock[s] <= 2 ? ` — ${it.stock[s]} left` : ''}</option>)}</Select>}
            <div className="mt-auto flex items-center gap-2 pt-3">
              {inCart ? <><Button size="icon" variant="outline" aria-label="Fewer" onClick={() => add(it, -1)}><Minus /></Button><span className="w-6 text-center tabular-nums">{inCart}</span><Button size="icon" variant="outline" aria-label="More" disabled={left !== undefined && inCart >= left} onClick={() => add(it, 1)}><Plus /></Button></>
                : <Button size="sm" variant="outline" disabled={left === 0} onClick={() => add(it, 1)}><Plus />Add</Button>}
            </div>
          </Card>) })}
        </div>
        <div className="space-y-4">
          <Card className="h-fit p-4 lg:sticky lg:top-4">
            <p className="flex items-center gap-2 font-semibold"><ShoppingBag className="size-4" />Cart</p>
            {!lines.length ? <p className="mt-2 text-sm text-muted-foreground">Nothing yet.</p> : <ul className="mt-2 space-y-1 text-sm">{lines.map((l) => <li key={l.itemId + l.size} className="flex justify-between gap-2"><span>{l.item.name}{l.size && ` (${l.size})`} × {l.qty}</span><span className="tabular-nums">{f.money(l.qty * l.item.price)}</span></li>)}</ul>}
            <p className="mt-3 flex justify-between border-t pt-2 font-semibold"><span>Total</span><span className="tabular-nums">{f.money(total)}</span></p>
            <Button className="mt-3 w-full" disabled={!lines.length} loading={order.isPending} onClick={() => order.mutate()}>Place order</Button>
            <p className="mt-2 text-xs text-muted-foreground">An invoice is added to your fee account. Collect from the school office once it’s paid and packed.</p>
          </Card>
          {v.orders.length > 0 && <Card className="p-4"><p className="mb-2 font-semibold">Your orders</p><ul className="space-y-2 text-sm">{v.orders.map((o) => (
            <li key={o.id} className="rounded-lg border p-2"><div className="flex items-center justify-between gap-2"><span className="font-mono text-xs">{o.number}</span><Badge variant={TONE[o.status]}>{o.status === 'READY' ? 'ready to collect' : o.status.toLowerCase()}</Badge></div>
              <p className="text-xs text-muted-foreground">{o.child} · {f.money(o.total)} · {o.paid ? 'paid' : <Link to="/fees" className="text-brand underline">pay now</Link>}</p>
              {o.status === 'PLACED' && !o.paid && <button className="mt-1 text-xs text-danger underline" onClick={() => cancel.mutate(o.id)}>Cancel order</button>}</li>))}</ul></Card>}
        </div>
      </div>
    </>
  )
}

function Admin({ v }: { v: View }) {
  const f = useFormat()
  const qc = useQueryClient()
  const toast = useToast()
  const [restock, setRestock] = useState<{ itemId: string; name: string; size: string } | null>(null)
  const act = useMutation({ mutationFn: (b: { id: string; action: string }) => api.patch(`/shop/orders/${b.id}`, { action: b.action }), onSuccess: () => { toast('Updated'); void qc.invalidateQueries({ queryKey: ['shop'] }) }, onError: (e) => toast(errorMessage(e), 'error') })
  return (
    <>
      <PageHeader title="School shop" crumbs={[{ label: 'Operations' }, { label: 'School shop' }]} description="Parent orders for uniforms, book kits and supplies — paid through fees, packed and collected at the office" />
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="To pack" value={v.orders.filter((o) => o.status === 'PLACED').length} tone="info" />
        <StatCard label="Ready to collect" value={v.orders.filter((o) => o.status === 'READY').length} tone="warning" />
        <StatCard label="Sales (collected)" value={f.money(v.orders.filter((o) => o.status === 'COLLECTED').reduce((a, o) => a + o.total, 0))} tone="success" />
        <StatCard label="Sizes running out" value={v.lowStock?.length ?? 0} tone={v.lowStock?.length ? 'danger' : 'success'} />
      </div>
      {!!v.lowStock?.length && <Card className="mb-4 p-3 text-sm"><p className="mb-2 font-medium">Running out</p><div className="flex flex-wrap gap-2">{v.lowStock.map((l) => <button key={l.itemId + l.size} onClick={() => setRestock(l)} className={cn('rounded-full border px-2 py-0.5 text-xs hover:bg-muted', !l.qty && 'border-danger text-danger')}>{l.name}{l.size !== '-' && ` · ${l.size}`}: {l.qty}</button>)}</div></Card>}
      <DataTable rows={v.orders} rowKey={(r) => r.id} exportName="shop-orders" searchPlaceholder="Search orders" empty={<EmptyState icon={<Package />} title="No orders yet" />}
        tabs={[{ id: 'open', label: 'Open', test: (r) => r.status === 'PLACED' || r.status === 'READY' }, { id: 'all', label: 'All', test: () => true }]}
        columns={[
          { key: 'n', header: 'Order', cell: (r) => <span className="font-mono text-xs">{r.number}</span>, value: (r) => r.number },
          { key: 'c', header: 'Child', cell: (r) => <div><p>{r.child}</p><p className="text-xs text-muted-foreground">{r.section}</p></div>, value: (r) => r.child },
          { key: 'i', header: 'Items', cell: (r) => <span className="text-xs">{r.lineItems.map((l) => `${l.name}${l.size ? ` (${l.size})` : ''} × ${l.qty}`).join(', ')}</span>, value: (r) => r.lineItems.length, hideBelow: 'lg' },
          { key: 't', header: 'Total', cell: (r) => <span className="tabular-nums">{f.money(r.total)}</span>, value: (r) => r.total },
          { key: 'p', header: 'Paid', cell: (r) => r.paid ? <Badge variant="success">paid</Badge> : <Badge variant="warning">due</Badge>, value: (r) => Number(r.paid), hideBelow: 'sm' },
          { key: 's', header: 'Status', cell: (r) => <Badge variant={TONE[r.status]}>{r.status.toLowerCase()}</Badge>, value: (r) => r.status },
          { key: 'a', header: '', cell: (r) => r.status === 'PLACED' ? <Button size="sm" variant="outline" onClick={() => act.mutate({ id: r.id, action: 'ready' })}>Packed</Button> : r.status === 'READY' ? <Button size="sm" disabled={!r.paid} title={r.paid ? undefined : 'Waiting for payment'} onClick={() => act.mutate({ id: r.id, action: 'collected' })}>Handed over</Button> : null },
        ]} />
      {restock && <RestockDialog r={restock} onClose={() => setRestock(null)} />}
    </>
  )
}

function RestockDialog({ r, onClose }: { r: { itemId: string; name: string; size: string }; onClose: () => void }) {
  const qc = useQueryClient()
  const toast = useToast()
  const [n, setN] = useState('10')
  const save = useMutation({ mutationFn: () => api.put(`/shop/items/${r.itemId}/stock`, { size: r.size, add: Number(n) }), onSuccess: () => { toast('Stock updated'); void qc.invalidateQueries({ queryKey: ['shop'] }); onClose() }, onError: (e) => toast(errorMessage(e), 'error') })
  return (
    <Dialog open onClose={onClose} title={`Restock ${r.name}${r.size !== '-' ? ` · size ${r.size}` : ''}`} footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button loading={save.isPending} onClick={() => save.mutate()}>Add</Button></>}>
      <Field label="Quantity received">{(id) => <Input id={id} type="number" min={1} value={n} onChange={(e) => setN(e.target.value)} />}</Field>
    </Dialog>
  )
}
