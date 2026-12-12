// Core domain types shared by the UI and the mock backend.

export type Role = 'SUPER_ADMIN' | 'INST_ADMIN' | 'FACULTY' | 'STUDENT' | 'GUARDIAN'

export type LevelCode =
  | 'PRE_PRIMARY'
  | 'PRIMARY'
  | 'MIDDLE'
  | 'SECONDARY'
  | 'SENIOR_SECONDARY'
  | 'DIPLOMA'
  | 'UG'
  | 'PG'
  | 'PHD'
  | 'VOCATIONAL'

export type InstitutionType = 'SCHOOL' | 'COLLEGE' | 'UNIVERSITY' | 'TRAINING'

export type FrameworkCode =
  | 'CBSE'
  | 'ICSE'
  | 'STATE_BOARD_IN'
  | 'IB'
  | 'CAMBRIDGE'
  | 'US_COMMON_CORE'
  | 'UK_NATIONAL'
  | 'AICTE_CBCS'
  | 'UGC_CBCS'
  | 'BOLOGNA_ECTS'

export type AttendanceStatus = 'P' | 'A' | 'L' | 'E' // present, absent, late, excused

export interface Tenant {
  id: string
  name: string
  shortName: string
  type: InstitutionType
  levels: LevelCode[]
  framework: FrameworkCode
  country: string // ISO 3166-1 alpha-2
  city: string
  region: 'IN' | 'EU' | 'US' | 'ME' | 'APAC' | 'AF' | 'LATAM'
  currency: string // ISO 4217
  defaultLanguage: string // ISO 639-1
  timezone: string
  weekDays: number[] // 1 = Monday ... 7 = Sunday
  brandColor: string // hex
  logo?: string // small square image as a data URL (school crest)
  motto?: string
  sidebarStyle?: 'brand' | 'dark' | 'light'
  reportCard?: ReportCardDesign
  simpleMode?: boolean // hides advanced modules from the menus (small schools)
  insightReview?: boolean // teachers approve focus areas and warnings before families see them
  campuses?: { id: string; name: string; city: string }[] // branches run by the same school management
  session?: string // current academic session, e.g. 2026–27
  subdomain: string
  plan: 'STARTER' | 'GROWTH' | 'ENTERPRISE'
  status: 'ACTIVE' | 'TRIAL' | 'SUSPENDED'
  createdAt: string
}

export interface User {
  id: string
  tenantId: string // 'platform' for super admins
  name: string
  email: string
  role: Role
  title: string
  personId?: string // learner or staff id
  learnerIds?: string[] // guardians
  roleId?: string // office staff: a custom role limiting which modules they can view or manage
  active?: boolean // false = sign-in disabled
}

export interface Guardian {
  name: string
  relation: 'Father' | 'Mother' | 'Guardian' | 'Spouse' | 'Sponsor'
  phone: string
  email: string
}

export interface Learner {
  id: string
  tenantId: string
  admissionNo: string
  firstName: string
  lastName: string
  gender: 'F' | 'M' | 'X'
  dob: string
  level: LevelCode
  programId: string
  sectionId: string
  rollNo: number
  apaarId?: string
  abcId?: string
  nationalId?: string
  email?: string
  phone?: string
  bloodGroup?: string
  address: string
  nationality: string
  guardians: Guardian[]
  photo?: string // small JPEG data URL (ID cards)
  status: 'ACTIVE' | 'ALUMNI' | 'WITHDRAWN' | 'ON_LEAVE'
  enrolledOn: string
  house?: string // school house (points & competitions)
  socialCategory?: string // GENERAL / OBC / SC / ST / EWS … (scholarship eligibility)
  annualIncome?: number // family income, tenant currency (scholarship eligibility)
}

export interface Staff {
  id: string
  tenantId: string
  employeeNo: string
  name: string
  email: string
  phone: string
  designation: string
  department: string
  qualification: string
  courseIds: string[]
  isSupervisor: boolean
  photo?: string
  joinedOn: string
}

export interface Program {
  id: string
  tenantId: string
  level: LevelCode
  name: string
  code: string
  durationTerms: number
  creditSystem: 'NONE' | 'CBCS' | 'ECTS' | 'US_CREDIT'
  department: string
}

export interface Course {
  id: string
  tenantId: string
  programId: string
  code: string
  name: string
  credits: number
  type: 'CORE' | 'ELECTIVE' | 'LAB' | 'ACTIVITY' | 'RESEARCH'
  semester?: number // for credit-based programmes
  outcomes: string[]
}

export interface Section {
  id: string
  tenantId: string
  programId: string
  name: string
  termLabel: string
  semester?: number
  room: string
  classTeacherId?: string
  capacity: number
  campusId?: string // multi-campus schools
}

export interface Term {
  id: string
  tenantId: string
  name: string
  start: string
  end: string
  current: boolean
}

export interface TimetableSlot {
  id: string
  tenantId: string
  sectionId: string
  day: number // 1..7
  period: number // 1..n
  courseId: string
  staffId: string
  room: string
}

export interface AttendanceSheet {
  id: string // `${sectionId}|${date}`
  tenantId: string
  sectionId: string
  date: string // YYYY-MM-DD
  marks: Record<string, AttendanceStatus>
  markedBy: string
  markedAt: string
}

export type ResearchStage =
  | 'COURSEWORK'
  | 'SYNOPSIS'
  | 'DATA_COLLECTION'
  | 'WRITING'
  | 'PRE_SUBMISSION'
  | 'UNDER_REVIEW'
  | 'VIVA'
  | 'AWARDED'

export interface ResearchProfile {
  learnerId: string
  tenantId: string
  supervisorId: string
  coSupervisorId?: string
  topic: string
  area: string
  stage: ResearchStage
  registeredOn: string
  publications: number
  milestones: { label: string; due: string; done: boolean }[]
}

