import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Copy, KeyRound, Plus, ShieldCheck, Trash2, UserPlus, Users } from 'lucide-react'
import { api } from '@/lib/api'
import { errorMessage, useStaff } from '@/lib/queries'
import { levelOf, MODULES, ROLE_TEMPLATES, type Level } from '@/lib/permissions'
import { cn } from '@/lib/utils'
import type { StaffRole } from '@/types'
import { Badge, Button, Card, CardHeader, CardTitle, Dialog, EmptyState, Field, Input, PageHeader, Select, Skeleton, StatCard, Tabs, useToast } from '@/components/ui'

type RoleRow = StaffRole & { users: number }
type SignIn = { id: string; name: string; email: string; title: string; roleId: string | null; active: boolean; you: boolean }
const LV: { v: Level; label: string; tone: string }[] = [{ v: 'none', label: 'No access', tone: 'text-muted-foreground' }, { v: 'view', label: 'View', tone: 'text-info' }, { v: 'manage', label: 'Manage', tone: 'text-success' }]

/** Who can use the admin console and what each office role may see or change. Enforced on every request. */
export default function RolesPage() {
  const [tab, setTab] = useState<'people' | 'roles'>('people')
  const roles = useQuery({ queryKey: ['roles'], queryFn: () => api.get<RoleRow[]>('/roles') })
  const users = useQuery({ queryKey: ['users'], queryFn: () => api.get<SignIn[]>('/users') })
  return (
    <>
      <PageHeader title="Roles & permissions" crumbs={[{ label: 'Settings', to: '/settings' }, { label: 'Roles & permissions' }]} description="Give office staff only the access their job needs. Every change is checked by the server and written to the audit log." />
      {roles.data && users.data && (
        <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard label="Admin-console sign-ins" value={users.data.length} icon={<Users />} hint={`${users.data.filter((u) => !u.active).length} disabled`} />
          <StatCard label="Full access" value={users.data.filter((u) => !u.roleId).length} icon={<ShieldCheck />} tone="warning" hint="principal / owner — keep this small" />
          <StatCard label="Roles" value={roles.data.length} icon={<KeyRound />} tone="info" hint={`${roles.data.filter((r) => r.users).length} in use`} />
          <StatCard label="Teachers" value="Automatic" icon={<UserPlus />} hint="see only the classes they teach" />
        </div>
      )}
      <Tabs className="mb-4" value={tab} onChange={setTab} items={[{ value: 'people', label: 'People' }, { value: 'roles', label: 'Roles' }]} />
      {!roles.data || !users.data ? <Skeleton className="h-96" /> : tab === 'people' ? <People users={users.data} roles={roles.data} /> : <Roles roles={roles.data} />}
    </>
  )
}

