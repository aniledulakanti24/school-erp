import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ChevronDown, ChevronRight, Eye, Lock, Mail, Phone, Search } from 'lucide-react'
import { api } from '@/lib/api'
import { useFormat, useMe } from '@/lib/session'
import { cn } from '@/lib/utils'
import { Avatar, Button, Card, Dialog, EmptyState, Input, PageHeader, Skeleton, Tabs, useToast } from '@/components/ui'
import { errorMessage } from '@/lib/queries'
import { CountUp, stagger } from '@/components/motion'

export type DirectoryRow = { id: string; name: string; employeeNo: string; designation: string; department: string; qualification: string; email: string; phone: string; joinedOn: string; subjects: string[]; periods: number; teaching: boolean; me: boolean }
type GroupBy = 'department' | 'subject' | 'type' | 'designation'
const GROUPS: { value: GroupBy; label: string }[] = [{ value: 'department', label: 'Department' }, { value: 'subject', label: 'Subject' }, { value: 'type', label: 'Teaching / non-teaching' }, { value: 'designation', label: 'Designation' }]

const useDirectory = () => useQuery({ queryKey: ['staff-directory'], queryFn: () => api.get<DirectoryRow[]>('/staff/directory'), staleTime: 60_000, retry: false })

const EMOJI_RULES: [RegExp, string][] = [
  [/social|history|geograph|civics|econ/i, '🌍'], [/computer|\bit\b|ict|artificial|coding/i, '💻'], [/math|numbers/i, '🔢'], [/physics|chem|bio|science|lab|evs/i, '🔬'],
  [/english|hindi|telugu|tamil|language|french|sanskrit|story/i, '📖'], [/\bart\b|music|dance|craft/i, '🎨'], [/sport|physical|\bpe\b/i, '⚽'],
  [/admin|office|account|finance/i, '🗂️'], [/pre-primary|primary|early/i, '🧸'], [/transport/i, '🚌'], [/non-teaching/i, '🗂️'], [/teaching/i, '👩‍🏫'],
]
const EMOJI = (s: string) => EMOJI_RULES.find(([re]) => re.test(s))?.[1] ?? '👥'

function groupOf(rows: DirectoryRow[], by: GroupBy) {
  const m = new Map<string, DirectoryRow[]>()
  const add = (k: string, r: DirectoryRow) => m.set(k, [...(m.get(k) ?? []), r])
  for (const r of rows) {
    if (by === 'department') add(r.department, r)
    else if (by === 'designation') add(r.designation || 'Staff', r)
    else if (by === 'type') add(r.teaching ? 'Teaching staff' : 'Non-teaching staff', r)
    else if (r.subjects.length) r.subjects.forEach((s) => add(s, r))
    else add('No subject assigned', r)
  }
  return [...m.entries()].sort((a, b) => (a[0] === 'No subject assigned' ? 1 : b[0] === 'No subject assigned' ? -1 : b[1].length - a[1].length || a[0].localeCompare(b[0])))
}

/** Total-employees card for HR and staff pages; opens the directory with the breakdowns. */
export function EmployeesCard({ className }: { className?: string }) {
  const q = useDirectory()
  if (q.isError) return null
  if (!q.data) return <Skeleton className={cn('h-24 rounded-2xl', className)} />
  const all = q.data
  const teaching = all.filter((r) => r.teaching).length
  const depts = new Set(all.map((r) => r.department)).size
  const subjects = new Set(all.flatMap((r) => r.subjects)).size
  return (
    <Link to="/staff/directory" className={cn('anim-rise lift group flex flex-wrap items-center gap-4 rounded-2xl bg-gradient-to-br from-brand-soft to-card p-4 ring-1 ring-brand/15 transition hover:ring-brand/40', className)}>
      <span className="grid size-12 place-items-center rounded-2xl bg-card text-2xl shadow-sm">👥</span>
      <div className="min-w-0">
        <p className="text-xs font-medium text-muted-foreground">Total employees</p>
        <p className="text-3xl font-semibold tabular-nums leading-tight"><CountUp value={all.length} /></p>
      </div>
      <div className="flex flex-1 flex-wrap gap-2 text-xs">
        {([['👩‍🏫', `${teaching} teaching`], ['🗂️', `${all.length - teaching} non-teaching`], ['🏢', `${depts} departments`], ['📚', `${subjects} subjects`]] as const).map(([e, t]) => <span key={t} className="rounded-full bg-card px-2.5 py-1 ring-1 ring-border/70">{e} {t}</span>)}
      </div>
      <span className="flex items-center gap-1 text-sm font-medium text-brand">See everyone<ChevronRight className="size-4 transition group-hover:translate-x-0.5 rtl:rotate-180" /></span>
    </Link>
  )
}

