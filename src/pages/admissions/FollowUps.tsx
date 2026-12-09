import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CalendarPlus, Check, Phone } from 'lucide-react'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/queries'
import { useFormat } from '@/lib/session'
import { cn, isoDate } from '@/lib/utils'
import type { AdmissionStage } from '@/types'
import { Avatar, Button, Card, Dialog, EmptyState, Field, Input, Select, Skeleton, useToast } from '@/components/ui'
import { CountUp, stagger } from '@/components/motion'

type Lead = { id: string; number: string; applicantName: string; guardianName?: string; phone: string; stage: AdmissionStage; source: string; followUpOn?: string; counsellor?: string; lastNote?: string; program: string }
type Data = { overdue: Lead[]; today: Lead[]; upcoming: Lead[]; unplanned: Lead[]; counsellors: { name: string; open: number; due: number }[]; sources: { source: string; leads: number; enrolled: number; open: number; rate: number }[] }
const SOURCE_EMOJI: Record<string, string> = { Website: '🌐', 'Walk-in': '🚶', Referral: '🤝', 'Education fair': '🎪', Agent: '🧑‍💼', 'Social media': '📱' }
const nice = (s: string) => s

/** Admissions CRM: who to call today, overdue follow-ups, counsellor workload and which lead sources convert. */
export function FollowUps({ stageName, onOpen }: { stageName: Record<AdmissionStage, string>; onOpen: (id: string) => void }) {
  const q = useQuery({ queryKey: ['admission-follow-ups'], queryFn: () => api.get<Data>('/admission-follow-ups') })
  const [who, setWho] = useState('')
  const [log, setLog] = useState<Lead | null>(null)
  if (!q.data) return <Skeleton className="h-96" />
  const d = q.data
  const mine = (l: Lead[]) => (who ? l.filter((x) => x.counsellor === who) : l)
  const groups = [['🔥', 'Overdue', mine(d.overdue), 'text-danger'], ['📞', 'Call today', mine(d.today), 'text-brand'], ['🗓️', 'Next 7 days', mine(d.upcoming), 'text-muted-foreground'], ['❔', 'No follow-up planned', mine(d.unplanned), 'text-warning']] as const
  const best = [...d.sources].filter((s) => s.leads >= 2).sort((a, b) => b.rate - a.rate)[0]
  return (
    <div className="grid gap-4 xl:grid-cols-[1fr_320px]">
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <button onClick={() => setWho('')} className={cn('cursor-pointer rounded-full px-3 py-1.5 text-[13px] font-medium transition', !who ? 'bg-brand text-white' : 'bg-card ring-1 ring-border hover:bg-muted')}>Everyone</button>
          {d.counsellors.map((c) => <button key={c.name} onClick={() => setWho(c.name)} className={cn('flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-medium transition', who === c.name ? 'bg-brand text-white' : 'bg-card ring-1 ring-border hover:bg-muted')}>{c.name.split(' ')[0]}{c.due > 0 && <span className={cn('rounded-full px-1.5 text-[10px] font-bold', who === c.name ? 'bg-white/25' : 'bg-danger/10 text-danger')}>{c.due}</span>}</button>)}
        </div>
        {groups.map(([e, label, list, tone]) => list.length > 0 && (
          <Card key={label} className="overflow-hidden">
            <p className={cn('flex items-center gap-2 border-b border-border px-4 py-2.5 text-sm font-semibold', tone)}>{e} {label}<span className="ms-auto rounded-full bg-muted px-2 text-xs text-muted-foreground">{list.length}</span></p>
            <ul className="divide-y divide-border">{list.map((l, i) => <LeadRow key={l.id} l={l} i={i} stageName={stageName} onOpen={onOpen} onLog={() => setLog(l)} />)}</ul>
          </Card>
        ))}
        {groups.every(([, , list]) => !list.length) && <Card><EmptyState title="Nothing to follow up 🎉" description="Every open lead has a plan." /></Card>}
      </div>
      <aside className="space-y-4">
        <Card className="p-4">
          <p className="mb-3 text-sm font-semibold">Counsellors</p>
          <ul className="space-y-2.5">{d.counsellors.map((c) => (
            <li key={c.name} className="flex items-center gap-2.5 text-sm"><Avatar name={c.name} className="size-8 text-[10px]" /><span className="min-w-0 flex-1 truncate">{c.name}</span><span className="text-xs text-muted-foreground">{c.open} leads</span>{c.due > 0 && <span className="rounded-full bg-danger/10 px-2 py-0.5 text-[11px] font-semibold text-danger">{c.due} due</span>}</li>
          ))}</ul>
        </Card>
        <Card className="p-4">
          <p className="mb-1 text-sm font-semibold">Lead sources</p>
          {best && <p className="mb-3 text-xs text-muted-foreground">{SOURCE_EMOJI[best.source] ?? '✨'} {nice(best.source)} converts best at {best.rate}%</p>}
          <ul className="space-y-3">{d.sources.map((s, i) => (
            <li key={s.source} className="anim-rise" style={stagger(i)}>
              <div className="mb-1 flex items-center gap-2 text-[13px]"><span>{SOURCE_EMOJI[s.source] ?? '✨'}</span><span className="flex-1">{nice(s.source)}</span><span className="text-xs text-muted-foreground"><CountUp value={s.enrolled} />/{s.leads} enrolled</span></div>
              <div className="h-1.5 overflow-hidden rounded-full bg-muted"><div className="anim-fill h-full rounded-full bg-brand" style={{ width: `${s.rate}%` }} /></div>
            </li>
          ))}</ul>
        </Card>
      </aside>
      {log && <LogDialog lead={log} counsellors={d.counsellors.map((c) => c.name)} onClose={() => setLog(null)} />}
    </div>
  )
}

