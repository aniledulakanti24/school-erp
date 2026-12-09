import { useState, type ReactNode } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { Award, BookMarked, CalendarClock, FileCheck2, RefreshCw, Users } from 'lucide-react'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/queries'
import { useFormat } from '@/lib/session'
import type { Credential, PhdRecord, ResearchProfile } from '@/types'
import { Badge, Button, Field, Input, Select, Skeleton, Tabs, useToast } from '@/components/ui'

type PhdView = { profile: ResearchProfile & { scholarName: string }; record: PhdRecord; can: { supervisor: boolean; scholar: boolean; admin: boolean }; degree: Credential | null }
type Tab = 'progress' | 'publications' | 'thesis'
const area = 'w-full rounded-lg border border-border bg-card p-2 text-sm'
const LEVEL_TEXT = ['Level 0 — up to 10%: accepted', 'Level 1 — 10–40%: minor similarity, accepted', 'Level 2 — 40–60%: revise and resubmit', 'Level 3 — above 60%: rejected, resubmit after revision']
const tone = (s: string) => (['ACCEPTED', 'SATISFACTORY', 'ACCEPT', 'PASSED', 'AWARDED', 'REPORTED'].includes(s) ? 'success' : ['REVISE', 'MINOR', 'REVISION', 'DEFERRED'].includes(s) ? 'warning' : ['MAJOR', 'REJECT'].includes(s) ? 'danger' : 'muted')