function People({ users, roles }: { users: SignIn[]; roles: RoleRow[] }) {
  const qc = useQueryClient()
  const toast = useToast()
  const [adding, setAdding] = useState(false)
  const patch = useMutation({ mutationFn: ({ id, ...b }: { id: string; roleId?: string | null; active?: boolean }) => api.patch(`/users/${id}`, b), onSuccess: () => { toast('Access updated', 'success'); void qc.invalidateQueries({ queryKey: ['users'] }); void qc.invalidateQueries({ queryKey: ['roles'] }) }, onError: (e) => toast(errorMessage(e), 'error') })
  return (
    <Card className="overflow-hidden">
      <CardHeader><CardTitle>Admin-console sign-ins</CardTitle><Button size="sm" onClick={() => setAdding(true)}><UserPlus />Give access</Button></CardHeader>
      <table className="w-full text-[13px]">
        <thead className="bg-muted/50 text-xs text-muted-foreground"><tr><th className="px-4 py-2 text-start font-medium">Person</th><th className="px-2 py-2 text-start font-medium">Role</th><th className="px-4 py-2 text-end font-medium">Sign-in</th></tr></thead>
        <tbody className="divide-y divide-border">{users.map((u) => (
          <tr key={u.id} className={cn(!u.active && 'opacity-60')}>
            <td className="px-4 py-2"><p className="font-medium">{u.name}{u.you && <Badge variant="muted" className="ms-2">you</Badge>}</p><p className="text-xs text-muted-foreground">{u.title} · {u.email}</p></td>
            <td className="px-2 py-2">{u.you ? <Badge variant="warning">{u.roleId ? roles.find((r) => r.id === u.roleId)?.name : 'Full access'}</Badge> : (
              <Select aria-label={`Role for ${u.name}`} className="w-56" value={u.roleId ?? ''} onChange={(e) => patch.mutate({ id: u.id, roleId: e.target.value || null })}>
                <option value="">Full access (principal / owner)</option>{roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
              </Select>)}</td>
            <td className="px-4 py-2 text-end">{!u.you && <Button size="sm" variant="ghost" className={u.active ? 'text-danger' : ''} onClick={() => patch.mutate({ id: u.id, active: !u.active })}>{u.active ? 'Disable' : 'Enable'}</Button>}</td>
          </tr>))}</tbody>
      </table>
      {adding && <GiveAccess roles={roles} users={users} onClose={() => setAdding(false)} />}
    </Card>
  )
}

function GiveAccess({ roles, users, onClose }: { roles: RoleRow[]; users: SignIn[]; onClose: () => void }) {
  const qc = useQueryClient()
  const toast = useToast()
  const staff = useStaff()
  const [b, setB] = useState({ staffId: '', roleId: roles.find((r) => r.template === 'accountant')?.id ?? '', title: '' })
  const taken = new Set(users.map((u) => u.email))
  const m = useMutation({ mutationFn: () => api.post<{ invite: string }>('/users', { ...b, roleId: b.roleId || null }), onSuccess: (r) => { toast(r.invite, 'success'); void qc.invalidateQueries({ queryKey: ['users'] }); onClose() }, onError: (e) => toast(errorMessage(e), 'error') })
  return (
    <Dialog open onClose={onClose} title="Give admin-console access" description="For office staff. Teachers already have their teaching workspace."
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button disabled={!b.staffId} loading={m.isPending} onClick={() => m.mutate()}>Give access</Button></>}>
      <div className="space-y-3">
        <Field label="Staff member">{(id) => <Select id={id} value={b.staffId} onChange={(e) => setB({ ...b, staffId: e.target.value })}><option value="">Choose…</option>{staff.data?.filter((s) => !taken.has(s.email)).map((s) => <option key={s.id} value={s.id}>{s.name} · {s.designation}</option>)}</Select>}</Field>
        <Field label="Role">{(id) => <Select id={id} value={b.roleId} onChange={(e) => setB({ ...b, roleId: e.target.value })}>{roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}<option value="">Full access (principal / owner)</option></Select>}</Field>
        <Field label="Job title (optional)">{(id) => <Input id={id} value={b.title} onChange={(e) => setB({ ...b, title: e.target.value })} placeholder="e.g. Senior accountant" />}</Field>
        {b.roleId && <PermList perms={roles.find((r) => r.id === b.roleId)?.perms ?? {}} />}
      </div>
    </Dialog>
  )
}

const PermList = ({ perms }: { perms: StaffRole['perms'] }) => (
  <div className="rounded-lg bg-muted/50 p-3 text-xs"><p className="mb-1 font-medium">This role can</p><ul className="space-y-0.5">{MODULES.filter((m) => levelOf(perms, m.id) !== 'none').map((m) => <li key={m.id}>{levelOf(perms, m.id) === 'manage' ? 'Manage' : 'View'} {m.label.toLowerCase()}</li>)}</ul></div>
)

