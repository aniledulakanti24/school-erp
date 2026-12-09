import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowDown, ArrowUp, CheckCircle2, Shuffle } from 'lucide-react'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/queries'
import { useMe } from '@/lib/session'
import type { ElectiveChoice, ElectiveOffer } from '@/types'
import { Badge, Button, Card, EmptyState, PageHeader, Progress, Skeleton, useToast } from '@/components/ui'

type Offer = ElectiveOffer & { first: number; any: number; allotted: number }

/** Choice-based credit system: rank electives by preference; seats are allotted by CGPA within capacity. */
export default function ElectivesPage() {
  const { user } = useMe()
  return (
    <>
      <PageHeader title="Electives" crumbs={[{ label: 'Academics' }, { label: 'Electives' }]} description={user.role === 'STUDENT' ? 'Rank up to three electives for next semester — seats go by CGPA, then submission time' : 'Demand, capacity and merit-based allotment'} />
      {user.role === 'STUDENT' ? <Choose /> : <Manage />}
    </>
  )
}

function Choose() {
  const qc = useQueryClient()
  const toast = useToast()
  const q = useQuery({ queryKey: ['electives'], queryFn: () => api.get<{ eligible: boolean; semester: number; offers: Offer[]; choices: ElectiveChoice[]; allotted: boolean }>('/electives') })
  const [basket, setBasket] = useState<'PROFESSIONAL' | 'OPEN'>('PROFESSIONAL')
  const saved = q.data?.choices.find((c) => c.basket === basket)
  const [prefs, setPrefs] = useState<string[] | null>(null)
  const list = prefs ?? saved?.preferences ?? []
  const save = useMutation({ mutationFn: () => api.post('/electives/choose', { basket, preferences: list }), onSuccess: () => { toast('Preferences saved'); setPrefs(null); void qc.invalidateQueries({ queryKey: ['electives'] }) }, onError: (e) => toast(errorMessage(e), 'error') })
  if (!q.data) return <Skeleton className="h-64" />
  if (!q.data.eligible) return <Card><EmptyState title="No electives open for your semester" /></Card>
  const offers = q.data.offers.filter((o) => o.basket === basket)
  const move = (i: number, d: number) => { const n = [...list]; [n[i], n[i + d]] = [n[i + d], n[i]]; setPrefs(n) }
  return (
    <>
      <div className="mb-4 flex rounded-lg bg-muted p-1 text-sm sm:inline-flex">{(['PROFESSIONAL', 'OPEN'] as const).map((b) => <button key={b} onClick={() => { setBasket(b); setPrefs(null) }} className={`cursor-pointer rounded-md px-3 py-1.5 ${basket === b ? 'bg-card font-medium shadow-sm' : 'text-muted-foreground'}`}>{b === 'PROFESSIONAL' ? 'Professional electives' : 'Open electives'}</button>)}</div>
      {saved?.allotted !== undefined && <Card className="mb-4 flex items-center gap-2 p-4 text-sm"><CheckCircle2 className="size-5 text-success" />{saved.allotted ? <>Allotted: <b>{q.data.offers.find((o) => o.id === saved.allotted)?.name}</b>{saved.allotted !== saved.preferences[0] && ' (your first choice was full)'}</> : 'No seat in your chosen electives — the department will contact you.'}</Card>}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="grid gap-3 md:grid-cols-2">{offers.map((o) => {
          const rank = list.indexOf(o.id)
          return (
            <Card key={o.id} className={`p-4 ${rank >= 0 ? 'border-brand' : ''}`}>
              <div className="flex items-start justify-between gap-2"><div><p className="font-semibold">{o.name}</p><p className="text-xs text-muted-foreground">{o.code} · {o.faculty}</p></div>{rank >= 0 && <Badge>choice {rank + 1}</Badge>}</div>
              <p className="mt-2 text-sm text-muted-foreground">{o.description}</p>
              <div className="mt-3 flex items-center gap-2 text-xs"><Progress value={Math.min(100, (o.first / o.capacity) * 100)} className="flex-1" tone={o.first > o.capacity ? 'danger' : 'brand'} /><span>{o.first} first choices · {o.capacity} seats</span></div>
              {!q.data.allotted && <Button size="sm" variant={rank >= 0 ? 'outline' : 'soft'} className="mt-3" disabled={rank < 0 && list.length >= 3} onClick={() => setPrefs(rank >= 0 ? list.filter((x) => x !== o.id) : [...list, o.id])}>{rank >= 0 ? 'Remove' : 'Add to my list'}</Button>}
            </Card>
          )
        })}</div>
        <Card className="self-start p-4">
          <p className="font-semibold">My preference order</p>
          {!list.length ? <p className="mt-2 text-sm text-muted-foreground">Add up to three electives.</p> : <ol className="mt-2 space-y-1.5">{list.map((id, i) => <li key={id} className="flex items-center gap-2 rounded-lg border border-border px-2 py-1.5 text-sm"><span className="w-5 font-semibold">{i + 1}.</span><span className="flex-1 truncate">{q.data!.offers.find((o) => o.id === id)?.name}</span>{!q.data!.allotted && <><Button size="icon" variant="ghost" className="size-7" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp className="size-3.5" /></Button><Button size="icon" variant="ghost" className="size-7" aria-label="Move down" disabled={i === list.length - 1} onClick={() => move(i, 1)}><ArrowDown className="size-3.5" /></Button></>}</li>)}</ol>}
          {!q.data.allotted && <Button className="mt-3 w-full" disabled={!list.length || !prefs} loading={save.isPending} onClick={() => save.mutate()}>Save preferences</Button>}
        </Card>
      </div>
    </>
  )
}

