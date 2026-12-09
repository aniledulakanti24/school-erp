import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { BellRing, Mail, MessageSquare, Phone } from 'lucide-react'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/queries'
import { useFormat } from '@/lib/session'
import { cn } from '@/lib/utils'
import { DataTable } from '@/components/DataTable'
import { Badge, Button, Card, EmptyState, FactGrid, PageHeader, Skeleton, useToast } from '@/components/ui'

type Row = { learnerId: string; name: string; admissionNo: string; sectionId: string; section: string; guardian: string; phone: string; amount: number; oldestDue: string; days: number; invoiceIds: string[]; reminders: number; lastReminder: string | null; partPaid: boolean }
type Data = { rows: Row[]; sections: { sectionId: string; section: string; count: number; amount: number; strength: number }[]; total: number; buckets: { label: string; count: number; amount: number }[] }

/** Overdue fees by student and class, ageing buckets and one-click reminders by SMS, WhatsApp or email. */
export default function DefaultersPage() {
  const f = useFormat()
  const qc = useQueryClient()
  const toast = useToast()
  const q = useQuery({ queryKey: ['defaulters'], queryFn: () => api.get<Data>('/fees/defaulters') })
  const [section, setSection] = useState<string | null>(null)
  const [picked, setPicked] = useState<string[]>([])
  const remind = useMutation({ mutationFn: (b: { learnerIds: string[]; channel: 'SMS' | 'WHATSAPP' | 'EMAIL' }) => api.post<{ parents: number }>('/fees/defaulters/remind', b),
    onSuccess: (r, b) => { toast(`Reminder sent by ${b.channel === 'WHATSAPP' ? 'WhatsApp' : b.channel.toLowerCase()} to ${r.parents} parent(s) — simulated until a gateway is connected`); setPicked([]); void qc.invalidateQueries({ queryKey: ['defaulters'] }) }, onError: (e) => toast(errorMessage(e), 'error') })
  if (!q.data) return <Skeleton className="h-96" />
  const d = q.data
  const rows = section ? d.rows.filter((r) => r.sectionId === section) : d.rows
  const targets = picked.length ? picked : rows.map((r) => r.learnerId)
  const maxSec = Math.max(1, ...d.sections.map((s) => s.amount))
  return (
    <>
      <PageHeader title="Defaulters" crumbs={[{ label: 'Finance' }, { label: 'Defaulters' }]} description="Students with fees past the due date — follow up by class, oldest first" />
      <FactGrid className="mb-5" items={[{ label: 'Overdue total', value: f.money(d.total), hint: `${d.rows.length} students` }, ...d.buckets.map((b) => ({ label: b.label, value: b.count, hint: f.money(b.amount) }))].slice(0, 4)} />
      <div className="grid gap-5 lg:grid-cols-[18rem_minmax(0,1fr)]">
        <Card className="h-fit overflow-hidden">
          <div className="border-b border-border px-4 py-3"><h2 className="text-sm font-semibold">By class</h2></div>
          <ul className="max-h-[28rem] divide-y divide-border overflow-y-auto">
            <li><button onClick={() => { setSection(null); setPicked([]) }} className={cn('flex w-full items-center justify-between px-4 py-2 text-[13px]', !section ? 'bg-muted font-medium' : 'hover:bg-muted/50')}><span>All classes</span><span className="tabular-nums">{d.rows.length}</span></button></li>
            {d.sections.map((s) => (
              <li key={s.sectionId}><button onClick={() => { setSection(s.sectionId); setPicked([]) }} className={cn('block w-full px-4 py-2 text-start text-[13px]', section === s.sectionId ? 'bg-muted' : 'hover:bg-muted/50')}>
                <span className="flex items-center justify-between"><span className="font-medium">{s.section}</span><span className="tabular-nums text-muted-foreground">{s.count}/{s.strength}</span></span>
                <span className="mt-1 flex items-center gap-2"><span className="h-1 flex-1 rounded-full bg-muted"><span className="block h-1 rounded-full bg-danger/70" style={{ width: `${(s.amount / maxSec) * 100}%` }} /></span><span className="text-xs tabular-nums text-muted-foreground">{f.money(s.amount)}</span></span>
              </button></li>))}
          </ul>
        </Card>
        <div>
          <Card className="mb-3 flex flex-wrap items-center gap-2 p-3 text-[13px]">
            <BellRing className="size-4 text-muted-foreground" />
            <span className="flex-1">Remind {picked.length ? `${picked.length} selected` : `all ${rows.length}`} {section ? `in ${d.sections.find((s) => s.sectionId === section)?.section}` : ''}</span>
            <Button size="sm" variant="outline" loading={remind.isPending} disabled={!targets.length} onClick={() => remind.mutate({ learnerIds: targets, channel: 'SMS' })}><MessageSquare />SMS</Button>
            <Button size="sm" variant="outline" disabled={!targets.length} onClick={() => remind.mutate({ learnerIds: targets, channel: 'WHATSAPP' })}><Phone />WhatsApp</Button>
            <Button size="sm" variant="outline" disabled={!targets.length} onClick={() => remind.mutate({ learnerIds: targets, channel: 'EMAIL' })}><Mail />Email</Button>
          </Card>
          <DataTable rows={rows} rowKey={(r) => r.learnerId} exportName="fee-defaulters" searchPlaceholder="Search student or parent" empty={<EmptyState title="No overdue fees" />}
            tabs={[{ id: 'all', label: 'All', test: () => true }, { id: 'never', label: 'Not reminded', test: (r) => !r.reminders }, { id: 'old', label: '60+ days', test: (r) => r.days > 60 }]}
            columns={[
              { key: 'x', header: '', cell: (r) => <input type="checkbox" aria-label={`Select ${r.name}`} checked={picked.includes(r.learnerId)} onClick={(e) => e.stopPropagation()} onChange={(e) => setPicked(e.target.checked ? [...picked, r.learnerId] : picked.filter((x) => x !== r.learnerId))} /> },
              { key: 'n', header: 'Student', cell: (r) => <div><p className="font-medium">{r.name}</p><p className="text-xs text-muted-foreground">{r.admissionNo} · {r.section}</p></div>, value: (r) => `${r.name} ${r.admissionNo}` },
              { key: 'g', header: 'Parent', cell: (r) => <div><p>{r.guardian}</p><a href={`tel:${r.phone.replace(/\s/g, '')}`} className="text-xs text-muted-foreground hover:underline">{r.phone}</a></div>, value: (r) => `${r.guardian} ${r.phone}`, hideBelow: 'md' },
              { key: 'a', header: 'Overdue', cell: (r) => <div className="text-right"><p className="font-medium tabular-nums text-danger">{f.money(r.amount)}</p>{r.partPaid && <p className="text-[11px] text-muted-foreground">part paid</p>}</div>, value: (r) => r.amount, className: 'text-right' },
              { key: 'd', header: 'Days', cell: (r) => <Badge variant={r.days > 60 ? 'danger' : r.days > 30 ? 'warning' : 'outline'}>{r.days}</Badge>, value: (r) => r.days },
              { key: 'r', header: 'Reminded', cell: (r) => r.reminders ? <span className="text-xs text-muted-foreground">{r.reminders}× · {f.date(r.lastReminder!, { day: 'numeric', month: 'short' })}</span> : <span className="text-xs text-warning">never</span>, value: (r) => r.reminders, hideBelow: 'lg' },
              { key: 'c', header: '', cell: () => <Link to="/fees/counter" className="text-xs font-medium text-brand hover:underline">Collect</Link> },
            ]} />
        </div>
      </div>
    </>
  )
}