/** Staff directory for every role: everyone employed, grouped by department, subject, teaching type or designation. */
export default function StaffDirectoryPage() {
  const { user } = useMe()
  const q = useDirectory()
  const [params, setParams] = useSearchParams()
  const by = (GROUPS.some((g) => g.value === params.get('by')) ? params.get('by') : 'department') as GroupBy
  const [search, setSearch] = useState('')
  const [closed, setClosed] = useState<Set<string>>(new Set())
  const rows = useMemo(() => (q.data ?? []).filter((r) => !search || `${r.name} ${r.designation} ${r.department} ${r.subjects.join(' ')} ${r.employeeNo}`.toLowerCase().includes(search.toLowerCase())), [q.data, search])
  const groups = useMemo(() => groupOf(rows, by), [rows, by])
  const staffSide = user.role === 'INST_ADMIN' || user.role === 'FACULTY'
  const toggle = (k: string) => setClosed((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n })
  return (
    <>
      <PageHeader title={staffSide ? 'Staff directory' : 'Teachers & staff'} crumbs={staffSide ? [{ label: 'People' }, { label: 'Staff directory' }] : undefined} description="Everyone working at the school, by department, subject, teaching type or designation" actions={<AccessButton />} />
      {q.isError && <Card><EmptyState icon={<Lock />} title="The staff list isn’t shared with you" description="Only HR and the people your school chooses can see it. Ask the school office if you need someone’s contact." /></Card>}
      {!q.isError && <>
      <EmployeesCard className="mb-5" />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Tabs value={by} onChange={(v) => { setParams({ by: v }, { replace: true }); setClosed(new Set()) }} items={GROUPS} />
        <div className="relative ms-auto"><Search className="absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input aria-label="Search staff" placeholder="Name, subject, department…" className="w-64 ps-8" value={search} onChange={(e) => setSearch(e.target.value)} /></div>
      </div>
      {!q.data ? <Skeleton className="h-96" /> : !groups.length ? <Card><EmptyState title="No one matches" /></Card> : (
        <>
          <div className="-mx-1 mb-4 flex gap-2 overflow-x-auto px-1 pb-1">{groups.map(([k, list], i) => (
            <a key={k} href={`#g-${encodeURIComponent(k)}`} className="anim-rise flex shrink-0 items-center gap-1.5 rounded-full bg-card px-3 py-1.5 text-[13px] ring-1 ring-border hover:bg-muted" style={stagger(Math.min(i, 10))}>{EMOJI(k)} {k}<b className="tabular-nums">{list.length}</b></a>
          ))}</div>
          {by === 'subject' && <p className="mb-3 text-xs text-muted-foreground">A teacher who teaches more than one subject appears under each subject.</p>}
          <div className="space-y-3">{groups.map(([k, list]) => {
            const open = !closed.has(k)
            return (
              <Card key={k} id={`g-${encodeURIComponent(k)}`} className="scroll-mt-24 overflow-hidden">
                <button onClick={() => toggle(k)} aria-expanded={open} className="flex w-full cursor-pointer items-center gap-3 px-4 py-3 text-start hover:bg-muted/40">
                  <span className="grid size-9 place-items-center rounded-xl bg-brand-soft text-lg">{EMOJI(k)}</span>
                  <span className="flex-1 font-semibold">{k}</span>
                  <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-semibold tabular-nums">{list.length} {list.length === 1 ? 'person' : 'people'}</span>
                  <ChevronDown className={cn('size-4 text-muted-foreground transition', !open && '-rotate-90')} />
                </button>
                {open && <ul className="grid gap-px border-t border-border bg-border sm:grid-cols-2 xl:grid-cols-3">{list.map((r) => <Person key={r.id} r={r} />)}</ul>}
              </Card>
            )
          })}</div>
        </>
      )}
      </>}
    </>
  )
}

function Person({ r }: { r: DirectoryRow }) {
  const f = useFormat()
  return (
    <li className="flex gap-3 bg-card p-3.5">
      <Avatar name={r.name} className="size-10" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold">{r.name}{r.me && <span className="ms-1.5 rounded-full bg-brand-soft px-1.5 text-[10px] font-semibold text-brand">You</span>}</p>
        <p className="truncate text-xs text-muted-foreground">{r.designation} · {r.department}</p>
        {r.subjects.length > 0 && <div className="mt-1.5 flex flex-wrap gap-1">{r.subjects.slice(0, 4).map((s) => <span key={s} className="rounded-full bg-muted px-2 py-0.5 text-[11px]">{s}</span>)}{r.subjects.length > 4 && <span className="text-[11px] text-muted-foreground">+{r.subjects.length - 4}</span>}</div>}
        <p className="mt-1.5 truncate text-[11px] text-muted-foreground">{r.employeeNo}{r.qualification ? ` · ${r.qualification}` : ''} · since {f.date(r.joinedOn, { month: 'short', year: 'numeric' })}</p>
        <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-[12px]">
          {r.phone && <a href={`tel:${r.phone}`} className="flex items-center gap-1 text-brand hover:underline"><Phone className="size-3" />{r.phone}</a>}
          {r.email && <a href={`mailto:${r.email}`} className="flex min-w-0 items-center gap-1 truncate text-brand hover:underline"><Mail className="size-3 shrink-0" /><span className="truncate">{r.email}</span></a>}
        </div>
      </div>
    </li>
  )
}

