// Marketing: admission campaigns across channels, the funnel they feed, lead sources and the parent referral programme.
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Copy, Megaphone, Pause, Play, Plus, Trash2, Zap } from 'lucide-react'
import { Link } from 'react-router-dom'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/queries'
import { useFormat } from '@/lib/session'
import { cn, isoDate } from '@/lib/utils'
import { AUDIENCES, CAMPAIGN_STATUS, CHANNELS, type Audience, type Campaign, type CampaignStatus, type Channel } from '@/lib/growthTypes'
import { Button, Card, Dialog, EmptyState, Field, Input, PageHeader, Select, Skeleton, Tabs, useToast } from '@/components/ui'
import { stagger } from '@/components/motion'

type Row = Campaign & { costPerLead: number | null; costPerAdmission: number | null }
type Data = {
  currency: string; campaigns: Row[]; totals: { spent: number; reached: number; leads: number; admissions: number }
  byChannel: { channel: Channel; campaigns: number; spent: number; leads: number; admissions: number; costPerLead: number | null }[]
  sources: { source: string; leads: number; enrolled: number; rate: number }[]
  audiences: Record<Audience, number | null>
  referral: { reward: number; active: boolean; referrals: number; enrolled: number; inProcess: number; recent: { id: string; applicant: string; stage: string; at: string }[] }
}
const STATUS_TONE: Record<CampaignStatus, string> = { DRAFT: 'bg-muted text-muted-foreground', SCHEDULED: 'bg-info/12 text-info', RUNNING: 'bg-success/12 text-success', PAUSED: 'bg-warning/15 text-warning', COMPLETED: 'bg-brand-soft text-brand' }
type Tab = 'campaigns' | 'channels' | 'referral'

export default function MarketingPage() {
  const q = useQuery({ queryKey: ['marketing'], queryFn: () => api.get<Data>('/marketing') })
  const [tab, setTab] = useState<Tab>('campaigns')
  const [creating, setCreating] = useState(false)
  const d = q.data
  return (
    <>
      <PageHeader title="Marketing" crumbs={[{ label: 'Admissions' }, { label: 'Marketing' }]} description="Plan admission campaigns, see which channels bring families in, and reward parents who refer friends"
        actions={<div className="flex gap-2"><Link to="/automation"><Button variant="outline"><Zap />Automation</Button></Link><Button onClick={() => setCreating(true)}><Plus />New campaign</Button></div>} />
      {!d ? <Skeleton className="h-96" /> : (
        <>
          <Funnel d={d} />
          <Tabs className="mb-4" value={tab} onChange={setTab} items={[{ value: 'campaigns', label: `📣 Campaigns (${d.campaigns.length})` }, { value: 'channels', label: '📊 Channels & sources' }, { value: 'referral', label: '🤝 Referral programme' }]} />
          {tab === 'campaigns' && <Campaigns d={d} onNew={() => setCreating(true)} />}
          {tab === 'channels' && <Channels d={d} />}
          {tab === 'referral' && <Referral d={d} />}
          <NewCampaign open={creating} onClose={() => setCreating(false)} d={d} />
        </>
      )}
    </>
  )
}

