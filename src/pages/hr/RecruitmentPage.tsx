import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Briefcase, CalendarClock, Mail, Phone, Plus, Star, UserPlus } from 'lucide-react'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/queries'
import { useFormat } from '@/lib/session'
import { cn } from '@/lib/utils'
import { CANDIDATE_LABEL, CANDIDATE_STAGES, type Candidate, type CandidateStage, type JobOpening, type OpeningStatus } from '@/lib/peopleTypes'
import { Avatar, Button, Card, Dialog, EmptyState, Field, Input, PageHeader, Select, Skeleton, useToast } from '@/components/ui'
import { CountUp, stagger } from '@/components/motion'

type Opening = JobOpening & { applicants: number; inProcess: number; hired: number }
type Data = { openings: Opening[]; candidates: Candidate[] }
const STAGE_TONE: Record<CandidateStage, string> = { APPLIED: 'bg-muted text-muted-foreground', SHORTLISTED: 'bg-info/12 text-info', INTERVIEW: 'bg-warning/15 text-warning', OFFERED: 'bg-lilac text-brand', HIRED: 'bg-success/12 text-success', REJECTED: 'bg-danger/10 text-danger' }
const STAGE_EMOJI: Record<CandidateStage, string> = { APPLIED: '📥', SHORTLISTED: '⭐', INTERVIEW: '🗣️', OFFERED: '📨', HIRED: '🎉', REJECTED: '✖️' }
const OPEN_TONE: Record<OpeningStatus, string> = { OPEN: 'bg-success/12 text-success', ON_HOLD: 'bg-warning/15 text-warning', CLOSED: 'bg-muted text-muted-foreground' }
const DEPT_EMOJI = (d: string) => /math/i.test(d) ? '🔢' : /english|language/i.test(d) ? '📖' : /science|lab/i.test(d) ? '🔬' : /sport|physical/i.test(d) ? '⚽' : /support|counsel/i.test(d) ? '💬' : '💼'

