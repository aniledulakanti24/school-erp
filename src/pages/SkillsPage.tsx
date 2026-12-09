import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Briefcase, Compass, Target } from 'lucide-react'
import { api } from '@/lib/api'
import type { Dashboard } from '@/lib/apiTypes'
import { useAcademics } from '@/lib/queries'
import { useMe } from '@/lib/session'
import type { Skill } from '@/types'
import { Badge, Card, CardContent, CardHeader, CardTitle, EmptyState, Input, PageHeader, Progress, Select, Skeleton } from '@/components/ui'
import { ChildSwitcher, toSwitchKid } from '@/components/ChildSwitcher'

type Profile = { learner: { id: string; name: string; level: string }; cgpa: number | null; profile: (Skill & { level: number | null; evidence: string[] })[]; drives: { id: string; company: string; role: string; readiness: number; required: string[]; gaps: string[]; cgpaOk: boolean; minCgpa: number; courses: string[] }[] }
type Cohort = (Skill & { avg: number | null; n: number; below60: number })[]

/** Skills graph (NSQF / ESCO-style): each learner's skills from their results, job readiness per open drive, and the courses that close gaps. */
export default function SkillsPage() {
  const { user } = useMe()
  const dash = useQuery({ queryKey: ['dashboard'], queryFn: () => api.get<Dashboard>('/dashboard'), enabled: user.role === 'GUARDIAN' })
  const kids = dash.data?.kind === 'guardian' ? dash.data.children.map((c) => c.learner) : []
  const [pick, setPick] = useState('')
  const staff = user.role === 'INST_ADMIN' || user.role === 'FACULTY'
  const learnerId = user.role === 'STUDENT' ? 'me' : user.role === 'GUARDIAN' ? pick || kids[0]?.id : pick
  return (
    <>
      <PageHeader title="Skills & career readiness" description="Skills inferred from results across every course, matched to open placement drives" />
      {staff && <CohortView onPick={setPick} />}
      {user.role === 'GUARDIAN' && <ChildSwitcher className="mb-4" kids={kids.map(toSwitchKid)} value={learnerId ?? ''} onChange={setPick} />}
      {learnerId ? <LearnerSkills id={learnerId} /> : staff ? null : <Skeleton className="h-64" />}
    </>
  )
}

function CohortView({ onPick }: { onPick: (id: string) => void }) {
  const academics = useAcademics()
  const programs = academics.data?.programs ?? []
  const [programId, setProgramId] = useState('')
  const [q, setQ] = useState('')
  const cohort = useQuery({ queryKey: ['skills-cohort', programId], queryFn: () => api.get<Cohort>(`/skills-cohort${programId ? `?programId=${programId}` : ''}`) })
  const search = useQuery({ queryKey: ['skills-search', q], queryFn: () => api.get<{ items: { id: string; firstName: string; lastName: string; admissionNo: string }[] }>(`/learners?q=${encodeURIComponent(q)}&pageSize=8`), enabled: q.length >= 2 })
  return (
    <Card className="mb-4">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-base"><Compass className="size-4" />Cohort skills</CardTitle>
          <Select aria-label="Programme" className="w-auto" value={programId} onChange={(e) => setProgramId(e.target.value)}><option value="">All programmes</option>{programs.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {!cohort.data ? <Skeleton className="h-32" /> : !cohort.data.length ? <p className="text-sm text-muted-foreground">No results recorded yet.</p> : (
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{cohort.data.map((s) => (
            <div key={s.id} className="rounded-lg border border-border p-3 text-sm"><div className="flex justify-between"><span className="font-medium">{s.name}</span><span className="tabular-nums">{s.avg}%</span></div><Progress value={s.avg ?? 0} className="mt-1" tone={(s.avg ?? 0) >= 70 ? 'success' : (s.avg ?? 0) >= 55 ? 'brand' : 'warning'} /><p className="mt-1 text-xs text-muted-foreground">{s.n} learners · {s.below60} below 60% · {s.framework}</p></div>
          ))}</div>
        )}
        <div>
          <Input aria-label="Find a learner" placeholder="Open a learner’s profile — type a name" value={q} onChange={(e) => setQ(e.target.value)} />
          <div className="mt-2 flex flex-wrap gap-2">{search.data?.items.map((l) => <button key={l.id} onClick={() => onPick(l.id)} className="cursor-pointer rounded-full border border-border px-3 py-1 text-sm hover:bg-muted">{l.firstName} {l.lastName}</button>)}</div>
        </div>
      </CardContent>
    </Card>
  )
}

function LearnerSkills({ id }: { id: string }) {
  const q = useQuery({ queryKey: ['skills', id], queryFn: () => api.get<Profile>(`/skills/${id}`) })
  if (!q.data) return <Skeleton className="h-64" />
  const d = q.data
  const known = d.profile.filter((s) => s.level !== null).sort((a, b) => b.level! - a.level!)
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <Card>
        <CardHeader><CardTitle className="text-base">{d.learner.name} · skills{d.cgpa !== null ? ` · CGPA ${d.cgpa}` : ''}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {!known.length ? <EmptyState title="No graded courses yet" /> : known.map((s) => (
            <div key={s.id} className="text-sm">
              <div className="flex justify-between"><span>{s.name} <Badge variant="muted" className="ms-1">{s.group.toLowerCase()}</Badge></span><span className="tabular-nums">{s.level}%</span></div>
              <Progress value={s.level!} className="mt-1" tone={s.level! >= 75 ? 'success' : s.level! >= 60 ? 'brand' : 'warning'} />
              <p className="mt-0.5 text-xs text-muted-foreground">From {s.evidence.join(', ')}</p>
            </div>
          ))}
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle className="flex items-center gap-2 text-base"><Briefcase className="size-4" />Job readiness</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {!d.drives.length ? <p className="text-sm text-muted-foreground">No open drives for this programme. Readiness appears when placement drives open.</p> : d.drives.map((x) => (
            <div key={x.id} className="rounded-lg border border-border p-3 text-sm">
              <div className="flex items-center justify-between gap-2"><span className="font-medium">{x.company} · {x.role}</span><Badge variant={x.readiness >= 75 ? 'success' : x.readiness >= 55 ? 'info' : 'warning'}>{x.readiness}% ready</Badge></div>
              <p className="mt-1 text-xs text-muted-foreground">Needs: {x.required.join(', ')}{!x.cgpaOk && ` · CGPA ${x.minCgpa}+ required`}</p>
              {x.gaps.length > 0 && <p className="mt-1 flex items-start gap-1 text-xs"><Target className="mt-0.5 size-3 shrink-0 text-warning" />Close the gap in {x.gaps.join(', ')}{x.courses.length ? ` — focus on ${x.courses.join(', ')}` : ''}</p>}
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  )
}
