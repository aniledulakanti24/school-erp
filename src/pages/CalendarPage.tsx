import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CalendarCheck, CalendarDays, Check, ChevronLeft, ChevronRight, Clock, MapPin, Plus, Trash2, Users, Video } from 'lucide-react'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/queries'
import { useFormat, useMe } from '@/lib/session'
import { cn } from '@/lib/utils'
import type { CalendarEvent, PtmSlot } from '@/types'
import { Avatar, Button, Card, Dialog, Field, Input, PageHeader, Select, Skeleton, useToast } from '@/components/ui'
import { LearnerFace } from '@/components/ChildSwitcher'
import { stagger } from '@/components/motion'

type Kind = CalendarEvent['kind']
const KIND: Record<Kind, { label: string; emoji: string; pill: string; dot: string; tile: string }> = {
  HOLIDAY: { label: 'Holiday', emoji: '🎉', pill: 'bg-danger/10 text-danger border-danger', dot: 'bg-danger', tile: 'bg-danger/10 text-danger' },
  EXAM: { label: 'Exam', emoji: '📝', pill: 'bg-warning/12 text-warning border-warning', dot: 'bg-warning', tile: 'bg-warning/12 text-warning' },
  EVENT: { label: 'Event', emoji: '🎪', pill: 'bg-brand-soft text-brand border-brand', dot: 'bg-brand', tile: 'bg-brand-soft text-brand' },
  PTM: { label: 'Parent–teacher meeting', emoji: '🤝', pill: 'bg-info/10 text-info border-info', dot: 'bg-info', tile: 'bg-info/10 text-info' },
  MEETING: { label: 'Meeting', emoji: '👥', pill: 'bg-muted text-foreground border-muted-foreground', dot: 'bg-muted-foreground', tile: 'bg-muted text-foreground' },
}
type Slot = PtmSlot & { teacher: string; learnerName?: string; booking?: { mine?: boolean; learnerId?: string; note?: string; guardianUserId?: string } }
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const daysUntil = (d: string, today: string) => Math.round((new Date(`${d}T00:00:00`).getTime() - new Date(`${today}T00:00:00`).getTime()) / 86400_000)
const relative = (n: number) => (n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : n < 0 ? 'Ongoing' : n < 7 ? `In ${n} days` : n < 14 ? 'Next week' : `In ${Math.round(n / 7)} weeks`)

