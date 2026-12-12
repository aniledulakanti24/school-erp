import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, ArrowRightLeft, Bus, CalendarCheck, Download, GraduationCap, IdCard, MessageSquare, Plus, Search, Upload, UserCog, UserPlus, Users } from 'lucide-react'
import { BulkBar, BulkMessageDialog } from '@/components/Bulk'
import { downloadFile, toCsv } from '@/lib/utils'
import type { BusRoute } from '@/types'
import { api, qs } from '@/lib/api'
import type { LearnerRow } from '@/lib/apiTypes'
import { errorMessage, useAcademics } from '@/lib/queries'
import { useFormat, useMe } from '@/lib/session'
import { LEVEL_ORDER } from '@/lib/frameworks'
import type { Guardian, Learner } from '@/types'
import { Badge, Button, Card, Dialog, EmptyState, Field, Input, PageHeader, Select, Skeleton, StatCard, Table, Tabs, Td, Th, useToast } from '@/components/ui'
import { LearnerFace } from '@/components/ChildSwitcher'

type Summary = { total: number; girls: number; boys: number; avgAttendance: number | null; low: number; watch: number; newThisYear: number; missingId: number }

export default function LearnersPage() {
  const { t } = useTranslation()
  const { user, tenant } = useMe()
  const f = useFormat()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const [q, setQ] = useState('')
  const [debounced, setDebounced] = useState('')
  const [level, setLevel] = useState('')
  const [programId, setProgramId] = useState('')
  const [sectionId, setSectionId] = useState('')
  const [page, setPage] = useState(1)
  const [att, setAtt] = useState<'' | 'low' | 'watch' | 'new'>('')
  const [campusId, setCampusId] = useState('')
  const isAdmin = user.role === 'INST_ADMIN'
  const academics = useAcademics()
  const [picked, setPicked] = useState<Map<string, LearnerRow>>(new Map())
  const [bulk, setBulk] = useState<null | 'message' | 'move' | 'route' | 'status'>(null)
  const clearPicked = () => setPicked(new Map())

  useEffect(() => {
    const id = setTimeout(() => setDebounced(q), 250)
    return () => clearTimeout(id)
  }, [q])
  useEffect(() => setPage(1), [debounced, level, programId, sectionId, att, campusId])

  const { data, isLoading } = useQuery({
    queryKey: ['learners', debounced, level, programId, sectionId, page, att, campusId],
    queryFn: () => api.get<{ items: LearnerRow[]; total: number; pageSize: number; summary: Summary }>(`/learners${qs({ q: debounced, level, programId, sectionId, page, att, campusId, status: 'ACTIVE' })}`),
    placeholderData: keepPreviousData,
  })

  const programs = useMemo(() => (academics.data?.programs ?? []).filter((p) => !level || p.level === level), [academics.data, level])
  const sections = useMemo(() => (academics.data?.sections ?? []).filter((s) => !programId || s.programId === programId), [academics.data, programId])
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1
  const pageRows = data?.items ?? []
  const allOnPage = pageRows.length > 0 && pageRows.every((l) => picked.has(l.id))
  const togglePage = () => setPicked((p) => { const n = new Map(p); pageRows.forEach((l) => (allOnPage ? n.delete(l.id) : n.set(l.id, l))); return n })
  const toggle = (l: LearnerRow) => setPicked((p) => { const n = new Map(p); if (n.has(l.id)) n.delete(l.id); else n.set(l.id, l); return n })
  const selectAllMatching = async () => {
    const all = await api.get<{ items: LearnerRow[] }>(`/learners${qs({ q: debounced, level, programId, sectionId, att, campusId, status: 'ACTIVE', pageSize: 5000 })}`)
    setPicked(new Map(all.items.map((l) => [l.id, l])))
  }
  const exportPicked = () => downloadFile('learners-selected.csv', toCsv([['Admission No', 'First name', 'Last name', 'Programme', 'Section', 'Parent', 'Parent phone', 'Attendance %'], ...[...picked.values()].map((l) => [l.admissionNo, l.firstName, l.lastName, l.programName, l.sectionName, l.guardians[0]?.name, l.guardians[0]?.phone, l.attendancePct])]), 'text/csv')

  function exportCsv() {
    if (!data) return
    const rows = [['Admission No', 'First name', 'Last name', 'Programme', 'Section', 'APAAR ID', 'Attendance %'],
      ...data.items.map((l) => [l.admissionNo, l.firstName, l.lastName, l.programName, l.sectionName, l.apaarId ?? '', String(l.attendancePct ?? '')])]
    const csv = rows.map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(',')).join('\n')
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }))
    a.download = `learners-${tenant?.subdomain}.csv`
    a.click()
  }

  return (
    <>
      <PageHeader
        title={t('nav.learners')}
        description={data ? `${f.number(data.total)} active learners${user.role === 'FACULTY' ? ' in sections you teach or supervise' : ''}` : undefined}
        actions={
          <>
            <Button variant="outline" onClick={exportCsv}><Download />CSV</Button>
            {isAdmin && <Link to="/import?type=learners"><Button variant="outline"><Upload />Import</Button></Link>}
            {isAdmin && <Button onClick={() => setParams({ new: '1' })}><Plus />{t('common.add')}</Button>}
          </>
        }
      />

      {data?.summary && (() => { const s = data.summary; return (
        <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard label="Active learners" value={f.number(s.total)} icon={<Users />} hint={`${f.number(s.girls)} girls · ${f.number(s.boys)} boys`} />
          <StatCard label="Average attendance" value={s.avgAttendance === null ? '—' : f.pct(s.avgAttendance)} icon={<CalendarCheck />} tone={s.avgAttendance !== null && s.avgAttendance < 85 ? 'warning' : 'success'} hint="Across the filtered learners" />
          <StatCard label="Below 75% attendance" value={f.number(s.low)} icon={<AlertTriangle />} tone={s.low ? 'danger' : 'success'} hint={`${f.number(s.watch)} more between 75% and 85%`} onClick={() => setAtt('low')} />
          {tenant?.country === 'IN' && s.missingId > 0
            ? <StatCard label="Missing APAAR / ABC ID" value={f.number(s.missingId)} icon={<IdCard />} tone="warning" hint="Needed for UDISE+ and the Academic Bank of Credits" />
            : <StatCard label="New this year" value={f.number(s.newThisYear)} icon={<UserPlus />} tone="info" hint="Enrolled since 1 April" onClick={() => setAtt('new')} />}
        </div>) })()}

      <Card className="mb-4 grid grid-cols-2 gap-2 p-3 sm:gap-3 sm:p-4 lg:grid-cols-4">
        <div className="relative col-span-2 sm:col-span-1">
          <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input className="ps-9" placeholder="Name, admission no, APAAR…" value={q} onChange={(e) => setQ(e.target.value)} aria-label={t('common.search')} />
        </div>
        <Select value={level} onChange={(e) => { setLevel(e.target.value); setProgramId(''); setSectionId('') }} aria-label={t('common.level')}>
          <option value="">{t('common.all')} — {t('common.level')}</option>
          {LEVEL_ORDER.filter((l) => tenant?.levels.includes(l)).map((l) => <option key={l} value={l}>{t(`levels.${l}`)}</option>)}
        </Select>
        <Select value={programId} onChange={(e) => { setProgramId(e.target.value); setSectionId('') }} aria-label={t('common.programme')}>
          <option value="">{t('common.all')} — {t('common.programme')}</option>
          {programs.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </Select>
        <Select value={sectionId} onChange={(e) => setSectionId(e.target.value)} aria-label={t('common.section')}>
          <option value="">{t('common.all')} — {t('common.section')}</option>
          {sections.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </Select>
      </Card>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        {!!tenant?.campuses?.length && <Select aria-label="Campus" className="w-auto" value={campusId} onChange={(e) => setCampusId(e.target.value)}><option value="">All campuses</option>{tenant.campuses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>}
        <Tabs value={att} onChange={setAtt} items={[
          { value: '', label: `All${data?.summary ? ` · ${f.number(data.summary.total)}` : ''}` },
          { value: 'low', label: `Below 75%${data?.summary ? ` · ${data.summary.low}` : ''}` },
          { value: 'watch', label: `75–85%${data?.summary ? ` · ${data.summary.watch}` : ''}` },
          { value: 'new', label: `New this year${data?.summary ? ` · ${data.summary.newThisYear}` : ''}` },
        ]} />
      </div>
      <Card>
        {isLoading ? (
          <div className="space-y-2 p-4">{Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-10" />)}</div>
        ) : !data?.items.length ? (
          <EmptyState icon={<GraduationCap />} title={t('common.noData')} />
        ) : (
          <>
            <Table>
              <thead>
                <tr>
                  {isAdmin && <Th className="w-10"><input type="checkbox" aria-label="Select all on this page" checked={allOnPage} onChange={togglePage} className="size-4 cursor-pointer accent-[var(--brand)]" /></Th>}
                  <Th>{t('common.name')}</Th><Th className="hidden sm:table-cell">Admission no.</Th><Th className="hidden md:table-cell">{t('common.programme')}</Th><Th>{t('common.section')}</Th>
                  <Th className="hidden xl:table-cell">{tenant?.country === 'IN' ? 'APAAR ID' : 'Nationality'}</Th><Th className="text-end">{t('nav.attendance')}</Th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((l) => (
                  <tr key={l.id} className="cursor-pointer hover:bg-muted/60" onClick={() => navigate(`/learners/${l.id}`)}>
                    {isAdmin && <Td className="w-10" onClick={(e) => e.stopPropagation()}><input type="checkbox" aria-label={`Select ${l.firstName} ${l.lastName}`} checked={picked.has(l.id)} onChange={() => toggle(l)} className="size-4 cursor-pointer accent-[var(--brand)]" /></Td>}
                    <Td>
                      <Link to={`/learners/${l.id}`} className="flex items-center gap-3" onClick={(e) => e.stopPropagation()}>
                        <LearnerFace name={`${l.firstName} ${l.lastName}`} photo={l.photo} />
                        <span>
                          <span className="block font-medium">{l.firstName} {l.lastName}</span>
                          <span className="block text-xs text-muted-foreground">{t(`levels.${l.level}`)}</span>
                        </span>
                      </Link>
                    </Td>
                    <Td className="hidden font-mono text-xs sm:table-cell">{l.admissionNo}</Td>
                    <Td className="hidden max-w-56 truncate md:table-cell">{l.programName}</Td>
                    <Td>{l.sectionName}</Td>
                    <Td className="hidden font-mono text-xs xl:table-cell">{tenant?.country === 'IN' ? l.apaarId ?? '—' : l.nationality}</Td>
                    <Td className="text-end">
                      {l.attendancePct === null ? <span className="text-muted-foreground">—</span> : (
                        <Badge variant={l.attendancePct >= 85 ? 'success' : l.attendancePct >= 75 ? 'warning' : 'danger'}>{f.pct(l.attendancePct)}</Badge>
                      )}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
            <div className="flex items-center justify-between gap-2 p-4 text-sm text-muted-foreground">
              <span>{page} / {pages}</span>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>{t('common.previous')}</Button>
                <Button variant="outline" size="sm" disabled={page >= pages} onClick={() => setPage(page + 1)}>{t('common.next')}</Button>
              </div>
            </div>
          </>
        )}
      </Card>

      {isAdmin && (
        <BulkBar count={picked.size} total={data?.total} onSelectAll={() => void selectAllMatching()} onClear={clearPicked}>
          <Button size="sm" variant="outline" onClick={() => setBulk('message')}><MessageSquare />Message parents</Button>
          <Button size="sm" variant="outline" onClick={() => setBulk('move')}><ArrowRightLeft />Move section</Button>
          <Button size="sm" variant="outline" onClick={() => setBulk('route')}><Bus />Bus route</Button>
          <Button size="sm" variant="outline" onClick={() => setBulk('status')}><UserCog />Status</Button>
          <Button size="sm" variant="outline" onClick={exportPicked}><Download />Export</Button>
        </BulkBar>
      )}
      {bulk === 'message' && <BulkMessageDialog learnerIds={[...picked.keys()]} onClose={() => setBulk(null)} />}
      {bulk === 'move' && <MoveDialog ids={[...picked.keys()]} onClose={() => setBulk(null)} onDone={clearPicked} />}
      {bulk === 'route' && <RouteDialog ids={[...picked.keys()]} onClose={() => setBulk(null)} onDone={clearPicked} />}
      {bulk === 'status' && <StatusDialog ids={[...picked.keys()]} onClose={() => setBulk(null)} onDone={clearPicked} />}
      {isAdmin && <AddLearnerDialog open={params.get('new') === '1'} onClose={() => setParams({})} />}
    </>
  )
}

function AddLearnerDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation()
  const { tenant } = useMe()
  const toast = useToast()
  const qc = useQueryClient()
  const academics = useAcademics()
  const empty = { firstName: '', lastName: '', gender: 'F', dob: '', programId: '', sectionId: '', apaarId: '', email: '', phone: '', address: '', gName: '', gRelation: 'Mother', gPhone: '', gEmail: '' }
  const [form, setForm] = useState(empty)
  const set = (k: keyof typeof empty) => (e: { target: { value: string } }) => setForm((x) => ({ ...x, [k]: e.target.value }))
  const program = academics.data?.programs.find((p) => p.id === form.programId)
  const adult = program && ['UG', 'PG', 'PHD', 'DIPLOMA'].includes(program.level)

  const m = useMutation({
    mutationFn: () => {
      const guardians: Guardian[] = form.gName ? [{ name: form.gName, relation: form.gRelation as Guardian['relation'], phone: form.gPhone, email: form.gEmail }] : []
      const body: Partial<Learner> = {
        firstName: form.firstName, lastName: form.lastName, gender: form.gender as Learner['gender'], dob: form.dob, sectionId: form.sectionId,
        apaarId: form.apaarId || undefined, email: form.email || undefined, phone: form.phone || undefined, address: form.address, guardians,
      }
      return api.post<Learner>('/learners', body)
    },
    onSuccess: (l) => {
      toast(`${l.firstName} enrolled · ${l.admissionNo}`)
      void qc.invalidateQueries({ queryKey: ['learners'] })
      void qc.invalidateQueries({ queryKey: ['academics'] })
      void qc.invalidateQueries({ queryKey: ['dashboard'] })
      setForm(empty)
      onClose()
    },
    onError: (e) => toast(errorMessage(e), 'error'),
  })

  const valid = form.firstName && form.dob && form.sectionId
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Enrol a learner"
      description="Creates a lifelong learner record. Admissions CRM (enquiry → offer) arrives in Phase 2."
      wide
      footer={<><Button variant="outline" onClick={onClose}>{t('common.cancel')}</Button><Button disabled={!valid} loading={m.isPending} onClick={() => m.mutate()}>{t('common.save')}</Button></>}
    >
      <form className="grid gap-4 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); if (valid) m.mutate() }}>
        <Field label="First name *">{(id) => <Input id={id} value={form.firstName} onChange={set('firstName')} required />}</Field>
        <Field label="Last name">{(id) => <Input id={id} value={form.lastName} onChange={set('lastName')} />}</Field>
        <Field label="Date of birth *">{(id) => <Input id={id} type="date" value={form.dob} onChange={set('dob')} required />}</Field>
        <Field label="Gender">{(id) => (
          <Select id={id} value={form.gender} onChange={set('gender')}>
            <option value="F">Female</option><option value="M">Male</option><option value="X">Non-binary / prefer not to say</option>
          </Select>
        )}</Field>
        <Field label={`${t('common.programme')} *`}>{(id) => (
          <Select id={id} value={form.programId} onChange={(e) => setForm((x) => ({ ...x, programId: e.target.value, sectionId: '' }))}>
            <option value="">—</option>
            {academics.data?.programs.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select>
        )}</Field>
        <Field label={`${t('common.section')} *`}>{(id) => (
          <Select id={id} value={form.sectionId} onChange={set('sectionId')} disabled={!form.programId}>
            <option value="">—</option>
            {academics.data?.sections.filter((s) => s.programId === form.programId).map((s) => <option key={s.id} value={s.id}>{s.name} ({s.learnerCount}/{s.capacity})</option>)}
          </Select>
        )}</Field>
        {tenant?.country === 'IN' && (
          <Field label="APAAR ID" hint="12-digit Automated Permanent Academic Account Registry ID">{(id) => <Input id={id} inputMode="numeric" maxLength={12} value={form.apaarId} onChange={set('apaarId')} />}</Field>
        )}
        {adult && <Field label="Email">{(id) => <Input id={id} type="email" value={form.email} onChange={set('email')} />}</Field>}
        <Field label="Address" className="sm:col-span-2">{(id) => <Input id={id} value={form.address} onChange={set('address')} />}</Field>

        <p className="text-sm font-semibold sm:col-span-2">{adult ? 'Emergency contact / sponsor' : 'Parent / guardian'}</p>
        <Field label="Name">{(id) => <Input id={id} value={form.gName} onChange={set('gName')} />}</Field>
        <Field label="Relation">{(id) => (
          <Select id={id} value={form.gRelation} onChange={set('gRelation')}>
            {['Mother', 'Father', 'Guardian', 'Spouse', 'Sponsor'].map((r) => <option key={r}>{r}</option>)}
          </Select>
        )}</Field>
        <Field label="Phone">{(id) => <Input id={id} type="tel" value={form.gPhone} onChange={set('gPhone')} />}</Field>
        <Field label="Email">{(id) => <Input id={id} type="email" value={form.gEmail} onChange={set('gEmail')} />}</Field>
        {!adult && <p className="text-xs text-muted-foreground sm:col-span-2">Verifiable parental consent is recorded for learners under 18 (DPDP Act 2023, GDPR-K, COPPA).</p>}
        <button type="submit" hidden />
      </form>
    </Dialog>
  )
}

function useBulkDone(onClose: () => void, onDone: () => void) {
  const qc = useQueryClient()
  const toast = useToast()
  return { ok: (msg: string) => { toast(msg, 'success'); void qc.invalidateQueries(); onDone(); onClose() }, fail: (e: unknown) => toast(errorMessage(e), 'error') }
}

function MoveDialog({ ids, onClose, onDone }: { ids: string[]; onClose: () => void; onDone: () => void }) {
  const academics = useAcademics()
  const [sectionId, setSectionId] = useState('')
  const done = useBulkDone(onClose, onDone)
  const m = useMutation({ mutationFn: () => api.post<{ moved: number; section: string }>('/bulk/learners/move', { learnerIds: ids, sectionId }), onSuccess: (r) => done.ok(`${r.moved} moved to ${r.section}`), onError: done.fail })
  const target = academics.data?.sections.find((s) => s.id === sectionId)
  return (
    <Dialog open onClose={onClose} title={`Move ${ids.length} learner${ids.length === 1 ? '' : 's'}`} description="For section changes or promotion. Roll numbers are added at the end of the new section."
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button disabled={!sectionId} loading={m.isPending} onClick={() => m.mutate()}>Move</Button></>}>
      <Field label="New section" hint={target ? `${target.learnerCount}/${target.capacity} places filled${target.learnerCount + ids.length > target.capacity ? ' · this will go over capacity' : ''}` : undefined}>{(id) => (
        <Select id={id} value={sectionId} onChange={(e) => setSectionId(e.target.value)}>
          <option value="">Choose…</option>
          {academics.data?.programs.map((p) => <optgroup key={p.id} label={p.name}>{academics.data!.sections.filter((s) => s.programId === p.id).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</optgroup>)}
        </Select>)}</Field>
    </Dialog>
  )
}

function RouteDialog({ ids, onClose, onDone }: { ids: string[]; onClose: () => void; onDone: () => void }) {
  const routes = useQuery({ queryKey: ['bus-routes'], queryFn: () => api.get<(BusRoute & { riderCount: number })[]>('/transport/routes') })
  const [routeId, setRouteId] = useState('')
  const [stop, setStop] = useState(0)
  const done = useBulkDone(onClose, onDone)
  const route = routes.data?.find((r) => r.id === routeId)
  const m = useMutation({
    mutationFn: async () => { for (const learnerId of ids) await api.put(`/transport/routes/${routeId}/riders`, { learnerId, stop }) ; return ids.length },
    onSuccess: (n) => done.ok(`${n} assigned to ${route?.name}. Parents can now track the bus.`), onError: done.fail,
  })
  return (
    <Dialog open onClose={onClose} title={`Assign ${ids.length} to a bus route`} description="A learner can be on one route only; this moves them from any other route."
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button disabled={!routeId} loading={m.isPending} onClick={() => m.mutate()}>Assign</Button></>}>
      <div className="space-y-3">
        <Field label="Route" hint={route ? `${route.riderCount}/${route.capacity} seats used${route.riderCount + ids.length > route.capacity ? ' · not enough seats' : ''}` : undefined}>{(id) => <Select id={id} value={routeId} onChange={(e) => { setRouteId(e.target.value); setStop(0) }}><option value="">Choose…</option>{routes.data?.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</Select>}</Field>
        {route && <Field label="Pick-up stop">{(id) => <Select id={id} value={stop} onChange={(e) => setStop(Number(e.target.value))}>{route.stops.slice(0, -1).map((s, i) => <option key={s.name} value={i}>{s.time} · {s.name}</option>)}</Select>}</Field>}
      </div>
    </Dialog>
  )
}

function StatusDialog({ ids, onClose, onDone }: { ids: string[]; onClose: () => void; onDone: () => void }) {
  const [status, setStatus] = useState<'ACTIVE' | 'ON_LEAVE' | 'WITHDRAWN'>('ON_LEAVE')
  const done = useBulkDone(onClose, onDone)
  const m = useMutation({ mutationFn: () => api.post<{ updated: number }>('/bulk/learners/status', { learnerIds: ids, status }), onSuccess: (r) => done.ok(`${r.updated} updated`), onError: done.fail })
  return (
    <Dialog open onClose={onClose} title={`Change status of ${ids.length}`} description="Withdrawn and on-leave learners drop out of registers and class lists; their records are kept."
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button variant={status === 'WITHDRAWN' ? 'destructive' : 'default'} loading={m.isPending} onClick={() => m.mutate()}>Apply</Button></>}>
      <Field label="Status">{(id) => <Select id={id} value={status} onChange={(e) => setStatus(e.target.value as typeof status)}><option value="ACTIVE">Active</option><option value="ON_LEAVE">On leave</option><option value="WITHDRAWN">Withdrawn (left the school)</option></Select>}</Field>
    </Dialog>
  )
}