function Funnel({ d }: { d: Data }) {
  const f = useFormat()
  const t = d.totals
  const steps = [
    { e: '👀', l: 'People reached', v: t.reached, c: 'from-brand/90 to-indigo-500' },
    { e: '🙋', l: 'Enquiries (leads)', v: t.leads, c: 'from-indigo-500 to-violet-500' },
    { e: '🎓', l: 'Admissions', v: t.admissions, c: 'from-violet-500 to-fuchsia-500' },
  ]
  return (
    <div className="mb-5 grid gap-3 lg:grid-cols-4">
      <div className="grid gap-3 sm:grid-cols-3 lg:col-span-3">
        {steps.map((s, i) => (
          <div key={s.l} className={cn('anim-rise relative overflow-hidden rounded-3xl bg-gradient-to-br p-4 text-white shadow-sm', s.c)} style={stagger(i)}>
            <p className="text-sm text-white/85">{s.e} {s.l}</p>
            <p className="mt-1 text-3xl font-semibold tabular-nums">{f.number(s.v)}</p>
            {i > 0 && <p className="text-xs text-white/80">{steps[i - 1].v ? `${((s.v / steps[i - 1].v) * 100).toFixed(s.v / steps[i - 1].v < 0.01 ? 2 : 1)}% of ${steps[i - 1].l.toLowerCase()}` : '—'}</p>}
            {i === 0 && <p className="text-xs text-white/80">across {d.campaigns.filter((c) => c.status !== 'DRAFT').length} campaigns</p>}
            {i < 2 && <span aria-hidden className="absolute -end-3 top-1/2 hidden size-8 -translate-y-1/2 rotate-45 rounded-md bg-white/15 sm:block" />}
          </div>
        ))}
      </div>
      <Card className="anim-rise flex flex-col justify-center p-4" style={stagger(3)}>
        <p className="text-xs text-muted-foreground">💰 Spent so far</p>
        <p className="text-2xl font-semibold tabular-nums">{f.money(t.spent)}</p>
        <p className="text-xs text-muted-foreground">{t.admissions ? <>≈ <b className="text-foreground">{f.money(Math.round(t.spent / t.admissions))}</b> per admission</> : 'No admissions attributed yet'}</p>
      </Card>
    </div>
  )
}

function Campaigns({ d, onNew }: { d: Data; onNew: () => void }) {
  const [filter, setFilter] = useState<'ALL' | CampaignStatus>('ALL')
  const list = d.campaigns.filter((c) => filter === 'ALL' || c.status === filter)
  if (!d.campaigns.length) return <Card><EmptyState title="No campaigns yet" description="Create your first admission campaign." action={<Button onClick={onNew}><Plus />New campaign</Button>} /></Card>
  return (
    <>
      <div className="mb-3 flex flex-wrap gap-1.5">
        {(['ALL', 'RUNNING', 'SCHEDULED', 'DRAFT', 'PAUSED', 'COMPLETED'] as const).map((s) => {
          const n = s === 'ALL' ? d.campaigns.length : d.campaigns.filter((c) => c.status === s).length
          if (s !== 'ALL' && !n) return null
          return <button key={s} onClick={() => setFilter(s)} className={cn('cursor-pointer rounded-full border px-3 py-1 text-xs font-medium transition', filter === s ? 'border-brand bg-brand text-white' : 'border-border bg-card hover:bg-muted')}>{s === 'ALL' ? 'All' : CAMPAIGN_STATUS[s]} · {n}</button>
        })}
      </div>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{list.map((c, i) => <CampaignCard key={c.id} c={c} i={i} />)}</div>
    </>
  )
}