export interface AuditEntry {
  id: string
  tenantId: string
  actor: string
  action: string
  entity: string
  at: string
}

export interface Period {
  no: number
  start: string
  end: string
}

export interface AcademicStructure {
  programs: Program[]
  courses: Course[]
  sections: Section[]
  terms: Term[]
  periods: Period[]
}

// ---------------- Phase 2 ----------------

export type AdmissionStage =
  | 'ENQUIRY'
  | 'APPLIED'
  | 'DOCS_VERIFIED'
  | 'ASSESSMENT'
  | 'OFFERED'
  | 'ACCEPTED'
  | 'ENROLLED'
  | 'REJECTED'

export interface Application {
  id: string
  tenantId: string
  number: string
  applicantName: string
  dob: string
  gender: 'F' | 'M' | 'X'
  programId: string
  stage: AdmissionStage
  category: string // reservation / fee category, e.g. GENERAL, OBC, SC, ST, EWS, RTE, INTERNATIONAL
  source: 'Website' | 'Walk-in' | 'Referral' | 'Education fair' | 'Agent' | 'Social media'
  guardianName: string
  phone: string
  email: string
  previousSchool?: string
  score?: number // entrance / assessment score out of 100
  documents: { name: string; verified: boolean }[]
  notes: { at: string; by: string; text: string }[]
  createdAt: string
  updatedAt: string
  learnerId?: string
  followUpOn?: string // next call or visit planned by the counsellor
  counsellor?: string // who owns this lead
}

export interface Assessment {
  id: string
  tenantId: string
  name: string
  kind: 'UNIT_TEST' | 'MIDTERM' | 'FINAL' | 'INTERNAL' | 'PRACTICAL'
  termId: string
  programIds: string[]
  maxMarks: number
  weight: number // % contribution to term result
  startDate: string
  status: 'SCHEDULED' | 'MARKS_ENTRY' | 'PUBLISHED'
}

export interface MarkSheet {
  id: string // `${assessmentId}|${sectionId}|${courseId}`
  tenantId: string
  assessmentId: string
  sectionId: string
  courseId: string
  marks: Record<string, number | null> // null = absent
  enteredBy: string
  updatedAt: string
}

export interface FeeStructure {
  id: string
  tenantId: string
  name: string
  programIds: string[]
  items: { head: string; amount: number }[]
  frequency: 'TERM' | 'SEMESTER' | 'ANNUAL'
  dueDate: string
}

export type PaymentMethod = 'UPI' | 'CARD' | 'NET_BANKING' | 'CASH' | 'BANK_TRANSFER' | 'CHEQUE'

export interface Payment {
  id: string
  amount: number
  method: PaymentMethod
  reference: string
  at: string
  receivedBy: string
  receiptNo?: string // counter receipts group several invoice payments
  remarks?: string
}

export interface Invoice {
  id: string
  tenantId: string
  number: string
  learnerId: string
  structureId: string
  title: string
  items: { head: string; amount: number }[]
  discount: number
  discountReason?: string
  lateFee: number
  dueDate: string
  issuedOn: string
  payments: Payment[]
  reminders?: string[] // ISO times reminders were sent
}

export interface Announcement {
  id: string
  tenantId: string
  title: string
  body: string
  audienceRoles: Role[]
  sectionIds: string[] // empty = whole institution
  channels: ('APP' | 'EMAIL' | 'SMS' | 'WHATSAPP')[]
  authorId: string
  authorName: string
  pinned: boolean
  createdAt: string
  readBy: string[]
}

export interface MessageThread {
  id: string
  tenantId: string
  subject: string
  participantIds: string[]
  messages: { id: string; authorId: string; body: string; at: string }[]
  readBy: Record<string, string> // userId -> last read ISO time
}

export interface Book {
  id: string
  tenantId: string
  isbn: string
  title: string
  author: string
  category: string
  year: number
  shelf: string
  copies: number
  forLevels: 'CHILDREN' | 'GENERAL' | 'ACADEMIC'
}

export interface Loan {
  id: string
  tenantId: string
  bookId: string
  borrowerId: string // learner or staff id
  borrowerType: 'LEARNER' | 'STAFF'
  issuedOn: string
  dueOn: string
  returnedOn?: string
  finePaid?: number
  copyTag?: string // RFID tag of the physical copy (self-checkout)
}

// ---------------- Phase 3: LMS & AI ----------------

export interface Lesson {
  id: string
  tenantId: string
  sectionId: string
  courseId: string
  module: string
  order: number
  title: string
  kind: 'ARTICLE' | 'VIDEO' | 'LINK'
  body: string
  url?: string
  minutes: number
  publishedAt: string
}

export interface RubricCriterion {
  criterion: string
  points: number
  keywords: string[]
}

export interface Assignment {
  id: string
  tenantId: string
  sectionId: string
  courseId: string
  title: string
  instructions: string
  dueAt: string
  maxPoints: number
  rubric: RubricCriterion[]
  createdBy: string
  createdAt: string
}

export interface AiGradeSuggestion {
  criteria: { criterion: string; points: number; max: number; matched: string[]; missing: string[] }[]
  total: number
  feedback: string
  confidence: 'LOW' | 'MEDIUM' | 'HIGH'
}

export interface Submission {
  id: string
  tenantId: string
  assignmentId: string
  learnerId: string
  text: string
  submittedAt: string
  status: 'SUBMITTED' | 'GRADED'
  score?: number
  feedback?: string
  gradedBy?: string
  gradedAt?: string
  aiAssisted?: boolean
}

export interface QuizQuestion {
  id: string
  prompt: string
  options: string[]
  answer: number
  explanation: string
}