function LeadRow({ l, i, stageName, onOpen, onLog }: { l: Lead; i: number; stageName: Record<AdmissionStage, string>; onOpen: (id: string) => void; onLog: () => void }) {
  const f = useFormat()
  return (
    <li className="anim-rise flex flex-wrap items-center gap-3 px-4 py-3" style={stagger(Math.min(i, 10))}>
      <button onClick={() => onOpen(l.id)} className="flex min-w-48 flex-1 cursor-pointer items-center gap-3 text-start">
        <Avatar name={l.applicantName} className="size-9" />
        <div className="min-w-0"><p className="truncate text-sm font-medium hover:text-brand">{l.applicantName} <span className="text-xs font-normal text-muted-foreground">· {l.program}</span></p>
          <p className="truncate text-xs text-muted-foreground">{stageName[l.stage]} · {SOURCE_EMOJI[l.source] ?? ''} {nice(l.source)}{l.lastNote ? ` · “${l.lastNote}”` : ''}</p></div>
      </button>
      <span className="text-xs text-muted-foreground">{l.followUpOn ? f.date(l.followUpOn, { weekday: 'short', day: 'numeric', month: 'short' }) : 'Not planned'}{l.counsellor ? ` · ${l.counsellor.split(' ')[0]}` : ''}</span>
      {l.phone && <a href={`tel:${l.phone}`} className="grid size-8 place-items-center rounded-full bg-success/10 text-success hover:bg-success/20" aria-label={`Call ${l.guardianName ?? l.applicantName}`}><Phone className="size-4" /></a>}
      <Button size="sm" variant="outline" onClick={onLog}>{l.followUpOn ? <><Check />Log call</> : <><CalendarPlus />Plan</>}</Button>
    </li>
  )
}

function LogDialog({ lead, counsellors, onClose }: { lead: Lead; counsellors: string[]; onClose: () => void }) {
  const qc = useQueryClient()
  const toast = useToast()
  const plus = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return isoDate(d) }
  const [done, setDone] = useState('')
  const [next, setNext] = useState(plus(3))
  const [counsellor, setCounsellor] = useState(lead.counsellor ?? counsellors[0] ?? '')
  const save = useMutation({ mutationFn: () => api.put(`/admission-follow-ups/${lead.id}`, { done, followUpOn: next || null, counsellor }), onSuccess: () => { toast('Follow-up saved'); void qc.invalidateQueries({ queryKey: ['admission-follow-ups'] }); void qc.invalidateQueries({ queryKey: ['admissions'] }); onClose() }, onError: (e) => toast(errorMessage(e), 'error') })
  return (
    <Dialog open onClose={onClose} title={`Follow-up — ${lead.applicantName}`} description={`${lead.guardianName ? `${lead.guardianName} · ` : ''}${lead.phone}`} footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button loading={save.isPending} onClick={() => save.mutate()}>Save</Button></>}>
      <Field label="What happened?">{(id) => <Input id={id} placeholder="e.g. Spoke to father, visiting campus on Saturday" value={done} onChange={(e) => setDone(e.target.value)} />}</Field>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <Field label="Next follow-up">{(id) => <Input id={id} type="date" value={next} onChange={(e) => setNext(e.target.value)} />}</Field>
        <Field label="Counsellor">{(id) => <Select id={id} value={counsellor} onChange={(e) => setCounsellor(e.target.value)}>{counsellors.map((c) => <option key={c}>{c}</option>)}</Select>}</Field>
      </div>
      <div className="mt-3 flex flex-wrap gap-1.5">{[['Tomorrow', 1], ['In 3 days', 3], ['Next week', 7], ['No more follow-up', 0]].map(([l, n]) => <button key={l} onClick={() => setNext(n ? plus(n as number) : '')} className="cursor-pointer rounded-full bg-muted px-2.5 py-1 text-xs hover:bg-muted/70">{l}</button>)}</div>
    </Dialog>
  )
}