/** Recruitment: job openings and a candidate pipeline from application to hire (hired candidates join the staff list). */
export default function RecruitmentPage() {
  const q = useQuery({ queryKey: ['recruitment'], queryFn: () => api.get<Data>('/hr/recruitment') })
  const [params, setParams] = useSearchParams()
  const [opening, setOpening] = useState<string>('all')
  const [adding, setAdding] = useState<'' | 'opening' | 'candidate'>(params.get('new') ? 'opening' : '')
  const [open, setOpen] = useState<string | null>(null)
  if (!q.data) return <><PageHeader title="Recruitment" /><Skeleton className="h-96" /></>
  const d = q.data
  const list = d.candidates.filter((c) => opening === 'all' || c.openingId === opening)
  const active = d.openings.filter((o) => o.status === 'OPEN')
  const counters = [['💼', 'Open positions', active.reduce((s, o) => s + o.positions, 0), 'bg-brand-soft'], ['📥', 'Applicants', d.candidates.length, 'bg-info/10'], ['🗣️', 'Interviews scheduled', d.candidates.filter((c) => c.stage === 'INTERVIEW').length, 'bg-warning/10'], ['🎉', 'Hired', d.candidates.filter((c) => c.stage === 'HIRED').length, 'bg-success/10']] as const
  const close = () => { setAdding(''); if (params.get('new')) setParams({}, { replace: true }) }
  return (
    <>
      <PageHeader title="Recruitment" crumbs={[{ label: 'HR & payroll' }, { label: 'Recruitment' }]} description="Post openings, track every applicant and hire — new hires are added to staff automatically"
        actions={<><Button variant="outline" onClick={() => setAdding('candidate')}><UserPlus />Add applicant</Button><Button onClick={() => setAdding('opening')}><Plus />New opening</Button></>} />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {counters.map(([e, l, n, cls], i) => <div key={l} className={cn('anim-rise flex items-center gap-3 rounded-2xl p-3', cls)} style={stagger(i)}><span className="grid size-10 place-items-center rounded-xl bg-card text-lg shadow-sm">{e}</span><div><p className="text-xl font-semibold tabular-nums"><CountUp value={n} /></p><p className="text-xs text-muted-foreground">{l}</p></div></div>)}
      </div>

      <h2 className="mb-2 text-sm font-semibold">Openings</h2>
      <div className="-mx-1 mb-6 flex gap-3 overflow-x-auto px-1 pb-2">
        <button onClick={() => setOpening('all')} className={cn('shrink-0 cursor-pointer rounded-2xl border px-4 py-3 text-start transition', opening === 'all' ? 'border-brand bg-brand-soft' : 'border-border bg-card hover:border-brand/40')}><p className="text-sm font-semibold">All openings</p><p className="text-xs text-muted-foreground">{d.candidates.length} applicants</p></button>
        {d.openings.map((o, i) => (
          <button key={o.id} onClick={() => setOpening(o.id)} className={cn('anim-rise w-64 shrink-0 cursor-pointer rounded-2xl border p-3 text-start transition', opening === o.id ? 'border-brand bg-brand-soft' : 'border-border bg-card hover:border-brand/40')} style={stagger(i)}>
            <div className="flex items-start gap-2.5">
              <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-muted/70 text-lg">{DEPT_EMOJI(o.department)}</span>
              <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{o.title}</p><p className="truncate text-xs text-muted-foreground">{o.department} · {o.type} · {o.positions} post{o.positions > 1 ? 's' : ''}</p></div>
            </div>
            <div className="mt-2.5 flex items-center gap-2 text-[11px]"><span className={cn('rounded-full px-2 py-0.5 font-semibold', OPEN_TONE[o.status])}>{o.status === 'ON_HOLD' ? 'On hold' : o.status === 'OPEN' ? 'Open' : 'Closed'}</span><span className="text-muted-foreground">{o.applicants} applied · {o.inProcess} in process</span></div>
          </button>
        ))}
      </div>

      {opening !== 'all' && <OpeningBar o={d.openings.find((o) => o.id === opening)!} />}

      <div className="flex gap-3 overflow-x-auto pb-2">
        {CANDIDATE_STAGES.map((s) => { const col = list.filter((c) => c.stage === s); return (
          <div key={s} className="w-60 shrink-0 rounded-2xl bg-muted/40 p-2.5 xl:w-auto xl:min-w-0 xl:flex-1">
            <p className="mb-2 flex items-center gap-1.5 px-1 text-[13px] font-semibold">{STAGE_EMOJI[s]} {CANDIDATE_LABEL[s]}<span className="ms-auto rounded-full bg-card px-2 text-xs tabular-nums text-muted-foreground">{col.length}</span></p>
            <div className="space-y-2">{col.map((c, i) => (
              <button key={c.id} onClick={() => setOpen(c.id)} className="anim-rise lift w-full cursor-pointer rounded-xl border border-border/70 bg-card p-3 text-start shadow-sm" style={stagger(i)}>
                <div className="flex items-center gap-2"><Avatar name={c.name} className="size-7 text-[10px]" /><p className="min-w-0 flex-1 truncate text-sm font-medium">{c.name}</p>{c.rating && <span className="flex items-center gap-0.5 text-[11px] text-amber-500"><Star className="size-3 fill-current" />{c.rating}</span>}</div>
                <p className="mt-1 truncate text-xs text-muted-foreground">{d.openings.find((o) => o.id === c.openingId)?.title}</p>
                <p className="mt-1 text-[11px] text-muted-foreground">{c.experience} yr{c.experience === 1 ? '' : 's'} · {c.qualification}</p>
                {c.interviewOn && c.stage === 'INTERVIEW' && <p className="mt-1.5 flex items-center gap-1 text-[11px] font-medium text-warning"><CalendarClock className="size-3" />{c.interviewOn.replace('T', ' · ')}</p>}
              </button>
            ))}{!col.length && <p className="px-1 py-4 text-center text-xs text-muted-foreground">No one here</p>}</div>
          </div>
        ) })}
      </div>
      {list.some((c) => c.stage === 'REJECTED') && <p className="mt-2 text-xs text-muted-foreground">{list.filter((c) => c.stage === 'REJECTED').length} not selected (hidden from the board — open an applicant to review)</p>}

      {adding === 'opening' && <OpeningDialog onClose={close} />}
      {adding === 'candidate' && <CandidateDialog openings={d.openings.filter((o) => o.status !== 'CLOSED')} preset={opening === 'all' ? undefined : opening} onClose={close} />}
      {open && <CandidatePanel c={d.candidates.find((c) => c.id === open)!} opening={d.openings.find((o) => o.id === d.candidates.find((c) => c.id === open)?.openingId)} onClose={() => setOpen(null)} />}
    </>
  )
}

