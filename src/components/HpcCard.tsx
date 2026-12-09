import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Printer, Sparkles } from 'lucide-react'
import { api } from '@/lib/api'
import { HPC_DOMAINS, HPC_LEVELS } from '@/lib/payroll'
import { errorMessage } from '@/lib/queries'
import { cn } from '@/lib/utils'
import type { HpcDomain, HpcLevel, HpcRecord } from '@/types'
import { Button, Card, Input, Skeleton, useToast } from './ui'
import { stagger } from './motion'

type Resp = { record: HpcRecord; learner: { name: string; section?: string; level: string }; canTeacher: boolean; canSelf: boolean; canParent: boolean }
const FACES = ['', '🙁', '🙂', '😄']
const LEVEL_TONE: Record<HpcLevel, string> = { BEGINNER: 'bg-warning/15 text-warning', PROFICIENT: 'bg-info/12 text-info', ADVANCED: 'bg-success/12 text-success' }
const LEVEL_BAR: Record<HpcLevel, string> = { BEGINNER: 'bg-warning', PROFICIENT: 'bg-brand', ADVANCED: 'bg-success' }
const DOMAIN_EMOJI: [RegExp, string][] = [[/physical/i, '🏃'], [/socio|emotion/i, '🤝'], [/cognitive|numeracy/i, '🧩'], [/language|literacy/i, '📖'], [/aesthetic|cultural/i, '🎨'], [/habit/i, '⭐']]