/** Full doctoral lifecycle: six-monthly reports, RAC/DRC meetings, publications (ORCID), thesis with UGC similarity levels, examiners, viva and the signed degree. */
export function PhdLifecycle({ learnerId }: { learnerId: string }) {
  const f = useFormat()
  const qc = useQueryClient()
  const toast = useToast()
  const [tab, setTab] = useState<Tab>('progress')
  const q = useQuery({ queryKey: ['phd', learnerId], queryFn: () => api.get<PhdView>(`/phd/${learnerId}`) })
  const act = useMutation({
    mutationFn: ({ action, body }: { action: string; body?: unknown }) => api.post<PhdView & { imported?: number }>(`/phd/${learnerId}/${action}`, body),
    onSuccess: (d, v) => {
      qc.setQueryData(['phd', learnerId], d)
      void qc.invalidateQueries({ queryKey: ['scholars'] })
      toast(v.action === 'orcid' ? `Imported ${d.imported ?? 0} new publication(s) from ORCID` : v.action === 'thesis' ? `Similarity ${d.record.thesis?.similarity}% — ${d.record.thesis?.status === 'REVISION' ? 'revision required' : 'sent for evaluation'}` : 'Saved', d.record.thesis?.status === 'REVISION' && v.action === 'thesis' ? 'error' : 'success')
    },
    onError: (e) => toast(errorMessage(e), 'error'),
  })
  if (!q.data) return <Skeleton className="h-60" />
  const { record: r, can, degree } = q.data
  const run = (action: string, body?: unknown) => act.mutate({ action, body })

  return (
    <div className="mt-5">
      <Tabs value={tab} onChange={setTab} items={[{ value: 'progress', label: 'Reports & meetings' }, { value: 'publications', label: `Publications (${r.publications.length})` }, { value: 'thesis', label: 'Thesis & viva' }]} />
      <div className="mt-4 space-y-4">
        {tab === 'progress' && (
          <>
            <Section icon={<FileCheck2 className="size-4" />} title="Six-monthly progress reports">
              <ul className="space-y-2">
                {[...r.reports].reverse().map((rep) => (
                  <li key={rep.id} className="rounded-lg border border-border p-3 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2"><span className="font-medium">{rep.period}</span><Badge variant={tone(rep.status)}>{rep.status.toLowerCase()}</Badge></div>
                    <p className="mt-1">{rep.summary}</p>
                    {rep.remarks && <p className="mt-1 text-xs text-muted-foreground">Supervisor: {rep.remarks}</p>}
                    {rep.status === 'SUBMITTED' && (can.supervisor || can.admin) && <ReviewReport onSave={(status, remarks) => run('review-report', { reportId: rep.id, status, remarks })} busy={act.isPending} />}
                  </li>
                ))}
              </ul>
              {can.scholar && <ReportForm busy={act.isPending} onSave={(b) => run('report', b)} />}
            </Section>
            <Section icon={<Users className="size-4" />} title="Research advisory (RAC) & doctoral (DRC) committee meetings">
              <ul className="space-y-2">
                {[...r.meetings].reverse().map((m) => (
                  <li key={m.id} className="flex flex-wrap items-start justify-between gap-2 rounded-lg border border-border p-3 text-sm">
                    <div><p className="font-medium">{m.type.replace('_', '-')} · {f.date(m.date)}</p><p className="text-xs text-muted-foreground">{m.members.join(', ')}</p><p className="mt-1">{m.minutes}</p></div>
                    <Badge variant={tone(m.outcome)}>{m.outcome.toLowerCase()}</Badge>
                  </li>
                ))}
              </ul>
              {(can.supervisor || can.admin) && <MeetingForm busy={act.isPending} onSave={(b) => run('meeting', b)} />}
            </Section>
          </>
        )}

        {tab === 'publications' && (
          <Section icon={<BookMarked className="size-4" />} title={`Publications · ORCID ${r.orcid ?? '—'}`} action={can.scholar && <Button size="sm" variant="outline" loading={act.isPending} onClick={() => run('orcid')}><RefreshCw className="size-4" />Sync ORCID</Button>}>
            {!r.publications.length ? <p className="text-sm text-muted-foreground">No publications yet.</p> : (
              <ul className="space-y-2">
                {r.publications.map((p) => (
                  <li key={p.id} className="rounded-lg border border-border p-3 text-sm">
                    <p className="font-medium">{p.title}</p>
                    <p className="text-xs text-muted-foreground">{p.venue} · {p.year}{p.doi ? ` · doi:${p.doi}` : ''}</p>
                    <div className="mt-1 flex gap-1"><Badge variant={p.indexed === 'OTHER' ? 'muted' : 'info'}>{p.indexed.replace('_', ' ')}</Badge><Badge variant="outline">{p.type.toLowerCase()}</Badge>{p.source === 'ORCID' && <Badge variant="success">ORCID</Badge>}</div>
                  </li>
                ))}
              </ul>
            )}
            {(can.scholar || can.supervisor) && <PublicationForm busy={act.isPending} onSave={(b) => run('publication', b)} />}
          </Section>
        )}

        {tab === 'thesis' && (
          <>
            {degree && (
              <div className="flex flex-wrap items-center gap-3 rounded-lg border border-success/40 bg-success/10 p-4 text-sm">
                <Award className="size-6 text-success" />
                <div className="flex-1"><p className="font-semibold">Doctor of Philosophy awarded {r.awardedOn && f.date(r.awardedOn)}</p><p className="text-xs text-muted-foreground">Signed verifiable credential {degree.id}</p></div>
                {can.scholar ? <Link to="/wallet" className="text-sm font-medium text-brand underline">Open in wallet</Link> : <Link to="/credentials" className="text-sm font-medium text-brand underline">View credential</Link>}
              </div>
            )}
            <Section icon={<FileCheck2 className="size-4" />} title="Thesis">
              {r.thesis ? (
                <div className="text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2"><p className="font-medium">{r.thesis.title}</p><Badge variant={tone(r.thesis.status)}>{r.thesis.status.replace('_', ' ').toLowerCase()}</Badge></div>
                  <p className="mt-1 text-muted-foreground">{r.thesis.abstract}</p>
                  <div className="mt-3 rounded-lg bg-muted p-3">
                    <p className="font-medium">Similarity {r.thesis.similarity}% · {LEVEL_TEXT[r.thesis.level]}</p>
                    <p className="text-xs text-muted-foreground">UGC (Promotion of Academic Integrity) Regulations 2018 · submitted {f.date(r.thesis.submittedAt)}</p>
                    {r.thesis.matches.length > 0 && <ul className="mt-2 space-y-1 text-xs">{r.thesis.matches.map((m) => <li key={m.source} className="flex justify-between gap-2"><span className="truncate">{m.source}</span><span className="tabular-nums">{m.score}%</span></li>)}</ul>}
                  </div>
                </div>
              ) : <p className="text-sm text-muted-foreground">Not submitted yet. A satisfactory pre-submission seminar is required first.</p>}
              {can.scholar && (!r.thesis || r.thesis.status === 'REVISION') && <ThesisForm busy={act.isPending} defaultTitle={q.data.profile.topic} onSave={(b) => run('thesis', b)} />}
            </Section>
            {r.thesis && r.thesis.status !== 'REVISION' && (
              <Section icon={<Users className="size-4" />} title="Examiners">
                <ul className="space-y-2">
                  {r.examiners.map((e) => (
                    <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border p-3 text-sm">
                      <div><p className="font-medium">{e.name}</p><p className="text-xs text-muted-foreground">{e.affiliation} · {e.type.replace('_', ' ').toLowerCase()}</p></div>
                      {e.status === 'REPORTED' ? <Badge variant={tone(e.recommendation!)}>{e.recommendation!.toLowerCase()}</Badge>
                        : can.admin ? <Select aria-label={`Recommendation from ${e.name}`} className="w-auto" value="" onChange={(ev) => ev.target.value && run('examiner-report', { examinerId: e.id, recommendation: ev.target.value })}><option value="">Record report…</option><option value="ACCEPT">Accept</option><option value="MINOR">Minor corrections</option><option value="MAJOR">Major revision</option><option value="REJECT">Reject</option></Select>
                          : <Badge variant="muted">awaiting report</Badge>}
                    </li>
                  ))}
                </ul>
                {can.admin && r.thesis.status === 'UNDER_EVALUATION' && <ExaminerForm busy={act.isPending} onSave={(b) => run('examiner', b)} />}
              </Section>
            )}
            {r.thesis && r.thesis.status !== 'REVISION' && (
              <Section icon={<CalendarClock className="size-4" />} title="Viva voce">
                {r.viva ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                    <div><p className="font-medium">{f.date(r.viva.date)} · {r.viva.mode.replace('_', ' ').toLowerCase()}</p><p className="text-xs text-muted-foreground">Panel: {r.viva.panel.join(', ')}</p></div>
                    {r.viva.outcome ? <Badge variant={tone(r.viva.outcome)}>{r.viva.outcome.toLowerCase()}</Badge> : can.admin && (
                      <div className="flex gap-2"><Button size="sm" loading={act.isPending} onClick={() => run('viva-outcome', { outcome: 'PASSED' })}>Record pass & award</Button><Button size="sm" variant="outline" onClick={() => run('viva-outcome', { outcome: 'DEFERRED' })}>Defer</Button></div>
                    )}
                  </div>
                ) : can.admin ? <VivaForm busy={act.isPending} onSave={(b) => run('viva', b)} /> : <p className="text-sm text-muted-foreground">Scheduled once every examiner has reported.</p>}
              </Section>
            )}
          </>
        )}
      </div>
    </div>
  )
}

