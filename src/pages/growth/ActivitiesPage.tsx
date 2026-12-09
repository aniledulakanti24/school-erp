import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Award, CalendarCheck, Check, ClipboardCheck, Clock, MapPin, Medal, Plus, Printer, Sparkles, Trophy, UserRound, Users } from 'lucide-react'
import { api } from '@/lib/api'
import { errorMessage, useStaff } from '@/lib/queries'
import { useFormat, useMe } from '@/lib/session'
import { cn, isoDate } from '@/lib/utils'
import type { Activity, ActivityAssessment, ActivityCategory, ActivityLevel, Competition } from '@/types'
import { KidPicker, useKids } from '@/components/KidPicker'
import { Badge, Button, Card, Dialog, EmptyState, Field, Input, PageHeader, Select, Skeleton, StatCard, Tabs, useToast } from '@/components/ui'
import { ChildSwitcher, LearnerFace } from '@/components/ChildSwitcher'
import { stagger } from '@/components/motion'
import { ActivitiesCard, LEVEL_LABEL } from './ActivitiesCard'

type Row = Activity & { enrolled: number; waitlist: number; coach: boolean; mine: Record<string, 'ENROLLED' | 'WAITLIST'> }
type Detail = { activity: Activity; canManage: boolean; roster: { learnerId: string; name: string; section: string; status: string; level: ActivityLevel; attendance: { present: number; total: number }; assessment: ActivityAssessment | null }[]; sessions: { id: string; date: string; present: string[] }[]; competitions: (Omit<Competition, 'results'> & { results: (Competition['results'][number] & { name: string })[] })[] }
type CompRow = Omit<Competition, 'results'> & { activity: string; results: (Competition['results'][number] & { name: string; section: string })[] }
const CAT: Record<ActivityCategory, string> = { SPORTS: 'Sports', ARTS: 'Art', MUSIC: 'Music', DANCE: 'Dance', CLUB: 'Clubs', STEM: 'STEM', SERVICE: 'Service' }
const CAT_TONE: Record<ActivityCategory, string> = { SPORTS: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300', ARTS: 'bg-pink-500/12 text-pink-700 dark:text-pink-300', MUSIC: 'bg-violet-500/12 text-violet-700 dark:text-violet-300', DANCE: 'bg-amber-500/12 text-amber-700 dark:text-amber-300', CLUB: 'bg-sky-500/12 text-sky-700 dark:text-sky-300', STEM: 'bg-indigo-500/12 text-indigo-700 dark:text-indigo-300', SERVICE: 'bg-teal-500/12 text-teal-700 dark:text-teal-300' }
const DAYS = ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const LEVELS: ActivityLevel[] = ['BEGINNER', 'INTERMEDIATE', 'ADVANCED', 'COMPETITION']
const COMP_LEVEL: Record<Competition['level'], string> = { INTER_HOUSE: 'Inter-house', INTER_SCHOOL: 'Inter-school', ZONAL: 'Zonal', DISTRICT: 'District', STATE: 'State', NATIONAL: 'National' }
const COMP_TONE: Record<Competition['level'], string> = { INTER_HOUSE: 'bg-muted text-muted-foreground', INTER_SCHOOL: 'bg-brand-soft text-brand', ZONAL: 'bg-sky-500/12 text-sky-700', DISTRICT: 'bg-emerald-500/12 text-emerald-700', STATE: 'bg-amber-500/15 text-amber-700', NATIONAL: 'bg-coral-soft text-coral' }
const CAT_EMOJI: Record<ActivityCategory, string> = { SPORTS: '⚽', ARTS: '🎨', MUSIC: '🎵', DANCE: '💃', CLUB: '♟️', STEM: '🤖', SERVICE: '🌱' }
const CAT_BAND: Record<ActivityCategory, string> = { SPORTS: 'from-emerald-200/80 to-emerald-50', ARTS: 'from-pink-200/80 to-pink-50', MUSIC: 'from-violet-200/80 to-violet-50', DANCE: 'from-amber-200/80 to-amber-50', CLUB: 'from-sky-200/80 to-sky-50', STEM: 'from-indigo-200/80 to-indigo-50', SERVICE: 'from-teal-200/80 to-teal-50' }
const NAME_EMOJI: [RegExp, string][] = [[/football|soccer/i, '⚽'], [/athlet|run|track/i, '🏃'], [/basket/i, '🏀'], [/cricket/i, '🏏'], [/chess/i, '♟️'], [/robot|coding|stem/i, '🤖'], [/debate|speak|elocution|mun/i, '🎤'], [/bharat|kathak|dance/i, '💃'], [/choir|music|guitar|keyboard/i, '🎵'], [/art|craft|paint/i, '🎨'], [/yoga/i, '🧘'], [/eco|garden/i, '🌱'], [/scout|guide/i, '⛺'], [/swim/i, '🏊'], [/tennis|badminton/i, '🏸']]
const activityEmoji = (a: { name: string; category: ActivityCategory }) => NAME_EMOJI.find(([re]) => re.test(a.name))?.[1] ?? CAT_EMOJI[a.category]
const MEDAL: Record<1 | 2 | 3, { emoji: string; label: string; cls: string; h: string }> = {
  1: { emoji: '🥇', label: 'Gold', cls: 'from-amber-200/90 to-amber-50 ring-amber-300/60', h: 'h-7 bg-amber-300/70' },
  2: { emoji: '🥈', label: 'Silver', cls: 'from-slate-200/90 to-slate-50 ring-slate-300/60', h: 'h-4 bg-slate-300/70' },
  3: { emoji: '🥉', label: 'Bronze', cls: 'from-orange-200/80 to-orange-50 ring-orange-300/60', h: 'h-2 bg-orange-300/60' },
}

/** Clubs, sports and arts: families explore and join; coaches mark attendance, rate skills and record competition results. */
export default function ActivitiesPage() {
  const { user } = useMe()
  const family = user.role === 'GUARDIAN' || user.role === 'STUDENT'
  const [tab, setTab] = useState<'catalogue' | 'mine' | 'competitions'>(family ? 'mine' : 'catalogue')
  const list = useQuery({ queryKey: ['activities'], queryFn: () => api.get<Row[]>('/activities') })
  const comps = useQuery({ queryKey: ['competitions'], queryFn: () => api.get<CompRow[]>('/competitions') })
  const d = list.data ?? []
  return (
    <>
      <PageHeader title="Activities" description="Clubs, sports, music, dance, art, STEM and service — with coach ratings, competitions and achievements" />
      {!family && list.data && (
        <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard label="Activities" value={d.length} icon={<Trophy />} hint={`${new Set(d.map((a) => a.category)).size} categories`} />
          <StatCard label="Enrolments" value={d.reduce((s, a) => s + a.enrolled, 0)} icon={<Users />} tone="info" hint={`${d.reduce((s, a) => s + a.waitlist, 0)} on waitlists`} />
          <StatCard label="Seats used" value={`${Math.round((d.reduce((s, a) => s + a.enrolled, 0) / Math.max(1, d.reduce((s, a) => s + a.capacity, 0))) * 100)}%`} icon={<ClipboardCheck />} />
          <StatCard label="Podium finishes" value={(comps.data ?? []).reduce((s, c) => s + c.results.filter((r) => r.position).length, 0)} icon={<Medal />} tone="success" hint={`${comps.data?.length ?? 0} competitions`} />
        </div>
      )}
      <Tabs className="mb-4" value={tab} onChange={setTab} items={[...(family ? [{ value: 'mine' as const, label: user.role === 'STUDENT' ? 'My activities' : 'My children' }] : []), { value: 'catalogue', label: family ? 'Explore & join' : 'All activities' }, { value: 'competitions', label: 'Competitions' }]} />
      {tab === 'mine' && <Mine onExplore={() => setTab('catalogue')} />}
      {tab === 'catalogue' && (list.data ? <Catalogue rows={d} family={family} /> : <Skeleton className="h-96" />)}
      {tab === 'competitions' && (comps.data ? <Competitions rows={comps.data} activities={d} /> : <Skeleton className="h-96" />)}
    </>
  )
}

function Mine({ onExplore }: { onExplore: () => void }) {
  const { kids } = useKids()
  const [kid, setKid] = useState('')
  const id = kid || kids[0]?.id
  if (!id) return <Skeleton className="h-64" />
  return (
    <>
      <KidPicker kids={kids} value={id} onChange={setKid} />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <ActivitiesCard learnerId={id} />
        <Card className="p-5">
          <p className="text-[15px] font-semibold">Try something new</p>
          <p className="mt-1 text-sm text-muted-foreground">One activity a week builds confidence, friendships and focus.</p>
          <div className="mt-4 grid grid-cols-2 gap-2">
            {(Object.keys(CAT) as ActivityCategory[]).map((c, i) => (
              <button key={c} onClick={onExplore} className={cn('anim-pop group flex items-center gap-2 rounded-xl px-3 py-3 text-start text-sm font-medium transition-transform hover:-translate-y-0.5', CAT_TONE[c])} style={stagger(i)}><span className="text-lg transition-transform group-hover:scale-125">{CAT_EMOJI[c]}</span>{CAT[c]}</button>
            ))}
          </div>
          <Button className="mt-4 w-full" onClick={onExplore}>Explore & join</Button>
        </Card>
      </div>
    </>
  )
}

function Catalogue({ rows, family }: { rows: Row[]; family: boolean }) {
  const { user } = useMe()
  const qc = useQueryClient()
  const toast = useToast()
  const { kids } = useKids()
  const [cat, setCat] = useState<'ALL' | ActivityCategory>('ALL')
  const [kid, setKid] = useState('')
  const [open, setOpen] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const learnerId = kid || kids[0]?.id
  const enrol = useMutation({
    mutationFn: ({ a, leave }: { a: Row; leave?: boolean }) => api.post<{ status?: string; fee?: number; invoice?: string | null; promoted?: string | null }>(`/activities/${a.id}/${leave ? 'leave' : 'enrol'}`, { learnerId }),
    onSuccess: (r, v) => { toast(v.leave ? 'Left the activity' : r.status === 'WAITLIST' ? 'Full — added to the waitlist. You will be told when a seat opens.' : `Joined ${v.a.name}${r.invoice ? `. Invoice ${r.invoice} for ₹${r.fee?.toLocaleString('en-IN')} is ready under Fees.` : ''}`, 'success'); void qc.invalidateQueries({ queryKey: ['activities'] }) },
    onError: (e) => toast(errorMessage(e), 'error'),
  })
  const shown = rows.filter((a) => cat === 'ALL' || a.category === cat)
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {family && <ChildSwitcher className="w-full" kids={kids} value={learnerId ?? ""} onChange={setKid} />}
        <div className="flex flex-wrap gap-1.5">{(['ALL', ...Object.keys(CAT)] as ('ALL' | ActivityCategory)[]).map((c) => {
          const n = c === 'ALL' ? rows.length : rows.filter((a) => a.category === c).length
          return (
            <button key={c} onClick={() => setCat(c)} aria-pressed={cat === c}
              className={cn('flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-all active:scale-95', cat === c ? 'border-brand bg-brand text-white shadow-sm' : 'border-border bg-card text-muted-foreground hover:-translate-y-0.5 hover:border-brand/40 hover:text-foreground')}>
              <span>{c === 'ALL' ? '✨' : CAT_EMOJI[c]}</span>{c === 'ALL' ? 'All' : CAT[c]}
              <span className={cn('rounded-full px-1.5 text-[10px] tabular-nums', cat === c ? 'bg-white/25' : 'bg-muted')}>{n}</span>
            </button>
          )
        })}</div>
        {user.role === 'INST_ADMIN' && <Button className="ms-auto" onClick={() => setCreating(true)}><Plus />New activity</Button>}
      </div>
      <div key={cat} className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{shown.map((a, i) => {
        const st = learnerId ? a.mine[learnerId] : undefined
        const full = a.enrolled >= a.capacity
        const left = a.capacity - a.enrolled
        const pct = Math.min(100, (a.enrolled / a.capacity) * 100)
        return (
          <Card key={a.id} className="anim-rise lift group flex flex-col overflow-hidden" style={stagger(i)}>
            <div className={cn('relative flex h-24 items-end justify-between bg-gradient-to-br px-4 pb-3', CAT_BAND[a.category])}>
              <span className="absolute -right-3 -top-4 size-20 rounded-full bg-white/30" aria-hidden />
              <span className="absolute right-12 top-3 size-6 rounded-full bg-white/40" aria-hidden />
              <span className={cn('relative rounded-full bg-white/85 px-2.5 py-0.5 text-[11px] font-semibold shadow-sm', CAT_TONE[a.category])}>{CAT[a.category]}</span>
              <span className="relative text-5xl drop-shadow-sm transition-transform duration-300 group-hover:-translate-y-1 group-hover:rotate-6 group-hover:scale-110">{activityEmoji(a)}</span>
            </div>
            <div className="flex flex-1 flex-col p-4">
              <div className="flex items-start gap-2">
                <p className="flex-1 text-base font-semibold">{a.name}</p>
                {a.coach && <Badge variant="info">You coach</Badge>}
                {st && <Badge variant={st === 'ENROLLED' ? 'success' : 'warning'}>{st === 'ENROLLED' ? <><Check className="size-3" />Joined</> : 'Waitlist'}</Badge>}
              </div>
              <p className="line-clamp-2 text-[13px] text-muted-foreground">{a.description}</p>
              <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                <span className="flex items-center gap-1.5 rounded-xl bg-muted/50 px-2.5 py-2"><Clock className="size-3.5 shrink-0 text-brand" /><span className="min-w-0"><span className="block font-medium text-foreground">{a.days.map((d) => DAYS[d]).join(', ')}</span><span className="text-muted-foreground">{a.time}</span></span></span>
                <span className="flex items-center gap-1.5 rounded-xl bg-muted/50 px-2.5 py-2"><MapPin className="size-3.5 shrink-0 text-coral" /><span className="min-w-0"><span className="block truncate font-medium text-foreground">{a.venue}</span><span className="text-muted-foreground">{a.grades}</span></span></span>
              </div>
              <p className="mt-2.5 flex items-center gap-1.5 text-xs text-muted-foreground"><UserRound className="size-3.5" />Coach {a.coachName}<span className={cn('ms-auto rounded-full px-2 py-0.5 text-[11px] font-semibold', a.fee ? 'bg-lilac text-brand' : 'bg-success/12 text-success')}>{a.fee ? `₹${a.fee.toLocaleString('en-IN')} / term` : 'Free'}</span></p>
              <div className="mt-3">
                <div className="mb-1 flex justify-between text-[11px]"><span className={cn('font-medium', full ? 'text-warning' : left <= 10 ? 'text-coral' : 'text-muted-foreground')}>{full ? `Full${a.waitlist ? ` · ${a.waitlist} waiting` : ''}` : left <= 10 ? `Only ${left} seats left` : `${left} seats left`}</span><span className="tabular-nums text-muted-foreground">{a.enrolled}/{a.capacity}</span></div>
                <div className="h-2 overflow-hidden rounded-full bg-muted"><div className={cn('anim-fill h-full rounded-full bg-gradient-to-r', full ? 'from-warning/70 to-warning' : 'from-brand/60 to-brand')} style={{ width: `${pct}%`, ...stagger(i) }} /></div>
              </div>
              <div className="mt-auto flex gap-2 pt-4">
                {family ? (st ? <Button size="sm" variant="outline" className="flex-1" loading={enrol.isPending} onClick={() => confirm(`Leave ${a.name}?`) && enrol.mutate({ a, leave: true })}>Leave</Button> : <Button size="sm" variant={full ? 'outline' : 'default'} className="flex-1" loading={enrol.isPending} onClick={() => enrol.mutate({ a })}>{full ? <><Clock />Join waitlist</> : <><Plus />Join</>}</Button>)
                  : <Button size="sm" className="flex-1" variant={a.coach || user.role === 'INST_ADMIN' ? 'default' : 'outline'} onClick={() => setOpen(a.id)}>{a.coach || user.role === 'INST_ADMIN' ? 'Manage' : 'View'}</Button>}
              </div>
            </div>
          </Card>
        )
      })}
        {!shown.length && <Card className="sm:col-span-2 xl:col-span-3"><EmptyState icon={<Trophy />} title="No activities in this category" /></Card>}
      </div>
      {open && <ManageDialog id={open} onClose={() => setOpen(null)} />}
      {creating && <NewActivity onClose={() => setCreating(false)} />}
    </>
  )
}

function ManageDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const qc = useQueryClient()
  const toast = useToast()
  const q = useQuery({ queryKey: ['activity', id], queryFn: () => api.get<Detail>(`/activities/${id}`) })
  const [view, setView] = useState<'roster' | 'attendance'>('roster')
  const [present, setPresent] = useState<Set<string> | null>(null)
  const [assess, setAssess] = useState<Detail['roster'][number] | null>(null)
  const d = q.data
  const today = isoDate(new Date())
  const enrolled = d?.roster.filter((r) => r.status === 'ENROLLED') ?? []
  const todays = d?.sessions.find((s) => s.date === today)
  const chosen = present ?? new Set(todays?.present ?? enrolled.map((r) => r.learnerId))
  const mark = useMutation({ mutationFn: () => api.put(`/activities/${id}/attendance`, { date: today, present: [...chosen] }), onSuccess: () => { toast(`Attendance saved: ${chosen.size} of ${enrolled.length} present`, 'success'); void qc.invalidateQueries({ queryKey: ['activity', id] }); setPresent(null) }, onError: (e) => toast(errorMessage(e), 'error') })
  return (
    <Dialog open wide onClose={onClose} title={d?.activity.name ?? 'Activity'} description={d ? `Coach ${d.activity.coachName} · ${d.activity.days.map((x) => DAYS[x]).join(', ')} ${d.activity.time} · ${enrolled.length}/${d.activity.capacity} enrolled` : undefined}>
      {!d ? <Skeleton className="h-80" /> : !d.canManage ? <p className="text-sm text-muted-foreground">{d.activity.description}</p> : (
        <>
          <Tabs className="mb-3" value={view} onChange={setView} items={[{ value: 'roster', label: `Roster & ratings (${d.roster.length})` }, { value: 'attendance', label: 'Mark today' }]} />
          {view === 'roster' ? (
            <div className="max-h-[28rem] overflow-y-auto"><table className="w-full text-[13px]"><thead className="sticky top-0 bg-card text-xs text-muted-foreground"><tr><th className="py-2 text-start font-medium">Learner</th><th className="font-medium">Level</th><th className="font-medium">Attendance</th><th className="text-start font-medium">Latest rating</th><th /></tr></thead>
              <tbody className="divide-y divide-border">{d.roster.map((r) => (
                <tr key={r.learnerId}><td className="py-2"><p className="font-medium">{r.name}</p><p className="text-xs text-muted-foreground">{r.section}{r.status === 'WAITLIST' ? ' · waitlist' : ''}</p></td>
                  <td className="text-center"><Badge variant="outline">{LEVEL_LABEL[r.level]}</Badge></td>
                  <td className="text-center tabular-nums">{r.attendance.total ? `${Math.round((r.attendance.present / r.attendance.total) * 100)}%` : '—'}</td>
                  <td className="max-w-64"><span className="line-clamp-2 text-xs text-muted-foreground">{r.assessment ? `${Object.entries(r.assessment.scores).map(([k, v]) => `${k} ${v}`).join(' · ')}${r.assessment.talent ? ' · ★ talent' : ''}` : 'Not rated yet'}</span></td>
                  <td className="text-end">{r.status === 'ENROLLED' && <Button size="sm" variant="ghost" onClick={() => setAssess(r)}>Rate</Button>}</td></tr>))}</tbody></table></div>
          ) : (
            <div>
              <div className="mb-2 flex items-center gap-2 text-xs text-muted-foreground"><CalendarCheck className="size-4" />{todays ? 'Already marked today — you can change it.' : 'Everyone is ticked; untick anyone absent.'}<button onClick={() => setPresent(new Set(enrolled.map((r) => r.learnerId)))} className="ms-auto font-medium text-brand">All present</button></div>
              <div className="grid max-h-[24rem] gap-1.5 overflow-y-auto sm:grid-cols-2">{enrolled.map((r) => { const on = chosen.has(r.learnerId); return (
                <button key={r.learnerId} onClick={() => setPresent(() => { const n = new Set(chosen); if (on) n.delete(r.learnerId); else n.add(r.learnerId); return n })} className={cn('flex items-center gap-2 rounded-lg border px-3 py-2 text-start text-[13px]', on ? 'border-success/40 bg-success/8' : 'border-danger/40 bg-danger/8')}>
                  <span className={cn('flex size-5 items-center justify-center rounded', on ? 'bg-success text-white' : 'border border-danger')}>{on && <Check className="size-3.5" />}</span><span className="min-w-0 flex-1 truncate">{r.name}</span><span className="text-xs text-muted-foreground">{r.section}</span>
                </button>) })}</div>
              <Button className="mt-3 w-full" loading={mark.isPending} onClick={() => mark.mutate()}>Save attendance · {chosen.size} present</Button>
            </div>
          )}
        </>
      )}
      {assess && d && <AssessDialog activity={d.activity} row={assess} onClose={() => setAssess(null)} />}
    </Dialog>
  )
}

