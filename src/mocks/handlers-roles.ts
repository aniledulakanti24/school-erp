// Roles & permissions and staff sign-ins (who can use the admin console, with which role).
import { http } from 'msw'
import { persist } from './db'
import { ApiError, audit, auth, handle, requireRole } from './handlers'
import type { Db } from './seed'
import type { StaffRole, User } from '@/types'
import { MODULES } from '@/lib/permissions'

/** Only the full administrator (no custom role) or someone whose role manages settings may change roles and sign-ins. */
function settingsAdmin(db: Db, user: User) {
  requireRole(user, 'INST_ADMIN')
  if (user.roleId && db.staffRoles.find((r) => r.id === user.roleId)?.perms.settings !== 'manage') throw new ApiError(403, 'Only the principal can change roles')
}
const LEVELS = ['none', 'view', 'manage']
const clean = (p: StaffRole['perms']) => Object.fromEntries(MODULES.map((m) => [m.id, LEVELS.includes(p?.[m.id] ?? '') ? p[m.id] : 'none']))

export const roleHandlers = [
  http.get('/api/roles', handle(({ request }) => {
    const { db, user } = auth(request)
    requireRole(user, 'INST_ADMIN')
    return db.staffRoles.filter((r) => r.tenantId === user.tenantId).map((r) => ({ ...r, users: db.users.filter((u) => u.roleId === r.id).length }))
  })),
  http.post('/api/roles', handle(async ({ request }) => {
    const { db, user } = auth(request)
    settingsAdmin(db, user)
    const b = (await request.json()) as Partial<StaffRole>
    if (!b.name?.trim()) throw new ApiError(400, 'Give the role a name')
    if (db.staffRoles.some((r) => r.tenantId === user.tenantId && r.name.toLowerCase() === b.name!.trim().toLowerCase())) throw new ApiError(409, 'A role with this name exists')
    const r: StaffRole = { id: `${user.tenantId}-role-${Date.now().toString(36)}`, tenantId: user.tenantId, name: b.name.trim(), description: b.description?.trim() ?? '', perms: clean(b.perms ?? {}), createdAt: new Date().toISOString() }
    db.staffRoles.push(r)
    audit(db, user, `Created role ${r.name}`, 'Security')
    persist()
    return r
  })),
  http.put('/api/roles/:id', handle<{ id: string }>(async ({ request, params }) => {
    const { db, user } = auth(request)
    settingsAdmin(db, user)
    const r = db.staffRoles.find((x) => x.id === params.id && x.tenantId === user.tenantId)
    if (!r) throw new ApiError(404, 'Role not found')
    const b = (await request.json()) as Partial<StaffRole>
    if (b.name?.trim()) r.name = b.name.trim()
    if (b.description !== undefined) r.description = b.description.trim()
    if (b.perms) {
      const next = clean(b.perms)
      if (user.roleId === r.id && next.settings !== 'manage') throw new ApiError(400, 'You cannot remove your own access to roles')
      r.perms = next
    }
    audit(db, user, `Changed permissions for role ${r.name}`, 'Security')
    persist()
    return r
  })),
  http.delete('/api/roles/:id', handle<{ id: string }>(({ request, params }) => {
    const { db, user } = auth(request)
    settingsAdmin(db, user)
    const r = db.staffRoles.find((x) => x.id === params.id && x.tenantId === user.tenantId)
    if (!r) throw new ApiError(404, 'Role not found')
    const n = db.users.filter((u) => u.roleId === r.id).length
    if (n) throw new ApiError(409, `${n} person(s) still have this role — move them to another role first`)
    db.staffRoles = db.staffRoles.filter((x) => x.id !== r.id)
    audit(db, user, `Deleted role ${r.name}`, 'Security')
    persist()
    return { ok: true }
  })),

  /** Admin-console sign-ins (principal, office staff). Teachers sign in to the teaching workspace automatically. */
  http.get('/api/users', handle(({ request }) => {
    const { db, user } = auth(request)
    settingsAdmin(db, user)
    return db.users.filter((u) => u.tenantId === user.tenantId && u.role === 'INST_ADMIN').map((u) => ({ id: u.id, name: u.name, email: u.email, title: u.title, roleId: u.roleId ?? null, active: u.active !== false, you: u.id === user.id }))
  })),
  http.post('/api/users', handle(async ({ request }) => {
    const { db, user } = auth(request)
    settingsAdmin(db, user)
    const b = (await request.json()) as { staffId: string; roleId: string | null; title?: string }
    const s = db.staff.find((x) => x.id === b.staffId && x.tenantId === user.tenantId)
    if (!s) throw new ApiError(400, 'Choose a staff member')
    if (db.users.some((u) => u.personId === s.id && u.role === 'INST_ADMIN')) throw new ApiError(409, `${s.name} already has an admin-console sign-in`)
    if (b.roleId && !db.staffRoles.some((r) => r.id === b.roleId && r.tenantId === user.tenantId)) throw new ApiError(400, 'Unknown role')
    const u: User = { id: `u-${user.tenantId}-${Date.now().toString(36)}`, tenantId: user.tenantId, name: s.name, email: s.email, role: 'INST_ADMIN', title: b.title?.trim() || (b.roleId ? db.staffRoles.find((r) => r.id === b.roleId)!.name : 'Administrator'), personId: s.id, roleId: b.roleId ?? undefined }
    db.users.push(u)
    audit(db, user, `Gave ${s.name} an admin-console sign-in${b.roleId ? ` as ${db.staffRoles.find((r) => r.id === b.roleId)?.name}` : ' with full access'}`, 'Security')
    persist()
    return { id: u.id, invite: `An invitation to sign in has been sent to ${s.email || s.phone} (simulated).` }
  })),
  http.patch('/api/users/:id', handle<{ id: string }>(async ({ request, params }) => {
    const { db, user } = auth(request)
    settingsAdmin(db, user)
    const u = db.users.find((x) => x.id === params.id && x.tenantId === user.tenantId && x.role === 'INST_ADMIN')
    if (!u) throw new ApiError(404, 'Sign-in not found')
    const b = (await request.json()) as { roleId?: string | null; active?: boolean }
    if (u.id === user.id) throw new ApiError(400, 'You cannot change your own access')
    if ('roleId' in b) {
      if (b.roleId && !db.staffRoles.some((r) => r.id === b.roleId && r.tenantId === user.tenantId)) throw new ApiError(400, 'Unknown role')
      if (!b.roleId && db.users.filter((x) => x.tenantId === user.tenantId && x.role === 'INST_ADMIN' && !x.roleId).length >= 3) throw new ApiError(400, 'Keep full access to three people or fewer')
      u.roleId = b.roleId ?? undefined
    }
    if (typeof b.active === 'boolean') u.active = b.active
    audit(db, user, `Changed access for ${u.name}`, 'Security')
    persist()
    return { ok: true }
  })),
]
