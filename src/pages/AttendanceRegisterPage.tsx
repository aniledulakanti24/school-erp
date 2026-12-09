import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { AlertTriangle, Download, Printer } from 'lucide-react'
import { api } from '@/lib/api'
import { useFormat } from '@/lib/session'
import { cn, downloadFile } from '@/lib/utils'
import type { AttendanceStatus } from '@/types'
import { Badge, Button, Card, EmptyState, FactGrid, Field, Input, PageHeader, Select, Skeleton } from '@/components/ui'

type Row = { learnerId: string; rollNo: number; name: string; marks: (AttendanceStatus | null)[]; present: number; absent: number; late: number; pct: number | null; streak: number; phone?: string }
type Reg = { sections: { id: string; name: string }[]; sectionId: string; month: string; days: string[]; rows: Row[]; daily: { date: string; present: number; total: number }[] }
const CELL: Record<AttendanceStatus, string> = { P: 'text-success', A: 'bg-danger/12 font-semibold text-danger', L: 'bg-warning/12 text-warning', E: 'bg-info/10 text-info' }

/** Monthly attendance register (learners × school days) with totals, below-75% flags and children absent several days running. */
export default function AttendanceRegisterPage() {
  const f = useFormat()
  const [sel, setSel] = useState<{ sectionId?: string; month: string }>(() => { const d = new Date(); if (d.getDate() <= 7) d.setMonth(d.getMonth() - 1); return { month: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` } })
  const q = useQuery({ queryKey: ['att-register', sel], queryFn: () => api.get<Reg>(`/attendance/register?month=${sel.month}${sel.sectionId ? `&sectionId=${sel.sectionId}` : ''}`) })
  if (!q.data) return <Skeleton className="h-96" />
  const d = q.data
  const section = d.sections.find((s) => s.id === d.sectionId)?.name ?? ''
  const avg = d.daily.length ? Math.round((d.daily.reduce((a, x) => a + x.present / Math.max(1, x.total), 0) / d.daily.length) * 1000) / 10 : null
  const chronic = d.rows.filter((r) => r.streak >= 3)
  const exportCsv = () => downloadFile(`attendance-${section}-${d.month}.csv`, [['Roll', 'Name', ...d.days.map((x) => x.slice(8)), 'Present', 'Absent', '%'].join(','), ...d.rows.map((r) => [r.rollNo, `"${r.name}"`, ...r.marks.map((m) => m ?? ''), r.present, r.absent, r.pct ?? ''].join(','))].join('\n'), 'text/csv')
  return (
    <>
      <PageHeader title="Attendance register" crumbs={[{ label: 'Attendance' }, { label: 'Monthly register' }]} description="The monthly register for each class — print it for the file, or export to Excel"
        actions={<><Button variant="outline" onClick={exportCsv} disabled={!d.days.length}><Download />CSV</Button><Button variant="outline" onClick={() => window.print()}><Printer />Print</Button></>} />
      <div className="mb-5 flex flex-wrap items-end gap-3 print:hidden">
        <Field label="Class">{(id) => <Select id={id} value={d.sectionId} onChange={(e) => setSel({ ...sel, sectionId: e.target.value })}>{d.sections.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>}</Field>
        <Field label="Month">{(id) => <Input id={id} type="month" value={d.month} max={new Date().toISOString().slice(0, 7)} onChange={(e) => e.target.value && setSel({ ...sel, month: e.target.value })} />}</Field>
      </div>
      <FactGrid className="mb-5" items={[
        { label: 'School days', value: d.days.length, hint: f.date(`${d.month}-01`, { month: 'long', year: 'numeric' }) },
        { label: 'Average attendance', value: avg === null ? '—' : `${avg}%` },
        { label: 'Below 75%', value: d.rows.filter((r) => r.pct !== null && r.pct < 75).length, hint: 'not eligible for exams' },
        { label: 'Absent 3+ days running', value: chronic.length, hint: 'call the parents' },
      ]} />
      {chronic.length > 0 && (
        <Card className="mb-5 flex flex-wrap items-center gap-2 px-4 py-3 text-[13px]">
          <AlertTriangle className="size-4 text-warning" /><span className="font-medium">Absent several days running:</span>
          {chronic.map((r) => <span key={r.learnerId} className="rounded-md border border-border px-2 py-0.5">{r.name} · {r.streak} days{r.phone && <a className="ms-1 text-muted-foreground hover:underline" href={`tel:${r.phone.replace(/\s/g, '')}`}>{r.phone}</a>}</span>)}
        </Card>
      )}
      {!d.days.length ? <Card><EmptyState title="No attendance marked this month" /></Card> : (
        <Card className="overflow-x-auto">
          <table className="w-full text-[12px]">
            <thead className="bg-muted/50 text-[11px] text-muted-foreground">
              <tr>
                <th className="sticky start-0 z-10 bg-muted px-3 py-2 text-start font-medium">Roll · name</th>
                {d.days.map((x) => <th key={x} className="min-w-7 px-0.5 py-2 text-center font-medium"><span className="block">{Number(x.slice(8))}</span><span className="block text-[10px] font-normal">{f.date(x, { weekday: 'narrow' })}</span></th>)}
                <th className="px-2 py-2 text-end font-medium">P</th><th className="px-2 py-2 text-end font-medium">A</th><th className="px-3 py-2 text-end font-medium">%</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">{d.rows.map((r) => (
              <tr key={r.learnerId} className="hover:bg-muted/30">
                <td className="sticky start-0 z-10 whitespace-nowrap bg-card px-3 py-1.5"><span className="me-2 inline-block w-5 text-end tabular-nums text-muted-foreground">{r.rollNo}</span>{r.name}{r.streak >= 3 && <Badge variant="warning" className="ms-2">{r.streak}d</Badge>}</td>
                {r.marks.map((m, i) => <td key={i} className={cn('px-0.5 py-1.5 text-center', m && CELL[m])}>{m === 'P' ? '·' : m ?? ''}</td>)}
                <td className="px-2 py-1.5 text-end tabular-nums">{r.present}</td>
                <td className="px-2 py-1.5 text-end tabular-nums">{r.absent}</td>
                <td className={cn('px-3 py-1.5 text-end font-medium tabular-nums', r.pct !== null && r.pct < 75 && 'text-danger')}>{r.pct ?? '—'}</td>
              </tr>))}
              <tr className="bg-muted/40 font-medium">
                <td className="sticky start-0 z-10 bg-muted px-3 py-1.5">Present</td>
                {d.daily.map((x) => <td key={x.date} className="px-0.5 py-1.5 text-center tabular-nums">{x.present}</td>)}
                <td colSpan={3} />
              </tr>
            </tbody>
          </table>
        </Card>
      )}
      <p className="mt-2 text-xs text-muted-foreground">· present · A absent · L late · E excused leave</p>
    </>
  )
}
