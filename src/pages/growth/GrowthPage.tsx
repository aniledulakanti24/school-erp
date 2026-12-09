import { useState, type ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { PolarAngleAxis, PolarGrid, PolarRadiusAxis, Radar, RadarChart, ResponsiveContainer } from 'recharts'
import { AlertTriangle, ArrowDownRight, ArrowUpRight, Bike, BookOpen, CalendarCheck, GraduationCap, HeartHandshake, Lightbulb, MessageCircle, Palette, PlayCircle, Sparkles, Star, TrendingUp, Trophy } from 'lucide-react'
import { api } from '@/lib/api'
import { useMe } from '@/lib/session'
import { cn } from '@/lib/utils'
import { BAND_LABEL, masteryBand } from '@/lib/topics'
import { KidPicker, useKids } from '@/components/KidPicker'
import { Badge, Button, Card, EmptyState, PageHeader, SectionHeading, Skeleton } from '@/components/ui'
import { LearnerFace } from '@/components/ChildSwitcher'
import { CountUp, Ring, stagger } from '@/components/motion'
import { Sparkline } from '@/components/ui'
import { PracticeDialog } from './PracticeDialog'
import { GoalsCard } from './GoalsCard'
import { WeekCard } from './WeekCard'
import { ActivitiesCard } from './ActivitiesCard'
import { ReviewPanel, type Review } from './ReviewPanel'

export type TopicRow = { id: string; name: string; pct: number | null; classAvg: number | null; last: number | null; prev: number | null; tests: number; practice: number; band: string }
export type Mastery = {
  learner: { id: string; name: string; firstName: string; section: string; sectionId: string; level: string; photo?: string }
  subjects: { courseId: string; name: string; pct: number | null; classAvg: number | null; series: { name: string; pct: number }[]; topics: TopicRow[]; estimated?: boolean }[]
  focus: { courseId: string; subject: string; topicId: string; topic: string; pct: number; classAvg: number | null; last: number | null; prev: number | null; evidence: string; tips: string[] }[]
  strengths: { subject: string; topic: string; pct: number; classAvg: number | null }[]
  warnings: { kind: string; subject: string; text: string }[]
  areas: { id: string; label: string; value: number | null; evidence: string }[]
  pendingReview?: boolean; teacherNote?: string | null; review?: Review
}
export const BAND_CLS: Record<string, string> = {
  strong: 'bg-success/12 text-success border-success/30', developing: 'bg-warning/12 text-warning border-warning/30',
  'needs-work': 'bg-danger/10 text-danger border-danger/30', none: 'bg-muted text-muted-foreground border-border',
}

/** One child’s growth: 360° view, focus areas with home tips and practice, strengths, topic mastery per subject, goals, activities and the week. */
export default function GrowthPage() {
  const { learnerId } = useParams()
  const { user } = useMe()
  const { kids } = useKids()
  const [kid, setKid] = useState('')
  const id = learnerId ?? (kid || kids[0]?.id || (user.role === 'STUDENT' ? user.personId : '') || '')
  const q = useQuery({ queryKey: ['mastery', id], queryFn: () => api.get<Mastery>(`/mastery/${id}`), enabled: !!id })
  const family = user.role === 'GUARDIAN' || user.role === 'STUDENT'
  if (!id) return <><PageHeader title="Growth" /><Card><EmptyState title="Choose a learner" description="Open a learner’s profile and choose Growth." /></Card></>
  return (
    <>
      <PageHeader title={family ? (user.role === 'STUDENT' ? 'My growth' : 'Growth & progress') : 'Learner growth'} description="Strengths, topics to work on, activities and goals — updated with every test and practice" />
      {!learnerId && <KidPicker kids={kids} value={id} onChange={setKid} />}
      {!q.data ? <Skeleton className="h-[40rem]" /> : <GrowthBody m={q.data} />}
    </>
  )
}

const AREA_LOOK: Record<string, { icon: ReactNode; tile: string; bar: string }> = {
  academic: { icon: <GraduationCap />, tile: 'bg-brand-soft text-brand', bar: 'bg-brand' },
  activities: { icon: <Trophy />, tile: 'bg-warning/12 text-warning', bar: 'bg-warning' },
  physical: { icon: <Bike />, tile: 'bg-success/12 text-success', bar: 'bg-success' },
  creative: { icon: <Palette />, tile: 'bg-coral-soft text-coral', bar: 'bg-coral' },
  social: { icon: <HeartHandshake />, tile: 'bg-[#e7739b]/12 text-[#d65586]', bar: 'bg-[#e7739b]' },
  discipline: { icon: <CalendarCheck />, tile: 'bg-lilac text-[#6c5ce7]', bar: 'bg-[#7b6cf0]' },
}
const SUBJECT_EMOJI: [RegExp, string][] = [[/math/i, '🔢'], [/english/i, '📖'], [/hindi|sanskrit|telugu|tamil|kannada/i, '🪔'], [/evs|science|world/i, '🌱'], [/computer/i, '💻'], [/social|history|geography/i, '🌍'], [/art|music/i, '🎨']]
const bandColor = (p: number | null) => p === null ? 'var(--muted-foreground)' : p >= 75 ? 'var(--success)' : p >= 50 ? 'var(--warning)' : 'var(--danger)'

function GrowthBody({ m }: { m: Mastery }) {
  const { user } = useMe()
  const [practice, setPractice] = useState<{ courseId: string; topicId: string; topic: string } | null>(null)
  const you = user.role === 'STUDENT'
  const overall = m.areas.find((a) => a.id === 'academic')?.value
  return (
    <div className="space-y-6">
      <Card className="anim-rise overflow-hidden">
        <div className="grid gap-0 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <div className="p-5">
            <div className="flex items-center gap-4">
              <span className="relative">
                <LearnerFace name={m.learner.name} photo={m.learner.photo} className="size-16 ring-4 ring-brand-soft" />
                <span className="absolute -bottom-1 -right-1 grid size-6 place-items-center rounded-full bg-brand text-white shadow-sm"><Sparkles className="size-3.5" /></span>
              </span>
              <div className="min-w-0 flex-1">
                <h2 className="text-xl font-semibold">{m.learner.name}</h2>
                <p className="text-sm text-muted-foreground">{m.learner.section}</p>
              </div>
              {overall != null && (
                <div className="hidden items-center gap-3 rounded-2xl bg-brand-soft px-3 py-2 sm:flex">
                  <Ring pct={overall} size={48} color={bandColor(overall)}><CountUp value={Math.round(overall)} /></Ring>
                  <div><p className="text-xs text-muted-foreground">Academic average</p><p className="text-sm font-semibold">{overall >= 75 ? 'Doing well' : overall >= 50 ? 'On the way' : 'Needs support'}</p></div>
                </div>
              )}
              {user.role !== 'GUARDIAN' && user.role !== 'STUDENT' && <Link to={`/learners/${m.learner.id}`}><Button variant="outline" size="sm">Full profile</Button></Link>}
            </div>
            {m.warnings.length > 0 && (
              <div className="anim-rise mt-4 flex gap-3 rounded-2xl bg-warning/10 p-3" style={stagger(1)}>
                <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-white text-warning shadow-sm"><AlertTriangle className="size-4 animate-pulse" /></span>
                <div className="min-w-0"><p className="text-[13px] font-semibold text-warning">Early warning</p><ul className="space-y-0.5 text-[13px]">{m.warnings.map((w) => <li key={w.text}>{w.text}</li>)}</ul></div>
              </div>
            )}
            <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {m.areas.map((a, i) => {
                const look = AREA_LOOK[a.id] ?? AREA_LOOK.academic
                return (
                  <div key={a.id} className="anim-rise lift group rounded-2xl border border-border/70 bg-card p-3" style={stagger(i + 1)} title={a.evidence}>
                    <div className="flex items-center gap-2.5">
                      <span className={cn('hover-wiggle grid size-9 place-items-center rounded-xl [&_svg]:size-[18px]', look.tile)}>{look.icon}</span>
                      <p className="flex-1 text-[13px] font-medium">{a.label}</p>
                      <p className="text-lg font-semibold tabular-nums">{a.value === null ? <span className="text-muted-foreground">—</span> : <><CountUp value={Math.round(a.value)} /><span className="text-[11px] font-normal text-muted-foreground">/100</span></>}</p>
                    </div>
                    <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-muted">{a.value !== null && <div className={cn('anim-fill h-full rounded-full', look.bar)} style={{ width: `${a.value}%`, ...stagger(i) }} />}</div>
                    <p className="mt-1.5 line-clamp-1 text-[11px] text-muted-foreground">{a.value === null ? 'Not recorded yet' : a.evidence}</p>
                  </div>
                )
              })}
            </div>
          </div>
          <div className="border-t border-border/70 bg-gradient-to-b from-brand-soft/60 to-transparent p-3 lg:border-s lg:border-t-0">
            <p className="px-2 pt-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">360° view</p>
            <ResponsiveContainer width="100%" height={270}>
              <RadarChart data={m.areas.map((a) => ({ area: a.label.replace(' & emotional', ''), value: a.value ?? 0 }))} outerRadius="72%">
                <PolarGrid stroke="var(--border-strong)" />
                <PolarAngleAxis dataKey="area" tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }} />
                <PolarRadiusAxis domain={[0, 100]} tick={false} axisLine={false} />
                <Radar dataKey="value" stroke="var(--brand)" fill="var(--brand)" fillOpacity={0.25} strokeWidth={2} dot={{ r: 3, fill: 'var(--brand)' }} animationDuration={900} />
              </RadarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </Card>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <section>
          <SectionHeading>{you ? 'Where to improve' : 'Where to focus'}</SectionHeading>
          {m.review && <div className="mb-3"><ReviewPanel learnerId={m.learner.id} firstName={m.learner.firstName} focus={m.focus} warnings={m.warnings} review={m.review} /></div>}
          {m.teacherNote && <Card className="mb-3 border-brand/30 bg-brand-soft/40 p-4"><p className="text-xs font-semibold uppercase tracking-wide text-brand">From the class teacher</p><p className="mt-1 text-sm">{m.teacherNote}</p></Card>}
          {m.pendingReview ? <Card><EmptyState icon={<Sparkles />} title="Being reviewed by the teacher" description="This week’s focus areas appear here once the class teacher has checked them. Subject and topic results below are already up to date." /></Card> : !m.focus.length ? <Card><EmptyState icon={<Sparkles />} title="No weak topics right now" description="Every assessed topic is at 65% or above. Keep it up!" /></Card> : (
            <div className="space-y-3">{m.focus.map((f, i) => (
              <Card key={f.topicId} className="anim-rise lift group overflow-hidden" style={stagger(i + 2)}>
                <div className="flex items-start gap-3 p-4">
                  <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-coral-soft text-xl">{SUBJECT_EMOJI.find(([re]) => re.test(f.subject))?.[1] ?? '📚'}</span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">{f.subject}</span>
                      <span className="rounded-full bg-coral-soft px-2 py-0.5 text-[11px] font-semibold text-coral">Focus {i + 1}</span>
                    </div>
                    <p className="mt-1 text-base font-semibold">{f.topic}</p>
                    <p className="text-xs text-muted-foreground">{f.evidence}</p>
                    <div className="mt-3 flex items-center gap-3">
                      <div className="relative h-2.5 flex-1 rounded-full bg-muted">
                        <div className="anim-fill h-full rounded-full bg-gradient-to-r from-coral/70 to-coral" style={{ width: `${f.pct}%`, ...stagger(i) }} />
                        {f.classAvg !== null && <span className="absolute -top-1 h-[18px] w-0.5 rounded bg-foreground/50" style={{ left: `${f.classAvg}%` }} title={`Class average ${Math.round(f.classAvg)}%`} />}
                      </div>
                      <span className="w-10 text-right text-sm font-semibold tabular-nums"><CountUp value={Math.round(f.pct)} />%</span>
                    </div>
                    {f.classAvg !== null && <p className="mt-1 text-[11px] text-muted-foreground">The line marks the class average ({Math.round(f.classAvg)}%)</p>}
                    <ul className="mt-3 space-y-1.5 rounded-2xl bg-warning/8 p-3">{f.tips.map((t) => <li key={t} className="flex gap-2 text-[13px]"><Lightbulb className="mt-0.5 size-3.5 shrink-0 text-warning" />{t}</li>)}</ul>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2 border-t border-border/70 bg-muted/30 px-4 py-3">
                  <Button size="sm" onClick={() => setPractice({ courseId: f.courseId, topicId: f.topicId, topic: f.topic })}><PlayCircle className="transition-transform group-hover:scale-110" />Practise now</Button>
                  <Link to="/learn"><Button size="sm" variant="outline"><BookOpen />Lessons</Button></Link>
                  {user.role === 'GUARDIAN' && <Link to="/communication?tab=messages&new=1"><Button size="sm" variant="ghost"><MessageCircle />Ask the teacher</Button></Link>}
                </div>
              </Card>))}</div>
          )}
        </section>
        <div className="space-y-4">
          <section>
            <SectionHeading>Strengths</SectionHeading>
            <Card className="anim-rise p-4" style={stagger(2)}>{!m.strengths.length ? <p className="text-sm text-muted-foreground">Strengths appear once more topics are assessed.</p> : (
              <ul className="space-y-2">{m.strengths.map((s, i) => (
                <li key={s.subject + s.topic} className="anim-pop group flex items-center gap-3 rounded-2xl bg-success/8 p-2.5" style={stagger(i + 4)}>
                  <span className="hover-wiggle grid size-9 place-items-center rounded-xl bg-white text-warning shadow-sm"><Star className="size-4 fill-warning" /></span>
                  <span className="min-w-0 flex-1"><span className="block truncate text-[13px] font-semibold">{s.topic}</span><span className="text-xs text-muted-foreground">{s.subject}{s.classAvg !== null ? ` · class ${Math.round(s.classAvg)}%` : ''}</span></span>
                  <span className="rounded-full bg-success px-2.5 py-1 text-xs font-semibold tabular-nums text-white"><CountUp value={Math.round(s.pct)} />%</span>
                </li>))}</ul>
            )}</Card>
          </section>
          <WeekCard learnerId={m.learner.id} />
        </div>
      </div>

      <section>
        <SectionHeading>Subjects and topics</SectionHeading>
        <div className="mb-3 flex flex-wrap gap-2 text-[11px]">{(['strong', 'developing', 'needs-work', 'none'] as const).map((b) => <span key={b} className={cn('rounded-full border px-2 py-0.5 font-medium', BAND_CLS[b])}>{BAND_LABEL[b]}{b === 'strong' ? ' 75%+' : b === 'developing' ? ' 50–74%' : b === 'needs-work' ? ' below 50%' : ''}</span>)}</div>
        <div className="grid gap-3 lg:grid-cols-2">{m.subjects.map((s, i) => <SubjectCard key={s.courseId} s={s} i={i} onPractise={(t) => setPractice({ courseId: s.courseId, topicId: t.id, topic: t.name })} />)}</div>
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <ActivitiesCard learnerId={m.learner.id} />
        <GoalsCard learnerId={m.learner.id} />
      </div>
      {practice && <PracticeDialog learnerId={m.learner.id} {...practice} onClose={() => setPractice(null)} />}
    </div>
  )
}

