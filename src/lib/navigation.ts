// Information architecture: grouped sidebar sections per role, the "+ New" menu and the account drawer.
// Related pages are folded into one sidebar entry (a "hub"); inside, a tab strip switches between them.
import type { Role, Tenant } from '@/types'
import { can, type Perms } from './permissions'

export type Badge = 'unread' | 'approvals'
export interface NavItem { to: string; label: string; key: string; icon: string; show?: (t: Tenant | null) => boolean; badge?: Badge; children?: NavItem[] }
export interface NavGroup { id: string; items: NavItem[] }
export interface Workspace { name: string; groups: NavGroup[]; newMenu: { label: string; to: string; icon: string }[]; admin: { label: string; hint: string; to: string; icon: string }[] }

const phd = (t: Tenant | null) => !!t?.levels.includes('PHD')
const school = (t: Tenant | null) => t?.type === 'SCHOOL'
const he = (t: Tenant | null) => !!t && t.type !== 'SCHOOL'
const university = (t: Tenant | null) => t?.type === 'UNIVERSITY'

const i = (to: string, label: string, key: string, icon: string, extra: Partial<NavItem> = {}): NavItem => ({ to, label, key, icon, ...extra })
/** A sidebar entry that groups related pages; it opens the first page the user can see. */
const h = (label: string, key: string, icon: string, children: NavItem[], extra: Partial<NavItem> = {}): NavItem => ({ to: children[0].to, label, key: `nav.${key}`, icon, children, ...extra })

const WHATS_NEW = { label: 'What’s new', hint: 'Roadmap and release notes', to: '/roadmap', icon: 'Sparkles' }
const APP_VIEW = { label: 'App view', hint: 'Phone-style app — install it from the browser', to: '/app', icon: 'Smartphone' }

