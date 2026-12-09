// Workflow automation: "when this happens → do that" rules over admissions, fees, attendance, HR and library.
// Messages are simulated in the demo; runs are logged and can be previewed (dry run) before going live.
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowDown, FlaskConical, Pencil, Play, Plus, Trash2, X } from 'lucide-react'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/queries'
import { useFormat } from '@/lib/session'
import { cn } from '@/lib/utils'
import { ACTIONS, TRIGGERS, VARIABLES, type ActionKind, type AutoAction, type AutomationRule, type AutomationRun, type MsgChannel, type Trigger } from '@/lib/growthTypes'
import { Button, Card, Dialog, EmptyState, Field, Input, PageHeader, Select, Skeleton, useToast } from '@/components/ui'
import { CountUp, stagger } from '@/components/motion'

type Rule = AutomationRule & { waiting: number | null; canManage: boolean }
type Recipe = { key: string; name: string; trigger: Trigger; param?: number; actions: AutoAction[]; why: string }
type Data = { allowedTriggers: Trigger[]; hidden: number; rules: Rule[]; runs: AutomationRun[]; recipes: Recipe[]; stats: { active: number; runsThisWeek: number; actionsDone: number } }
const MSG: Record<MsgChannel, string> = { WHATSAPP: '💬 WhatsApp', SMS: '📱 SMS', EMAIL: '✉️ Email', APP: '🔔 App' }
const AREA_TONE: Record<string, string> = { Admissions: 'bg-brand-soft text-brand', Fees: 'bg-success/12 text-success', Attendance: 'bg-danger/10 text-danger', HR: 'bg-info/12 text-info', Engagement: 'bg-warning/15 text-warning', Library: 'bg-lilac text-brand' }
const describe = (a: AutoAction) => `${ACTIONS[a.kind].emoji} ${ACTIONS[a.kind].label}${a.channel && ACTIONS[a.kind].needsMessage ? ` · ${MSG[a.channel]}` : ''}${a.days ? ` in ${a.days} days` : ''}${a.amount ? ` · ${a.amount}` : ''}`

export default function AutomationPage() {
  const q = useQuery({ queryKey: ['automation'], queryFn: () => api.get<Data>('/automation') })
  const [editing, setEditing] = useState<Rule | 'new' | null>(null)
  const [result, setResult] = useState<AutomationRun | null>(null)
  const d = q.data
  return (
    <>
      <PageHeader title="Automation" crumbs={[{ label: 'Admissions' }, { label: 'Automation' }]} description="Let routine follow-ups run themselves — when something happens, the school responds automatically"
        actions={d?.allowedTriggers.length ? <Button onClick={() => setEditing("new")}><Plus />New automation</Button> : undefined} />
      {!d ? <Skeleton className="h-96" /> : (
        <>
          <div className="anim-rise relative mb-5 overflow-hidden rounded-3xl bg-gradient-to-br from-brand via-indigo-500 to-cyan-400 p-5 text-white shadow-sm">
            <svg aria-hidden viewBox="0 0 100 100" className="pointer-events-none absolute -end-4 -top-6 size-48 opacity-15"><path d="M58 4 22 56h24l-6 40 38-54H54z" fill="white" /></svg>
            <p className="text-sm text-white/85">⚡ Working for you</p>
            <div className="relative mt-2 grid grid-cols-3 gap-3 sm:max-w-xl">
              {[['Active automations', d.stats.active], ['Runs this week', d.stats.runsThisWeek], ['Actions done', d.stats.actionsDone]].map(([l, v]) => <div key={l as string}><p className="text-3xl font-semibold tabular-nums"><CountUp value={v as number} /></p><p className="text-xs text-white/85">{l}</p></div>)}
            </div>
            <p className="relative mt-3 text-sm text-white/85">≈ {Math.round(d.stats.actionsDone * 2 / 60)} hours of manual calls and messages saved. Messages are simulated in this demo.</p>
          </div>
          <div className="grid gap-4 xl:grid-cols-3">
            <div className="space-y-3 xl:col-span-2">
              <p className="text-sm font-semibold">Your automations</p>
              {d.hidden > 0 && <p className="rounded-xl bg-muted/50 px-3 py-2 text-[12px] text-muted-foreground">🔒 {d.hidden} more automation{d.hidden > 1 ? "s" : ""} cover areas your role can’t see.</p>}
              {!d.rules.length ? <Card><EmptyState title="No automations yet" description="Start from a recipe or build your own." /></Card> : d.rules.map((r, i) => <RuleCard key={r.id} r={r} i={i} onEdit={() => setEditing(r)} onResult={setResult} />)}
              <p className="pt-2 text-sm font-semibold">Recipes — turn on in one click</p>
              <div className="grid gap-3 sm:grid-cols-2">{d.recipes.map((x, i) => <RecipeCard key={x.key} x={x} i={i} />)}</div>
              {!d.recipes.length && <p className="text-[13px] text-muted-foreground">You’re using every recipe 🎉</p>}
            </div>
            <Card className="h-fit p-4">
              <p className="mb-2 font-semibold">Activity log</p>
              {!d.runs.length ? <p className="text-[13px] text-muted-foreground">Runs appear here. Use <b>Run now</b> on an automation to see it work.</p> : (
                <ol className="relative space-y-3 border-s border-border ps-4">{d.runs.slice(0, 12).map((r) => <RunItem key={r.id} r={r} onOpen={() => setResult(r)} />)}</ol>
              )}
            </Card>
          </div>
          {editing && <RuleEditor rule={editing === "new" ? null : editing} allowed={d.allowedTriggers} onClose={() => setEditing(null)} />}
          <RunDialog run={result} onClose={() => setResult(null)} />
        </>
      )}
    </>
  )
}