function CampaignCard({ c, i }: { c: Row; i: number }) {
  const f = useFormat()
  const qc = useQueryClient()
  const toast = useToast()
  const [open, setOpen] = useState(false)
  const set = useMutation({ mutationFn: (status: CampaignStatus) => api.put(`/marketing/campaigns/${c.id}`, { status }), onSuccess: (_r, s) => { toast(s === 'RUNNING' ? (c.stats.reached ? 'Campaign resumed' : 'Campaign launched — messages are simulated in this demo') : `Campaign ${CAMPAIGN_STATUS[s].toLowerCase()}`); void qc.invalidateQueries({ queryKey: ['marketing'] }) }, onError: (e) => toast(errorMessage(e), 'error') })
  const del = useMutation({ mutationFn: () => api.del(`/marketing/campaigns/${c.id}`), onSuccess: () => { toast('Draft deleted'); void qc.invalidateQueries({ queryKey: ['marketing'] }) }, onError: (e) => toast(errorMessage(e), 'error') })
  const ch = CHANNELS[c.channel]
  const s = c.stats
  const budgetPct = c.budget ? Math.min(100, (c.spent / c.budget) * 100) : 0
  const bars = [['Reached', s.reached], ['Engaged', s.engaged], ['Leads', s.leads], ['Admitted', s.admissions]] as const
  return (
    <Card className="anim-rise lift flex flex-col p-4" style={stagger(Math.min(i, 8))}>
      <div className="flex items-start gap-3">
        <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-brand-soft text-xl">{ch.emoji}</span>
        <div className="min-w-0 flex-1">
          <button onClick={() => setOpen(true)} className="cursor-pointer text-start text-sm font-semibold leading-snug hover:text-brand">{c.name}</button>
          <p className="truncate text-xs text-muted-foreground">{ch.label} · {AUDIENCES[c.audience].emoji} {AUDIENCES[c.audience].label}</p>
        </div>
        <span className={cn('shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold', STATUS_TONE[c.status])}>{c.status === 'RUNNING' && <span className="me-1 inline-block size-1.5 animate-pulse rounded-full bg-success align-middle" />}{CAMPAIGN_STATUS[c.status]}</span>
      </div>
      {c.goal && <p className="mt-2 text-[13px] text-muted-foreground">🎯 {c.goal}</p>}
      <div className="mt-3 space-y-1.5">
        {bars.map(([l, v], j) => (
          <div key={l} className="flex items-center gap-2 text-[11px]">
            <span className="w-16 text-muted-foreground">{l}</span>
            <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted"><div className="anim-fill h-full rounded-full bg-brand" style={{ width: `${s.reached ? Math.max(v ? 2 : 0, (v / s.reached) * 100) : 0}%`, opacity: 1 - j * 0.18 }} /></div>
            <span className="w-14 text-end font-medium tabular-nums">{f.number(v)}</span>
          </div>
        ))}
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2 rounded-xl bg-muted/40 p-2 text-center text-[11px]">
        <div><p className="text-muted-foreground">Spent</p><p className="font-semibold tabular-nums">{c.budget ? f.money(c.spent) : 'Free'}</p></div>
        <div><p className="text-muted-foreground">Per lead</p><p className="font-semibold tabular-nums">{c.costPerLead !== null && c.budget ? f.money(c.costPerLead) : '—'}</p></div>
        <div><p className="text-muted-foreground">Per admission</p><p className="font-semibold tabular-nums">{c.costPerAdmission !== null && c.budget ? f.money(c.costPerAdmission) : '—'}</p></div>
      </div>
      {c.budget > 0 && <div className="mt-2"><div className="h-1 overflow-hidden rounded-full bg-muted"><div className={cn('h-full rounded-full', budgetPct > 90 ? 'bg-warning' : 'bg-success')} style={{ width: `${budgetPct}%` }} /></div><p className="mt-0.5 text-[10px] text-muted-foreground">{Math.round(budgetPct)}% of {f.money(c.budget)} budget</p></div>}
      <div className="mt-auto flex flex-wrap items-center gap-2 pt-3">
        <span className="text-[11px] text-muted-foreground">📅 {f.date(c.startOn, { day: 'numeric', month: 'short' })} – {f.date(c.endOn, { day: 'numeric', month: 'short' })}</span>
        <div className="ms-auto flex gap-1.5">
          {c.status === 'DRAFT' && <Button size="sm" variant="ghost" aria-label="Delete draft" loading={del.isPending} onClick={() => del.mutate()}><Trash2 /></Button>}
          {['DRAFT', 'SCHEDULED', 'PAUSED'].includes(c.status) && <Button size="sm" loading={set.isPending} onClick={() => set.mutate('RUNNING')}><Play />{c.status === 'PAUSED' ? 'Resume' : 'Launch'}</Button>}
          {c.status === 'RUNNING' && <><Button size="sm" variant="outline" loading={set.isPending && set.variables === 'PAUSED'} onClick={() => set.mutate('PAUSED')}><Pause />Pause</Button><Button size="sm" variant="outline" loading={set.isPending && set.variables === 'COMPLETED'} onClick={() => set.mutate('COMPLETED')}>End</Button></>}
        </div>
      </div>
      <Dialog open={open} onClose={() => setOpen(false)} title={c.name} description={`${ch.label} · ${AUDIENCES[c.audience].label} · created by ${c.createdBy}`}>
        {c.subject && <p className="mb-1 text-sm"><b>Subject:</b> {c.subject}</p>}
        <div className="rounded-2xl rounded-tl-sm bg-success/10 p-3 text-sm whitespace-pre-wrap">{c.message || <span className="text-muted-foreground">No message (offline channel)</span>}</div>
        <div className="mt-3 flex items-center gap-2 rounded-xl border border-dashed border-border p-3 text-sm">
          <span>🔗 Tracking code <b className="font-mono">{c.code}</b></span>
          <Button size="sm" variant="ghost" className="ms-auto" onClick={() => { void navigator.clipboard?.writeText(`${location.origin}${import.meta.env.BASE_URL}apply?src=${c.code}`); toast('Tracking link copied') }}><Copy />Copy link</Button>
        </div>
        <p className="mt-2 text-xs text-muted-foreground">Enquiries that arrive through this link are credited to this campaign. In this demo, launching a campaign simulates delivery — nothing is actually sent.</p>
      </Dialog>
    </Card>
  )
}