/** Academic calendar (holidays, exams, events) and parent–teacher meeting slot booking. */
export default function CalendarPage() {
  const { user } = useMe()
  const f = useFormat()
  const qc = useQueryClient()
  const today = iso(new Date())
  const [month, setMonth] = useState(today.slice(0, 7))
  const [picked, setPicked] = useState<string | null>(null)
  const [hidden, setHidden] = useState<Set<Kind>>(new Set())
  const q = useQuery({ queryKey: ['calendar', month], queryFn: () => api.get<{ events: CalendarEvent[]; upcoming: CalendarEvent[] }>(`/calendar?month=${month}`) })
  const [adding, setAdding] = useState(false)
  const [ptm, setPtm] = useState<CalendarEvent | null>(null)
  const del = useMutation({ mutationFn: (id: string) => api.del(`/calendar/${id}`), onSuccess: () => void qc.invalidateQueries({ queryKey: ['calendar'] }) })
  // plain year/month arithmetic — toISOString() would shift a local midnight into the previous month east of UTC
  const shiftMonth = (n: number) => { const [y, m] = month.split('-').map(Number); const t = y * 12 + (m - 1) + n; setMonth(`${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`); setPicked(null) }
  const first = new Date(`${month}-01T00:00:00`)
  const lead = (first.getDay() + 6) % 7
  const days = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate()
  const trail = (7 - ((lead + days) % 7)) % 7
  const events = (q.data?.events ?? []).filter((e) => !hidden.has(e.kind))
  const on = (d: string) => events.filter((e) => e.date <= d && (e.endDate ?? e.date) >= d)
  const upcoming = q.data?.upcoming ?? []
  const nextPtm = upcoming.find((e) => e.kind === 'PTM')
  const canBook = user.role !== 'STUDENT'
  const counts = (Object.keys(KIND) as Kind[]).map((k) => [k, (q.data?.events ?? []).filter((e) => e.kind === k).length] as const)
  const dayEvents = picked ? on(picked) : []
  const toggle = (k: Kind) => setHidden((h) => { const n = new Set(h); if (n.has(k)) n.delete(k); else n.add(k); return n })

  return (
    <>
      <PageHeader title={user.role === 'GUARDIAN' ? 'Calendar & PTM' : 'Calendar'} crumbs={[{ label: 'Overview' }, { label: 'Calendar' }]} description="Holidays, exams, events and parent–teacher meetings" actions={user.role === 'INST_ADMIN' && <Button onClick={() => setAdding(true)}><Plus />Add to calendar</Button>} />

      {nextPtm && canBook && (
        <div className="anim-rise group relative mb-5 overflow-hidden rounded-3xl bg-gradient-to-r from-brand to-[#7b6cf0] p-5 text-white shadow-card">
          <span className="absolute -right-10 -top-12 size-48 rounded-full bg-white/10" aria-hidden />
          <span className="absolute bottom-[-4rem] right-40 size-32 rounded-full bg-white/10" aria-hidden />
          <div className="relative flex flex-wrap items-center gap-4">
            <div className="grid w-16 place-items-center rounded-2xl bg-white/95 py-2 text-center text-foreground shadow-sm">
              <span className="text-[11px] font-semibold uppercase text-brand">{f.date(nextPtm.date, { month: 'short' })}</span>
              <span className="text-2xl font-bold leading-none">{f.date(nextPtm.date, { day: 'numeric' })}</span>
              <span className="text-[10px] text-muted-foreground">{f.date(nextPtm.date, { weekday: 'short' })}</span>
            </div>
            <div className="min-w-0 flex-1 basis-48">
              <p className="flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-white/80"><span className="size-1.5 animate-pulse rounded-full bg-white" />Next parent–teacher meeting · {relative(daysUntil(nextPtm.date, today))}</p>
              <p className="mt-0.5 text-lg font-semibold sm:text-xl">{nextPtm.title}</p>
              <p className="text-sm text-white/80">{nextPtm.notes || 'Meet the class teacher one-to-one about progress, wellbeing and next steps.'}</p>
            </div>
            <Button className="w-full bg-white text-brand shadow-sm hover:bg-white/90 sm:w-auto" onClick={() => setPtm(nextPtm)}><CalendarCheck />{user.role === 'GUARDIAN' ? 'Book a slot' : 'Slots & bookings'}</Button>
          </div>
        </div>
      )}

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        <Card className="anim-rise overflow-hidden" style={stagger(1)}>
          <div className="flex flex-wrap items-center gap-3 border-b border-border/70 px-5 py-4">
            <div className="flex items-center gap-2">
              <span className="grid size-10 place-items-center rounded-2xl bg-brand-soft text-brand"><CalendarDays className="size-5" /></span>
              <div><p className="text-lg font-semibold leading-tight">{f.date(`${month}-01`, { month: 'long' })}</p><p className="text-xs text-muted-foreground">{month.slice(0, 4)} · {(q.data?.events ?? []).length} entries</p></div>
            </div>
            <div className="ms-auto flex items-center gap-2">
              {month !== today.slice(0, 7) && <Button size="sm" variant="outline" onClick={() => { setMonth(today.slice(0, 7)); setPicked(today) }}>Today</Button>}
              <div className="flex rounded-full border border-border bg-card p-0.5 shadow-sm">
                <button aria-label="Previous month" onClick={() => shiftMonth(-1)} className="grid size-8 place-items-center rounded-full transition-colors hover:bg-muted"><ChevronLeft className="size-4 rtl:rotate-180" /></button>
                <button aria-label="Next month" onClick={() => shiftMonth(1)} className="grid size-8 place-items-center rounded-full transition-colors hover:bg-muted"><ChevronRight className="size-4 rtl:rotate-180" /></button>
              </div>
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5 border-b border-border/70 px-5 py-2.5">{counts.map(([k, n]) => (
            <button key={k} onClick={() => toggle(k)} aria-pressed={!hidden.has(k)} className={cn('flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-all', hidden.has(k) ? 'border-border text-muted-foreground opacity-60 line-through' : 'border-transparent bg-muted/60 hover:bg-muted')}>
              <span className={cn('size-2 rounded-full', KIND[k].dot)} />{k === 'PTM' ? 'PTM' : KIND[k].label}<span className="tabular-nums text-muted-foreground">{n}</span>
            </button>
          ))}</div>
          <div className="grid grid-cols-7 border-b border-border/70 bg-muted/30 text-center text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d, i) => <span key={d} className={cn('py-2', i > 4 && 'text-muted-foreground/70')}>{d}</span>)}</div>
          {!q.data ? <Skeleton className="m-4 h-96" /> : (
            <div key={month} className="anim-rise grid grid-cols-7">
              {Array.from({ length: lead }, (_, i) => <span key={`b${i}`} className="min-h-14 sm:min-h-[5.5rem] border-b border-e border-border/50 bg-muted/20" />)}
              {Array.from({ length: days }, (_, i) => {
                const d = `${month}-${String(i + 1).padStart(2, '0')}`
                const evs = on(d)
                const wk = (lead + i) % 7 > 4
                const holiday = evs.some((e) => e.kind === 'HOLIDAY')
                return (
                  <button key={d} onClick={() => setPicked(d === picked ? null : d)} aria-pressed={d === picked} aria-label={`${f.date(d, { dateStyle: 'full' })}: ${evs.length ? evs.map((e) => e.title).join(', ') : 'nothing scheduled'}`}
                    className={cn('group relative flex min-h-14 sm:min-h-[5.5rem] flex-col gap-1 border-b border-e border-border/50 p-1.5 text-start transition-colors hover:bg-brand-soft/40', wk && 'bg-muted/25', holiday && 'bg-danger/[0.04]', d === picked && 'bg-brand-soft/60 ring-2 ring-inset ring-brand/50')}>
                    <span className={cn('grid size-7 place-items-center rounded-full text-xs font-medium tabular-nums', d === today ? 'bg-brand font-semibold text-white shadow-sm' : d < today ? 'text-muted-foreground' : 'text-foreground')}>{i + 1}</span>
                    <span className="hidden flex-col gap-0.5 sm:flex">{evs.slice(0, 2).map((e) => (
                      <span key={e.id} className={cn('truncate rounded-md border-s-2 px-1.5 py-0.5 text-[10px] font-medium', KIND[e.kind].pill)} title={e.title}>{e.title}</span>
                    ))}{evs.length > 2 && <span className="px-1 text-[10px] font-medium text-muted-foreground">+{evs.length - 2} more</span>}</span>
                    {evs.length > 0 && <span className="flex gap-0.5 px-1 sm:hidden">{evs.slice(0, 3).map((e) => <span key={e.id} className={cn('size-1.5 rounded-full', KIND[e.kind].dot)} />)}</span>}
                  </button>
                )
              })}
              {Array.from({ length: trail }, (_, i) => <span key={`a${i}`} className="min-h-14 sm:min-h-[5.5rem] border-b border-e border-border/50 bg-muted/20" />)}
            </div>
          )}
        </Card>

        <div className="space-y-4">
          {picked && (
            <Card className="anim-rise p-4">
              <div className="mb-3 flex items-center justify-between"><p className="font-semibold">{f.date(picked, { weekday: 'long', day: 'numeric', month: 'long' })}</p><button onClick={() => setPicked(null)} className="text-xs text-muted-foreground hover:text-foreground">Close</button></div>
              {!dayEvents.length ? <p className="rounded-2xl bg-muted/40 py-6 text-center text-sm text-muted-foreground">Nothing scheduled — a regular school day.</p> : (
                <ul className="space-y-2">{dayEvents.map((e, i) => <EventRow key={e.id} e={e} i={i} today={today} canBook={canBook} onPtm={() => setPtm(e)} onDelete={user.role === 'INST_ADMIN' ? () => { if (window.confirm(`Delete “${e.title}”?`)) del.mutate(e.id) } : undefined} />)}</ul>
              )}
            </Card>
          )}
          <Card className="anim-rise p-4" style={stagger(2)}>
            <p className="mb-3 flex items-center gap-2 font-semibold"><Clock className="size-4 text-brand" />Coming up</p>
            {!q.data ? <Skeleton className="h-48" /> : !upcoming.length ? <p className="rounded-2xl bg-muted/40 py-6 text-center text-sm text-muted-foreground">Nothing coming up.</p> : (
              <ul className="space-y-2">{upcoming.map((e, i) => <EventRow key={e.id} e={e} i={i + 3} today={today} canBook={canBook} onPtm={() => setPtm(e)} onDelete={user.role === 'INST_ADMIN' ? () => { if (window.confirm(`Delete “${e.title}”?`)) del.mutate(e.id) } : undefined} />)}</ul>
            )}
          </Card>
        </div>
      </div>
      {adding && <AddEvent onClose={() => setAdding(false)} />}
      {ptm && <PtmDialog ev={ptm} onClose={() => setPtm(null)} />}
    </>
  )
}

