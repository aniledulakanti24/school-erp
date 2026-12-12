import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, CheckCheck, ScanLine, CheckCircle2, ClipboardCheck, Clock, MessageSquareWarning, UserCheck, UserX } from 'lucide-react'
import { api, qs } from '@/lib/api'
import { errorMessage } from '@/lib/queries'
import { useFormat, useMe } from '@/lib/session'
import { cn, todayIso } from '@/lib/utils'
import type { AttendanceSheet, AttendanceStatus, Learner, Section } from '@/types'
import { Badge, Button, Card, EmptyState, Input, PageHeader, Progress, Skeleton, StatCard, Tabs, useToast } from '@/components/ui'
import { LearnerFace } from '@/components/ChildSwitcher'
import { STATUS_KEY, STATUS_STYLE } from '@/components/learner-widgets'

interface Overview {
  date: string
  isWorkingDay: boolean
  sections: { sectionId: string; sectionName: string; programName: string; strength: number; marked: boolean; present: number; absent: number; isClassTeacher: boolean }[]
}

export default function AttendancePage() {
  const { t } = useTranslation()
  const f = useFormat()
  const [params, setParams] = useSearchParams()
  const [date, setDate] = useState(todayIso())
  const sectionId = params.get('section')
  const [filter, setFilter] = useState<'all' | 'todo' | 'done'>('all')
  const { tenant } = useMe()
  const [campusId, setCampusId] = useState('')
  const { data, isLoading } = useQuery({ queryKey: ['attendance-overview', date, campusId], queryFn: () => api.get<Overview>(`/attendance/overview${qs({ date, campusId })}`) })

  if (sectionId) return <MarkSheet sectionId={sectionId} date={date} onBack={() => setParams({})} />

  const marked = data?.sections.filter((s) => s.marked).length ?? 0
  const total = data?.sections.length ?? 0
  const sorted = [...(data?.sections ?? [])].filter((s) => filter === 'all' || (filter === 'todo' ? !s.marked : s.marked)).sort((a, b) => Number(b.isClassTeacher) - Number(a.isClassTeacher) || Number(a.marked) - Number(b.marked))

  return (
    <>
      <PageHeader
        title={t('nav.attendance')}
        description={f.date(date, { dateStyle: 'full' })}
        actions={<Input type="date" value={date} max={todayIso()} onChange={(e) => setDate(e.target.value || todayIso())} aria-label={t('att.date')} className="w-auto" />}
      />
      {data && !data.isWorkingDay && <Card className="mb-4 p-4 text-sm text-muted-foreground">{t('att.holiday')}</Card>}
      {data && (() => { const m = data.sections.filter((s) => s.marked); const pres = m.reduce((a, s) => a + s.present, 0); const abs = m.reduce((a, s) => a + s.absent, 0); return (
        <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard label={t('dash.markedToday')} value={`${marked}/${total}`} icon={<ClipboardCheck />} tone={marked === total && total > 0 ? 'success' : 'warning'} hint={<Progress value={total ? (marked / total) * 100 : 0} tone={marked === total && total > 0 ? 'success' : 'warning'} className="mt-1" />} />
          <StatCard label="Present" value={pres + abs ? f.pct((pres / (pres + abs)) * 100) : '—'} icon={<UserCheck />} tone="success" hint={`${f.number(pres)} learners in marked classes`} />
          <StatCard label="Absent" value={f.number(abs)} icon={<UserX />} tone={abs ? 'danger' : 'success'} hint="parents alerted by SMS" />
          <StatCard label="Registers not marked" value={total - marked} icon={<Clock />} tone={total - marked ? 'warning' : 'success'} hint={total - marked ? 'tap Not marked below' : 'all done for the day'} onClick={() => setFilter('todo')} />
        </div>) })()}
      <div className="mb-3 flex flex-wrap items-center gap-2">{!!tenant?.campuses?.length && <select aria-label="Campus" value={campusId} onChange={(e) => setCampusId(e.target.value)} className="h-8 rounded-md border border-border-strong bg-card px-2 text-[13px]"><option value="">All campuses</option>{tenant.campuses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>}<Tabs value={filter} onChange={setFilter} items={[{ value: 'all', label: `All · ${total}` }, { value: 'todo', label: `Not marked · ${total - marked}` }, { value: 'done', label: `Marked · ${marked}` }]} /></div>
      {isLoading ? <Skeleton className="h-64" /> : !sorted.length ? <Card><EmptyState icon={<ClipboardCheck />} title={t('common.noData')} /></Card> : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {sorted.map((s) => (
            <button key={s.sectionId} className="cursor-pointer text-start" onClick={() => setParams({ section: s.sectionId })}>
              <Card className="h-full p-4 transition-colors hover:border-border-strong hover:bg-muted/30">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold">{s.sectionName}</p>
                    <p className="truncate text-xs text-muted-foreground">{s.programName}{s.isClassTeacher && ' · your class'}</p>
                  </div>
                  {s.marked ? <Badge variant="success"><CheckCircle2 className="size-3" />{t('att.marked')}</Badge> : <Badge variant="warning">{t('att.notMarked')}</Badge>}
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-muted-foreground">
                  <span>{s.strength} learners</span>
                  {s.marked && <><span className="text-success">{s.present} {t('common.present').toLowerCase()}</span><span className="text-danger">{s.absent} {t('common.absent').toLowerCase()}</span></>}
                </div>
              </Card>
            </button>
          ))}
        </div>
      )}
    </>
  )
}

