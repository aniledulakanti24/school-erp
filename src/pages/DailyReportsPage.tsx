import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, Cookie, Droplets, Eye, MessageCircle, Minus, Moon, Plus, Save, Send, Sparkles, Utensils } from 'lucide-react'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/queries'
import { useFormat, useMe } from '@/lib/session'
import { cn, todayIso } from '@/lib/utils'
import type { Ate, DailyLog, Mood } from '@/types'
import { KidPicker, useKids } from '@/components/KidPicker'
import { Avatar, Badge, Button, Card, EmptyState, Field, Input, PageHeader, Select, Skeleton, StatCard, useToast } from '@/components/ui'
import { LearnerFace } from '@/components/ChildSwitcher'

type Row = { learnerId: string; name: string; rollNo: number; allergies: string[]; log: DailyLog | null }
type StaffView = { sections: { id: string; name: string }[]; sectionId: string; date: string; preschool: boolean; rows: Row[] }
type Draft = Pick<DailyLog, 'learnerId' | 'meals' | 'napMins' | 'toilet' | 'mood' | 'highlight' | 'note'>
export const MOODS: { id: Mood; emoji: string; label: string }[] = [{ id: 'HAPPY', emoji: '😊', label: 'Happy' }, { id: 'CALM', emoji: '🙂', label: 'Calm' }, { id: 'TIRED', emoji: '😴', label: 'Tired' }, { id: 'UPSET', emoji: '😢', label: 'Upset' }]
const ATE: { id: Ate; label: string }[] = [{ id: 'ALL', label: 'All' }, { id: 'MOST', label: 'Most' }, { id: 'SOME', label: 'Some' }, { id: 'NONE', label: 'None' }]

/** Daily report for young children: meals, rest, mood and a highlight — written in a minute, read by parents the same day. */
export default function DailyReportsPage() {
  const { user } = useMe()
  return user.role === 'GUARDIAN' || user.role === 'STUDENT' ? <Family /> : <Staff />
}

