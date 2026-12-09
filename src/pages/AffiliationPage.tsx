import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, Plus, Printer, Trash2, X } from 'lucide-react'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/queries'
import { useFormat, useMe } from '@/lib/session'
import { cn } from '@/lib/utils'
import type { AffiliationApp } from '@/types'
import { DataTable } from '@/components/DataTable'
import { Badge, Button, Card, Dialog, EmptyState, Field, Input, PageHeader, Select, Skeleton, StatCard, useToast } from '@/components/ui'

const STAGES: AffiliationApp['stage'][] = ['APPLIED', 'SCRUTINY', 'INSPECTION', 'COMMITTEE', 'APPROVED']
const TONE = { APPLIED: 'outline', SCRUTINY: 'info', INSPECTION: 'warning', COMMITTEE: 'info', APPROVED: 'success', REJECTED: 'danger' } as const
const AREAS = ['infrastructure', 'faculty', 'library', 'labs', 'governance']
const KIND = { NEW: 'New college', RENEWAL: 'Renewal', NEW_COURSE: 'Additional programme' }
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

/** University affiliation of colleges: application → fee → document scrutiny → inspection → committee → certificate. */
export default function AffiliationPage() {
  const f = useFormat()
  const q = useQuery({ queryKey: ['affiliation'], queryFn: () => api.get<AffiliationApp[]>('/affiliation') })
  const [open, setOpen] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  if (!q.data) return <Skeleton className="h-64" />
  const rows = q.data
  const current = rows.find((r) => r.id === open)
  const soon = rows.filter((r) => r.validUntil && Date.parse(r.validUntil) - Date.now() < 180 * 86400_000)
  return (
    <>
      <PageHeader title="College affiliation" crumbs={[{ label: 'University' }, { label: 'Affiliation' }]} description="Affiliate colleges and new programmes: scrutiny, inspection, committee decision and certificate — with renewals tracked"
        actions={<Button onClick={() => setAdding(true)}><Plus />Register application</Button>} />
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="In process" value={rows.filter((r) => r.stage !== 'APPROVED' && r.stage !== 'REJECTED').length} tone="info" />
        <StatCard label="Awaiting inspection" value={rows.filter((r) => r.stage === 'INSPECTION').length} tone="warning" />
        <StatCard label="Affiliated" value={rows.filter((r) => r.stage === 'APPROVED').length} tone="success" />
        <StatCard label="Renewal due in 6 months" value={soon.length} tone={soon.length ? 'danger' : 'success'} />
      </div>
      <Card className="mb-4 overflow-x-auto p-4">
        <div className="flex min-w-[34rem] items-stretch gap-2">
          {STAGES.map((s) => (
            <div key={s} className="flex-1 rounded-lg bg-muted/50 p-3 text-center">
              <p className="text-2xl font-semibold tabular-nums">{rows.filter((r) => r.stage === s).length}</p>
              <p className="text-xs text-muted-foreground">{s.toLowerCase()}</p>
            </div>
          ))}
        </div>
      </Card>
      <DataTable rows={rows} rowKey={(r) => r.id} exportName="affiliation" searchPlaceholder="Search college or number" onRowClick={(r) => setOpen(r.id)}
        empty={<EmptyState title="No applications" />}
        tabs={[{ id: 'open', label: 'In process', test: (r) => r.stage !== 'APPROVED' && r.stage !== 'REJECTED' }, { id: 'ok', label: 'Affiliated', test: (r) => r.stage === 'APPROVED' }, { id: 'all', label: 'All', test: () => true }]}
        columns={[
          { key: 'n', header: 'Application', cell: (r) => <span className="font-mono text-xs">{r.number}</span>, value: (r) => r.number, hideBelow: 'md' },
          { key: 'c', header: 'College', cell: (r) => <div><p className="font-medium">{r.college}</p><p className="text-xs text-muted-foreground">{r.city} · {KIND[r.kind]}</p></div>, value: (r) => `${r.college} ${r.city}` },
          { key: 'p', header: 'Programmes', cell: (r) => <span className="text-xs">{r.programmes.map((p) => `${p.name} (${p.intake})`).join(', ')}</span>, value: (r) => r.programmes.length, hideBelow: 'lg' },
          { key: 's', header: 'Stage', cell: (r) => <Badge variant={TONE[r.stage]}>{r.stage.toLowerCase()}</Badge>, value: (r) => STAGES.indexOf(r.stage) },
          { key: 'v', header: 'Valid until', cell: (r) => r.validUntil ? f.date(r.validUntil) : '—', value: (r) => r.validUntil, hideBelow: 'sm' },
        ]} />
      {current && <AppDialog a={current} onClose={() => setOpen(null)} />}
      {adding && <NewDialog onClose={() => setAdding(false)} />}
    </>
  )
}

