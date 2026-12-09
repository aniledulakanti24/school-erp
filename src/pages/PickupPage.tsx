import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckCircle2, KeyRound, ShieldCheck, UserCheck } from 'lucide-react'
import { api } from '@/lib/api'
import type { Dashboard } from '@/lib/apiTypes'
import { errorMessage } from '@/lib/queries'
import { useFormat, useMe } from '@/lib/session'
import type { PickupPass } from '@/types'
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, EmptyState, Field, Input, PageHeader, Select, Skeleton, useToast } from '@/components/ui'
import { ChildSwitcher, toSwitchKid } from '@/components/ChildSwitcher'

type PassRow = PickupPass & { learnerName?: string }
type Verified = { pass: PickupPass; learner: { name: string; section?: string; photo: string | null; guardians: string[] }; confirmed: boolean }

/** Verified child pick-up: parents issue a one-day pass (QR + 6-digit code); the gate desk checks it before handing over. */
export default function PickupPage() {
  const { user } = useMe()
  return (
    <>
      <PageHeader title="Safe pick-up" description={user.role === 'GUARDIAN' ? 'Tell the school who is collecting your child today' : 'Verify every handover at the gate'} />
      {user.role === 'GUARDIAN' ? <GuardianPasses /> : <GateDesk />}
    </>
  )
}

function Qr({ value }: { value: string }) {
  const [src, setSrc] = useState('')
  useEffect(() => { QRCode.toDataURL(value, { margin: 1, width: 200 }).then(setSrc).catch(() => setSrc('')) }, [value])
  return src ? <img src={src} alt="Pick-up pass QR code" width={200} height={200} className="rounded-lg bg-white p-1" /> : <Skeleton className="size-[200px]" />
}

function GuardianPasses() {
  const toast = useToast()
  const qc = useQueryClient()
  const dash = useQuery({ queryKey: ['dashboard'], queryFn: () => api.get<Dashboard>('/dashboard') })
  const passes = useQuery({ queryKey: ['pickup'], queryFn: () => api.get<PassRow[]>('/pickup/passes') })
  const children = dash.data?.kind === 'guardian' ? dash.data.children.map((c) => c.learner) : []
  const [form, setForm] = useState({ learnerId: '', personName: '', relation: 'Grandparent' })
  const make = useMutation({ mutationFn: () => api.post('/pickup/passes', { ...form, learnerId: form.learnerId || children[0]?.id }), onSuccess: () => { toast('Pass ready — share the code only with the person collecting'); void qc.invalidateQueries({ queryKey: ['pickup'] }) }, onError: (e) => toast(errorMessage(e), 'error') })
  return (
    <div className="grid gap-4 lg:grid-cols-[360px_minmax(0,1fr)]">
      <Card className="self-start">
        <CardHeader><CardTitle className="text-base">Someone else is collecting today</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {children.length > 1 && <div><p className="mb-1.5 text-sm font-medium">Child</p><ChildSwitcher mode="small" kids={children.map(toSwitchKid)} value={form.learnerId || children[0]?.id} onChange={(id) => setForm({ ...form, learnerId: id })} /></div>}
          <Field label="Name of the person collecting">{(id) => <Input id={id} value={form.personName} onChange={(e) => setForm({ ...form, personName: e.target.value })} />}</Field>
          <Field label="Relation">{(id) => <Select id={id} value={form.relation} onChange={(e) => setForm({ ...form, relation: e.target.value })}>{['Grandparent', 'Uncle / aunt', 'Older sibling (18+)', 'Family driver', 'Neighbour', 'Parent'].map((r) => <option key={r}>{r}</option>)}</Select>}</Field>
          <Button className="w-full" loading={make.isPending} onClick={() => make.mutate()}><KeyRound />Create today’s pass</Button>
          <p className="text-xs text-muted-foreground">Valid for today only and works once. The gate staff will ask for ID.</p>
        </CardContent>
      </Card>
      <div className="space-y-3">
        {!passes.data ? <Skeleton className="h-48" /> : !passes.data.length ? <Card><EmptyState title="No passes today" description="Without a pass, your child is only handed to the guardians on record." /></Card> : passes.data.map((p) => (
          <Card key={p.id} className="flex flex-wrap items-center gap-5 p-5">
            <Qr value={`UTPICK:${p.id}:${p.otp}`} />
            <div>
              <p className="text-lg font-semibold">{p.learnerName}</p>
              <p className="text-sm">Collected by <b>{p.personName}</b> ({p.relation})</p>
              <p className="mt-2 font-mono text-3xl tracking-[0.3em]">{p.otp}</p>
              {p.usedAt ? <Badge variant="success" className="mt-2"><CheckCircle2 className="me-1 size-3" />Handed over at {new Date(p.usedAt).toLocaleTimeString()}</Badge> : <Badge variant="info" className="mt-2">Valid today</Badge>}
            </div>
          </Card>
        ))}
      </div>
    </div>
  )
}

function GateDesk() {
  const f = useFormat()
  const toast = useToast()
  const qc = useQueryClient()
  const [code, setCode] = useState('')
  const [found, setFound] = useState<Verified | null>(null)
  const passes = useQuery({ queryKey: ['pickup'], queryFn: () => api.get<PassRow[]>('/pickup/passes'), refetchInterval: 15_000 })
  const verify = useMutation({
    mutationFn: (confirm: boolean) => api.post<Verified>('/pickup/verify', { code, confirm }),
    onSuccess: (r) => { if (r.confirmed) { toast(`${r.learner.name} handed over to ${r.pass.personName}`); setFound(null); setCode(''); void qc.invalidateQueries({ queryKey: ['pickup'] }) } else setFound(r) },
    onError: (e) => { setFound(null); toast(errorMessage(e), 'error') },
  })
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <Card>
        <CardHeader><CardTitle className="flex items-center gap-2 text-base"><ShieldCheck className="size-4" />Gate desk</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          <Field label="6-digit code, or scan the QR into this box">{(id) => <Input id={id} inputMode="numeric" autoComplete="off" value={code} onChange={(e) => setCode(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && code) verify.mutate(false) }} />}</Field>
          <Button className="w-full" disabled={!code} loading={verify.isPending && !found} onClick={() => verify.mutate(false)}>Check pass</Button>
          {found && (
            <div className="rounded-xl border border-success/50 bg-success/5 p-4 text-sm">
              <p className="text-lg font-semibold">{found.learner.name} · {found.learner.section}</p>
              <p>Collect by: <b>{found.pass.personName}</b> ({found.pass.relation})</p>
              <p className="text-xs text-muted-foreground">Guardians on record: {found.learner.guardians.join(', ')}</p>
              <p className="mt-2 font-medium">Check the collector’s photo ID matches the name above.</p>
              <Button className="mt-3" loading={verify.isPending} onClick={() => verify.mutate(true)}><UserCheck />ID checked — hand over</Button>
            </div>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle className="text-base">Today’s passes</CardTitle></CardHeader>
        <CardContent className="space-y-2 text-sm">
          {!passes.data?.length ? <p className="text-muted-foreground">No passes issued today.</p> : passes.data.map((p) => (
            <div key={p.id} className="flex items-center justify-between gap-2 rounded-lg border border-border px-3 py-2"><span><b>{p.learnerName}</b> → {p.personName} ({p.relation})</span>{p.usedAt ? <Badge variant="success">collected {f.date(p.usedAt, { timeStyle: 'short' })}</Badge> : <Badge variant="muted">waiting</Badge>}</div>
          ))}
        </CardContent>
      </Card>
    </div>
  )
}
