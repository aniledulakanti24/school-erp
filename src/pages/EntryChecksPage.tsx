import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Dices, Printer } from 'lucide-react'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/queries'
import { useFormat, useMe } from '@/lib/session'
import type { RteDraw } from '@/types'
import { DataTable } from '@/components/DataTable'
import { Badge, Button, Card, Dialog, Field, Input, PageHeader, Skeleton, StatCard, useToast } from '@/components/ui'

type Check = { min: number; max: number; years: number; months: number; cutoff: string; status: 'UNDER' | 'OVER' | 'OK' }
type View = {
  programmes: { id: string; name: string; code: string; minAge: number; capacity: number; rteSeats: number; rteApplicants: number; draw: RteDraw | null }[]
  applications: { id: string; number: string; name: string; dob: string; category: string; stage: string; programme?: string; check: Check | null }[]
}
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

/** Entry classes: NEP 2020 age eligibility on the cut-off date, and the RTE Act 25% seat lottery with a published, repeatable draw. */
export default function EntryChecksPage() {
  const f = useFormat()
  const { tenant } = useMe()
  const q = useQuery({ queryKey: ['admissions-entry'], queryFn: () => api.get<View>('/admissions/entry') })
  const [drawing, setDrawing] = useState<View['programmes'][number] | null>(null)
  if (!q.data) return <Skeleton className="h-96" />
  const v = q.data
  const apps = v.applications
  const printDraw = (p: View['programmes'][number]) => {
    const d = p.draw!; const w = window.open('', '_blank'); if (!w) return
    const rows = d.order.map((o) => { const a = apps.find((x) => x.id === o.applicationId); return `<tr><td>${o.rank}</td><td>${esc(a?.number ?? '')}</td><td>${esc(a?.name ?? '')}</td><td>${o.selected ? 'Selected' : `Waiting list ${o.rank - d.seats}`}</td></tr>` }).join('')
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>RTE lottery ${esc(p.name)}</title><style>body{font-family:system-ui,sans-serif;margin:32px}table{border-collapse:collapse;width:100%}td,th{border:1px solid #999;padding:6px;text-align:left}</style></head><body><h2>${esc(tenant?.name ?? '')}</h2><h3>RTE Act 25% lottery — ${esc(p.name)}</h3><p>Seats: ${d.seats} · Drawn ${new Date(d.at).toLocaleString('en-IN')} by ${esc(d.by)} · Seed: <code>${esc(d.seed)}</code></p><p>Order = applications sorted by FNV-1a hash of “seed|application number”. Anyone can re-run it with the seed above.</p><table><tr><th>Rank</th><th>Application</th><th>Name</th><th>Result</th></tr>${rows}</table><script>onload=()=>print()</script></body></html>`)
    w.document.close()
  }
  return (
    <>
      <PageHeader title="Entry checks & RTE lottery" crumbs={[{ label: 'Admissions' }, { label: 'Entry checks' }]} description="Age eligibility for Nursery–Grade 1 on the cut-off date, and the 25% RTE seat lottery with a published, repeatable draw" />
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Entry-class applications" value={apps.length} />
        <StatCard label="Age eligible" value={apps.filter((a) => a.check?.status === 'OK').length} tone="success" />
        <StatCard label="Too young" value={apps.filter((a) => a.check?.status === 'UNDER').length} tone="danger" />
        <StatCard label="Older than usual" value={apps.filter((a) => a.check?.status === 'OVER').length} tone="warning" />
      </div>
      <div className="mb-4 grid gap-3 md:grid-cols-3">{v.programmes.map((p) => (
        <Card key={p.id} className="p-4">
          <p className="font-semibold">{p.name}</p>
          <p className="text-xs text-muted-foreground">Minimum age {p.minAge} · {p.capacity} seats · {p.rteSeats} RTE seats (25%)</p>
          <p className="mt-2 text-sm">{p.rteApplicants} RTE application(s)</p>
          {p.draw ? <div className="mt-2 flex flex-wrap items-center gap-2"><Badge variant="success">drawn {f.date(p.draw.at)}</Badge><span className="text-xs">{p.draw.order.filter((o) => o.selected).length} selected · {p.draw.order.filter((o) => !o.selected).length} waiting</span><Button size="sm" variant="outline" onClick={() => printDraw(p)}><Printer />Result sheet</Button></div>
            : <Button size="sm" className="mt-2" disabled={!p.rteApplicants} onClick={() => setDrawing(p)}><Dices />Run lottery</Button>}
        </Card>))}
      </div>
      <DataTable rows={apps} rowKey={(r) => r.id} exportName="entry-age-check" searchPlaceholder="Search applications"
        tabs={[{ id: 'all', label: 'All', test: () => true }, { id: 'under', label: 'Too young', test: (r) => r.check?.status === 'UNDER' }, { id: 'rte', label: 'RTE', test: (r) => r.category === 'RTE' }]}
        columns={[
          { key: 'n', header: 'Application', cell: (r) => <div><p className="font-medium">{r.name}</p><p className="font-mono text-xs text-muted-foreground">{r.number}</p></div>, value: (r) => `${r.name} ${r.number}` },
          { key: 'p', header: 'Class', cell: (r) => r.programme, value: (r) => r.programme },
          { key: 'd', header: 'Date of birth', cell: (r) => f.date(r.dob), value: (r) => r.dob, hideBelow: 'md' },
          { key: 'a', header: 'Age on cut-off', cell: (r) => r.check ? `${r.check.years} y ${r.check.months} m` : '—', value: (r) => r.check?.years, hideBelow: 'sm' },
          { key: 's', header: 'Eligibility', cell: (r) => r.check ? <Badge variant={r.check.status === 'OK' ? 'success' : r.check.status === 'UNDER' ? 'danger' : 'warning'}>{r.check.status === 'OK' ? 'eligible' : r.check.status === 'UNDER' ? `needs ${r.check.min}+` : 'over age'}</Badge> : '—', value: (r) => r.check?.status },
          { key: 'c', header: 'Category', cell: (r) => <Badge variant={r.category === 'RTE' ? 'info' : 'outline'}>{r.category}</Badge>, value: (r) => r.category, hideBelow: 'md' },
          { key: 'st', header: 'Stage', cell: (r) => r.stage.toLowerCase().replace('_', ' '), value: (r) => r.stage, hideBelow: 'lg' },
        ]} />
      <p className="mt-2 text-xs text-muted-foreground">Cut-off: {apps[0]?.check?.cutoff ?? '31 March'} (age in completed years). States set their own cut-off dates and upper limits — confirm with your state notification.</p>
      {drawing && <DrawDialog p={drawing} onClose={() => setDrawing(null)} eligible={apps.filter((a) => a.programme === drawing.code && a.category === 'RTE' && a.check?.status === 'OK' && ['APPLIED', 'DOCS_VERIFIED', 'ASSESSMENT'].includes(a.stage)).length} />}
    </>
  )
}

function DrawDialog({ p, eligible, onClose }: { p: View['programmes'][number]; eligible: number; onClose: () => void }) {
  const qc = useQueryClient()
  const toast = useToast()
  const [seed, setSeed] = useState('')
  const run = useMutation({ mutationFn: () => api.post<RteDraw>('/admissions/rte-draw', { programId: p.id, seed }), onSuccess: (d) => { toast(`${d.order.filter((o) => o.selected).length} selected and offered seats; the rest are on the waiting list`); void qc.invalidateQueries({ queryKey: ['admissions-entry'] }); void qc.invalidateQueries({ queryKey: ['applications'] }); onClose() }, onError: (e) => toast(errorMessage(e), 'error') })
  return (
    <Dialog open onClose={onClose} title={`RTE lottery · ${p.name}`} description={`${eligible} age-eligible RTE applications for ${p.rteSeats} seats. The draw is final once run.`}
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button loading={run.isPending} onClick={() => run.mutate()}><Dices />Draw now</Button></>}>
      <Field label="Public seed (optional)" hint="Announce it before drawing — e.g. the date and the last digits of a lottery number read out at the meeting. Left blank, the school code, class and date are used.">{(id) => <Input id={id} value={seed} onChange={(e) => setSeed(e.target.value)} />}</Field>
      <p className="mt-3 text-xs text-muted-foreground">Applications that are too young on the cut-off date are left out. Selected children move to “offered”; the RTE Act fee waiver is noted on their file.</p>
    </Dialog>
  )
}
