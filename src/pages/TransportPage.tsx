import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, Bus, Gauge, Phone, Plus, Route, Trash2, Users } from 'lucide-react'
import { api, qs } from '@/lib/api'
import type { LearnerRow } from '@/lib/apiTypes'
import { errorMessage } from '@/lib/queries'
import { useMe } from '@/lib/session'
import { cn } from '@/lib/utils'
import type { BusRoute } from '@/types'
import { Button, Card, CardContent, CardHeader, CardTitle, Dialog, EmptyState, Field, Input, PageHeader, SectionHeading, Select, Skeleton, StatCard, Table, Td, Th, useToast } from '@/components/ui'
import { BusTracker, FleetBoard, StopTimeline } from '@/components/LiveTracker'
import { useBus } from '@/lib/busLive'
import { BusMap } from '@/components/BusMap'

export type RouteRow = BusRoute & { riderCount: number; riderList: { learnerId: string; name: string; stop: number; section: string }[] }

export default function TransportPage() {
  const { user } = useMe()
  const { data, isLoading } = useQuery({ queryKey: ['bus-routes'], queryFn: () => api.get<RouteRow[]>('/transport/routes') })
  const [sel, setSel] = useState<string | null>(null)
  const learnerView = user.role === 'STUDENT' || user.role === 'GUARDIAN'
  if (isLoading || !data) return <Skeleton className="h-96" />
  if (learnerView) return <MyBus routes={data} />
  const route = data.find((r) => r.id === sel) ?? data[0]
  return (
    <>
      <PageHeader title="Transport" description="School bus routes, riders and live tracking" />
      {(() => { const riders = data.reduce((a, r) => a + r.riderCount, 0); const seats = data.reduce((a, r) => a + r.capacity, 0); const full = data.filter((r) => r.riderCount / r.capacity > 0.9).length; return (
        <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard label="Routes" value={data.length} icon={<Route />} hint={`${data.reduce((a, r) => a + r.stops.length - 1, 0)} stops`} />
          <StatCard label="Riders" value={riders} icon={<Users />} tone="info" hint={`of ${seats} seats`} />
          <StatCard label="Seats used" value={`${seats ? Math.round((riders / seats) * 100) : 0}%`} icon={<Gauge />} tone={riders / Math.max(1, seats) > 0.9 ? 'warning' : 'success'} hint={`${seats - riders} seats free`} />
          <StatCard label="Nearly full routes" value={full} icon={<AlertTriangle />} tone={full ? 'warning' : 'success'} hint="above 90% of capacity" />
        </div>) })()}
      <SectionHeading>Live fleet</SectionHeading>
      <div className="mb-4"><FleetBoard routes={data} selected={route?.id} onSelect={setSel} /></div>
      {route && <RouteDetail route={route} admin={user.role === 'INST_ADMIN'} />}
    </>
  )
}

function RouteDetail({ route, admin }: { route: RouteRow; admin: boolean }) {
  const qc = useQueryClient()
  const toast = useToast()
  const [adding, setAdding] = useState(false)
  const state = useBus(route)
  const remove = useMutation({ mutationFn: (learnerId: string) => api.put(`/transport/routes/${route.id}/riders`, { learnerId, stop: null }), onSuccess: () => { toast('Rider removed'); void qc.invalidateQueries({ queryKey: ['bus-routes'] }) } })
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
      <Card>
        <CardHeader>
          <div><CardTitle>{route.name}</CardTitle><p className="mt-1 text-sm text-muted-foreground">{state.status === 'ARRIVED' ? 'Arrived at campus' : `Next stop: ${route.stops[state.nextStop]?.name}`} · <span className="text-xs">live (simulated GPS)</span></p></div>
          <a href={`tel:${route.driverPhone.replace(/\s/g, '')}`} className="flex items-center gap-1 text-sm text-brand"><Phone className="size-4" />{route.driver}</a>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]"><BusMap route={route} /><StopTimeline route={route} s={state} /></CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Riders ({route.riderList.length})</CardTitle>
          {admin && <Button size="sm" onClick={() => setAdding(true)}><Plus />Add rider</Button>}
        </CardHeader>
        <div className="max-h-[420px] overflow-y-auto">
          <Table>
            <thead><tr><Th>Learner</Th><Th>Stop</Th>{admin && <Th />}</tr></thead>
            <tbody>
              {route.riderList.sort((a, b) => a.stop - b.stop).map((r) => (
                <tr key={r.learnerId}>
                  <Td><p className="font-medium">{r.name}</p><p className="text-xs text-muted-foreground">{r.section}</p></Td>
                  <Td className="text-sm">{route.stops[r.stop]?.name}<span className="block text-xs text-muted-foreground">{route.stops[r.stop]?.time}</span></Td>
                  {admin && <Td className="text-end"><Button size="icon" variant="ghost" aria-label={`Remove ${r.name}`} onClick={() => remove.mutate(r.learnerId)}><Trash2 /></Button></Td>}
                </tr>
              ))}
            </tbody>
          </Table>
          {!route.riderList.length && <EmptyState title="No riders yet" />}
        </div>
      </Card>
      {adding && <AddRider route={route} onClose={() => setAdding(false)} />}
    </div>
  )
}

