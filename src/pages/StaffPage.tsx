import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { AlertTriangle, Clock, Download, FlaskConical, MessageSquare, Plus, Upload, Users } from 'lucide-react'
import { BulkMessageDialog } from '@/components/Bulk'
import { downloadFile, toCsv } from '@/lib/utils'
import { api } from '@/lib/api'
import { errorMessage, useStaff } from '@/lib/queries'
import type { Staff } from '@/types'
import { Avatar, Badge, Button, Dialog, EmptyState, Field, Input, PageHeader, Skeleton, StatCard, useToast } from '@/components/ui'
import { DataTable, type Column } from '@/components/DataTable'
import type { StaffRow } from '@/lib/apiTypes'
import { useFormat } from '@/lib/session'
import { EmployeesCard } from '@/pages/StaffDirectoryPage'

export default function StaffPage() {
  const { t } = useTranslation()
  const f = useFormat()
  const { data, isLoading } = useStaff()
  const [open, setOpen] = useState(false)
  const [msg, setMsg] = useState<string[] | null>(null)
  const list = data ?? []
  const teaching = list.filter((s) => s.weeklyLoad > 0)
  const avg = teaching.length ? Math.round(teaching.reduce((a, s) => a + s.weeklyLoad, 0) / teaching.length) : 0
  const over = list.filter((s) => s.weeklyLoad >= 36).length
  const departments = [...new Set(list.map((s) => s.department))].sort()
  const columns: Column<StaffRow>[] = [
    { key: 'name', header: t('common.name'), value: (s) => s.name, cell: (s) => (
      <div className="flex items-center gap-3"><Avatar name={s.name} /><div className="min-w-0"><p className="font-medium">{s.name}</p><p className="truncate text-xs text-muted-foreground">{s.employeeNo} · {s.email}</p></div></div>) },
    { key: 'designation', header: 'Designation', value: (s) => s.designation, cell: (s) => <>{s.designation}{s.isSupervisor && <Badge variant="info" className="ms-2">PhD supervisor{s.scholars ? ` · ${s.scholars}` : ''}</Badge>}</> },
    { key: 'department', header: 'Department', value: (s) => s.department, cell: (s) => s.department, hideBelow: 'md' },
    { key: 'teaches', header: 'Teaches', value: (s) => s.courseNames.join(', '), cell: (s) => <span className="line-clamp-2 max-w-xs text-xs text-muted-foreground">{s.courseNames.join(', ') || '—'}</span>, hideBelow: 'lg' },
    { key: 'joined', header: 'Joined', value: (s) => s.joinedOn, cell: (s) => <span className="text-xs text-muted-foreground">{f.date(s.joinedOn, { month: 'short', year: 'numeric' })}</span>, hideBelow: 'lg' },
    { key: 'load', header: 'Periods / week', className: 'text-end', value: (s) => s.weeklyLoad, cell: (s) => (
      <div className="flex items-center justify-end gap-2"><div className="hidden h-1.5 w-16 overflow-hidden rounded-full bg-muted sm:block"><div className={s.weeklyLoad >= 36 ? 'h-full bg-danger' : s.weeklyLoad > 30 ? 'h-full bg-warning' : 'h-full bg-success'} style={{ width: `${Math.min(100, (s.weeklyLoad / 40) * 100)}%` }} /></div><span className="w-6 tabular-nums">{s.weeklyLoad}</span></div>) },
  ]
  return (
    <>
      <PageHeader title={t('nav.staff')} description={data ? `${data.length} staff across ${departments.length} departments` : undefined} actions={<><Link to="/import?type=staff"><Button variant="outline"><Upload />Import</Button></Link><Button onClick={() => setOpen(true)}><Plus />{t('common.add')}</Button></>} />
      <EmployeesCard className="mb-4" />
      {isLoading ? <Skeleton className="h-96" /> : <>
        <div className="mb-4 grid gap-3 sm:grid-cols-3">
          <StatCard label="Average teaching load" value={avg} icon={<Clock />} tone="info" hint="periods a week, teaching staff" />
          <StatCard label="At full load" value={over} icon={<AlertTriangle />} tone={over > list.length / 4 ? 'warning' : 'success'} hint="36 periods a week, no room to cover absences" />
          {list.some((s) => s.isSupervisor) ? <StatCard label="PhD supervisors" value={list.filter((s) => s.isSupervisor).length} icon={<FlaskConical />} hint={`${list.reduce((a, s) => a + s.scholars, 0)} scholars supervised`} /> : <StatCard label="Free capacity" value={teaching.reduce((a, s) => a + Math.max(0, 36 - s.weeklyLoad), 0)} icon={<FlaskConical />} tone="info" hint="spare periods a week for substitutions" />}
        </div>
        <DataTable rows={list} columns={columns} rowKey={(s) => s.id} exportName="staff" searchPlaceholder="Name, designation, email…"
          tabs={[{ id: 'all', label: 'All', test: () => true }, ...departments.slice(0, 6).map((d) => ({ id: d, label: d, test: (s: StaffRow) => s.department === d })), { id: 'over', label: 'At full load', test: (s: StaffRow) => s.weeklyLoad >= 36 }]}
          empty={<EmptyState icon={<Users />} title={t('common.noData')} />}
          bulkActions={(sel) => <>
            <Button size="sm" variant="outline" onClick={() => setMsg(sel.map((x) => x.id))}><MessageSquare />Message</Button>
            <Button size="sm" variant="outline" onClick={() => downloadFile('staff-selected.csv', toCsv([['Employee No', 'Name', 'Designation', 'Department', 'Email', 'Phone'], ...sel.map((x) => [x.employeeNo, x.name, x.designation, x.department, x.email, x.phone])]), 'text/csv')}><Download />Export</Button>
          </>} />
        {msg && <BulkMessageDialog staffIds={msg} onClose={() => setMsg(null)} />}
      </>}
      <AddStaffDialog open={open} onClose={() => setOpen(false)} />
    </>
  )
}

function AddStaffDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation()
  const qc = useQueryClient()
  const toast = useToast()
  const empty = { name: '', designation: '', department: '', qualification: '', email: '', phone: '', isSupervisor: false }
  const [form, setForm] = useState(empty)
  const m = useMutation({
    mutationFn: () => api.post<Staff>('/staff', form),
    onSuccess: (s) => {
      toast(`${s.name} added · ${s.employeeNo}`)
      void qc.invalidateQueries({ queryKey: ['staff'] })
      setForm(empty)
      onClose()
    },
    onError: (e) => toast(errorMessage(e), 'error'),
  })
  const set = (k: keyof typeof empty) => (e: { target: { value: string } }) => setForm((x) => ({ ...x, [k]: e.target.value }))
  return (
    <Dialog open={open} onClose={onClose} title="Add staff member"
      footer={<><Button variant="outline" onClick={onClose}>{t('common.cancel')}</Button><Button disabled={!form.name || !form.designation} loading={m.isPending} onClick={() => m.mutate()}>{t('common.save')}</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Full name *">{(id) => <Input id={id} value={form.name} onChange={set('name')} />}</Field>
        <Field label="Designation *">{(id) => <Input id={id} placeholder="e.g. TGT, Assistant Professor" value={form.designation} onChange={set('designation')} />}</Field>
        <Field label="Department">{(id) => <Input id={id} value={form.department} onChange={set('department')} />}</Field>
        <Field label="Qualification">{(id) => <Input id={id} value={form.qualification} onChange={set('qualification')} />}</Field>
        <Field label="Email">{(id) => <Input id={id} type="email" value={form.email} onChange={set('email')} />}</Field>
        <Field label="Phone">{(id) => <Input id={id} type="tel" value={form.phone} onChange={set('phone')} />}</Field>
        <label className="flex items-center gap-2 text-sm sm:col-span-2">
          <input type="checkbox" checked={form.isSupervisor} onChange={(e) => setForm((x) => ({ ...x, isSupervisor: e.target.checked }))} className="size-4 accent-[var(--brand)]" />
          Recognised research (PhD) supervisor
        </label>
      </div>
    </Dialog>
  )
}
