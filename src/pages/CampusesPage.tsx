import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Building2, CalendarCheck, GraduationCap, Plus, Settings2, Users, Wallet } from 'lucide-react'
import { api } from '@/lib/api'
import { errorMessage, useAcademics } from '@/lib/queries'
import { useFormat, useMe } from '@/lib/session'
import { cn } from '@/lib/utils'
import { Badge, Button, Card, Dialog, EmptyState, Input, PageHeader, Progress, Select, Skeleton, StatCard, useToast } from '@/components/ui'

type Stats = { learners: number; sections: number; staff: number; girls: number; attendanceToday: number | null; registersMarked: number; attendanceAvg: number | null; below75: number; billed: number; collected: number; outstanding: number; collectedToday: number; admissionsOpen: number; seats: number }
type Data = { campuses: ({ id: string; name: string; city: string } & Stats)[]; total: Stats; unassigned: number; currency: string }

/** One school management, several branches: compare campuses side by side and set them up. */
export default function CampusesPage() {
  const f = useFormat()
  const { user } = useMe()
  const q = useQuery({ queryKey: ['campuses'], queryFn: () => api.get<Data>('/campuses') })
  const [setup, setSetup] = useState(false)
  const d = q.data
  const rows: { label: string; get: (s: Stats) => string; bar?: (s: Stats) => number }[] = [
    { label: 'Learners', get: (s) => `${f.number(s.learners)} of ${f.number(s.seats)} seats`, bar: (s) => (s.learners / Math.max(1, s.seats)) * 100 },
    { label: 'Sections / teachers', get: (s) => `${s.sections} / ${s.staff}` },
    { label: 'Attendance today', get: (s) => (s.attendanceToday === null ? 'not marked' : `${s.attendanceToday}% · ${s.registersMarked}/${s.sections} registers`), bar: (s) => s.attendanceToday ?? 0 },
    { label: 'Attendance this year', get: (s) => (s.attendanceAvg === null ? '—' : `${s.attendanceAvg}% · ${s.below75} below 75%`), bar: (s) => s.attendanceAvg ?? 0 },
    { label: 'Fees collected', get: (s) => `${f.money(s.collected)} of ${f.money(s.billed)}`, bar: (s) => (s.collected / Math.max(1, s.billed)) * 100 },
    { label: 'Outstanding', get: (s) => f.money(s.outstanding) },
    { label: 'Collected today', get: (s) => f.money(s.collectedToday) },
    { label: 'Open admissions', get: (s) => String(s.admissionsOpen) },
  ]
  return (
    <>
      <PageHeader title="Campuses" description="Compare branches run by the same management. Learners and Attendance can be filtered by campus."
        actions={user.role === 'INST_ADMIN' && !user.roleId && <Button variant="outline" onClick={() => setSetup(true)}><Settings2 />Set up campuses</Button>} />
      {!d ? <Skeleton className="h-96" /> : !d.campuses.length ? (
        <Card><EmptyState icon={<Building2 />} title="One campus" description="If your school has branches, add them and assign each class to a campus." action={<Button onClick={() => setSetup(true)}><Plus />Add campuses</Button>} /></Card>
      ) : (
        <>
          <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard label="Campuses" value={d.campuses.length} icon={<Building2 />} hint={d.unassigned ? `${d.unassigned} sections not assigned` : 'all classes assigned'} />
            <StatCard label="Learners (all)" value={f.number(d.total.learners)} icon={<GraduationCap />} hint={`${d.total.sections} sections`} />
            <StatCard label="Attendance today" value={d.total.attendanceToday === null ? '—' : `${d.total.attendanceToday}%`} icon={<CalendarCheck />} tone="success" hint={`${d.total.registersMarked} registers marked`} />
            <StatCard label="Outstanding fees" value={f.money(d.total.outstanding)} icon={<Wallet />} tone="warning" hint={`${f.money(d.total.collectedToday)} collected today`} />
          </div>
          <Card className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-[13px]">
              <thead className="bg-muted/50 text-xs text-muted-foreground"><tr><th className="px-4 py-2 text-start font-medium" /> {d.campuses.map((c) => <th key={c.id} className="px-4 py-2 text-start font-medium"><span className="block text-[13px] font-semibold text-foreground">{c.name}</span>{c.city}</th>)}<th className="px-4 py-2 text-start font-medium">All campuses</th></tr></thead>
              <tbody className="divide-y divide-border">{rows.map((r) => (
                <tr key={r.label}><td className="px-4 py-2.5 font-medium text-muted-foreground">{r.label}</td>
                  {[...d.campuses, { id: 'all', ...d.total }].map((c) => <td key={c.id} className={cn('px-4 py-2.5', c.id === 'all' && 'bg-muted/30 font-medium')}>{r.get(c)}{r.bar && <Progress value={r.bar(c)} className="mt-1 h-1" />}</td>)}</tr>))}</tbody>
            </table>
          </Card>
          <p className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground"><Users className="size-3.5" />To move learners between campuses, tick them on the Learners page and choose “Move section”.</p>
        </>
      )}
      {setup && <SetupDialog current={d?.campuses ?? []} onClose={() => setSetup(false)} />}
    </>
  )
}

