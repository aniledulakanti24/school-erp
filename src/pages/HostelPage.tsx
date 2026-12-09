import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { BedDouble, Building, Plus, Search, UserRound } from 'lucide-react'
import { api, qs } from '@/lib/api'
import type { LearnerRow } from '@/lib/apiTypes'
import { errorMessage } from '@/lib/queries'
import { useFormat, useMe } from '@/lib/session'
import { cn } from '@/lib/utils'
import type { HostelAllocation, HostelBlock } from '@/types'
import { Badge, Button, Card, CardHeader, CardTitle, Dialog, EmptyState, Field, Input, PageHeader, Progress, Skeleton, StatCard, Tabs, useToast } from '@/components/ui'

type Occupant = { allocationId: string; roomNo: string; bed: number; learnerId: string; name: string; section: string; from: string }
type BlockRow = HostelBlock & { beds: number; occupied: number; occupants: Occupant[] }
type Mine = HostelAllocation & { learnerName: string; block?: HostelBlock }

export default function HostelPage() {
  const { user } = useMe()
  const f = useFormat()
  const { data, isLoading } = useQuery({ queryKey: ['hostel'], queryFn: () => api.get<{ blocks: BlockRow[]; mine: Mine[] }>('/hostel') })
  const [blockId, setBlockId] = useState('')
  const [q, setQ] = useState('')
  const [bed, setBed] = useState<{ block: BlockRow; roomNo: string; bed: number; occ?: Occupant } | null>(null)
  const [adding, setAdding] = useState(false)
  const addBtn = user.role === 'INST_ADMIN' ? <Button onClick={() => setAdding(true)}><Plus />Add block</Button> : undefined
  if (isLoading || !data) return <Skeleton className="h-96" />
  if (user.role === 'STUDENT' || user.role === 'GUARDIAN') {
    return (
      <>
        <PageHeader title="Hostel" description="Your residence allocation" />
        {!data.mine.length ? <Card><EmptyState icon={<Building />} title="No hostel room allotted" description="Day scholar — contact the hostel office to apply for residence." /></Card> : (
          <div className="grid gap-4 md:grid-cols-2">
            {data.mine.map((m) => (
              <Card key={m.id} className="p-5">
                <p className="flex items-center gap-2 font-semibold"><BedDouble className="size-5 text-brand" />{m.block?.name}</p>
                <p className="mt-1 text-sm text-muted-foreground">{m.learnerName}</p>
                <p className="mt-3 text-3xl font-bold">Room {m.roomNo}<span className="text-base font-medium text-muted-foreground"> · bed {m.bed}</span></p>
                <p className="mt-2 text-sm">Warden: {m.block?.warden} · since {f.date(m.from)}</p>
              </Card>
            ))}
          </div>
        )}
      </>
    )
  }
  if (!data.blocks.length) return <><PageHeader title="Hostel" actions={addBtn} /><Card><EmptyState icon={<Building />} title="No residences configured" description="Boarding school or college? Add your first block to start allotting beds. Day schools can skip this module." action={addBtn} /></Card>{adding && <BlockDialog onClose={() => setAdding(false)} />}</>
  const block = data.blocks.find((b) => b.id === blockId) ?? data.blocks[0]
  const total = data.blocks.reduce((a, b) => a + b.beds, 0)
  const occ = data.blocks.reduce((a, b) => a + b.occupied, 0)
  const match = q.trim().toLowerCase()
  const floors = [...new Set(block.rooms.map((r) => r.floor))]
  return (
    <>
      <PageHeader title="Hostel" description="Residences, rooms and bed allocation" actions={addBtn} />
      <div className="mb-4 grid gap-4 sm:grid-cols-3">
        <StatCard label="Beds" value={total} icon={<BedDouble />} />
        <StatCard label="Occupied" value={occ} icon={<UserRound />} tone="success" hint={`${Math.round((occ / total) * 100)}% occupancy`} />
        <StatCard label="Vacant" value={total - occ} icon={<Building />} tone="info" />
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Tabs value={block.id} onChange={setBlockId} items={data.blocks.map((b) => ({ value: b.id, label: `${b.name} (${b.occupied}/${b.beds})` }))} />
        <div className="relative min-w-52 flex-1">
          <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input className="ps-9" placeholder="Find a resident…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Find a resident" />
        </div>
      </div>
      <Card>
        <CardHeader><CardTitle>{block.name}</CardTitle><span className="text-sm text-muted-foreground">Warden {block.warden} · {block.gender === 'M' ? 'Men' : block.gender === 'F' ? 'Women' : 'Mixed'}</span></CardHeader>
        <div className="space-y-5 p-5 pt-0">
          <Progress value={(block.occupied / block.beds) * 100} />
          {floors.map((fl) => (
            <div key={fl}>
              <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">Floor {fl}</p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-8">
                {block.rooms.filter((r) => r.floor === fl).map((r) => (
                  <div key={r.no} className="rounded-lg border border-border p-2">
                    <p className="mb-1.5 text-xs font-semibold">Room {r.no}</p>
                    <div className="flex flex-wrap gap-1">
                      {Array.from({ length: r.beds }).map((_, i) => {
                        const o = block.occupants.find((x) => x.roomNo === r.no && x.bed === i + 1)
                        const hit = match && o?.name.toLowerCase().includes(match)
                        return (
                          <button key={i} title={o ? `${o.name} (${o.section})` : 'Vacant — click to allot'} onClick={() => setBed({ block, roomNo: r.no, bed: i + 1, occ: o })}
                            className={cn('flex size-7 cursor-pointer items-center justify-center rounded-md text-[10px] font-semibold', o ? 'bg-brand text-brand-foreground' : 'border border-dashed border-border text-muted-foreground hover:bg-muted', hit && 'ring-2 ring-warning')}>
                            {o ? o.name.split(' ').map((p) => p[0]).join('').slice(0, 2) : i + 1}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </Card>
      {bed && <BedDialog sel={bed} admin={user.role === 'INST_ADMIN'} onClose={() => setBed(null)} />}
      {adding && <BlockDialog onClose={() => setAdding(false)} />}
    </>
  )
}

/** Set up a residence block: floors × rooms per floor × beds per room (boarding schools and colleges alike). */
function BlockDialog({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient()
  const toast = useToast()
  const [b, setB] = useState({ name: '', gender: 'M' as HostelBlock['gender'], warden: '', floors: 2, roomsPerFloor: 8, bedsPerRoom: 4 })
  const save = useMutation({ mutationFn: () => api.post<{ rooms: number }>('/hostel/blocks', b), onSuccess: (r) => { toast(`Block added with ${r.rooms} rooms`); void qc.invalidateQueries({ queryKey: ['hostel'] }); onClose() }, onError: (e) => toast(errorMessage(e), 'error') })
  const beds = b.floors * b.roomsPerFloor * b.bedsPerRoom
  return (
    <Dialog open onClose={onClose} title="Add residence block" description="Rooms are numbered by floor (101, 102 … 201 …)"
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button loading={save.isPending} onClick={() => save.mutate()}>Add block · {beds} beds</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Block name">{(id) => <Input id={id} placeholder="e.g. Boys’ hostel — Ganga" value={b.name} onChange={(e) => setB({ ...b, name: e.target.value })} />}</Field>
        <Field label="Warden">{(id) => <Input id={id} value={b.warden} onChange={(e) => setB({ ...b, warden: e.target.value })} />}</Field>
        <Field label="Residents">{(id) => <select id={id} className="h-9 w-full rounded-lg border border-border bg-card px-2 text-sm" value={b.gender} onChange={(e) => setB({ ...b, gender: e.target.value as HostelBlock['gender'] })}><option value="M">Boys</option><option value="F">Girls</option><option value="MIXED">Mixed (staff / juniors)</option></select>}</Field>
        <Field label="Floors">{(id) => <Input id={id} type="number" min={1} max={10} value={b.floors} onChange={(e) => setB({ ...b, floors: Number(e.target.value) })} />}</Field>
        <Field label="Rooms per floor">{(id) => <Input id={id} type="number" min={1} max={40} value={b.roomsPerFloor} onChange={(e) => setB({ ...b, roomsPerFloor: Number(e.target.value) })} />}</Field>
        <Field label="Beds per room">{(id) => <Input id={id} type="number" min={1} max={12} value={b.bedsPerRoom} onChange={(e) => setB({ ...b, bedsPerRoom: Number(e.target.value) })} />}</Field>
      </div>
    </Dialog>
  )
}

function BedDialog({ sel, admin, onClose }: { sel: { block: BlockRow; roomNo: string; bed: number; occ?: Occupant }; admin: boolean; onClose: () => void }) {
  const f = useFormat()
  const qc = useQueryClient()
  const toast = useToast()
  const [q, setQ] = useState('')
  const [debounced, setDebounced] = useState('')
  const [learnerId, setLearnerId] = useState('')
  useEffect(() => { const id = setTimeout(() => setDebounced(q), 250); return () => clearTimeout(id) }, [q])
  const learners = useQuery({ queryKey: ['learners', 'hostel', debounced], queryFn: () => api.get<{ items: LearnerRow[] }>(`/learners${qs({ q: debounced, pageSize: 8, status: 'ACTIVE' })}`), enabled: debounced.length >= 2 })
  const done = (msg: string) => { toast(msg); void qc.invalidateQueries({ queryKey: ['hostel'] }); onClose() }
  const allot = useMutation({ mutationFn: () => api.post<{ moved: boolean }>('/hostel/allocate', { blockId: sel.block.id, roomNo: sel.roomNo, bed: sel.bed, learnerId }), onSuccess: (r) => done(r.moved ? 'Resident moved to this bed' : 'Bed allotted'), onError: (e) => toast(errorMessage(e), 'error') })
  const vacate = useMutation({ mutationFn: () => api.post('/hostel/vacate', { allocationId: sel.occ!.allocationId }), onSuccess: () => done('Bed vacated'), onError: (e) => toast(errorMessage(e), 'error') })
  return (
    <Dialog open onClose={onClose} title={`${sel.block.name} · Room ${sel.roomNo} · Bed ${sel.bed}`}
      footer={sel.occ ? (admin && <Button variant="destructive" loading={vacate.isPending} onClick={() => vacate.mutate()}>Vacate bed</Button>) : (admin && <Button disabled={!learnerId} loading={allot.isPending} onClick={() => allot.mutate()}>Allot bed</Button>)}>
      {sel.occ ? (
        <div className="text-sm"><p className="text-lg font-semibold">{sel.occ.name}</p><p className="text-muted-foreground">{sel.occ.section} · since {f.date(sel.occ.from)}</p></div>
      ) : admin ? (
        <div className="space-y-3">
          <Field label="Find learner">{(id) => <Input id={id} autoFocus value={q} onChange={(e) => { setQ(e.target.value); setLearnerId('') }} />}</Field>
          <ul className="max-h-56 space-y-1 overflow-y-auto">{learners.data?.items.map((l) => <li key={l.id}><button onClick={() => setLearnerId(l.id)} className={cn('flex w-full cursor-pointer justify-between rounded-lg border px-3 py-2 text-start text-sm', learnerId === l.id ? 'border-brand bg-brand-soft' : 'border-border hover:bg-muted')}><span>{l.firstName} {l.lastName} <Badge variant="muted">{l.gender}</Badge></span><span className="text-xs text-muted-foreground">{l.sectionName}</span></button></li>)}</ul>
          <p className="text-xs text-muted-foreground">Residences are single-gender; a learner who already has a bed is moved here.</p>
        </div>
      ) : <p className="text-sm text-muted-foreground">Vacant bed.</p>}
    </Dialog>
  )
}