export interface Quiz {
  id: string
  tenantId: string
  sectionId: string
  courseId: string
  title: string
  questions: QuizQuestion[]
  dueAt: string
  timeLimitMin: number
  createdBy: string
}

export interface QuizAttempt {
  id: string
  tenantId: string
  quizId: string
  learnerId: string
  answers: number[]
  score: number
  max: number
  at: string
  integrity?: IntegrityEvent[]
}

export interface LiveSession {
  id: string
  tenantId: string
  sectionId: string
  courseId: string
  title: string
  startsAt: string
  minutes: number
  joinUrl: string
  createdBy: string
}

// ---------------- Phase 3b: credentials ----------------

export type CredentialTemplate = 'PROGRESS_REPORT' | 'GRADE_CARD' | 'COURSE_COMPLETION' | 'ATTENDANCE_BADGE' | 'BONAFIDE' | 'RESEARCH_MILESTONE' | 'IDENTITY_CARD' | 'DOCTORAL_DEGREE'

/** A W3C Verifiable Credential (VC Data Model 2.0) as JSON. */
export type VerifiableCredential = Record<string, unknown> & {
  id: string
  type: string[]
  issuer: { id: string; name: string }
  validFrom: string
  validUntil?: string
  name: string
  credentialSubject: Record<string, unknown>
  credentialStatus?: { id: string; type: string; statusPurpose: string; statusListIndex: string; statusListCredential: string }
  proof?: { type: string; cryptosuite: string; created: string; verificationMethod: string; proofPurpose: string; proofValue: string }
}

export interface Credential {
  id: string
  tenantId: string
  learnerId: string
  template: CredentialTemplate
  params?: Record<string, string> // e.g. { term } for grade cards, { courseId, sectionId } for course completion
  title: string
  issuedAt: string
  issuedBy: string
  vc: VerifiableCredential | null // null until built & signed by the issuer service
  hash?: string // sha-256 of the signed, canonicalised credential (anchored on the ledger)
  statusIndex: number
  status: 'ACTIVE' | 'REVOKED'
  revokedAt?: string
  revokeReason?: string
  shared: boolean
  digilocker?: { uri: string; pushedAt: string; status: 'DELIVERED' }
}

export interface LedgerBlock {
  index: number
  at: string
  action: 'GENESIS' | 'ISSUE' | 'REVOKE'
  issuerDid: string
  credentialId: string
  credentialHash: string
  prevHash: string
  hash: string
}

export interface CreditRecord {
  id: string
  tenantId: string
  learnerId: string
  scheme: 'ABC' | 'ECTS'
  courseCode: string
  courseName: string
  credits: number
  grade: string
  term: string
  depositedAt: string
  status: 'ACCEPTED' | 'PENDING'
  ref: string
}

// ---------------- ID cards ----------------

export type CardTemplateId = 'CLASSIC' | 'MODERN' | 'MINIMAL' | 'KIDS' | 'CAMPUS'
export type PhysicalCardType = 'PVC' | 'PVC_LANYARD' | 'RFID' | 'NFC_SMART'

export interface IdCard {
  id: string
  tenantId: string
  cardNo: string
  holderType: 'LEARNER' | 'STAFF'
  holderId: string
  templateId: CardTemplateId
  issuedAt: string
  validUntil: string
  status: 'ACTIVE' | 'LOST' | 'REPLACED' | 'REVOKED'
  batchId: string
  credentialId?: string // signed e-ID (W3C VC) behind the QR code
  issuedBy: string
}

export interface CardBatch {
  id: string
  tenantId: string
  name: string
  source: 'ROSTER' | 'EXCEL'
  templateId: CardTemplateId
  createdAt: string
  createdBy: string
  cardIds: string[]
  stats: { rows: number; created: number; updated: number; photos: number; skipped: number }
}

export type PrintOrderStatus = 'PLACED' | 'PAID' | 'PRINTING' | 'SHIPPED' | 'DELIVERED' | 'CANCELLED'

export interface PrintOrder {
  id: string
  tenantId: string
  number: string
  cardIds: string[]
  cardType: PhysicalCardType
  quantity: number
  spares: number
  currency: string
  lines: { label: string; amount: number }[]
  total: number
  address: { name: string; line1: string; city: string; postalCode: string; phone: string; country: string }
  status: PrintOrderStatus
  payment?: { method: string; reference: string; at: string }
  tracking?: { carrier: string; number: string }
  timeline: { status: PrintOrderStatus; at: string; note: string }[]
  createdBy: string
  createdAt: string
}

// ---------------- Phase 2b: operations ----------------

export interface SalaryStructure { staffId: string; tenantId: string; basic: number; hraPct: number; daPct: number; special: number; currency: string }
export type LeaveType = 'CASUAL' | 'SICK' | 'EARNED' | 'DUTY' | 'UNPAID'
export interface LeaveRequest {
  id: string; tenantId: string; staffId: string; type: LeaveType; from: string; to: string; days: number; reason: string
  status: 'PENDING' | 'APPROVED' | 'REJECTED'; appliedAt: string; decidedBy?: string; decidedAt?: string
}
export interface PayLine { label: string; amount: number }
export interface Payslip { staffId: string; earnings: PayLine[]; deductions: PayLine[]; employer: PayLine[]; gross: number; net: number; lopDays: number; workingDays: number }
export interface PayrollRun { id: string; tenantId: string; month: string; status: 'DRAFT' | 'FINALISED'; createdAt: string; finalisedAt?: string; payslips: Payslip[] }

export interface BusStop { name: string; x: number; y: number; time: string }
export interface BusRoute {
  id: string; tenantId: string; name: string; vehicleNo: string; driver: string; driverPhone: string; capacity: number
  stops: BusStop[]; riders: Record<string, number> // learnerId -> stop index
}