function Channels({ d }: { d: Data }) {
  const f = useFormat()
  const maxLeads = Math.max(1, ...d.byChannel.map((c) => c.leads))
  const maxSrc = Math.max(1, ...d.sources.map((s) => s.leads))
  const best = [...d.byChannel].filter((c) => c.costPerLead !== null && c.spent > 0).sort((a, b) => a.costPerLead! - b.costPerLead!)[0]
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card className="p-4">
        <p className="font-semibold">Leads by channel</p>
        <p className="mb-3 text-xs text-muted-foreground">From campaigns that have run</p>
        <ul className="space-y-3">{d.byChannel.sort((a, b) => b.leads - a.leads).map((c, i) => (
          <li key={c.channel} className="anim-rise" style={stagger(i)}>
            <div className="mb-1 flex items-center gap-2 text-sm"><span>{CHANNELS[c.channel].emoji}</span><span className="font-medium">{CHANNELS[c.channel].label}</span><span className="ms-auto text-xs text-muted-foreground">{c.costPerLead !== null && c.spent ? `${f.money(c.costPerLead)} / lead` : 'free'}</span></div>
            <div className="flex items-center gap-2"><div className="h-3 flex-1 overflow-hidden rounded-full bg-muted"><div className="anim-fill h-full rounded-full bg-gradient-to-r from-brand to-violet-400" style={{ width: `${(c.leads / maxLeads) * 100}%` }} /></div><span className="w-20 text-end text-xs tabular-nums"><b>{f.number(c.leads)}</b> leads · {c.admissions} 🎓</span></div>
          </li>
        ))}</ul>
        {best && <p className="mt-4 rounded-xl bg-success/8 px-3 py-2 text-[13px]">💡 <b>{CHANNELS[best.channel].label}</b> is your cheapest paid channel at {f.money(best.costPerLead!)} per lead.</p>}
      </Card>
      <Card className="p-4">
        <p className="font-semibold">Where enquiries come from</p>
        <p className="mb-3 text-xs text-muted-foreground">Every application, by how the family heard of you</p>
        {!d.sources.length ? <EmptyState title="No enquiries yet" /> : <ul className="space-y-3">{d.sources.map((s, i) => (
          <li key={s.source} className="anim-rise" style={stagger(i)}>
            <div className="mb-1 flex items-center text-sm"><span className="font-medium">{s.source}</span><span className="ms-auto text-xs text-muted-foreground">{s.rate}% enrol</span></div>
            <div className="relative h-3 overflow-hidden rounded-full bg-muted"><div className="anim-fill absolute inset-y-0 start-0 rounded-full bg-info/40" style={{ width: `${(s.leads / maxSrc) * 100}%` }} /><div className="anim-fill absolute inset-y-0 start-0 rounded-full bg-success" style={{ width: `${(s.enrolled / maxSrc) * 100}%` }} /></div>
            <p className="mt-0.5 text-[11px] text-muted-foreground">{s.leads} enquiries · {s.enrolled} enrolled</p>
          </li>
        ))}</ul>}
        <div className="mt-3 flex gap-3 text-[10px] text-muted-foreground"><span className="flex items-center gap-1"><span className="size-2 rounded-sm bg-info/40" />Enquiries</span><span className="flex items-center gap-1"><span className="size-2 rounded-sm bg-success" />Enrolled</span></div>
      </Card>
    </div>
  )
}

