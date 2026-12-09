import { useState, type ReactNode } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Bike, BookOpenText, Check, CircleDashed, Clock, Eye, EyeOff, HeartHandshake, NotebookPen, Palette, Plus, Puzzle, Sprout } from 'lucide-react'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/queries'
import { useFormat, useMe } from '@/lib/session'
import { cn } from '@/lib/utils'
import { BANDS, DOMAINS, type Band } from '@/lib/earlyYears'
import type { DevDomain, Observation } from '@/types'
import { DataTable } from '@/components/DataTable'
import { KidPicker, useKids } from '@/components/KidPicker'
import { Badge, Button, Card, EmptyState, Field, PageHeader, Progress, Select, Skeleton, Tabs, useToast } from '@/components/ui'

type Status = 'NOT_YET' | 'EMERGING' | 'ACHIEVED'
type ClassView = { sections: { id: string; name: string }[]; sectionId: string; rows: { learnerId: string; name: string; band: Band; byDomain: Record<DevDomain, number>; observations: number; notYet: number }[] }
type ChildView = {
  learner: { id: string; name: string; age: number; section: string; grade: number }; band: Band
  domains: { id: DevDomain; label: string; hint: string; achieved: number; emerging: number; total: number }[]
  items: { id: string; domain: DevDomain; text: string; status: Status | null; at?: string }[]
  observations: Observation[]; readiness: { week: number; theme: string; domains: DevDomain[] }[] | null
}
const ST: { id: Status; label: string; cls: string }[] = [{ id: 'NOT_YET', label: 'Not yet', cls: 'border-danger/40 bg-danger/10 text-danger' }, { id: 'EMERGING', label: 'Emerging', cls: 'border-warning/40 bg-warning/15 text-warning' }, { id: 'ACHIEVED', label: 'Achieved', cls: 'border-success/40 bg-success/12 text-success' }]

/** Foundational-stage development across the five NCF-FS domains: milestone checklists by age and teacher observations. */
export default function DevelopmentPage() {
  const { user } = useMe()
  const family = user.role === 'GUARDIAN' || user.role === 'STUDENT'
  const { kids } = useKids()
  const [kid, setKid] = useState('')
  const [child, setChild] = useState<string | null>(null)
  if (family) { const id = kid || kids[0]?.id; return <><PageHeader title="Growth & development" crumbs={[{ label: 'My children' }, { label: 'Development' }]} description="How your child is growing across the five areas of the foundational stage (NEP 2020)" /><KidPicker kids={kids} value={id ?? ''} onChange={setKid} />{id ? <Child id={id} readOnly /> : <Skeleton className="h-64" />}</> }
  if (child) return <><Button variant="outline" className="mb-3" onClick={() => setChild(null)}><ArrowLeft />Class</Button><Child id={child} /></>
  return <ClassOverview onOpen={setChild} />
}

