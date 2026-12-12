import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { FileBadge, Printer, Plus, TrendingUp } from 'lucide-react'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/queries'
import { useFormat, useMe } from '@/lib/session'
import type { CertificateIssue, CertificateKind, PromotionRun } from '@/types'
import { DataTable } from '@/components/DataTable'
import { Badge, Button, Card, Dialog, Field, Input, PageHeader, Select, Skeleton, Tabs, useToast } from '@/components/ui'

type Row = CertificateIssue & { learnerName: string; label: string }
type Full = CertificateIssue & { label: string; institution: { name: string; city: string; affiliation: string }; learner: { name: string; admissionNo: string; dob: string; gender: string; nationality: string; guardian: string; guardianRelation: string; category: string; enrolledOn: string; apaarId?: string; className?: string; section: string }; attendance: { present: number; total: number } | null; duesCleared: boolean }
const KINDS: { id: CertificateKind; label: string; hint: string }[] = [
  { id: 'BONAFIDE', label: 'Bonafide certificate', hint: 'Proof of current enrolment — passports, bank accounts, scholarships' },
  { id: 'TC', label: 'Transfer certificate (TC)', hint: 'Issued when a learner leaves; checks fee dues' },
  { id: 'CHARACTER', label: 'Character certificate', hint: 'Conduct during the period of study' },
  { id: 'STUDY', label: 'Study certificate', hint: 'Years and classes studied (state quota, domicile)' },
  { id: 'STUDY_CONDUCT', label: 'Study & conduct certificate', hint: 'Years studied plus conduct — for admission to the next school or college' },
  { id: 'MIGRATION', label: 'Migration certificate', hint: 'For moving to another board or university' },
]
const e = (v: unknown) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** Certificates with serial numbers and printable formats; year-end promotion for schools. */
export default function CertificatesPage() {
  const { tenant } = useMe()
  const [tab, setTab] = useState<'certs' | 'promotion'>('certs')
  return (
    <>
      <PageHeader title="Certificates & promotion" crumbs={[{ label: 'Learner records' }, { label: 'Certificates' }]} description="Serial-numbered certificates in the board formats, and the year-end move to the next class" />
      {tenant?.type === 'SCHOOL' && <Tabs className="mb-4" value={tab} onChange={setTab} items={[{ value: 'certs', label: 'Certificates' }, { value: 'promotion', label: 'Year-end promotion' }]} />}
      {tab === 'certs' ? <Certs /> : <Promotion />}
    </>
  )
}

