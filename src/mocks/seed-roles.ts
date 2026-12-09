// Built-in office roles for each school, plus two demo office-staff accounts (accountant, receptionist).
import type { Db } from './seed'
import { ROLE_TEMPLATES } from '@/lib/permissions'

export function seedRoles(db: Db) {
  // Greenfield runs two campuses: junior (nursery–Grade 5) and senior (Grades 6–12)
  const gps = db.tenants.find((t) => t.id === 'gps')
  if (gps) {
    gps.campuses = [{ id: 'gps-jayanagar', name: 'Jayanagar campus (junior)', city: 'Bengaluru' }, { id: 'gps-whitefield', name: 'Whitefield campus (senior)', city: 'Bengaluru' }]
    gps.session = '2026–27'
    for (const s of db.sections.filter((x) => x.tenantId === 'gps')) { const g = /^G(\d+)/.exec(s.name); s.campusId = g && Number(g[1]) >= 6 ? 'gps-whitefield' : 'gps-jayanagar' }
  }
  for (const t of db.tenants.filter((x) => x.status !== 'SUSPENDED')) {
    for (const r of ROLE_TEMPLATES) db.staffRoles.push({ id: `${t.id}-role-${r.key}`, tenantId: t.id, name: r.name, description: r.description, perms: r.perms, template: r.key, createdAt: '2026-06-01T09:00:00Z' })
  }
  const staff = db.staff.filter((s) => s.tenantId === 'gps')
  const used = new Set(db.users.map((u) => u.personId))
  const free = staff.filter((s) => !used.has(s.id))
  const acc = free[0]; const rec = free[1]
  if (acc) db.users.push({ id: 'u-gps-accounts', tenantId: 'gps', name: acc.name, email: acc.email, role: 'INST_ADMIN', title: 'Accountant', personId: acc.id, roleId: 'gps-role-accountant' })
  if (rec) db.users.push({ id: 'u-gps-reception', tenantId: 'gps', name: rec.name, email: rec.email, role: 'INST_ADMIN', title: 'Front office', personId: rec.id, roleId: 'gps-role-reception' })
}
