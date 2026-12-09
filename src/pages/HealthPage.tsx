import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckCircle2, Droplet, Eye, HeartPulse, Plus, Ruler, Scale, Stethoscope, Syringe } from 'lucide-react'
import { cn } from '@/lib/utils'
import { api } from '@/lib/api'
import type { Dashboard } from '@/lib/apiTypes'
import { errorMessage, useAcademics } from '@/lib/queries'
import { useFormat, useMe } from '@/lib/session'
import type { HealthRecord, Incident } from '@/types'
import { DataTable } from '@/components/DataTable'
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Dialog, EmptyState, Field, Input, PageHeader, Select, Skeleton, Tabs, useToast } from '@/components/ui'
import { ChildSwitcher, toSwitchKid } from '@/components/ChildSwitcher'
import { CountUp, stagger } from '@/components/motion'

type Row = { learnerId: string; name: string; bloodGroup: string; allergies: string[]; conditions: string[]; lastCheckup: string | null; bmi: number | null; visits30: number }
type Full = HealthRecord & { name: string; bloodGroup: string; dob: string; canEdit: boolean }
type IncRow = Incident & { learnerName: string; section: string }

/** Health & infirmary records, and the discipline / incident log. */
export default function HealthPage() {
  const { user } = useMe()
  const staff = user.role === 'INST_ADMIN' || user.role === 'FACULTY'
  const [tab, setTab] = useState<'health' | 'incidents'>('health')
  return (
    <>
      <PageHeader title="Health & conduct" crumbs={[{ label: 'Learner records' }, { label: 'Health & conduct' }]} description="Allergies, check-ups and infirmary visits; incidents handled with a restorative approach" />
      <Tabs className="mb-4" value={tab} onChange={setTab} items={[{ value: 'health', label: 'Health' }, { value: 'incidents', label: 'Incidents' }]} />
      {tab === 'health' ? (staff ? <ClassHealth /> : <MyHealth />) : <Incidents staff={staff} />}
    </>
  )
}

function MyHealth() {
  const { user } = useMe()
  const dash = useQuery({ queryKey: ['dashboard'], queryFn: () => api.get<Dashboard>('/dashboard'), enabled: user.role === 'GUARDIAN' })
  const kids = dash.data?.kind === 'guardian' ? dash.data.children.map((c) => c.learner) : []
  const [kid, setKid] = useState('')
  const id = user.role === 'STUDENT' ? user.personId! : kid || kids[0]?.id
  return <><ChildSwitcher className="mb-4" kids={kids.map(toSwitchKid)} value={id ?? ''} onChange={setKid} />{id ? <Record id={id} /> : <Skeleton className="h-64" />}</>
}