function Section({ icon, title, action, children }: { icon: ReactNode; title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-xl border border-border p-4">
      <div className="mb-3 flex items-center justify-between gap-2"><h3 className="flex items-center gap-2 text-sm font-semibold">{icon}{title}</h3>{action}</div>
      {children}
    </section>
  )
}

function Fold({ label, children }: { label: string; children: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false)
  return open ? <div className="mt-3 space-y-3 rounded-lg bg-muted/60 p-3">{children(() => setOpen(false))}</div> : <Button size="sm" variant="outline" className="mt-3" onClick={() => setOpen(true)}>{label}</Button>
}

function ReportForm({ onSave, busy }: { onSave: (b: object) => void; busy: boolean }) {
  const [summary, setSummary] = useState('')
  const [nextPlan, setNextPlan] = useState('')
  return <Fold label="Submit progress report">{(close) => <>
    <Field label="Work done this half-year">{(id) => <textarea id={id} rows={3} className={area} value={summary} onChange={(e) => setSummary(e.target.value)} />}</Field>
    <Field label="Plan for the next half-year">{(id) => <textarea id={id} rows={2} className={area} value={nextPlan} onChange={(e) => setNextPlan(e.target.value)} />}</Field>
    <Button size="sm" loading={busy} onClick={() => { onSave({ summary, nextPlan }); close() }}>Submit to supervisor</Button>
  </>}</Fold>
}