function Roles({ roles }: { roles: RoleRow[] }) {
  const qc = useQueryClient()
  const toast = useToast()
  const [edit, setEdit] = useState<RoleRow | null>(null)
  const [draft, setDraft] = useState<StaffRole['perms']>({})
  const [creating, setCreating] = useState(false)
  const save = useMutation({ mutationFn: () => api.put(`/roles/${edit!.id}`, { perms: draft }), onSuccess: () => { toast('Permissions saved — they apply on the next click', 'success'); void qc.invalidateQueries({ queryKey: ['roles'] }); setEdit(null) }, onError: (e) => toast(errorMessage(e), 'error') })
  const del = useMutation({ mutationFn: (id: string) => api.del(`/roles/${id}`), onSuccess: () => { toast('Role deleted', 'success'); void qc.invalidateQueries({ queryKey: ['roles'] }) }, onError: (e) => toast(errorMessage(e), 'error') })
  return (
    <>
      <div className="mb-3 flex justify-end"><Button onClick={() => setCreating(true)}><Plus />New role</Button></div>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{roles.map((r) => (
        <Card key={r.id} className="flex flex-col p-4">
          <div className="flex items-start gap-2"><div className="min-w-0 flex-1"><p className="font-semibold">{r.name}</p><p className="text-xs text-muted-foreground">{r.description}</p></div><Badge variant={r.users ? 'info' : 'muted'}>{r.users} {r.users === 1 ? 'person' : 'people'}</Badge></div>
          <div className="mt-3 flex flex-wrap gap-1">{MODULES.filter((m) => levelOf(r.perms, m.id) !== 'none').map((m) => <span key={m.id} className={cn('rounded-md px-1.5 py-0.5 text-[11px] font-medium', levelOf(r.perms, m.id) === 'manage' ? 'bg-success/10 text-success' : 'bg-info/10 text-info')}>{m.label}</span>)}</div>
          <div className="mt-auto flex gap-2 pt-3"><Button size="sm" variant="outline" onClick={() => { setEdit(r); setDraft(r.perms) }}>Edit permissions</Button>{!r.users && <Button size="sm" variant="ghost" className="text-danger" onClick={() => confirm(`Delete ${r.name}?`) && del.mutate(r.id)}><Trash2 /></Button>}</div>
        </Card>))}
        {!roles.length && <Card className="md:col-span-2"><EmptyState icon={<KeyRound />} title="No roles yet" /></Card>}
      </div>
      {edit && (
        <Dialog open wide onClose={() => setEdit(null)} title={edit.name} description="No access hides the module. View lets them look; Manage lets them make changes." footer={<><Button variant="outline" onClick={() => setEdit(null)}>Cancel</Button><Button loading={save.isPending} onClick={() => save.mutate()}>Save</Button></>}>
          <Matrix perms={draft} onChange={setDraft} />
        </Dialog>
      )}
      {creating && <NewRole onClose={() => setCreating(false)} />}
    </>
  )
}

function Matrix({ perms, onChange }: { perms: StaffRole['perms']; onChange: (p: StaffRole['perms']) => void }) {
  return (
    <div className="max-h-[28rem] overflow-y-auto"><table className="w-full text-[13px]"><tbody className="divide-y divide-border">{MODULES.map((m) => (
      <tr key={m.id}><td className="py-2 pe-3"><p className="font-medium">{m.label}</p><p className="text-xs text-muted-foreground">{m.hint}</p></td>
        <td className="py-2"><div className="flex justify-end gap-1">{LV.map((l) => <button key={l.v} type="button" aria-pressed={levelOf(perms, m.id) === l.v} onClick={() => onChange({ ...perms, [m.id]: l.v })} className={cn('rounded-md border px-2.5 py-1 text-xs font-medium', levelOf(perms, m.id) === l.v ? 'border-brand bg-brand-soft text-brand' : 'border-border-strong text-muted-foreground hover:bg-muted')}>{l.label}</button>)}</div></td></tr>))}</tbody></table></div>
  )
}

function NewRole({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient()
  const toast = useToast()
  const [b, setB] = useState<{ name: string; description: string; perms: StaffRole['perms'] }>({ name: '', description: '', perms: {} })
  const m = useMutation({ mutationFn: () => api.post('/roles', b), onSuccess: () => { toast('Role created', 'success'); void qc.invalidateQueries({ queryKey: ['roles'] }); onClose() }, onError: (e) => toast(errorMessage(e), 'error') })
  return (
    <Dialog open wide onClose={onClose} title="New role" footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button disabled={!b.name.trim()} loading={m.isPending} onClick={() => m.mutate()}>Create role</Button></>}>
      <div className="space-y-3">
        <div className="flex flex-wrap gap-1.5"><span className="flex items-center gap-1 text-xs text-muted-foreground"><Copy className="size-3.5" />Start from:</span>{ROLE_TEMPLATES.map((t) => <button key={t.key} type="button" onClick={() => setB({ name: `${t.name} (copy)`, description: t.description, perms: t.perms })} className="rounded-full border border-border-strong px-2.5 py-1 text-xs hover:bg-muted">{t.name}</button>)}</div>
        <div className="grid gap-3 sm:grid-cols-2"><Field label="Name">{(id) => <Input id={id} value={b.name} onChange={(e) => setB({ ...b, name: e.target.value })} placeholder="e.g. Primary coordinator" />}</Field><Field label="Description">{(id) => <Input id={id} value={b.description} onChange={(e) => setB({ ...b, description: e.target.value })} />}</Field></div>
        <Matrix perms={b.perms} onChange={(p) => setB({ ...b, perms: p })} />
      </div>
    </Dialog>
  )
}