function ClassOverview({ onOpen }: { onOpen: (id: string) => void }) {
  const [sectionId, setSection] = useState<string>()
  const q = useQuery({ queryKey: ['development', 'class', sectionId], queryFn: () => api.get<ClassView>(`/development${sectionId ? `?sectionId=${sectionId}` : ''}`) })
  if (!q.data) return <Skeleton className="h-96" />
  const v = q.data
  return (
    <>
      <PageHeader title="Development" crumbs={[{ label: 'Early years' }, { label: 'Development' }]} description="Milestones by age across the five NCF-FS domains, with your observations — they feed the Holistic Progress Card" />
      <Field className="mb-4 max-w-xs" label="Class">{(id) => <Select id={id} value={v.sectionId} onChange={(e) => setSection(e.target.value)}>{v.sections.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>}</Field>
      <DataTable rows={v.rows} rowKey={(r) => r.learnerId} searchPlaceholder="Search children" onRowClick={(r) => onOpen(r.learnerId)} exportName="development"
        tabs={[{ id: 'all', label: 'All', test: () => true }, { id: 'help', label: 'Needs support', test: (r) => r.notYet >= 3 }, { id: 'noobs', label: 'No observations', test: (r) => !r.observations }]}
        columns={[
          { key: 'n', header: 'Child', cell: (r) => <div><p className="font-medium">{r.name}</p><p className="text-xs text-muted-foreground">age {r.band}</p></div>, value: (r) => r.name },
          ...DOMAINS.map((d) => ({ key: d.id, header: d.label.split(' ')[0], hideBelow: 'md' as const, cell: (r: ClassView['rows'][number]) => <div className="flex min-w-16 items-center gap-1"><Progress className="flex-1" value={r.byDomain[d.id]} tone={r.byDomain[d.id] >= 67 ? 'success' : r.byDomain[d.id] >= 34 ? 'warning' : 'danger'} /><span className="w-8 text-right text-[11px] tabular-nums">{r.byDomain[d.id]}%</span></div>, value: (r: ClassView['rows'][number]) => r.byDomain[d.id] })),
          { key: 'o', header: 'Notes', cell: (r) => r.observations || '—', value: (r) => r.observations },
          { key: 'ny', header: 'Not yet', cell: (r) => r.notYet ? <Badge variant={r.notYet >= 3 ? 'danger' : 'outline'}>{r.notYet}</Badge> : '—', value: (r) => r.notYet },
        ]} />
    </>
  )
}

function Child({ id, readOnly }: { id: string; readOnly?: boolean }) {
  const f = useFormat()
  const qc = useQueryClient()
  const toast = useToast()
  const [band, setBand] = useState<Band | ''>('')
  const q = useQuery({ queryKey: ['development', id, band], queryFn: () => api.get<ChildView>(`/development?learnerId=${id}${band ? `&band=${band}` : ''}`) })
  const refresh = () => qc.invalidateQueries({ queryKey: ['development'] })
  const mark = useMutation({ mutationFn: (b: { milestoneId: string; status: Status | null }) => api.put(`/development/${id}/milestone`, b), onSuccess: refresh, onError: (e) => toast(errorMessage(e), 'error') })
  const [obs, setObs] = useState({ domain: 'SOCIO_EMOTIONAL' as DevDomain, note: '', shared: true })
  const addObs = useMutation({ mutationFn: () => api.post(`/development/${id}/observations`, obs), onSuccess: () => { toast(obs.shared ? 'Observation saved and shared with the family' : 'Observation saved (staff only)'); setObs({ ...obs, note: '' }); void refresh() }, onError: (e) => toast(errorMessage(e), 'error') })
  if (!q.data) return <Skeleton className="h-96" />
  const v = q.data
  return (
    <>
      {!readOnly && <PageHeader title={v.learner.name} crumbs={[{ label: 'Development' }, { label: v.learner.name }]} description={`${v.learner.section} · age ${v.learner.age}`} />}
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <span className="text-sm font-medium text-muted-foreground">Milestones for</span>
        <Tabs value={v.band} onChange={(b) => setBand(b)} items={BANDS.map((b) => ({ value: b.id, label: b.label.replace(/\s*\(.*\)/, '') }))} />
        <span className="text-xs text-muted-foreground">{BANDS.find((b) => b.id === v.band)?.label.match(/\((.*)\)/)?.[1]}</span>
      </div>
      <div className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">{v.domains.map((d) => {
        const pct = Math.round((d.achieved / Math.max(1, d.total)) * 100)
        const look = DOMAIN_LOOK[d.id]
        return (
          <Card key={d.id} className="flex flex-col p-4">
            <div className="flex items-start justify-between gap-2">
              <span className={cn('flex size-10 items-center justify-center rounded-xl [&_svg]:size-5', look.tone)}>{look.icon}</span>
              <Ring pct={pct} color={look.ring} />
            </div>
            <p className="mt-3 text-sm font-semibold leading-snug">{d.label}</p>
            <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{d.hint}</p>
            <p className="mt-auto pt-2 text-xs"><b className="text-success">{d.achieved}</b> achieved · <b className="text-warning">{d.emerging}</b> emerging · of {d.total}</p>
          </Card>
        )
      })}
      </div>
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="space-y-4">
          {DOMAINS.map((d) => { const items = v.items.filter((i) => i.domain === d.id); if (!items.length) return null; const look = DOMAIN_LOOK[d.id]; return (
            <Card key={d.id} className="p-5">
              <p className="mb-3 flex items-center gap-2.5 text-[15px] font-semibold"><span className={cn('flex size-8 items-center justify-center rounded-lg [&_svg]:size-4', look.tone)}>{look.icon}</span>{d.label}</p>
              <ul className="space-y-2">{items.map((i) => (
                <li key={i.id} className="flex flex-wrap items-center gap-3 rounded-xl bg-muted/40 px-3 py-2.5 text-sm">
                  <StatusDot status={i.status} />
                  <span className="min-w-40 flex-1">{i.text}</span>
                  {readOnly ? <span className={cn('rounded-full px-2.5 py-0.5 text-xs font-medium', i.status === 'ACHIEVED' ? 'bg-success/10 text-success' : i.status === 'EMERGING' ? 'bg-warning/15 text-warning' : i.status === 'NOT_YET' ? 'bg-brand-soft text-brand' : 'bg-muted text-muted-foreground')}>{i.status === 'ACHIEVED' ? 'Achieved' : i.status === 'EMERGING' ? 'Emerging' : i.status === 'NOT_YET' ? 'Working on it' : 'Not checked yet'}</span>
                    : <div className="flex gap-1 rounded-full bg-card p-0.5">{ST.map((s) => <button key={s.id} onClick={() => mark.mutate({ milestoneId: i.id, status: i.status === s.id ? null : s.id })} aria-pressed={i.status === s.id} className={cn('rounded-full border px-2.5 py-0.5 text-xs font-medium', i.status === s.id ? s.cls : 'border-transparent text-muted-foreground hover:bg-muted')}>{s.label}</button>)}</div>}
                </li>))}</ul>
            </Card>) })}
          {!v.items.length && <Card><EmptyState title="No milestones for this age band" /></Card>}
        </div>
        <div className="space-y-4">
          <Card className="p-5">
            <p className="mb-3 flex items-center gap-2 text-[15px] font-semibold"><NotebookPen className="size-4 text-brand" />Teacher observations</p>
            {!readOnly && <form className="mb-4 space-y-2" onSubmit={(e) => { e.preventDefault(); addObs.mutate() }}>
              <Select aria-label="Area" value={obs.domain} onChange={(e) => setObs({ ...obs, domain: e.target.value as DevDomain })}>{DOMAINS.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}</Select>
              <textarea aria-label="What you saw" className="min-h-20 w-full rounded-xl border bg-background p-2.5 text-sm" placeholder="What did you see the child do or say?" value={obs.note} onChange={(e) => setObs({ ...obs, note: e.target.value })} />
              <div className="flex items-center gap-2"><label className="flex flex-1 items-center gap-2 text-sm"><input type="checkbox" checked={obs.shared} onChange={(e) => setObs({ ...obs, shared: e.target.checked })} />Share with family</label><Button size="sm" loading={addObs.isPending} disabled={!obs.note.trim()}><Plus />Add</Button></div>
            </form>}
            {!v.observations.length ? (
              <div className="flex flex-col items-center gap-2 rounded-2xl bg-brand-soft/50 px-4 py-6 text-center"><span className="flex size-11 items-center justify-center rounded-full bg-card text-brand shadow-card"><NotebookPen className="size-5" /></span><p className="text-sm font-medium">No observations yet</p><p className="text-xs text-muted-foreground">Notes from the teacher about what your child did or said will appear here.</p></div>
            ) : <ul className="space-y-2.5">{v.observations.map((o) => { const look = DOMAIN_LOOK[o.domain]; return (
              <li key={o.id} className="rounded-xl bg-muted/50 p-3 text-sm">
                <p className="mb-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground"><span className={cn('rounded-full px-2 py-0.5 font-medium', look.tone)}>{DOMAINS.find((d) => d.id === o.domain)?.label}</span>{f.date(o.date)} · {o.by}{!readOnly && (o.shared ? <Eye className="size-3" /> : <EyeOff className="size-3" />)}</p>
                {o.note}
              </li>) })}</ul>}
          </Card>
          {v.readiness && (
            <Card className="p-5">
              <p className="flex items-center gap-2 text-[15px] font-semibold"><Sprout className="size-4 text-success" />Vidya Pravesh</p>
              <p className="mb-3 text-xs text-muted-foreground">NCERT’s 12-week play-based start to Grade 1</p>
              <ol className="space-y-1.5 text-sm">{v.readiness.map((w) => <li key={w.week} className="flex items-center gap-2.5"><span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-brand-soft text-[11px] font-semibold text-brand">{w.week}</span>{w.theme}</li>)}</ol>
            </Card>
          )}
        </div>
      </div>
    </>
  )
}