type Access = { roles: ('FACULTY' | 'STUDENT' | 'GUARDIAN')[]; staffIds: string[]; staff: { id: string; name: string; designation: string; department: string }[] }
const ROLE_OPTIONS = [['FACULTY', '👩‍🏫', 'All teachers', 'Every teacher and staff member with a login'], ['STUDENT', '🎒', 'Students', 'Learners see names, subjects and contacts'], ['GUARDIAN', '👪', 'Parents', 'Parents see names, subjects and contacts']] as const

/** HR administrators choose who besides HR can open the staff list. Hidden for everyone else. */
function AccessButton() {
  const q = useQuery({ queryKey: ['staff-directory-access'], queryFn: () => api.get<Access>('/staff/directory/access'), retry: false })
  const [open, setOpen] = useState(false)
  if (!q.data) return null
  const a = q.data
  const summary = [...a.roles.map((r) => ({ FACULTY: 'teachers', STUDENT: 'students', GUARDIAN: 'parents' })[r]), a.staffIds.length ? `${a.staffIds.length} named` : ''].filter(Boolean).join(', ')
  return <>
    <Button variant="outline" onClick={() => setOpen(true)}><Eye />Who can see this<span className="rounded-full bg-muted px-2 text-[11px] font-normal text-muted-foreground">{summary ? `HR + ${summary}` : 'HR only'}</span></Button>
    {open && <AccessDialog a={a} onClose={() => setOpen(false)} />}
  </>
}

function AccessDialog({ a, onClose }: { a: Access; onClose: () => void }) {
  const qc = useQueryClient()
  const toast = useToast()
  const [roles, setRoles] = useState(a.roles)
  const [ids, setIds] = useState(a.staffIds)
  const [find, setFind] = useState('')
  const save = useMutation({ mutationFn: () => api.put('/staff/directory/access', { roles, staffIds: ids }), onSuccess: () => { toast('Access updated'); void qc.invalidateQueries({ queryKey: ['staff-directory-access'] }); onClose() }, onError: (e) => toast(errorMessage(e), 'error') })
  const flip = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v])
  const people = a.staff.filter((s) => !find || `${s.name} ${s.designation} ${s.department}`.toLowerCase().includes(find.toLowerCase()))
  return (
    <Dialog open onClose={onClose} title="Who can see the staff list" description="HR and administrators always can. Choose who else may open it." wide
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button loading={save.isPending} onClick={() => save.mutate()}>Save</Button></>}>
      <div className="mb-4 flex items-center gap-3 rounded-xl bg-brand-soft/60 px-3 py-2.5 text-sm"><Lock className="size-4 text-brand" /><span><b>Always:</b> principal, administrators and office roles with HR access</span></div>
      <p className="mb-2 text-sm font-semibold">Whole groups</p>
      <div className="mb-5 grid gap-2 sm:grid-cols-3">{ROLE_OPTIONS.map(([r, e, l, hint]) => (
        <label key={r} className={cn('flex cursor-pointer gap-2.5 rounded-xl border p-3 transition', roles.includes(r) ? 'border-brand bg-brand-soft' : 'border-border hover:bg-muted/50')}>
          <input type="checkbox" className="mt-0.5 accent-[var(--color-brand)]" checked={roles.includes(r)} onChange={() => setRoles(flip(roles, r))} />
          <span><span className="block text-sm font-medium">{e} {l}</span><span className="text-xs text-muted-foreground">{hint}</span></span>
        </label>
      ))}</div>
      <div className="mb-2 flex flex-wrap items-center gap-2"><p className="text-sm font-semibold">Specific staff <span className="font-normal text-muted-foreground">— e.g. heads of department, coordinators</span></p><span className="ms-auto text-xs text-muted-foreground">{ids.length} chosen</span></div>
      {roles.includes('FACULTY') ? <p className="rounded-xl bg-muted/50 px-3 py-2.5 text-[13px] text-muted-foreground">All teachers can already see it.</p> : <>
        <Input aria-label="Find staff" placeholder="Find by name or department…" className="mb-2" value={find} onChange={(e) => setFind(e.target.value)} />
        <ul className="max-h-64 space-y-1 overflow-y-auto">{people.map((s) => (
          <li key={s.id}><label className={cn('flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 text-sm hover:bg-muted', ids.includes(s.id) && 'bg-brand-soft/60')}>
            <input type="checkbox" className="accent-[var(--color-brand)]" checked={ids.includes(s.id)} onChange={() => setIds(flip(ids, s.id))} />
            <Avatar name={s.name} className="size-7 text-[10px]" /><span className="flex-1">{s.name}</span><span className="text-xs text-muted-foreground">{s.designation} · {s.department}</span>
          </label></li>
        ))}</ul>
      </>}
    </Dialog>
  )
}
