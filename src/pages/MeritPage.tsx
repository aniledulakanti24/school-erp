import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Download, ListOrdered, Play, Send, Trash2 } from 'lucide-react'
import { api } from '@/lib/api'
import { errorMessage, useAcademics } from '@/lib/queries'
import { useFormat } from '@/lib/session'
import { downloadFile } from '@/lib/utils'
import type { AllotmentRound, Program } from '@/types'
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, EmptyState, Input, PageHeader, Select, Skeleton, Table, Td, Th, useToast } from '@/components/ui'

type Row = { id: string; rank: number; number: string; name: string; category: string; seat: string; score: number; dob: string; stage: string }
type Round = Omit<AllotmentRound, 'allotted' | 'waitlist'> & { allotted: (AllotmentRound['allotted'][number] & { name: string })[]; waitlist: (AllotmentRound['waitlist'][number] & { name: string })[] }
type Data = { program: Program; seats: Record<string, number>; filled: Record<string, number>; merit: Row[]; rounds: Round[] }
const SEAT_LABEL: Record<string, string> = { OPEN: 'Open merit', OBC: 'OBC-NCL', SC: 'SC', ST: 'ST', EWS: 'EWS', RTE: 'RTE 12(1)(c)' }

/** Merit lists by entrance score and round-wise seat allotment with reservation (open seats first, then category seats). */
export default function MeritPage() {
  const f = useFormat()
  const qc = useQueryClient()
  const toast = useToast()
  const academics = useAcademics()
  const [params, setParams] = useSearchParams()
  const programs = academics.data?.programs ?? []
  const programId = params.get('program') || programs.find((p) => p.level === 'UG')?.id || programs[0]?.id || ''
  const q = useQuery({ queryKey: ['allotment', programId], queryFn: () => api.get<Data>(`/allotment/${programId}`), enabled: !!programId })
  const [seats, setSeats] = useState<Record<string, number> | null>(null)
  const matrix = seats ?? q.data?.seats ?? {}
  const refresh = () => { void qc.invalidateQueries({ queryKey: ['allotment', programId] }); void qc.invalidateQueries({ queryKey: ['approvals'] }) }
  const run = useMutation({ mutationFn: () => api.post(`/allotment/${programId}/run`, { seats: matrix }), onSuccess: () => { toast('Draft round ready — review it, then publish'); refresh() }, onError: (e) => toast(errorMessage(e), 'error') })
  const publish = useMutation({ mutationFn: (id: string) => api.post(`/allotment/rounds/${id}/publish`), onSuccess: () => { toast('Round published — offers sent to allotted applicants'); refresh(); void qc.invalidateQueries({ queryKey: ['admissions'] }) }, onError: (e) => toast(errorMessage(e), 'error') })
  const discard = useMutation({ mutationFn: (id: string) => api.del(`/allotment/rounds/${id}`), onSuccess: refresh })
  const d = q.data
  const draft = d?.rounds.find((r) => r.status === 'DRAFT')

  const exportList = () => {
    if (!d) return
    const rows = [['Rank', 'Application', 'Name', 'Category', 'Seat type', 'Score'], ...d.merit.map((m) => [m.rank, m.number, m.name, m.category, SEAT_LABEL[m.seat] ?? m.seat, m.score])]
    downloadFile(`merit-list-${d.program.code}.csv`, rows.map((r) => r.map((v) => `"${v}"`).join(',')).join('\r\n'), 'text/csv')
  }

  return (
    <>
      <PageHeader title="Merit lists & seat allotment" description="Rank assessed applicants, apply the seat matrix and publish allotment rounds"
        actions={<>
          <Select aria-label="Programme" className="w-auto min-w-56" value={programId} onChange={(e) => { setParams({ program: e.target.value }); setSeats(null) }}>{programs.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select>
          {d && d.merit.length > 0 && <Button variant="outline" onClick={exportList}><Download />Merit list</Button>}
        </>} />
      {!d ? <Skeleton className="h-96" /> : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
          <div className="space-y-4">
            {draft && <RoundCard r={draft} f={f} onPublish={() => publish.mutate(draft.id)} onDiscard={() => discard.mutate(draft.id)} busy={publish.isPending} />}
            <Card>
              <CardHeader><CardTitle className="flex items-center gap-2 text-base"><ListOrdered className="size-4" />Merit list · {d.merit.length} candidates</CardTitle></CardHeader>
              <CardContent className="overflow-x-auto p-0">
                {!d.merit.length ? <EmptyState title="No candidates awaiting allotment" description="Applicants appear here once their documents are verified and an entrance score is recorded." /> : (
                  <Table>
                    <thead><tr><Th>Rank</Th><Th>Applicant</Th><Th>Category</Th><Th className="text-end">Score</Th></tr></thead>
                    <tbody>{d.merit.map((m) => (
                      <tr key={m.id}><Td className="tabular-nums">{m.rank}</Td><Td><p className="font-medium">{m.name}</p><p className="text-xs text-muted-foreground">{m.number}</p></Td><Td><Badge variant={m.seat === 'OPEN' ? 'muted' : 'info'}>{m.category}</Badge></Td><Td className="text-end tabular-nums">{m.score}</Td></tr>
                    ))}</tbody>
                  </Table>
                )}
              </CardContent>
            </Card>
            {d.rounds.filter((r) => r.status === 'PUBLISHED').map((r) => <RoundCard key={r.id} r={r} f={f} />)}
          </div>
          <Card className="self-start">
            <CardHeader><CardTitle className="text-base">Seat matrix</CardTitle></CardHeader>
            <CardContent className="space-y-2">
              {Object.entries(matrix).map(([k, v]) => (
                <div key={k} className="flex items-center gap-2 text-sm">
                  <span className="flex-1">{SEAT_LABEL[k] ?? k}</span>
                  <span className="w-16 text-end text-xs text-muted-foreground">{d.filled[k] ?? 0} filled</span>
                  <Input aria-label={`${SEAT_LABEL[k] ?? k} seats`} type="number" min={0} className="w-20" value={v} onChange={(e) => setSeats({ ...matrix, [k]: Number(e.target.value) })} />
                </div>
              ))}
              <p className="pt-1 text-xs text-muted-foreground">Total intake {Object.values(matrix).reduce((a, x) => a + x, 0)}. Open seats are filled strictly by merit; reserved-category candidates who rank high enough take open seats, and the rest compete for their category seats. Ties go to the older applicant.</p>
              <Button className="w-full" loading={run.isPending} disabled={!!draft || !d.merit.length} onClick={() => run.mutate()}><Play />Run round {d.rounds.length + 1}</Button>
              {draft && <p className="text-xs text-warning">Publish or discard the draft round first.</p>}
            </CardContent>
          </Card>
        </div>
      )}
    </>
  )
}

