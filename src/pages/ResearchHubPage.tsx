import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CalendarClock, Coins, Network } from 'lucide-react'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/queries'
import { useFormat, useMe } from '@/lib/session'
import type { Equipment, EquipmentBooking, Grant } from '@/types'
import { Badge, Button, Card, Dialog, EmptyState, Field, Input, PageHeader, Progress, Select, Skeleton, Tabs, useToast } from '@/components/ui'

type GrantRow = Grant & { piName: string; scholars: string[]; budget: number; spent: number; burn: number; elapsed: number; ucOverdue: boolean }
type Net = { nodes: { id: string; label: string; kind: 'FACULTY' | 'SCHOLAR' | 'EXTERNAL'; weight: number }[]; links: { a: string; b: string; kind: string; n: number }[] }

/** Research office: grant budgets and utilisation, lab equipment booking, and the supervision / co-author network. */
export default function ResearchHubPage() {
  const [tab, setTab] = useState<'grants' | 'equipment' | 'network'>('grants')
  return (
    <>
      <PageHeader title="Grants, labs & network" description="Funding, shared equipment and who works with whom" />
      <Tabs className="mb-4" value={tab} onChange={setTab} items={[{ value: 'grants', label: 'Grants' }, { value: 'equipment', label: 'Lab equipment' }, { value: 'network', label: 'Collaboration network' }]} />
      {tab === 'grants' ? <Grants /> : tab === 'equipment' ? <EquipmentTab /> : <NetworkTab />}
    </>
  )
}

function Grants() {
  const f = useFormat()
  const { user } = useMe()
  const q = useQuery({ queryKey: ['grants'], queryFn: () => api.get<GrantRow[]>('/research/grants') })
  const [spend, setSpend] = useState<GrantRow | null>(null)
  if (!q.data) return <Skeleton className="h-64" />
  if (!q.data.length) return <Card><EmptyState icon={<Coins />} title="No grants on record" /></Card>
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      {q.data.map((g) => (
        <Card key={g.id} className="p-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div><p className="font-semibold">{g.title}</p><p className="text-xs text-muted-foreground">{g.funder} · PI {g.piName}{g.scholars.length ? ` · ${g.scholars.length} scholar(s)` : ''}</p></div>
            {g.ucOverdue ? <Badge variant="danger">UC overdue</Badge> : <Badge variant="muted">UC due {f.date(g.ucDue)}</Badge>}
          </div>
          <div className="mt-3 grid grid-cols-2 gap-3 text-sm"><div><p className="text-xs text-muted-foreground">Spent</p><p className="font-semibold tabular-nums">{f.money(g.spent)} <span className="font-normal text-muted-foreground">of {f.money(g.budget)}</span></p></div><div><p className="text-xs text-muted-foreground">Time elapsed</p><p className="font-semibold">{g.elapsed}%</p></div></div>
          <Progress className="mt-2" value={g.burn} tone={g.burn > g.elapsed + 15 ? 'danger' : g.burn < g.elapsed - 25 ? 'warning' : 'success'} />
          <p className="mt-1 text-xs text-muted-foreground">{g.burn > g.elapsed + 15 ? 'Spending ahead of schedule' : g.burn < g.elapsed - 25 ? 'Under-spending — plan purchases or request an extension' : 'On track'}</p>
          <ul className="mt-3 space-y-1 text-xs">{g.heads.map((h) => <li key={h.head} className="flex justify-between"><span>{h.head}</span><span className="tabular-nums">{f.money(h.spent)} / {f.money(h.budget)}</span></li>)}</ul>
          {(user.role === 'INST_ADMIN' || user.personId === g.piId) && <Button size="sm" variant="outline" className="mt-3" onClick={() => setSpend(g)}>Book an expense</Button>}
        </Card>
      ))}
      {spend && <SpendDialog g={spend} onClose={() => setSpend(null)} />}
    </div>
  )
}