function Referral({ d }: { d: Data }) {
  const f = useFormat()
  const qc = useQueryClient()
  const toast = useToast()
  const r = d.referral
  const [reward, setReward] = useState(String(r.reward))
  const save = useMutation({ mutationFn: (b: { reward?: number; active?: boolean }) => api.put('/marketing/referral', b), onSuccess: () => { toast('Referral programme updated'); void qc.invalidateQueries({ queryKey: ['marketing'] }) }, onError: (e) => toast(errorMessage(e), 'error') })
  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <div className="anim-rise relative overflow-hidden rounded-3xl bg-gradient-to-br from-amber-400 via-orange-400 to-rose-400 p-5 text-white shadow-sm lg:col-span-2">
        <svg aria-hidden viewBox="0 0 100 100" className="pointer-events-none absolute -end-6 -bottom-6 size-44 opacity-20"><circle cx="35" cy="40" r="16" fill="white" /><circle cx="65" cy="40" r="16" fill="white" /><path d="M10 95c0-20 12-32 25-32s25 12 25 32M40 95c0-20 12-32 25-32s25 12 25 32" fill="white" /></svg>
        <p className="text-sm text-white/85">🤝 Refer-a-friend</p>
        <p className="mt-1 text-2xl font-semibold">Parents earn {f.money(r.reward)} fee credit for every family that joins</p>
        <p className="mt-1 text-sm text-white/85">{r.active ? 'Programme is live — parents see a “Refer a friend” card in their app.' : 'Programme is paused.'}</p>
        <div className="relative mt-4 grid grid-cols-3 gap-2">
          {[['Referrals', r.referrals], ['In process', r.inProcess], ['Joined', r.enrolled]].map(([l, v]) => <div key={l} className="rounded-2xl bg-white/20 p-3 text-center"><p className="text-2xl font-semibold tabular-nums">{v}</p><p className="text-xs text-white/85">{l}</p></div>)}
        </div>
        <p className="relative mt-3 text-sm">Credits earned by parents: <b>{f.money(r.enrolled * r.reward)}</b></p>
      </div>
      <Card className="p-4">
        <p className="mb-3 font-semibold">Settings</p>
        <Field label="Reward per joined family">{(id) => <Input id={id} type="number" min={0} value={reward} onChange={(e) => setReward(e.target.value)} />}</Field>
        <div className="mt-3 flex gap-2">
          <Button loading={save.isPending && save.variables?.reward !== undefined} onClick={() => save.mutate({ reward: Number(reward) })}>Save</Button>
          <Button variant="outline" loading={save.isPending && save.variables?.active !== undefined} onClick={() => save.mutate({ active: !r.active })}>{r.active ? <><Pause />Pause</> : <><Play />Resume</>}</Button>
        </div>
      </Card>
      <Card className="p-4 lg:col-span-3">
        <p className="mb-2 font-semibold">Recent referrals</p>
        {!r.recent.length ? <EmptyState title="No referrals yet" description="When an application’s source is “Referral”, it shows up here." /> : (
          <ul className="divide-y divide-border">{r.recent.map((x) => (
            <li key={x.id} className="flex items-center gap-3 py-2 text-sm"><span>🙋</span><span className="font-medium">{x.applicant}</span><span className="text-xs text-muted-foreground">{f.date(x.at.slice(0, 10), { day: 'numeric', month: 'short' })}</span><span className={cn('ms-auto rounded-full px-2 py-0.5 text-[11px] font-semibold', x.stage === 'ENROLLED' ? 'bg-success/12 text-success' : x.stage === 'REJECTED' ? 'bg-muted text-muted-foreground' : 'bg-info/12 text-info')}>{x.stage.charAt(0) + x.stage.slice(1).toLowerCase()}</span></li>
          ))}</ul>
        )}
      </Card>
    </div>
  )
}

