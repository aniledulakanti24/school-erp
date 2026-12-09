import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, HeartHandshake, LifeBuoy, ShieldAlert, Siren } from 'lucide-react'
import { api } from '@/lib/api'
import { errorMessage, useAcademics } from '@/lib/queries'
import { useFormat, useMe } from '@/lib/session'
import { cn } from '@/lib/utils'
import type { MoodCheckin, SafeguardingCase } from '@/types'
import { Badge, Button, Card, Dialog, EmptyState, Field, Input, PageHeader, Select, Skeleton, Tabs, useToast } from '@/components/ui'

const FACES = ['😢', '🙁', '😐', '🙂', '😄']
const FACE_LABEL = ['Very sad', 'A bit sad', 'Okay', 'Good', 'Great']
type CaseRow = SafeguardingCase & { aboutName?: string; reporter?: string; overdue: boolean }
const area = 'w-full rounded-lg border border-border bg-card p-2 text-sm'

/** Wellbeing & safeguarding: daily check-ins, class patterns for teachers, confidential reporting and the safeguarding lead's case list. */
export default function WellbeingPage() {
  const { user } = useMe()
  const tabs = user.role === 'INST_ADMIN' ? ['cases', 'class', 'report'] as const : user.role === 'FACULTY' ? ['class', 'report'] as const : user.role === 'STUDENT' ? ['checkin', 'report'] as const : ['report'] as const
  const [tab, setTab] = useState<string>(tabs[0])
  const label: Record<string, string> = { cases: 'Safeguarding cases', class: 'Class check-ins', checkin: 'How I feel', report: 'Report a concern' }
  return (
    <>
      <PageHeader title="Wellbeing & safeguarding" description={user.role === 'STUDENT' ? 'Tell us how you feel — and tell a trusted adult if something is wrong' : 'Every child safe, heard and supported'} />
      <Card className="mb-4 flex flex-wrap items-center gap-3 border-danger/30 bg-danger/5 p-4 text-sm">
        <Siren className="size-5 text-danger" />
        <span className="flex-1">In immediate danger? Call <b>112</b> (India) / <b>999</b> (UAE). Child helpline <b>1098</b> (India, 24×7, free). Tele-MANAS mental health <b>14416</b>.</span>
      </Card>
      {tabs.length > 1 && <Tabs className="mb-4" value={tab} onChange={setTab} items={tabs.map((t) => ({ value: t, label: label[t] }))} />}
      {tab === 'checkin' && <CheckIn />}
      {tab === 'class' && <ClassMoods />}
      {tab === 'cases' && <Cases />}
      {tab === 'report' && <Report />}
    </>
  )
}

function CheckIn() {
  const toast = useToast()
  const qc = useQueryClient()
  const mine = useQuery({ queryKey: ['moods-mine'], queryFn: () => api.get<MoodCheckin[]>('/wellbeing/mine') })
  const [note, setNote] = useState('')
  const today = new Date().toISOString().slice(0, 10)
  const done = mine.data?.find((m) => m.date === today)
  const save = useMutation({
    mutationFn: (mood: number) => api.post<{ followUp: boolean }>('/wellbeing/mood', { mood, note }),
    onSuccess: (r) => { toast(r.followUp ? 'Thank you for telling us. Your teacher will check in with you kindly. 💛' : 'Thanks for checking in! ⭐'); setNote(''); void qc.invalidateQueries({ queryKey: ['moods-mine'] }) },
    onError: (e) => toast(errorMessage(e), 'error'),
  })
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card className="p-5">
        <p className="text-lg font-semibold">{done ? 'You checked in today' : 'How do you feel today?'}</p>
        <div className="mt-4 flex justify-between gap-2" role="radiogroup" aria-label="How do you feel today">
          {FACES.map((f, i) => (
            <button key={i} role="radio" aria-checked={done?.mood === i + 1} aria-label={FACE_LABEL[i]} onClick={() => save.mutate(i + 1)} disabled={save.isPending}
              className={cn('flex flex-1 cursor-pointer flex-col items-center gap-1 rounded-xl border p-3 text-4xl transition hover:bg-muted', done?.mood === i + 1 ? 'border-brand bg-brand-soft' : 'border-border')}>
              {f}<span className="text-xs text-muted-foreground">{FACE_LABEL[i]}</span>
            </button>
          ))}
        </div>
        <Field label="Anything you want to share? (only your teacher sees this)" className="mt-4">{(id) => <textarea id={id} rows={2} className={area} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
      </Card>
      <Card className="p-5">
        <p className="font-semibold">My last two weeks</p>
        {!mine.data?.length ? <p className="mt-2 text-sm text-muted-foreground">No check-ins yet.</p> : (
          <div className="mt-4 flex items-end gap-2">{mine.data.map((m) => <div key={m.id} className="flex flex-1 flex-col items-center gap-1"><span className="text-xl">{FACES[m.mood - 1]}</span><span className="text-[10px] text-muted-foreground">{m.date.slice(8)}</span></div>)}</div>
        )}
      </Card>
    </div>
  )
}