function ReviewReport({ onSave, busy }: { onSave: (status: string, remarks: string) => void; busy: boolean }) {
  const [remarks, setRemarks] = useState('')
  return (
    <div className="mt-2 flex flex-wrap gap-2">
      <Input aria-label="Remarks" placeholder="Remarks" className="min-w-48 flex-1" value={remarks} onChange={(e) => setRemarks(e.target.value)} />
      <Button size="sm" loading={busy} onClick={() => onSave('ACCEPTED', remarks || 'Satisfactory progress.')}>Accept</Button>
      <Button size="sm" variant="outline" onClick={() => onSave('REVISE', remarks || 'Please revise.')}>Ask to revise</Button>
    </div>
  )
}

function MeetingForm({ onSave, busy }: { onSave: (b: object) => void; busy: boolean }) {
  const [m, setM] = useState({ type: 'RAC', date: new Date().toISOString().slice(0, 10), members: '', outcome: 'SATISFACTORY', minutes: '' })
  return <Fold label="Record meeting">{(close) => <>
    <div className="grid gap-3 sm:grid-cols-3">
      <Field label="Type">{(id) => <Select id={id} value={m.type} onChange={(e) => setM({ ...m, type: e.target.value })}><option value="RAC">RAC</option><option value="DRC">DRC</option><option value="PRE_SUBMISSION">Pre-submission seminar</option></Select>}</Field>
      <Field label="Date">{(id) => <Input id={id} type="date" value={m.date} onChange={(e) => setM({ ...m, date: e.target.value })} />}</Field>
      <Field label="Outcome">{(id) => <Select id={id} value={m.outcome} onChange={(e) => setM({ ...m, outcome: e.target.value })}><option value="SATISFACTORY">Satisfactory</option><option value="REVISE">Revise</option><option value="PENDING">Pending</option></Select>}</Field>
    </div>
    <Field label="Members (comma-separated)">{(id) => <Input id={id} value={m.members} onChange={(e) => setM({ ...m, members: e.target.value })} />}</Field>
    <Field label="Minutes">{(id) => <textarea id={id} rows={2} className={area} value={m.minutes} onChange={(e) => setM({ ...m, minutes: e.target.value })} />}</Field>
    <Button size="sm" loading={busy} onClick={() => { onSave(m); close() }}>Save meeting</Button>
  </>}</Fold>
}

function PublicationForm({ onSave, busy }: { onSave: (b: object) => void; busy: boolean }) {
  const [p, setP] = useState({ title: '', venue: '', year: String(new Date().getFullYear()), doi: '', indexed: 'SCOPUS', type: 'JOURNAL' })
  return <Fold label="Add publication">{(close) => <>
    <Field label="Title">{(id) => <Input id={id} value={p.title} onChange={(e) => setP({ ...p, title: e.target.value })} />}</Field>
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Journal / conference">{(id) => <Input id={id} value={p.venue} onChange={(e) => setP({ ...p, venue: e.target.value })} />}</Field>
      <Field label="DOI">{(id) => <Input id={id} value={p.doi} onChange={(e) => setP({ ...p, doi: e.target.value })} />}</Field>
      <Field label="Year">{(id) => <Input id={id} type="number" value={p.year} onChange={(e) => setP({ ...p, year: e.target.value })} />}</Field>
      <Field label="Indexed in">{(id) => <Select id={id} value={p.indexed} onChange={(e) => setP({ ...p, indexed: e.target.value })}><option value="SCOPUS">Scopus</option><option value="WOS">Web of Science</option><option value="UGC_CARE">UGC-CARE</option><option value="OTHER">Other</option></Select>}</Field>
    </div>
    <Button size="sm" loading={busy} onClick={() => { onSave({ ...p, year: Number(p.year) }); close() }}>Add</Button>
  </>}</Fold>
}

