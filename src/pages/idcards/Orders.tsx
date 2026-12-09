import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckCircle2, CreditCard, Loader2, Package, ShieldCheck, Truck, XCircle } from 'lucide-react'
import { api } from '@/lib/api'
import type { OrderRow, Quote } from '@/lib/apiTypes'
import { CARD_TYPES, ORDER_STEPS } from '@/lib/idcards'
import { errorMessage } from '@/lib/queries'
import { useFormat, useMe } from '@/lib/session'
import { cn } from '@/lib/utils'
import type { PhysicalCardType, PrintOrder } from '@/types'
import { Badge, Button, Card, Dialog, EmptyState, Field, Input, Select, Skeleton, useToast } from '@/components/ui'

const money = (n: number, currency: string, tag: string) => new Intl.NumberFormat(tag, { style: 'currency', currency, maximumFractionDigits: 2 }).format(n)

export function OrderDialog({ cardIds, onClose, onPlaced }: { cardIds: string[]; onClose: () => void; onPlaced?: () => void }) {
  const { user, tenant } = useMe()
  const f = useFormat()
  const toast = useToast()
  const qc = useQueryClient()
  const [cardType, setCardType] = useState<PhysicalCardType>('PVC_LANYARD')
  const [spares, setSpares] = useState(Math.max(5, Math.round(cardIds.length * 0.05)))
  const [address, setAddress] = useState({ name: `${user.name} (${user.title})`, line1: `${tenant?.name}, Main Campus`, city: tenant?.city ?? '', postalCode: '', phone: '' })
  const [order, setOrder] = useState<PrintOrder | null>(null)
  const [method, setMethod] = useState(tenant?.country === 'IN' ? 'UPI' : 'CARD')
  const [paying, setPaying] = useState(false)
  const quantity = cardIds.length + spares
  const q = useQuery({ queryKey: ['card-quote', cardType, quantity], queryFn: () => api.post<Quote>('/card-orders/quote', { cardType, quantity }) })
  const place = useMutation({
    mutationFn: () => api.post<PrintOrder>('/card-orders', { cardIds, cardType, spares, address }),
    onSuccess: (o) => setOrder(o),
    onError: (e) => toast(errorMessage(e), 'error'),
  })
  const pay = useMutation({
    mutationFn: async () => {
      setPaying(true)
      await new Promise((r) => setTimeout(r, 1200))
      return api.post<PrintOrder>(`/card-orders/${order!.id}/pay`, { method })
    },
    onSuccess: (o) => {
      setOrder(o)
      setPaying(false)
      toast(`Order ${o.number} confirmed — printing starts within 1 working day`)
      void qc.invalidateQueries({ queryKey: ['card-orders'] })
      onPlaced?.()
    },
    onError: (e) => { setPaying(false); toast(errorMessage(e), 'error') },
  })
  const set = (k: keyof typeof address) => (e: { target: { value: string } }) => setAddress((a) => ({ ...a, [k]: e.target.value }))
  const addressOk = address.name && address.line1 && address.city && address.postalCode && address.phone

  return (
    <Dialog open onClose={paying ? () => undefined : onClose} wide title={order?.status === 'PAID' ? 'Order confirmed' : 'Order printed ID cards'} description={`${cardIds.length} cards selected`}>
      {order?.status === 'PAID' ? (
        <div className="py-4 text-center">
          <CheckCircle2 className="mx-auto size-12 text-success" />
          <p className="mt-3 text-lg font-semibold">{order.number}</p>
          <p className="text-sm text-muted-foreground">{order.quantity} × {CARD_TYPES.find((t) => t.id === order.cardType)?.name} · {money(order.total, order.currency, f.tag)}</p>
          <p className="mt-3 text-sm text-muted-foreground">Track progress under ID cards → Physical orders. You’ll get an email at each step (simulated).</p>
          <Button className="mt-5" onClick={onClose}>Done</Button>
        </div>
      ) : order ? (
        paying ? (
          <div className="flex flex-col items-center gap-3 py-10 text-sm text-muted-foreground"><Loader2 className="size-8 animate-spin text-brand" />Contacting payment gateway (test mode)…</div>
        ) : (
          <div className="space-y-4">
            <div className="flex items-start gap-2 rounded-lg bg-info/10 p-3 text-xs text-info"><ShieldCheck className="size-4 shrink-0" />Test mode: no card, UPI or bank details are collected and no money moves.</div>
            <p className="text-sm">Order <b>{order.number}</b> · total <b>{money(order.total, order.currency, f.tag)}</b></p>
            <div className="grid gap-2 sm:grid-cols-3">
              {(tenant?.country === 'IN' ? ['UPI', 'CARD', 'NET_BANKING'] : ['CARD', 'BANK_TRANSFER']).map((m) => (
                <button key={m} onClick={() => setMethod(m)} className={cn('cursor-pointer rounded-lg border p-3 text-sm', method === m ? 'border-brand bg-brand-soft font-medium' : 'border-border hover:bg-muted')}>{m.replace('_', ' ').toLowerCase()}</button>
              ))}
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={onClose}>Pay later</Button>
              <Button onClick={() => pay.mutate()}><CreditCard />Pay {money(order.total, order.currency, f.tag)}</Button>
            </div>
          </div>
        )
      ) : (
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="space-y-4">
            <div className="grid gap-2">
              {CARD_TYPES.map((t) => (
                <button key={t.id} onClick={() => setCardType(t.id)} className={cn('cursor-pointer rounded-lg border p-3 text-start text-sm', cardType === t.id ? 'border-brand bg-brand-soft' : 'border-border hover:bg-muted')}>
                  <p className="font-medium">{t.name}</p>
                  <p className="text-xs text-muted-foreground">{t.description}</p>
                </button>
              ))}
            </div>
            <Field label="Spare blank cards" hint="Pre-printed with your design, for new admissions and replacements">{(id) => <Input id={id} type="number" min={0} max={500} value={spares} onChange={(e) => setSpares(Math.max(0, Number(e.target.value)))} />}</Field>
          </div>
          <div className="space-y-4">
            <div className="rounded-lg border border-border p-4 text-sm">
              <p className="mb-2 font-semibold">Quote</p>
              {!q.data ? <Skeleton className="h-24" /> : (
                <>
                  <table className="w-full">
                    <tbody>
                      {q.data.lines.map((l) => <tr key={l.label}><td className="py-1 pe-2 text-muted-foreground">{l.label}</td><td className="py-1 text-end tabular-nums">{money(l.amount, q.data.currency, f.tag)}</td></tr>)}
                      <tr className="border-t border-border font-semibold"><td className="pt-2">Total</td><td className="pt-2 text-end tabular-nums">{money(q.data.total, q.data.currency, f.tag)}</td></tr>
                    </tbody>
                  </table>
                  <p className="mt-2 text-xs text-muted-foreground">Dispatch in about {q.data.leadDays} working days after payment · 10% off from 500 cards, 15% from 1,000.</p>
                </>
              )}
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Deliver to" className="sm:col-span-2">{(id) => <Input id={id} value={address.name} onChange={set('name')} />}</Field>
              <Field label="Address" className="sm:col-span-2">{(id) => <Input id={id} value={address.line1} onChange={set('line1')} />}</Field>
              <Field label="City">{(id) => <Input id={id} value={address.city} onChange={set('city')} />}</Field>
              <Field label={tenant?.country === 'IN' ? 'PIN code' : 'Postal code'}>{(id) => <Input id={id} value={address.postalCode} onChange={set('postalCode')} />}</Field>
              <Field label="Phone for courier" className="sm:col-span-2">{(id) => <Input id={id} type="tel" value={address.phone} onChange={set('phone')} />}</Field>
            </div>
            <Button className="w-full" disabled={!addressOk || !q.data} loading={place.isPending} onClick={() => place.mutate()}><Package />Place order</Button>
          </div>
        </div>
      )}
    </Dialog>
  )
}

