import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { IdCard, RotateCw } from 'lucide-react'
import { api } from '@/lib/api'
import type { CardRow } from '@/lib/apiTypes'
import { Button, Card } from '@/components/ui'
import { IdCardBack, IdCardFront, ScaledCard, isPortrait } from '@/components/IdCardView'
import { CardDialog, useInstitution } from '../IdCardsPage'
import { stagger } from '@/components/motion'

/** The learner’s active e-ID card, shown in the wallet with a flip to the back. */
export function EIdSection({ learnerId }: { learnerId: string }) {
  const inst = useInstitution()
  const [flip, setFlip] = useState(false)
  const [open, setOpen] = useState(false)
  const { data } = useQuery({ queryKey: ['idcards', 'wallet'], queryFn: () => api.get<CardRow[]>('/idcards?status=ACTIVE') })
  const card = data?.find((c) => c.holderId === learnerId)
  if (!card) return null
  const portrait = isPortrait(card.templateId)
  return (
    <Card className="anim-rise mb-4 flex flex-wrap items-center gap-6 overflow-hidden bg-gradient-to-br from-brand-soft/70 via-card to-card p-5">
      <button onClick={() => setFlip((f) => !f)} className="tilt cursor-pointer rounded-xl drop-shadow-md" aria-label="Flip the card">
        <span key={String(flip)} className="anim-flip block"><ScaledCard portrait={portrait} width={portrait ? 190 : 300}>{flip ? <IdCardBack card={card} inst={inst} /> : <IdCardFront card={card} inst={inst} />}</ScaledCard></span>
      </button>
      <div className="min-w-52 flex-1 space-y-2">
        <p className="flex items-center gap-2 font-semibold"><IdCard className="size-5 text-brand" />Digital ID card (e-ID)</p>
        <p className="text-sm text-muted-foreground">Show this on your phone at the gate, library or exam hall. The QR code proves it was issued by {inst.name} and is still valid.</p>
        <div className="flex flex-wrap gap-2">{[["🚪", "School gate"], ["📚", "Library"], ["📝", "Exam hall"], ["🚌", "School bus"]].map(([e, l], i) => <span key={l} className="anim-pop flex items-center gap-1.5 rounded-full bg-card px-3 py-1 text-xs font-medium shadow-sm ring-1 ring-border/70" style={stagger(i + 1)}>{e} {l}</span>)}</div>
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground"><span className="size-1.5 animate-pulse rounded-full bg-success" />Active · Card {card.cardNo} · valid to {new Date(card.validUntil).toLocaleDateString()}</p>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={() => setFlip((f) => !f)}><RotateCw />Show {flip ? 'front' : 'back'}</Button>
          <Button size="sm" variant="ghost" onClick={() => setOpen(true)}>Details & report lost</Button>
        </div>
      </div>
      {open && <CardDialog card={card} onClose={() => setOpen(false)} />}
    </Card>
  )
}