function SubjectCard({ s, i, onPractise }: { s: Mastery['subjects'][number]; i: number; onPractise: (t: TopicRow) => void }) {
  const [open, setOpen] = useState(false)
  const last = s.series.at(-1); const prev = s.series.at(-2)
  const delta = last && prev ? last.pct - prev.pct : null
  const shown = open ? s.topics : s.topics.filter((t) => t.pct !== null).slice(0, 8)
  return (
    <Card className="anim-rise lift group flex flex-col p-5" style={stagger(i)}>
      <div className="flex items-center gap-3">
        <span className="hover-wiggle grid size-11 shrink-0 place-items-center rounded-2xl bg-brand-soft text-2xl">{SUBJECT_EMOJI.find(([re]) => re.test(s.name))?.[1] ?? '📚'}</span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-semibold">{s.name}</p>
          <p className="text-xs text-muted-foreground">{s.pct === null ? 'Not assessed yet' : 'This year'}{s.classAvg !== null ? ` · class ${Math.round(s.classAvg)}%` : ''}</p>
        </div>
        {s.series.length > 1 && <Sparkline data={s.series.map((x) => x.pct)} className="hidden h-8 w-16 sm:block" />}
        {delta !== null && <Badge variant={delta >= 0 ? 'success' : 'danger'}>{delta >= 0 ? <ArrowUpRight className="size-3" /> : <ArrowDownRight className="size-3" />}{Math.abs(Math.round(delta))}</Badge>}
        {s.pct !== null && <Ring pct={s.pct} color={bandColor(s.pct)}><CountUp value={Math.round(s.pct)} /></Ring>}
      </div>
      <div className="mt-4 flex flex-1 flex-wrap content-start gap-1.5">{shown.map((t, k) => (
        <button key={t.id} onClick={() => t.band !== 'none' && onPractise(t)} title={`${t.name}: ${t.pct === null ? 'not assessed yet' : `${Math.round(t.pct)}%`}${t.classAvg !== null ? ` · class ${Math.round(t.classAvg)}%` : ''}${t.practice ? ` · ${t.practice} practice set(s)` : ''}\nClick to practise`}
          className={cn('anim-pop flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-transform hover:-translate-y-0.5 hover:shadow-sm', BAND_CLS[masteryBand(t.pct)])} style={stagger(k + i)}>
          <span className="max-w-40 truncate">{t.name}</span>{t.pct !== null && <span className="tabular-nums opacity-80">{Math.round(t.pct)}</span>}
          {t.prev !== null && t.last !== null && Math.abs(t.last - t.prev) >= 8 && (t.last > t.prev ? <TrendingUp className="size-3" /> : <ArrowDownRight className="size-3" />)}
        </button>))}</div>
      {s.topics.length > shown.length || open ? <button onClick={() => setOpen(!open)} className="mt-2 self-start text-xs font-medium text-brand hover:underline">{open ? 'Show fewer' : `Show all ${s.topics.length} topics (incl. not assessed)`}</button> : null}
      {s.series.length > 0 && (
        <div className="mt-4 flex flex-wrap gap-1.5 border-t border-border/70 pt-3">{s.series.map((x) => (
          <span key={x.name} className="rounded-lg bg-muted/60 px-2 py-1 text-[11px] text-muted-foreground">{x.name} <b className="tabular-nums text-foreground">{Math.round(x.pct)}%</b></span>))}
        </div>
      )}
      {s.estimated && <p className="mt-2 text-[11px] text-warning" title="Teachers have not entered question-wise marks for this subject yet, so each test total is spread across the topics it covered.">Topic results estimated from test totals</p>}
    </Card>
  )
}