export const WORKSPACES: Record<Role, Workspace> = {
  SUPER_ADMIN: {
    name: 'Platform console',
    groups: [
      { id: 'overview', items: [i('/', 'Platform overview', 'nav.dashboard', 'LayoutDashboard')] },
      { id: 'institutions', items: [i('/platform/tenants', 'All institutions', 'nav.tenants', 'Building2'), i('/platform/frameworks', 'Framework packs', 'nav.frameworks', 'Layers'), i('/platform/languages', 'Languages', 'nav.languages', 'Globe2')] },
      { id: 'operations', items: [i('/platform/card-orders', 'All card orders', 'nav.cardOrders', 'Package'), i('/platform/readiness', 'Production readiness', 'nav.readiness', 'Server')] },
    ],
    newMenu: [{ label: 'Institution', to: '/platform/tenants?new=1', icon: 'Building2' }],
    admin: [{ label: 'Audit log', hint: 'Every change, by everyone', to: '/audit', icon: 'ScrollText' }, WHATS_NEW],
  },
  INST_ADMIN: {
    name: 'Admin console',
    groups: [
      { id: 'overview', items: [
        i('/', 'Institution overview', 'nav.dashboard', 'LayoutDashboard'),
        i('/approvals', 'Approvals', 'nav.approvals', 'ShieldCheck', { badge: 'approvals' }),
        h('Timetable & cover', 'hubSchedule', 'CalendarDays', [i('/timetable', 'All timetables', 'nav.timetable', 'CalendarDays'), i('/substitutions', 'Substitutions', 'nav.substitutions', 'Repeat'), i('/calendar', 'Calendar', 'nav.calendar', 'CalendarRange')]),
      ] },
      { id: 'communication', items: [
        h('Messages & notices', 'hubComms', 'MessagesSquare', [i('/communication', 'Announcements', 'nav.communication', 'MessagesSquare', { badge: 'unread' }), i('/communication/delivery', 'Message delivery', 'nav.delivery', 'Send'), i('/permissions', 'Permission slips', 'nav.permissions', 'FileSignature', { show: school })], { badge: 'unread' }),
        h('Safety & wellbeing', 'hubSafety', 'HeartPulse', [i('/wellbeing', 'Wellbeing & safeguarding', 'nav.wellbeing', 'HeartPulse'), i('/pickup', 'Safe pick-up', 'nav.pickup', 'KeyRound', { show: school }), i('/front-office', 'Front office', 'nav.frontOffice', 'DoorOpen', { show: school }), i('/grievances', 'Grievances', 'nav.grievances', 'AlertOctagon')]),
        h('Alumni & mentoring', 'hubAlumni', 'HeartHandshake', [i('/alumni', 'Alumni', 'nav.alumni', 'HeartHandshake'), i('/mentoring', 'Mentoring', 'nav.mentoring', 'UsersRound', { show: he })]),
      ] },
      { id: 'records', items: [
        h('Admissions', 'hubAdmissions', 'UserPlus', [i('/admissions', 'All admissions', 'nav.admissions', 'UserPlus'), i('/admissions/merit', 'Merit & seat allotment', 'nav.merit', 'ListOrdered'), i('/admissions/entry', 'Entry age & RTE lottery', 'nav.entryChecks', 'UserCheck', { show: school }), i('/marketing', 'Marketing & campaigns', 'nav.marketing', 'Megaphone'), i('/automation', 'Automation', 'nav.automation', 'Zap')]),
        h('People', 'hubPeople', 'GraduationCap', [i('/learners', 'All learners', 'nav.learners', 'GraduationCap'), i('/staff', 'All staff', 'nav.staff', 'Users'), i('/staff/directory', 'Staff directory', 'nav.staffDirectory', 'UsersRound')]),
        h('IDs & certificates', 'hubIds', 'IdCard', [i('/idcards', 'ID cards', 'nav.idCards', 'IdCard'), i('/certificates', 'Certificates & promotion', 'nav.certificates', 'FileBadge'), i('/credentials', 'Credentials', 'nav.credentials', 'BadgeCheck')]),
        h('Health & support', 'hubHealth', 'Stethoscope', [i('/health', 'Health & conduct', 'nav.health', 'Stethoscope', { show: school }), i('/medicines', 'Medicines at school', 'nav.medicines', 'Pill', { show: school }), i('/inclusion', 'Inclusion & support plans', 'nav.inclusion', 'Accessibility')]),
        i('/affiliation', 'College affiliation', 'nav.affiliation', 'Building', { show: university }),
      ] },
      { id: 'academics', items: [
        i('/academics', 'Programmes & courses', 'nav.academics', 'BookOpen'),
        h('Attendance', 'hubAttendance', 'ClipboardCheck', [i('/attendance', 'Mark attendance', 'nav.attendance', 'ClipboardCheck'), i('/attendance/register', 'Monthly register', 'nav.attRegister', 'Table2')]),
        h('Exams', 'hubExams', 'FileSpreadsheet', [i('/exams', 'Exams & gradebook', 'nav.exams', 'FileSpreadsheet'), i('/exams/report-cards', 'Report cards', 'nav.reportCards', 'ScrollText'), i('/exams/questions', 'Question-wise marks', 'nav.questionMarks', 'ListChecks'), i('/growth/class', 'Class topic map', 'nav.classMap', 'Sprout'), i('/exams/topics', 'Topics & syllabus', 'nav.topics', 'BookCheck'), i('/exams/question-bank', 'Question bank', 'nav.questionBank', 'ListChecks'), i('/exams/tabulation', 'Tabulation sheet', 'nav.tabulation', 'Table2'), i('/exams/papers', 'Question papers & OMR', 'nav.papers', 'FileText'), i('/exams/seating', 'Exam seating', 'nav.seating', 'Armchair'), i('/exams/osm', 'On-screen marking', 'nav.osm', 'ScanLine', { show: he }), i('/exam-services', 'Exam services', 'nav.examServices', 'Ticket', { show: he })]),
        h('Teaching & learning', 'hubTeaching', 'MonitorPlay', [i('/learn', 'Learning (LMS)', 'nav.learn', 'MonitorPlay'), i('/lesson-plans', 'Lesson plans & coverage', 'nav.lessonPlans', 'ClipboardList'), i('/outcomes', 'Learning outcomes', 'nav.outcomes', 'BookCheck', { show: school }), i('/electives', 'Electives', 'nav.electives', 'ListChecks', { show: he }), i('/houses', 'Houses & badges', 'nav.houses', 'Trophy', { show: school })]),
        i('/activities', 'Activities & sports', 'nav.activities', 'Trophy', { show: school }),
        h('Early years & primary', 'hubEarly', 'Sprout', [i('/daily', 'Daily reports', 'nav.daily', 'Sun'), i('/moments', 'Class moments', 'nav.moments', 'Images'), i('/development', 'Development', 'nav.development', 'Sprout'), i('/numeracy', 'Numeracy (NIPUN)', 'nav.numeracy', 'Calculator'), i('/reading', 'Reading fluency', 'nav.reading', 'BookOpenText'), i('/hpc', 'Holistic progress', 'nav.hpc', 'Smile')], { show: school }),
        h('Research', 'hubResearch', 'FlaskConical', [i('/research', 'Research & PhD', 'nav.research', 'FlaskConical'), i('/research/hub', 'Grants & labs', 'nav.researchHub', 'Coins')], { show: phd }),
      ] },
      { id: 'operations', items: [
        h('Finance', 'hubFinance', 'Wallet', [i('/fees', 'Fees & invoices', 'nav.fees', 'Wallet'), i('/fees/counter', 'Fee counter', 'nav.feeCounter', 'HandCoins'), i('/fees/daybook', 'Day book', 'nav.dayBook', 'BookOpenCheck'), i('/fees/defaulters', 'Defaulters', 'nav.defaulters', 'BellRing'), i('/expenses', 'Expenses & budgets', 'nav.expenses', 'Receipt'), i('/accounts', 'Accounts & bank', 'nav.accounts', 'Landmark'), i('/fees/insights', 'Fee insights & scholarships', 'nav.feeInsights', 'TrendingDown'), i('/store', 'Store & purchasing', 'nav.store', 'Boxes'), i('/assets', 'Asset register', 'nav.assets', 'Tags'), i('/shop', 'School shop', 'nav.shop', 'ShoppingBag', { show: school }), i('/fees/accounting', 'Accounting export', 'nav.accounting', 'FileSpreadsheet')]),
        h('HR & payroll', 'hubHr', 'Banknote', [i('/hr', 'Payroll & leave', 'nav.hr', 'Banknote'), i('/hr/attendance', 'Staff attendance', 'nav.staffAttendance', 'UserCheck'), i('/hr/recruitment', 'Recruitment', 'nav.recruitment', 'Briefcase'), i('/hr/appraisals', 'Appraisals', 'nav.appraisals', 'Star')]),
        h('Campus services', 'hubCampus', 'Bus', [i('/transport', 'Transport', 'nav.transport', 'Bus'), i('/meals', 'School meals', 'nav.meals', 'Utensils', { show: school }), i('/daycare', 'Day-care', 'nav.daycare', 'Baby', { show: school }), i('/hostel', 'Hostel', 'nav.hostel', 'BedDouble'), i('/library', 'Library', 'nav.library', 'Library'), i('/rfid', 'RFID & gates', 'nav.rfid', 'Nfc')]),
        i('/placements', 'Placements', 'nav.placements', 'Briefcase', { show: he }),
      ] },
      { id: 'reports', items: [
        h('Analytics', 'hubAnalytics', 'BarChart3', [i('/analytics', 'Analytics & what-if', 'nav.analytics', 'BarChart3'), i('/insights', 'AI insights', 'nav.insights', 'BrainCircuit'), i('/skills', 'Skills & careers', 'nav.skills', 'Compass', { show: he })]),
        h('Quality & compliance', 'hubQuality', 'FileBarChart2', [i('/accreditation', 'Accreditation & returns', 'nav.accreditation', 'FileBarChart2'), i('/feedback', 'Course feedback', 'nav.feedback', 'MessageSquareHeart', { show: he })]),
      ] },
    ],
    newMenu: [
      { label: 'Admission enquiry', to: '/admissions?new=1', icon: 'UserPlus' },
      { label: 'Announcement', to: '/communication?new=1', icon: 'Megaphone' },
      { label: 'ID card batch', to: '/idcards', icon: 'IdCard' },
      { label: 'Placement drive', to: '/placements?new=1', icon: 'Briefcase' },
      { label: 'Question paper', to: '/exams/papers', icon: 'FileText' },
      { label: 'Safeguarding report', to: '/wellbeing', icon: 'HeartPulse' },
      { label: 'Certificate', to: '/certificates', icon: 'FileBadge' },
      { label: 'Calendar event', to: '/calendar', icon: 'CalendarRange' },
      { label: 'Purchase order', to: '/store', icon: 'Boxes' },
      { label: 'Permission slip', to: '/permissions', icon: 'FileSignature' },
      { label: 'Record expense', to: '/expenses?new=1', icon: 'Receipt' },
      { label: 'Journal entry', to: '/accounts', icon: 'Landmark' },
    ],
    admin: [
      { label: 'Institution settings', hint: 'Branding, framework, terms and grading', to: '/settings', icon: 'Settings' },
      { label: 'Roles & permissions', hint: 'Office staff access: accountant, front office, exam cell', to: '/settings/roles', icon: 'ShieldCheck' },
      { label: 'Campuses', hint: 'Compare branches and assign classes', to: '/campuses', icon: 'Building2' },
      { label: 'Year-end rollover', hint: 'Close the session and start the next', to: '/settings/year-end', icon: 'CalendarRange' },
      { label: 'Users & staff', hint: 'People and their roles', to: '/staff', icon: 'Users' },
      { label: 'Connected apps', hint: 'DigiLocker, payments, Zoom, WhatsApp and more', to: '/marketplace', icon: 'Puzzle' },
      { label: 'API & webhooks', hint: 'Keys, REST console and signed events', to: '/developers', icon: 'Code' },
      { label: 'Audit log', hint: 'Every change, by everyone', to: '/audit', icon: 'ScrollText' },
      WHATS_NEW,
    ],
  },
  FACULTY: {
    name: 'Teaching workspace',
    groups: [
      { id: 'myWork', items: [
        i('/', 'My day', 'nav.dashboard', 'LayoutDashboard'),
        h('Timetable & cover', 'hubSchedule', 'CalendarDays', [i('/timetable', 'My timetable', 'nav.myTimetable', 'CalendarDays'), i('/substitutions', 'My cover duties', 'nav.substitutions', 'Repeat'), i('/calendar', 'Calendar', 'nav.calendar', 'CalendarRange')]),
        h('Teaching & learning', 'hubTeaching', 'MonitorPlay', [i('/learn', 'My classes', 'nav.myClasses', 'MonitorPlay'), i('/lesson-plans', 'Lesson plans', 'nav.lessonPlans', 'ClipboardList'), i('/outcomes', 'Learning outcomes', 'nav.outcomes', 'BookCheck', { show: school }), i('/diary', 'Homework diary', 'nav.diary', 'NotebookPen', { show: school })]),
        h('Attendance', 'hubAttendance', 'ClipboardCheck', [i('/attendance', 'Mark attendance', 'nav.attendance', 'ClipboardCheck'), i('/attendance/register', 'Monthly register', 'nav.attRegister', 'Table2')]),
        h('Exams', 'hubExams', 'FileSpreadsheet', [i('/exams', 'Gradebook', 'nav.gradebook', 'FileSpreadsheet'), i('/exams/report-cards', 'Report cards', 'nav.reportCards', 'ScrollText'), i('/exams/questions', 'Question-wise marks', 'nav.questionMarks', 'ListChecks'), i('/growth/class', 'Class topic map', 'nav.classMap', 'Sprout'), i('/exams/topics', 'Topics & syllabus', 'nav.topics', 'BookCheck'), i('/exams/question-bank', 'Question bank', 'nav.questionBank', 'ListChecks'), i('/exams/tabulation', 'Tabulation sheet', 'nav.tabulation', 'Table2'), i('/exams/papers', 'Question papers & OMR', 'nav.papers', 'FileText'), i('/exams/osm', 'On-screen marking', 'nav.osm', 'ScanLine', { show: he })]),
      ] },
      { id: 'communicate', items: [
        i('/communication', 'Messages', 'nav.communication', 'MessagesSquare', { badge: 'unread' }),
        h('Requests & passes', 'hubRequests', 'FileSignature', [i('/permissions', 'Permission slips', 'nav.permissions', 'FileSignature', { show: school }), i('/front-office', 'Early-leave passes', 'nav.frontOffice', 'DoorOpen', { show: school }), i('/daycare', 'Day-care', 'nav.daycare', 'Baby', { show: school }), i('/grievances', 'Grievances', 'nav.grievances', 'AlertOctagon')]),
      ] },
      { id: 'myLearners', items: [
        i('/learners', 'My learners', 'nav.learners', 'GraduationCap'),
        h('Early years & primary', 'hubEarly', 'Sprout', [i('/daily', 'Daily reports', 'nav.daily', 'Sun'), i('/moments', 'Class moments', 'nav.moments', 'Images'), i('/development', 'Development', 'nav.development', 'Sprout'), i('/numeracy', 'Numeracy (NIPUN)', 'nav.numeracy', 'Calculator'), i('/reading', 'Reading fluency', 'nav.reading', 'BookOpenText'), i('/hpc', 'Holistic progress', 'nav.hpc', 'Smile')], { show: school }),
        h('Wellbeing & support', 'hubSupport', 'HeartPulse', [i('/insights', 'At-risk learners', 'nav.insights', 'BrainCircuit'), i('/wellbeing', 'Wellbeing check-ins', 'nav.wellbeing', 'HeartPulse'), i('/inclusion', 'Support plans', 'nav.inclusion', 'Accessibility'), i('/health', 'Health & conduct', 'nav.health', 'Stethoscope', { show: school }), i('/medicines', 'Medicines due', 'nav.medicines', 'Pill', { show: school }), i('/houses', 'Houses & badges', 'nav.houses', 'Trophy', { show: school })]),
        i('/activities', 'Activities I coach', 'nav.activitiesCoach', 'Trophy', { show: school }),
        h('Mentoring & careers', 'hubCareers', 'Compass', [i('/mentoring', 'My mentees', 'nav.mentoring', 'UsersRound'), i('/skills', 'Skills & careers', 'nav.skills', 'Compass'), i('/feedback', 'My course feedback', 'nav.feedback', 'MessageSquareHeart'), i('/placements', 'Placements', 'nav.placements', 'Briefcase')], { show: he }),
        i('/idcards', 'ID cards', 'nav.idCards', 'IdCard'),
        h('Research', 'hubResearch', 'FlaskConical', [i('/research', 'My scholars', 'nav.research', 'FlaskConical'), i('/research/hub', 'Grants & labs', 'nav.researchHub', 'Coins')], { show: phd }),
      ] },
      { id: 'me', items: [
        h('My HR', 'hubMyHr', 'Banknote', [i('/hr', 'Overview', 'nav.myHr', 'Banknote'), i('/hr/attendance', 'My attendance', 'nav.myAttendance', 'UserCheck'), i('/hr/appraisals', 'My appraisal', 'nav.myAppraisal', 'Star'), i('/staff/directory', 'Staff directory', 'nav.staffDirectory', 'UsersRound')]),
        h('Campus', 'hubCampusMe', 'Bus', [i('/transport', 'Transport', 'nav.transport', 'Bus'), i('/hostel', 'Hostel', 'nav.hostel', 'BedDouble')]),
      ] },
    ],
    newMenu: [
      { label: 'Attendance', to: '/attendance', icon: 'ClipboardCheck' },
      { label: 'Message', to: '/communication?tab=messages&new=1', icon: 'MessagesSquare' },
      { label: 'Leave request', to: '/hr?new=1', icon: 'CalendarPlus' },
    ],
    admin: [APP_VIEW, WHATS_NEW],
  },
  STUDENT: {
    name: 'Learner workspace',
    groups: [
      { id: 'myWork', items: [
        i('/', 'My day', 'nav.dashboard', 'LayoutDashboard'),
        h('Timetable & calendar', 'hubScheduleMe', 'CalendarDays', [i('/timetable', 'My timetable', 'nav.myTimetable', 'CalendarDays'), i('/calendar', 'Calendar', 'nav.calendar', 'CalendarRange')]),
        h('Learning & results', 'hubMyLearning', 'MonitorPlay', [i('/growth', 'My growth', 'nav.myGrowth', 'Sprout'), i('/learn', 'My courses', 'nav.learn', 'MonitorPlay'), i('/results', 'My results', 'nav.results', 'Award'), i('/diary', 'Homework diary', 'nav.diary', 'NotebookPen', { show: school }), i('/reading', 'My reading', 'nav.reading', 'BookOpenText', { show: school }), i('/houses', 'Houses & badges', 'nav.houses', 'Trophy', { show: school })]),
        i('/activities', 'Activities & sports', 'nav.activities', 'Trophy', { show: school }),
        h('Exams & courses', 'hubMyCourses', 'Ticket', [i('/exam-services', 'Hall ticket & revaluation', 'nav.examServices', 'Ticket'), i('/electives', 'Electives', 'nav.electives', 'ListChecks'), i('/feedback', 'Course feedback', 'nav.feedback', 'MessageSquareHeart')], { show: he }),
      ] },
      { id: 'communicate', items: [
        i('/communication', 'Messages', 'nav.communication', 'MessagesSquare', { badge: 'unread' }),
        i('/staff/directory', 'Teachers & staff', 'nav.staffDirectory', 'UsersRound'),
        h('Wellbeing & help', 'hubHelp', 'HeartPulse', [i('/wellbeing', 'How I feel', 'nav.wellbeing', 'HeartPulse'), i('/health', 'My health', 'nav.health', 'Stethoscope', { show: school }), i('/grievances', 'Grievances', 'nav.grievances', 'AlertOctagon')]),
      ] },
      { id: 'myRecords', items: [
        h('Fees & scholarships', 'hubFees', 'Wallet', [i('/fees', 'My fees', 'nav.fees', 'Wallet'), i('/fees/insights', 'Scholarships', 'nav.feeInsights', 'GraduationCap')]),
        i('/wallet', 'My wallet', 'nav.wallet', 'BadgeCheck'),
        h('Research', 'hubResearch', 'FlaskConical', [i('/research', 'My research', 'nav.research', 'FlaskConical'), i('/research/hub', 'Grants & labs', 'nav.researchHub', 'Coins')], { show: phd }),
        h('Career', 'hubCareers', 'Compass', [i('/skills', 'My skills', 'nav.skills', 'Compass', { show: he }), i('/placements', 'Placements', 'nav.placements', 'Briefcase', { show: he }), i('/mentoring', 'My mentor', 'nav.mentoring', 'UsersRound', { show: he }), i('/alumni', 'Alumni mentors', 'nav.alumni', 'HeartHandshake')]),
      ] },
      { id: 'campus', items: [
        h('Campus', 'hubCampusMe', 'Bus', [i('/transport', 'My bus', 'nav.transport', 'Bus'), i('/meals', 'School meals', 'nav.meals', 'Utensils', { show: school }), i('/library', 'Library', 'nav.library', 'Library'), i('/hostel', 'My hostel', 'nav.hostel', 'BedDouble')]),
      ] },
    ],
    newMenu: [{ label: 'Message', to: '/communication?tab=messages&new=1', icon: 'MessagesSquare' }],
    admin: [APP_VIEW, WHATS_NEW],
  },
  GUARDIAN: {
    name: 'Family workspace',
    groups: [
      { id: 'myChildren', items: [
        i('/', 'My children', 'nav.children', 'LayoutDashboard'),
        i('/growth', 'Growth & progress', 'nav.growth', 'Sprout'),
        i('/activities', 'Activities & sports', 'nav.activities', 'Trophy', { show: school }),
        h('Early years & primary', 'hubEarly', 'Sprout', [i('/daily', 'Daily reports', 'nav.daily', 'Sun'), i('/moments', 'Photos & portfolio', 'nav.moments', 'Images'), i('/development', 'Growth & development', 'nav.development', 'Sprout'), i('/numeracy', 'Numeracy', 'nav.numeracy', 'Calculator'), i('/reading', 'Reading', 'nav.reading', 'BookOpenText')], { show: school }),
        h('Learning & results', 'hubLearning', 'Award', [i('/learn', 'Learning', 'nav.learn', 'MonitorPlay'), i('/results', 'Results', 'nav.results', 'Award'), i('/exams/report-cards', 'Report card', 'nav.reportCards', 'ScrollText', { show: school }), i('/outcomes', 'Learning outcomes', 'nav.outcomes', 'BookCheck', { show: school }), i('/diary', 'Homework diary', 'nav.diary', 'NotebookPen', { show: school }), i('/houses', 'Houses & badges', 'nav.houses', 'Trophy', { show: school }), i('/skills', 'Skills', 'nav.skills', 'Compass', { show: he }), i('/exam-services', 'Hall tickets', 'nav.examServices', 'Ticket', { show: he }), i('/wallet', 'Certificates', 'nav.wallet', 'BadgeCheck')]),
        h('Health', 'hubHealthMe', 'Stethoscope', [i('/health', 'Health', 'nav.health', 'Stethoscope'), i('/medicines', 'Medicines at school', 'nav.medicines', 'Pill')], { show: school }),
        i('/calendar', 'Calendar & PTM', 'nav.calendar', 'CalendarRange'),
      ] },
      { id: 'communicate', items: [
        i('/communication', 'Messages', 'nav.communication', 'MessagesSquare', { badge: 'unread' }),
        i('/staff/directory', 'Teachers & staff', 'nav.staffDirectory', 'UsersRound'),
        h('Permissions & safety', 'hubPermissions', 'KeyRound', [i('/permissions', 'Permission slips', 'nav.permissions', 'FileSignature', { show: school }), i('/pickup', 'Safe pick-up', 'nav.pickup', 'KeyRound', { show: school }), i('/front-office', 'Early leave', 'nav.frontOffice', 'DoorOpen', { show: school }), i('/wellbeing', 'Report a concern', 'nav.wellbeing', 'HeartPulse'), i('/grievances', 'Grievances', 'nav.grievances', 'AlertOctagon')]),
      ] },
      { id: 'payments', items: [
        h('Fees & payments', 'hubFees', 'Wallet', [i('/fees', 'Fees & payments', 'nav.fees', 'Wallet'), i('/shop', 'School shop', 'nav.shop', 'ShoppingBag', { show: school }), i('/daycare', 'Day-care', 'nav.daycare', 'Baby', { show: school }), i('/fees/insights', 'Scholarships', 'nav.feeInsights', 'GraduationCap')]),
        h('Campus', 'hubCampusMe', 'Bus', [i('/transport', 'Bus tracking', 'nav.transport', 'Bus'), i('/meals', 'School meals', 'nav.meals', 'Utensils', { show: school }), i('/library', 'Library', 'nav.library', 'Library'), i('/placements', 'Placements', 'nav.placements', 'Briefcase', { show: he })]),
      ] },
    ],
    newMenu: [{ label: 'Message', to: '/communication?tab=messages&new=1', icon: 'MessagesSquare' }],
    admin: [APP_VIEW, WHATS_NEW],
  },
}

