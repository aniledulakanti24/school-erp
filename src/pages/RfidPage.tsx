import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { BellRing, BookCheck, CheckCircle2, DoorOpen, Library, Nfc, ScanLine, ShieldAlert, Undo2, Users, XCircle } from 'lucide-react'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/queries'
import { useFormat } from '@/lib/session'
import { cn } from '@/lib/utils'
import type { GateEvent, GateReader } from '@/types'
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, EmptyState, Input, PageHeader, Select, Skeleton, StatCard, Tabs, useToast } from '@/components/ui'

type Tags = { cards: { uid: string; cardNo: string; status: string; validUntil: string; holderType: string; name: string }[]; books: { uid: string; title: string; copy: number; issued: boolean }[] }
type Events = { events: GateEvent[]; stats: { today: number; inside: number; late: number; alarms: number } }
type Line = { tag: string; ok: boolean; message: string }
const READERS: { id: GateReader; label: string; icon: React.ReactNode }[] = [
  { id: 'MAIN_GATE', label: 'Main gate', icon: <DoorOpen className="size-4" /> },
  { id: 'LIBRARY_GATE', label: 'Library gate', icon: <Library className="size-4" /> },
  { id: 'HOSTEL_GATE', label: 'Hostel gate', icon: <Users className="size-4" /> },
]
const TONE = { OK: 'success', LATE: 'warning', DENIED: 'danger', ALARM: 'danger' } as const

/** Simulated RFID / NFC readers: campus, library and hostel gates, and a library self-checkout kiosk. */
export default function RfidPage() {
  const f = useFormat()
  const qc = useQueryClient()
  const toast = useToast()
  const [tab, setTab] = useState<'gate' | 'kiosk'>('gate')
  const tags = useQuery({ queryKey: ['rfid-tags'], queryFn: () => api.get<Tags>('/rfid/tags') })
  const events = useQuery({ queryKey: ['rfid-events'], queryFn: () => api.get<Events>('/rfid/events'), refetchInterval: 10_000 })
  const [reader, setReader] = useState<GateReader>('MAIN_GATE')
  const [uid, setUid] = useState('')
  const [last, setLast] = useState<GateEvent | null>(null)
  const refresh = () => { void qc.invalidateQueries({ queryKey: ['rfid-events'] }); void qc.invalidateQueries({ queryKey: ['rfid-tags'] }) }
  const tap = useMutation({ mutationFn: (u: string) => api.post<GateEvent>('/rfid/tap', { uid: u, reader }), onSuccess: (e) => { setLast(e); refresh() }, onError: (e) => toast(errorMessage(e), 'error') })
  const s = events.data?.stats

  return (
    <>
      <PageHeader title="RFID & gates" description="Simulated readers — the same events real UHF / NFC gate hardware would send over the API" />
      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Taps today" value={s?.today ?? '—'} icon={<ScanLine />} />
        <StatCard label="On campus now" value={s?.inside ?? '—'} icon={<Users />} tone="success" />
        <StatCard label="Late arrivals" value={s?.late ?? '—'} icon={<BellRing />} tone="warning" />
        <StatCard label="Alarms & denials" value={s?.alarms ?? '—'} icon={<ShieldAlert />} tone="danger" />
      </div>
      <Tabs className="mb-4" value={tab} onChange={setTab} items={[{ value: 'gate', label: 'Gate readers' }, { value: 'kiosk', label: 'Library self-checkout' }]} />
      {!tags.data ? <Skeleton className="h-80" /> : tab === 'gate' ? (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <Card>
            <CardHeader><CardTitle className="flex items-center gap-2 text-base"><Nfc className="size-4" />Reader</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              <div className="flex flex-wrap gap-2">{READERS.map((r) => <Button key={r.id} size="sm" variant={reader === r.id ? 'default' : 'outline'} onClick={() => setReader(r.id)}>{r.icon}{r.label}</Button>)}</div>
              <TagPicker tags={tags.data} kind={reader === 'LIBRARY_GATE' ? 'all' : 'cards'} value={uid} onChange={setUid} />
              <Button className="w-full" disabled={!uid} loading={tap.isPending} onClick={() => tap.mutate(uid)}><ScanLine />Tap on {READERS.find((r) => r.id === reader)?.label.toLowerCase()}</Button>
              {last && (
                <div className={cn('flex items-start gap-3 rounded-xl p-4', last.result === 'OK' ? 'bg-success/10' : last.result === 'LATE' ? 'bg-warning/10' : 'bg-danger/10')} role="status">
                  {last.result === 'OK' ? <CheckCircle2 className="size-8 text-success" /> : last.result === 'LATE' ? <BellRing className="size-8 text-warning" /> : <XCircle className="size-8 text-danger" />}
                  <div><p className="text-lg font-semibold">{last.holderName ?? last.uid}</p><p className="text-sm">{last.direction ? `${last.direction} · ` : ''}{last.reason}</p></div>
                </div>
              )}
            </CardContent>
          </Card>
          <EventLog events={events.data?.events ?? []} f={f} />
        </div>
      ) : <Kiosk tags={tags.data} onDone={refresh} />}
    </>
  )
}

