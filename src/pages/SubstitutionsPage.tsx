import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Repeat } from 'lucide-react'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/queries'
import { useFormat, useMe } from '@/lib/session'
import type { Staff, Substitution } from '@/types'
import { Badge, Card, EmptyState, PageHeader, Select, Skeleton, Table, Td, Th, useToast } from '@/components/ui'

type Row = Substitution & { absentName: string | null; substituteName: string | null; section?: string; course?: string }

/** Cover plan generated when leave is approved: qualified, free teachers first; nothing left uncovered silently. */
export default function SubstitutionsPage() {
  const { user } = useMe()
  const f = useFormat()
  const qc = useQueryClient()
  const toast = useToast()
  const q = useQuery({ queryKey: ['subs'], queryFn: () => api.get<Row[]>('/substitutions') })
  const staff = useQuery({ queryKey: ['staff-list'], queryFn: () => api.get<{ items: Staff[] } | Staff[]>('/staff'), enabled: user.role === 'INST_ADMIN' })
  const people = Array.isArray(staff.data) ? staff.data : staff.data?.items ?? []
  const set = useMutation({ mutationFn: ({ id, substituteId }: { id: string; substituteId: string | null }) => api.patch(`/substitutions/${id}`, { substituteId }), onSuccess: () => void qc.invalidateQueries({ queryKey: ['subs'] }), onError: (e) => toast(errorMessage(e), 'error') })
  const rows = q.data ?? []
  const gaps = rows.filter((r) => !r.substituteId).length
  return (
    <>
      <PageHeader title={user.role === 'INST_ADMIN' ? 'Substitutions' : 'My cover duties'} description={user.role === 'INST_ADMIN' ? `Generated automatically when leave is approved${gaps ? ` · ${gaps} period(s) still need cover` : ''}` : 'Classes you are covering, and who covers yours'} />
      {!q.data ? <Skeleton className="h-64" /> : !rows.length ? <Card><EmptyState icon={<Repeat />} title="No substitutions coming up" description="Approve a leave request and its periods are covered here." /></Card> : (
        <Card className="overflow-x-auto">
          <Table>
            <thead><tr><Th>Date</Th><Th>Period</Th><Th>Class</Th><Th>Absent</Th><Th>Covered by</Th><Th className="hidden md:table-cell">Why</Th></tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r.id}>
                <Td className="whitespace-nowrap">{f.date(r.date, { weekday: 'short', day: 'numeric', month: 'short' })}</Td><Td>P{r.period}</Td><Td>{r.section} · {r.course}</Td><Td>{r.absentName}</Td>
                <Td>{user.role === 'INST_ADMIN' ? (
                  <Select aria-label="Substitute" className={`w-auto ${!r.substituteId ? 'border-danger' : ''}`} value={r.substituteId ?? ''} onChange={(e) => set.mutate({ id: r.id, substituteId: e.target.value || null })}>
                    <option value="">— not covered —</option>{people.filter((p) => p.id !== r.absentStaffId).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </Select>
                ) : r.substituteName ?? <Badge variant="danger">not covered</Badge>}</Td>
                <Td className="hidden text-xs text-muted-foreground md:table-cell">{r.reason}</Td>
              </tr>
            ))}</tbody>
          </Table>
        </Card>
      )}
    </>
  )
}