const DOMAIN_LOOK: Record<DevDomain, { icon: ReactNode; tone: string; ring: string }> = {
  PHYSICAL: { icon: <Bike />, tone: 'bg-success/10 text-success', ring: 'var(--success)' },
  SOCIO_EMOTIONAL: { icon: <HeartHandshake />, tone: 'bg-coral-soft text-coral', ring: 'var(--coral)' },
  LANGUAGE: { icon: <BookOpenText />, tone: 'bg-brand-soft text-brand', ring: 'var(--brand)' },
  COGNITIVE: { icon: <Puzzle />, tone: 'bg-lilac/20 text-lilac', ring: 'var(--lilac)' },
  CULTURAL: { icon: <Palette />, tone: 'bg-warning/15 text-warning', ring: 'var(--warning)' },
}

function Ring({ pct, color }: { pct: number; color: string }) {
  const r = 16, c = 2 * Math.PI * r
  return (
    <span className="relative flex size-11 items-center justify-center" aria-label={`${pct}% achieved`}>
      <svg viewBox="0 0 40 40" className="absolute inset-0 -rotate-90"><circle cx="20" cy="20" r={r} fill="none" stroke="var(--muted)" strokeWidth="4" /><circle cx="20" cy="20" r={r} fill="none" stroke={color} strokeWidth="4" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - pct / 100)} /></svg>
      <span className="text-[11px] font-semibold tabular-nums">{pct}%</span>
    </span>
  )
}

function StatusDot({ status }: { status: Status | null }) {
  if (status === 'ACHIEVED') return <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-success text-white"><Check className="size-3.5" /></span>
  if (status === 'EMERGING') return <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-warning/20 text-warning"><Clock className="size-3.5" /></span>
  if (status === 'NOT_YET') return <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-brand-soft text-brand"><CircleDashed className="size-3.5" /></span>
  return <span className="size-6 shrink-0 rounded-full border-2 border-dashed border-border" />
}