function EventRow({ e, i, today, canBook, onPtm, onDelete }: { e: CalendarEvent; i: number; today: string; canBook: boolean; onPtm: () => void; onDelete?: () => void }) {
  const f = useFormat()
  const { user } = useMe()
  const k = KIND[e.kind]
  const n = daysUntil(e.date, today)
  return (
    <li className="anim-rise group flex items-start gap-3 rounded-2xl border border-border/70 p-3 transition-colors hover:border-brand/30 hover:bg-muted/30" style={stagger(i)}>
      <div className={cn('grid w-12 shrink-0 place-items-center rounded-xl py-1.5 text-center', k.tile)}>
        <span className="text-[10px] font-semibold uppercase">{f.date(e.date, { month: 'short' })}</span>
        <span className="text-lg font-bold leading-none">{f.date(e.date, { day: 'numeric' })}</span>
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-semibold leading-snug">{e.title}</p>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-muted-foreground">
          <span>{k.emoji} {k.label}</span>
          {e.endDate && e.endDate !== e.date && <span>till {f.date(e.endDate, { day: 'numeric', month: 'short' })}</span>}
          <span className={cn('font-medium', n <= 1 && n >= 0 && 'text-coral')}>{relative(n)}</span>
        </p>
        {e.kind === 'PTM' && canBook && <Button size="sm" variant="soft" className="mt-2 w-full" onClick={onPtm}><CalendarCheck />{user.role === 'GUARDIAN' ? 'Book a slot' : 'Slots & bookings'}</Button>}
      </div>
      {onDelete && <Button size="icon" variant="ghost" className="opacity-0 transition-opacity group-hover:opacity-100" aria-label={`Delete ${e.title}`} onClick={onDelete}><Trash2 className="size-4" /></Button>}
    </li>
  )
}