function ClassHealth() {
  const { user } = useMe()
  const academics = useAcademics()
  const sections = (academics.data?.sections ?? []).filter((s) => s.learnerCount > 0 && (user.role === 'INST_ADMIN' || s.classTeacherId === user.personId))
  const [sid, setSid] = useState('')
  const sectionId = sid || sections[0]?.id || ''
  const q = useQuery({ queryKey: ['health', sectionId], queryFn: () => api.get<Row[]>(`/health?sectionId=${sectionId}`), enabled: !!sectionId })
  const [open, setOpen] = useState<string | null>(null)
  if (!sections.length) return <Card><EmptyState title="Health records are kept by class teachers and the school office" /></Card>
  return (
    <>
      {!q.data ? <Skeleton className="h-64" /> : (
        <DataTable rows={q.data} rowKey={(r) => r.learnerId} exportName="class-health" searchPlaceholder="Search learner or allergy" onRowClick={(r) => setOpen(r.learnerId)}
          toolbar={<Select aria-label="Class" className="w-auto" value={sectionId} onChange={(e) => setSid(e.target.value)}>{sections.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>}
          tabs={[{ id: 'all', label: 'All', test: () => true }, { id: 'alert', label: 'Allergies & conditions', test: (r) => r.allergies.length + r.conditions.length > 0 }, { id: 'visits', label: 'Infirmary visits (30 days)', test: (r) => r.visits30 > 0 }]}
          columns={[
            { key: 'n', header: 'Learner', cell: (r) => <span className="font-medium">{r.name}</span>, value: (r) => r.name },
            { key: 'bg', header: 'Blood', cell: (r) => r.bloodGroup, value: (r) => r.bloodGroup, hideBelow: 'sm' },
            { key: 'al', header: 'Allergies / conditions', cell: (r) => <div className="flex flex-wrap gap-1">{[...r.allergies, ...r.conditions].map((x) => <Badge key={x} variant="danger">{x}</Badge>)}{!r.allergies.length && !r.conditions.length && <span className="text-muted-foreground">—</span>}</div>, value: (r) => [...r.allergies, ...r.conditions].join('; ') },
            { key: 'bmi', header: 'BMI', cell: (r) => r.bmi ?? '—', value: (r) => r.bmi, hideBelow: 'md' },
            { key: 'chk', header: 'Last check-up', cell: (r) => r.lastCheckup ?? '—', value: (r) => r.lastCheckup, hideBelow: 'md' },
          ]} />
      )}
      {open && <Dialog open wide onClose={() => setOpen(null)} title="Health record"><Record id={open} /></Dialog>}
    </>
  )
}

function Record({ id }: { id: string }) {
  const f = useFormat()
  const qc = useQueryClient()
  const toast = useToast()
  const q = useQuery({ queryKey: ['health-rec', id], queryFn: () => api.get<Full>(`/health/${id}`) })
  const [visit, setVisit] = useState(false)
  const add = useMutation({ mutationFn: ({ kind, body }: { kind: string; body: object }) => api.post(`/health/${id}/${kind}`, body), onSuccess: () => { toast('Saved'); void qc.invalidateQueries({ queryKey: ['health-rec', id] }); void qc.invalidateQueries({ queryKey: ['health'] }); setVisit(false) }, onError: (e) => toast(errorMessage(e), 'error') })
  const [v, setV] = useState({ complaint: '', action: '', sentHome: false, guardianInformed: true })
  if (!q.data) return <Skeleton className="h-64" />
  const r = q.data
  const last = r.checkups.at(-1)
  const tiles = [
    { label: 'Blood group', value: r.bloodGroup || '—', icon: <Droplet />, tone: 'bg-coral-soft text-coral' },
    { label: 'Height', value: last ? `${last.heightCm} cm` : '—', icon: <Ruler />, tone: 'bg-brand-soft text-brand' },
    { label: 'Weight', value: last ? `${last.weightKg} kg` : '—', icon: <Scale />, tone: 'bg-lilac/20 text-lilac' },
    { label: 'Eyesight', value: last ? `${last.visionL} · ${last.visionR}` : '—', icon: <Eye />, tone: 'bg-success/10 text-success' },
  ]
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tiles.map((t, i) => (
          <Card key={t.label} className="anim-rise lift group flex items-center gap-3 p-4" style={stagger(i)}>
            <span className={cn('hover-wiggle flex size-11 shrink-0 items-center justify-center rounded-2xl [&_svg]:size-5', t.tone)}>{t.icon}</span>
            <span className="min-w-0"><span className="block text-xs text-muted-foreground">{t.label}</span><span className="block truncate text-lg font-semibold tabular-nums">{t.value}</span></span>
          </Card>
        ))}
      </div>
      {last && <p className="anim-rise -mt-1 flex items-center gap-1.5 text-xs text-muted-foreground" style={stagger(4)}><span className="size-1.5 animate-pulse rounded-full bg-success" />Last check-up {f.date(last.date)} · BMI {Math.round((last.weightKg / (last.heightCm / 100) ** 2) * 10) / 10}, read against children’s growth charts (WHO / IAP) by the school doctor.</p>}
    <div className="grid gap-4 lg:grid-cols-3">
      <Card className="anim-rise lift" style={stagger(5)}>
        <CardHeader><CardTitle className="flex items-center gap-2 text-base"><HeartPulse className="size-4 text-coral" />Allergies & care</CardTitle></CardHeader>
        <CardContent className="space-y-4 text-sm">
          <div><p className="text-xs text-muted-foreground">Allergies</p><div className="mt-1.5 flex flex-wrap gap-1.5">{r.allergies.length ? r.allergies.map((a, k) => <span key={a} className="anim-pop flex items-center gap-1 rounded-full bg-danger/10 px-2.5 py-1 text-xs font-semibold text-danger" style={stagger(k + 5)}>⚠️ {a}</span>) : <span className="inline-flex items-center gap-1.5 rounded-full bg-success/10 px-2.5 py-1 text-xs font-semibold text-success"><CheckCircle2 className="size-3.5" />None recorded</span>}</div></div>
          <div><p className="text-xs text-muted-foreground">Conditions & medication</p><div className="mt-1.5 flex flex-wrap gap-1.5">{[...r.conditions, ...r.medications].length ? [...r.conditions, ...r.medications].map((c, k) => <span key={c} className="anim-pop rounded-full bg-warning/12 px-2.5 py-1 text-xs font-semibold text-warning" style={stagger(k + 6)}>💊 {c}</span>) : <span className="inline-flex items-center gap-1.5 rounded-full bg-success/10 px-2.5 py-1 text-xs font-semibold text-success"><CheckCircle2 className="size-3.5" />None recorded</span>}</div></div>
        </CardContent>
      </Card>
      <Card className="anim-rise lift" style={stagger(6)}>
        <CardHeader><CardTitle className="flex items-center gap-2 text-base"><Syringe className="size-4 text-brand" />Vaccinations</CardTitle></CardHeader>
        <CardContent>
          {!r.vaccinations.length ? <p className="text-sm text-muted-foreground">None recorded yet.</p> : (
            <ul className="relative space-y-2 before:absolute before:bottom-3 before:left-[13px] before:top-3 before:w-px before:bg-success/30">{r.vaccinations.map((x, k) => <li key={x.name + x.date} className="anim-rise relative flex items-center gap-2.5 text-sm" style={stagger(k + 5)}><span className="relative flex size-7 items-center justify-center rounded-full bg-success text-white ring-4 ring-card [&_svg]:size-3.5"><CheckCircle2 /></span><span className="flex-1 rounded-xl px-2 py-1 transition-colors hover:bg-muted/50">{x.name}</span><span className="rounded-full bg-muted px-2 py-0.5 text-[11px] tabular-nums text-muted-foreground">{x.date.slice(0, 4)}</span></li>)}</ul>
          )}
        </CardContent>
      </Card>
      <Card className="anim-rise lift" style={stagger(7)}>
        <CardHeader><div className="flex items-center justify-between gap-2"><CardTitle className="flex items-center gap-2 text-base"><Stethoscope className="size-4" />Infirmary visits</CardTitle>{r.canEdit && <Button size="sm" variant="outline" onClick={() => setVisit(true)}><Plus />Visit</Button>}</div></CardHeader>
        <CardContent className="space-y-2 text-sm">
          {!r.visits.length ? <div className="flex flex-col items-center gap-1.5 rounded-2xl bg-success/8 py-5 text-center text-success"><span className="text-3xl">🌈</span><span className="text-[13px] font-medium">No visits to the school nurse</span></div> : [...r.visits].reverse().map((x, k) => <div key={x.id} className="anim-rise flex gap-3 rounded-2xl bg-muted/40 p-3" style={stagger(k + 5)}><div className="grid w-11 shrink-0 place-items-center rounded-xl bg-card py-1 text-center shadow-sm"><span className="text-[10px] uppercase text-muted-foreground">{f.date(x.at, { month: 'short' })}</span><span className="font-semibold leading-none">{f.date(x.at, { day: 'numeric' })}</span></div><div className="min-w-0"><p className="font-medium">{x.complaint}</p><p className="text-xs text-muted-foreground">{x.action}</p><div className="mt-1 flex flex-wrap gap-1">{x.sentHome && <span className="rounded-full bg-coral-soft px-2 py-0.5 text-[10px] font-semibold text-coral">Sent home</span>}{x.guardianInformed && <span className="rounded-full bg-info/10 px-2 py-0.5 text-[10px] font-semibold text-info">Parent informed</span>}</div></div></div>)}
          {visit && (
            <div className="space-y-2 rounded-lg bg-muted p-3">
              <Input aria-label="Complaint" placeholder="Complaint" value={v.complaint} onChange={(e) => setV({ ...v, complaint: e.target.value })} />
              <Input aria-label="Action taken" placeholder="Action taken" value={v.action} onChange={(e) => setV({ ...v, action: e.target.value })} />
              <label className="flex items-center gap-2"><input type="checkbox" checked={v.sentHome} onChange={(e) => setV({ ...v, sentHome: e.target.checked })} />Sent home</label>
              <label className="flex items-center gap-2"><input type="checkbox" checked={v.guardianInformed} onChange={(e) => setV({ ...v, guardianInformed: e.target.checked })} />Parent informed</label>
              <Button size="sm" loading={add.isPending} onClick={() => add.mutate({ kind: 'visit', body: v })}>Save visit</Button>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
    </div>
  )
}

function Incidents({ staff }: { staff: boolean }) {
  const f = useFormat()
  const qc = useQueryClient()
  const toast = useToast()
  const q = useQuery({ queryKey: ['incidents'], queryFn: () => api.get<IncRow[]>('/incidents') })
  const [adding, setAdding] = useState(false)
  const resolve = useMutation({ mutationFn: (id: string) => api.patch(`/incidents/${id}`, { resolved: true }), onSuccess: () => void qc.invalidateQueries({ queryKey: ['incidents'] }), onError: (e) => toast(errorMessage(e), 'error') })
  if (!q.data) return <Skeleton className="h-64" />
  if (!staff) {
    const open = q.data.filter((r) => !r.resolved).length
    return (
      <>
        <div className="mb-5 grid grid-cols-3 gap-3">
          {[[q.data.length, 'Notes from school', '📝', 'bg-brand-soft'], [open, 'Being followed up', '🤝', open ? 'bg-warning/10' : 'bg-success/10'], [q.data.length - open, 'Resolved', '✅', 'bg-success/10']].map(([n, l, e, c], i) => (
            <div key={String(l)} className={cn('anim-rise flex items-center gap-3 rounded-2xl p-3', String(c))} style={stagger(i)}>
              <span className="hidden size-11 place-items-center rounded-2xl bg-white text-xl shadow-sm sm:grid">{e}</span>
              <div><p className="text-xl font-semibold tabular-nums"><CountUp value={Number(n)} /></p><p className="text-xs text-muted-foreground">{l}</p></div>
            </div>
          ))}
        </div>
        {!q.data.length ? (
          <Card className="anim-rise"><div className="flex flex-col items-center gap-2 py-10 text-center"><span className="text-4xl">🌟</span><p className="font-semibold">No incidents — wonderful!</p><p className="text-sm text-muted-foreground">If anything happens at school, the class teacher will note it here and contact you.</p></div></Card>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">{q.data.map((r, i) => (
            <Card key={r.id} className="anim-rise lift relative overflow-hidden p-4 ps-5" style={stagger(i + 2)}>
              <span className={cn('absolute inset-y-0 start-0 w-1.5', r.severity === 'MAJOR' ? 'bg-danger' : 'bg-warning')} aria-hidden />
              <div className="flex items-start gap-3">
                <div className="grid w-12 shrink-0 place-items-center rounded-xl bg-muted/60 py-1.5 text-center"><span className="text-[10px] uppercase text-muted-foreground">{f.date(r.at, { month: 'short' })}</span><span className="text-lg font-semibold leading-none">{f.date(r.at, { day: 'numeric' })}</span></div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-sm font-semibold">{r.learnerName}</span>
                    <span className={cn('rounded-full px-2 py-0.5 text-[11px] font-semibold capitalize', r.severity === 'MAJOR' ? 'bg-danger/10 text-danger' : 'bg-warning/12 text-warning')}>{r.category.toLowerCase()}</span>
                    <span className={cn('ms-auto rounded-full px-2 py-0.5 text-[11px] font-semibold', r.resolved ? 'bg-success/12 text-success' : 'bg-info/10 text-info')}>{r.resolved ? '✓ Resolved' : 'Being followed up'}</span>
                  </div>
                  <p className="mt-1.5 text-[13px]">{r.description}</p>
                  <p className="mt-2 rounded-xl bg-muted/50 px-3 py-2 text-xs text-muted-foreground"><b className="font-medium text-foreground">What the school did:</b> {r.action || 'No action recorded yet'}{r.guardianInformed ? ' · you were informed' : ''}</p>
                </div>
              </div>
            </Card>
          ))}</div>
        )}
      </>
    )
  }
  return (
    <>
      <DataTable rows={q.data} rowKey={(r) => r.id} exportName="incidents" searchPlaceholder="Search incidents"
        toolbar={staff && <Button onClick={() => setAdding(true)}><Plus />Record incident</Button>}
        tabs={[{ id: 'open', label: 'Open', test: (r) => !r.resolved }, { id: 'major', label: 'Major', test: (r) => r.severity === 'MAJOR' }, { id: 'all', label: 'All', test: () => true }]}
        empty={<EmptyState title="No incidents" />}
        columns={[
          { key: 'd', header: 'When', cell: (r) => f.date(r.at), value: (r) => r.at },
          { key: 'n', header: 'Learner', cell: (r) => <><p className="font-medium">{r.learnerName}</p><p className="text-xs text-muted-foreground">{r.section}</p></>, value: (r) => r.learnerName },
          { key: 'c', header: 'Type', cell: (r) => <Badge variant={r.severity === 'MAJOR' ? 'danger' : 'muted'}>{r.category.toLowerCase()}</Badge>, value: (r) => r.category },
          { key: 'w', header: 'What happened · action', cell: (r) => <><p>{r.description}</p><p className="text-xs text-muted-foreground">{r.action || 'No action recorded'}{r.guardianInformed ? ' · parent informed' : ''}</p></>, value: (r) => r.description, hideBelow: 'md' },
          { key: 's', header: '', cell: (r) => r.resolved ? <Badge variant="success">resolved</Badge> : staff ? <Button size="sm" variant="outline" onClick={() => resolve.mutate(r.id)}>Resolve</Button> : <Badge variant="warning">open</Badge> },
        ]} />
      {adding && <IncidentDialog onClose={() => setAdding(false)} />}
    </>
  )
}

