// Parent / student app panels that open inside the app: photos, bus, report an absence, PTM booking, report card.
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Bus, CalendarClock, CalendarX2, Heart, Images, ScrollText, Send, Sprout, Trophy } from 'lucide-react'
import { api } from '@/lib/api'
import type { LearnerSummary } from '@/lib/apiTypes'
import { errorMessage } from '@/lib/queries'
import { useFormat, useMe } from '@/lib/session'
import { cn, isoDate } from '@/lib/utils'
import type { CalendarEvent } from '@/types'
import { Skeleton, useToast } from '@/components/ui'
import { RiderCard, type RouteRow } from '@/pages/TransportPage'
import { DEFAULT_DESIGN, reportCardsDocument, type CardData, type Header } from '@/pages/reportcards/print'
import { AppCard, AppEmpty, Sheet } from './shared'

export type FamilyPanel = null | 'photos' | 'bus' | 'absence' | 'ptm'
const input = 'h-11 w-full rounded-lg border border-border-strong bg-card px-3 text-sm'

/** Big buttons at the top of the More tab for things that open inside the app. */
export function FamilyQuick({ guardian, kid, open }: { guardian: boolean; kid: LearnerSummary; open: (p: FamilyPanel) => void }) {
  const nav = useNavigate()
  const { tenant } = useMe()
  const toast = useToast()
  const school = tenant?.type === 'SCHOOL'
  const printCard = async () => {
    try {
      const d = await api.get<{ header: Header; term: 1 | 2; cards: CardData[] }>('/exams/report-cards?term=1')
      const c = d.cards.find((x) => x.learnerId === kid.learner.id)
      if (!c) { toast('The report card is not published yet', 'error'); return }
      const w = window.open('', '_blank'); if (!w) return
      w.document.write(reportCardsDocument([c], d, { ...DEFAULT_DESIGN, ...tenant?.reportCard })); w.document.close()
    } catch (e) { toast(errorMessage(e), 'error') }
  }
  const tiles = [
    { show: true, icon: <Sprout />, label: 'Growth report', hint: 'Strengths and topics to work on', on: () => nav("/growth") },
    { show: school, icon: <Trophy />, label: 'Activities', hint: 'Clubs, sports, results', on: () => nav("/activities") },
    { show: true, icon: <Images />, label: 'Photos', hint: 'Class moments', on: () => open('photos') },
    { show: true, icon: <Bus />, label: guardian ? 'Track the bus' : 'My bus', hint: 'Live arrival time', on: () => open('bus') },
    { show: guardian, icon: <CalendarX2 />, label: 'Report an absence', hint: 'Tell the class teacher', on: () => open('absence') },
    { show: guardian && school, icon: <CalendarClock />, label: 'Book a PTM slot', hint: 'Meet the teacher', on: () => open('ptm') },
    { show: school, icon: <ScrollText />, label: 'Report card', hint: 'Download or print', on: () => void printCard() },
  ].filter((t) => t.show)
  return (
    <div className="grid grid-cols-2 gap-2">{tiles.map((t) => (
      <button key={t.label} onClick={t.on} className="flex flex-col items-start gap-1 rounded-xl border border-border bg-card p-3 text-start shadow-card [&>svg]:size-5 [&>svg]:text-brand">{t.icon}<span className="text-sm font-medium">{t.label}</span><span className="text-[11px] text-muted-foreground">{t.hint}</span></button>))}
    </div>
  )
}

export function FamilyPanels({ panel, kid, onClose }: { panel: FamilyPanel; kid: LearnerSummary; onClose: () => void }) {
  if (panel === 'photos') return <PhotosSheet kid={kid} onClose={onClose} />
  if (panel === 'bus') return <BusSheet kid={kid} onClose={onClose} />
  if (panel === 'absence') return <AbsenceSheet kid={kid} onClose={onClose} />
  if (panel === 'ptm') return <PtmSheet kid={kid} onClose={onClose} />
  return null
}

