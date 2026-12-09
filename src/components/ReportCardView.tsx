import { useQuery } from '@tanstack/react-query'
import { Award, CalendarCheck, GraduationCap, Info, Medal, Printer, Quote, Target } from 'lucide-react'
import { api } from '@/lib/api'
import type { ReportCard } from '@/lib/apiTypes'
import { useFormat, useMe } from '@/lib/session'
import { FRAMEWORKS } from '@/lib/frameworks'
import { cn } from '@/lib/utils'
import { Button, Card, EmptyState, Skeleton } from './ui'
import { CountUp, Ring, stagger } from './motion'

export const SUBJECT_EMOJI: [RegExp, string][] = [[/math/i, '🔢'], [/english/i, '📖'], [/hindi|sanskrit|telugu|tamil|kannada|marathi/i, '🪔'], [/social|history|geography|civics/i, '🌍'], [/evs|science|physics|chemistry|biology/i, '🔬'], [/computer|coding|ict/i, '💻'], [/art|music|drawing/i, '🎨'], [/physical|sport|health/i, '⚽']]
export const subjectEmoji = (name: string) => SUBJECT_EMOJI.find(([re]) => re.test(name))?.[1] ?? '📚'
export const scoreTone = (p: number | null | undefined) => (p == null ? 'bg-muted-foreground' : p >= 85 ? 'bg-success' : p >= 60 ? 'bg-brand' : p >= 40 ? 'bg-warning' : 'bg-danger')
export const gradeTone = (g: string | null | undefined, pass = true) => (!pass || !g ? 'bg-danger/10 text-danger' : g.startsWith('A') ? 'bg-success/12 text-success' : g.startsWith('B') ? 'bg-brand-soft text-brand' : g.startsWith('C') ? 'bg-warning/12 text-warning' : 'bg-danger/10 text-danger')