function AppDialog({ a, onClose }: { a: AffiliationApp; onClose: () => void }) {
  const f = useFormat()
  const { tenant } = useMe()
  const qc = useQueryClient()
  const toast = useToast()
  const [docs, setDocs] = useState(a.documents.map((d) => d.ok))
  const [insp, setInsp] = useState({ date: new Date(Date.now() + 14 * 86400_000).toISOString().slice(0, 10), team: 'Dean of Colleges, Professor (subject expert), Finance officer' })
  const [scores, setScores] = useState<Record<string, string>>(Object.fromEntries(AREAS.map((k) => [k, String(a.inspection?.scores[k] ?? '')])))
  const [report, setReport] = useState(a.inspection?.report ?? '')
  const [note, setNote] = useState('')
  const act = useMutation({ mutationFn: (body: object) => api.patch(`/affiliation/${a.id}`, body), onSuccess: () => { toast('Updated'); void qc.invalidateQueries({ queryKey: ['affiliation'] }) }, onError: (e) => toast(errorMessage(e), 'error') })
  const avg = a.inspection && Object.keys(a.inspection.scores).length ? Object.values(a.inspection.scores).reduce((x, y) => x + y, 0) / Object.keys(a.inspection.scores).length : null
  const print = () => {
    const w = window.open('', '_blank'); if (!w) return
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(a.certificateNo ?? '')}</title><style>body{font-family:Georgia,serif;margin:50px;color:#111;text-align:center}.b{border:6px double #1e3a8a;padding:40px}h1{margin:0;font-size:26px}h2{font-size:20px;letter-spacing:2px;margin:28px 0}p{font-size:16px;line-height:1.8}table{margin:12px auto;border-collapse:collapse}td,th{border:1px solid #999;padding:6px 14px}.s{display:flex;justify-content:space-between;margin-top:60px}@page{size:A4;margin:14mm}</style></head><body><div class="b"><h1>${esc(tenant?.name ?? '')}</h1><p>Certificate No. <b>${esc(a.certificateNo ?? '')}</b></p><h2>CERTIFICATE OF ${a.kind === 'NEW' ? 'PROVISIONAL ' : ''}AFFILIATION</h2><p>This is to certify that <b>${esc(a.college)}</b>, ${esc(a.city)}, is ${a.kind === 'NEW' ? 'provisionally ' : ''}affiliated to the University for the following programme(s), valid until <b>${esc(a.validUntil ?? '')}</b>, subject to the conditions of affiliation.</p><table><tr><th>Programme</th><th>Sanctioned intake</th></tr>${a.programmes.map((p) => `<tr><td>${esc(p.name)}</td><td>${p.intake}</td></tr>`).join('')}</table><div class="s"><span>Date: ${new Date().toLocaleDateString('en-GB')}</span><span>Registrar<br>(seal)</span></div></div><script>onload=()=>print()</script></body></html>`)
    w.document.close()
  }
  return (
    <Dialog open wide onClose={onClose} title={a.college} description={`${a.number} · ${KIND[a.kind]} · principal ${a.principal || '—'} · ${a.city}`}
      footer={<>{a.stage === 'APPROVED' && <Button variant="outline" className="mr-auto" onClick={print}><Printer />Certificate</Button>}<Button variant="outline" onClick={onClose}>Close</Button></>}>
      <ol className="mb-4 flex flex-wrap items-center gap-1 text-xs">
        {STAGES.map((s, i) => { const at = a.stage === 'REJECTED' ? -1 : STAGES.indexOf(a.stage); return <li key={s} className={cn('rounded-full px-2 py-0.5', i < at ? 'bg-success/15 text-success' : i === at ? 'bg-brand text-brand-foreground' : 'bg-muted text-muted-foreground')}>{s.toLowerCase()}</li> })}
        {a.stage === 'REJECTED' && <li className="rounded-full bg-danger px-2 py-0.5 text-white">rejected</li>}
      </ol>
      <p className="text-sm"><b>Programmes:</b> {a.programmes.map((p) => `${p.name} (intake ${p.intake})`).join(' · ')}</p>
      <p className="mt-1 text-sm"><b>Processing fee:</b> {f.money(a.fee)} {a.feePaid ? <Badge variant="success">paid</Badge> : <Button size="sm" variant="outline" className="ml-2" onClick={() => act.mutate({ action: 'fee' })}>Record payment</Button>}</p>

      {a.stage === 'APPLIED' && <Button className="mt-4" disabled={!a.feePaid} onClick={() => act.mutate({ action: 'scrutiny' })}>Take up for scrutiny</Button>}

      {(a.stage === 'SCRUTINY' || a.stage !== 'APPLIED') && (
        <div className="mt-4">
          <p className="mb-1 text-sm font-semibold">Documents</p>
          <ul className="space-y-1 text-sm">{a.documents.map((d, i) => (
            <li key={d.name} className="flex items-center gap-2 rounded border px-2 py-1">
              <span className="flex-1">{d.name}</span>
              {a.stage === 'SCRUTINY' ? (<>
                <Button size="sm" variant={docs[i] === true ? 'default' : 'outline'} aria-label={`${d.name} in order`} onClick={() => setDocs(docs.map((x, j) => (j === i ? true : x)))}><Check /></Button>
                <Button size="sm" variant={docs[i] === false ? 'destructive' : 'outline'} aria-label={`${d.name} deficient`} onClick={() => setDocs(docs.map((x, j) => (j === i ? false : x)))}><X /></Button>
              </>) : <Badge variant={d.ok ? 'success' : d.ok === false ? 'danger' : 'outline'}>{d.ok ? 'in order' : d.ok === false ? 'deficient' : 'pending'}</Badge>}
            </li>))}
          </ul>
          {a.stage === 'SCRUTINY' && (<>
            <Button className="mt-2" variant="outline" size="sm" onClick={() => act.mutate({ action: 'docs', docs })}>Save document check</Button>
            <div className="mt-4 grid gap-3 rounded-lg border p-3 sm:grid-cols-[10rem_1fr_auto] sm:items-end">
              <Field label="Inspection date">{(id) => <Input id={id} type="date" value={insp.date} onChange={(e) => setInsp({ ...insp, date: e.target.value })} />}</Field>
              <Field label="Inspection team (comma-separated)">{(id) => <Input id={id} value={insp.team} onChange={(e) => setInsp({ ...insp, team: e.target.value })} />}</Field>
              <Button disabled={a.documents.some((d) => d.ok !== true)} title={a.documents.some((d) => d.ok !== true) ? 'Save all documents as in order first' : undefined} onClick={() => act.mutate({ action: 'inspection', date: insp.date, team: insp.team.split(',').map((x) => x.trim()).filter(Boolean) })}>Schedule</Button>
            </div>
          </>)}
        </div>
      )}

      {a.inspection && (
        <div className="mt-4 rounded-lg border p-3 text-sm">
          <p className="font-semibold">Inspection · {f.date(a.inspection.date)}</p>
          <p className="text-xs text-muted-foreground">{a.inspection.team.join(' · ')}</p>
          {a.stage === 'INSPECTION' ? (<>
            <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-5">{AREAS.map((k) => <Field key={k} label={`${k} (0–10)`}>{(id) => <Input id={id} type="number" min={0} max={10} value={scores[k]} onChange={(e) => setScores({ ...scores, [k]: e.target.value })} />}</Field>)}</div>
            <Field className="mt-2" label="Report">{(id) => <textarea id={id} className="min-h-20 w-full rounded-lg border bg-background p-2" value={report} onChange={(e) => setReport(e.target.value)} />}</Field>
            <Button className="mt-2" onClick={() => act.mutate({ action: 'report', scores: Object.fromEntries(AREAS.map((k) => [k, Number(scores[k])])), report })}>Submit report to committee</Button>
          </>) : (<>
            <div className="mt-2 flex flex-wrap gap-2">{AREAS.map((k) => <Badge key={k} variant={(a.inspection!.scores[k] ?? 0) >= 6 ? 'success' : 'warning'}>{k} {a.inspection!.scores[k] ?? '—'}/10</Badge>)}{avg !== null && <Badge variant="outline">average {avg.toFixed(1)}</Badge>}</div>
            {a.inspection.report && <p className="mt-2 whitespace-pre-wrap">{a.inspection.report}</p>}
          </>)}
        </div>
      )}

      {a.stage === 'COMMITTEE' && (
        <div className="mt-4 grid gap-2 sm:grid-cols-[1fr_auto_auto] sm:items-end">
          <Field label="Committee resolution">{(id) => <Input id={id} value={note} placeholder="e.g. Recommended with intake of 60; library to be strengthened" onChange={(e) => setNote(e.target.value)} />}</Field>
          <Button variant="destructive" disabled={!note.trim()} onClick={() => act.mutate({ action: 'decide', decision: 'reject', note })}>Reject</Button>
          <Button disabled={!note.trim()} onClick={() => act.mutate({ action: 'decide', decision: 'approve', note })}>Grant affiliation</Button>
        </div>
      )}
      {a.certificateNo && <p className="mt-4 rounded bg-success/10 p-2 text-sm">Certificate <b className="font-mono">{a.certificateNo}</b> · valid until {f.date(a.validUntil!)}{a.decision && ` · ${a.decision}`}</p>}
      {a.stage === 'REJECTED' && a.decision && <p className="mt-4 rounded bg-danger/10 p-2 text-sm">{a.decision}</p>}

      <p className="mb-1 mt-4 text-sm font-semibold">Timeline</p>
      <ul className="space-y-1 text-xs">{[...a.timeline].reverse().map((t, i) => <li key={i}><span className="text-muted-foreground">{f.date(t.at, { dateStyle: 'medium', timeStyle: 'short' })} · {t.by}</span> — {t.text}</li>)}</ul>
    </Dialog>
  )
}