type Moment = { id: string; date: string; caption: string; image: string; section: string; hearted: boolean; heartCount: number; tagged: { id: string }[] }
function PhotosSheet({ kid, onClose }: { kid: LearnerSummary; onClose: () => void }) {
  const f = useFormat()
  const qc = useQueryClient()
  const q = useQuery({ queryKey: ['moments', 'family'], queryFn: () => api.get<{ feed: Moment[] }>('/moments') })
  const heart = useMutation({ mutationFn: (id: string) => api.post(`/moments/${id}/heart`), onSuccess: () => void qc.invalidateQueries({ queryKey: ['moments'] }) })
  const [only, setOnly] = useState(false)
  const feed = (q.data?.feed ?? []).filter((m) => !only || m.tagged.some((t) => t.id === kid.learner.id))
  return (
    <Sheet title="Photos" onClose={onClose}>
      <div className="mb-3 flex gap-1 text-xs">{[[false, 'Whole class'], [true, `${kid.learner.firstName} only`]].map(([v, l]) => <button key={String(v)} onClick={() => setOnly(v as boolean)} className={cn('rounded-full border px-3 py-1 font-medium', only === v ? 'border-brand bg-brand-soft text-brand' : 'border-border text-muted-foreground')}>{l as string}</button>)}</div>
      {!q.data ? <Skeleton className="h-96" /> : !feed.length ? <AppEmpty icon={<Images />} text="No photos yet." /> : (
        <div className="space-y-3">{feed.slice(0, 30).map((m) => (
          <AppCard key={m.id} className="overflow-hidden">
            <img src={m.image} alt={m.caption} className="aspect-video w-full bg-muted object-cover" loading="lazy" />
            <div className="flex items-center gap-2 px-3 py-2"><div className="min-w-0 flex-1"><p className="text-sm font-medium">{m.caption}</p><p className="text-[11px] text-muted-foreground">{m.section} · {f.date(m.date, { day: 'numeric', month: 'short' })}</p></div>
              <button onClick={() => heart.mutate(m.id)} aria-pressed={m.hearted} aria-label="Like" className="flex items-center gap-1 text-xs text-muted-foreground"><Heart className={cn('size-5', m.hearted && 'fill-danger text-danger')} />{m.heartCount || ''}</button></div>
          </AppCard>))}</div>
      )}
    </Sheet>
  )
}

function BusSheet({ kid, onClose }: { kid: LearnerSummary; onClose: () => void }) {
  const q = useQuery({ queryKey: ['bus-routes'], queryFn: () => api.get<RouteRow[]>('/transport/routes') })
  const route = q.data?.find((r) => r.riderList.some((x) => x.learnerId === kid.learner.id))
  const rider = route?.riderList.find((x) => x.learnerId === kid.learner.id)
  return (
    <Sheet title="School bus" onClose={onClose}>
      {!q.data ? <Skeleton className="h-96" /> : !route || !rider ? <AppEmpty icon={<Bus />} text={`${kid.learner.firstName} is not on a school bus route.`} /> : <RiderCard route={route} rider={rider} />}
    </Sheet>
  )
}