function MarkSheet({ sectionId, date, onBack }: { sectionId: string; date: string; onBack: () => void }) {
  const { t } = useTranslation()
  const f = useFormat()
  const toast = useToast()
  const qc = useQueryClient()
  const { tenant } = useMe()
  const { data, isLoading } = useQuery({
    queryKey: ['attendance-sheet', sectionId, date],
    queryFn: () => api.get<{ section: Section; learners: Learner[]; sheet: AttendanceSheet | null }>(`/attendance/sheet${qs({ sectionId, date })}`),
  })
  const [marks, setMarks] = useState<Record<string, AttendanceStatus>>({})
  const [quick, setQuick] = useState('')
  const notes = useQuery({ queryKey: ['absence-notes', sectionId], queryFn: () => api.get<{ learnerId: string; from: string; to: string; reason: string }[]>(`/absence-notes?sectionId=${sectionId}`) })
  const excused = useMemo(() => new Map((notes.data ?? []).filter((n) => n.from <= date && n.to >= date).map((n) => [n.learnerId, n.reason])), [notes.data, date])
  useEffect(() => {
    // a parent's absence note pre-marks the child as excused on an unmarked register
    if (data) setMarks(data.sheet?.marks ?? Object.fromEntries(data.learners.map((l) => [l.id, (excused.has(l.id) ? 'E' : 'P') as AttendanceStatus])))
  }, [data, excused])
  const counts = useMemo(() => {
    const c = { P: 0, A: 0, L: 0, E: 0 }
    Object.values(marks).forEach((m) => c[m]++)
    return c
  }, [marks])

  const save = useMutation({
    mutationFn: () => api.put<{ notifiedGuardians: number }>('/attendance/sheet', { sectionId, date, marks }),
    onSuccess: (r) => {
      if ((r as { queued?: boolean }).queued) { toast('Saved on this device — it will sync when you are back online'); onBack(); return }
      toast(`${t('att.saved')}${r.notifiedGuardians ? ` · ${r.notifiedGuardians} guardian alert(s) queued (SMS/WhatsApp — simulated)` : ''}`)
      void qc.invalidateQueries({ queryKey: ['attendance-overview'] })
      void qc.invalidateQueries({ queryKey: ['attendance-sheet'] })
      void qc.invalidateQueries({ queryKey: ['dashboard'] })
      onBack()
    },
    onError: (e) => toast(errorMessage(e), 'error'),
  })

  const gate = useMutation({
    mutationFn: () => api.get<{ presence: Record<string, 'P' | 'L'>; scanned: number; total: number }>(`/rfid/presence${qs({ sectionId, date })}`),
    onSuccess: (r) => {
      if (!r.scanned) { toast('No gate taps for this class on this day yet', 'error'); return }
      setMarks(Object.fromEntries((data?.learners ?? []).map((l) => [l.id, r.presence[l.id] ?? 'A'])))
      toast(`${r.scanned} of ${r.total} learners were seen at the gate — check the rest before saving`)
    },
    onError: (e) => toast(errorMessage(e), 'error'),
  })
  /** "3 7 12 L5 E9": plain roll numbers are absent, L = late, E = excused. Everyone else stays as marked. */
  const applyQuick = () => {
    if (!data) return
    const byRoll = new Map(data.learners.map((l) => [l.rollNo, l.id]))
    const next = { ...marks }; let n = 0; const unknown: string[] = []
    for (const tok of quick.split(/[\s,;]+/).filter(Boolean)) {
      const m = /^([alep]?)(\d+)(?:-(\d+))?$/i.exec(tok)
      if (!m) { unknown.push(tok); continue }
      const st = (m[1] ? m[1].toUpperCase() : 'A') as AttendanceStatus
      for (let r = Number(m[2]); r <= Number(m[3] ?? m[2]); r++) { const id = byRoll.get(r); if (id) { next[id] = st; n++ } else unknown.push(String(r)) }
    }
    setMarks(next); setQuick('')
    toast(unknown.length ? `Marked ${n}. Not found: ${unknown.join(', ')}` : `Marked ${n} learner${n === 1 ? '' : 's'}`, unknown.length ? 'error' : 'success')
  }
  const onRowKey = (e: React.KeyboardEvent<HTMLLIElement>, id: string) => {
    const k = e.key.toUpperCase()
    const move = (d: number) => { const li = e.currentTarget; const to = (d > 0 ? li.nextElementSibling : li.previousElementSibling) as HTMLElement | null; to?.focus() }
    if (['P', 'A', 'L', 'E'].includes(k) && !e.ctrlKey && !e.metaKey) { e.preventDefault(); setMarks((m) => ({ ...m, [id]: k as AttendanceStatus })); move(1) }
    else if (e.key === 'ArrowDown' || e.key === 'j') { e.preventDefault(); move(1) }
    else if (e.key === 'ArrowUp' || e.key === 'k') { e.preventDefault(); move(-1) }
  }
  if (isLoading || !data) return <Skeleton className="h-96" />
  const absentees = data.learners.filter((l) => marks[l.id] === 'A')
  return (
    <>
      <Button variant="ghost" size="sm" className="mb-3" onClick={onBack}><ArrowLeft className="rtl:rotate-180" />{t('common.back')}</Button>
      <PageHeader
        title={`${t('att.mark')} · ${data.section.name}`}
        description={`${f.date(date, { dateStyle: 'full' })}${data.sheet ? ` · last saved ${f.date(data.sheet.markedAt, { timeStyle: 'short', dateStyle: 'short' })}` : ''}`}
        actions={<>
          <Button variant="outline" loading={gate.isPending} onClick={() => gate.mutate()} title="Present if the learner's ID card was read at the main gate today; late if after 09:15; absent otherwise"><ScanLine />Fill from gate</Button>
          <Button variant="outline" onClick={() => setMarks(Object.fromEntries(data.learners.map((l) => [l.id, 'P'])))}><CheckCheck />{t('att.markAll')}</Button>
        </>}
      />
      <Card className="mb-3 flex flex-wrap items-center gap-3 p-3">
        <form className="flex min-w-0 flex-1 items-center gap-2" onSubmit={(e) => { e.preventDefault(); applyQuick() }}>
          <Input value={quick} onChange={(e) => setQuick(e.target.value)} placeholder="Quick entry: absent roll numbers, e.g. 3 7 12 · L5 late · E9 excused · 20-22" aria-label="Quick entry by roll number" className="min-w-0 flex-1" />
          <Button type="submit" variant="outline" disabled={!quick.trim()}>Apply</Button>
        </form>
        <p className="text-xs text-muted-foreground">Keyboard: focus a row, press <kbd className="rounded border border-border px-1">P</kbd> <kbd className="rounded border border-border px-1">A</kbd> <kbd className="rounded border border-border px-1">L</kbd> <kbd className="rounded border border-border px-1">E</kbd>, it moves to the next learner</p>
      </Card>
      <Card>
        <ul className="divide-y divide-border">
          {data.learners.map((l) => (
            <li key={l.id} tabIndex={0} onKeyDown={(e) => onRowKey(e, l.id)} className="flex flex-wrap items-center gap-3 px-4 py-3 outline-none focus-visible:bg-brand-soft focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand/40">
              <span className="w-8 text-sm tabular-nums text-muted-foreground">{l.rollNo}</span>
              <LearnerFace name={`${l.firstName} ${l.lastName}`} photo={l.photo} />
              <span className="min-w-32 flex-1 font-medium">{l.firstName} {l.lastName}</span>
              <div className="flex gap-1" role="radiogroup" aria-label={`${l.firstName} ${l.lastName}`}>
                {(['P', 'A', 'L', 'E'] as AttendanceStatus[]).map((s) => (
                  <button
                    key={s}
                    role="radio"
                    aria-checked={marks[l.id] === s}
                    title={t(STATUS_KEY[s])}
                    onClick={() => setMarks((m) => ({ ...m, [l.id]: s }))}
                    className={cn('h-9 min-w-11 cursor-pointer rounded-lg border border-border px-2 text-sm font-semibold transition', marks[l.id] === s ? STATUS_STYLE[s] + ' border-transparent' : 'bg-card text-muted-foreground hover:bg-muted')}
                  >
                    {t(STATUS_KEY[s]).slice(0, 1)}
                  </button>
                ))}
              </div>
            </li>
          ))}
        </ul>
        <div className="sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] lg:bottom-0 z-10 flex flex-wrap items-center gap-3 border-t border-border bg-card p-4">
          <div className="flex flex-wrap gap-3 text-sm">
            {(['P', 'A', 'L', 'E'] as AttendanceStatus[]).map((s) => <span key={s}>{t(STATUS_KEY[s])}: <b className="tabular-nums">{counts[s]}</b></span>)}
          </div>
          {absentees.length > 0 && <span className="text-xs text-danger">Absent: {absentees.map((l) => `${l.rollNo} ${l.firstName}`).join(', ')}</span>}
          {counts.A > 0 && (
            <span className="flex items-center gap-1 text-xs text-muted-foreground"><MessageSquareWarning className="size-4" />Guardians of absent learners will be notified{tenant?.country === 'IN' ? ' via SMS / WhatsApp' : ''}</span>
          )}
          <Button className="ms-auto" loading={save.isPending} onClick={() => save.mutate()}>{t('common.save')}</Button>
        </div>
      </Card>
    </>
  )
}
