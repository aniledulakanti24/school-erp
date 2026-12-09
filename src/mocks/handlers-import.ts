// Bulk import of learners and staff from a spreadsheet (rows are parsed and column-mapped in the browser).
import { http } from 'msw'
import { persist } from './db'
import { ApiError, audit, auth, byTenant, handle, requireRole } from './handlers'
import type { Guardian, Learner, Staff } from '@/types'

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
/** Accepts YYYY-MM-DD, DD/MM/YYYY, DD-MM-YYYY and DD.MM.YYYY. */
export function normDate(v: string | undefined): string | null {
  const out = parseDate(v)
  if (!out) return null
  const [y, m, d] = out.split('-').map(Number)
  const dt = new Date(y, m - 1, d)
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d ? out : null // rejects 31/02 and month 13
}
function parseDate(v: string | undefined): string | null {
  if (!v) return null
  const s = v.trim()
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s)
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`
  m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(s)
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`
  return null
}
const normGender = (v?: string): Learner['gender'] => { const s = (v ?? '').trim().toUpperCase(); return s.startsWith('F') || s === 'GIRL' ? 'F' : s.startsWith('M') || s === 'BOY' ? 'M' : 'X' }

type Row = Record<string, string | undefined>
type Result = { row: number; status: 'created' | 'updated' | 'failed'; message: string; id?: string }

