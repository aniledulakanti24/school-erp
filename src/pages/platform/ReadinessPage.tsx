import { useMemo, useState } from 'react'
import { CheckCircle2, CircleDashed, Database, Download, Search, Server } from 'lucide-react'
import { worker } from '@/mocks/browser'
import { getDb } from '@/mocks/db'
import { downloadFile } from '@/lib/utils'
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Input, PageHeader, StatCard, Table, Tabs, Td, Th } from '@/components/ui'

type Endpoint = { method: string; path: string; group: string }

/** What the production backend must provide, generated from the running mock API and data store. */
const CHECKLIST: { area: string; demo: string; production: string; done: boolean }[] = [
  { area: 'API contract', demo: 'Every endpoint is implemented by the mock service worker', production: 'Implement the same paths and JSON shapes (export the OpenAPI file below); point VITE_API_BASE at the server', done: true },
  { area: 'Sign-in', demo: 'Demo users, X-User-Id header, no password', production: 'OIDC (Google / Microsoft / Keycloak), SAML for universities, OTP for parents; short-lived JWT + refresh cookie', done: false },
  { area: 'Data', demo: 'IndexedDB in each browser', production: 'PostgreSQL with tenant_id on every table and row-level security; one schema per collection listed below', done: false },
  { area: 'Data residency', demo: 'All in the browser', production: 'Region per tenant: India (DPDP Act 2023), EU (GDPR), UAE (PDPL); encrypted backups, point-in-time restore', done: false },
  { area: 'Credential keys', demo: 'Issuer keys generated in the browser', production: 'Keys in a KMS / HSM; host did:web documents at /.well-known/did.json; public OID4VCI endpoints reachable by phone wallets', done: false },
  { area: 'Payments', demo: 'Test-mode checkout', production: 'Razorpay / Stripe orders created server-side; verify webhook signatures before marking invoices paid', done: false },
  { area: 'Messaging', demo: 'Delivery log with simulated outcomes', production: 'DLT-registered SMS gateway, WhatsApp Cloud API templates, SES / SendGrid email; delivery-report webhooks update the log', done: false },
  { area: 'Government systems', demo: 'Sandbox DigiLocker, ABC and UDISE+ flows', production: 'Issuer registration with DigiLocker, ABC API credentials, UDISE+ upload; secrets stay on the server', done: false },
  { area: 'AI', demo: 'On-device models and rule-based assistant', production: 'Server-side proxy to Claude (claude-opus-5-5) with per-tenant data scoping and audit (docs/AI.md)', done: false },
  { area: 'Webhooks', demo: 'Signed and recorded, never sent', production: 'Queue + retries with exponential back-off; same t=…,v1=HMAC signature scheme', done: false },
  { area: 'Offline & mobile', demo: 'PWA with read cache and write outbox (attendance, marks, lessons)', production: 'Wrap the PWA with Capacitor for Play Store / App Store; push notifications via FCM / APNs', done: true },
  { area: 'RFID hardware', demo: 'Simulated gate and kiosk readers', production: 'Readers POST the same tap payload ({ uid, reader }) to /api/rfid/tap with a device key', done: true },
]

