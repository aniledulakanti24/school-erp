import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Download, Printer, ShieldCheck } from 'lucide-react'
import { api } from '@/lib/api'
import { useFormat } from '@/lib/session'
import { cn } from '@/lib/utils'
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, EmptyState, PageHeader, Skeleton, StatCard, Table, Td, Th } from '@/components/ui'

type Metric = { label: string; value: string | number; benchmark?: string; status: 'GOOD' | 'WATCH' | 'GAP'; source: string }
type Report = { code: string; institution: string; generatedAt: string; sections: { title: string; metrics: Metric[] }[]; summary: { good: number; watch: number; gap: number } }
const TONE = { GOOD: 'success', WATCH: 'warning', GAP: 'danger' } as const
const LABEL = { GOOD: 'Meets', WATCH: 'Watch', GAP: 'Gap' }

/** Statutory and accreditation returns (UDISE+, AISHE, NIRF, NAAC, NBA, ESG) computed from live institutional data. */
export default function AccreditationPage() {
  const f = useFormat()
  const list = useQuery({ queryKey: ['accreditation'], queryFn: () => api.get<{ code: string; name: string; body: string }[]>('/accreditation') })
  const [code, setCode] = useState('')
  const current = code || list.data?.[0]?.code || ''
  const report = useQuery({ queryKey: ['accreditation', current], queryFn: () => api.get<Report>(`/accreditation/${current}`), enabled: !!current })
  const r = report.data

  const exportCsv = () => {
    if (!r) return
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`
    const rows = [['Section', 'Metric', 'Value', 'Benchmark', 'Status', 'Data source'], ...r.sections.flatMap((s) => s.metrics.map((m) => [s.title, m.label, m.value, m.benchmark ?? '', LABEL[m.status], m.source]))]
    const blob = new Blob([`﻿${rows.map((x) => x.map(esc).join(',')).join('\r\n')}`], { type: 'text/csv;charset=utf-8' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `${r.code}-${r.generatedAt.slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  return (
    <>
      <PageHeader title="Accreditation & statutory reports" description="Every figure is computed from your live records — no manual compilation."
        actions={r && <div className="flex gap-2 print:hidden"><Button variant="outline" onClick={exportCsv}><Download className="size-4" />CSV</Button><Button variant="outline" onClick={() => window.print()}><Printer className="size-4" />Print</Button></div>} />
      {!list.data ? <Skeleton className="h-16" /> : (
        <div className="mb-4 flex flex-wrap gap-2 print:hidden">
          {list.data.map((x) => (
            <button key={x.code} onClick={() => setCode(x.code)} className={cn('cursor-pointer rounded-lg border px-4 py-2 text-start transition', current === x.code ? 'border-brand bg-brand-soft' : 'border-border hover:bg-muted')}>
              <p className="text-sm font-semibold">{x.name}</p><p className="text-xs text-muted-foreground">{x.body}</p>
            </button>
          ))}
        </div>
      )}
      {report.isLoading ? <Skeleton className="h-96" /> : !r ? <Card><EmptyState icon={<ShieldCheck />} title="No report" /></Card> : (
        <>
          <div className="mb-4 grid gap-3 sm:grid-cols-3">
            <StatCard label="Meets benchmark" value={r.summary.good} tone="success" />
            <StatCard label="Watch" value={r.summary.watch} tone="warning" />
            <StatCard label="Gaps to close" value={r.summary.gap} tone="danger" />
          </div>
          <p className="mb-3 text-xs text-muted-foreground">{r.institution} · generated {f.date(r.generatedAt, { dateStyle: 'medium', timeStyle: 'short' })}</p>
          <div className="space-y-4">
            {r.sections.map((s) => (
              <Card key={s.title} className="break-inside-avoid">
                <CardHeader><CardTitle className="text-base">{s.title}</CardTitle></CardHeader>
                <CardContent className="overflow-x-auto p-0">
                  {!s.metrics.length ? <p className="px-5 pb-5 text-sm text-muted-foreground">No data yet.</p> : (
                    <Table>
                      <thead><tr><Th>Metric</Th><Th>Value</Th><Th className="hidden md:table-cell">Benchmark</Th><Th>Status</Th><Th className="hidden lg:table-cell">Source</Th></tr></thead>
                      <tbody>
                        {s.metrics.map((m) => (
                          <tr key={m.label}>
                            <Td className="font-medium first-letter:uppercase">{m.label}</Td>
                            <Td className="tabular-nums">{m.value}</Td>
                            <Td className="hidden text-xs text-muted-foreground md:table-cell">{m.benchmark ?? '—'}</Td>
                            <Td><Badge variant={TONE[m.status]}>{LABEL[m.status]}</Badge></Td>
                            <Td className="hidden text-xs text-muted-foreground lg:table-cell">{m.source}</Td>
                          </tr>
                        ))}
                      </tbody>
                    </Table>
                  )}
                </CardContent>
              </Card>
            ))}
          </div>
        </>
      )}
    </>
  )
}