function AddRider({ route, onClose }: { route: RouteRow; onClose: () => void }) {
  const qc = useQueryClient()
  const toast = useToast()
  const [q, setQ] = useState('')
  const [debounced, setDebounced] = useState('')
  const [learnerId, setLearnerId] = useState('')
  const [stop, setStop] = useState(0)
  useEffect(() => { const id = setTimeout(() => setDebounced(q), 250); return () => clearTimeout(id) }, [q])
  const learners = useQuery({ queryKey: ['learners', 'bus', debounced], queryFn: () => api.get<{ items: LearnerRow[] }>(`/learners${qs({ q: debounced, pageSize: 8, status: 'ACTIVE' })}`), enabled: debounced.length >= 2 })
  const m = useMutation({ mutationFn: () => api.put(`/transport/routes/${route.id}/riders`, { learnerId, stop }), onSuccess: () => { toast('Rider assigned — parents can now track the bus'); void qc.invalidateQueries({ queryKey: ['bus-routes'] }); onClose() }, onError: (e) => toast(errorMessage(e), 'error') })
  return (
    <Dialog open onClose={onClose} title={`Add rider — ${route.name}`} footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button disabled={!learnerId} loading={m.isPending} onClick={() => m.mutate()}>Assign</Button></>}>
      <div className="space-y-3">
        <Field label="Find learner">{(id) => <Input id={id} autoFocus value={q} onChange={(e) => { setQ(e.target.value); setLearnerId('') }} />}</Field>
        <ul className="max-h-48 space-y-1 overflow-y-auto">{learners.data?.items.map((l) => <li key={l.id}><button onClick={() => setLearnerId(l.id)} className={cn('flex w-full cursor-pointer justify-between rounded-lg border px-3 py-2 text-start text-sm', learnerId === l.id ? 'border-brand bg-brand-soft' : 'border-border hover:bg-muted')}><span>{l.firstName} {l.lastName}</span><span className="text-xs text-muted-foreground">{l.sectionName}</span></button></li>)}</ul>
        <Field label="Pick-up stop">{(id) => <Select id={id} value={stop} onChange={(e) => setStop(Number(e.target.value))}>{route.stops.slice(0, -1).map((s, i) => <option key={s.name} value={i}>{s.time} · {s.name}</option>)}</Select>}</Field>
        <p className="text-xs text-muted-foreground">A learner can be on one route only; assigning moves them from any other route.</p>
      </div>
    </Dialog>
  )
}

function MyBus({ routes }: { routes: RouteRow[] }) {
  if (!routes.length) return <><PageHeader title="School bus" /><Card><EmptyState icon={<Bus />} title="Not using school transport" description="Contact the transport office to subscribe to a route." /></Card></>
  return (
    <>
      <PageHeader title="School bus" description="Where the bus is right now, when it reaches your stop, and a call button for the driver" />
      <div className="space-y-4">{routes.map((r) => <BusTracker key={r.id} route={r} riders={r.riderList.map((x) => ({ name: x.name, stop: x.stop }))} />)}</div>
    </>
  )
}

/** Kept for the phone app view: one learner on one route. */
export function RiderCard({ route, rider }: { route: RouteRow; rider: RouteRow['riderList'][number] }) {
  return <BusTracker route={route} riders={[{ name: rider.name, stop: rider.stop }]} />
}