function Staff() {
  const qc = useQueryClient()
  const toast = useToast()
  const [sel, setSel] = useState<{ sectionId?: string; date: string }>({ date: todayIso() })
  const q = useQuery({ queryKey: ['daily', sel], queryFn: () => api.get<StaffView>(`/daily?date=${sel.date}${sel.sectionId ? `&sectionId=${sel.sectionId}` : ''}`) })
  const [drafts, setDrafts] = useState<Record<string, Draft>>({})
  const [bulk, setBulk] = useState('')
  useEffect(() => {
    if (!q.data) return
    setDrafts(Object.fromEntries(q.data.rows.map((r) => [r.learnerId, r.log ? { learnerId: r.learnerId, meals: r.log.meals, napMins: r.log.napMins, toilet: r.log.toilet, mood: r.log.mood, highlight: r.log.highlight, note: r.log.note } : { learnerId: r.learnerId, meals: [{ meal: 'SNACK', ate: 'ALL' }, { meal: 'LUNCH', ate: 'ALL' }], napMins: q.data.preschool ? 30 : null, toilet: q.data.preschool ? 1 : 0, mood: 'HAPPY', highlight: '', note: '' }])))
  }, [q.data])
  const save = useMutation({ mutationFn: () => api.put<{ saved: number }>('/daily', { sectionId: q.data!.sectionId, date: q.data!.date, entries: Object.values(drafts) }), onSuccess: (r) => { toast(`${r.saved} reports saved — parents can see them now`); void qc.invalidateQueries({ queryKey: ['daily'] }) }, onError: (e) => toast(errorMessage(e), 'error') })
  if (!q.data) return <Skeleton className="h-96" />
  const v = q.data
  const set = (id: string, patch: Partial<Draft>) => setDrafts((d) => ({ ...d, [id]: { ...d[id], ...patch } }))
  const meal = (id: string, m: 'SNACK' | 'LUNCH', ate: Ate) => setDrafts((d) => ({ ...d, [id]: { ...d[id], meals: [...d[id].meals.filter((x) => x.meal !== m), { meal: m, ate }] } }))
  const done = v.rows.filter((r) => r.log).length
  return (
    <>
      <PageHeader title="Daily reports" crumbs={[{ label: 'Early years' }, { label: 'Daily reports' }]} description="Meals, rest, mood and the best moment of the day — parents see it in the app as soon as you save"
        actions={<Button loading={save.isPending} disabled={!v.rows.length} onClick={() => save.mutate()}><Save />Save & send</Button>} />
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <Field label="Class">{(id) => <Select id={id} value={v.sectionId} onChange={(e) => setSel({ ...sel, sectionId: e.target.value })}>{v.sections.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>}</Field>
        <Field label="Date">{(id) => <Input id={id} type="date" max={todayIso()} value={v.date} onChange={(e) => e.target.value && setSel({ ...sel, date: e.target.value })} />}</Field>
        <Field label="Same highlight for everyone" className="min-w-60 flex-1">{(id) => <div className="flex gap-2"><Input id={id} value={bulk} placeholder="e.g. Planted seeds in the school garden" onChange={(e) => setBulk(e.target.value)} /><Button variant="outline" disabled={!bulk.trim()} onClick={() => setDrafts((d) => Object.fromEntries(Object.entries(d).map(([k, x]) => [k, { ...x, highlight: x.highlight || bulk.trim() }])))}>Fill blanks</Button></div>}</Field>
      </div>
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="Reports sent" value={`${done}/${v.rows.length}`} tone={done === v.rows.length ? 'success' : 'warning'} />
        <StatCard label="Seen by parents" value={v.rows.filter((r) => r.log?.seenAt).length} tone="info" />
        <StatCard label="Parent replies" value={v.rows.filter((r) => r.log?.reply).length} />
        <StatCard label="Children with allergies" value={v.rows.filter((r) => r.allergies.length).length} tone="danger" />
      </div>
      {!v.rows.length ? <EmptyState title="No children in this class" /> : (
        <div className="grid gap-4 lg:grid-cols-2">
          {v.rows.map((r) => { const d = drafts[r.learnerId]; if (!d) return null; const ateOf = (m: string) => d.meals.find((x) => x.meal === m)?.ate ?? 'ALL'; return (
            <Card key={r.learnerId} className="flex flex-col p-5">
              <div className="flex items-start gap-3">
                <LearnerFace name={r.name} className="size-12" />
                <div className="min-w-0 flex-1">
                  <p className="text-xs text-muted-foreground">Roll {r.rollNo}</p>
                  <p className="truncate text-[15px] font-semibold">{r.name}</p>
                  {r.allergies.length > 0 && <div className="mt-1 flex flex-wrap gap-1">{r.allergies.map((a) => <Badge key={a} variant="danger">allergy: {a}</Badge>)}</div>}
                </div>
                {r.log?.seenAt ? <span className="flex shrink-0 items-center gap-1 rounded-full bg-success/10 px-2.5 py-1 text-xs font-medium text-success"><Eye className="size-3.5" />Seen</span>
                  : r.log ? <span className="shrink-0 rounded-full bg-brand-soft px-2.5 py-1 text-xs font-medium text-brand">Sent</span>
                  : <span className="shrink-0 rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground">Not sent</span>}
              </div>
              <div className="mt-4 grid grid-cols-4 gap-1.5" role="radiogroup" aria-label={`${r.name} mood`}>{MOODS.map((m) => (
                <button key={m.id} role="radio" aria-checked={d.mood === m.id} onClick={() => set(r.learnerId, { mood: m.id })}
                  className={cn('flex flex-col items-center gap-0.5 rounded-xl border py-1.5 text-[11px] font-medium transition-colors', d.mood === m.id ? 'border-brand bg-brand-soft text-brand' : 'border-transparent bg-muted/50 text-muted-foreground hover:bg-muted')}>
                  <span className="text-xl leading-none" aria-hidden>{m.emoji}</span>{m.label}
                </button>))}
              </div>
              <div className={cn('mt-3 grid gap-2', v.preschool ? 'sm:grid-cols-2' : 'sm:grid-cols-2')}>
                {(['SNACK', 'LUNCH'] as const).map((m) => (
                  <div key={m} className="rounded-xl bg-muted/50 p-2.5">
                    <p className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-muted-foreground [&_svg]:size-3.5">{m === 'SNACK' ? <Cookie /> : <Utensils />}{m === 'SNACK' ? 'Snack' : 'Lunch'}</p>
                    <div className="grid grid-cols-4 gap-1" role="radiogroup" aria-label={`${r.name} ${m.toLowerCase()}`}>{ATE.map((a) => {
                      const on = ateOf(m) === a.id
                      return <button key={a.id} type="button" role="radio" aria-checked={on} onClick={() => meal(r.learnerId, m, a.id)} className={cn('rounded-lg py-1 text-xs font-medium transition-colors', on ? (a.id === 'NONE' ? 'bg-danger text-white' : a.id === 'SOME' ? 'bg-warning text-white' : 'bg-success text-white') : 'bg-card text-muted-foreground hover:text-foreground')}>{a.label}</button>
                    })}</div>
                  </div>
                ))}
                {v.preschool && (
                  <div className="rounded-xl bg-muted/50 p-2.5">
                    <p className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-muted-foreground"><Moon className="size-3.5" />Nap</p>
                    <div className="grid grid-cols-5 gap-1">{[null, 15, 30, 45, 60].map((n) => <button key={n ?? 0} type="button" aria-pressed={d.napMins === n} onClick={() => set(r.learnerId, { napMins: n })} className={cn('rounded-lg py-1 text-xs font-medium', d.napMins === n ? 'bg-brand text-white' : 'bg-card text-muted-foreground hover:text-foreground')}>{n === null ? 'No' : `${n}m`}</button>)}</div>
                  </div>
                )}
                {v.preschool && (
                  <div className="flex items-center justify-between rounded-xl bg-muted/50 p-2.5">
                    <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground"><Droplets className="size-3.5" />Toilet visits</p>
                    <div className="flex items-center gap-2">
                      <button type="button" aria-label="One less" onClick={() => set(r.learnerId, { toilet: Math.max(0, d.toilet - 1) })} className="flex size-7 items-center justify-center rounded-lg bg-card text-muted-foreground hover:text-foreground"><Minus className="size-3.5" /></button>
                      <span className="w-4 text-center text-sm font-semibold tabular-nums">{d.toilet}</span>
                      <button type="button" aria-label="One more" onClick={() => set(r.learnerId, { toilet: Math.min(9, d.toilet + 1) })} className="flex size-7 items-center justify-center rounded-lg bg-card text-muted-foreground hover:text-foreground"><Plus className="size-3.5" /></button>
                    </div>
                  </div>
                )}
              </div>
              <label className="mt-3 flex items-center gap-2 rounded-xl border border-border px-3 focus-within:border-brand">
                <Sparkles className="size-4 shrink-0 text-coral" />
                <input aria-label={`${r.name} highlight`} placeholder="Best moment of the day" value={d.highlight} onChange={(e) => set(r.learnerId, { highlight: e.target.value })} className="h-10 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground" />
              </label>
              <label className="mt-2 flex items-center gap-2 rounded-xl border border-border px-3 focus-within:border-brand">
                <MessageCircle className="size-4 shrink-0 text-brand" />
                <input aria-label={`${r.name} note to parents`} placeholder="Note to parents (optional)" value={d.note} onChange={(e) => set(r.learnerId, { note: e.target.value })} className="h-10 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground" />
              </label>
              {r.log?.reply && (
                <div className="mt-3 flex items-start justify-end gap-2.5">
                  <div className="max-w-[85%] rounded-2xl rounded-se-sm bg-coral-soft px-3.5 py-2.5 text-sm"><p className="text-xs font-semibold text-coral">Parent replied</p><p className="mt-0.5">{r.log.reply}</p></div>
                </div>
              )}
            </Card>) })}
        </div>
      )}
    </>
  )
}

function Family() {
  const f = useFormat()
  const qc = useQueryClient()
  const toast = useToast()
  const { kids } = useKids()
  const [kid, setKid] = useState('')
  const learnerId = kid || kids[0]?.id
  const q = useQuery({ queryKey: ['daily', 'child', learnerId], queryFn: () => api.get<{ learner: { name: string; section: string }; logs: DailyLog[] }>(`/daily/child?learnerId=${learnerId}`), enabled: !!learnerId })
  const [reply, setReply] = useState<Record<string, string>>({})
  const send = useMutation({ mutationFn: (id: string) => api.post(`/daily/${id}/reply`, { text: reply[id] }), onSuccess: () => { toast('Reply sent to the teacher'); void qc.invalidateQueries({ queryKey: ['daily', 'child'] }) }, onError: (e) => toast(errorMessage(e), 'error') })
  return (
    <>
      <PageHeader title="Daily reports" crumbs={[{ label: 'My children' }, { label: 'Daily reports' }]} description="What your child ate, how they rested and the best moment of their day" />
      <KidPicker kids={kids} value={learnerId ?? ''} onChange={setKid} />
      {!q.data ? <Skeleton className="h-64" /> : !q.data.logs.length ? <EmptyState title="No daily reports yet" description="Teachers of nursery to Grade 3 send one each school day." /> : (
        <ol className="grid gap-4 lg:grid-cols-2">{q.data.logs.map((d) => {
          const mood = MOODS.find((m) => m.id === d.mood)!
          const tiles = [
            ...d.meals.map((m) => ({ key: m.meal, icon: m.meal === 'SNACK' ? <Cookie /> : <Utensils />, label: m.meal === 'SNACK' ? 'Snack' : 'Lunch', value: `Ate ${m.ate.toLowerCase()}`, tone: m.ate === 'NONE' ? 'bg-danger/10 text-danger' : m.ate === 'SOME' ? 'bg-warning/15 text-warning' : 'bg-success/10 text-success' })),
            ...(d.napMins !== null ? [{ key: 'nap', icon: <Moon />, label: 'Rest', value: `${d.napMins} min`, tone: 'bg-brand-soft text-brand' }] : []),
            ...(d.toilet > 0 ? [{ key: 'toilet', icon: <Droplets />, label: 'Toilet', value: `${d.toilet} times`, tone: 'bg-lilac/20 text-lilac' }] : []),
          ]
          return (
          <li key={d.id}><Card className="flex h-full flex-col p-5">
            <div className="flex items-start gap-3">
              <span className="flex size-14 shrink-0 flex-col items-center justify-center rounded-2xl bg-brand-soft text-brand">
                <span className="text-[11px] font-medium uppercase leading-none">{f.date(d.date, { weekday: 'short' })}</span>
                <span className="text-xl font-bold leading-tight">{f.date(d.date, { day: 'numeric' })}</span>
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-xs text-muted-foreground">{f.date(d.date, { weekday: 'long', day: 'numeric', month: 'long' })}</p>
                <p className="mt-0.5 flex items-start gap-1.5 text-[15px] font-semibold leading-snug"><Sparkles className="mt-0.5 size-4 shrink-0 text-coral" />{d.highlight || 'A good day at school.'}</p>
              </div>
              <span className="flex shrink-0 items-center gap-1.5 rounded-full bg-muted px-2.5 py-1 text-xs font-medium"><span className="text-lg leading-none" aria-hidden>{mood.emoji}</span>{mood.label}</span>
            </div>
            {tiles.length > 0 && <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {tiles.map((t) => (
                <div key={t.key} className="flex items-center gap-2 rounded-xl bg-muted/50 p-2.5">
                  <span className={cn('flex size-8 shrink-0 items-center justify-center rounded-lg [&_svg]:size-4', t.tone)}>{t.icon}</span>
                  <span className="min-w-0"><span className="block text-[11px] text-muted-foreground">{t.label}</span><span className="block truncate text-[13px] font-semibold">{t.value}</span></span>
                </div>
              ))}
            </div>}
            {d.note && (
              <div className="mt-4 flex items-start gap-2.5">
                <Avatar name={d.by} className="size-8" />
                <div className="min-w-0 flex-1 rounded-2xl rounded-ss-sm bg-brand-soft/60 px-3.5 py-2.5 text-sm"><p className="text-xs font-semibold text-brand">{d.by}</p><p className="mt-0.5">{d.note}</p></div>
              </div>
            )}
            <div className="mt-auto pt-4">
              {d.reply ? <p className="flex items-center gap-1.5 rounded-xl bg-success/10 px-3 py-2 text-sm text-success"><Check className="size-4 shrink-0" />You replied: {d.reply}</p> : (
                <form className="flex items-center gap-2 rounded-full border border-border bg-background p-1 ps-4 focus-within:border-brand" onSubmit={(e) => { e.preventDefault(); if (reply[d.id]?.trim()) send.mutate(d.id) }}>
                  <input aria-label="Reply to teacher" placeholder="Reply to the teacher…" value={reply[d.id] ?? ''} onChange={(e) => setReply({ ...reply, [d.id]: e.target.value })} className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground" />
                  <Button size="icon" className="rounded-full" aria-label="Send reply"><Send /></Button>
                </form>
              )}
            </div>
          </Card></li>) })}</ol>
      )}
    </>
  )
}