function SpendDialog({ g, onClose }: { g: GrantRow; onClose: () => void }) {
  const qc = useQueryClient()
  const toast = useToast()
  const [b, setB] = useState({ head: g.heads[0].head, amount: '', note: '' })
  const m = useMutation({ mutationFn: () => api.post(`/research/grants/${g.id}/expense`, { ...b, amount: Number(b.amount) }), onSuccess: () => { toast('Expense booked'); void qc.invalidateQueries({ queryKey: ['grants'] }); onClose() }, onError: (e) => toast(errorMessage(e), 'error') })
  return (
    <Dialog open onClose={onClose} title={`Expense · ${g.title}`} footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button loading={m.isPending} onClick={() => m.mutate()}>Book</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Budget head">{(id) => <Select id={id} value={b.head} onChange={(e) => setB({ ...b, head: e.target.value })}>{g.heads.map((h) => <option key={h.head}>{h.head}</option>)}</Select>}</Field>
        <Field label="Amount">{(id) => <Input id={id} type="number" value={b.amount} onChange={(e) => setB({ ...b, amount: e.target.value })} />}</Field>
      </div>
      <Field label="Note" className="mt-3">{(id) => <Input id={id} value={b.note} onChange={(e) => setB({ ...b, note: e.target.value })} />}</Field>
    </Dialog>
  )
}

