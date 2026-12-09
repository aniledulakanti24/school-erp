// Bus position simulation shared by admin, parent and student views.
// The demo replays the morning run continuously on a short loop so a moving bus is always visible;
// production replaces `simulate` with live GPS from the vehicle tracker (AIS-140 devices in India).
import type { BusRoute } from '@/types'

const toMin = (t: string) => { const [h, m] = t.split(':').map(Number); return h * 60 + m }

export interface BusState { x: number; y: number; segment: number; progress: number; nextStop: number; status: 'EN_ROUTE' | 'ARRIVED' }

/** Position along the route at a moment; `loopSeconds` compresses the run for the demo. */
export function simulate(route: BusRoute, now = Date.now(), loopSeconds = 180): BusState {
  const stops = route.stops
  const start = toMin(stops[0].time)
  const end = toMin(stops[stops.length - 1].time)
  const total = Math.max(1, end - start)
  const cycle = (now / 1000) % (loopSeconds + 20)
  const minute = cycle >= loopSeconds ? end : start + (cycle / loopSeconds) * total
  if (minute >= end) return { x: stops[stops.length - 1].x, y: stops[stops.length - 1].y, segment: stops.length - 1, progress: 1, nextStop: stops.length - 1, status: 'ARRIVED' }
  let i = 0
  while (i < stops.length - 2 && toMin(stops[i + 1].time) <= minute) i++
  const a = stops[i]
  const b = stops[i + 1]
  const span = Math.max(1, toMin(b.time) - toMin(a.time))
  const p = Math.min(1, Math.max(0, (minute - toMin(a.time)) / span))
  return { x: a.x + (b.x - a.x) * p, y: a.y + (b.y - a.y) * p, segment: i, progress: (minute - start) / total, nextStop: i + 1, status: 'EN_ROUTE' }
}

/** Minutes (in route time) until the bus reaches a stop, given the simulated position. */
export function etaMinutes(route: BusRoute, stopIndex: number, state: BusState) {
  const start = toMin(route.stops[0].time)
  const total = toMin(route.stops[route.stops.length - 1].time) - start
  const nowMin = start + state.progress * total
  return Math.max(0, Math.round(toMin(route.stops[stopIndex].time) - nowMin))
}
