// Live bus tracking shared by every role: one bus with its stop timeline (parents, students, staff on board),
// and a fleet board that shows every bus at once (office and teachers).
import { useEffect, useRef, useState } from 'react'
import { Bell, BellOff, Bus, Check, Navigation, Phone } from 'lucide-react'
import { etaMinutes, type BusState } from '@/lib/transport'
import { busStatus, useBus } from '@/lib/busLive'
import { cn } from '@/lib/utils'
import type { BusRoute } from '@/types'
import { BusMap } from './BusMap'
import { Card, useToast } from './ui'

const TONE = { success: 'from-emerald-500 to-teal-500', warning: 'from-amber-500 to-orange-500', brand: 'from-brand to-indigo-500' }

/** One bus, followed live: big status, map, stop timeline, driver and an arrival alert. */
export function BusTracker({ route, riders }: { route: BusRoute; riders: { name: string; stop: number }[] }) {
  const s = useBus(route)
  const toast = useToast()
  const myStop = riders.length ? Math.min(...riders.map((r) => r.stop)) : undefined
  const st = busStatus(route, s, myStop)
  const key = `unifiedtree-bus-alert-${route.id}`
  const [alert, setAlert] = useState(() => { try { return localStorage.getItem(key) === '1' } catch { return false } })
  const fired = useRef(false)
  useEffect(() => {
    if (!alert || myStop === undefined) return
    const near = s.status !== "ARRIVED" && s.nextStop <= myStop && myStop - s.nextStop <= 1
    if (near && !fired.current) { fired.current = true; toast(`🚌 ${route.name} is almost at ${route.stops[myStop].name}`) }
    if (s.status === 'ARRIVED') fired.current = false
  }, [alert, s, myStop, route, toast])
  const toggle = () => { const v = !alert; setAlert(v); try { localStorage.setItem(key, v ? '1' : '0') } catch { /* private mode */ } toast(v ? 'We’ll alert you when the bus is one stop away' : 'Arrival alert turned off') }
  const pct = Math.round(s.progress * 100)
  return (
    <Card className="overflow-hidden">
      <div className={cn('bg-gradient-to-br p-4 text-white sm:p-5', TONE[st.tone])}>
        <div className="flex items-start gap-3">
          <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-white/20"><Bus className="size-6" /></span>
          <div className="min-w-0 flex-1">
            <p className="text-xs text-white/85">{route.name} · {route.vehicleNo}</p>
            <p className="text-2xl font-semibold leading-tight">{st.title}</p>
            <p className="text-sm text-white/90">{st.sub}</p>
          </div>
          <span className="flex items-center gap-1 rounded-full bg-white/20 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide"><span className="size-1.5 animate-pulse rounded-full bg-white" />Live</span>
        </div>
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/25"><div className="h-full rounded-full bg-white transition-[width] duration-1000" style={{ width: `${pct}%` }} /></div>
        {riders.length > 0 && <div className="mt-3 flex flex-wrap gap-1.5">{riders.map((r) => <span key={r.name} className="rounded-full bg-white/20 px-2.5 py-0.5 text-xs font-medium">{r.name.split(' ')[0]} · {route.stops[r.stop].name}</span>)}</div>}
      </div>
      <div className="grid gap-4 p-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <div className="space-y-3">
          <BusMap route={route} highlightStop={myStop} />
          <div className="grid grid-cols-2 gap-2">
            <a href={`tel:${route.driverPhone.replace(/\s/g, '')}`} className="flex items-center gap-2.5 rounded-2xl border border-border p-3 hover:bg-muted">
              <span className="grid size-9 place-items-center rounded-full bg-success/12 text-success"><Phone className="size-4" /></span>
              <span className="min-w-0"><span className="block truncate text-sm font-medium">{route.driver}</span><span className="block text-[11px] text-muted-foreground">Call driver</span></span>
            </a>
            <button onClick={toggle} disabled={myStop === undefined} className={cn('flex cursor-pointer items-center gap-2.5 rounded-2xl border p-3 text-start transition disabled:cursor-not-allowed disabled:opacity-50', alert ? 'border-brand bg-brand-soft' : 'border-border hover:bg-muted')}>
              <span className={cn('grid size-9 place-items-center rounded-full', alert ? 'bg-brand text-white' : 'bg-muted text-muted-foreground')}>{alert ? <Bell className="size-4" /> : <BellOff className="size-4" />}</span>
              <span className="min-w-0"><span className="block text-sm font-medium">{alert ? 'Alert on' : 'Alert me'}</span><span className="block text-[11px] text-muted-foreground">one stop before</span></span>
            </button>
          </div>
        </div>
        <StopTimeline route={route} s={s} mine={riders.map((r) => r.stop)} />
      </div>
      <p className="border-t border-border px-4 py-2 text-[11px] text-muted-foreground">Live position is simulated in this demo; in production it comes from the bus’s GPS tracker.</p>
    </Card>
  )
}