function TagPicker({ tags, kind, value, onChange }: { tags: Tags; kind: 'cards' | 'books' | 'all'; value: string; onChange: (v: string) => void }) {
  const [q, setQ] = useState('')
  const options = useMemo(() => {
    const n = q.toLowerCase()
    const cards = kind === 'books' ? [] : tags.cards.filter((c) => !n || `${c.name} ${c.cardNo}`.toLowerCase().includes(n)).slice(0, 40).map((c) => ({ uid: c.uid, label: `🪪 ${c.name} · ${c.cardNo}${c.status !== 'ACTIVE' ? ` (${c.status.toLowerCase()})` : c.validUntil < new Date().toISOString().slice(0, 10) ? ' (expired)' : ''}` }))
    const books = kind === 'cards' ? [] : tags.books.filter((b) => !n || b.title.toLowerCase().includes(n)).slice(0, 40).map((b) => ({ uid: b.uid, label: `📕 ${b.title} · copy ${b.copy}${b.issued ? ' (issued)' : ''}` }))
    return [...cards, ...books]
  }, [tags, kind, q])
  return (
    <div className="space-y-2">
      <Input aria-label="Find a card or book" placeholder={kind === 'books' ? 'Find a book…' : 'Find a person or card number…'} value={q} onChange={(e) => setQ(e.target.value)} />
      <Select aria-label="Tag" value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">Choose a tag to tap…</option>
        {options.map((o) => <option key={o.uid} value={o.uid}>{o.label}</option>)}
      </Select>
      {value && <p className="font-mono text-xs text-muted-foreground">UID {value}</p>}
    </div>
  )
}

function EventLog({ events, f }: { events: GateEvent[]; f: ReturnType<typeof useFormat> }) {
  return (
    <Card className="min-w-0">
      <CardHeader><CardTitle className="text-base">Live event log</CardTitle></CardHeader>
      <CardContent className="p-0">
        {!events.length ? <EmptyState title="No taps yet" description="Tap a card on a reader to see events stream in." /> : (
          <ul className="max-h-[460px] divide-y divide-border overflow-y-auto">
            {events.map((e) => (
              <li key={e.id} className="flex items-start gap-3 px-5 py-2.5 text-sm">
                <Badge variant={TONE[e.result]} className="mt-0.5 w-16 justify-center">{e.result.toLowerCase()}</Badge>
                <span className="min-w-0 flex-1"><span className="block truncate font-medium">{e.holderName ?? e.uid}</span><span className="block truncate text-xs text-muted-foreground">{READERS.find((r) => r.id === e.reader)?.label} · {e.direction ? `${e.direction} · ` : ''}{e.reason}</span></span>
                <span className="text-xs text-muted-foreground">{f.date(e.at, { timeStyle: 'short' })}</span>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}

function Kiosk({ tags, onDone }: { tags: Tags; onDone: () => void }) {
  const toast = useToast()
  const [card, setCard] = useState('')
  const [book, setBook] = useState('')
  const [basket, setBasket] = useState<string[]>([])
  const [result, setResult] = useState<{ title: string; lines: Line[] } | null>(null)
  const checkout = useMutation({
    mutationFn: () => api.post<{ borrower: string; results: Line[]; onLoan: number }>('/rfid/checkout', { cardUid: card, tags: basket }),
    onSuccess: (r) => { setResult({ title: `${r.borrower} · ${r.onLoan} book(s) on loan`, lines: r.results }); setBasket([]); onDone() },
    onError: (e) => toast(errorMessage(e), 'error'),
  })
  const giveBack = useMutation({
    mutationFn: () => api.post<{ results: Line[] }>('/rfid/return', { tags: basket }),
    onSuccess: (r) => { setResult({ title: 'Drop-box return', lines: r.results }); setBasket([]); onDone() },
    onError: (e) => toast(errorMessage(e), 'error'),
  })
  const title = (u: string) => tags.books.find((b) => b.uid === u)?.title ?? u
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <Card>
        <CardHeader><CardTitle className="flex items-center gap-2 text-base"><BookCheck className="size-4" />Self-checkout kiosk</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div><p className="mb-1 text-sm font-medium">1 · Tap your ID card</p><TagPicker tags={tags} kind="cards" value={card} onChange={setCard} /></div>
          <div>
            <p className="mb-1 text-sm font-medium">2 · Place books on the pad</p>
            <TagPicker tags={tags} kind="books" value={book} onChange={setBook} />
            <Button size="sm" variant="outline" className="mt-2" disabled={!book || basket.includes(book)} onClick={() => { setBasket([...basket, book]); setBook('') }}>Add to pad</Button>
            {basket.length > 0 && <ul className="mt-2 space-y-1 text-sm">{basket.map((b) => <li key={b} className="flex justify-between gap-2 rounded bg-muted px-2 py-1"><span className="truncate">{title(b)}</span><button className="cursor-pointer text-xs text-muted-foreground" onClick={() => setBasket(basket.filter((x) => x !== b))}>remove</button></li>)}</ul>}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button disabled={!card || !basket.length} loading={checkout.isPending} onClick={() => checkout.mutate()}><BookCheck />Borrow {basket.length || ''}</Button>
            <Button variant="outline" disabled={!basket.length} loading={giveBack.isPending} onClick={() => giveBack.mutate()}><Undo2 />Return via drop box</Button>
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle className="text-base">{result?.title ?? 'Receipt'}</CardTitle></CardHeader>
        <CardContent>
          {!result ? <EmptyState title="Nothing yet" description="The receipt appears here — also sent by email in production." /> : (
            <ul className="space-y-2">{result.lines.map((l) => <li key={l.tag} className="flex items-start gap-2 text-sm">{l.ok ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" /> : <XCircle className="mt-0.5 size-4 shrink-0 text-danger" />}{l.message}</li>)}</ul>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
