import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckCircle2, Puzzle } from 'lucide-react'
import { api } from '@/lib/api'
import type { IntegrationDef } from '@/lib/integrations'
import { errorMessage } from '@/lib/queries'
import { useFormat } from '@/lib/session'
import { cn } from '@/lib/utils'
import { Badge, Button, Card, Dialog, EmptyState, Field, Input, PageHeader, Skeleton, useToast } from '@/components/ui'

type Row = IntegrationDef & { installed: boolean; installedAt: string | null; settings: Record<string, string> }

/** Integration marketplace — connect government, payment, LMS, messaging and research services per institution. */
export default function MarketplacePage() {
  const f = useFormat()
  const qc = useQueryClient()
  const toast = useToast()
  const q = useQuery({ queryKey: ['integrations'], queryFn: () => api.get<Row[]>('/integrations') })
  const [cat, setCat] = useState('')
  const [setup, setSetup] = useState<Row | null>(null)
  const remove = useMutation({
    mutationFn: (id: string) => api.del(`/integrations/${id}`),
    onSuccess: () => { toast('Integration removed'); void qc.invalidateQueries({ queryKey: ['integrations'] }) },
    onError: (e) => toast(errorMessage(e), 'error'),
  })
  const rows = q.data ?? []
  const cats = [...new Set(rows.map((r) => r.category))]
  const list = rows.filter((r) => !cat || r.category === cat)
  return (
    <>
      <PageHeader title="Marketplace" description={`${rows.filter((r) => r.installed).length} of ${rows.length} integrations available in your region are connected · sandbox mode`} />
      {!q.data ? <Skeleton className="h-96" /> : !rows.length ? <Card><EmptyState icon={<Puzzle />} title="No integrations available" /></Card> : (
        <>
          <div className="mb-4 flex flex-wrap gap-2">
            {['', ...cats].map((c) => <button key={c || 'all'} onClick={() => setCat(c)} className={cn('cursor-pointer rounded-full border px-3 py-1 text-sm', cat === c ? 'border-brand bg-brand-soft text-brand' : 'border-border hover:bg-muted')}>{c || 'All'}</button>)}
          </div>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {list.map((r) => (
              <Card key={r.id} className="flex flex-col p-4">
                <div className="flex items-start gap-3">
                  <span className="grid size-10 shrink-0 place-items-center rounded-lg text-sm font-bold text-white" style={{ background: r.color }} aria-hidden>{r.name.slice(0, 2)}</span>
                  <div className="min-w-0 flex-1"><p className="font-semibold">{r.name}</p><p className="text-xs text-muted-foreground">{r.category}</p></div>
                  {r.installed && <Badge variant="success"><CheckCircle2 className="me-1 size-3" />Connected</Badge>}
                </div>
                <p className="mt-2 flex-1 text-sm text-muted-foreground">{r.description}</p>
                <div className="mt-3 flex items-center justify-between gap-2 border-t border-border pt-3">
                  <span className="text-xs text-muted-foreground">{r.installedAt ? `Since ${f.date(r.installedAt)}` : r.regions.includes('GLOBAL') ? 'Global' : r.regions.join(', ')}</span>
                  {r.installed
                    ? <div className="flex gap-2">{r.fields.length > 0 && <Button size="sm" variant="outline" onClick={() => setSetup(r)}>Settings</Button>}<Button size="sm" variant="ghost" loading={remove.isPending && remove.variables === r.id} onClick={() => remove.mutate(r.id)}>Remove</Button></div>
                    : <Button size="sm" onClick={() => setSetup(r)}>Connect</Button>}
                </div>
              </Card>
            ))}
          </div>
        </>
      )}
      {setup && <SetupDialog row={setup} onClose={() => setSetup(null)} />}
    </>
  )
}

function SetupDialog({ row, onClose }: { row: Row; onClose: () => void }) {
  const qc = useQueryClient()
  const toast = useToast()
  const [vals, setVals] = useState<Record<string, string>>(() => Object.fromEntries(row.fields.map((x) => [x.key, row.settings[x.key] ?? ''])))
  const save = useMutation({
    mutationFn: () => api.post(`/integrations/${row.id}`, { settings: vals }),
    onSuccess: () => { toast(`${row.name} connected (sandbox)`); void qc.invalidateQueries({ queryKey: ['integrations'] }); onClose() },
    onError: (e) => toast(errorMessage(e), 'error'),
  })
  return (
    <Dialog open onClose={onClose} title={`Connect ${row.name}`} description="Use sandbox / test values — this demo never contacts the real service."
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button loading={save.isPending} onClick={() => save.mutate()}>{row.installed ? 'Save' : 'Connect'}</Button></>}>
      {!row.fields.length ? <p className="text-sm">No configuration needed.</p> : (
        <div className="space-y-3">
          {row.fields.map((x) => <Field key={x.key} label={x.label}>{(id) => <Input id={id} type={x.secret ? 'password' : 'text'} value={vals[x.key]} onChange={(e) => setVals({ ...vals, [x.key]: e.target.value })} />}</Field>)}
        </div>
      )}
    </Dialog>
  )
}