/** Vertical list of stops: done, the bus between stops, and upcoming with times. */
export function StopTimeline({ route, s, mine = [] }: { route: BusRoute; s: BusState; mine?: number[] }) {
  const last = route.stops.length - 1
  return (
    <ol className="relative">
      {route.stops.map((stop, i) => {
        const done = s.status === 'ARRIVED' || i <= s.segment
        const here = s.status !== 'ARRIVED' && i === s.segment
        const isMine = mine.includes(i)
        return (
          <li key={stop.name} className="relative flex gap-3 pb-3 last:pb-0">
            {i < last && <span className={cn('absolute start-[11px] top-6 h-[calc(100%-1rem)] w-0.5', i < s.segment || s.status === 'ARRIVED' ? 'bg-brand' : 'bg-border')} />}
            <span className={cn('relative z-10 grid size-6 shrink-0 place-items-center rounded-full border-2 text-[10px]', done ? 'border-brand bg-brand text-white' : isMine ? 'border-warning bg-warning/15' : 'border-border bg-card')}>{done ? <Check className="size-3" /> : i === last ? '🏫' : ''}</span>
            <div className="min-w-0 flex-1 pt-0.5">
              <p className={cn('text-[13px] leading-tight', done ? 'text-muted-foreground' : 'font-medium', isMine && 'font-semibold text-foreground')}>{stop.name}{isMine && <span className="ms-1.5 rounded-full bg-warning/15 px-1.5 py-0.5 text-[10px] font-semibold text-warning">Your stop</span>}</p>
              <p className="text-[11px] text-muted-foreground">{stop.time}{!done && s.status !== 'ARRIVED' ? ` · in ${etaMinutes(route, i, s)} min` : ''}</p>
              {here && <p className="mt-1 flex items-center gap-1 text-[11px] font-medium text-brand"><Navigation className="size-3" />Bus is on the way to {route.stops[i + 1].name}</p>}
            </div>
          </li>
        )
      })}
    </ol>
  )
}

/** Every bus at a glance, live — for the office and teachers. */
export function FleetBoard({ routes, selected, onSelect }: { routes: (BusRoute & { riderCount: number })[]; selected?: string; onSelect: (id: string) => void }) {
  return (
    <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
      {routes.map((r) => <FleetRow key={r.id} r={r} active={selected === r.id} onSelect={() => onSelect(r.id)} />)}
    </div>
  )
}
function FleetRow({ r, active, onSelect }: { r: BusRoute & { riderCount: number }; active: boolean; onSelect: () => void }) {
  const s = useBus(r)
  const st = busStatus(r, s)
  return (
    <button onClick={onSelect} className={cn('cursor-pointer rounded-2xl border bg-card p-3 text-start shadow-card transition hover:border-border-strong', active ? 'border-brand ring-2 ring-brand/25' : 'border-border')}>
      <div className="flex items-center gap-2.5">
        <span className={cn('grid size-9 shrink-0 place-items-center rounded-xl', s.status === 'ARRIVED' ? 'bg-success/12 text-success' : 'bg-brand-soft text-brand')}><Bus className="size-4" /></span>
        <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{r.name}</p><p className="truncate text-[11px] text-muted-foreground">{r.vehicleNo} · {r.riderCount}/{r.capacity} riders</p></div>
        <span className={cn('size-2 shrink-0 rounded-full', s.status === 'ARRIVED' ? 'bg-success' : 'animate-pulse bg-brand')} />
      </div>
      <p className="mt-2 truncate text-[12px] font-medium">{st.title}</p>
      <div className="mt-1 flex items-center gap-2"><div className="h-1 flex-1 overflow-hidden rounded-full bg-muted"><div className={cn('h-full rounded-full transition-[width] duration-1000', s.status === 'ARRIVED' ? 'bg-success' : 'bg-brand')} style={{ width: `${Math.round(s.progress * 100)}%` }} /></div><span className="text-[10px] text-muted-foreground">{st.sub}</span></div>
    </button>
  )
}