function EquipmentTab() {
  const f = useFormat()
  const qc = useQueryClient()
  const toast = useToast()
  const [date, setDate] = useState(new Date(Date.now() + 86400_000).toISOString().slice(0, 10))
  const q = useQuery({ queryKey: ['equipment', date], queryFn: () => api.get<(Equipment & { bookings: EquipmentBooking[] })[]>(`/research/equipment?date=${date}`) })
  const [book, setBook] = useState<{ id: string; from: string; to: string; purpose: string } | null>(null)
  const m = useMutation({ mutationFn: () => api.post(`/research/equipment/${book!.id}/book`, { date, from: book!.from, to: book!.to, purpose: book!.purpose }), onSuccess: () => { toast('Booked'); setBook(null); void qc.invalidateQueries({ queryKey: ['equipment'] }) }, onError: (e) => toast(errorMessage(e), 'error') })
  const hours = Array.from({ length: 14 }, (_, i) => 8 + i)
  return (
    <>
      <div className="mb-3 flex items-center gap-2"><Input type="date" aria-label="Date" className="w-auto" value={date} onChange={(e) => setDate(e.target.value)} /><span className="text-sm text-muted-foreground">{f.date(date, { dateStyle: 'full' })}</span></div>
      {!q.data ? <Skeleton className="h-64" /> : !q.data.length ? <Card><EmptyState title="No shared equipment registered" /></Card> : (
        <Card className="overflow-x-auto p-4">
          <div className="min-w-[720px]">
            <div className="mb-2 grid grid-cols-[220px_repeat(14,minmax(0,1fr))] text-[10px] text-muted-foreground"><span />{hours.map((h) => <span key={h}>{h}:00</span>)}</div>
            {q.data.map((e) => (
              <div key={e.id} className="grid grid-cols-[220px_minmax(0,1fr)] items-center border-t border-border py-2">
                <div className="pe-2 text-sm"><p className="font-medium">{e.name}</p><p className="text-xs text-muted-foreground">{e.lab} · {f.money(e.ratePerHour)}/h{e.trainingRequired ? ' · training required' : ''}</p></div>
                <div className="relative h-8 cursor-pointer rounded bg-muted" onClick={(ev) => { const r = (ev.currentTarget as HTMLDivElement).getBoundingClientRect(); const h = 8 + Math.floor(((ev.clientX - r.left) / r.width) * 14); setBook({ id: e.id, from: `${String(h).padStart(2, '0')}:00`, to: `${String(Math.min(22, h + 2)).padStart(2, '0')}:00`, purpose: '' }) }} title="Click a free time to book">
                  {e.bookings.map((b) => { const s = (Number(b.from.slice(0, 2)) + Number(b.from.slice(3)) / 60 - 8) / 14; const w = (Number(b.to.slice(0, 2)) + Number(b.to.slice(3)) / 60 - 8) / 14 - s; return <span key={b.id} className="absolute inset-y-0.5 truncate rounded bg-brand px-1 text-[10px] leading-7 text-white" style={{ left: `${s * 100}%`, width: `${w * 100}%` }} title={`${b.userName} · ${b.purpose}`}>{b.userName}</span> })}
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}
      {book && (
        <Dialog open onClose={() => setBook(null)} title="Book equipment" footer={<><Button variant="outline" onClick={() => setBook(null)}>Cancel</Button><Button loading={m.isPending} onClick={() => m.mutate()}><CalendarClock />Book</Button></>}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="From">{(id) => <Input id={id} type="time" value={book.from} onChange={(e) => setBook({ ...book, from: e.target.value })} />}</Field>
            <Field label="To">{(id) => <Input id={id} type="time" value={book.to} onChange={(e) => setBook({ ...book, to: e.target.value })} />}</Field>
          </div>
          <Field label="Purpose" className="mt-3">{(id) => <Input id={id} value={book.purpose} onChange={(e) => setBook({ ...book, purpose: e.target.value })} />}</Field>
        </Dialog>
      )}
    </>
  )
}

function NetworkTab() {
  const q = useQuery({ queryKey: ['network'], queryFn: () => api.get<Net>('/research/network') })
  const [hover, setHover] = useState<string | null>(null)
  const layout = useMemo(() => {
    if (!q.data) return null
    const W = 760; const H = 520; const cx = W / 2; const cy = H / 2
    const ring = (list: Net['nodes'], r: number, off = 0) => list.map((n, i) => ({ ...n, x: cx + r * Math.cos((i / Math.max(1, list.length)) * 2 * Math.PI + off), y: cy + r * Math.sin((i / Math.max(1, list.length)) * 2 * Math.PI + off) }))
    const nodes = [...ring(q.data.nodes.filter((n) => n.kind === 'FACULTY'), 110), ...ring(q.data.nodes.filter((n) => n.kind === 'SCHOLAR'), 200, 0.3), ...ring(q.data.nodes.filter((n) => n.kind === 'EXTERNAL'), 245, 0.1)]
    return { W, H, nodes, pos: Object.fromEntries(nodes.map((n) => [n.id, n])) }
  }, [q.data])
  if (!q.data || !layout) return <Skeleton className="h-96" />
  if (!q.data.nodes.length) return <Card><EmptyState icon={<Network />} title="No research collaborations yet" /></Card>
  const linked = (id: string) => hover === null || hover === id || q.data!.links.some((l) => (l.a === hover && l.b === id) || (l.b === hover && l.a === id))
  const COLORS = { FACULTY: 'var(--brand)', SCHOLAR: 'var(--info)', EXTERNAL: 'var(--warning)' }
  return (
    <Card className="p-4">
      <div className="mb-2 flex flex-wrap gap-3 text-xs"><span className="flex items-center gap-1"><span className="size-3 rounded-full" style={{ background: COLORS.FACULTY }} />Faculty</span><span className="flex items-center gap-1"><span className="size-3 rounded-full" style={{ background: COLORS.SCHOLAR }} />Scholars</span><span className="flex items-center gap-1"><span className="size-3 rounded-full" style={{ background: COLORS.EXTERNAL }} />External examiners</span><span className="text-muted-foreground">Hover a person to see their links</span></div>
      <svg viewBox={`0 0 ${layout.W} ${layout.H}`} className="h-auto w-full" role="img" aria-label={`Network of ${q.data.nodes.length} people and ${q.data.links.length} links`}>
        {q.data.links.map((l, i) => { const a = layout.pos[l.a]; const b = layout.pos[l.b]; if (!a || !b) return null; const on = hover === null || hover === l.a || hover === l.b; return <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={l.kind === 'examiner' ? 'var(--warning)' : 'var(--muted-foreground)'} strokeWidth={Math.min(4, 0.8 + l.n * 0.6)} strokeDasharray={l.kind === 'examiner' ? '4 3' : undefined} opacity={on ? 0.6 : 0.07} /> })}
        {layout.nodes.map((n) => (
          <g key={n.id} onMouseEnter={() => setHover(n.id)} onMouseLeave={() => setHover(null)} opacity={linked(n.id) ? 1 : 0.2} className="cursor-pointer">
            <circle cx={n.x} cy={n.y} r={Math.min(16, 5 + n.weight * 1.5)} fill={COLORS[n.kind]} stroke="var(--card)" strokeWidth="2" />
            {(hover === n.id || n.kind === 'FACULTY') && <text x={n.x} y={n.y - 14} fontSize="11" textAnchor="middle" fill="var(--foreground)">{n.label.length > 26 ? `${n.label.slice(0, 25)}…` : n.label}</text>}
          </g>
        ))}
      </svg>
    </Card>
  )
}
