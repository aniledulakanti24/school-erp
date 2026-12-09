import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Briefcase, Building2, CalendarDays, MapPin, Plus, TrendingUp, Trophy, Users } from 'lucide-react'
import { api } from '@/lib/api'
import { errorMessage, useAcademics } from '@/lib/queries'
import { useFormat, useMe } from '@/lib/session'
import type { ApplicationStatus, PlacementApplication, PlacementDrive } from '@/types'
import { Badge, Button, Card, Dialog, EmptyState, Field, Input, PageHeader, Select, Skeleton, StatCard, Table, Td, Th, useToast } from '@/components/ui'

type DriveRow = PlacementDrive & { programNames: string[]; counts: { applied: number; shortlisted: number; offered: number }; mine: PlacementApplication | null; eligibility: { ok: boolean; reason: string; cgpa?: number | null } | null }
type Data = { drives: DriveRow[]; stats: { drives: number; open: number; offers: number; placedPct: number | null; highest: number | null; median: number | null }; children?: (PlacementApplication & { drive: string; role: string })[] }
type Applicant = PlacementApplication & { name: string; admissionNo: string; program?: string; cgpa: number | null; next: ApplicationStatus[] }
const STATUS_TONE: Record<string, 'success' | 'warning' | 'danger' | 'info' | 'muted'> = { APPLIED: 'muted', SHORTLISTED: 'info', OFFERED: 'warning', ACCEPTED: 'success', REJECTED: 'danger', DECLINED: 'muted' }

/** Campus placements: drives, CGPA-based eligibility, applications, offers and statistics. */
export default function PlacementsPage() {
  const { user } = useMe()
  const f = useFormat()
  const qc = useQueryClient()
  const toast = useToast()
  const q = useQuery({ queryKey: ['placements'], queryFn: () => api.get<Data>('/placements') })
  const [manage, setManage] = useState<DriveRow | null>(null)
  const [creating, setCreating] = useState(() => new URLSearchParams(window.location.search).get('new') === '1')
  const apply = useMutation({
    mutationFn: (id: string) => api.post(`/placements/${id}/apply`),
    onSuccess: () => { toast('Application submitted'); void qc.invalidateQueries({ queryKey: ['placements'] }) },
    onError: (e) => toast(errorMessage(e), 'error'),
  })
  const respond = useMutation({
    mutationFn: ({ id, status }: { id: string; status: ApplicationStatus }) => api.patch(`/placements/applications/${id}`, { status }),
    onSuccess: (_d, v) => { toast(v.status === 'ACCEPTED' ? 'Offer accepted — congratulations!' : 'Offer declined'); void qc.invalidateQueries({ queryKey: ['placements'] }) },
    onError: (e) => toast(errorMessage(e), 'error'),
  })
  if (q.error) return <><PageHeader title="Placements" /><Card><EmptyState icon={<Briefcase />} title={errorMessage(q.error)} /></Card></>
  if (!q.data) return <><PageHeader title="Placements" /><Skeleton className="h-96" /></>
  const { drives, stats } = q.data
  const admin = user.role === 'INST_ADMIN'

  return (
    <>
      <PageHeader title="Placements & internships" description={user.role === 'STUDENT' ? 'Drives you can apply to, based on your programme and CGPA' : 'Training & placement cell'}
        actions={admin && <Button onClick={() => setCreating(true)}><Plus className="size-4" />New drive</Button>} />
      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Open drives" value={stats.open} hint={`${stats.drives} this season`} icon={<Building2 />} />
        <StatCard label="Offers" value={stats.offers} icon={<Trophy />} tone="success" />
        <StatCard label="Final-year placed" value={stats.placedPct === null ? '—' : `${stats.placedPct}%`} icon={<Users />} tone="info" />
        <StatCard label="Highest / median CTC" value={stats.highest ? f.money(stats.highest) : '—'} hint={stats.median ? `median ${f.money(stats.median)}` : undefined} icon={<TrendingUp />} tone="warning" />
      </div>
      {q.data.children && (
        <Card className="mb-4 p-4">
          <p className="mb-2 text-sm font-semibold">Your child’s applications</p>
          {!q.data.children.length ? <p className="text-sm text-muted-foreground">No applications yet.</p> : (
            <ul className="space-y-1 text-sm">{q.data.children.map((c) => <li key={c.id} className="flex justify-between gap-2"><span>{c.drive} — {c.role}</span><Badge variant={STATUS_TONE[c.status]}>{c.status.toLowerCase()}</Badge></li>)}</ul>
          )}
        </Card>
      )}
      <div className="grid gap-3 md:grid-cols-2">
        {drives.map((d) => (
          <Card key={d.id} className="flex flex-col p-4">
            <div className="flex items-start justify-between gap-2">
              <div><p className="font-semibold">{d.company}</p><p className="text-sm text-muted-foreground">{d.role}</p></div>
              <div className="flex gap-1"><Badge variant={d.kind === 'INTERNSHIP' ? 'info' : 'outline'}>{d.kind.toLowerCase()}</Badge><Badge variant={d.status === 'OPEN' ? 'success' : 'muted'}>{d.status.toLowerCase()}</Badge></div>
            </div>
            <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
              <span className="font-medium text-foreground">{f.money(d.ctc)}{d.kind === 'INTERNSHIP' ? ' / month' : ' / year'}</span>
              <span className="flex items-center gap-1"><MapPin className="size-3" />{d.location}</span>
              <span className="flex items-center gap-1"><CalendarDays className="size-3" />{f.date(d.date)} · apply by {f.date(d.deadline)}</span>
            </div>
            <p className="mt-2 text-xs text-muted-foreground">Min CGPA {d.minCgpa} · {d.programNames.join(', ')}</p>
            <p className="mt-2 line-clamp-2 flex-1 text-sm">{d.description}</p>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 text-xs">
              <span className="text-muted-foreground">{d.counts.applied} applied · {d.counts.shortlisted} shortlisted · {d.counts.offered} offers</span>
              {user.role === 'STUDENT' && (d.mine ? (
                d.mine.status === 'OFFERED'
                  ? <div className="flex gap-2"><Button size="sm" loading={respond.isPending} onClick={() => respond.mutate({ id: d.mine!.id, status: 'ACCEPTED' })}>Accept offer</Button><Button size="sm" variant="outline" onClick={() => respond.mutate({ id: d.mine!.id, status: 'DECLINED' })}>Decline</Button></div>
                  : <Badge variant={STATUS_TONE[d.mine.status]}>{d.mine.status.toLowerCase()}</Badge>
              ) : d.status === 'OPEN' && (d.eligibility?.ok
                ? <Button size="sm" loading={apply.isPending && apply.variables === d.id} onClick={() => apply.mutate(d.id)}>Apply</Button>
                : <span className="text-danger">{d.eligibility?.reason}</span>))}
              {(admin || user.role === 'FACULTY') && <Button size="sm" variant="outline" onClick={() => setManage(d)}>Applicants</Button>}
            </div>
          </Card>
        ))}
      </div>
      {manage && <ApplicantsDialog drive={manage} admin={admin} onClose={() => setManage(null)} />}
      {creating && <NewDrive onClose={() => setCreating(false)} />}
    </>
  )
}

