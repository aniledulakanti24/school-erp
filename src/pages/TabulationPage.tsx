import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Download, Printer } from 'lucide-react'
import { api } from '@/lib/api'
import { cn, downloadFile } from '@/lib/utils'
import { Badge, Button, Card, EmptyState, FactGrid, Field, PageHeader, Select, Skeleton } from '@/components/ui'

type Data = {
  sections: { id: string; name: string }[]; sectionId: string; exams: { id: string; name: string; status: string; max: number }[]; assessment: { id: string; name: string; max: number; status: string } | null
  subjects: { course: string; code: string; avg: number | null; high: number | null; pass: number | null; entered: number }[]
  rows: { learnerId: string; rollNo: number; name: string; marks: (number | 'AB' | null)[]; total: number; pct: number | null; grade: string | null; fails: number; rank: number | null }[]
}

/** Tabulation sheet: every student’s marks in every subject for one exam, with totals, grades, ranks and subject statistics. */
export default function TabulationPage() {
  const [sel, setSel] = useState<{ sectionId?: string; assessmentId?: string }>({})
  const q = useQuery({ queryKey: ['tabulation', sel], queryFn: () => api.get<Data>(`/exams/tabulation?${new URLSearchParams(Object.entries(sel).filter(([, v]) => v) as [string, string][])}`) })
  if (!q.data) return <Skeleton className="h-96" />
  const d = q.data
  const a = d.assessment
  const section = d.sections.find((s) => s.id === d.sectionId)?.name ?? ''
  const graded = d.rows.filter((r) => r.pct !== null)
  const exportCsv = () => downloadFile(`tabulation-${section}-${a?.name ?? ''}.csv`, [['Roll', 'Name', ...d.subjects.map((s) => s.course), 'Total', '%', 'Grade', 'Rank'].join(','), ...d.rows.map((r) => [r.rollNo, `"${r.name}"`, ...r.marks.map((m) => m ?? ''), r.total, r.pct ?? '', r.grade ?? '', r.rank ?? ''].join(','))].join('\n'), 'text/csv')
  return (
    <>
      <PageHeader title="Tabulation sheet" crumbs={[{ label: 'Exams' }, { label: 'Tabulation sheet' }]} description="The class marks register for an exam — totals, grades, ranks and subject statistics"
        actions={<><Button variant="outline" onClick={exportCsv} disabled={!d.rows.length}><Download />CSV</Button><Button variant="outline" onClick={() => window.print()}><Printer />Print</Button></>} />
      <div className="mb-5 flex flex-wrap items-end gap-3 print:hidden">
        <Field label="Class">{(id) => <Select id={id} value={d.sectionId} onChange={(e) => setSel({ sectionId: e.target.value })}>{d.sections.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>}</Field>
        <Field label="Exam">{(id) => <Select id={id} value={a?.id ?? ''} onChange={(e) => setSel({ ...sel, assessmentId: e.target.value })}>{d.exams.map((x) => <option key={x.id} value={x.id}>{x.name}{x.status === 'MARKS_ENTRY' ? ' (entry open)' : ''}</option>)}</Select>}</Field>
      </div>
      {!a ? <Card><EmptyState title="No exams with marks yet" /></Card> : <>
        <FactGrid className="mb-5" items={[
          { label: 'Class average', value: graded.length ? `${Math.round((graded.reduce((x, r) => x + r.pct!, 0) / graded.length) * 10) / 10}%` : '—', hint: `${a.name} · out of ${a.max} per subject` },
          { label: 'Passed all subjects', value: `${graded.filter((r) => !r.fails).length}/${graded.length}`, hint: '33% in every subject' },
          { label: 'Topper', value: graded.find((r) => r.rank === 1)?.name.split(' ')[0] ?? '—', hint: graded.find((r) => r.rank === 1)?.pct !== undefined ? `${graded.find((r) => r.rank === 1)!.pct}%` : '' },
          { label: 'Marks entered', value: `${d.subjects.reduce((x, s) => x + s.entered, 0)}/${d.subjects.length * d.rows.length}`, hint: a.status === 'PUBLISHED' ? 'published' : 'entry open' },
        ]} />
        <Card className="overflow-x-auto">
          <table className="w-full text-[12.5px]">
            <thead className="bg-muted/50 text-[11px] text-muted-foreground"><tr>
              <th className="sticky start-0 z-10 bg-muted px-3 py-2 text-start font-medium">Roll · name</th>
              {d.subjects.map((s) => <th key={s.code} className="min-w-16 px-2 py-2 text-end font-medium" title={s.course}>{s.course.length > 12 ? s.course.split(' ')[0] : s.course}</th>)}
              <th className="px-2 py-2 text-end font-medium">Total</th><th className="px-2 py-2 text-end font-medium">%</th><th className="px-2 py-2 text-center font-medium">Grade</th><th className="px-3 py-2 text-end font-medium">Rank</th>
            </tr></thead>
            <tbody className="divide-y divide-border">{d.rows.map((r) => (
              <tr key={r.learnerId} className="hover:bg-muted/30">
                <td className="sticky start-0 z-10 whitespace-nowrap bg-card px-3 py-1.5"><span className="me-2 inline-block w-5 text-end tabular-nums text-muted-foreground">{r.rollNo}</span>{r.name}</td>
                {r.marks.map((m, i) => <td key={i} className={cn('px-2 py-1.5 text-end tabular-nums', m === 'AB' && 'text-danger', typeof m === 'number' && (m / a.max) * 100 < 33 && 'font-semibold text-danger')}>{m ?? <span className="text-muted-foreground">—</span>}</td>)}
                <td className="px-2 py-1.5 text-end font-medium tabular-nums">{r.total || '—'}</td>
                <td className="px-2 py-1.5 text-end tabular-nums">{r.pct ?? '—'}</td>
                <td className="px-2 py-1.5 text-center">{r.grade ? <Badge variant={r.fails ? 'danger' : 'outline'}>{r.grade}</Badge> : '—'}</td>
                <td className="px-3 py-1.5 text-end tabular-nums">{r.rank ?? '—'}</td>
              </tr>))}
              {[['Average', 'avg'], ['Highest', 'high'], ['Pass %', 'pass']].map(([label, key]) => (
                <tr key={key} className="bg-muted/40 text-xs font-medium">
                  <td className="sticky start-0 z-10 bg-muted px-3 py-1.5">{label}</td>
                  {d.subjects.map((s) => <td key={s.code} className="px-2 py-1.5 text-end tabular-nums">{s[key as 'avg' | 'high' | 'pass'] ?? '—'}</td>)}
                  <td colSpan={4} />
                </tr>))}
            </tbody>
          </table>
        </Card>
        <p className="mt-2 text-xs text-muted-foreground">Marks in red are below 33% (fail). AB = absent.</p>
      </>}
    </>
  )
}
