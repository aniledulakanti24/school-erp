// Office-staff roles: which modules a person may view or manage. Shared by the server (enforced on every API call)
// and the client (menus). The school owner / principal account has no custom role and can do everything.
export type Level = 'none' | 'view' | 'manage'
export type ModuleId = 'learners' | 'admissions' | 'marketing' | 'attendance' | 'academics' | 'exams' | 'fees' | 'communication' | 'transport' | 'library' | 'hr' | 'activities' | 'health' | 'frontoffice' | 'settings'
export const MODULES: { id: ModuleId; label: string; hint: string; prefixes: string[] }[] = [
  { id: 'learners', label: 'Learner records', hint: 'Profiles, import, ID cards, certificates, alumni', prefixes: ['/learners', '/import', '/idcards', '/id-cards', '/card-orders', '/certificates', '/hpc', '/alumni', '/bulk/learners'] },
  { id: 'admissions', label: 'Admissions', hint: 'Enquiries, applications, follow-ups, merit lists, RTE lottery', prefixes: ['/admissions', '/admission-follow-ups', '/merit', '/rte'] },
  { id: 'marketing', label: 'Marketing & automation', hint: 'Campaigns, referral programme, automation rules', prefixes: ['/marketing', '/automation'] },
  { id: 'attendance', label: 'Attendance', hint: 'Registers, gate scans, absence notes', prefixes: ['/attendance', '/rfid', '/absence-notes'] },
  { id: 'academics', label: 'Academics & timetable', hint: 'Programmes, timetable, cover, lessons, homework', prefixes: ['/academics', '/timetable', '/substitutions', '/lesson-plans', '/syllabus', '/learn', '/lms', '/diary', '/electives', '/calendar-admin'] },
  { id: 'exams', label: 'Exams & growth', hint: 'Marks, report cards, topic maps, practice, goals', prefixes: ['/exams', '/results', '/mastery', '/mastery-class', '/practice', '/goals', '/digest', '/question-bank', '/papers', '/omr', '/seating', '/osm', '/topics'] },
  { id: 'fees', label: 'Fees & accounts', hint: 'Invoices, fee counter, day book, accounting, store', prefixes: ['/fees', '/expenses', '/accounts', '/accounting', '/bank', '/store', '/shop', '/vendors', '/purchase', '/assets'] },
  { id: 'communication', label: 'Communication', hint: 'Notices, bulk messages, delivery log', prefixes: ['/announcements', '/bulk/message', '/deliveries'] },
  { id: 'transport', label: 'Transport', hint: 'Bus routes and riders', prefixes: ['/transport'] },
  { id: 'library', label: 'Library', hint: 'Catalogue, issue and return', prefixes: ['/library'] },
  { id: 'hr', label: 'Staff & payroll', hint: 'Staff records, leave, payroll', prefixes: ['/staff', '/hr', '/payroll', '/import/staff'] },
  { id: 'activities', label: 'Activities & houses', hint: 'Clubs, sports, competitions, house points', prefixes: ['/activities', '/competitions', '/houses'] },
  { id: 'health', label: 'Health & wellbeing', hint: 'Nurse visits, medicines, wellbeing, inclusion', prefixes: ['/health', '/medicines', '/wellbeing', '/safeguarding', '/inclusion', '/incidents'] },
  { id: 'frontoffice', label: 'Front office', hint: 'Visitors, gate passes, pick-up', prefixes: ['/front-office', '/visitors', '/gate-passes', '/pickup'] },
  { id: 'settings', label: 'Settings & security', hint: 'School settings, roles, users, audit log, approvals', prefixes: ['/settings', '/tenants', '/roles', '/users', '/audit', '/developers', '/api-keys', '/webhooks', '/approvals', '/analytics', '/insights', '/accreditation', '/affiliation', '/marketplace', '/integrations', '/campuses', '/year-end'] },
]

/** The module a path (UI route or API path without /api) belongs to; null = not restricted (home, messages, search…). */
export function moduleFor(path: string): ModuleId | null {
  const p = path.replace(/^\/api/, '').split('?')[0]
  let best: { id: ModuleId; len: number } | null = null
  for (const m of MODULES) for (const pre of m.prefixes) if ((p === pre || p.startsWith(pre + '/')) && (!best || pre.length > best.len)) best = { id: m.id, len: pre.length }
  return best?.id ?? null
}
export type Perms = Partial<Record<ModuleId, Level>>
/** A role's level for a module. Admissions used to be part of learner records, so roles saved before the split keep their old access. */
export const levelOf = (perms: Perms | null | undefined, m: ModuleId): Level => (!perms ? 'manage' : perms[m] ?? (m === 'admissions' ? perms.learners : undefined) ?? 'none')
export const can = (perms: Perms | null | undefined, path: string, write = false) => {
  if (!perms) return true
  const m = moduleFor(path)
  if (!m) return true
  const lv = levelOf(perms, m)
  return write ? lv === 'manage' : lv !== 'none'
}

const all = (lv: Level): Perms => Object.fromEntries(MODULES.map((m) => [m.id, lv])) as Perms
/** Ready-made roles a school can assign or copy. */
export const ROLE_TEMPLATES: { key: string; name: string; description: string; perms: Perms }[] = [
  { key: 'trustee', name: 'Owner / Trustee (view only)', description: 'Sees everything, changes nothing', perms: all('view') },
  { key: 'accountant', name: 'Accountant', description: 'Fees, accounts and payroll', perms: { fees: 'manage', hr: 'view', learners: 'view', communication: 'view' } },
  { key: 'marketing', name: 'Admissions & marketing officer', description: 'Enquiries, follow-ups, campaigns and admissions automations — no student records or fees', perms: { admissions: 'manage', marketing: 'manage', communication: 'manage', academics: 'view' } },
  { key: 'reception', name: 'Receptionist / front office', description: 'Enquiries, visitors, gate passes, fee counter', perms: { frontoffice: 'manage', learners: 'manage', admissions: 'manage', fees: 'view', attendance: 'view', communication: 'view' } },
  { key: 'exam', name: 'Exam coordinator', description: 'Exams, report cards, timetable and attendance', perms: { exams: 'manage', academics: 'manage', attendance: 'view', learners: 'view', communication: 'manage' } },
  { key: 'transport', name: 'Transport in-charge', description: 'Bus routes, riders and pick-up', perms: { transport: 'manage', frontoffice: 'view', learners: 'view' } },
  { key: 'librarian', name: 'Librarian', description: 'Library catalogue and circulation', perms: { library: 'manage', learners: 'view' } },
  { key: 'nurse', name: 'School nurse / counsellor', description: 'Health records, medicines and wellbeing', perms: { health: 'manage', learners: 'view', attendance: 'view' } },
  { key: 'sports', name: 'Sports & activities head', description: 'Activities, competitions and houses', perms: { activities: 'manage', learners: 'view', communication: 'view' } },
]
