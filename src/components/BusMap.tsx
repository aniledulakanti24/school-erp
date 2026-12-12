import { useEffect, useState } from 'react'
import { simulate, type BusState } from '@/lib/transport'
import type { BusRoute } from '@/types'

/** Schematic live route map (no external map tiles needed). Highlights a rider’s stop when given. */
export function BusMap({ route, highlightStop, onState }: { route: BusRoute; highlightStop?: number; onState?: (s: BusState) => void }) {
  const [state, setState] = useState<BusState>(() => simulate(route))
  useEffect(() => {
    const tick = () => { const s = simulate(route); setState(s); onState?.(s) }
    tick()
    const id = setInterval(tick, 1000)
    return () => clearInterval(id)
  }, [route, onState])
  const pts = route.stops.map((s) => `${s.x},${s.y}`).join(' ')
  return (
    <svg viewBox="0 0 100 62" className="w-full rounded-xl border border-border bg-muted" role="img" aria-label={`Live map of ${route.name}`}>
      <defs>
        <pattern id="grid" width="5" height="5" patternUnits="userSpaceOnUse"><path d="M5 0H0V5" fill="none" stroke="var(--border)" strokeWidth="0.15" /></pattern>
      </defs>
      <rect width="100" height="62" fill="url(#grid)" />
      <polyline points={pts} fill="none" stroke="var(--brand)" strokeOpacity="0.35" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      <polyline points={route.stops.slice(0, state.segment + 1).map((s) => `${s.x},${s.y}`).concat(`${state.x},${state.y}`).join(' ')} fill="none" stroke="var(--brand)" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      {route.stops.map((s, i) => {
        const last = i === route.stops.length - 1
        const hl = i === highlightStop
        return (
          <g key={s.name}>
            <circle cx={s.x} cy={s.y} r={last ? 2.2 : hl ? 1.9 : 1.2} fill={last ? 'var(--brand)' : hl ? 'var(--warning)' : 'var(--card)'} stroke="var(--brand)" strokeWidth="0.5" />
            <text x={i === 0 ? s.x - 2 : last ? s.x + 2 : s.x} y={s.y + (i % 2 ? 5 : -3.4)} textAnchor={i === 0 ? "start" : last ? "end" : "middle"} fontSize="2.9" fill="var(--foreground)" fontWeight={hl || last ? 700 : 400}>{s.name}</text>
            <text x={i === 0 ? s.x - 2 : last ? s.x + 2 : s.x} y={s.y + (i % 2 ? 8 : -6.4)} textAnchor={i === 0 ? "start" : last ? "end" : "middle"} fontSize="2.4" fill="var(--muted-foreground)">{s.time}</text>
          </g>
        )
      })}
      <g transform={`translate(${state.x} ${state.y})`}>
        <circle r="3.2" fill="var(--warning)" opacity="0.25"><animate attributeName="r" values="2.5;4;2.5" dur="1.6s" repeatCount="indefinite" /></circle>
        <rect x="-2.2" y="-1.5" width="4.4" height="3" rx="0.7" fill="#f59e0b" stroke="#78350f" strokeWidth="0.3" />
        <rect x="-1.6" y="-1" width="1.3" height="1" fill="#fff" /><rect x="0.3" y="-1" width="1.3" height="1" fill="#fff" />
      </g>
    </svg>
  )
}