export default function ReadinessPage() {
  const [tab, setTab] = useState<'checklist' | 'api' | 'data'>('checklist')
  const [q, setQ] = useState('')
  const endpoints = useMemo<Endpoint[]>(() => worker.listHandlers().flatMap((h) => {
    const info = (h as { info?: { method?: unknown; path?: unknown } }).info
    if (!info || typeof info.path !== 'string' || typeof info.method !== 'string') return []
    return [{ method: info.method, path: info.path, group: info.path.replace(/^\/api\//, '').split('/')[0] || 'root' }]
  }), [])
  const collections = useMemo(() => {
    const db = getDb() as unknown as Record<string, unknown>
    return Object.entries(db).map(([name, v]) => ({ name, count: Array.isArray(v) ? v.length : v && typeof v === 'object' ? Object.keys(v).length : 1 })).sort((a, b) => b.count - a.count)
  }, [])
  const groups = [...new Set(endpoints.map((e) => e.group))]
  const list = endpoints.filter((e) => !q || `${e.method} ${e.path}`.toLowerCase().includes(q.toLowerCase()))

  const exportOpenApi = () => {
    const paths: Record<string, Record<string, unknown>> = {}
    for (const e of endpoints) {
      const p = e.path.replace(/:([A-Za-z]+)/g, '{$1}')
      const params = [...e.path.matchAll(/:([A-Za-z]+)/g)].map((m) => ({ name: m[1], in: 'path', required: true, schema: { type: 'string' } }))
      paths[p] = { ...(paths[p] ?? {}), [e.method.toLowerCase()]: { tags: [e.group], operationId: `${e.method.toLowerCase()}_${p.replace(/[^A-Za-z0-9]+/g, '_')}`, parameters: params, responses: { 200: { description: 'OK' }, 400: { description: 'Validation error ({ message })' }, 401: { description: 'Not signed in' }, 403: { description: 'Not allowed for this role' }, 404: { description: 'Not found' } } } }
    }
    const doc = { openapi: '3.1.0', info: { title: 'UnifiedTree Education ERP API', version: '1.0.0', description: 'Generated from the mock backend. Every route returns JSON; errors return { message }.' }, servers: [{ url: 'https://{tenant}.unifiedtree.app', variables: { tenant: { default: 'demo' } } }], components: { securitySchemes: { session: { type: 'http', scheme: 'bearer' }, apiKey: { type: 'http', scheme: 'bearer', description: 'ut_… keys for /api/v1' } } }, security: [{ session: [] }], paths }
    downloadFile('unifiedtree-openapi.json', JSON.stringify(doc, null, 2), 'application/json')
  }

  return (
    <>
      <PageHeader title="Production readiness" description="The contract a real backend must meet — generated live from this build" actions={<Button variant="outline" onClick={exportOpenApi}><Download />OpenAPI 3.1</Button>} />
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <StatCard label="API endpoints" value={endpoints.length} hint={`${groups.length} modules`} icon={<Server />} />
        <StatCard label="Data collections" value={collections.length} hint={`${collections.reduce((a, c) => a + c.count, 0).toLocaleString()} records`} icon={<Database />} tone="info" />
        <StatCard label="Ready without a server" value={`${CHECKLIST.filter((c) => c.done).length} / ${CHECKLIST.length}`} icon={<CheckCircle2 />} tone="success" />
      </div>
      <Tabs className="mb-4" value={tab} onChange={setTab} items={[{ value: 'checklist', label: 'Go-live checklist' }, { value: 'api', label: 'API inventory' }, { value: 'data', label: 'Data model' }]} />
      {tab === 'checklist' && (
        <Card className="divide-y divide-border">
          {CHECKLIST.map((c) => (
            <div key={c.area} className="flex items-start gap-3 p-4 text-sm">
              {c.done ? <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-success" /> : <CircleDashed className="mt-0.5 size-5 shrink-0 text-muted-foreground" />}
              <div className="min-w-0 flex-1"><p className="font-semibold">{c.area}</p><p className="text-muted-foreground">Now: {c.demo}</p><p>Production: {c.production}</p></div>
            </div>
          ))}
        </Card>
      )}
      {tab === 'api' && (
        <Card>
          <CardHeader>
            <div className="relative max-w-sm"><Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input aria-label="Filter endpoints" className="ps-9" placeholder="Filter, e.g. fees or POST" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          </CardHeader>
          <CardContent className="max-h-[560px] overflow-auto p-0">
            <Table>
              <thead><tr><Th>Method</Th><Th>Path</Th><Th>Module</Th></tr></thead>
              <tbody>{list.map((e) => <tr key={`${e.method} ${e.path}`}><Td><Badge variant={e.method === 'GET' ? 'info' : e.method === 'DELETE' ? 'danger' : 'warning'}>{e.method}</Badge></Td><Td className="font-mono text-xs">{e.path}</Td><Td>{e.group}</Td></tr>)}</tbody>
            </Table>
          </CardContent>
        </Card>
      )}
      {tab === 'data' && (
        <Card>
          <CardHeader><CardTitle className="text-base">Collections → tables (each gets tenant_id + row-level security)</CardTitle></CardHeader>
          <CardContent className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {collections.map((c) => <div key={c.name} className="flex items-center justify-between rounded-lg border border-border px-3 py-2 text-sm"><span className="font-mono">{c.name}</span><span className="tabular-nums text-muted-foreground">{c.count.toLocaleString()}</span></div>)}
          </CardContent>
        </Card>
      )}
    </>
  )
}