function AbsenceSheet({ kid, onClose }: { kid: LearnerSummary; onClose: () => void }) {
  const f = useFormat()
  const qc = useQueryClient()
  const toast = useToast()
  const today = isoDate(new Date())
  const [b, setB] = useState({ from: today, to: today, reason: '' })
  const list = useQuery({ queryKey: ['absence-notes'], queryFn: () => api.get<{ id: string; learnerId: string; from: string; to: string; reason: string }[]>('/absence-notes') })
  const send = useMutation({ mutationFn: () => api.post('/absence-notes', { learnerId: kid.learner.id, ...b }), onSuccess: () => { toast('The class teacher has been told. The register will show “excused”.', 'success'); void qc.invalidateQueries({ queryKey: ['absence-notes'] }); onClose() }, onError: (e) => toast(errorMessage(e), 'error') })
  const mine = (list.data ?? []).filter((n) => n.learnerId === kid.learner.id)
  return (
    <Sheet title={`${kid.learner.firstName} will be away`} onClose={onClose} footer={<button disabled={!b.reason.trim() || send.isPending} onClick={() => send.mutate()} className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-brand text-[15px] font-semibold text-brand-foreground disabled:opacity-50"><Send className="size-4" />Send to class teacher</button>}>
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-2"><label className="text-xs text-muted-foreground">From<input type="date" min={today} className={input} value={b.from} onChange={(e) => setB({ ...b, from: e.target.value, to: e.target.value > b.to ? e.target.value : b.to })} /></label><label className="text-xs text-muted-foreground">To<input type="date" min={b.from} className={input} value={b.to} onChange={(e) => setB({ ...b, to: e.target.value })} /></label></div>
        <div className="flex flex-wrap gap-1.5">{['Unwell', 'Family function', 'Medical appointment', 'Travelling'].map((r) => <button key={r} onClick={() => setB({ ...b, reason: r })} className={cn('rounded-full border px-3 py-1 text-xs font-medium', b.reason === r ? 'border-brand bg-brand-soft text-brand' : 'border-border-strong text-muted-foreground')}>{r}</button>)}</div>
        <textarea aria-label="Reason" rows={3} className="w-full rounded-lg border border-border-strong bg-card px-3 py-2 text-sm" placeholder="Reason (the teacher sees this)" value={b.reason} onChange={(e) => setB({ ...b, reason: e.target.value })} />
        {mine.length > 0 && <div><p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Sent earlier</p>{mine.map((n) => <p key={n.id} className="text-sm">{f.date(n.from, { day: 'numeric', month: 'short' })}{n.to !== n.from ? ` – ${f.date(n.to, { day: 'numeric', month: 'short' })}` : ''} · {n.reason}</p>)}</div>}
      </div>
    </Sheet>
  )
}

type Slot = { id: string; staffId: string; start: string; minutes: number; teacher: string; mode: string; booking?: { mine: boolean; learnerId?: string } }
function PtmSheet({ kid, onClose }: { kid: LearnerSummary; onClose: () => void }) {
  const f = useFormat()
  const qc = useQueryClient()
  const toast = useToast()
  const cal = useQuery({ queryKey: ['calendar-upcoming'], queryFn: () => api.get<{ upcoming: CalendarEvent[] }>('/calendar') })
  const ev = cal.data?.upcoming.find((e) => e.kind === 'PTM')
  const q = useQuery({ queryKey: ['ptm', ev?.id], queryFn: () => api.get<{ slots: Slot[]; kids: { id: string; teacherId?: string }[] }>(`/ptm/${ev!.id}`), enabled: !!ev })
  const book = useMutation({ mutationFn: (id: string) => api.post(`/ptm/slots/${id}/book`, { learnerId: kid.learner.id, note: '' }), onSuccess: () => { toast('Slot booked. You will get a reminder the day before.', 'success'); void qc.invalidateQueries({ queryKey: ['ptm'] }) }, onError: (e) => toast(errorMessage(e), 'error') })
  const teacherId = q.data?.kids.find((k) => k.id === kid.learner.id)?.teacherId
  const slots = (q.data?.slots ?? []).filter((s) => !teacherId || s.staffId === teacherId)
  const mine = slots.find((s) => s.booking?.mine && s.booking.learnerId === kid.learner.id)
  return (
    <Sheet title="Parent–teacher meeting" onClose={onClose}>
      {!cal.data ? <Skeleton className="h-64" /> : !ev ? <AppEmpty icon={<CalendarClock />} text="No PTM is scheduled right now." /> : !q.data ? <Skeleton className="h-64" /> : (
        <div className="space-y-3">
          <p className="text-sm"><b>{ev.title}</b> · {f.date(ev.date, { weekday: 'long', day: 'numeric', month: 'long' })}</p>
          {mine && <AppCard className="border-success/40 p-3 text-sm"><p className="font-medium text-success">Booked: {f.date(mine.start, { hour: 'numeric', minute: '2-digit' })} with {mine.teacher}</p><p className="text-xs text-muted-foreground">{mine.minutes} minutes · {mine.mode === 'ONLINE' ? 'online' : 'in person'}</p></AppCard>}
          {!slots.length ? <AppEmpty icon={<CalendarClock />} text="The teacher has not opened slots yet." /> : (
            <div className="grid grid-cols-3 gap-2">{slots.map((s) => { const taken = !!s.booking && !s.booking.mine; return (
              <button key={s.id} disabled={taken || !!mine || book.isPending} onClick={() => book.mutate(s.id)} className={cn('rounded-lg border px-2 py-2 text-center text-sm tabular-nums', s.booking?.mine ? 'border-success bg-success/10 text-success' : taken ? 'border-border text-muted-foreground line-through opacity-60' : 'border-border-strong hover:border-brand hover:bg-brand-soft')}>{f.date(s.start, { hour: 'numeric', minute: '2-digit' })}<span className="block text-[10px] text-muted-foreground">{s.teacher.split(' ')[0]}</span></button>) })}</div>
          )}
        </div>
      )}
    </Sheet>
  )
}