export function ReportCardView({ learnerId }: { learnerId: string }) {
  const { tenant } = useMe()
  const f = useFormat()
  const { data, isLoading } = useQuery({ queryKey: ['results', learnerId], queryFn: () => api.get<ReportCard>(`/results/${learnerId}`) })
  if (isLoading || !data) return <Skeleton className="h-96" />
  if (!data.assessments.length) return <Card><EmptyState icon={<Award />} title="No published results yet" description="Results appear here once the exam office publishes them." /></Card>
  const pack = tenant ? FRAMEWORKS[tenant.framework] : null
  const credits = data.rows.some((r) => r.credits > 0)
  const best = [...data.rows].filter((r) => r.percent != null).sort((a, b) => (b.percent ?? 0) - (a.percent ?? 0))[0]
  const tiles = [
    { k: 'Overall', icon: <Target />, tile: 'bg-brand-soft text-brand', v: data.overall === null ? '—' : f.pct(data.overall), ring: data.overall },
    { k: 'Grade', icon: <Medal />, tile: 'bg-success/12 text-success', v: data.overallGrade ?? '—' },
    { k: data.gpaLabel ?? 'Rank', icon: <GraduationCap />, tile: 'bg-lilac text-[#6c5ce7]', v: data.gpaLabel ? (data.gpa === null ? '—' : `${data.gpa} / ${data.gpaScale}`) : data.rank ? `${data.rank} of ${data.classSize}` : '—' },
    { k: 'Attendance', icon: <CalendarCheck />, tile: 'bg-coral-soft text-coral', v: f.pct(data.attendancePct), ring: data.attendancePct },
  ]

  return (
    <Card className="print-area anim-rise overflow-hidden">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border/70 bg-gradient-to-br from-brand-soft to-brand-soft/30 p-5">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-brand">{tenant?.name} · Progress report</p>
          <h2 className="mt-1 text-xl font-semibold">{data.learner.name}</h2>
          <p className="text-sm text-muted-foreground">{data.learner.programName} · {data.learner.sectionName} · Roll {data.learner.rollNo} · {data.learner.admissionNo}</p>
          <p className="text-sm text-muted-foreground">{data.term}{data.learner.apaarId ? ` · APAAR ${data.learner.apaarId}` : ''}</p>
        </div>
        <Button variant="outline" size="sm" className="no-print" onClick={() => window.print()}><Printer />Print / PDF</Button>
      </div>

      <div className="grid grid-cols-2 gap-3 p-4 sm:grid-cols-4">
        {tiles.map((t, i) => (
          <div key={t.k} className="anim-rise lift group flex items-center gap-3 rounded-2xl border border-border/70 bg-card p-3" style={stagger(i + 1)}>
            {t.ring != null ? <Ring pct={t.ring} size={46} color={t.k === 'Attendance' ? 'var(--coral)' : 'var(--brand)'}><CountUp value={Math.round(t.ring)} /></Ring>
              : <span className={cn('hover-wiggle grid size-[46px] place-items-center rounded-2xl [&_svg]:size-5', t.tile)}>{t.icon}</span>}
            <div className="min-w-0"><p className="text-xs text-muted-foreground">{t.k}</p><p className="truncate text-lg font-semibold tabular-nums">{t.v}</p></div>
          </div>
        ))}
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground">
              <th className="px-4 py-2.5 text-start font-medium">Course</th>
              {credits && <th className="px-3 py-2.5 text-end font-medium">Credits</th>}
              {data.assessments.map((a) => <th key={a.id} className="px-3 py-2.5 text-end font-medium" title={`Weight ${a.weight}%`}>{a.name}<span className="block font-normal normal-case">/ {a.maxMarks}</span></th>)}
              <th className="w-48 px-3 py-2.5 text-start font-medium">Score</th>
              <th className="px-4 py-2.5 text-center font-medium">Grade</th>
            </tr>
          </thead>
          <tbody>
            {data.rows.map((r, i) => (
              <tr key={r.courseId} className="anim-rise border-t border-border/70 transition-colors hover:bg-brand-soft/30" style={stagger(i + 2)}>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-3">
                    <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-muted/60 text-lg">{subjectEmoji(r.courseName)}</span>
                    <div><p className="font-medium">{r.courseName}{best?.courseId === r.courseId && <span className="ms-1.5 rounded-full bg-warning/15 px-1.5 py-0.5 text-[10px] font-semibold text-warning">★ Best</span>}</p><p className="text-xs text-muted-foreground">{r.code}</p></div>
                  </div>
                </td>
                {credits && <td className="px-3 py-3 text-end tabular-nums">{r.credits}</td>}
                {r.cells.map((c) => <td key={c.assessmentId} className={cn('px-3 py-3 text-end tabular-nums', c.mark === null && 'font-medium text-danger')}>{c.mark === undefined ? '—' : c.mark === null ? 'AB' : c.mark}</td>)}
                <td className="px-3 py-3">
                  {r.percent == null ? <span className="text-muted-foreground">—</span> : (
                    <div className="flex items-center gap-2">
                      <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted"><div className={cn('anim-fill h-full rounded-full', scoreTone(r.percent))} style={{ width: `${Math.min(100, r.percent)}%`, ...stagger(i) }} /></div>
                      <span className="w-10 text-end text-[13px] font-semibold tabular-nums">{r.percent}</span>
                    </div>
                  )}
                </td>
                <td className="px-4 py-3 text-center">{r.grade ? <span className={cn('inline-flex rounded-full px-2.5 py-1 text-xs font-semibold', gradeTone(r.grade, r.pass !== false))}>{r.grade}{r.points !== null ? ` · ${r.points}` : ''}</span> : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="grid gap-4 border-t border-border/70 p-5 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <div className="anim-rise" style={stagger(4)}>
          <p className="mb-2 text-sm font-semibold">Class teacher’s remark</p>
          <div className="relative rounded-2xl rounded-tl-sm bg-brand-soft/60 p-4">
            <Quote className="absolute right-3 top-3 size-5 text-brand/30" />
            <p className="text-sm">{data.remark ?? '—'}</p>
          </div>
          <p className="mt-1.5 text-[11px] text-muted-foreground">Draft generated from results — teacher can edit. AI-personalised remarks arrive in Phase 3.</p>
        </div>
        <div className="anim-rise rounded-2xl bg-muted/40 p-4 text-[13px] text-muted-foreground" style={stagger(5)}>
          <p className="mb-1.5 flex items-center gap-1.5 font-medium text-foreground"><Info className="size-4 text-brand" />How this is worked out</p>
          <ul className="space-y-1">
            {pack?.gradingScheme && <li>{pack.gradingScheme}</li>}
            <li>AB = absent; excluded from the term result until a re-test is recorded.</li>
            <li>Pass mark {data.passMark}% · term result = weighted average of assessments ({data.assessments.map((a) => `${a.name} ${a.weight}%`).join(', ')}).</li>
            {data.rank && <li className="font-medium text-foreground">Position in section: {data.rank} of {data.classSize}</li>}
          </ul>
        </div>
      </div>
    </Card>
  )
}