function IncidentDialog({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient()
  const toast = useToast()
  const [q, setQ] = useState('')
  const [b, setB] = useState({ learnerId: '', category: 'DISRUPTION', severity: 'MINOR', description: '', action: '', guardianInformed: false })
  const found = useQuery({ queryKey: ['inc-search', q], queryFn: () => api.get<{ items: { id: string; firstName: string; lastName: string }[] }>(`/learners?q=${encodeURIComponent(q)}&pageSize=6`), enabled: q.length >= 2 })
  const save = useMutation({ mutationFn: () => api.post('/incidents', b), onSuccess: () => { toast('Recorded'); void qc.invalidateQueries({ queryKey: ['incidents'] }); onClose() }, onError: (e) => toast(errorMessage(e), 'error') })
  return (
    <Dialog open onClose={onClose} title="Record an incident" description="Stick to facts. Serious concerns about a child’s safety go to the safeguarding lead instead." footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button disabled={!b.learnerId} loading={save.isPending} onClick={() => save.mutate()}>Save</Button></>}>
      <Field label="Learner">{(id) => <Input id={id} placeholder="Type a name" value={q} onChange={(e) => { setQ(e.target.value); setB({ ...b, learnerId: '' }) }} />}</Field>
      <div className="mt-2 flex flex-wrap gap-1">{found.data?.items.map((l) => <button key={l.id} onClick={() => { setB({ ...b, learnerId: l.id }); setQ(`${l.firstName} ${l.lastName}`) }} className={`cursor-pointer rounded-full border px-2.5 py-0.5 text-xs ${b.learnerId === l.id ? 'border-brand bg-brand-soft' : 'border-border'}`}>{l.firstName} {l.lastName}</button>)}</div>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <Field label="Type">{(id) => <Select id={id} value={b.category} onChange={(e) => setB({ ...b, category: e.target.value })}>{['LATE', 'UNIFORM', 'DISRUPTION', 'BULLYING', 'DAMAGE', 'MALPRACTICE', 'OTHER'].map((x) => <option key={x} value={x}>{x.toLowerCase()}</option>)}</Select>}</Field>
        <Field label="Severity">{(id) => <Select id={id} value={b.severity} onChange={(e) => setB({ ...b, severity: e.target.value })}><option value="MINOR">Minor</option><option value="MAJOR">Major</option></Select>}</Field>
      </div>
      <Field label="What happened" className="mt-3">{(id) => <textarea id={id} rows={3} className="w-full rounded-lg border border-border bg-card p-2 text-sm" value={b.description} onChange={(e) => setB({ ...b, description: e.target.value })} />}</Field>
      <Field label="Restorative action" className="mt-3">{(id) => <Input id={id} placeholder="e.g. Conversation, reflection note, apology" value={b.action} onChange={(e) => setB({ ...b, action: e.target.value })} />}</Field>
      <label className="mt-3 flex items-center gap-2 text-sm"><input type="checkbox" checked={b.guardianInformed} onChange={(e) => setB({ ...b, guardianInformed: e.target.checked })} />Parent informed</label>
    </Dialog>
  )
}