/** Modules hidden in Simple mode: specialised or large-campus features a small school rarely needs. Still reachable by link or search. */
export const ADVANCED = ['/accreditation', '/affiliation', '/alumni', '/analytics', '/communication/delivery', '/credentials', '/electives', '/exam-services', '/exams/osm', '/exams/papers', '/exams/seating', '/fees/accounting', '/hostel', '/hpc', '/inclusion', '/mentoring', '/placements', '/research', '/research/hub', '/rfid', '/skills', '/store', '/feedback', '/grievances', '/daycare', '/shop']

/** Filters by institution type (and Simple mode); a hub with one page left collapses to that page, an empty hub disappears. */
export function workspaceFor(role: Role, tenant: Tenant | null, perms?: Perms | null, hide: string[] = []) {
  const w = WORKSPACES[role]
  const visible = (x: NavItem) => (!x.show || x.show(tenant)) && !(tenant?.simpleMode && ADVANCED.includes(x.to)) && can(perms, x.to) && !hide.includes(x.to)
  const resolve = (x: NavItem): NavItem | null => {
    if (!x.children) return x
    const kids = x.children.filter(visible)
    if (!kids.length) return null
    if (kids.length === 1) return { ...kids[0], badge: kids[0].badge ?? x.badge }
    return { ...x, to: kids[0].to, children: kids }
  }
  return { ...w, groups: w.groups.map((g) => ({ ...g, items: g.items.filter(visible).map(resolve).filter((x): x is NavItem => !!x) })).filter((g) => g.items.length) }
}

/** Every page in a workspace, with hubs expanded (search, favourites). */
export const flatPages = (groups: NavGroup[]) => groups.flatMap((g) => g.items.flatMap((it) => it.children ?? [it]))

const matches = (to: string, path: string) => (to === '/' ? path === '/' : path === to || path.startsWith(`${to}/`))
/** The hub that owns the current page: exact match wins, otherwise the longest matching prefix. */
export function hubFor(groups: NavGroup[], path: string) {
  let best: { hub: NavItem; len: number } | null = null
  for (const g of groups) for (const it of g.items) for (const c of it.children ?? []) {
    if (!matches(c.to, path)) continue
    const len = c.to === path ? 10_000 : c.to.length
    if (!best || len > best.len) best = { hub: it, len }
  }
  return best?.hub ?? null
}
/** Which page of a hub (or plain item) is active for a path. */
export const activeChild = (hub: NavItem, path: string) => (hub.children ?? []).filter((c) => matches(c.to, path)).sort((a, b) => (b.to === path ? 1 : 0) - (a.to === path ? 1 : 0) || b.to.length - a.to.length)[0]
