import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { CheckCircle2, Circle } from 'lucide-react'
import { api } from '@/lib/api'
import { useAcademics } from '@/lib/queries'
import { useMe } from '@/lib/session'
import { cn } from '@/lib/utils'
import { Badge, Card, EmptyState, PageHeader, Select, Skeleton } from '@/components/ui'
import { HpcCard } from '@/components/HpcCard'

type Row = { learnerId: string; name: string; rollNo: number; teacherDone: number; selfDone: boolean; parentDone: boolean }

/** Teachers fill the Holistic Progress Card for each learner of a section. */
export default function HpcPage() {
  const { user, tenant } = useMe()
  const academics = useAcademics()
  const mySections = useQuery({ queryKey: ['my-sections', user.personId], queryFn: () => api.get<{ slots: { sectionId: string }[] }>(`/timetable?staffId=${user.personId}`), enabled: user.role === 'FACULTY' })
  const allowed = new Set(mySections.data?.slots.map((s) => s.sectionId))
  const sections = (academics.data?.sections ?? []).filter((s) => s.learnerCount > 0 && (user.role === 'INST_ADMIN' || allowed.has(s.id) || s.classTeacherId === user.personId) && academics.data?.programs.find((p) => p.id === s.programId)?.level !== 'PRE_PRIMARY')
    .sort((a, b) => Number(b.classTeacherId === user.personId) - Number(a.classTeacherId === user.personId))
  const [sectionId, setSectionId] = useState('')
  const current = sectionId || sections[0]?.id || ''
  const list = useQuery({ queryKey: ['hpc-section', current], queryFn: () => api.get<{ term: string; learners: Row[] }>(`/hpc/section/${current}`), enabled: !!current })
  const [learnerId, setLearnerId] = useState('')
  if (tenant?.type !== 'SCHOOL') return <><PageHeader title="Holistic Progress Card" /><Card><EmptyState title="For school learners" description="Colleges and universities use grade cards and transcripts instead." /></Card></>
  const pick = learnerId || list.data?.learners[0]?.learnerId || ''
  return (
    <>
      <PageHeader title="Holistic Progress Card" description={`NEP 2020 360° assessment — teacher, self and parent voices · ${list.data?.term ?? ''}`}
        actions={<Select className="w-auto min-w-48" value={current} onChange={(e) => { setSectionId(e.target.value); setLearnerId('') }} aria-label="Section">{sections.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>} />
      <div className="grid gap-4 lg:grid-cols-[260px_minmax(0,1fr)]">
        <Card className="self-start">
          {!list.data ? <Skeleton className="m-3 h-64" /> : (
            <ul className="max-h-[70vh] divide-y divide-border overflow-y-auto">
              {list.data.learners.map((l) => (
                <li key={l.learnerId}>
                  <button onClick={() => setLearnerId(l.learnerId)} className={cn('flex w-full cursor-pointer items-center gap-2 px-3 py-2.5 text-start text-sm hover:bg-muted', pick === l.learnerId && 'bg-brand-soft')}>
                    {l.teacherDone >= 6 ? <CheckCircle2 className="size-4 shrink-0 text-success" /> : <Circle className="size-4 shrink-0 text-muted-foreground" />}
                    <span className="flex-1 truncate">{l.rollNo}. {l.name}</span>
                    {l.selfDone && <Badge variant="muted">self</Badge>}
                    {l.parentDone && <Badge variant="muted">parent</Badge>}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>
        {pick ? <HpcCard key={pick} learnerId={pick} /> : <Card><EmptyState title="Choose a learner" /></Card>}
      </div>
    </>
  )
}