function SetupDialog({ current, onClose }: { current: { id: string; name: string; city: string }[]; onClose: () => void }) {
  const qc = useQueryClient()
  const toast = useToast()
  const academics = useAcademics()
  const [list, setList] = useState(current.length ? current.map((c) => ({ ...c })) : [{ id: '', name: 'Main campus', city: '' }])
  const [assign, setAssign] = useState<Record<string, string>>({})
  const m = useMutation({ mutationFn: () => api.put('/campuses', { campuses: list, assign }), onSuccess: () => { toast('Campuses saved', 'success'); void qc.invalidateQueries(); onClose() }, onError: (e) => toast(errorMessage(e), 'error') })
  const secs = academics.data?.sections ?? []
  return (
    <Dialog open wide onClose={onClose} title="Set up campuses" description="Name each branch, then choose which campus each class belongs to." footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button loading={m.isPending} onClick={() => m.mutate()}>Save</Button></>}>
      <div className="space-y-2">{list.map((c, i) => (
        <div key={i} className="flex gap-2"><Input aria-label="Campus name" value={c.name} onChange={(e) => setList(list.map((x, k) => (k === i ? { ...x, name: e.target.value } : x)))} placeholder="Campus name" /><Input aria-label="City" className="w-40" value={c.city} onChange={(e) => setList(list.map((x, k) => (k === i ? { ...x, city: e.target.value } : x)))} placeholder="City" /></div>))}
        <Button size="sm" variant="outline" onClick={() => setList([...list, { id: '', name: '', city: '' }])}><Plus />Add campus</Button>
      </div>
      {list.some((c) => c.id) && (
        <div className="mt-4"><p className="mb-1.5 text-xs font-medium text-foreground/80">Classes</p>
          <div className="grid max-h-64 gap-1.5 overflow-y-auto sm:grid-cols-2">{secs.map((s) => (
            <label key={s.id} className="flex items-center gap-2 rounded-lg border border-border px-2.5 py-1.5 text-[13px]"><span className="min-w-0 flex-1 truncate">{s.name}</span>
              <Select aria-label={`Campus for ${s.name}`} className="h-7 w-44 text-xs" value={assign[s.id] ?? (s as { campusId?: string }).campusId ?? ''} onChange={(e) => setAssign({ ...assign, [s.id]: e.target.value })}><option value="">Not assigned</option>{list.filter((c) => c.id).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></label>))}</div>
          <p className="mt-1 text-xs text-muted-foreground">New campuses can be assigned after saving once.</p>
        </div>
      )}
      <Badge variant="muted" className="mt-3">Sign-in, fees and reports stay under one school account</Badge>
    </Dialog>
  )
}