export interface HostelBlock { id: string; tenantId: string; name: string; gender: 'M' | 'F' | 'MIXED'; warden: string; rooms: { no: string; floor: number; beds: number }[] }
export interface HostelAllocation { id: string; tenantId: string; learnerId: string; blockId: string; roomNo: string; bed: number; from: string; status: 'ACTIVE' | 'VACATED'; vacatedOn?: string }

export type HpcDomain = 'PHYSICAL' | 'SOCIO_EMOTIONAL' | 'COGNITIVE' | 'LANGUAGE' | 'AESTHETIC' | 'LEARNING_HABITS'
export type HpcLevel = 'BEGINNER' | 'PROFICIENT' | 'ADVANCED'
export interface HpcRecord {
  id: string; tenantId: string; learnerId: string; term: string
  teacher: Partial<Record<HpcDomain, HpcLevel>>; teacherNote: string
  self: Partial<Record<HpcDomain, 1 | 2 | 3>>; selfNote: string
  parentNote: string; parentSupport: string
  updatedAt: string
}

// ---------------- Phase 3c: research lifecycle ----------------

export interface PhdMeeting { id: string; type: 'RAC' | 'DRC' | 'PRE_SUBMISSION'; date: string; members: string[]; outcome: 'SATISFACTORY' | 'REVISE' | 'PENDING'; minutes: string }
export interface PhdReport { id: string; period: string; submittedAt: string; summary: string; nextPlan: string; status: 'SUBMITTED' | 'ACCEPTED' | 'REVISE'; remarks?: string }
export interface Publication { id: string; title: string; venue: string; year: number; doi?: string; indexed: 'SCOPUS' | 'WOS' | 'UGC_CARE' | 'OTHER'; type: 'JOURNAL' | 'CONFERENCE' | 'PATENT'; source: 'MANUAL' | 'ORCID' }
export interface Thesis { title: string; abstract: string; text: string; submittedAt: string; similarity: number; level: 0 | 1 | 2 | 3; matches: { source: string; score: number }[]; status: 'REVISION' | 'UNDER_EVALUATION' | 'VIVA_SCHEDULED' | 'AWARDED' }
export interface Examiner { id: string; name: string; affiliation: string; type: 'EXTERNAL_INDIA' | 'EXTERNAL_ABROAD' | 'INTERNAL'; status: 'INVITED' | 'REPORTED'; recommendation?: 'ACCEPT' | 'MINOR' | 'MAJOR' | 'REJECT'; reportedAt?: string }
export interface PhdRecord {
  learnerId: string; tenantId: string; orcid?: string
  meetings: PhdMeeting[]; reports: PhdReport[]; publications: Publication[]
  thesis?: Thesis; examiners: Examiner[]
  viva?: { date: string; panel: string[]; mode: 'IN_PERSON' | 'HYBRID'; outcome?: 'PASSED' | 'DEFERRED' }
  awardedOn?: string; degreeCredentialId?: string
}

// ---------------- Phase 4: careers, alumni, marketplace ----------------

export interface PlacementDrive {
  id: string; tenantId: string; company: string; role: string; ctc: number; location: string
  minCgpa: number; programIds: string[]; levels: LevelCode[]; date: string; deadline: string
  status: 'OPEN' | 'CLOSED' | 'COMPLETED'; description: string; kind: 'JOB' | 'INTERNSHIP'
}
export type ApplicationStatus = 'APPLIED' | 'SHORTLISTED' | 'OFFERED' | 'ACCEPTED' | 'REJECTED' | 'DECLINED'
export interface PlacementApplication { id: string; driveId: string; learnerId: string; appliedAt: string; status: ApplicationStatus; updatedAt: string }
export interface Alumnus {
  id: string; tenantId: string; name: string; batch: number; program: string; company: string; title: string
  city: string; country: string; skills: string[]; mentor: boolean; bio: string
}
export interface MentorshipRequest { id: string; tenantId: string; alumnusId: string; learnerId: string; topic: string; message: string; status: 'PENDING' | 'ACCEPTED' | 'DECLINED'; createdAt: string; reply?: string }
export interface InstalledIntegration { tenantId: string; integrationId: string; installedAt: string; installedBy: string; settings: Record<string, string> }

// ---------------- Phase 5: production-readiness ----------------

export interface AllotmentRound {
  id: string; tenantId: string; programId: string; round: number; createdAt: string; status: 'DRAFT' | 'PUBLISHED'
  seats: Record<string, number> // seat category -> seats offered in this round
  allotted: { applicationId: string; rank: number; category: string; seat: string; score: number }[]
  waitlist: { applicationId: string; rank: number; category: string; score: number }[]
}
export type DeliveryStatus = 'QUEUED' | 'SENT' | 'DELIVERED' | 'READ' | 'FAILED'
export interface MessageDelivery {
  id: string; tenantId: string; announcementId: string; recipient: string; to: string
  channel: 'EMAIL' | 'SMS' | 'WHATSAPP'; template: string; status: DeliveryStatus; at: string; error?: string; attempts: number
}
export interface ForumReply { id: string; authorName: string; authorRole: Role; body: string; at: string; endorsed: boolean }
export interface ForumThread {
  id: string; tenantId: string; sectionId: string; courseId: string; title: string; body: string
  authorName: string; authorRole: Role; authorId: string; createdAt: string; pinned: boolean; resolved: boolean; replies: ForumReply[]
}
export interface ApiKey { id: string; tenantId: string; name: string; prefix: string; hash: string; scopes: string[]; createdAt: string; createdBy: string; lastUsedAt?: string; revoked: boolean }
export interface Webhook { id: string; tenantId: string; url: string; events: string[]; secret: string; active: boolean; createdAt: string }
export interface WebhookDelivery { id: string; tenantId: string; webhookId: string; event: string; at: string; status: number; signature: string; payload: string }
export interface CredentialOffer { code: string; tenantId: string; credentialId: string; txCode: string; createdAt: string; expiresAt: string; accessToken?: string; nonce?: string; redeemedAt?: string; failedPins?: number }

