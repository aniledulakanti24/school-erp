import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, CalendarRange, CheckCircle2, CircleDashed, Lock, Wallet } from 'lucide-react'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/queries'
import { useMe } from '@/lib/session'
import { cn } from '@/lib/utils'
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Dialog, Field, Input, PageHeader, Skeleton, useToast } from '@/components/ui'

type Data = { session: string; next: string; ready: boolean; checks: { id: string; label: string; ok: boolean; detail: string; to: string; blocking: boolean }[]; structures: { id: string; name: string; total: number }[]; history: { session: string; at: string; by: string }[] }

/** Close one academic year and open the next, step by step, with a preview before anything changes. */
export default function YearEndPage() {
  const { tenant, user } = useMe()
  const qc = useQueryClient()
  const toast = useToast()
  const q = useQuery({ queryKey: ['year-end'], queryFn: () => api.get<Data>('/year-end') })
  const [pct, setPct] = useState(8)
  const [closing, setClosing] = useState(false)
  const fees = useMutation({ mutationFn: () => api.post<{ created: number; next: string }>('/year-end/fees', { increasePct: pct, roundTo: 100 }), onSuccess: (r) => { toast(`${r.created} fee structures created for ${r.next}`, 'success'); void qc.invalidateQueries({ queryKey: ['year-end'] }) }, onError: (e) => toast(errorMessage(e), 'error') })
  const terms = useMutation({ mutationFn: () => api.post<{ created: number; next: string }>('/year-end/terms'), onSuccess: (r) => { toast(r.created ? `Terms created for ${r.next}` : 'Terms already exist', 'success'); void qc.invalidateQueries({ queryKey: ['year-end'] }) }, onError: (e) => toast(errorMessage(e), 'error') })
  const d = q.data
  return (
    <>
      <PageHeader title="Year-end rollover" crumbs={[{ label: 'Settings', to: '/settings' }, { label: 'Year-end rollover' }]} description={d ? `Close ${d.session} and start ${d.next}. Nothing is deleted — the old year stays readable.` : undefined} />
      {!d ? <Skeleton className="h-96" /> : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <Card>
            <CardHeader><CardTitle>Checklist</CardTitle>{d.ready ? <Badge variant="success">Ready to close</Badge> : <Badge variant="warning">{d.checks.filter((c) => c.blocking && !c.ok).length} steps left</Badge>}</CardHeader>
            <CardContent>
              <ol className="space-y-2">{d.checks.map((c, i) => (
                <li key={c.id} className={cn('flex items-start gap-3 rounded-lg border p-3', c.ok ? 'border-success/30 bg-success/5' : c.blocking ? 'border-warning/40' : 'border-border')}>
                  <span className={cn('mt-0.5 [&_svg]:size-5', c.ok ? 'text-success' : 'text-muted-foreground')}>{c.ok ? <CheckCircle2 /> : <CircleDashed />}</span>
                  <div className="min-w-0 flex-1"><p className="text-[13px] font-semibold">{i + 1}. {c.label}</p><p className="text-xs text-muted-foreground">{c.detail}</p>
                    {c.id === 'structures' && !c.ok && (
                      <div className="mt-2 flex flex-wrap items-center gap-2"><span className="text-xs">Increase</span><Input aria-label="Fee increase percent" type="number" className="h-8 w-20" value={pct} onChange={(e) => setPct(Number(e.target.value))} /><span className="text-xs">%</span>
                        <Button size="sm" loading={fees.isPending} onClick={() => fees.mutate()}><Wallet />Copy {d.structures.length} structures</Button></div>)}
                    {c.id === 'terms' && !c.ok && <Button size="sm" className="mt-2" loading={terms.isPending} onClick={() => terms.mutate()}><CalendarRange />Create terms for {d.next}</Button>}
                  </div>
                  {!c.ok && c.id !== 'structures' && c.id !== 'terms' && <Link to={c.to}><Button size="sm" variant="outline">Open</Button></Link>}
                </li>))}</ol>
            </CardContent>
          </Card>
          <div className="space-y-4">
            <Card className="p-4">
              <p className="flex items-center gap-2 text-sm font-semibold"><Lock className="size-4" />Close {d.session}</p>
              <p className="mt-1 text-xs text-muted-foreground">Locks {d.session} marks and registers, makes {d.next} the current session and keeps unpaid fees open.</p>
              {!d.ready && <p className="mt-2 flex items-start gap-1.5 text-xs text-warning"><AlertTriangle className="mt-0.5 size-3.5 shrink-0" />Finish the checklist first. You can still preview what will happen.</p>}
              <Button className="mt-3 w-full" variant={d.ready ? 'default' : 'outline'} disabled={!!user.roleId} onClick={() => setClosing(true)}>{d.ready ? `Close ${d.session}` : 'Preview the close'}</Button>
              {user.roleId && <p className="mt-1 text-xs text-muted-foreground">Only the principal can close the year.</p>}
            </Card>
            {d.history.length > 0 && <Card className="p-4 text-xs"><p className="mb-1 text-sm font-semibold">Past rollovers</p>{d.history.map((h) => <p key={h.at}>{h.session} closed by {h.by} on {new Date(h.at).toLocaleDateString('en-IN')}</p>)}</Card>}
          </div>
        </div>
      )}
      {closing && d && <CloseDialog d={d} shortName={tenant?.shortName ?? ''} onClose={() => setClosing(false)} />}
    </>
  )
}

function CloseDialog({ d, shortName, onClose }: { d: Data; shortName: string; onClose: () => void }) {
  const qc = useQueryClient()
  const toast = useToast()
  const [typed, setTyped] = useState('')
  const preview = useQuery({ queryKey: ['year-end-preview'], queryFn: () => api.post<{ steps: string[] }>('/year-end/close', { dryRun: true, confirm: '' }) })
  const close = useMutation({ mutationFn: () => api.post<{ session: string }>('/year-end/close', { confirm: typed }), onSuccess: (r) => { toast(`Welcome to ${r.session}`, 'success'); void qc.invalidateQueries(); onClose() }, onError: (e) => toast(errorMessage(e), 'error') })
  return (
    <Dialog open onClose={onClose} title={d.ready ? `Close ${d.session}?` : `Preview: closing ${d.session}`} description="This is what will happen."
      footer={<><Button variant="outline" onClick={onClose}>{d.ready ? 'Cancel' : 'Close preview'}</Button>{d.ready && <Button variant="destructive" disabled={typed.trim().toUpperCase() !== shortName.toUpperCase()} loading={close.isPending} onClick={() => close.mutate()}>Close the year</Button>}</>}>
      {!preview.data ? <Skeleton className="h-32" /> : <ul className="list-disc space-y-1 ps-5 text-[13px]">{preview.data.steps.map((s) => <li key={s}>{s}</li>)}</ul>}
      {d.ready && <Field label={`Type ${shortName} to confirm`} className="mt-4">{(id) => <Input id={id} value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />}</Field>}
    </Dialog>
  )
}