function ClassMoods() {
  const { user } = useMe()
  const academics = useAcademics()
  const sections = (academics.data?.sections ?? []).filter((s) => s.learnerCount > 0 && (user.role === 'INST_ADMIN' || s.classTeacherId === user.personId))
  const [sid, setSid] = useState('')
  const sectionId = sid || sections[0]?.id || ''
  const q = useQuery({ queryKey: ['moods', sectionId], queryFn: () => api.get<{ days: string[]; rows: { learnerId: string; name: string; moods: (number | null)[]; alerts: string[]; checkedInToday: boolean }[] }>(`/wellbeing/section/${sectionId}`), enabled: !!sectionId })
  if (!sections.length) return <Card><EmptyState title="Check-ins are shown to class teachers" /></Card>
  const flagged = q.data?.rows.filter((r) => r.alerts.length) ?? []
  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Select aria-label="Section" className="w-auto" value={sectionId} onChange={(e) => setSid(e.target.value)}>{sections.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>
        {q.data && <span className="text-sm text-muted-foreground">{q.data.rows.filter((r) => r.checkedInToday).length} of {q.data.rows.length} checked in today</span>}
      </div>
      {flagged.length > 0 && (
        <Card className="mb-4 border-warning/50 p-4">
          <p className="mb-2 flex items-center gap-2 font-semibold"><AlertTriangle className="size-4 text-warning" />Worth a gentle conversation</p>
          <ul className="space-y-1 text-sm">{flagged.map((r) => <li key={r.learnerId}><b>{r.name}</b> — {r.alerts.join(' · ')}</li>)}</ul>
          <p className="mt-2 text-xs text-muted-foreground">Patterns, not diagnoses. If you are worried about harm, report it to the safeguarding lead the same day.</p>
        </Card>
      )}
      {!q.data ? <Skeleton className="h-64" /> : (
        <Card className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr><th className="p-2 text-start">Learner</th>{q.data.days.map((d) => <th key={d} className="p-2 text-center text-xs font-normal text-muted-foreground">{d.slice(5)}</th>)}</tr></thead>
            <tbody>{q.data.rows.map((r) => <tr key={r.learnerId} className="border-t border-border"><td className="p-2">{r.name}{r.alerts.length > 0 && <Badge variant="warning" className="ms-2">check in</Badge>}</td>{r.moods.map((m, i) => <td key={i} className="p-1 text-center text-lg">{m ? FACES[m - 1] : <span className="text-muted-foreground">·</span>}</td>)}</tr>)}</tbody>
          </table>
        </Card>
      )}
    </>
  )
}