function RunItem({ r, onOpen }: { r: AutomationRun; onOpen: () => void }) {
  const f = useFormat()
  return (
    <li className="relative">
      <span className="absolute -start-[21px] top-1 size-2.5 rounded-full bg-brand ring-4 ring-card" />
      <button onClick={onOpen} className="cursor-pointer text-start"><p className="text-[13px] font-medium hover:text-brand">{r.ruleName}</p></button>
      <p className="text-[11px] text-muted-foreground">{f.date(r.at.slice(0, 10), { day: 'numeric', month: 'short' })} {r.at.slice(11, 16)} · {r.matched} matched · {r.actions} actions</p>
    </li>
  )
}

function RuleCard({ r, i, onEdit, onResult }: { r: Rule; i: number; onEdit: () => void; onResult: (x: AutomationRun) => void }) {
  const f = useFormat()
  const qc = useQueryClient()
  const toast = useToast()
  const t = TRIGGERS[r.trigger]
  const done = () => void qc.invalidateQueries({ queryKey: ['automation'] })
  const toggle = useMutation({ mutationFn: () => api.put(`/automation/rules/${r.id}`, { enabled: !r.enabled }), onSuccess: () => { toast(r.enabled ? 'Automation paused' : 'Automation on'); done() }, onError: (e) => toast(errorMessage(e), 'error') })
  const run = useMutation({ mutationFn: (dryRun: boolean) => api.post<AutomationRun>(`/automation/rules/${r.id}/run`, { dryRun }), onSuccess: (x) => { onResult(x); done(); void qc.invalidateQueries() }, onError: (e) => toast(errorMessage(e), 'error') })
  const del = useMutation({ mutationFn: () => api.del(`/automation/rules/${r.id}`), onSuccess: () => { toast('Automation deleted'); done() }, onError: (e) => toast(errorMessage(e), 'error') })
  return (
    <Card className={cn('anim-rise p-4 transition', !r.enabled && 'opacity-70')} style={stagger(i)}>
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2"><p className="font-semibold">{r.name}</p><span className={cn('rounded-full px-2 py-0.5 text-[10px] font-semibold', AREA_TONE[t.area])}>{t.area}</span></div>
          <p className="text-[11px] text-muted-foreground">{r.runs} runs · {r.actionsDone} actions{r.lastRun ? ` · last ${f.date(r.lastRun.slice(0, 10), { day: 'numeric', month: 'short' })}` : ''}</p>
        </div>
        {!r.canManage ? <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">🔒 View only</span> : <button role="switch" aria-checked={r.enabled} aria-label={r.enabled ? 'Pause automation' : 'Turn on automation'} onClick={() => toggle.mutate()} className={cn('relative h-6 w-11 shrink-0 cursor-pointer rounded-full transition', r.enabled ? 'bg-success' : 'bg-muted-foreground/30')}><span className={cn('absolute top-0.5 size-5 rounded-full bg-white shadow transition-all', r.enabled ? 'start-[22px]' : 'start-0.5')} /></button>}
      </div>
      <div className="mt-3 flex flex-col items-stretch gap-1 sm:flex-row sm:items-center">
        <div className="rounded-xl border border-brand/30 bg-brand-soft/60 px-3 py-2 text-[13px]"><p className="text-[10px] font-semibold uppercase tracking-wide text-brand">When</p>{t.emoji} {t.label}{r.param !== undefined && t.param ? ` (${r.param} ${t.param.unit})` : ''}<p className="text-[10px] text-muted-foreground">⏱ {t.when}</p></div>
        <ArrowDown className="mx-auto size-4 text-muted-foreground sm:-rotate-90 rtl:sm:rotate-90" />
        <div className="flex-1 rounded-xl border border-border bg-muted/30 px-3 py-2 text-[13px]"><p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Then</p><ul className="space-y-0.5">{r.actions.map((a, j) => <li key={j}>{describe(a)}</li>)}</ul></div>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {r.waiting !== null && <span className={cn('rounded-full px-2 py-0.5 text-[11px] font-medium', r.waiting ? 'bg-warning/15 text-warning' : 'bg-success/12 text-success')}>{r.waiting ? `${r.waiting} waiting right now` : 'Nothing waiting ✓'}</span>}
        <div className="ms-auto flex gap-1.5">
          {r.canManage && <><Button size="sm" variant="ghost" aria-label="Delete" loading={del.isPending} onClick={() => { if (confirm(`Delete “${r.name}”?`)) del.mutate() }}><Trash2 /></Button>
          <Button size="sm" variant="ghost" onClick={onEdit}><Pencil />Edit</Button></>}
          <Button size="sm" variant="outline" loading={run.isPending && run.variables} onClick={() => run.mutate(true)}><FlaskConical />Test</Button>
          {r.canManage && <Button size="sm" disabled={!r.enabled} loading={run.isPending && !run.variables} onClick={() => run.mutate(false)}><Play />Run now</Button>}
        </div>
      </div>
    </Card>
  )
}

function RecipeCard({ x, i }: { x: Recipe; i: number }) {
  const qc = useQueryClient()
  const toast = useToast()
  const t = TRIGGERS[x.trigger]
  const add = useMutation({ mutationFn: () => api.post('/automation/rules', { recipe: x.key }), onSuccess: () => { toast(`“${x.name}” is on`); void qc.invalidateQueries({ queryKey: ['automation'] }) }, onError: (e) => toast(errorMessage(e), 'error') })
  return (
    <Card className="anim-rise lift flex flex-col p-3.5" style={stagger(i)}>
      <div className="flex items-start gap-2.5">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-muted/70 text-lg">{t.emoji}</span>
        <div className="min-w-0"><p className="text-sm font-semibold leading-snug">{x.name}</p><p className="text-[11px] text-muted-foreground">{x.why}</p></div>
      </div>
      <p className="mt-2 line-clamp-2 text-[11px] text-muted-foreground">{x.actions.map((a) => ACTIONS[a.kind].emoji + ' ' + ACTIONS[a.kind].label).join(' → ')}</p>
      <Button size="sm" variant="outline" className="mt-auto self-start" loading={add.isPending} onClick={() => add.mutate()}><Plus />Turn on</Button>
    </Card>
  )
}

function RunDialog({ run, onClose }: { run: AutomationRun | null; onClose: () => void }) {
  if (!run) return null
  return (
    <Dialog open onClose={onClose} title={run.dryRun ? `Test run — ${run.ruleName}` : `Ran — ${run.ruleName}`} description={run.dryRun ? 'Nothing was changed or sent. This is what would happen now.' : 'Done. Messages are simulated in this demo.'}>
      <div className="mb-3 grid grid-cols-2 gap-2">
        <div className="rounded-2xl bg-brand-soft p-3 text-center"><p className="text-2xl font-semibold tabular-nums text-brand">{run.matched}</p><p className="text-xs text-muted-foreground">{run.dryRun ? 'would match' : 'matched'}</p></div>
        <div className="rounded-2xl bg-success/10 p-3 text-center"><p className="text-2xl font-semibold tabular-nums text-success">{run.actions}</p><p className="text-xs text-muted-foreground">{run.dryRun ? 'actions planned' : 'actions done'}</p></div>
      </div>
      {run.preview && <><p className="mb-1 text-xs font-semibold text-muted-foreground">Sample message</p><div className="mb-3 rounded-2xl rounded-tl-sm bg-success/10 p-3 text-[13px]">{run.preview}</div></>}
      {!run.lines.length ? <p className="text-[13px] text-muted-foreground">Nothing matches right now — the automation will act as soon as something does.</p> : (
        <ul className="max-h-64 space-y-1 overflow-y-auto rounded-xl border border-border p-2 text-[12px]">{run.lines.map((l, i) => <li key={i} className="rounded-md px-1.5 py-1 odd:bg-muted/40">{l}</li>)}</ul>
      )}
      {run.matched * 2 > run.lines.length && run.lines.length >= 40 && <p className="mt-1 text-[11px] text-muted-foreground">Showing the first 40.</p>}
    </Dialog>
  )
}

const TRIGGER_GROUPS = [...new Set(Object.values(TRIGGERS).map((t) => t.area))]
function RuleEditor({ rule, allowed: triggers, onClose }: { rule: Rule | null; allowed: Trigger[]; onClose: () => void }) {
  const qc = useQueryClient()
  const toast = useToast()
  const [name, setName] = useState(rule?.name ?? '')
  const [trigger, setTrigger] = useState<Trigger>(rule?.trigger ?? triggers[0])
  const [param, setParam] = useState(String(rule?.param ?? TRIGGERS[rule?.trigger ?? triggers[0]].param?.default ?? ""))
  const [actions, setActions] = useState<AutoAction[]>(rule?.actions ?? [{ kind: 'NOTIFY_GUARDIAN', channel: 'WHATSAPP', message: '' }])
  const [test, setTest] = useState<AutomationRun | null>(null)
  const t = TRIGGERS[trigger]
  const allowed = (Object.keys(ACTIONS) as ActionKind[]).filter((k) => !ACTIONS[k].triggers || ACTIONS[k].triggers!.includes(trigger))
  const body = { name, trigger, param: t.param ? Number(param) : undefined, actions }
  const save = useMutation({ mutationFn: () => (rule ? api.put(`/automation/rules/${rule.id}`, body) : api.post('/automation/rules', body)), onSuccess: () => { toast(rule ? 'Automation updated' : 'Automation is on'); void qc.invalidateQueries({ queryKey: ['automation'] }); onClose() }, onError: (e) => toast(errorMessage(e), 'error') })
  const preview = useMutation({ mutationFn: () => api.post<AutomationRun>('/automation/preview', body), onSuccess: setTest, onError: (e) => toast(errorMessage(e), 'error') })
  const pickTrigger = (x: Trigger) => { setTrigger(x); setParam(String(TRIGGERS[x].param?.default ?? '')); setActions(actions.filter((a) => !ACTIONS[a.kind].triggers || ACTIONS[a.kind].triggers!.includes(x))); setTest(null) }
  const setAct = (i: number, p: Partial<AutoAction>) => { setActions(actions.map((a, j) => (j === i ? { ...a, ...p } : a))); setTest(null) }
  return (
    <Dialog open onClose={onClose} wide title={rule ? 'Edit automation' : 'New automation'} description="Choose what starts it, then what should happen"
      footer={<><Button variant="outline" loading={preview.isPending} onClick={() => preview.mutate()}><FlaskConical />Test first</Button><Button loading={save.isPending} onClick={() => save.mutate()}>{rule ? 'Save' : 'Turn on'}</Button></>}>
      <Field label="Name">{(id) => <Input id={id} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Welcome new enquiries" />}</Field>
      <p className="mt-4 mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-brand">① When</p>
      <div className="space-y-2">{TRIGGER_GROUPS.filter((g) => triggers.some((k) => TRIGGERS[k].area === g)).map((g) => (
        <div key={g} className="flex flex-wrap items-center gap-1.5">
          <span className="w-24 text-[11px] text-muted-foreground">{g}</span>
          {triggers.filter((k) => TRIGGERS[k].area === g).map((k) => <button key={k} type="button" onClick={() => pickTrigger(k)} className={cn('cursor-pointer rounded-full border px-2.5 py-1 text-xs transition', trigger === k ? 'border-brand bg-brand text-white' : 'border-border hover:bg-muted')}>{TRIGGERS[k].emoji} {TRIGGERS[k].label}</button>)}
        </div>
      ))}</div>
      {t.param && <div className="mt-2 flex items-center gap-2 text-[13px]"><span>{t.param.label}</span><Input aria-label={t.param.label} type="number" min={0} className="w-20" value={param} onChange={(e) => setParam(e.target.value)} /><span>{t.param.unit}</span><span className="ms-2 text-[11px] text-muted-foreground">⏱ checks {t.when.toLowerCase()}</span></div>}
      <p className="mt-5 mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-brand">② Then</p>
      <ol className="space-y-2">{actions.map((a, i) => {
        const info = ACTIONS[a.kind]
        return (
          <li key={i} className="rounded-2xl border border-border p-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="grid size-6 place-items-center rounded-full bg-brand text-[11px] font-bold text-white">{i + 1}</span>
              <Select aria-label="Action" className="w-auto flex-1" value={a.kind} onChange={(e) => { const k = e.target.value as ActionKind; setAct(i, { kind: k, channel: ACTIONS[k].needsMessage ? a.channel ?? 'APP' : undefined, days: ACTIONS[k].days ? a.days ?? 2 : undefined, amount: ACTIONS[k].amount ? a.amount ?? 100 : undefined }) }}>{allowed.map((k) => <option key={k} value={k}>{ACTIONS[k].emoji} {ACTIONS[k].label}</option>)}</Select>
              {info.needsMessage && <Select aria-label="Channel" className="w-32" value={a.channel ?? 'APP'} onChange={(e) => setAct(i, { channel: e.target.value as MsgChannel })}>{(Object.keys(MSG) as MsgChannel[]).map((c) => <option key={c} value={c}>{MSG[c]}</option>)}</Select>}
              {info.days && <span className="flex items-center gap-1 text-[13px]">in <Input aria-label="Days" type="number" min={1} className="w-16" value={a.days ?? 2} onChange={(e) => setAct(i, { days: Number(e.target.value) })} /> days</span>}
              {info.amount && <span className="flex items-center gap-1 text-[13px]">amount <Input aria-label="Amount" type="number" min={1} className="w-24" value={a.amount ?? 100} onChange={(e) => setAct(i, { amount: Number(e.target.value) })} /></span>}
              {actions.length > 1 && <Button size="icon" variant="ghost" aria-label="Remove action" onClick={() => setActions(actions.filter((_, j) => j !== i))}><X /></Button>}
            </div>
            {info.needsMessage && <>
              <textarea aria-label="Message" rows={2} value={a.message ?? ''} onChange={(e) => setAct(i, { message: e.target.value })} placeholder="Write the message…" className="mt-2 w-full rounded-md border border-border-strong bg-card p-2 text-[13px]" />
              <div className="flex flex-wrap gap-1">{VARIABLES.map((v) => <button key={v} type="button" onClick={() => setAct(i, { message: `${a.message ?? ''}${v}` })} className="cursor-pointer rounded-md bg-muted px-1.5 py-0.5 font-mono text-[10px] hover:bg-brand-soft hover:text-brand">{v}</button>)}</div>
            </>}
          </li>
        )
      })}</ol>
      {actions.length < 5 && <Button size="sm" variant="ghost" className="mt-2" onClick={() => setActions([...actions, { kind: allowed.includes('NOTIFY_ADMIN') ? 'NOTIFY_ADMIN' : allowed[0], channel: 'APP', message: '' }])}><Plus />Add another action</Button>}
      {test && (
        <div className="mt-4 rounded-2xl bg-info/8 p-3 text-[13px]">
          <p className="font-semibold text-info">🧪 Test: {test.matched} would match right now · {test.actions} actions</p>
          {test.preview && <p className="mt-1 rounded-xl bg-card p-2">{test.preview}</p>}
          <ul className="mt-1 space-y-0.5 text-[12px] text-muted-foreground">{test.lines.slice(0, 5).map((l, i) => <li key={i}>{l}</li>)}</ul>
        </div>
      )}
    </Dialog>
  )
}