function AddEvent({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient()
  const toast = useToast()
  const [b, setB] = useState({ title: '', date: new Date().toISOString().slice(0, 10), endDate: '', kind: 'EVENT', staffOnly: false })
  const save = useMutation({ mutationFn: () => api.post('/calendar', { ...b, audience: b.staffOnly ? ['INST_ADMIN', 'FACULTY'] : b.kind === 'PTM' ? ['INST_ADMIN', 'FACULTY', 'GUARDIAN'] : undefined }), onSuccess: () => { toast('Added'); void qc.invalidateQueries({ queryKey: ['calendar'] }); onClose() }, onError: (e) => toast(errorMessage(e), 'error') })
  return (
    <Dialog open onClose={onClose} title="Add to calendar" footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button loading={save.isPending} onClick={() => save.mutate()}>Add</Button></>}>
      <Field label="Title">{(id) => <Input id={id} value={b.title} onChange={(e) => setB({ ...b, title: e.target.value })} />}</Field>
      <div className="mt-3 grid gap-3 sm:grid-cols-3">
        <Field label="Type">{(id) => <Select id={id} value={b.kind} onChange={(e) => setB({ ...b, kind: e.target.value })}>{['EVENT', 'HOLIDAY', 'EXAM', 'PTM', 'MEETING'].map((k) => <option key={k} value={k}>{k.toLowerCase()}</option>)}</Select>}</Field>
        <Field label="From">{(id) => <Input id={id} type="date" value={b.date} onChange={(e) => setB({ ...b, date: e.target.value })} />}</Field>
        <Field label="To (optional)">{(id) => <Input id={id} type="date" value={b.endDate} onChange={(e) => setB({ ...b, endDate: e.target.value })} />}</Field>
      </div>
      <label className="mt-3 flex items-center gap-2 text-sm"><input type="checkbox" checked={b.staffOnly} onChange={(e) => setB({ ...b, staffOnly: e.target.checked })} />Staff only</label>
    </Dialog>
  )
}