// ---------------- RFID ----------------
export type GateReader = 'MAIN_GATE' | 'LIBRARY_GATE' | 'HOSTEL_GATE'
export interface GateEvent {
  id: string; tenantId: string; at: string; reader: GateReader; uid: string; kind: 'CARD' | 'BOOK' | 'PICKUP'
  holderId?: string; holderType?: 'LEARNER' | 'STAFF'; holderName?: string; direction?: 'IN' | 'OUT'
  result: 'OK' | 'LATE' | 'DENIED' | 'ALARM'; reason: string
}

// ---------------- Phase 7: advanced features ----------------

export type Bloom = 'REMEMBER' | 'UNDERSTAND' | 'APPLY' | 'ANALYSE' | 'EVALUATE' | 'CREATE'
export interface BankQuestion {
  id: string; tenantId: string; courseId: string; unit: string; type: 'MCQ' | 'SHORT' | 'LONG'
  topicId?: string; addedBy?: string // tagged to a topic, for topic practice
  marks: number; bloom: Bloom; difficulty: 'EASY' | 'MEDIUM' | 'HARD'; text: string; options?: string[]; answer: string; scheme: string
}
export interface QuestionPaper {
  id: string; tenantId: string; courseId: string; sectionId: string; title: string; totalMarks: number; minutes: number
  createdAt: string; createdBy: string
  sets: { name: string; questions: { questionId: string; no: number }[] }[]
  blueprint: Record<string, Record<Bloom, number>> // unit -> bloom -> marks
}
export interface OmrResult { id: string; tenantId: string; paperId: string; learnerId: string; set: string; answers: (string | null)[]; score: number; max: number; scannedAt: string; confidence: number }
export interface ExamSeating {
  id: string; tenantId: string; assessmentId: string; date: string; session: 'FN' | 'AN'; createdAt: string
  rooms: { room: string; capacity: number; invigilators: string[]; seats: { seat: string; learnerId: string; sectionId: string }[] }[]
}
export interface IntegrityEvent { at: string; kind: 'TAB_HIDDEN' | 'FULLSCREEN_EXIT' | 'PASTE' | 'COPY' | 'RIGHT_CLICK' }

export interface SafeguardingCase {
  id: string; tenantId: string; ref: string; createdAt: string; category: 'BULLYING' | 'ABUSE' | 'SELF_HARM' | 'NEGLECT' | 'ONLINE' | 'OTHER'
  pocso: boolean; anonymous: boolean; reporterId?: string; reporterRole?: Role; aboutLearnerId?: string; description: string
  status: 'NEW' | 'TRIAGED' | 'REFERRED' | 'CLOSED'; assignedTo?: string; reportDueBy?: string; reportedToAuthorityAt?: string
  actions: { at: string; by: string; text: string }[]
  followUpCode?: string // lets an anonymous reporter check progress
}
export interface MoodCheckin { id: string; tenantId: string; learnerId: string; date: string; mood: 1 | 2 | 3 | 4 | 5; note?: string }
export interface PickupPass { id: string; tenantId: string; learnerId: string; guardianUserId: string; date: string; personName: string; relation: string; otp: string; createdAt: string; usedAt?: string; usedBy?: string }

export interface Skill { id: string; name: string; group: 'TECHNICAL' | 'CORE' | 'DIGITAL' | 'DOMAIN'; framework: string }
export interface Iep {
  learnerId: string; tenantId: string; disability: string; udid?: string; reviewDue: string; coordinator: string
  accommodations: { extraTimePct: number; scribe: boolean; largePrint: boolean; separateRoom: boolean; screenReader: boolean; rest: boolean }
  goals: { id: string; area: string; goal: string; progress: number; updatedAt: string }[]
}
export interface Substitution { id: string; tenantId: string; leaveId: string; date: string; slotId: string; sectionId: string; courseId: string; period: number; absentStaffId: string; substituteId: string | null; reason: string }
export interface Instalment { due: string; amount: number; paid: boolean }
export interface InstalmentPlan { id: string; tenantId: string; invoiceId: string; createdAt: string; createdBy: string; instalments: Instalment[] }
export interface ScholarshipScheme { id: string; name: string; body: string; country: string; levels: LevelCode[]; categories?: string[]; incomeMax?: number; minScore?: number; gender?: 'F'; disability?: boolean; amount: string; deadline: string; url: string }
export interface ReadingRecord { id: string; tenantId: string; learnerId: string; date: string; passageId: string; language: string; wcpm: number; accuracy: number; level: 'LETTER' | 'WORD' | 'PARAGRAPH' | 'STORY'; mode: 'MANUAL' | 'SPEECH'; by: string }
export interface HouseAward { id: string; tenantId: string; learnerId: string; house: string; points: number; reason: string; by: string; at: string }
export interface Grant { id: string; tenantId: string; title: string; funder: string; piId: string; scholarIds: string[]; amount: number; start: string; end: string; heads: { head: string; budget: number; spent: number }[]; ucDue: string; status: 'ACTIVE' | 'CLOSED' }
export interface Equipment { id: string; tenantId: string; name: string; lab: string; ratePerHour: number; trainingRequired: boolean }
export interface EquipmentBooking { id: string; tenantId: string; equipmentId: string; userName: string; userId: string; date: string; from: string; to: string; purpose: string; grantId?: string }

