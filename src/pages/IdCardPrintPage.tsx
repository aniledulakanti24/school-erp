import { useMemo, useState } from 'react'
import { Navigate, useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Printer } from 'lucide-react'
import { api, qs } from '@/lib/api'
import type { CardRow } from '@/lib/apiTypes'
import { useSession } from '@/lib/session'
import { IdCardBack, IdCardFront, isPortrait } from '@/components/IdCardView'
import { Button, Skeleton } from '@/components/ui'

/** A4 print sheets at true card size: fronts, then backs mirrored per row for double-sided printing. */
export default function IdCardPrintPage() {
  const { me, loading } = useSession()
  const [params] = useSearchParams()
  const batchId = params.get('batch') ?? ''
  const ids = useMemo(() => (params.get('ids') ?? '').split(',').filter(Boolean), [params])
  const [backs, setBacks] = useState(true)
  const [guides, setGuides] = useState(true)
  const { data, isLoading } = useQuery({
    queryKey: ['print-cards', batchId, ids.join(',')],
    queryFn: () => api.get<CardRow[]>(`/idcards${qs({ batchId, status: '' })}`),
    enabled: !!me,
  })
  if (loading) return <div className="p-6"><Skeleton className="h-96" /></div>
  if (!me) return <Navigate to="/login" replace />
  const t = me.tenant
  const inst = { name: t?.name ?? '', shortName: t?.shortName ?? '', city: t?.city ?? '', brandColor: t?.brandColor ?? '#0d9488', country: t?.country ?? '' }
  // explicit selection prints exactly what was chosen; batch printing skips lost / replaced cards
  const cards = (data ?? []).filter((c) => (ids.length ? ids.includes(c.id) : c.status === 'ACTIVE'))
  const groups = [true, false].map((portrait) => ({ portrait, cards: cards.filter((c) => isPortrait(c.templateId) === portrait) })).filter((g) => g.cards.length)

  const pages: { key: string; portrait: boolean; side: 'front' | 'back'; rows: (CardRow | null)[][] }[] = []
  for (const g of groups) {
    const cols = g.portrait ? 3 : 2
    const perPage = g.portrait ? 9 : 10
    for (let i = 0; i < g.cards.length; i += perPage) {
      const chunk = g.cards.slice(i, i + perPage)
      const rows: (CardRow | null)[][] = []
      for (let r = 0; r < chunk.length; r += cols) rows.push([...chunk.slice(r, r + cols), ...Array(Math.max(0, cols - chunk.slice(r, r + cols).length)).fill(null)])
      pages.push({ key: `${g.portrait}-${i}-f`, portrait: g.portrait, side: 'front', rows })
      if (backs) pages.push({ key: `${g.portrait}-${i}-b`, portrait: g.portrait, side: 'back', rows: rows.map((r) => [...r].reverse()) })
    }
  }

  return (
    <div className="min-h-screen bg-slate-200 print:bg-white">
      <style>{'@page { size: A4; margin: 0 } @media print { .sheet { box-shadow: none !important; margin: 0 !important } }'}</style>
      <div className="no-print sticky top-0 z-10 flex flex-wrap items-center gap-3 border-b border-slate-300 bg-white px-4 py-3 text-sm text-slate-900">
        <p className="font-semibold">{cards.length} cards · {pages.length} A4 sheet(s)</p>
        <label className="flex items-center gap-1.5"><input type="checkbox" checked={backs} onChange={(e) => setBacks(e.target.checked)} />Print backs (duplex, flip on long edge)</label>
        <label className="flex items-center gap-1.5"><input type="checkbox" checked={guides} onChange={(e) => setGuides(e.target.checked)} />Cutting guides</label>
        <Button className="ms-auto" onClick={() => window.print()} disabled={!cards.length}><Printer />Print / save as PDF</Button>
      </div>
      {isLoading ? <div className="p-6"><Skeleton className="h-96" /></div> : !cards.length ? <p className="p-10 text-center text-slate-600">No cards to print.</p> : pages.map((p) => (
        <div key={p.key} className="sheet mx-auto my-6 flex flex-col items-center justify-center bg-white shadow-lg" style={{ width: '210mm', height: '297mm', pageBreakAfter: 'always', breakAfter: 'page' }}>
          <div className="grid" style={{ gridTemplateColumns: `repeat(${p.portrait ? 3 : 2}, auto)`, gap: '4mm' }}>
            {p.rows.flat().map((c, i) => (
              <div key={i} style={{ outline: guides ? '0.2mm dashed #94a3b8' : 'none', outlineOffset: '1mm', borderRadius: '3mm' }}>
                {c ? (p.side === 'front' ? <IdCardFront card={c} inst={inst} /> : <IdCardBack card={c} inst={inst} />) : <div style={{ width: p.portrait ? '54mm' : '85.6mm', height: p.portrait ? '85.6mm' : '54mm' }} />}
              </div>
            ))}
          </div>
          <p className="mt-[4mm] text-[7pt] text-slate-400">{inst.name} · {p.side === 'front' ? 'Fronts' : 'Backs (mirrored for duplex)'} · print at 100% scale (“Actual size”), no fit-to-page</p>
        </div>
      ))}
    </div>
  )
}