function Report() {
  const { user } = useMe()
  const toast = useToast()
  const [form, setForm] = useState({ category: 'BULLYING', description: '', anonymous: user.role === 'STUDENT', pocso: false })
  const [done, setDone] = useState<{ ref: string; followUpCode?: string; pocso: boolean } | null>(null)
  const [check, setCheck] = useState({ ref: '', code: '' })
  const status = useQuery({ queryKey: ['sg-status', check], queryFn: () => api.get<{ ref: string; status: string; createdAt: string }[]>(`/safeguarding/status?ref=${encodeURIComponent(check.ref)}&code=${encodeURIComponent(check.code)}`) })
  const send = useMutation({ mutationFn: () => api.post<{ ref: string; followUpCode?: string; pocso: boolean }>('/safeguarding', form), onSuccess: (r) => { setDone(r); setForm({ ...form, description: '' }) }, onError: (e) => toast(errorMessage(e), 'error') })
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
      <Card className="p-5">
        <p className="flex items-center gap-2 font-semibold"><LifeBuoy className="size-4" />{user.role === 'STUDENT' ? 'Tell a trusted adult' : 'Report a safeguarding concern'}</p>
        <p className="mt-1 text-sm text-muted-foreground">Goes only to the designated safeguarding lead. {user.role === 'STUDENT' ? 'You will not get in trouble for telling.' : 'Do not investigate yourself — record what you saw or were told, in the child’s words.'}</p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <Field label="What is it about?">{(id) => <Select id={id} value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}><option value="BULLYING">Bullying</option><option value="ONLINE">Online safety</option><option value="SELF_HARM">Someone may hurt themselves</option><option value="ABUSE">Abuse or unsafe touch</option><option value="NEGLECT">Neglect</option><option value="OTHER">Something else</option></Select>}</Field>
          <label className="flex items-center gap-2 self-end text-sm"><input type="checkbox" checked={form.anonymous} onChange={(e) => setForm({ ...form, anonymous: e.target.checked })} />Don’t show my name</label>
        </div>
        <Field label="What happened?" className="mt-3">{(id) => <textarea id={id} rows={5} className={area} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />}</Field>
        {user.role !== 'STUDENT' && <label className="mt-2 flex items-center gap-2 text-sm"><input type="checkbox" checked={form.pocso} onChange={(e) => setForm({ ...form, pocso: e.target.checked })} />May involve a sexual offence against a child (POCSO Act) — must be reported to police within 24 hours</label>}
        <Button className="mt-3" loading={send.isPending} onClick={() => send.mutate()}>Send confidentially</Button>
        {done && (
          <div className="mt-4 rounded-lg bg-success/10 p-3 text-sm">
            <p className="font-medium">Received — reference {done.ref}</p>
            {done.followUpCode && <p>Keep this code to check progress without giving your name: <span className="font-mono font-semibold">{done.followUpCode}</span></p>}
            {done.pocso && <p className="text-danger">POCSO clock started: the safeguarding lead must inform the police / SJPU within 24 hours.</p>}
          </div>
        )}
      </Card>
      <Card className="self-start p-5">
        <p className="font-semibold">Check a report</p>
        <div className="mt-2 space-y-2"><Input aria-label="Reference" placeholder="SG-2026-…" value={check.ref} onChange={(e) => setCheck({ ...check, ref: e.target.value })} /><Input aria-label="Follow-up code" placeholder="6-digit code (anonymous reports)" value={check.code} onChange={(e) => setCheck({ ...check, code: e.target.value })} /></div>
        <ul className="mt-3 space-y-1 text-sm">{(status.data ?? []).map((s) => <li key={s.ref} className="flex justify-between"><span>{s.ref}</span><Badge variant={s.status === 'CLOSED' ? 'success' : 'info'}>{s.status.toLowerCase()}</Badge></li>)}</ul>
      </Card>
    </div>
  )
}

