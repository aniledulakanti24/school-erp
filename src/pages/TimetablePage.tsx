import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, CalendarDays, Clock, Layers, RefreshCw, Sparkles } from 'lucide-react'
import { api, qs } from '@/lib/api'
import type { LearnerSummary, ScheduleProposalView, SlotRow } from '@/lib/apiTypes'
import { errorMessage, useAcademics, useStaff } from '@/lib/queries'
import { useFormat, useMe, useSession } from '@/lib/session'
import { cn, isoWeekday } from '@/lib/utils'
import type { Period } from '@/types'
import { Button, Card, Dialog, EmptyState, Field, Input, PageHeader, Select, Skeleton, StatCard, Tabs, useToast } from '@/components/ui'

interface TimetableResponse { slots: SlotRow[]; periods: Period[]; weekDays: number[] }
type Query = { sectionId?: string; staffId?: string }

const COURSE_COLORS = [
  'border-s-2 border-sky-400 bg-sky-50 text-sky-950 dark:border-sky-500 dark:bg-sky-950/40 dark:text-sky-100',
  'border-s-2 border-amber-400 bg-amber-50 text-amber-950 dark:border-amber-500 dark:bg-amber-950/40 dark:text-amber-100',
  'border-s-2 border-emerald-400 bg-emerald-50 text-emerald-950 dark:border-emerald-500 dark:bg-emerald-950/40 dark:text-emerald-100',
  'border-s-2 border-rose-400 bg-rose-50 text-rose-950 dark:border-rose-500 dark:bg-rose-950/40 dark:text-rose-100',
  'border-s-2 border-violet-400 bg-violet-50 text-violet-950 dark:border-violet-500 dark:bg-violet-950/40 dark:text-violet-100',
  'border-s-2 border-teal-400 bg-teal-50 text-teal-950 dark:border-teal-500 dark:bg-teal-950/40 dark:text-teal-100',
  'border-s-2 border-orange-400 bg-orange-50 text-orange-950 dark:border-orange-500 dark:bg-orange-950/40 dark:text-orange-100',
  'border-s-2 border-indigo-400 bg-indigo-50 text-indigo-950 dark:border-indigo-500 dark:bg-indigo-950/40 dark:text-indigo-100',
]
const colorFor = (id: string) => COURSE_COLORS[[...id].reduce((a, c) => a + c.charCodeAt(0), 0) % COURSE_COLORS.length]