// ---------------- Phase 8: school & college essentials ----------------

export type CertificateKind = 'TC' | 'BONAFIDE' | 'CHARACTER' | 'STUDY' | 'STUDY_CONDUCT' | 'MIGRATION'
export interface CertificateIssue { id: string; tenantId: string; kind: CertificateKind; serial: string; learnerId: string; issuedAt: string; issuedBy: string; fields: Record<string, string>; status: 'ISSUED' | 'CANCELLED'; cancelReason?: string }
export interface PromotionRun { id: string; tenantId: string; createdAt: string; createdBy: string; status: 'DRAFT' | 'APPLIED'; rows: { learnerId: string; fromSectionId: string; toSectionId: string | null; decision: 'PROMOTE' | 'DETAIN' | 'GRADUATE'; reason: string }[] }
export interface HomeworkEntry { id: string; tenantId: string; sectionId: string; courseId: string; date: string; dueDate: string; title: string; details: string; by: string; acks: { learnerId: string; at: string; by: string }[] }
export interface HealthRecord {
  learnerId: string; tenantId: string; allergies: string[]; conditions: string[]; medications: string[]
  vaccinations: { name: string; date: string }[]; checkups: { date: string; heightCm: number; weightKg: number; visionL: string; visionR: string; notes: string }[]
  visits: { id: string; at: string; complaint: string; action: string; sentHome: boolean; guardianInformed: boolean; by: string }[]
}
export interface Incident { id: string; tenantId: string; learnerId: string; at: string; category: 'LATE' | 'UNIFORM' | 'DISRUPTION' | 'BULLYING' | 'DAMAGE' | 'MALPRACTICE' | 'OTHER'; severity: 'MINOR' | 'MAJOR'; description: string; action: string; reportedBy: string; guardianInformed: boolean; resolved: boolean }
export interface Visitor { id: string; tenantId: string; name: string; phone: string; purpose: string; host: string; idProof: string; badge: string; inAt: string; outAt?: string }
export interface GatePass { id: string; tenantId: string; learnerId: string; reason: string; collector: string; requestedBy: string; requestedAt: string; status: 'REQUESTED' | 'APPROVED' | 'REJECTED' | 'LEFT'; decidedBy?: string; leftAt?: string }
export interface CalendarEvent { id: string; tenantId: string; title: string; date: string; endDate?: string; kind: 'HOLIDAY' | 'EXAM' | 'EVENT' | 'PTM' | 'MEETING'; audience: Role[]; notes?: string }
export interface PtmSlot { id: string; tenantId: string; eventId: string; staffId: string; start: string; minutes: number; booking?: { guardianUserId: string; learnerId: string; note: string; at: string }; mode: 'IN_PERSON' | 'ONLINE' }

export interface FeedbackResponse { id: string; tenantId: string; term: string; sectionId: string; courseId: string; staffId: string; ratings: Record<string, number>; comment: string; at: string }
export interface FeedbackReceipt { tenantId: string; term: string; learnerId: string; key: string } // proves a learner responded, without linking to the answers
export interface MentorMeeting { id: string; tenantId: string; learnerId: string; mentorId: string; date: string; concerns: ('ACADEMIC' | 'ATTENDANCE' | 'PERSONAL' | 'CAREER' | 'FINANCIAL')[]; notes: string; followUp: string }
export interface ElectiveOffer { id: string; tenantId: string; programIds: string[]; semester: number; code: string; name: string; faculty: string; capacity: number; description: string; basket: 'PROFESSIONAL' | 'OPEN' }
export interface ElectiveChoice { tenantId: string; learnerId: string; basket: ElectiveOffer['basket']; preferences: string[]; at: string; allotted?: string | null }
export interface Condonation { id: string; tenantId: string; learnerId: string; assessmentId: string; reason: string; by: string; at: string }
export interface RevalRequest { id: string; tenantId: string; learnerId: string; assessmentId: string; sectionId: string; courseId: string; kind: 'RETOTAL' | 'REVALUATION'; original: number; reason: string; fee: number; status: 'REQUESTED' | 'UNDER_REVIEW' | 'CHANGED' | 'NO_CHANGE'; revised?: number; at: string; decidedBy?: string; decidedAt?: string }
export interface Grievance { id: string; tenantId: string; ref: string; category: 'ACADEMIC' | 'EXAM' | 'FEES' | 'HOSTEL' | 'TRANSPORT' | 'RAGGING' | 'HARASSMENT' | 'INFRASTRUCTURE' | 'OTHER'; description: string; anonymous: boolean; raisedBy?: string; raisedRole?: Role; at: string; dueBy: string; status: 'OPEN' | 'IN_PROGRESS' | 'RESOLVED' | 'ESCALATED'; assignedTo?: string; updates: { at: string; by: string; text: string; public: boolean }[]; rating?: number; trackCode?: string }

// ---------------- Phase 9: finance, store, teaching quality, university operations ----------------

export type AccountType = 'ASSET' | 'LIABILITY' | 'EQUITY' | 'INCOME' | 'EXPENSE'
export interface LedgerAccount { code: string; name: string; type: AccountType }
export interface JournalLine { account: string; debit: number; credit: number }
export interface Journal { id: string; tenantId: string; date: string; narration: string; source: 'FEE' | 'RECEIPT' | 'PAYROLL' | 'PURCHASE' | 'ISSUE' | 'VENDOR_PAYMENT' | 'MANUAL' | 'BANK' | 'OPENING' | 'EXPENSE'; ref: string; lines: JournalLine[]; by?: string }
export interface BankLine { id: string; tenantId: string; date: string; description: string; amount: number /* + deposit, − withdrawal */; reference: string; matchedJournalId?: string; matchedBy?: 'AUTO' | 'MANUAL' }