function Manage() {
  const { user } = useMe()
  const qc = useQueryClient()
  const toast = useToast()
  const q = useQuery({ queryKey: ['electives-admin'], queryFn: () => api.get<{ offers: Offer[]; submitted: number; allotted: boolean }>('/electives') })
  const allot = useMutation({ mutationFn: () => api.post<{ first: number; other: number; none: number }>('/electives/allot'), onSuccess: (r) => { toast(`${r.first} got their first choice · ${r.other} a lower choice · ${r.none} no seat`); void qc.invalidateQueries({ queryKey: ['electives-admin'] }) }, onError: (e) => toast(errorMessage(e), 'error') })
  if (!q.data) return <Skeleton className="h-64" />
  return (
    <>
      <Card className="mb-4 flex flex-wrap items-center gap-3 p-4 text-sm"><span className="flex-1">{q.data.submitted} students have submitted preferences{q.data.allotted && ' · allotment done'}.</span>{user.role === 'INST_ADMIN' && <Button loading={allot.isPending} onClick={() => allot.mutate()}><Shuffle />{q.data.allotted ? 'Re-run allotment' : 'Run allotment'}</Button>}</Card>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{q.data.offers.map((o) => (
        <Card key={o.id} className="p-4">
          <div className="flex items-start justify-between gap-2"><div><p className="font-semibold">{o.name}</p><p className="text-xs text-muted-foreground">{o.code} · {o.faculty}</p></div><Badge variant="outline">{o.basket.toLowerCase()}</Badge></div>
          <div className="mt-3 space-y-1 text-xs"><div className="flex justify-between"><span>First-choice demand</span><span className={o.first > o.capacity ? 'font-semibold text-danger' : ''}>{o.first} / {o.capacity}</span></div><div className="flex justify-between"><span>Listed at all</span><span>{o.any}</span></div><div className="flex justify-between"><span>Allotted</span><span>{o.allotted}</span></div></div>
          <Progress value={(o.allotted / o.capacity) * 100} className="mt-2" />
        </Card>
      ))}</div>
    </>
  )
}