function AssessDialog({ activity, row, onClose }: { activity: Activity; row: Detail['roster'][number]; onClose: () => void }) {
  const qc = useQueryClient()
  const toast = useToast()
  const [level, setLevel] = useState<ActivityLevel>(row.level)
  const [scores, setScores] = useState<Record<string, number>>(row.assessment?.scores ?? Object.fromEntries(activity.skills.map((s) => [s, 2])))
  const [note, setNote] = useState(row.assessment?.note ?? '')
  const [talent, setTalent] = useState(row.assessment?.talent ?? '')
  const m = useMutation({ mutationFn: () => api.put(`/activities/${activity.id}/assess`, { learnerId: row.learnerId, level, scores, note, talent }), onSuccess: () => { toast('Rating saved — the family sees it on the Growth page', 'success'); void qc.invalidateQueries({ queryKey: ['activity', activity.id] }); onClose() }, onError: (e) => toast(errorMessage(e), 'error') })
  const LBL = ['', 'Starting', 'Developing', 'Good', 'Excellent']
  return (
    <Dialog open onClose={onClose} title={`Rate ${row.name}`} description={activity.name} footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button loading={m.isPending} onClick={() => m.mutate()}>Save rating</Button></>}>
      <div className="space-y-4">
        <Field label="Level">{(id) => <Select id={id} value={level} onChange={(e) => setLevel(e.target.value as ActivityLevel)}>{LEVELS.map((l) => <option key={l} value={l}>{LEVEL_LABEL[l]}</option>)}</Select>}</Field>
        <div className="space-y-2">{activity.skills.map((s) => (
          <div key={s} className="flex items-center gap-3 text-[13px]"><span className="w-32 shrink-0">{s}</span>
            <div className="flex flex-1 gap-1">{[1, 2, 3, 4].map((v) => <button key={v} type="button" onClick={() => setScores({ ...scores, [s]: v })} className={cn('flex-1 rounded-md border py-1 text-xs', scores[s] === v ? 'border-brand bg-brand text-brand-foreground' : 'border-border-strong hover:bg-muted')} title={LBL[v]}>{v}</button>)}</div>
            <span className="w-20 text-xs text-muted-foreground">{LBL[scores[s]]}</span></div>))}</div>
        <Field label="Note for the family">{(id) => <Input id={id} value={note} onChange={(e) => setNote(e.target.value)} placeholder="What is going well and what to work on" />}</Field>
        <Field label="Talent note (optional)" hint="Shown highlighted to parents, e.g. recommend district trials">{(id) => <Input id={id} value={talent} onChange={(e) => setTalent(e.target.value)} />}</Field>
      </div>
    </Dialog>
  )
}