export interface StockItem { id: string; tenantId: string; name: string; category: string; unit: string; reorderLevel: number; unitCost: number }
export interface StockMove { id: string; tenantId: string; itemId: string; date: string; qty: number; type: 'RECEIPT' | 'ISSUE' | 'ADJUST'; rate: number; ref: string; department?: string; by: string }
export interface Vendor { id: string; tenantId: string; name: string; gstin?: string; phone: string; city: string }
export interface PurchaseOrder { id: string; tenantId: string; number: string; vendorId: string; date: string; lines: { itemId: string; qty: number; rate: number }[]; gstPct: number; status: 'DRAFT' | 'APPROVED' | 'RECEIVED' | 'PAID' | 'CANCELLED'; approvedBy?: string; receivedAt?: string; paidAt?: string; by: string }

export interface SyllabusUnit { id: string; tenantId: string; courseId: string; no: number; title: string; topics: string[]; hours: number }
export interface LessonPlan {
  id: string; tenantId: string; sectionId: string; courseId: string; staffId: string; weekOf: string; unitId: string; topics: string[]
  objectives: string; activities: string; assessment: string; status: 'DRAFT' | 'SUBMITTED' | 'APPROVED' | 'CHANGES'; reviewer?: string; reviewNote?: string; delivered: string[]; outcomes?: string[]; updatedAt: string
}

export interface OsmBundle { id: string; tenantId: string; assessmentId: string; sectionId: string; courseId: string; questions: { no: number; text: string; max: number }[]; examinerId: string; createdAt: string; pushedAt?: string }
export interface AnswerScript { id: string; tenantId: string; bundleId: string; learnerId: string; code: string; answers: string[]; marks: (number | null)[]; notes: string[]; status: 'PENDING' | 'EVALUATED' | 'MODERATED'; evaluatedAt?: string; moderation?: { by: string; delta: number; note: string } }

export interface AffiliationApp {
  id: string; tenantId: string; number: string; college: string; city: string; principal: string; kind: 'NEW' | 'RENEWAL' | 'NEW_COURSE'
  programmes: { name: string; intake: number }[]; documents: { name: string; ok: boolean | null }[]
  stage: 'APPLIED' | 'SCRUTINY' | 'INSPECTION' | 'COMMITTEE' | 'APPROVED' | 'REJECTED'; fee: number; feePaid: boolean
  inspection?: { date: string; team: string[]; scores: Record<string, number>; report: string }; decision?: string; certificateNo?: string; validUntil?: string
  timeline: { at: string; by: string; text: string }[]; createdAt: string
}
export interface LiveAttendance { sessionId: string; tenantId: string; userId: string; name: string; role: Role; joinedAt: string; leftAt?: string }
export interface LiveChat { id: string; sessionId: string; tenantId: string; name: string; role: Role; text: string; at: string }

// ---------------- Phase 10: early years & primary ----------------
export type Mood = 'HAPPY' | 'CALM' | 'TIRED' | 'UPSET'
export type Ate = 'ALL' | 'MOST' | 'SOME' | 'NONE'
export interface DailyLog {
  id: string; tenantId: string; learnerId: string; sectionId: string; date: string
  meals: { meal: 'BREAKFAST' | 'LUNCH' | 'SNACK'; ate: Ate }[]; napMins: number | null; toilet: number; mood: Mood
  highlight: string; note: string; by: string; updatedAt: string; seenAt?: string; reply?: string
}
export type PhotoConsent = 'SHARE' | 'CLASS_ONLY' | 'NONE'
export interface Moment {
  id: string; tenantId: string; sectionId: string; date: string; caption: string; kind: 'PHOTO' | 'ARTWORK' | 'EVENT'
  image: string; learnerIds: string[]; by: string; hearts: string[]; portfolio: boolean
}
export type DevDomain = 'PHYSICAL' | 'SOCIO_EMOTIONAL' | 'LANGUAGE' | 'COGNITIVE' | 'CULTURAL'
export interface MilestoneStatus { learnerId: string; tenantId: string; milestoneId: string; status: 'NOT_YET' | 'EMERGING' | 'ACHIEVED'; at: string; by: string }
export interface Observation { id: string; tenantId: string; learnerId: string; domain: DevDomain; note: string; date: string; by: string; shared: boolean }
export interface NumeracyCheck {
  id: string; tenantId: string; learnerId: string; date: string; by: string
  scores: Record<string, number> // task id → correct items (out of 5)
  level: 'BEGINNER' | 'NUM_1_9' | 'NUM_10_99' | 'ADDITION' | 'SUBTRACTION' | 'MULT_DIV'
}
export interface PermissionSlip {
  id: string; tenantId: string; title: string; details: string; sectionIds: string[]; eventDate: string; deadline: string; fee: number; by: string; createdAt: string
  responses: { learnerId: string; answer: 'YES' | 'NO'; by: string; at: string; invoiceId?: string; note?: string }[]
}
export interface RteDraw { id: string; tenantId: string; programId: string; seats: number; seed: string; at: string; by: string; order: { applicationId: string; rank: number; selected: boolean }[] }
export interface MealDay { id: string; tenantId: string; date: string; menu: string[]; allergens: string[]; enrolled: number; served: number | null; recordedBy?: string; foodGrainKg?: number }
export interface MedicineRequest {
  id: string; tenantId: string; learnerId: string; medicine: string; dose: string; times: string[]; from: string; to: string; reason: string
  requestedBy: string; requestedAt: string; status: 'PENDING' | 'APPROVED' | 'DECLINED' | 'ENDED'; reviewedBy?: string
  doses: { at: string; time: string; by: string; given: boolean; note?: string }[]
}
export interface ShopItem { id: string; tenantId: string; name: string; category: 'UNIFORM' | 'BOOKS' | 'KIT' | 'OTHER'; price: number; sizes?: string[]; grades?: string[]; stock: Record<string, number> }
export interface ShopOrder {
  id: string; tenantId: string; number: string; learnerId: string; guardianUserId: string; lines: { itemId: string; size?: string; qty: number; price: number }[]
  status: 'PLACED' | 'READY' | 'COLLECTED' | 'CANCELLED'; invoiceId: string; createdAt: string; readyAt?: string; collectedAt?: string
}
export interface DaycarePlan { learnerId: string; tenantId: string; plan: 'HOURLY' | 'MONTHLY'; since: string }
export interface DaycareSession { id: string; tenantId: string; learnerId: string; date: string; inAt: string; outAt?: string; pickedBy?: string; by: string }
export interface OutcomeRecord { tenantId: string; learnerId: string; code: string; level: 1 | 2 | 3; at: string; by: string }
export interface PhotoConsentRecord { learnerId: string; tenantId: string; level: PhotoConsent; by: string; at: string }