function Certs() {
  const f = useFormat()
  const qc = useQueryClient()
  const toast = useToast()
  const q = useQuery({ queryKey: ['certificates'], queryFn: () => api.get<Row[]>('/certificates') })
  const [issuing, setIssuing] = useState(false)
  const cancel = useMutation({ mutationFn: ({ id, reason }: { id: string; reason: string }) => api.post(`/certificates/${id}/cancel`, { reason }), onSuccess: () => void qc.invalidateQueries({ queryKey: ['certificates'] }), onError: (er) => toast(errorMessage(er), 'error') })
  const print = async (id: string) => {
    const c = await api.get<Full>(`/certificates/${id}`)
    const w = window.open('', '_blank'); if (!w) return
    const L = c.learner
    const body = c.kind === 'TC'
      ? `<table>${[['Name of the pupil', L.name], ['Admission number', L.admissionNo], ['APAAR ID', L.apaarId ?? '—'], ['Father’s / guardian’s name', `${L.guardian} (${L.guardianRelation})`], ['Nationality', L.nationality], ['Category', L.category], ['Date of birth', L.dob], ['Date of admission', L.enrolledOn], ['Class last studied', `${L.className} (${L.section})`], ['Attendance (days present / working days)', c.attendance ? `${c.attendance.present} / ${c.attendance.total}` : '—'], ['Whether all dues paid', c.duesCleared ? 'Yes' : (c.fields.duesWaived === 'yes' ? 'Waived' : 'No')], ['General conduct', c.fields.conduct || 'Good'], ['Date of leaving', c.fields.leavingDate], ['Reason for leaving', c.fields.reason], ['Remarks', c.fields.remarks || '—']].map(([k, v], i) => `<tr><td>${i + 1}.</td><td>${e(k)}</td><td><b>${e(v)}</b></td></tr>`).join('')}</table>`
      : `<p class="body">This is to certify that <b>${e(L.name)}</b>, ${L.gender === 'F' ? 'daughter' : L.gender === 'M' ? 'son' : 'ward'} of <b>${e(L.guardian)}</b>, admission number <b>${e(L.admissionNo)}</b>, date of birth <b>${e(L.dob)}</b>, ${c.kind === 'BONAFIDE' ? `is a bonafide student of this institution, studying in <b>${e(L.className)}</b> (${e(L.section)}) during the current academic year.` : c.kind === 'CHARACTER' ? `studied in this institution from ${e(L.enrolledOn)}. To the best of our knowledge, ${L.gender === 'F' ? 'her' : 'his'} conduct and character were <b>${e(c.fields.conduct || 'good')}</b>.` : c.kind === 'STUDY' ? `studied in this institution from ${e(L.enrolledOn)} and is presently in ${e(L.className)}.` : c.kind === 'STUDY_CONDUCT' ? `studied in this institution from <b>${e(L.enrolledOn)}</b>${c.fields.leavingDate ? ` to <b>${e(c.fields.leavingDate)}</b>` : ' to date'}, last in <b>${e(L.className)}</b> (${e(L.section)}). During this period ${L.gender === 'F' ? 'her' : 'his'} conduct was <b>${e(c.fields.conduct || 'good')}</b>${c.attendance ? ` and attendance ${c.attendance.present} of ${c.attendance.total} working days` : ''}. We wish ${L.gender === 'F' ? 'her' : 'him'} success in future studies.` : `has been permitted to migrate to another board / university. The institution has no objection.`}</p>${c.fields.purpose ? `<p class="body">Issued on request for the purpose of: <b>${e(c.fields.purpose)}</b>.</p>` : ''}`
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${e(c.serial)}</title><style>body{font-family:Georgia,serif;margin:40px;color:#111}h1{text-align:center;margin:0;font-size:24px}.sub{text-align:center;font-size:13px;margin:4px 0 18px}h2{text-align:center;font-size:18px;text-decoration:underline;margin:18px 0}.meta{display:flex;justify-content:space-between;font-size:13px}.body{font-size:16px;line-height:1.9;text-align:justify}table{width:100%;border-collapse:collapse;font-size:14px}td{border-bottom:1px dotted #999;padding:6px 4px;vertical-align:top}td:first-child{width:28px}.sign{display:flex;justify-content:space-between;margin-top:70px;font-size:14px}.void{color:#b91c1c;text-align:center;font-weight:bold;font-size:22px}@page{size:A4;margin:16mm}</style></head><body>${c.status === 'CANCELLED' ? '<p class="void">CANCELLED</p>' : ''}<h1>${e(c.institution.name)}</h1><p class="sub">${e(c.institution.city)}${c.institution.affiliation ? ` · ${e(c.institution.affiliation)}` : ''}</p><div class="meta"><span>No. ${e(c.serial)}</span><span>Date: ${new Date(c.issuedAt).toLocaleDateString('en-IN')}</span></div><h2>${e(c.label.toUpperCase())}</h2>${body}<div class="sign"><span>Prepared by: ${e(c.issuedBy)}</span><span>Principal / Head of Institution<br>(seal)</span></div><script>onload=()=>print()</script></body></html>`)
    w.document.close()
  }
  if (!q.data) return <Skeleton className="h-64" />
  return (
    <>
      <DataTable rows={q.data} rowKey={(r) => r.id} exportName="certificates" searchPlaceholder="Search name or serial"
        toolbar={<Button onClick={() => setIssuing(true)}><Plus />Issue certificate</Button>}
        tabs={[{ id: 'all', label: 'All', test: () => true }, ...KINDS.map((k) => ({ id: k.id, label: k.label.replace(' certificate', '').replace(' (TC)', ''), test: (r: Row) => r.kind === k.id }))]}
        columns={[
          { key: 'serial', header: 'Serial', cell: (r) => <span className="font-mono text-xs">{r.serial}</span>, value: (r) => r.serial },
          { key: 'name', header: 'Learner', cell: (r) => <span className="font-medium">{r.learnerName}</span>, value: (r) => r.learnerName },
          { key: 'kind', header: 'Type', cell: (r) => r.label, value: (r) => r.label, hideBelow: 'md' },
          { key: 'date', header: 'Issued', cell: (r) => f.date(r.issuedAt), value: (r) => r.issuedAt },
          { key: 'status', header: 'Status', cell: (r) => <Badge variant={r.status === 'ISSUED' ? 'success' : 'danger'}>{r.status.toLowerCase()}</Badge>, value: (r) => r.status },
          { key: 'act', header: '', cell: (r) => <div className="flex justify-end gap-1"><Button size="sm" variant="outline" onClick={() => void print(r.id)}><Printer />Print</Button>{r.status === 'ISSUED' && <Button size="sm" variant="ghost" onClick={() => { const reason = window.prompt('Why is this certificate being cancelled?'); if (reason) cancel.mutate({ id: r.id, reason }) }}>Cancel</Button>}</div> },
        ]} />
      {issuing && <IssueDialog onClose={() => setIssuing(false)} />}
    </>
  )
}

function IssueDialog({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient()
  const toast = useToast()
  const [kind, setKind] = useState<CertificateKind>('BONAFIDE')
  const [q, setQ] = useState('')
  const [learnerId, setLearnerId] = useState('')
  const [fields, setFields] = useState<Record<string, string>>({ conduct: 'Good', leavingDate: new Date().toISOString().slice(0, 10) })
  const [withdraw, setWithdraw] = useState(true)
  const found = useQuery({ queryKey: ['cert-search', q], queryFn: () => api.get<{ items: { id: string; firstName: string; lastName: string; admissionNo: string }[] }>(`/learners?q=${encodeURIComponent(q)}&pageSize=6`), enabled: q.length >= 2 })
  const issue = useMutation({ mutationFn: () => api.post<CertificateIssue>('/certificates', { kind, learnerId, fields, markWithdrawn: withdraw }), onSuccess: (c) => { toast(`Issued ${c.serial}`); void qc.invalidateQueries({ queryKey: ['certificates'] }); onClose() }, onError: (er) => toast(errorMessage(er), 'error') })
  const set = (k: string, v: string) => setFields({ ...fields, [k]: v })
  return (
    <Dialog open wide onClose={onClose} title="Issue a certificate" footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button disabled={!learnerId} loading={issue.isPending} onClick={() => issue.mutate()}><FileBadge />Issue</Button></>}>
      <div className="grid gap-2 sm:grid-cols-2">{KINDS.map((k) => <button key={k.id} onClick={() => setKind(k.id)} className={`cursor-pointer rounded-lg border p-3 text-start text-sm ${kind === k.id ? 'border-brand bg-brand-soft' : 'border-border hover:bg-muted'}`}><span className="block font-medium">{k.label}</span><span className="block text-xs text-muted-foreground">{k.hint}</span></button>)}</div>
      <Field label="Learner" className="mt-3">{(id) => <Input id={id} placeholder="Type a name or admission number" value={q} onChange={(ev) => { setQ(ev.target.value); setLearnerId('') }} />}</Field>
      <div className="mt-2 flex flex-wrap gap-1">{found.data?.items.map((l) => <button key={l.id} onClick={() => { setLearnerId(l.id); setQ(`${l.firstName} ${l.lastName}`) }} className={`cursor-pointer rounded-full border px-2.5 py-0.5 text-xs ${learnerId === l.id ? 'border-brand bg-brand-soft' : 'border-border'}`}>{l.firstName} {l.lastName} · {l.admissionNo}</button>)}</div>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        {(kind === 'BONAFIDE' || kind === 'STUDY') && <Field label="Purpose">{(id) => <Input id={id} placeholder="e.g. Passport application" value={fields.purpose ?? ''} onChange={(ev) => set('purpose', ev.target.value)} />}</Field>}
        {(kind === 'CHARACTER' || kind === 'TC' || kind === 'STUDY_CONDUCT') && <Field label="Conduct">{(id) => <Select id={id} value={fields.conduct} onChange={(ev) => set('conduct', ev.target.value)}>{['Excellent', 'Very good', 'Good', 'Satisfactory'].map((x) => <option key={x}>{x}</option>)}</Select>}</Field>}
        {kind === 'STUDY_CONDUCT' && <Field label="Studied until">{(id) => <Input id={id} type="date" value={fields.leavingDate} onChange={(ev) => set('leavingDate', ev.target.value)} />}</Field>}
        {kind === 'TC' && <>
          <Field label="Date of leaving">{(id) => <Input id={id} type="date" value={fields.leavingDate} onChange={(ev) => set('leavingDate', ev.target.value)} />}</Field>
          <Field label="Reason for leaving">{(id) => <Input id={id} placeholder="e.g. Parent’s transfer" value={fields.reason ?? ''} onChange={(ev) => set('reason', ev.target.value)} />}</Field>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={fields.duesWaived === 'yes'} onChange={(ev) => set('duesWaived', ev.target.checked ? 'yes' : '')} />Outstanding dues waived by the management</label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={withdraw} onChange={(ev) => setWithdraw(ev.target.checked)} />Mark the learner as withdrawn</label>
        </>}
      </div>
    </Dialog>
  )
}

function Promotion() {
  const qc = useQueryClient()
  const toast = useToast()
  const runs = useQuery({ queryKey: ['promotion'], queryFn: () => api.get<PromotionRun[]>('/promotion') })
  const learners = useQuery({ queryKey: ['promo-names'], queryFn: () => api.get<{ items: { id: string; firstName: string; lastName: string }[] }>('/learners?pageSize=2000') })
  const sections = useQuery({ queryKey: ['academics'], queryFn: () => api.get<{ sections: { id: string; name: string }[] }>('/academics') })
  const draft = runs.data?.find((r) => r.status === 'DRAFT')
  const make = useMutation({ mutationFn: () => api.post('/promotion/draft'), onSuccess: () => void qc.invalidateQueries({ queryKey: ['promotion'] }), onError: (er) => toast(errorMessage(er), 'error') })
  const setRow = useMutation({ mutationFn: ({ l, d }: { l: string; d: string }) => api.patch(`/promotion/${draft!.id}/rows/${l}`, { decision: d }), onSuccess: () => void qc.invalidateQueries({ queryKey: ['promotion'] }), onError: (er) => toast(errorMessage(er), 'error') })
  const apply = useMutation({ mutationFn: () => api.post<{ promoted: number; detained: number; graduated: number }>(`/promotion/${draft!.id}/apply`), onSuccess: (r) => { toast(`${r.promoted} promoted · ${r.detained} retained · ${r.graduated} graduated`); void qc.invalidateQueries() }, onError: (er) => toast(errorMessage(er), 'error') })
  const nm = (id: string) => { const l = learners.data?.items.find((x) => x.id === id); return l ? `${l.firstName} ${l.lastName}` : id }
  const sn = (id: string | null) => (id ? sections.data?.sections.find((s) => s.id === id)?.name ?? id : '—')
  if (!runs.data) return <Skeleton className="h-64" />
  if (!draft) return (
    <Card className="p-6 text-sm">
      <p className="flex items-center gap-2 font-semibold"><TrendingUp className="size-4" />Prepare year-end promotion</p>
      <p className="mt-1 text-muted-foreground">Proposes the next class for every learner from attendance and published results. Under the RTE Act (as amended in 2019) learners up to Grade 8 are not held back automatically — they are flagged for review instead. Nothing changes until you apply.</p>
      {runs.data.some((r) => r.status === 'APPLIED') && <p className="mt-2 text-xs text-muted-foreground">Last applied {runs.data.find((r) => r.status === 'APPLIED')!.createdAt.slice(0, 10)}.</p>}
      <Button className="mt-4" loading={make.isPending} onClick={() => make.mutate()}>Prepare draft</Button>
    </Card>
  )
  const counts = draft.rows.reduce<Record<string, number>>((a, r) => ({ ...a, [r.decision]: (a[r.decision] ?? 0) + 1 }), {})
  return (
    <>
      <Card className="mb-3 flex flex-wrap items-center gap-3 p-4 text-sm">
        <span className="flex-1">Draft: <b>{counts.PROMOTE ?? 0}</b> promote · <b>{counts.DETAIN ?? 0}</b> retain · <b>{counts.GRADUATE ?? 0}</b> graduate · <b>{draft.rows.filter((r) => r.reason !== 'Meets requirements' && r.reason !== 'Completed the final class').length}</b> flagged for review</span>
        <Button variant="destructive" loading={apply.isPending} onClick={() => { if (window.confirm('Move every learner to the class shown? This updates sections for the new year.')) apply.mutate() }}>Apply promotion</Button>
      </Card>
      <DataTable rows={draft.rows} rowKey={(r) => r.learnerId} exportName="promotion-draft" searchPlaceholder="Search learner"
        tabs={[{ id: 'flag', label: 'Needs review', test: (r) => r.reason !== 'Meets requirements' && r.reason !== 'Completed the final class' }, { id: 'all', label: 'All', test: () => true }, { id: 'det', label: 'Retain', test: (r) => r.decision === 'DETAIN' }, { id: 'grad', label: 'Graduate', test: (r) => r.decision === 'GRADUATE' }]}
        columns={[
          { key: 'n', header: 'Learner', cell: (r) => <span className="font-medium">{nm(r.learnerId)}</span>, value: (r) => nm(r.learnerId) },
          { key: 'from', header: 'From', cell: (r) => sn(r.fromSectionId), value: (r) => sn(r.fromSectionId) },
          { key: 'to', header: 'To', cell: (r) => sn(r.toSectionId), value: (r) => sn(r.toSectionId) },
          { key: 'why', header: 'Why', cell: (r) => <span className="text-xs text-muted-foreground">{r.reason}</span>, value: (r) => r.reason, hideBelow: 'md' },
          { key: 'd', header: 'Decision', cell: (r) => <Select aria-label="Decision" className="w-auto" value={r.decision} onChange={(ev) => setRow.mutate({ l: r.learnerId, d: ev.target.value })}><option value="PROMOTE">Promote</option><option value="DETAIN">Retain</option><option value="GRADUATE">Graduate</option></Select>, value: (r) => r.decision },
        ]} />
    </>
  )
}