function NewDialog({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient()
  const toast = useToast()
  const [b, setB] = useState({ college: '', city: '', principal: '', kind: 'NEW' as AffiliationApp['kind'], programmes: [{ name: 'B.Sc. Computer Science', intake: '60' }] })
  const save = useMutation({ mutationFn: () => api.post('/affiliation', { ...b, programmes: b.programmes.map((p) => ({ name: p.name, intake: Number(p.intake) })) }), onSuccess: () => { toast('Application registered'); void qc.invalidateQueries({ queryKey: ['affiliation'] }); onClose() }, onError: (e) => toast(errorMessage(e), 'error') })
  return (
    <Dialog open wide onClose={onClose} title="Register affiliation application" footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button loading={save.isPending} onClick={() => save.mutate()}>Register</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field className="sm:col-span-2" label="College">{(id) => <Input id={id} value={b.college} onChange={(e) => setB({ ...b, college: e.target.value })} />}</Field>
        <Field label="City">{(id) => <Input id={id} value={b.city} onChange={(e) => setB({ ...b, city: e.target.value })} />}</Field>
        <Field label="Principal">{(id) => <Input id={id} value={b.principal} onChange={(e) => setB({ ...b, principal: e.target.value })} />}</Field>
        <Field label="Type">{(id) => <Select id={id} value={b.kind} onChange={(e) => setB({ ...b, kind: e.target.value as AffiliationApp['kind'] })}>{Object.entries(KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>}</Field>
      </div>
      <p className="mb-1 mt-3 text-sm font-medium">Programmes & intake</p>
      <div className="space-y-2">{b.programmes.map((p, i) => (
        <div key={i} className="grid grid-cols-[1fr_6rem_auto] gap-2">
          <Input aria-label="Programme" value={p.name} onChange={(e) => setB({ ...b, programmes: b.programmes.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) })} />
          <Input aria-label="Intake" type="number" min={1} value={p.intake} onChange={(e) => setB({ ...b, programmes: b.programmes.map((x, j) => (j === i ? { ...x, intake: e.target.value } : x)) })} />
          <Button size="icon" variant="ghost" aria-label="Remove" disabled={b.programmes.length < 2} onClick={() => setB({ ...b, programmes: b.programmes.filter((_, j) => j !== i) })}><Trash2 /></Button>
        </div>))}
        <Button size="sm" variant="outline" onClick={() => setB({ ...b, programmes: [...b.programmes, { name: '', intake: '60' }] })}><Plus />Programme</Button>
      </div>
    </Dialog>
  )
}