function PtmDialog({ ev, onClose }: { ev: CalendarEvent; onClose: () => void }) {
  const { user } = useMe()
  const f = useFormat()
  const qc = useQueryClient()
  const toast = useToast()
  const key = ['ptm', ev.id]
  const q = useQuery({ queryKey: key, queryFn: () => api.get<{ event: CalendarEvent; slots: Slot[]; kids?: { id: string; name: string; teacherId?: string }[] }>(`/ptm/${ev.id}`) })
  const refresh = () => { void qc.invalidateQueries({ queryKey: key }); void qc.invalidateQueries({ queryKey: ['briefing'] }) }
  const book = useMutation({ mutationFn: ({ id, learnerId }: { id: string; learnerId: string }) => api.post(`/ptm/slots/${id}/book`, { learnerId, note: '' }), onSuccess: () => { toast('Booked — see you there', 'success'); refresh() }, onError: (e) => toast(errorMessage(e), 'error') })
  const cancel = useMutation({ mutationFn: (id: string) => api.del(`/ptm/slots/${id}/book`), onSuccess: () => { toast('Booking cancelled'); refresh() }, onError: (e) => toast(errorMessage(e), 'error') })
  const [gen, setGen] = useState({ from: '09:00', to: '12:00', minutes: 10, mode: 'IN_PERSON' })
  const make = useMutation({ mutationFn: () => api.post<{ created: number }>(`/ptm/${ev.id}/slots`, gen), onSuccess: (r) => { toast(`${r.created} slots opened`, 'success'); refresh() }, onError: (e) => toast(errorMessage(e), 'error') })
  const time = (s: Slot) => s.start.slice(11, 16)
  const part = (s: Slot) => (Number(time(s).slice(0, 2)) < 12 ? 'Morning' : 'Afternoon')
  const booked = q.data?.slots.filter((s) => s.booking).length ?? 0
  const total = q.data?.slots.length ?? 0

  return (
    <Dialog open wide onClose={onClose} title={ev.title} description={`${f.date(ev.date, { dateStyle: 'full' })}${ev.notes ? ` · ${ev.notes}` : ''}`}>
      {!q.data ? <Skeleton className="h-48" /> : user.role === 'GUARDIAN' ? (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2 text-[11px] text-muted-foreground">
            <span className="flex items-center gap-1.5"><span className="size-3 rounded border border-brand/40 bg-card" />Free</span>
            <span className="flex items-center gap-1.5"><span className="size-3 rounded bg-muted" />Taken</span>
            <span className="flex items-center gap-1.5"><Video className="size-3" />Online</span>
            <span className="flex items-center gap-1.5"><MapPin className="size-3" />In person, in the classroom</span>
          </div>
          {(q.data.kids ?? []).map((k, ki) => {
            const slots = q.data!.slots.filter((s) => s.staffId === k.teacherId)
            const mine = slots.find((s) => s.booking?.mine && s.booking.learnerId === k.id)
            const free = slots.filter((s) => !s.booking).length
            const groups = ['Morning', 'Afternoon'].map((p) => [p, slots.filter((s) => part(s) === p)] as const).filter(([, l]) => l.length)
            return (
              <div key={k.id} className="anim-rise rounded-2xl border border-border/70 p-4" style={stagger(ki)}>
                <div className="flex flex-wrap items-center gap-3">
                  <LearnerFace name={k.name} className="size-11" />
                  <div className="min-w-0 flex-1"><p className="font-semibold">{k.name}</p><p className="flex items-center gap-1.5 text-xs text-muted-foreground"><Avatar name={slots[0]?.teacher ?? 'Class teacher'} className="size-4 text-[8px]" />with {slots[0]?.teacher ?? 'the class teacher'}</p></div>
                  {!mine && slots.length > 0 && <span className={cn('rounded-full px-2.5 py-1 text-[11px] font-semibold', free ? 'bg-success/12 text-success' : 'bg-danger/10 text-danger')}>{free ? `${free} of ${slots.length} slots free` : 'Fully booked'}</span>}
                </div>
                {mine ? (
                  <div className="anim-pop mt-3 flex flex-wrap items-center gap-3 rounded-2xl bg-success/10 p-3">
                    <span className="grid size-10 place-items-center rounded-full bg-success text-white"><Check className="size-5" /></span>
                    <div className="min-w-0 flex-1"><p className="text-sm font-semibold text-success">You’re booked</p><p className="text-[13px]"><b className="tabular-nums">{time(mine)}</b> · {mine.minutes} minutes · {mine.mode === 'ONLINE' ? 'online — the link appears here on the day' : 'in person, in the classroom'}</p></div>
                    <Button size="sm" variant="outline" loading={cancel.isPending} onClick={() => cancel.mutate(mine.id)}>Change or cancel</Button>
                  </div>
                ) : !slots.length ? <p className="mt-3 rounded-2xl bg-muted/40 py-5 text-center text-sm text-muted-foreground">The teacher has not opened slots yet. We’ll let you know when they do.</p>
                  : groups.map(([p, list]) => (
                    <div key={p} className="mt-3">
                      <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{p === 'Morning' ? '☀️' : '🌤️'} {p}</p>
                      <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-6">{list.map((s, si) => (
                        <button key={s.id} disabled={!!s.booking || book.isPending} onClick={() => book.mutate({ id: s.id, learnerId: k.id })} style={stagger(si)}
                          className={cn('anim-pop flex items-center justify-center gap-1 rounded-xl border py-2 text-sm font-medium tabular-nums transition-all', s.booking ? 'cursor-not-allowed border-transparent bg-muted text-muted-foreground/60 line-through' : 'border-brand/30 bg-card hover:-translate-y-0.5 hover:border-brand hover:bg-brand hover:text-white hover:shadow-sm active:scale-95')}>
                          {s.mode === 'ONLINE' && <Video className="size-3" />}{time(s)}
                        </button>
                      ))}</div>
                    </div>
                  ))}
              </div>
            )
          })}
          <p className="text-xs text-muted-foreground">Tip: note down two or three questions before the meeting — each slot is short.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {user.role === 'FACULTY' && (
            <div className="flex flex-wrap items-end gap-2 rounded-2xl bg-brand-soft/50 p-3">
              <Field label="From">{(id) => <Input id={id} type="time" value={gen.from} onChange={(e) => setGen({ ...gen, from: e.target.value })} />}</Field>
              <Field label="To">{(id) => <Input id={id} type="time" value={gen.to} onChange={(e) => setGen({ ...gen, to: e.target.value })} />}</Field>
              <Field label="Minutes">{(id) => <Select id={id} value={gen.minutes} onChange={(e) => setGen({ ...gen, minutes: Number(e.target.value) })}>{[5, 10, 15, 20].map((m) => <option key={m} value={m}>{m}</option>)}</Select>}</Field>
              <Field label="Mode">{(id) => <Select id={id} value={gen.mode} onChange={(e) => setGen({ ...gen, mode: e.target.value })}><option value="IN_PERSON">In person</option><option value="ONLINE">Online</option></Select>}</Field>
              <Button loading={make.isPending} onClick={() => make.mutate()}><Plus />Open slots</Button>
            </div>
          )}
          <div className="flex items-center gap-3 rounded-2xl border border-border/70 p-3">
            <span className="grid size-10 place-items-center rounded-2xl bg-info/10 text-info"><Users className="size-5" /></span>
            <div className="flex-1">
              <div className="mb-1 flex justify-between text-sm"><span className="font-medium">{booked} of {total} slots booked</span><span className="tabular-nums text-muted-foreground">{total ? Math.round((booked / total) * 100) : 0}%</span></div>
              <div className="h-2 overflow-hidden rounded-full bg-muted"><div className="anim-fill h-full rounded-full bg-gradient-to-r from-info/70 to-info" style={{ width: `${total ? (booked / total) * 100 : 0}%` }} /></div>
            </div>
          </div>
          <div className="grid gap-1.5 sm:grid-cols-2">{q.data.slots.map((s, i) => (
            <div key={s.id} className={cn('anim-rise flex items-center gap-2.5 rounded-xl border px-3 py-2 text-sm', s.learnerName ? 'border-brand/25 bg-brand-soft/40' : 'border-border/70')} style={stagger(Math.min(i, 12))}>
              <span className="rounded-lg bg-card px-2 py-0.5 font-semibold tabular-nums shadow-sm">{time(s)}</span>
              {user.role === 'INST_ADMIN' && <span className="text-xs text-muted-foreground">{s.teacher}</span>}
              <span className="flex min-w-0 flex-1 items-center gap-1.5 truncate">{s.learnerName ? <><LearnerFace name={s.learnerName} className="size-5" /><b className="truncate font-medium">{s.learnerName}</b></> : <span className="text-muted-foreground">Free</span>}</span>
              {s.mode === 'ONLINE' && <Video className="size-3.5 text-muted-foreground" />}
            </div>
          ))}</div>
        </div>
      )}
    </Dialog>
  )
}