// ---------------- CBSE report card inputs ----------------
export type CoGrade = 'A' | 'B' | 'C'
export interface CoScholastic { learnerId: string; tenantId: string; term: 1 | 2; work: CoGrade; art: CoGrade; health: CoGrade; discipline: CoGrade; remark: string; by: string; at: string }
export interface InternalMark { learnerId: string; tenantId: string; courseId: string; term: 1 | 2; notebook: number; enrichment: number } // out of 5 each

/** How a school's printed report cards look (Report cards → Design). */
export interface ReportCardDesign {
  template: 'classic' | 'modern' | 'compact'
  showRank: boolean; showAttendance: boolean; showCoScholastic: boolean; showGradingScale: boolean; showPhoto: boolean
  principalName: string; principalSign?: string // signature image as a data URL
  footerNote: string
  scheme?: 'CBSE' | 'ICSE' | 'STATE' | 'SIMPLE' // how marks are split into columns; default follows the board
  scale?: 'BOARD' | 'PERCENT' // board grades, or percentages only
  primaryHpc?: boolean // nursery–Grade 5 print the holistic progress card instead of marks
}

// ---------------- Growth: topic mastery, activities, goals, practice ----------------
/** Question-wise marks for one test in one class and subject. Totals are mirrored into the MarkSheet. */
export interface QuestionMarks {
  id: string // `${assessmentId}|${sectionId}|${courseId}`
  tenantId: string; assessmentId: string; sectionId: string; courseId: string
  questions: { no: number; topicId: string; max: number }[]
  marks: Record<string, (number | null)[]> // learnerId → mark per question (null = not attempted / absent)
  updatedAt: string; updatedBy: string
}
export type ActivityCategory = 'SPORTS' | 'ARTS' | 'MUSIC' | 'DANCE' | 'CLUB' | 'STEM' | 'SERVICE'
export interface Activity {
  id: string; tenantId: string; name: string; category: ActivityCategory; coachId: string; coachName: string
  days: number[]; time: string; venue: string; capacity: number; fee: number; grades: string; description: string
  skills: string[] // rubric dimensions coaches assess, e.g. Technique, Stamina, Teamwork
}
export type ActivityLevel = 'BEGINNER' | 'INTERMEDIATE' | 'ADVANCED' | 'COMPETITION'
export interface ActivityEnrolment { id: string; tenantId: string; activityId: string; learnerId: string; status: 'ENROLLED' | 'WAITLIST' | 'LEFT'; level: ActivityLevel; joinedOn: string; consentBy?: string }
export interface ActivitySession { id: string; tenantId: string; activityId: string; date: string; present: string[]; note?: string }
export interface ActivityAssessment { id: string; tenantId: string; activityId: string; learnerId: string; term: string; level: ActivityLevel; scores: Record<string, number>; note: string; talent?: string; by: string; at: string }
export interface Competition {
  id: string; tenantId: string; name: string; activityId?: string; category: ActivityCategory
  level: 'INTER_HOUSE' | 'INTER_SCHOOL' | 'ZONAL' | 'DISTRICT' | 'STATE' | 'NATIONAL'; date: string; venue: string
  results: { learnerId: string; position: 1 | 2 | 3 | null; award: string }[]
}
export interface GrowthGoal {
  id: string; tenantId: string; learnerId: string; term: string; area: 'ACADEMIC' | 'ACTIVITY' | 'SOCIAL' | 'HEALTH' | 'HABIT'
  title: string; measure: string; setBy: string; setByRole: Role; createdAt: string; due: string; status: 'ACTIVE' | 'DONE' | 'DROPPED'
  checkins: { at: string; by: string; byRole: Role; progress: number; note: string }[]
}
export interface PracticeSet {
  id: string; tenantId: string; learnerId: string; courseId: string; topicId: string; topicName: string; createdAt: string; createdBy: string
  questions: { text: string; options: string[]; answer: number; explain: string }[]
  answers?: number[]; score?: number; doneAt?: string
  mixed?: boolean // true when no topic-specific questions existed: general revision, not counted towards the topic
}

/** A school-defined office role, e.g. Accountant: module → none / view / manage. */
export interface StaffRole { id: string; tenantId: string; name: string; description: string; perms: Partial<Record<string, 'none' | 'view' | 'manage'>>; template?: string; createdAt: string }

/** A teacher's review of what a family sees on the Growth page. */
export interface InsightReview { learnerId: string; tenantId: string; approvedAt: string | null; by: string; hidden: string[]; tips: Record<string, string>; note: string }

/** A school's own topic list for one course (replaces the built-in list). */
export interface TopicSet { courseId: string; tenantId: string; topics: { id: string; name: string }[]; updatedBy: string; updatedAt: string }