export const importHandlers = [
  http.post('/api/import/learners', handle(async ({ request }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const { rows, dryRun } = (await request.json()) as { rows: Row[]; dryRun?: boolean }
    if (!Array.isArray(rows) || !rows.length) throw new ApiError(400, 'No rows to import')
    if (rows.length > 5000) throw new ApiError(400, 'Import at most 5,000 rows at a time')
    const sections = byTenant(db.sections, user.tenantId)
    const findSection = (v?: string) => { const n = (v ?? '').trim().toLowerCase().replace(/\s+/g, ''); return n ? sections.find((s) => s.name.toLowerCase().replace(/\s+/g, '') === n || s.id === v) : undefined }
    const seen = new Set<string>()
    const results: Result[] = []
    let n = byTenant(db.learners, user.tenantId).length
    rows.forEach((r, i) => {
      const row = i + 1
      const errs: string[] = []
      const adm = r.admissionNo?.trim()
      const existing = adm ? db.learners.find((l) => l.tenantId === user.tenantId && l.admissionNo.toLowerCase() === adm.toLowerCase()) : undefined
      if (adm && seen.has(adm.toLowerCase())) errs.push(`admission no. ${adm} appears twice in the file`)
      if (adm) seen.add(adm.toLowerCase())
      const section = findSection(r.section)
      const dob = normDate(r.dob)
      if (!existing) {
        if (!r.firstName?.trim()) errs.push('first name is missing')
        if (!section) errs.push(r.section ? `class/section “${r.section}” not found` : 'class/section is missing')
        if (!dob) errs.push(r.dob ? `date of birth “${r.dob}” is not a date` : 'date of birth is missing')
      } else {
        if (r.section && !section) errs.push(`class/section “${r.section}” not found`)
        if (r.dob && !dob) errs.push(`date of birth “${r.dob}” is not a date`)
      }
      if (dob && (dob > iso(new Date()) || dob < '1930-01-01')) errs.push('date of birth is out of range')
      if (r.apaarId && !/^\d{12}$/.test(r.apaarId.replace(/\s/g, ''))) errs.push('APAAR ID must be 12 digits')
      if (r.guardianPhone && r.guardianPhone.replace(/\D/g, '').length < 8) errs.push('parent phone looks too short')
      if (r.guardianEmail && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(r.guardianEmail)) errs.push('parent email is not valid')
      if (section && !existing) {
        const filled = db.learners.filter((l) => l.sectionId === section.id && l.status === 'ACTIVE').length + results.filter((x) => x.status === 'created' && x.id === section.id).length
        if (filled >= section.capacity + 5) errs.push(`${section.name} is full (${filled}/${section.capacity})`)
      }
      if (errs.length) { results.push({ row, status: 'failed', message: errs.join('; ') }); return }
      const guardians: Guardian[] = r.guardianName ? [{ name: r.guardianName.trim(), relation: (['Mother', 'Father', 'Guardian'].find((x) => x.toLowerCase() === (r.guardianRelation ?? '').trim().toLowerCase()) ?? 'Guardian') as Guardian['relation'], phone: r.guardianPhone?.trim() ?? '', email: r.guardianEmail?.trim() ?? '' }] : []
      if (existing) {
        if (!dryRun) {
          if (r.firstName) existing.firstName = r.firstName.trim()
          if (r.lastName) existing.lastName = r.lastName.trim()
          if (dob) existing.dob = dob
          if (r.gender) existing.gender = normGender(r.gender)
          if (section && section.id !== existing.sectionId) { existing.sectionId = section.id; existing.programId = section.programId; existing.level = db.programs.find((p) => p.id === section.programId)!.level }
          if (r.apaarId) existing.apaarId = r.apaarId.replace(/\s/g, '')
          if (r.address) existing.address = r.address.trim()
          if (r.bloodGroup) existing.bloodGroup = r.bloodGroup.trim()
          if (guardians.length) existing.guardians = [guardians[0], ...existing.guardians.filter((g) => g.name !== guardians[0].name)]
        }
        results.push({ row, status: 'updated', message: `${existing.firstName} ${existing.lastName} (${existing.admissionNo})` })
        return
      }
      n++
      const program = db.programs.find((p) => p.id === section!.programId)!
      const l: Learner = {
        id: `${user.tenantId}-l-imp-${Date.now().toString(36)}-${i}`, tenantId: user.tenantId,
        admissionNo: adm || `${tenant!.shortName}/${new Date().getFullYear()}/${String(n).padStart(4, '0')}`,
        firstName: r.firstName!.trim(), lastName: r.lastName?.trim() ?? '', gender: normGender(r.gender), dob: dob!,
        level: program.level, programId: program.id, sectionId: section!.id,
        rollNo: db.learners.filter((x) => x.sectionId === section!.id).length + 1,
        apaarId: r.apaarId?.replace(/\s/g, '') || undefined, bloodGroup: r.bloodGroup?.trim() || undefined, address: r.address?.trim() ?? '',
        nationality: tenant!.country, guardians, status: 'ACTIVE', enrolledOn: iso(new Date()),
      }
      if (!dryRun) db.learners.push(l)
      results.push({ row, status: 'created', message: `${l.firstName} ${l.lastName} → ${section!.name}`, id: section!.id })
    })
    const created = results.filter((x) => x.status === 'created').length
    const updated = results.filter((x) => x.status === 'updated').length
    if (!dryRun && (created || updated)) { audit(db, user, `Imported learners from a spreadsheet: ${created} new, ${updated} updated`, 'Learner'); persist() }
    return { created, updated, failed: results.filter((x) => x.status === 'failed').length, results: results.map(({ id: _id, ...x }) => { void _id; return x }) }
  })),

  http.post('/api/import/staff', handle(async ({ request }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const { rows, dryRun } = (await request.json()) as { rows: Row[]; dryRun?: boolean }
    if (!Array.isArray(rows) || !rows.length) throw new ApiError(400, 'No rows to import')
    const results: Result[] = []
    const seen = new Set<string>()
    let n = byTenant(db.staff, user.tenantId).length
    rows.forEach((r, i) => {
      const row = i + 1
      const errs: string[] = []
      const email = r.email?.trim().toLowerCase()
      const existing = db.staff.find((s) => s.tenantId === user.tenantId && ((r.employeeNo && s.employeeNo.toLowerCase() === r.employeeNo.trim().toLowerCase()) || (email && s.email.toLowerCase() === email)))
      const key = (r.employeeNo || email || '').toLowerCase()
      if (key && seen.has(key)) errs.push('this person appears twice in the file')
      if (key) seen.add(key)
      if (!existing && !r.name?.trim()) errs.push('name is missing')
      if (!existing && !r.designation?.trim()) errs.push('designation is missing')
      if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) errs.push('email is not valid')
      const joined = r.joinedOn ? normDate(r.joinedOn) : null
      if (r.joinedOn && !joined) errs.push(`joining date “${r.joinedOn}” is not a date`)
      if (errs.length) { results.push({ row, status: 'failed', message: errs.join('; ') }); return }
      if (existing) {
        if (!dryRun) Object.assign(existing, Object.fromEntries(Object.entries({ name: r.name?.trim(), designation: r.designation?.trim(), department: r.department?.trim(), qualification: r.qualification?.trim(), phone: r.phone?.trim(), email, joinedOn: joined ?? undefined }).filter(([, v]) => v)))
        results.push({ row, status: 'updated', message: `${existing.name} (${existing.employeeNo})` })
        return
      }
      n++
      const s: Staff = {
        id: `${user.tenantId}-st-imp-${Date.now().toString(36)}-${i}`, tenantId: user.tenantId,
        employeeNo: r.employeeNo?.trim() || `${tenant!.shortName}-EMP-${String(n).padStart(3, '0')}`, name: r.name!.trim(), email: email ?? '', phone: r.phone?.trim() ?? '',
        designation: r.designation!.trim(), department: r.department?.trim() ?? '', qualification: r.qualification?.trim() ?? '', courseIds: [], isSupervisor: false, joinedOn: joined ?? iso(new Date()),
      }
      if (!dryRun) db.staff.push(s)
      results.push({ row, status: 'created', message: `${s.name} · ${s.designation}` })
    })
    const created = results.filter((x) => x.status === 'created').length
    const updated = results.filter((x) => x.status === 'updated').length
    if (!dryRun && (created || updated)) { audit(db, user, `Imported staff from a spreadsheet: ${created} new, ${updated} updated`, 'Staff'); persist() }
    return { created, updated, failed: results.filter((x) => x.status === 'failed').length, results }
  })),
]