function ApplicantsDialog({ drive, admin, onClose }: { drive: DriveRow; admin: boolean; onClose: () => void }) {
  const qc = useQueryClient()
  const toast = useToast()
  const q = useQuery({ queryKey: ['applicants', drive.id], queryFn: () => api.get<Applicant[]>(`/placements/${drive.id}/applicants`) })
  const move = useMutation({
    mutationFn: ({ id, status }: { id: string; status: ApplicationStatus }) => api.patch(`/placements/applications/${id}`, { status }),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['applicants', drive.id] }); void qc.invalidateQueries({ queryKey: ['placements'] }) },
    onError: (e) => toast(errorMessage(e), 'error'),
  })
  const close = useMutation({
    mutationFn: (status: PlacementDrive['status']) => api.patch(`/placements/${drive.id}`, { status }),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['placements'] }); onClose() },
  })
  return (
    <Dialog open onClose={onClose} wide title={`${drive.company} — ${drive.role}`} description={`${q.data?.length ?? 0} applicants, sorted by CGPA`}
      footer={<>{admin && drive.status === 'OPEN' && <Button variant="outline" onClick={() => close.mutate('CLOSED')}>Close applications</Button>}{admin && drive.status !== 'COMPLETED' && <Button variant="outline" onClick={() => close.mutate('COMPLETED')}>Mark completed</Button>}<Button variant="outline" onClick={onClose}>Close</Button></>}>
      {!q.data ? <Skeleton className="h-40" /> : !q.data.length ? <EmptyState title="No applicants yet" /> : (
        <div className="overflow-x-auto">
          <Table>
            <thead><tr><Th>Learner</Th><Th>Programme</Th><Th>CGPA</Th><Th>Status</Th>{admin && <Th />}</tr></thead>
            <tbody>
              {q.data.map((a) => (
                <tr key={a.id}>
                  <Td><p className="font-medium">{a.name}</p><p className="text-xs text-muted-foreground">{a.admissionNo}</p></Td>
                  <Td>{a.program}</Td>
                  <Td className="tabular-nums">{a.cgpa ?? '—'}</Td>
                  <Td><Badge variant={STATUS_TONE[a.status]}>{a.status.toLowerCase()}</Badge></Td>
                  {admin && <Td><div className="flex justify-end gap-1">{a.next.map((n) => <Button key={n} size="sm" variant={n === 'REJECTED' ? 'outline' : 'default'} onClick={() => move.mutate({ id: a.id, status: n })}>{n === 'SHORTLISTED' ? 'Shortlist' : n === 'OFFERED' ? 'Offer' : 'Reject'}</Button>)}</div></Td>}
                </tr>
              ))}
            </tbody>
          </Table>
        </div>
      )}
    </Dialog>
  )
}