function RoundCard({ r, f, onPublish, onDiscard, busy }: { r: Round; f: ReturnType<typeof useFormat>; onPublish?: () => void; onDiscard?: () => void; busy?: boolean }) {
  const bySeat = r.allotted.reduce<Record<string, number>>((a, x) => ({ ...a, [x.seat]: (a[x.seat] ?? 0) + 1 }), {})
  return (
    <Card className={r.status === 'DRAFT' ? 'border-warning/60' : ''}>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="text-base">Round {r.round} · {r.allotted.length} allotted · {r.waitlist.length} waitlisted</CardTitle>
          <div className="flex items-center gap-2">
            <Badge variant={r.status === 'DRAFT' ? 'warning' : 'success'}>{r.status === 'DRAFT' ? 'draft' : `published ${f.date(r.createdAt)}`}</Badge>
            {onDiscard && <Button size="sm" variant="ghost" onClick={onDiscard} aria-label="Discard draft"><Trash2 /></Button>}
            {onPublish && <Button size="sm" loading={busy} onClick={onPublish}><Send />Publish & send offers</Button>}
          </div>
        </div>
        <div className="mt-2 flex flex-wrap gap-1">{Object.entries(bySeat).map(([k, n]) => <Badge key={k} variant="outline">{SEAT_LABEL[k] ?? k}: {n}</Badge>)}</div>
      </CardHeader>
      <CardContent className="overflow-x-auto p-0">
        <Table>
          <thead><tr><Th>Rank</Th><Th>Applicant</Th><Th>Category</Th><Th>Seat</Th><Th className="text-end">Score</Th></tr></thead>
          <tbody>{r.allotted.map((a) => <tr key={a.applicationId}><Td className="tabular-nums">{a.rank}</Td><Td className="font-medium">{a.name}</Td><Td>{a.category}</Td><Td><Badge variant={a.seat === 'OPEN' ? 'success' : 'info'}>{SEAT_LABEL[a.seat] ?? a.seat}</Badge></Td><Td className="text-end tabular-nums">{a.score}</Td></tr>)}</tbody>
        </Table>
      </CardContent>
    </Card>
  )
}