/** NEP 2020 / PARAKH-style Holistic Progress Card: teacher, self and parent voices on one card. */
export function HpcCard({ learnerId }: { learnerId: string }) {
  const qc = useQueryClient()
  const toast = useToast()
  const { data, isLoading } = useQuery({ queryKey: ['hpc', learnerId], queryFn: () => api.get<Resp>(`/hpc/${learnerId}`) })
  const [teacher, setTeacher] = useState<Partial<Record<HpcDomain, HpcLevel>>>({})
  const [teacherNote, setTeacherNote] = useState('')
  const [self, setSelf] = useState<Partial<Record<HpcDomain, 1 | 2 | 3>>>({})
  const [selfNote, setSelfNote] = useState('')
  const [parentNote, setParentNote] = useState('')
  const [parentSupport, setParentSupport] = useState('')
  useEffect(() => {
    if (!data) return
    setTeacher(data.record.teacher); setTeacherNote(data.record.teacherNote); setSelf(data.record.self); setSelfNote(data.record.selfNote)
    setParentNote(data.record.parentNote); setParentSupport(data.record.parentSupport)
  }, [data])
  const save = useMutation({
    mutationFn: (part: 'teacher' | 'self' | 'parent') => api.put(`/hpc/${learnerId}/${part}`, part === 'teacher' ? { teacher, teacherNote } : part === 'self' ? { self, selfNote } : { parentNote, parentSupport }),
    onSuccess: () => { toast('Saved to the progress card'); void qc.invalidateQueries({ queryKey: ['hpc'] }) },
    onError: (e) => toast(errorMessage(e), 'error'),
  })
  if (isLoading || !data) return <Skeleton className="h-96" />
  const kid = ['PRE_PRIMARY', 'PRIMARY'].includes(data.learner.level)
  return (
    <Card className="print-area anim-rise overflow-hidden">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border/70 bg-gradient-to-br from-brand-soft to-brand-soft/30 p-5">
        <div className="anim-rise rounded-2xl bg-brand-soft/50 p-4" style={stagger(7)}>
          <p className="text-xs font-semibold uppercase tracking-wide text-brand">Holistic Progress Card · NEP 2020</p>
          <h2 className="mt-1 text-xl font-semibold">{data.learner.name}</h2>
          <p className="text-sm text-muted-foreground">{data.learner.section} · {data.record.term}</p>
        </div>
        <Button variant="outline" size="sm" className="no-print" onClick={() => window.print()}><Printer />Print</Button>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead><tr className="bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground"><th className="px-4 py-2.5 text-start font-medium">Domain</th><th className="px-2 text-start">Teacher</th><th className="px-4 text-start">{kid ? 'How I feel' : 'Self-assessment'}</th></tr></thead>
          <tbody>
            {HPC_DOMAINS.map((d, i) => (
              <tr key={d.id} className="anim-rise border-t border-border/70 align-middle transition-colors hover:bg-brand-soft/30" style={stagger(i + 1)}>
                <td className="px-4 py-3"><div className="flex items-center gap-3"><span className="grid size-9 shrink-0 place-items-center rounded-xl bg-muted/60 text-lg">{DOMAIN_EMOJI.find(([re]) => re.test(d.name))?.[1] ?? '🌟'}</span><div><p className="font-medium">{d.name}</p><p className="text-xs text-muted-foreground">{kid ? d.kid : d.prompt}</p></div></div></td>
                <td className="px-2 py-3">
                  {data.canTeacher ? (
                    <div className="flex flex-wrap gap-1">{HPC_LEVELS.map((l) => <button key={l.id} title={l.description} onClick={() => setTeacher((t) => ({ ...t, [d.id]: l.id }))} className={cn('cursor-pointer rounded-full border px-2 py-0.5 text-xs', teacher[d.id] === l.id ? `${LEVEL_TONE[l.id]} border-transparent font-semibold` : 'border-border hover:bg-muted')}>{l.name}</button>)}</div>
                  ) : teacher[d.id] ? (() => { const lv = teacher[d.id]!; const n = HPC_LEVELS.findIndex((l) => l.id === lv) + 1; return <div className="flex items-center gap-2.5"><div className="flex gap-1">{[1, 2, 3].map((s) => <span key={s} className="h-2 w-6 overflow-hidden rounded-full bg-muted">{s <= n && <span className={cn('anim-fill block h-full rounded-full', LEVEL_BAR[lv])} style={{ width: '100%', ...stagger(i + s) }} />}</span>)}</div><span className={cn('rounded-full px-2 py-0.5 text-xs font-semibold', LEVEL_TONE[lv])}>{HPC_LEVELS.find((l) => l.id === lv)?.name}</span></div> })() : <span className="text-xs text-muted-foreground">Not yet assessed</span>}
                </td>
                <td className="px-4 py-3">
                  {data.canSelf ? (
                    <div className="flex gap-1">{([1, 2, 3] as const).map((v) => <button key={v} aria-label={`${d.name}: ${['', 'not yet', 'sometimes', 'yes!'][v]}`} onClick={() => setSelf((s) => ({ ...s, [d.id]: v }))} className={cn('cursor-pointer rounded-lg border px-1.5 text-2xl leading-8', self[d.id] === v ? 'border-brand bg-brand-soft' : 'border-transparent opacity-50 hover:opacity-100')}>{FACES[v]}</button>)}</div>
                  ) : self[d.id] ? <span className="text-2xl">{FACES[self[d.id]!]}</span> : <span className="text-xs text-muted-foreground">—</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="grid gap-3 border-t border-border/70 p-5 md:grid-cols-3">
        <div className="anim-rise rounded-2xl bg-warning/8 p-4" style={stagger(8)}>
          <p className="mb-1 text-sm font-semibold">Teacher’s observations</p>
          {data.canTeacher ? <textarea aria-label="Teacher observations" rows={4} className="w-full rounded-lg border border-border bg-card p-2 text-sm" value={teacherNote} onChange={(e) => setTeacherNote(e.target.value)} /> : <p className="text-sm text-muted-foreground">{teacherNote || '—'}</p>}
          {data.canTeacher && <Button size="sm" className="mt-2" loading={save.isPending} onClick={() => save.mutate('teacher')}>Save assessment</Button>}
        </div>
        <div className="anim-rise rounded-2xl bg-coral-soft/70 p-4" style={stagger(9)}>
          <p className="mb-1 flex items-center gap-1 text-sm font-semibold"><Sparkles className="size-4 text-warning" />{kid ? 'Something I am proud of' : 'My reflection'}</p>
          {data.canSelf ? <Input value={selfNote} onChange={(e) => setSelfNote(e.target.value)} aria-label="My reflection" /> : <p className="text-sm text-muted-foreground">{selfNote || '—'}</p>}
          {data.canSelf && <Button size="sm" className="mt-2" loading={save.isPending} onClick={() => save.mutate('self')}>Save</Button>}
        </div>
        <div>
          <p className="mb-1 text-sm font-semibold">Parent’s feedback</p>
          {data.canParent ? (
            <div className="space-y-2">
              <Input placeholder="What did you notice at home?" value={parentNote} onChange={(e) => setParentNote(e.target.value)} aria-label="Parent feedback" />
              <Input placeholder="How will you support learning?" value={parentSupport} onChange={(e) => setParentSupport(e.target.value)} aria-label="Home support" />
              <Button size="sm" loading={save.isPending} onClick={() => save.mutate('parent')}>Save feedback</Button>
            </div>
          ) : <p className="text-sm text-muted-foreground">{parentNote || '—'}{parentSupport && <><br /><span className="text-xs">Home support: {parentSupport}</span></>}</p>}
        </div>
      </div>
      <p className="flex flex-wrap gap-2 px-5 pb-4 text-xs text-muted-foreground">{HPC_LEVELS.map((l) => <span key={l.id} className={cn('rounded-full px-2.5 py-1', LEVEL_TONE[l.id])}><b>{l.name}</b> · {l.description}</span>)}</p>
    </Card>
  )
}