function NewDrive({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient()
  const toast = useToast()
  const academics = useAcademics()
  const programs = (academics.data?.programs ?? []).filter((p) => p.level === 'UG' || p.level === 'PG')
  const inDays = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10) }
  const [d, setD] = useState({ company: '', role: '', kind: 'JOB', ctc: '', location: '', minCgpa: '6', date: inDays(14), deadline: inDays(7), description: '', programIds: [] as string[] })
  const save = useMutation({
    mutationFn: () => api.post('/placements', { ...d, ctc: Number(d.ctc), minCgpa: Number(d.minCgpa) }),
    onSuccess: () => { toast('Drive announced'); void qc.invalidateQueries({ queryKey: ['placements'] }); onClose() },
    onError: (e) => toast(errorMessage(e), 'error'),
  })
  return (
    <Dialog open onClose={onClose} title="New placement drive" footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button loading={save.isPending} onClick={() => save.mutate()}>Announce</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Company *">{(id) => <Input id={id} value={d.company} onChange={(e) => setD({ ...d, company: e.target.value })} />}</Field>
        <Field label="Role *">{(id) => <Input id={id} value={d.role} onChange={(e) => setD({ ...d, role: e.target.value })} />}</Field>
        <Field label="Type">{(id) => <Select id={id} value={d.kind} onChange={(e) => setD({ ...d, kind: e.target.value })}><option value="JOB">Full-time job</option><option value="INTERNSHIP">Internship</option></Select>}</Field>
        <Field label={d.kind === 'JOB' ? 'CTC per year' : 'Stipend per month'}>{(id) => <Input id={id} type="number" value={d.ctc} onChange={(e) => setD({ ...d, ctc: e.target.value })} />}</Field>
        <Field label="Location">{(id) => <Input id={id} value={d.location} onChange={(e) => setD({ ...d, location: e.target.value })} />}</Field>
        <Field label="Minimum CGPA (10-point)">{(id) => <Input id={id} type="number" step="0.1" value={d.minCgpa} onChange={(e) => setD({ ...d, minCgpa: e.target.value })} />}</Field>
        <Field label="Apply by">{(id) => <Input id={id} type="date" value={d.deadline} onChange={(e) => setD({ ...d, deadline: e.target.value })} />}</Field>
        <Field label="Drive date">{(id) => <Input id={id} type="date" value={d.date} onChange={(e) => setD({ ...d, date: e.target.value })} />}</Field>
      </div>
      <p className="mb-1 mt-3 text-sm font-medium">Eligible programmes *</p>
      <div className="flex flex-wrap gap-2">
        {programs.map((p) => (
          <label key={p.id} className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-border px-2 py-1 text-xs">
            <input type="checkbox" checked={d.programIds.includes(p.id)} onChange={(e) => setD({ ...d, programIds: e.target.checked ? [...d.programIds, p.id] : d.programIds.filter((x) => x !== p.id) })} />{p.code}
          </label>
        ))}
      </div>
      <Field label="Description" className="mt-3">{(id) => <textarea id={id} rows={3} className="w-full rounded-lg border border-border bg-card p-2 text-sm" value={d.description} onChange={(e) => setD({ ...d, description: e.target.value })} />}</Field>
    </Dialog>
  )
}