function Cases() {
  const f = useFormat()
  const qc = useQueryClient()
  const toast = useToast()
  const q = useQuery({ queryKey: ['sg-cases'], queryFn: () => api.get<CaseRow[]>('/safeguarding'), refetchInterval: 60_000 })
  const [open, setOpen] = useState<CaseRow | null>(null)
  const [note, setNote] = useState('')
  const upd = useMutation({ mutationFn: (b: object) => api.patch<CaseRow>(`/safeguarding/${open!.id}`, b), onSuccess: () => { setNote(''); void qc.invalidateQueries({ queryKey: ['sg-cases'] }); setOpen(null) }, onError: (e) => toast(errorMessage(e), 'error') })
  if (!q.data) return <Skeleton className="h-64" />
  return (
    <>
      <p className="mb-3 flex items-center gap-2 text-sm text-muted-foreground"><ShieldAlert className="size-4" />Visible only to the designated safeguarding lead. Opening a case is not logged with its content — only that it was updated.</p>
      {!q.data.length ? <Card><EmptyState icon={<HeartHandshake />} title="No open concerns" /></Card> : (
        <Card className="divide-y divide-border">
          {q.data.map((c) => (
            <button key={c.id} onClick={() => setOpen(c)} className="flex w-full cursor-pointer flex-wrap items-center gap-3 p-4 text-start text-sm hover:bg-muted">
              <span className="font-mono text-xs">{c.ref}</span>
              <Badge variant={c.category === 'ABUSE' || c.category === 'SELF_HARM' ? 'danger' : 'warning'}>{c.category.toLowerCase().replace('_', ' ')}</Badge>
              {c.pocso && <Badge variant={c.overdue ? 'danger' : 'warning'}>{c.reportedToAuthorityAt ? 'POCSO · reported' : c.overdue ? 'POCSO · OVERDUE' : `POCSO · report by ${f.date(c.reportDueBy!, { timeStyle: 'short', dateStyle: 'short' })}`}</Badge>}
              <span className="min-w-0 flex-1 truncate">{c.aboutName ? `About ${c.aboutName} · ` : ''}{c.description}</span>
              <Badge variant={c.status === 'CLOSED' ? 'success' : c.status === 'NEW' ? 'danger' : 'info'}>{c.status.toLowerCase()}</Badge>
            </button>
          ))}
        </Card>
      )}
      {open && (
        <Dialog open wide onClose={() => setOpen(null)} title={`${open.ref} · ${open.category.toLowerCase().replace('_', ' ')}`} description={`${f.date(open.createdAt, { dateStyle: 'medium', timeStyle: 'short' })} · reported by ${open.reporter}`}
          footer={<><Select aria-label="Status" className="w-auto" defaultValue={open.status} onChange={(e) => upd.mutate({ status: e.target.value })}><option value="NEW">New</option><option value="TRIAGED">Triaged</option><option value="REFERRED">Referred</option><option value="CLOSED">Closed</option></Select>{open.pocso && !open.reportedToAuthorityAt && <Button variant="destructive" onClick={() => upd.mutate({ reportedToAuthority: true })}>Mark reported to police / SJPU</Button>}<Button variant="outline" onClick={() => setOpen(null)}>Close</Button></>}>
          <p className="whitespace-pre-wrap text-sm">{open.description}</p>
          {open.aboutName && <p className="mt-2 text-sm">About: <b>{open.aboutName}</b></p>}
          <p className="mb-1 mt-4 text-sm font-semibold">Actions</p>
          <ul className="space-y-1 text-sm">{open.actions.map((a, i) => <li key={i} className="rounded bg-muted p-2"><span className="text-xs text-muted-foreground">{f.date(a.at, { dateStyle: 'short', timeStyle: 'short' })} · {a.by}</span><br />{a.text}</li>)}{!open.actions.length && <li className="text-muted-foreground">None yet.</li>}</ul>
          <div className="mt-3 flex gap-2"><Input aria-label="Add an action" placeholder="Record an action (who, what, when)" value={note} onChange={(e) => setNote(e.target.value)} /><Button disabled={!note.trim()} loading={upd.isPending} onClick={() => upd.mutate({ note })}>Add</Button></div>
        </Dialog>
      )}
    </>
  )
}
