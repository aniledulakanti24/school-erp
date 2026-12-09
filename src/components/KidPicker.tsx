import { useQuery } from '@tanstack/react-query'
import { api } from '@/lib/api'
import type { Dashboard } from '@/lib/apiTypes'
import { useMe } from '@/lib/session'
import { ChildSwitcher, toSwitchKid, type SwitchKid } from './ChildSwitcher'

/** The children a parent (or the student themself) can switch between. */
export function useKids() {
  const { user } = useMe()
  const q = useQuery({ queryKey: ['dashboard'], queryFn: () => api.get<Dashboard>('/dashboard'), enabled: user.role === 'GUARDIAN' || user.role === 'STUDENT' })
  const d = q.data
  const kids: SwitchKid[] = d?.kind === 'guardian' ? d.children.map((c) => toSwitchKid(c.learner)) : d?.kind === 'student' ? [toSwitchKid(d.learner)] : []
  return { kids, loading: q.isLoading }
}

/** Photo circles on wide screens, a swipe card on phones; nothing for a single child. */
export function KidPicker({ kids, value, onChange }: { kids: SwitchKid[]; value: string; onChange: (id: string) => void }) {
  return <ChildSwitcher className="mb-4" kids={kids} value={value} onChange={onChange} />
}