function OpeningBar({ o }: { o: Opening }) {
  const f = useFormat()
  const qc = useQueryClient()
  const toast = useToast()
  const set = useMutation({ mutationFn: (status: OpeningStatus) => api.put(`/hr/recruitment/openings/${o.id}`, { status }), onSuccess: () => { toast('Opening updated'); void qc.invalidateQueries({ queryKey: ['recruitment'] }) }, onError: (e) => toast(errorMessage(e), 'error') })
  return (
    <Card className="mb-4 flex flex-wrap items-center gap-3 p-4">
      <Briefcase className="size-5 text-brand" />
      <div className="min-w-0 flex-1"><p className="font-semibold">{o.title}</p><p className="text-xs text-muted-foreground">{o.description} · posted {f.date(o.postedOn, { day: 'numeric', month: 'short' })} · closes {f.date(o.closesOn, { day: 'numeric', month: 'short' })}</p></div>
      <Select aria-label="Opening status" className="w-auto" value={o.status} onChange={(e) => set.mutate(e.target.value as OpeningStatus)}><option value="OPEN">Open</option><option value="ON_HOLD">On hold</option><option value="CLOSED">Closed</option></Select>
    </Card>
  )
}

function OpeningDialog({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient()
  const toast = useToast()
  const [b, setB] = useState({ title: '', department: '', positions: 1, type: 'Full-time' as JobOpening['type'], closesOn: '', description: '' })
  const save = useMutation({ mutationFn: () => api.post('/hr/recruitment/openings', b), onSuccess: () => { toast('Opening posted'); void qc.invalidateQueries({ queryKey: ['recruitment'] }); onClose() }, onError: (e) => toast(errorMessage(e), 'error') })
  return (
    <Dialog open onClose={onClose} title="New opening" footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button loading={save.isPending} onClick={() => save.mutate()}>Post opening</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Job title">{(id) => <Input id={id} placeholder="e.g. TGT Science" value={b.title} onChange={(e) => setB({ ...b, title: e.target.value })} />}</Field>
        <Field label="Department">{(id) => <Input id={id} placeholder="e.g. Science" value={b.department} onChange={(e) => setB({ ...b, department: e.target.value })} />}</Field>
        <Field label="Positions">{(id) => <Input id={id} type="number" min={1} value={b.positions} onChange={(e) => setB({ ...b, positions: Number(e.target.value) })} />}</Field>
        <Field label="Type">{(id) => <Select id={id} value={b.type} onChange={(e) => setB({ ...b, type: e.target.value as JobOpening['type'] })}><option>Full-time</option><option>Part-time</option><option>Contract</option></Select>}</Field>
        <Field label="Applications close">{(id) => <Input id={id} type="date" value={b.closesOn} onChange={(e) => setB({ ...b, closesOn: e.target.value })} />}</Field>
      </div>
      <Field label="What the role involves" className="mt-3">{(id) => <textarea id={id} rows={3} className="w-full rounded-lg border border-border bg-card p-2 text-sm" value={b.description} onChange={(e) => setB({ ...b, description: e.target.value })} />}</Field>
    </Dialog>
  )
}

function CandidateDialog({ openings, preset, onClose }: { openings: Opening[]; preset?: string; onClose: () => void }) {
  const qc = useQueryClient()
  const toast = useToast()
  const [b, setB] = useState({ openingId: preset ?? openings[0]?.id ?? '', name: '', email: '', phone: '', experience: 0, qualification: '', source: 'Website' as Candidate['source'] })
  const save = useMutation({ mutationFn: () => api.post('/hr/recruitment/candidates', b), onSuccess: () => { toast('Applicant added'); void qc.invalidateQueries({ queryKey: ['recruitment'] }); onClose() }, onError: (e) => toast(errorMessage(e), 'error') })
  return (
    <Dialog open onClose={onClose} title="Add applicant" footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button loading={save.isPending} onClick={() => save.mutate()}>Add</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Opening" className="sm:col-span-2">{(id) => <Select id={id} value={b.openingId} onChange={(e) => setB({ ...b, openingId: e.target.value })}>{openings.map((o) => <option key={o.id} value={o.id}>{o.title}</option>)}</Select>}</Field>
        <Field label="Full name">{(id) => <Input id={id} value={b.name} onChange={(e) => setB({ ...b, name: e.target.value })} />}</Field>
        <Field label="Qualification">{(id) => <Input id={id} placeholder="e.g. M.Sc., B.Ed." value={b.qualification} onChange={(e) => setB({ ...b, qualification: e.target.value })} />}</Field>
        <Field label="Email">{(id) => <Input id={id} type="email" value={b.email} onChange={(e) => setB({ ...b, email: e.target.value })} />}</Field>
        <Field label="Phone">{(id) => <Input id={id} value={b.phone} onChange={(e) => setB({ ...b, phone: e.target.value })} />}</Field>
        <Field label="Experience (years)">{(id) => <Input id={id} type="number" min={0} value={b.experience} onChange={(e) => setB({ ...b, experience: Number(e.target.value) })} />}</Field>
        <Field label="Source">{(id) => <Select id={id} value={b.source} onChange={(e) => setB({ ...b, source: e.target.value as Candidate['source'] })}>{['Website', 'Referral', 'Job portal', 'Walk-in', 'Campus drive'].map((s) => <option key={s}>{s}</option>)}</Select>}</Field>
      </div>
    </Dialog>
  )
}

function CandidatePanel({ c, opening, onClose }: { c: Candidate; opening?: Opening; onClose: () => void }) {
  const f = useFormat()
  const qc = useQueryClient()
  const toast = useToast()
  const [note, setNote] = useState('')
  const [when, setWhen] = useState(c.interviewOn ?? '')
  const upd = useMutation({ mutationFn: (b: { stage?: CandidateStage; interviewOn?: string | null; rating?: number; note?: string }) => api.put<Candidate>(`/hr/recruitment/candidates/${c.id}`, b), onSuccess: (_r, b) => { toast(b.stage === 'HIRED' ? `${c.name} hired and added to staff 🎉` : 'Saved'); setNote(''); void qc.invalidateQueries({ queryKey: ['recruitment'] }); if (b.stage === 'HIRED') void qc.invalidateQueries({ queryKey: ['staff'] }) }, onError: (e) => toast(errorMessage(e), 'error') })
  const idx = CANDIDATE_STAGES.indexOf(c.stage)
  const next = idx >= 0 && idx < CANDIDATE_STAGES.length - 1 ? CANDIDATE_STAGES[idx + 1] : null
  return (
    <Dialog open onClose={onClose} title={c.name} description={`${opening?.title ?? ''} · applied ${f.date(c.appliedOn, { day: 'numeric', month: 'short' })} via ${c.source}`} wide
      footer={<>{c.stage !== 'REJECTED' && c.stage !== 'HIRED' && <Button variant="outline" className="text-danger" onClick={() => upd.mutate({ stage: 'REJECTED' })}>Not selected</Button>}{next && <Button loading={upd.isPending} onClick={() => upd.mutate({ stage: next })}>Move to {CANDIDATE_LABEL[next]}</Button>}</>}>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <span className={cn('rounded-full px-2.5 py-1 text-xs font-semibold', STAGE_TONE[c.stage])}>{STAGE_EMOJI[c.stage]} {CANDIDATE_LABEL[c.stage]}</span>
        {c.email && <a href={`mailto:${c.email}`} className="flex items-center gap-1 rounded-full bg-muted px-2.5 py-1 text-xs hover:bg-muted/70"><Mail className="size-3" />{c.email}</a>}
        {c.phone && <a href={`tel:${c.phone}`} className="flex items-center gap-1 rounded-full bg-muted px-2.5 py-1 text-xs hover:bg-muted/70"><Phone className="size-3" />{c.phone}</a>}
        <span className="rounded-full bg-muted px-2.5 py-1 text-xs">{c.experience} yrs · {c.qualification}</span>
      </div>
      <div className="mb-4 flex gap-1.5">{CANDIDATE_STAGES.map((s, i) => <span key={s} className={cn('h-1.5 flex-1 rounded-full', i <= idx ? 'bg-brand' : 'bg-muted')} title={CANDIDATE_LABEL[s]} />)}</div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Interview">{(id) => <div className="flex gap-2"><Input id={id} type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} /><Button variant="outline" onClick={() => upd.mutate({ interviewOn: when || null, ...(when && c.stage === 'SHORTLISTED' ? { stage: 'INTERVIEW' as const } : {}) })}>Save</Button></div>}</Field>
        <div><p className="mb-1.5 text-sm font-medium">Rating</p><div className="flex gap-1">{[1, 2, 3, 4, 5].map((n) => <button key={n} onClick={() => upd.mutate({ rating: n })} aria-label={`${n} stars`} className="cursor-pointer"><Star className={cn('size-6 transition', (c.rating ?? 0) >= n ? 'fill-amber-400 text-amber-400' : 'text-muted-foreground/40 hover:text-amber-400')} /></button>)}</div></div>
      </div>
      <Field label="Add a note" className="mt-4">{(id) => <div className="flex gap-2"><Input id={id} placeholder="Interview feedback, reference check, salary discussed…" value={note} onChange={(e) => setNote(e.target.value)} /><Button variant="outline" disabled={!note.trim()} onClick={() => upd.mutate({ note })}>Add</Button></div>}</Field>
      {c.notes.length > 0 ? <ul className="mt-4 space-y-2">{c.notes.map((n, i) => <li key={i} className="rounded-xl bg-muted/40 px-3 py-2 text-[13px]"><p>{n.text}</p><p className="mt-0.5 text-[11px] text-muted-foreground">{n.by} · {f.date(n.at, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</p></li>)}</ul> : <EmptyState title="No notes yet" />}
    </Dialog>
  )
}
