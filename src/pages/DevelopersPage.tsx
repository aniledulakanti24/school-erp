import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Copy, KeyRound, Play, Plus, Send, Trash2, Webhook as WebhookIcon } from 'lucide-react'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/queries'
import { useFormat } from '@/lib/session'
import type { ApiKey, Webhook, WebhookDelivery } from '@/types'
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Dialog, EmptyState, Field, Input, PageHeader, Select, Skeleton, Table, Tabs, Td, Th, useToast } from '@/components/ui'

type Data = { keys: Omit<ApiKey, 'hash'>[]; webhooks: Webhook[]; deliveries: WebhookDelivery[]; events: string[]; baseUrl: string }
const SCOPES = ['learners:read', 'attendance:read', 'fees:read']
const ENDPOINTS = [
  { path: '/learners?limit=5', scope: 'learners:read', what: 'Active learners with admission number, level, section and APAAR ID' },
  { path: '/attendance?date=' + new Date().toISOString().slice(0, 10), scope: 'attendance:read', what: 'Per-section attendance summary for a day' },
  { path: '/invoices', scope: 'fees:read', what: 'Invoices with amount, paid, balance and status' },
]

/** Public REST API keys, an interactive console and signed webhooks for integrators. */
export default function DevelopersPage() {
  const f = useFormat()
  const qc = useQueryClient()
  const toast = useToast()
  const [tab, setTab] = useState<'keys' | 'console' | 'webhooks'>('keys')
  const q = useQuery({ queryKey: ['dev'], queryFn: () => api.get<Data>('/dev') })
  const [secret, setSecret] = useState<{ label: string; value: string } | null>(null)
  const [newKey, setNewKey] = useState(false)
  const [newHook, setNewHook] = useState(false)
  const refresh = () => void qc.invalidateQueries({ queryKey: ['dev'] })
  const revoke = useMutation({ mutationFn: (id: string) => api.del(`/dev/keys/${id}`), onSuccess: refresh })
  const delHook = useMutation({ mutationFn: (id: string) => api.del(`/dev/webhooks/${id}`), onSuccess: refresh })
  const test = useMutation({ mutationFn: (id: string) => api.post(`/dev/webhooks/${id}/test`), onSuccess: () => { toast('Test event signed and recorded'); refresh() } })
  const d = q.data
  return (
    <>
      <PageHeader title="API & webhooks" description="Connect your own apps, BI tools and government systems — sandbox keys only in this demo" />
      <Tabs className="mb-4" value={tab} onChange={setTab} items={[{ value: 'keys', label: 'API keys' }, { value: 'console', label: 'Try the API' }, { value: 'webhooks', label: 'Webhooks' }]} />
      {!d ? <Skeleton className="h-80" /> : tab === 'keys' ? (
        <Card>
          <CardHeader><div className="flex items-center justify-between gap-2"><CardTitle className="flex items-center gap-2 text-base"><KeyRound className="size-4" />Keys · base URL <span className="font-mono text-xs font-normal">{d.baseUrl}</span></CardTitle><Button size="sm" onClick={() => setNewKey(true)}><Plus />New key</Button></div></CardHeader>
          <CardContent className="overflow-x-auto p-0">
            {!d.keys.length ? <EmptyState title="No API keys yet" description="Keys are shown once, stored only as a SHA-256 hash and can be revoked any time." /> : (
              <Table>
                <thead><tr><Th>Name</Th><Th>Key</Th><Th>Scopes</Th><Th>Last used</Th><Th /></tr></thead>
                <tbody>{d.keys.map((k) => (
                  <tr key={k.id} className={k.revoked ? 'opacity-50' : ''}>
                    <Td className="font-medium">{k.name}<p className="text-xs text-muted-foreground">by {k.createdBy} · {f.date(k.createdAt)}</p></Td>
                    <Td className="font-mono text-xs">{k.prefix}…</Td>
                    <Td><div className="flex flex-wrap gap-1">{k.scopes.map((s) => <Badge key={s} variant="outline">{s}</Badge>)}</div></Td>
                    <Td className="text-xs">{k.lastUsedAt ? f.date(k.lastUsedAt, { dateStyle: 'medium', timeStyle: 'short' }) : 'never'}</Td>
                    <Td>{k.revoked ? <Badge variant="danger">revoked</Badge> : <Button size="sm" variant="ghost" onClick={() => revoke.mutate(k.id)}>Revoke</Button>}</Td>
                  </tr>
                ))}</tbody>
              </Table>
            )}
          </CardContent>
        </Card>
      ) : tab === 'console' ? <Console baseUrl={d.baseUrl} /> : (
        <div className="space-y-4">
          <Card>
            <CardHeader><div className="flex items-center justify-between gap-2"><CardTitle className="flex items-center gap-2 text-base"><WebhookIcon className="size-4" />Endpoints</CardTitle><Button size="sm" onClick={() => setNewHook(true)}><Plus />Add endpoint</Button></div></CardHeader>
            <CardContent className="space-y-2">
              {!d.webhooks.length ? <p className="text-sm text-muted-foreground">No endpoints. Events are signed with HMAC-SHA256: header <span className="font-mono">UnifiedTree-Signature: t=…,v1=…</span> over <span className="font-mono">{'{t}.{body}'}</span>.</p> : d.webhooks.map((w) => (
                <div key={w.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-border p-3 text-sm">
                  <span className="min-w-0 flex-1"><span className="block truncate font-mono text-xs">{w.url}</span><span className="mt-1 flex flex-wrap gap-1">{w.events.map((e) => <Badge key={e} variant="outline">{e}</Badge>)}</span></span>
                  <Button size="sm" variant="outline" loading={test.isPending && test.variables === w.id} onClick={() => test.mutate(w.id)}><Send />Send test</Button>
                  <Button size="sm" variant="ghost" onClick={() => delHook.mutate(w.id)} aria-label="Delete endpoint"><Trash2 /></Button>
                </div>
              ))}
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle className="text-base">Recent deliveries (sandbox — recorded, not sent)</CardTitle></CardHeader>
            <CardContent className="space-y-2">
              {!d.deliveries.length ? <p className="text-sm text-muted-foreground">Nothing yet. Publish an allotment round, or let a learner add a credential to an external wallet, to see events here.</p> : d.deliveries.map((x) => (
                <details key={x.id} className="rounded-lg border border-border p-3 text-sm">
                  <summary className="flex cursor-pointer flex-wrap items-center gap-2"><Badge variant="success">{x.status}</Badge><span className="font-medium">{x.event}</span><span className="text-xs text-muted-foreground">{f.date(x.at, { dateStyle: 'medium', timeStyle: 'short' })}</span></summary>
                  <p className="mt-2 break-all font-mono text-xs text-muted-foreground">UnifiedTree-Signature: {x.signature}</p>
                  <pre className="mt-2 overflow-auto rounded bg-muted p-2 text-xs">{JSON.stringify(JSON.parse(x.payload), null, 2)}</pre>
                </details>
              ))}
            </CardContent>
          </Card>
        </div>
      )}
      {newKey && <NewKeyDialog onClose={() => setNewKey(false)} onCreated={(v) => { setSecret({ label: 'API key', value: v }); refresh() }} />}
      {newHook && d && <NewHookDialog events={d.events.filter((e) => e !== 'ping')} onClose={() => setNewHook(false)} onCreated={(v) => { setSecret({ label: 'Signing secret', value: v }); refresh() }} />}
      {secret && (
        <Dialog open onClose={() => setSecret(null)} title={`Copy your ${secret.label.toLowerCase()} now`} description="It will not be shown again." footer={<Button onClick={() => setSecret(null)}>Done</Button>}>
          <div className="flex items-center gap-2"><code className="min-w-0 flex-1 break-all rounded bg-muted p-2 text-xs">{secret.value}</code><Button size="icon" variant="outline" aria-label="Copy" onClick={() => { void navigator.clipboard.writeText(secret.value); toast('Copied') }}><Copy /></Button></div>
        </Dialog>
      )}
    </>
  )
}

function Console({ baseUrl }: { baseUrl: string }) {
  const [key, setKey] = useState('')
  const [ep, setEp] = useState(ENDPOINTS[0].path)
  const [res, setRes] = useState<{ status: number; body: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const send = async () => {
    setBusy(true)
    try {
      // deliberately a raw fetch: the public API authenticates with the key only, not the signed-in session
      const r = await fetch(`${baseUrl}${ep}`, { headers: { Authorization: `Bearer ${key.trim()}` } })
      setRes({ status: r.status, body: JSON.stringify(await r.json(), null, 2) })
    } finally { setBusy(false) }
  }
  return (
    <div className="grid gap-4 lg:grid-cols-[360px_minmax(0,1fr)]">
      <Card className="self-start p-4">
        <Field label="API key">{(id) => <Input id={id} placeholder="ut_test_…" value={key} onChange={(e) => setKey(e.target.value)} />}</Field>
        <Field label="Endpoint" className="mt-3">{(id) => <Select id={id} value={ep} onChange={(e) => setEp(e.target.value)}>{ENDPOINTS.map((x) => <option key={x.path} value={x.path}>GET {x.path.split('?')[0]}</option>)}</Select>}</Field>
        <p className="mt-2 text-xs text-muted-foreground">{ENDPOINTS.find((x) => x.path === ep)?.what} · scope <span className="font-mono">{ENDPOINTS.find((x) => x.path === ep)?.scope}</span></p>
        <Button className="mt-3 w-full" loading={busy} onClick={() => void send()}><Play />Send request</Button>
        <pre className="mt-3 overflow-auto rounded bg-muted p-2 text-[11px]">{`curl ${baseUrl}${ep} \\\n  -H "Authorization: Bearer ${key.trim() || 'ut_test_…'}"`}</pre>
      </Card>
      <Card className="min-w-0 p-4">
        {!res ? <EmptyState title="Send a request to see the response" /> : <><Badge variant={res.status < 300 ? 'success' : 'danger'}>HTTP {res.status}</Badge><pre className="mt-3 max-h-[480px] overflow-auto rounded bg-muted p-3 text-xs">{res.body}</pre></>}
      </Card>
    </div>
  )
}

function NewKeyDialog({ onClose, onCreated }: { onClose: () => void; onCreated: (secret: string) => void }) {
  const toast = useToast()
  const [name, setName] = useState('')
  const [scopes, setScopes] = useState<string[]>(['learners:read'])
  const save = useMutation({ mutationFn: () => api.post<{ secret: string }>('/dev/keys', { name, scopes }), onSuccess: (r) => { onClose(); onCreated(r.secret) }, onError: (e) => toast(errorMessage(e), 'error') })
  return (
    <Dialog open onClose={onClose} title="New API key" footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button loading={save.isPending} onClick={() => save.mutate()}>Create key</Button></>}>
      <Field label="Name">{(id) => <Input id={id} placeholder="e.g. Power BI dashboard" value={name} onChange={(e) => setName(e.target.value)} />}</Field>
      <p className="mb-1 mt-3 text-sm font-medium">Scopes (read-only)</p>
      {SCOPES.map((s) => <label key={s} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={scopes.includes(s)} onChange={(e) => setScopes(e.target.checked ? [...scopes, s] : scopes.filter((x) => x !== s))} /><span className="font-mono">{s}</span></label>)}
    </Dialog>
  )
}

function NewHookDialog({ events, onClose, onCreated }: { events: string[]; onClose: () => void; onCreated: (secret: string) => void }) {
  const toast = useToast()
  const [url, setUrl] = useState('https://')
  const [chosen, setChosen] = useState<string[]>(events.slice(0, 2))
  const save = useMutation({ mutationFn: () => api.post<{ secret: string }>('/dev/webhooks', { url, events: chosen }), onSuccess: (r) => { onClose(); onCreated(r.secret) }, onError: (e) => toast(errorMessage(e), 'error') })
  return (
    <Dialog open onClose={onClose} title="Add webhook endpoint" footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button loading={save.isPending} onClick={() => save.mutate()}>Add</Button></>}>
      <Field label="Endpoint URL (https)">{(id) => <Input id={id} value={url} onChange={(e) => setUrl(e.target.value)} />}</Field>
      <p className="mb-1 mt-3 text-sm font-medium">Events</p>
      {events.map((s) => <label key={s} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={chosen.includes(s)} onChange={(e) => setChosen(e.target.checked ? [...chosen, s] : chosen.filter((x) => x !== s))} /><span className="font-mono">{s}</span></label>)}
    </Dialog>
  )
}