function ThesisForm({ onSave, busy, defaultTitle }: { onSave: (b: object) => void; busy: boolean; defaultTitle: string }) {
  const [t, setT] = useState({ title: defaultTitle, abstract: '', text: '' })
  return <Fold label="Submit thesis">{(close) => <>
    <Field label="Title">{(id) => <Input id={id} value={t.title} onChange={(e) => setT({ ...t, title: e.target.value })} />}</Field>
    <Field label="Abstract (min. 100 characters)" hint={`${t.abstract.length} characters`}>{(id) => <textarea id={id} rows={4} className={area} value={t.abstract} onChange={(e) => setT({ ...t, abstract: e.target.value })} />}</Field>
    <Field label="Full text (paste chapters for the similarity check)">{(id) => <textarea id={id} rows={6} className={area} value={t.text} onChange={(e) => setT({ ...t, text: e.target.value })} />}</Field>
    <Button size="sm" loading={busy} onClick={() => { onSave(t); close() }}>Run similarity check & submit</Button>
  </>}</Fold>
}

function ExaminerForm({ onSave, busy }: { onSave: (b: object) => void; busy: boolean }) {
  const [e, setE] = useState({ name: '', affiliation: '', type: 'EXTERNAL_INDIA' })
  return <Fold label="Appoint examiner">{(close) => <>
    <div className="grid gap-3 sm:grid-cols-3">
      <Field label="Name">{(id) => <Input id={id} value={e.name} onChange={(ev) => setE({ ...e, name: ev.target.value })} />}</Field>
      <Field label="Affiliation">{(id) => <Input id={id} value={e.affiliation} onChange={(ev) => setE({ ...e, affiliation: ev.target.value })} />}</Field>
      <Field label="Type">{(id) => <Select id={id} value={e.type} onChange={(ev) => setE({ ...e, type: ev.target.value })}><option value="EXTERNAL_INDIA">External (India)</option><option value="EXTERNAL_ABROAD">External (abroad)</option><option value="INTERNAL">Internal</option></Select>}</Field>
    </div>
    <Button size="sm" loading={busy} onClick={() => { onSave(e); close() }}>Send invitation</Button>
  </>}</Fold>
}

function VivaForm({ onSave, busy }: { onSave: (b: object) => void; busy: boolean }) {
  const [v, setV] = useState(() => { const d = new Date(); d.setDate(d.getDate() + 14); return { date: d.toISOString().slice(0, 10), panel: '', mode: 'HYBRID' } })
  return <Fold label="Schedule viva">{(close) => <>
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Date">{(id) => <Input id={id} type="date" value={v.date} onChange={(e) => setV({ ...v, date: e.target.value })} />}</Field>
      <Field label="Mode">{(id) => <Select id={id} value={v.mode} onChange={(e) => setV({ ...v, mode: e.target.value })}><option value="HYBRID">Hybrid</option><option value="IN_PERSON">In person</option></Select>}</Field>
    </div>
    <Field label="Panel (comma-separated)">{(id) => <Input id={id} value={v.panel} onChange={(e) => setV({ ...v, panel: e.target.value })} />}</Field>
    <Button size="sm" loading={busy} onClick={() => { onSave(v); close() }}>Schedule</Button>
  </>}</Fold>
}