function NewActivity({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient()
  const toast = useToast()
  const staff = useStaff()
  const [b, setB] = useState({ name: '', category: 'CLUB' as ActivityCategory, coachId: '', days: [3], time: '15:00–16:00', venue: '', capacity: 25, fee: 0, grades: 'G1–G12', description: '', skills: 'Skill, Effort, Teamwork, Progress' })
  const m = useMutation({ mutationFn: () => api.post('/activities', { ...b, skills: b.skills.split(',').map((x) => x.trim()).filter(Boolean) }), onSuccess: () => { toast('Activity created — families can now join', 'success'); void qc.invalidateQueries({ queryKey: ['activities'] }); onClose() }, onError: (e) => toast(errorMessage(e), 'error') })
  return (
    <Dialog open wide onClose={onClose} title="New activity" footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button disabled={!b.name.trim() || !b.coachId} loading={m.isPending} onClick={() => m.mutate()}>Create</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Name *">{(id) => <Input id={id} value={b.name} onChange={(e) => setB({ ...b, name: e.target.value })} placeholder="e.g. Cricket" />}</Field>
        <Field label="Category">{(id) => <Select id={id} value={b.category} onChange={(e) => setB({ ...b, category: e.target.value as ActivityCategory })}>{Object.entries(CAT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>}</Field>
        <Field label="Coach *">{(id) => <Select id={id} value={b.coachId} onChange={(e) => setB({ ...b, coachId: e.target.value })}><option value="">Choose…</option>{staff.data?.map((s) => <option key={s.id} value={s.id}>{s.name} · {s.department}</option>)}</Select>}</Field>
        <Field label="Grades">{(id) => <Input id={id} value={b.grades} onChange={(e) => setB({ ...b, grades: e.target.value })} />}</Field>
        <div className="sm:col-span-2"><p className="mb-1.5 text-xs font-medium text-foreground/80">Days</p><div className="flex gap-1">{[1, 2, 3, 4, 5, 6].map((d) => <button key={d} type="button" onClick={() => setB({ ...b, days: b.days.includes(d) ? b.days.filter((x) => x !== d) : [...b.days, d].sort() })} className={cn('rounded-md border px-3 py-1 text-xs', b.days.includes(d) ? 'border-brand bg-brand-soft text-brand' : 'border-border-strong')}>{DAYS[d]}</button>)}</div></div>
        <Field label="Time">{(id) => <Input id={id} value={b.time} onChange={(e) => setB({ ...b, time: e.target.value })} />}</Field>
        <Field label="Venue">{(id) => <Input id={id} value={b.venue} onChange={(e) => setB({ ...b, venue: e.target.value })} />}</Field>
        <Field label="Seats">{(id) => <Input id={id} type="number" min={1} value={b.capacity} onChange={(e) => setB({ ...b, capacity: Number(e.target.value) })} />}</Field>
        <Field label="Fee per term (0 for free)">{(id) => <Input id={id} type="number" min={0} value={b.fee} onChange={(e) => setB({ ...b, fee: Number(e.target.value) })} />}</Field>
        <Field label="Skills coaches rate (comma-separated)" className="sm:col-span-2">{(id) => <Input id={id} value={b.skills} onChange={(e) => setB({ ...b, skills: e.target.value })} />}</Field>
        <Field label="Description" className="sm:col-span-2">{(id) => <Input id={id} value={b.description} onChange={(e) => setB({ ...b, description: e.target.value })} />}</Field>
      </div>
    </Dialog>
  )
}

function Competitions({ rows, activities }: { rows: CompRow[]; activities: Row[] }) {
  const f = useFormat()
  const { user, tenant } = useMe()
  const [adding, setAdding] = useState(false)
  const [results, setResults] = useState<CompRow | null>(null)
  const staff = user.role === 'INST_ADMIN' || user.role === 'FACULTY'
  const { kids } = useKids()
  const kidIds = new Set(kids.map((k) => k.id))
  const certificate = (c: CompRow, r: CompRow['results'][number]) => {
    const w = window.open('', '_blank'); if (!w) return
    const esc = (s: string) => s.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!)
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Certificate</title><style>@page{size:A4 landscape;margin:0}body{margin:0;font-family:Georgia,serif;display:flex;align-items:center;justify-content:center;height:100vh}.c{width:257mm;height:180mm;border:10px double ${tenant?.brandColor ?? '#16a34a'};text-align:center;padding:16mm;box-sizing:border-box}h1{font-size:40px;margin:6px 0;color:${tenant?.brandColor ?? '#16a34a'}}h2{font-size:30px;margin:14px 0}p{font-size:17px;margin:6px}.s{display:flex;justify-content:space-around;margin-top:34px;font-size:14px}</style></head><body><div class="c">${tenant?.logo ? `<img src="${tenant.logo}" style="height:64px" alt="">` : ''}<p>${esc(tenant?.name ?? '')}</p><h1>Certificate of ${r.position ? 'Achievement' : 'Participation'}</h1><p>This is presented to</p><h2>${esc(r.name)}</h2><p>${esc(r.section)}</p><p>for ${r.position ? `winning <b>${esc(r.award)}</b> in` : 'taking part in'} <b>${esc(c.name)}</b></p><p>${esc(COMP_LEVEL[c.level])} level · ${esc(new Date(c.date).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' }))}</p><div class="s"><span>Coach</span><span>Principal</span></div></div><script>onload=()=>print()</script></body></html>`)
    w.document.close()
  }
  return (
    <>
      {staff && <div className="mb-3 flex justify-end"><Button onClick={() => setAdding(true)}><Plus />Add competition</Button></div>}
      <div className="grid gap-4 xl:grid-cols-2">{rows.map((c, ci) => {
        const podium = ([2, 1, 3] as const).map((p) => ({ p, r: c.results.find((r) => r.position === p) }))
        const others = c.results.filter((r) => !r.position)
        return (
          <Card key={c.id} className="anim-rise lift group overflow-hidden" style={stagger(ci)}>
            <div className="flex items-start gap-3 p-4">
              <div className="grid w-14 shrink-0 place-items-center rounded-2xl bg-brand-soft py-2 text-center">
                <span className="text-[10px] font-medium uppercase text-brand">{f.date(c.date, { month: 'short' })}</span>
                <span className="text-xl font-semibold leading-none">{f.date(c.date, { day: 'numeric' })}</span>
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className={cn('rounded-full px-2 py-0.5 text-[11px] font-semibold', COMP_TONE[c.level])}>{COMP_LEVEL[c.level]}</span>
                  {c.activity && <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">{c.activity}</span>}
                </div>
                <p className="mt-1 font-semibold">{c.name}</p>
                <p className="flex items-center gap-1 text-xs text-muted-foreground"><MapPin className="size-3" />{c.venue || 'Venue to be announced'}</p>
              </div>
              <span className="text-3xl transition-transform duration-300 group-hover:-translate-y-1 group-hover:rotate-12">🏆</span>
              {staff && <Button size="sm" variant="outline" onClick={() => setResults(c)}><Award />Results</Button>}
            </div>
            {c.results.some((r) => r.position) ? (
              <div className="grid grid-cols-3 items-end gap-2 bg-gradient-to-b from-transparent to-muted/40 px-4 pb-4">
                {podium.map(({ p, r }, k) => (
                  <div key={p} className="anim-rise" style={stagger(ci + k + 1)}>
                    {r ? (
                      <div className={cn('relative flex flex-col items-center rounded-2xl bg-gradient-to-b p-3 text-center ring-1', MEDAL[p].cls, kidIds.has(r.learnerId) && 'ring-2 ring-brand')}>
                        <span className="absolute -top-3 text-2xl drop-shadow-sm">{MEDAL[p].emoji}</span>
                        <LearnerFace name={r.name} className="mt-2 size-11 ring-2 ring-white" />
                        <p className="mt-1.5 line-clamp-1 text-[13px] font-semibold">{r.name}</p>
                        <p className="text-[11px] text-muted-foreground">{r.section} · {MEDAL[p].label}</p>
                        {kidIds.has(r.learnerId) && <span className="mt-1 rounded-full bg-brand px-2 py-0.5 text-[10px] font-semibold text-white">{user.role === 'STUDENT' ? 'You' : 'Your child'}</span>}
                        <button aria-label={`Certificate for ${r.name}`} onClick={() => certificate(c, r)} className="mt-2 flex items-center gap-1 rounded-full bg-white/80 px-2.5 py-1 text-[11px] font-medium text-muted-foreground transition-colors hover:text-brand"><Printer className="size-3" />Certificate</button>
                      </div>
                    ) : <div className="rounded-2xl border border-dashed border-border p-3 text-center text-[11px] text-muted-foreground">No {MEDAL[p].label.toLowerCase()}</div>}
                    <div className={cn('mx-2 mt-1.5 grid place-items-center rounded-lg text-[10px] font-bold text-white/90', MEDAL[p].h)}>{p === 1 ? '1st' : ''}</div>
                  </div>
                ))}
              </div>
            ) : <p className="px-4 pb-4 text-xs text-muted-foreground">Results will appear here after the event.</p>}
            {others.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 border-t border-border/70 px-4 py-3">
                <span className="me-1 flex items-center gap-1 text-[11px] text-muted-foreground"><Sparkles className="size-3" />Took part</span>
                {others.map((r) => <button key={r.learnerId} onClick={() => certificate(c, r)} title="Print participation certificate" className="rounded-full bg-muted px-2 py-0.5 text-[11px] hover:bg-brand-soft hover:text-brand">{r.name}</button>)}
              </div>
            )}
          </Card>
        )
      })}
        {!rows.length && <Card className="xl:col-span-2"><EmptyState icon={<Trophy />} title="No competitions yet" /></Card>}
      </div>
      {adding && <AddCompetition activities={activities} onClose={() => setAdding(false)} />}
      {results && <ResultsDialog c={results} onClose={() => setResults(null)} />}
    </>
  )
}

function AddCompetition({ activities, onClose }: { activities: Row[]; onClose: () => void }) {
  const qc = useQueryClient()
  const toast = useToast()
  const { user } = useMe()
  const mine = activities.filter((a) => user.role === 'INST_ADMIN' || a.coach)
  const [b, setB] = useState({ name: '', activityId: mine[0]?.id ?? '', level: 'INTER_SCHOOL' as Competition['level'], date: isoDate(new Date()), venue: '' })
  const m = useMutation({ mutationFn: () => api.post('/competitions', b), onSuccess: () => { toast('Competition added', 'success'); void qc.invalidateQueries({ queryKey: ['competitions'] }); onClose() }, onError: (e) => toast(errorMessage(e), 'error') })
  return (
    <Dialog open onClose={onClose} title="Add competition" footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button disabled={!b.name.trim()} loading={m.isPending} onClick={() => m.mutate()}>Add</Button></>}>
      <div className="grid gap-3">
        <Field label="Name">{(id) => <Input id={id} value={b.name} onChange={(e) => setB({ ...b, name: e.target.value })} placeholder="e.g. CBSE cluster football (U-14)" />}</Field>
        <Field label="Activity">{(id) => <Select id={id} value={b.activityId} onChange={(e) => setB({ ...b, activityId: e.target.value })}>{mine.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</Select>}</Field>
        <div className="grid grid-cols-2 gap-3"><Field label="Level">{(id) => <Select id={id} value={b.level} onChange={(e) => setB({ ...b, level: e.target.value as Competition['level'] })}>{Object.entries(COMP_LEVEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>}</Field><Field label="Date">{(id) => <Input id={id} type="date" value={b.date} onChange={(e) => setB({ ...b, date: e.target.value })} />}</Field></div>
        <Field label="Venue">{(id) => <Input id={id} value={b.venue} onChange={(e) => setB({ ...b, venue: e.target.value })} />}</Field>
      </div>
    </Dialog>
  )
}

function ResultsDialog({ c, onClose }: { c: CompRow; onClose: () => void }) {
  const qc = useQueryClient()
  const toast = useToast()
  const detail = useQuery({ queryKey: ['activity', c.activityId], queryFn: () => api.get<Detail>(`/activities/${c.activityId}`), enabled: !!c.activityId })
  const [rows, setRows] = useState(c.results.map((r) => ({ learnerId: r.learnerId, position: r.position, award: r.award })))
  const roster = detail.data?.roster.filter((r) => r.status === 'ENROLLED') ?? []
  const m = useMutation({ mutationFn: () => api.put(`/competitions/${c.id}/results`, { results: rows }), onSuccess: () => { toast('Results saved — podium finishes earn house points', 'success'); void qc.invalidateQueries({ queryKey: ['competitions'] }); onClose() }, onError: (e) => toast(errorMessage(e), 'error') })
  const toggle = (id: string) => setRows((x) => (x.some((r) => r.learnerId === id) ? x.filter((r) => r.learnerId !== id) : [...x, { learnerId: id, position: null, award: 'Participation' }]))
  const setPos = (id: string, p: string) => setRows((x) => x.map((r) => (r.learnerId === id ? { ...r, position: (p ? Number(p) : null) as 1 | 2 | 3 | null, award: p === '1' ? 'Gold' : p === '2' ? 'Silver' : p === '3' ? 'Bronze' : 'Participation' } : r)))
  return (
    <Dialog open wide onClose={onClose} title={`Results · ${c.name}`} description="Tick who took part and set positions" footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button loading={m.isPending} onClick={() => m.mutate()}>Save results</Button></>}>
      {!detail.data ? <Skeleton className="h-64" /> : (
        <ul className="grid max-h-[26rem] gap-1.5 overflow-y-auto sm:grid-cols-2">{roster.map((r) => { const row = rows.find((x) => x.learnerId === r.learnerId); return (
          <li key={r.learnerId} className={cn('flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-[13px]', row ? 'border-brand/40 bg-brand-soft/40' : 'border-border')}>
            <input type="checkbox" checked={!!row} onChange={() => toggle(r.learnerId)} className="size-4 accent-[var(--brand)]" aria-label={`${r.name} took part`} />
            <span className="min-w-0 flex-1 truncate">{r.name} <span className="text-xs text-muted-foreground">{r.section}</span></span>
            {row && <select aria-label={`Position for ${r.name}`} value={row.position ?? ''} onChange={(e) => setPos(r.learnerId, e.target.value)} className="rounded border border-border-strong bg-card px-1 py-0.5 text-xs"><option value="">Took part</option><option value="1">1st</option><option value="2">2nd</option><option value="3">3rd</option></select>}
          </li>) })}</ul>
      )}
    </Dialog>
  )
}
