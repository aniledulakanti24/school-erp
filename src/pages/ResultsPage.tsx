import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { api } from '@/lib/api'
import type { Dashboard } from '@/lib/apiTypes'
import { useMe } from '@/lib/session'
import { PageHeader, Skeleton } from '@/components/ui'
import { ChildSwitcher, toSwitchKid } from '@/components/ChildSwitcher'
import { ReportCardView } from '@/components/ReportCardView'
import { HpcCard } from '@/components/HpcCard'

/** Report cards for a learner (own) or a guardian (choose a child). */
export default function ResultsPage() {
  const { user, tenant } = useMe()
  const dash = useQuery({ queryKey: ['dashboard'], queryFn: () => api.get<Dashboard>('/dashboard'), enabled: user.role === 'GUARDIAN' })
  const children = dash.data?.kind === 'guardian' ? dash.data.children.map((c) => toSwitchKid(c.learner)) : []
  const [childId, setChildId] = useState<string | null>(null)
  const learnerId = user.role === 'STUDENT' ? user.personId : childId ?? children[0]?.id

  return (
    <>
      <PageHeader title="Results" description="Published assessments and term progress" />
      {user.role === 'GUARDIAN' && children.length > 1 && (
        <ChildSwitcher className="mb-4" kids={children} value={learnerId ?? ''} onChange={setChildId} />
      )}
      {learnerId ? <ReportCardView learnerId={learnerId} /> : <Skeleton className="h-96" />}
      {learnerId && tenant?.type === 'SCHOOL' && <div className="mt-6"><HpcCard learnerId={learnerId} /></div>}
    </>
  )
}