export function OrderTimeline({ o }: { o: OrderRow | PrintOrder }) {
  const f = useFormat()
  const reached = o.status === 'CANCELLED' ? -1 : ORDER_STEPS.indexOf(o.status as (typeof ORDER_STEPS)[number])
  return (
    <div>
      <div className="flex items-center gap-1">
        {ORDER_STEPS.map((s, i) => (
          <div key={s} className="flex flex-1 flex-col items-center gap-1">
            <div className={cn('h-1.5 w-full rounded-full', i <= reached ? 'bg-success' : 'bg-muted')} />
            <span className={cn('text-[10px] uppercase tracking-wide', i <= reached ? 'text-success' : 'text-muted-foreground')}>{s.toLowerCase()}</span>
          </div>
        ))}
      </div>
      <ol className="mt-3 space-y-1 text-xs text-muted-foreground">
        {[...o.timeline].reverse().map((t, i) => <li key={i}><span className="font-medium text-foreground">{f.date(t.at, { dateStyle: 'medium', timeStyle: 'short' })}</span> — {t.note}</li>)}
      </ol>
    </div>
  )
}

export function OrdersList({ operator }: { operator?: boolean }) {
  const f = useFormat()
  const toast = useToast()
  const qc = useQueryClient()
  const { data, isLoading } = useQuery({ queryKey: ['card-orders'], queryFn: () => api.get<OrderRow[]>('/card-orders') })
  const [ship, setShip] = useState<OrderRow | null>(null)
  const [payFor, setPayFor] = useState<OrderRow | null>(null)
  const update = useMutation({
    mutationFn: (b: { id: string; status: PrintOrder['status']; carrier?: string; trackingNo?: string }) => api.patch<PrintOrder>(`/card-orders/${b.id}`, b),
    onSuccess: (o) => { toast(`${o.number} → ${o.status.toLowerCase()}`); setShip(null); void qc.invalidateQueries({ queryKey: ['card-orders'] }) },
    onError: (e) => toast(errorMessage(e), 'error'),
  })
  if (isLoading) return <Skeleton className="h-64" />
  if (!data?.length) return <Card><EmptyState icon={<Package />} title="No print orders yet" description="Select cards and choose “Order printed cards”." /></Card>
  return (
    <div className="space-y-3">
      {data.map((o) => {
        const next = o.status === 'CANCELLED' ? undefined : ORDER_STEPS[ORDER_STEPS.indexOf(o.status as (typeof ORDER_STEPS)[number]) + 1]
        return (
          <Card key={o.id} className="p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="font-semibold">{o.number}{operator && <span className="font-normal text-muted-foreground"> · {o.tenantName}</span>}</p>
                <p className="text-sm text-muted-foreground">{o.quantity} × {CARD_TYPES.find((t) => t.id === o.cardType)?.name} ({o.spares} spares) · {money(o.total, o.currency, f.tag)}</p>
                <p className="text-xs text-muted-foreground">To {o.address.name}, {o.address.line1}, {o.address.city} {o.address.postalCode}</p>
                {o.tracking && <p className="mt-1 flex items-center gap-1 text-xs text-info"><Truck className="size-3.5" />{o.tracking.carrier} · {o.tracking.number}</p>}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant={o.status === 'DELIVERED' ? 'success' : o.status === 'CANCELLED' ? 'danger' : o.status === 'PLACED' ? 'warning' : 'info'}>{o.status.toLowerCase()}</Badge>
                {!operator && o.status === 'PLACED' && <Button size="sm" onClick={() => setPayFor(o)}><CreditCard />Pay now</Button>}
                {['PLACED', 'PAID'].includes(o.status) && <Button size="sm" variant="ghost" className="text-danger" onClick={() => confirm(`Cancel ${o.number}?${o.status === 'PAID' ? ' A full refund will be issued.' : ''}`) && update.mutate({ id: o.id, status: 'CANCELLED' })}><XCircle />Cancel</Button>}
                {operator && next && next !== 'PAID' && (next === 'SHIPPED'
                  ? <Button size="sm" onClick={() => setShip(o)}><Truck />Mark shipped</Button>
                  : <Button size="sm" loading={update.isPending} onClick={() => update.mutate({ id: o.id, status: next })}>Mark {next.toLowerCase()}</Button>)}
              </div>
            </div>
            <div className="mt-3"><OrderTimeline o={o} /></div>
          </Card>
        )
      })}
      {ship && <ShipDialog order={ship} onClose={() => setShip(null)} onShip={(carrier, trackingNo) => update.mutate({ id: ship.id, status: 'SHIPPED', carrier, trackingNo })} busy={update.isPending} />}
      {payFor && <PayExisting order={payFor} onClose={() => setPayFor(null)} />}
    </div>
  )
}

