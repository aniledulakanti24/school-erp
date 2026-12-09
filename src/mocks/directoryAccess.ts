// Who may open the staff directory: HR level and above always; anyone else only if the school has shared it with their role or with them by name.
import type { Db } from './seed'
import type { User } from '@/types'

export type DirectoryRole = 'FACULTY' | 'STUDENT' | 'GUARDIAN'
export interface DirectoryAccess { roles: DirectoryRole[]; staffIds: string[] }
type ADb = Db & { directoryAccess?: Record<string, DirectoryAccess> }

export const directoryAccessOf = (db: Db, tenantId: string): DirectoryAccess => (db as ADb).directoryAccess?.[tenantId] ?? { roles: [], staffIds: [] }
export function setDirectoryAccess(db: Db, tenantId: string, a: DirectoryAccess) { const d = db as ADb; d.directoryAccess ??= {}; d.directoryAccess[tenantId] = a }

const hrLevel = (db: Db, user: User) => {
  if (user.role !== 'INST_ADMIN') return 'none'
  if (!user.roleId) return 'manage' // principal / full administrator
  return db.staffRoles.find((r) => r.id === user.roleId)?.perms.hr ?? 'none'
}
/** HR and higher (administrators, office roles with HR access) — or people the admin chose. */
export function canSeeDirectory(db: Db, user: User) {
  if (hrLevel(db, user) !== 'none') return true
  if (user.role === 'SUPER_ADMIN' || user.role === 'INST_ADMIN') return false
  const a = directoryAccessOf(db, user.tenantId)
  return a.roles.includes(user.role) || (!!user.personId && a.staffIds.includes(user.personId))
}
/** Only full administrators and office roles that manage HR can change who sees the list. */
export const canManageDirectory = (db: Db, user: User) => hrLevel(db, user) === 'manage'
