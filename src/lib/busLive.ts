// Live bus status helpers shared by the tracker, the fleet board and home-screen cards.
import { useEffect, useState } from 'react'
import { etaMinutes, simulate, type BusState } from '@/lib/transport'
import type { BusRoute } from '@/types'

/** The simulated position of a bus, refreshed every second. */
export function useBus(route: BusRoute) {
  const [s, setS] = useState<BusState>(() => simulate(route))
  useEffect(() => { const id = setInterval(() => setS(simulate(route)), 1000); return () => clearInterval(id) }, [route])
  return s
}

/** Plain-language status of a bus relative to one stop. */
export function busStatus(route: BusRoute, s: BusState, stop?: number) {
  const last = route.stops.length - 1
  if (s.status === 'ARRIVED') return { tone: 'success' as const, title: 'Reached school', sub: `Arrived at ${route.stops[last].name}` }
  if (stop === undefined) return { tone: 'brand' as const, title: `Next: ${route.stops[s.nextStop].name}`, sub: `${etaMinutes(route, last, s)} min to school` }
  if (s.nextStop > stop) return { tone: 'success' as const, title: 'On the bus', sub: `${etaMinutes(route, last, s)} min to school` }
  const away = stop - s.segment - 1
  const eta = etaMinutes(route, stop, s)
  if (eta <= 1) return { tone: 'warning' as const, title: 'Arriving now', sub: `at ${route.stops[stop].name} — be at the stop` }
  return { tone: away <= 1 ? 'warning' as const : 'brand' as const, title: `${eta} min away`, sub: away <= 0 ? `Next stop is ${route.stops[stop].name}` : `${away + 1} stops away from ${route.stops[stop].name}` }
}