function ShipDialog({ order, onClose, onShip, busy }: { order: OrderRow; onClose: () => void; onShip: (carrier: string, no: string) => void; busy: boolean }) {
  const [carrier, setCarrier] = useState(order.address.country === 'IN' ? 'Blue Dart' : 'Aramex')
  const [no, setNo] = useState('')
  return (
    <Dialog open onClose={onClose} title={`Ship ${order.number}`}
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button disabled={!no.trim()} loading={busy} onClick={() => onShip(carrier, no)}><Truck />Mark shipped</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Carrier">{(id) => <Select id={id} value={carrier} onChange={(e) => setCarrier(e.target.value)}>{['Blue Dart', 'Delhivery', 'DTDC', 'India Post Speed Post', 'Aramex', 'DHL Express', 'FedEx'].map((c) => <option key={c}>{c}</option>)}</Select>}</Field>
        <Field label="Tracking number">{(id) => <Input id={id} value={no} onChange={(e) => setNo(e.target.value)} />}</Field>
      </div>
    </Dialog>
  )
}

function PayExisting({ order, onClose }: { order: OrderRow; onClose: () => void }) {
  const { tenant } = useMe()
  const f = useFormat()
  const toast = useToast()
  const qc = useQueryClient()
  const [method, setMethod] = useState(tenant?.country === 'IN' ? 'UPI' : 'CARD')
  const [busy, setBusy] = useState(false)
  useEffect(() => () => setBusy(false), [])
  const pay = async () => {
    setBusy(true)
    try {
      await new Promise((r) => setTimeout(r, 1200))
      await api.post(`/card-orders/${order.id}/pay`, { method })
      toast(`${order.number} paid (test mode)`)
      void qc.invalidateQueries({ queryKey: ['card-orders'] })
      onClose()
    } catch (e) {
      toast(errorMessage(e), 'error')
      setBusy(false)
    }
  }
  return (
    <Dialog open onClose={busy ? () => undefined : onClose} title={`Pay ${order.number}`} description={money(order.total, order.currency, f.tag)}
      footer={<><Button variant="outline" disabled={busy} onClick={onClose}>Cancel</Button><Button loading={busy} onClick={() => void pay()}><CreditCard />Pay (test mode)</Button></>}>
      <div className="grid gap-2 sm:grid-cols-3">
        {(tenant?.country === 'IN' ? ['UPI', 'CARD', 'NET_BANKING'] : ['CARD', 'BANK_TRANSFER']).map((m) => (
          <button key={m} onClick={() => setMethod(m)} className={cn('cursor-pointer rounded-lg border p-3 text-sm', method === m ? 'border-brand bg-brand-soft font-medium' : 'border-border hover:bg-muted')}>{m.replace('_', ' ').toLowerCase()}</button>
        ))}
      </div>
      <p className="mt-3 text-xs text-muted-foreground">Test mode: no payment details are collected and no money moves.</p>
    </Dialog>
  )
}