function NewCampaign({ open, onClose, d }: { open: boolean; onClose: () => void; d: Data }) {
  const qc = useQueryClient()
  const toast = useToast()
  const [start] = useState(() => isoDate(new Date()))
  const blank = { name: '', goal: '', channel: 'WHATSAPP' as Channel, audience: 'ENQUIRIES' as Audience, startOn: start, endOn: '', budget: '', subject: '', message: '' }
  const [v, setV] = useState(blank)
  const set = (p: Partial<typeof v>) => setV({ ...v, ...p })
  const ch = CHANNELS[v.channel]
  const size = d.audiences[v.audience]
  const create = useMutation({ mutationFn: (status: 'DRAFT' | 'SCHEDULED') => api.post('/marketing/campaigns', { ...v, budget: Number(v.budget) || 0, status }), onSuccess: () => { toast('Campaign saved'); void qc.invalidateQueries({ queryKey: ['marketing'] }); setV(blank); onClose() }, onError: (e) => toast(errorMessage(e), 'error') })
  const preview = v.message.replace(/\{parent\}/g, 'Mrs Sharma').replace(/\{name\}/g, 'Priya').replace(/\{school\}/g, 'your school').replace(/\{year\}/g, String(new Date(start).getFullYear() + 1)).replace(/\{link\}/g, 'apply.link/UT…')
  return (
    <Dialog open={open} onClose={onClose} wide title="New campaign" description="Messages are simulated in this demo — nothing is sent"
      footer={<><Button variant="outline" loading={create.isPending && create.variables === 'DRAFT'} onClick={() => create.mutate('DRAFT')}>Save draft</Button><Button loading={create.isPending && create.variables === 'SCHEDULED'} onClick={() => create.mutate('SCHEDULED')}><Megaphone />Schedule</Button></>}>
      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-3">
          <Field label="Campaign name">{(id) => <Input id={id} value={v.name} onChange={(e) => set({ name: e.target.value })} placeholder="e.g. Admissions open — Class 1" />}</Field>
          <Field label="Goal">{(id) => <Input id={id} value={v.goal} onChange={(e) => set({ goal: e.target.value })} placeholder="What should this achieve?" />}</Field>
          <div>
            <p className="mb-1.5 text-[13px] font-medium">Channel</p>
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">{(Object.keys(CHANNELS) as Channel[]).map((c) => (
              <button key={c} type="button" onClick={() => set({ channel: c })} title={CHANNELS[c].hint} className={cn('cursor-pointer rounded-xl border p-2 text-center text-[11px] transition', v.channel === c ? 'border-brand bg-brand-soft font-semibold text-brand' : 'border-border hover:bg-muted')}><span className="block text-lg">{CHANNELS[c].emoji}</span>{CHANNELS[c].label}</button>
            ))}</div>
          </div>
          <Field label="Audience" hint={size !== null ? `${size} people` : 'Reach is estimated'}>{(id) => <Select id={id} value={v.audience} onChange={(e) => set({ audience: e.target.value as Audience })}>{(Object.keys(AUDIENCES) as Audience[]).map((a) => <option key={a} value={a}>{AUDIENCES[a].emoji} {AUDIENCES[a].label}</option>)}</Select>}</Field>
          <div className="grid grid-cols-3 gap-2">
            <Field label="Starts">{(id) => <Input id={id} type="date" value={v.startOn} onChange={(e) => set({ startOn: e.target.value })} />}</Field>
            <Field label="Ends">{(id) => <Input id={id} type="date" value={v.endOn} min={v.startOn} onChange={(e) => set({ endOn: e.target.value })} />}</Field>
            <Field label="Budget">{(id) => <Input id={id} type="number" min={0} value={v.budget} onChange={(e) => set({ budget: e.target.value })} placeholder="0" />}</Field>
          </div>
        </div>
        <div className="space-y-3">
          {v.channel === 'EMAIL' && <Field label="Subject">{(id) => <Input id={id} value={v.subject} onChange={(e) => set({ subject: e.target.value })} />}</Field>}
          <Field label={ch.direct ? 'Message' : 'Copy / notes'} hint="Use {parent}, {name}, {school}, {link}">{(id) => <textarea id={id} rows={5} value={v.message} onChange={(e) => set({ message: e.target.value })} className="w-full rounded-md border border-border-strong bg-card p-2 text-[13px]" placeholder={ch.direct ? 'Dear {parent}, admissions are open at {school}…' : 'Ad copy, poster text or event details'} />}</Field>
          <div>
            <p className="mb-1.5 text-[13px] font-medium">Preview</p>
            <div className="rounded-2xl bg-[#e7ddd3] p-3 dark:bg-muted">
              <div className="max-w-[85%] rounded-2xl rounded-tl-sm bg-white p-2.5 text-[13px] text-zinc-800 shadow-sm dark:bg-card dark:text-foreground">{preview || <span className="text-zinc-400">Your message appears here</span>}<p className="mt-1 text-end text-[10px] text-zinc-400">{ch.emoji} {ch.label}</p></div>
            </div>
          </div>
        </div>
      </div>
    </Dialog>
  )
}