export function TimetableGrid({ query, editable }: { query: Query; editable?: boolean }) {
  const f = useFormat()
  const qc = useQueryClient()
  const toast = useToast()
  const { data, isLoading } = useQuery({
    queryKey: ['timetable', query],
    queryFn: () => api.get<TimetableResponse>(`/timetable${qs(query)}`),
    enabled: !!(query.sectionId || query.staffId),
  })
  const [editing, setEditing] = useState<{ day: number; period: number; slot?: SlotRow } | null>(null)
  const [drag, setDrag] = useState<SlotRow | null>(null)
  const [over, setOver] = useState<string | null>(null)
  const canDrag = !!editable && !!query.sectionId
  const conflicts = useQuery({ queryKey: ['timetable-conflicts', query.sectionId], queryFn: () => api.get<{ issues: { slotId: string; kind: string; message: string }[] }>(`/timetable/conflicts?sectionId=${query.sectionId}`), enabled: canDrag })
  // the dragged teacher's whole week, to show where they are free
  const busy = useQuery({ queryKey: ['timetable', { staffId: drag?.staffId }], queryFn: () => api.get<TimetableResponse>(`/timetable${qs({ staffId: drag!.staffId })}`), enabled: !!drag })
  const move = useMutation({
    mutationFn: (v: { slotId: string; day: number; period: number }) => api.post<{ swapped: boolean }>('/timetable/move', v),
    onSuccess: (r) => { toast(r.swapped ? 'Periods swapped' : 'Period moved', 'success'); void qc.invalidateQueries({ queryKey: ['timetable'] }); void qc.invalidateQueries({ queryKey: ['timetable-conflicts'] }) },
    onError: (e) => toast(errorMessage(e), 'error'),
  })
  if (!query.sectionId && !query.staffId) return <EmptyState icon={<CalendarDays />} title="Choose a section or teacher" />
  if (isLoading || !data) return <Skeleton className="h-80" />
  const today = isoWeekday(new Date())
  const bySection = !!query.sectionId
  const issues = conflicts.data?.issues ?? []
  const issueFor = (id?: string) => issues.filter((x) => x.slotId === id)
  const target = (d: number, p: number) => {
    if (!drag || (drag.day === d && drag.period === p)) return null
    const elsewhere = busy.data?.slots.find((s) => s.day === d && s.period === p && s.sectionId !== drag.sectionId)
    return elsewhere ? { ok: false, why: `${drag.staffName} teaches ${elsewhere.sectionName} then` } : { ok: true, why: '' }
  }

  return (
    <>
      {canDrag && (
        <div className="mb-3 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span>Drag a period to another cell to move it; dropping on a filled cell swaps the two.</span>
          {issues.length > 0 ? <span className="ms-auto flex items-center gap-1 rounded-full bg-danger/10 px-2 py-0.5 font-medium text-danger"><AlertTriangle className="size-3.5" />{issues.length} issue{issues.length === 1 ? '' : 's'}: {[...new Set(issues.map((x) => x.message))].slice(0, 2).join(' · ')}</span>
            : conflicts.data && <span className="ms-auto rounded-full bg-success/10 px-2 py-0.5 font-medium text-success">No clashes</span>}
        </div>
      )}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[720px] border-separate border-spacing-1 text-sm">
          <thead>
            <tr>
              <th className="w-24" />
              {data.weekDays.map((d) => (
                <th key={d} className={cn('rounded-md px-2 py-2 text-xs font-medium', d === today ? 'text-foreground underline decoration-brand decoration-2 underline-offset-[6px]' : 'text-muted-foreground')}>
                  {f.weekday(d, 'long')}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.periods.map((p) => (
              <tr key={p.no}>
                <td className="px-2 text-xs text-muted-foreground">
                  <span className="block font-medium text-foreground">P{p.no}</span>
                  {p.start}–{p.end}
                </td>
                {data.weekDays.map((d) => {
                  const slot = data.slots.find((s) => s.day === d && s.period === p.no)
                  const probs = issueFor(slot?.id)
                  const tg = target(d, p.no)
                  const key = `${d}-${p.no}`
                  const cell = slot ? (
                    <div className={cn('relative h-full rounded-lg p-2 text-start', colorFor(slot.courseId), probs.length && 'ring-2 ring-danger', drag?.id === slot.id && 'opacity-40')} title={probs.map((x) => x.message).join('\n') || undefined}>
                      <p className="line-clamp-2 font-medium leading-tight">{slot.courseName}</p>
                      <p className="mt-1 truncate text-xs opacity-75">{bySection ? slot.staffName : slot.sectionName} · {slot.room}</p>
                      {probs.length > 0 && <AlertTriangle className="absolute end-1 top-1 size-3.5 text-danger" />}
                    </div>
                  ) : (
                    <div className="flex h-full min-h-14 items-center justify-center rounded-lg border border-dashed border-border text-xs text-muted-foreground">{editable ? '+' : 'Free'}</div>
                  )
                  return (
                    <td key={d} className="h-16 align-top"
                      onDragOver={canDrag && drag ? (e) => { if (tg?.ok) { e.preventDefault(); setOver(key) } } : undefined}
                      onDragLeave={canDrag ? () => setOver((o) => (o === key ? null : o)) : undefined}
                      onDrop={canDrag ? (e) => { e.preventDefault(); if (drag && tg?.ok) move.mutate({ slotId: drag.id, day: d, period: p.no }); setDrag(null); setOver(null) } : undefined}>
                      <div className={cn('h-full rounded-lg transition', tg && (tg.ok ? 'outline-2 outline-dashed outline-success/60' : 'bg-danger/10 outline-2 outline-dashed outline-danger/50'), over === key && 'outline-solid outline-success bg-success/10')} title={tg && !tg.ok ? tg.why : undefined}>
                        {editable && bySection ? (
                          <button className="h-full w-full cursor-pointer transition hover:opacity-80" draggable={!!slot} onDragStart={slot ? (e) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', slot.id); setDrag(slot) } : undefined} onDragEnd={() => { setDrag(null); setOver(null) }} onClick={() => setEditing({ day: d, period: p.no, slot })}>{cell}</button>
                        ) : cell}
                      </div>
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {editable && editing && query.sectionId && (
        <SlotDialog sectionId={query.sectionId} day={editing.day} period={editing.period} slot={editing.slot} onClose={() => setEditing(null)} />
      )}
    </>
  )
}

function SlotDialog({ sectionId, day, period, slot, onClose }: { sectionId: string; day: number; period: number; slot?: SlotRow; onClose: () => void }) {
  const { t } = useTranslation()
  const f = useFormat()
  const academics = useAcademics()
  const staff = useStaff()
  const qc = useQueryClient()
  const toast = useToast()
  const section = academics.data?.sections.find((s) => s.id === sectionId)
  const courses = academics.data?.courses.filter((c) => c.programId === section?.programId && (section?.semester === undefined || c.semester === section.semester)) ?? []
  const [courseId, setCourseId] = useState(slot?.courseId ?? courses[0]?.id ?? '')
  const [staffId, setStaffId] = useState(slot?.staffId ?? '')
  const [room, setRoom] = useState(slot?.room ?? section?.room ?? '')
  const done = () => {
    void qc.invalidateQueries({ queryKey: ['timetable'] })
    onClose()
  }
  const save = useMutation({
    mutationFn: () => api.put('/timetable/slots', { sectionId, day, period, courseId, staffId, room }),
    onSuccess: () => { toast('Timetable updated'); done() },
    onError: (e) => toast(errorMessage(e), 'error'),
  })
  const clear = useMutation({ mutationFn: () => api.del(`/timetable/slots/${slot!.id}`), onSuccess: () => { toast('Slot cleared'); done() } })
  const suggested = staff.data?.filter((s) => s.courseIds.includes(courseId)) ?? []
  return (
    <Dialog
      open
      onClose={onClose}
      title={`${section?.name} · ${f.weekday(day, 'long')} · P${period}`}
      description="Teacher clashes are checked automatically."
      footer={
        <>
          {slot && <Button variant="ghost" className="me-auto text-danger" loading={clear.isPending} onClick={() => clear.mutate()}>Clear slot</Button>}
          <Button variant="outline" onClick={onClose}>{t('common.cancel')}</Button>
          <Button disabled={!courseId || !staffId} loading={save.isPending} onClick={() => save.mutate()}>{t('common.save')}</Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Course / subject">{(id) => (
          <Select id={id} value={courseId} onChange={(e) => setCourseId(e.target.value)}>
            {courses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
        )}</Field>
        <Field label="Teacher" hint={suggested.length ? `Usually taught by: ${suggested.map((s) => s.name).join(', ')}` : undefined}>{(id) => (
          <Select id={id} value={staffId} onChange={(e) => setStaffId(e.target.value)}>
            <option value="">—</option>
            {staff.data?.map((s) => <option key={s.id} value={s.id}>{s.name} · {s.department}</option>)}
          </Select>
        )}</Field>
        <Field label="Room">{(id) => <Input id={id} value={room} onChange={(e) => setRoom(e.target.value)} />}</Field>
      </div>
    </Dialog>
  )
}

export default function TimetablePage() {
  const { t } = useTranslation()
  const { user } = useMe()
  const isAdmin = user.role === 'INST_ADMIN'
  const academics = useAcademics()
  const staff = useStaff(isAdmin)
  const [mode, setMode] = useState<'section' | 'teacher'>('section')
  const [solving, setSolving] = useState(false)
  const [sectionId, setSectionId] = useState('')
  const [staffId, setStaffId] = useState('')
  const me = useQuery({
    queryKey: ['learner', user.personId],
    queryFn: () => api.get<LearnerSummary>(`/learners/${user.personId}`),
    enabled: user.role === 'STUDENT',
  })

  let query: Query = {}
  if (user.role === 'FACULTY') query = { staffId: user.personId }
  else if (user.role === 'STUDENT') query = { sectionId: me.data?.learner.sectionId }
  else query = mode === 'section' ? { sectionId: sectionId || academics.data?.sections[0]?.id } : { staffId: staffId || staff.data?.[0]?.id }

  return (
    <>
      <PageHeader
        title={isAdmin ? t('nav.timetable') : t('nav.myTimetable')}
        description={isAdmin ? 'Click any cell to assign a course and teacher.' : user.role === 'STUDENT' ? me.data?.learner.sectionName : user.title}
        actions={isAdmin && (
          <Button variant="outline" disabled={mode !== 'section' || !query.sectionId} onClick={() => setSolving(true)} title={mode !== 'section' ? 'Switch to a section to auto-schedule it' : undefined}>
            <Sparkles />AI auto-schedule
          </Button>
        )}
      />
      {isAdmin && staff.data && academics.data && (() => { const teach = staff.data.filter((x) => x.weeklyLoad > 0); const periods = teach.reduce((a, x) => a + x.weeklyLoad, 0); const over = staff.data.filter((x) => x.weeklyLoad >= 36); const top = [...teach].sort((a, b) => b.weeklyLoad - a.weeklyLoad)[0]; return (
        <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard label="Sections" value={academics.data.sections.length} icon={<Layers />} hint={`${academics.data.programs.length} programmes`} />
          <StatCard label="Periods scheduled" value={periods} icon={<CalendarDays />} tone="info" hint="each week, all classes" />
          <StatCard label="Average teacher load" value={teach.length ? Math.round(periods / teach.length) : 0} icon={<Clock />} hint={top ? `highest: ${top.name} · ${top.weeklyLoad}` : ''} />
          <StatCard label="Teachers at full load" value={over.length} icon={<AlertTriangle />} tone={over.length > staff.data.length / 4 ? 'warning' : 'success'} hint="36 periods a week, tap to view one" onClick={over[0] ? () => { setMode('teacher'); setStaffId(over[0].id) } : undefined} />
        </div>) })()}
      {isAdmin && (
        <Card className="mb-4 flex flex-wrap items-center gap-3 p-4">
          <Tabs value={mode} onChange={setMode} items={[{ value: 'section', label: t('common.section') }, { value: 'teacher', label: 'Teacher' }]} />
          {mode === 'section' ? (
            <Select className="w-auto min-w-64" value={query.sectionId ?? ''} onChange={(e) => setSectionId(e.target.value)} aria-label={t('common.section')}>
              {academics.data?.programs.map((p) => (
                <optgroup key={p.id} label={p.name}>
                  {academics.data!.sections.filter((s) => s.programId === p.id).map((s) => <option key={s.id} value={s.id}>{s.name} · {s.termLabel}</option>)}
                </optgroup>
              ))}
            </Select>
          ) : (
            <Select className="w-auto min-w-64" value={query.staffId ?? ''} onChange={(e) => setStaffId(e.target.value)} aria-label="Teacher">
              {staff.data?.map((s) => <option key={s.id} value={s.id}>{s.name} · {s.department}</option>)}
            </Select>
          )}
        </Card>
      )}
      <Card className="p-4">
        <TimetableGrid query={query} editable={isAdmin} />
      </Card>
      {solving && query.sectionId && <AutoScheduleDialog sectionId={query.sectionId} onClose={() => setSolving(false)} />}
    </>
  )
}

function AutoScheduleDialog({ sectionId, onClose }: { sectionId: string; onClose: () => void }) {
  const f = useFormat()
  const qc = useQueryClient()
  const toast = useToast()
  const { me } = useSession()
  const [proposal, setProposal] = useState<ScheduleProposalView | null>(null)
  const propose = useMutation({
    mutationFn: () => api.post<ScheduleProposalView>(`/ai/timetable/${sectionId}/propose`),
    onSuccess: setProposal,
    onError: (e) => toast(errorMessage(e), 'error'),
  })
  const apply = useMutation({
    mutationFn: () => api.post(`/ai/timetable/${sectionId}/apply`, { slots: proposal!.slots.map(({ courseName: _c, staffName: _s, ...s }) => { void _c; void _s; return s }) }),
    onSuccess: () => {
      toast('AI timetable applied')
      void qc.invalidateQueries({ queryKey: ['timetable'] })
      onClose()
    },
    onError: (e) => toast(errorMessage(e), 'error'),
  })
  useEffect(() => { propose.mutate() }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const periods = me?.periods ?? []
  const days = [...new Set(proposal?.slots.map((s) => s.day) ?? [])].sort()
  return (
    <Dialog open onClose={onClose} wide title="AI auto-schedule" description="Constraint solver: no teacher clashes across sections, subjects spread over the week, labs as double periods."
      footer={<>
        <Button variant="ghost" className="me-auto" loading={propose.isPending} onClick={() => propose.mutate()}><RefreshCw />Try another layout</Button>
        <Button variant="outline" onClick={onClose}>Cancel</Button>
        <Button disabled={!proposal} loading={apply.isPending} onClick={() => apply.mutate()}>Apply to timetable</Button>
      </>}>
      {!proposal ? <Skeleton className="h-72" /> : (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[
              ['Quality score', proposal.metrics.score],
              ['Teacher clashes', proposal.metrics.clashes],
              ['Free periods', proposal.unfilled],
              ['Substitute periods', proposal.metrics.substitutes],
            ].map(([k, v]) => <div key={k} className="rounded-lg bg-muted p-3"><p className="text-xs text-muted-foreground">{k}</p><p className="text-lg font-semibold tabular-nums">{v}</p></div>)}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] border-separate border-spacing-1 text-xs">
              <thead><tr><th />{days.map((d) => <th key={d} className="py-1 font-medium text-muted-foreground">{f.weekday(d)}</th>)}</tr></thead>
              <tbody>
                {periods.map((p) => (
                  <tr key={p.no}>
                    <td className="pe-2 text-muted-foreground">P{p.no}</td>
                    {days.map((d) => {
                      const s = proposal.slots.find((x) => x.day === d && x.period === p.no)
                      return <td key={d} className={cn('rounded-md p-1.5 align-top', s ? colorFor(s.courseId) : 'border border-dashed border-border')}>{s ? <><p className="line-clamp-1 font-medium">{s.courseName}</p><p className="line-clamp-1 opacity-75">{s.staffName}</p></> : ''}</td>
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="grid gap-1 text-xs sm:grid-cols-2">
            {proposal.demand.map((d) => <p key={d.courseId} className="flex justify-between gap-2"><span>{d.courseName}</span><span className="tabular-nums text-muted-foreground">{d.placed}/{d.periods} periods</span></p>)}
          </div>
          <ul className="space-y-1 text-xs text-muted-foreground">{proposal.notes.map((n) => <li key={n}>• {n}</li>)}</ul>
        </div>
      )}
    </Dialog>
  )
}
