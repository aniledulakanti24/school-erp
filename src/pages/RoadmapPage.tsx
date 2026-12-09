import { useTranslation } from 'react-i18next'
import { Award, Banknote, BookOpenCheck, Bot, CheckCircle2, Library } from 'lucide-react'
import { Badge, Card, CardContent, CardHeader, CardTitle, PageHeader } from '@/components/ui'

const PHASES = [
  {
    name: 'Phase 1 — Foundation', status: 'Live in this build',
    items: [
      [CheckCircle2, 'Multi-tenant SaaS shell, branding & framework packs'], [CheckCircle2, '5 role portals incl. kids mode'],
      [CheckCircle2, 'All ISO languages + RTL, locale formats'], [CheckCircle2, 'Learners, staff, programmes, courses, sections'],
      [CheckCircle2, 'Timetable with clash detection'], [CheckCircle2, 'Attendance with guardian alerts & early-warning'],
      [CheckCircle2, 'PhD scholar registry & milestones'], [CheckCircle2, 'Audit log'],
    ],
  },
  {
    name: 'Phase 2 — Core operations', status: 'Live in this build',
    items: [
      [CheckCircle2, 'Admissions CRM: enquiry → offer → enrol, quotas, document checks, public application form'],
      [CheckCircle2, 'Exams & gradebook: scheduling, marks entry, publishing, subject analysis, CO attainment'],
      [CheckCircle2, 'Report cards with framework grades, SGPA / CGPA / GPA, rank and printable PDF'],
      [CheckCircle2, 'Fees: structures, concessions, invoices, online payment (test mode), receipts, reminders'],
      [CheckCircle2, 'Announcements by audience & channel, safeguarded messaging, unread badges'],
      [CheckCircle2, 'Library catalogue, issue / return rules, overdue fines'],
    ],
  },
  {
    name: 'Phase 2b — Operations', status: 'Live in this build',
    items: [
      [CheckCircle2, 'HR & payroll with country rules: India new-regime TDS, PF, ESI, PT; UAE gratuity; loss-of-pay from unpaid leave'],
      [CheckCircle2, 'Leave entitlements, applications with overlap and balance checks, approvals'],
      [CheckCircle2, 'Transport routes with live bus position and stop ETAs; hostel rooms, beds and allocation rules'],
      [CheckCircle2, 'Holistic Progress Card (NEP 2020): teacher, self and parent voices'],
    ],
  },
  {
    name: 'Phase 3 — AI & LMS', status: 'Live in this build',
    items: [
      [CheckCircle2, 'LMS: lessons, assignments with rubrics, auto-marked quizzes, live classes, progress tracking, kids mode'],
      [CheckCircle2, 'AI early-warning: explainable dropout / failure risk with suggested interventions'],
      [CheckCircle2, 'AI timetable solver: clash-free, balanced schedules in one click'],
      [CheckCircle2, 'AI grading assistant (teacher-confirmed) and similarity check'],
      [CheckCircle2, 'UnifiedTree Assistant & course tutor — grounded in your data and lessons, Claude-ready'],
    ],
  },
  {
    name: 'Phase 3b — Verifiable credentials', status: 'Live in this build',
    items: [
      [CheckCircle2, 'W3C Verifiable Credentials 2.0, signed with ECDSA P-256 (ecdsa-jcs-2019), did:web issuer identity'],
      [CheckCircle2, 'Open Badges 3.0 badges, progress reports, grade cards, transcripts, enrolment letters, PhD milestones'],
      [CheckCircle2, 'Public verifier with QR codes, revocation status and a hash-chained anchoring ledger'],
      [CheckCircle2, 'Learner wallet with holder-controlled sharing'],
      [CheckCircle2, 'Academic Bank of Credits / ECTS credit bank, NEP 2020 exit milestones, DigiLocker push (sandbox)'],
    ],
  },
  {
    name: 'ID cards & physical cards', status: 'Live in this build',
    items: [
      [CheckCircle2, 'Bulk e-ID generation from Excel / CSV with a photo ZIP, row-by-row validation'],
      [CheckCircle2, 'Five card templates at true CR80 size with QR-verified signed e-ID and barcode'],
      [CheckCircle2, 'A4 duplex print sheets, lost / reissue with automatic revocation, e-ID in the wallet'],
      [CheckCircle2, 'Physical card orders: PVC, lanyard, RFID, NFC — quote, pay (test mode), print, ship, track'],
    ],
  },
  {
    name: 'Phase 3c — Research & compliance', status: 'Live in this build',
    items: [
      [CheckCircle2, 'Full PhD lifecycle: six-monthly reports, RAC / DRC meetings, publications with ORCID sync'],
      [CheckCircle2, 'Thesis similarity check with UGC 2018 levels, examiner reports, viva and a signed doctoral degree'],
      [CheckCircle2, 'Accreditation & statutory reports computed from live data: UDISE+, AISHE, NIRF, NAAC, NBA, ESG — CSV and print'],
    ],
  },
  {
    name: 'Phase 4 — Ecosystem', status: 'Live in this build',
    items: [
      [CheckCircle2, 'Placements: drives, CGPA eligibility from the credit bank, shortlists, offers, one-offer policy, statistics'],
      [CheckCircle2, 'Alumni network with mentorship requests'],
      [CheckCircle2, 'Integration marketplace: DigiLocker, ABC, Razorpay, Stripe, Zoom, Teams, WhatsApp, ORCID, LTI… (sandbox)'],
      [CheckCircle2, 'Installable web app (PWA) with home-screen shortcuts'],
    ],
  },
  {
    name: 'Phase 5 — Integrations & scale', status: 'Live in this build',
    items: [
      [CheckCircle2, 'Merit lists and round-wise seat allotment with reservation (open merit first, then OBC / SC / ST / EWS / RTE seats)'],
      [CheckCircle2, 'Accounting export to Tally (XML vouchers), Xero, QuickBooks and CSV'],
      [CheckCircle2, 'Message delivery log for email, SMS (DLT templates) and WhatsApp, with failure reasons and retry'],
      [CheckCircle2, 'MARC 21 import / export (ISO 2709 and MARCXML) for Koha, Evergreen and OCLC catalogues'],
      [CheckCircle2, 'Class discussion boards, adaptive learning paths with module mastery, xAPI learning record store, SCORM import'],
      [CheckCircle2, 'OpenID4VCI credential offers to external wallets, with a built-in wallet simulator'],
      [CheckCircle2, 'Public REST API with scoped keys, an interactive console and HMAC-signed webhooks'],
      [CheckCircle2, 'IPEDS- and HESA-style international returns'],
    ],
  },
  {
    name: 'Phase 6 — Production readiness', status: 'Live in this build',
    items: [
      [CheckCircle2, 'Offline-first: pages stay readable offline; attendance, marks and lesson progress queue and sync later, with conflict detection'],
      [CheckCircle2, 'RFID / NFC simulators: campus, library and hostel gates (late arrivals, curfew, lost-card and anti-theft alarms) and a library self-checkout kiosk'],
      [CheckCircle2, 'Attendance pre-filled from gate taps'],
      [CheckCircle2, 'Production readiness page: live API inventory, data model, OpenAPI 3.1 export and go-live checklist (docs/BACKEND.md)'],
    ],
  },
  {
    name: 'Phase 7 — Advanced features', status: 'Live in this build',
    items: [
      [CheckCircle2, 'Question-paper generator with Bloom’s blueprint, Sets A/B, answer keys; on-device OMR marking from a phone photo'],
      [CheckCircle2, 'Exam seating that interleaves sections, resource room for support plans, fair invigilation; quiz integrity signals'],
      [CheckCircle2, 'Safeguarding with POCSO 24-hour clock, anonymous reporting, mood check-ins with pattern alerts, verified child pick-up'],
      [CheckCircle2, 'Skills graph (NSQF / ESCO-style) with job readiness and gap-closing courses'],
      [CheckCircle2, 'Support plans (RPwD Act) with extra time applied automatically; auto substitutes when leave is approved'],
      [CheckCircle2, 'Fee-default risk, instalment plans, scholarship matcher (NSP, AICTE, DST …); plain-words analytics and a policy what-if simulator'],
      [CheckCircle2, 'Reading fluency (WCPM, ASER levels), houses, streaks and badges, on-device translation of announcements'],
      [CheckCircle2, 'Research grants and utilisation, lab equipment booking, collaboration network; accessibility menu and keyboard focus pass'],
    ],
  },
  {
    name: 'Phase 8 — School & college essentials', status: 'Live in this build',
    items: [
      [CheckCircle2, 'Benchmarked against Fedena, Entab, Teachmint, MyClassboard, Camu, Linways and MasterSoft (docs/BENCHMARK.md)'],
      [CheckCircle2, 'Dashboards with KPI trends, “what to do first”, “needs attention” and a getting-started checklist'],
      [CheckCircle2, 'Schools: TC / bonafide / character certificates, year-end promotion, homework diary, health & infirmary, incidents, front office, calendar & PTM booking'],
      [CheckCircle2, 'Colleges: anonymous course feedback, mentoring, elective allotment, hall tickets with condonation, revaluation, grievances & anti-ragging'],
    ],
  },
  {
    name: 'Phase 9 — Closing the gap with India’s leaders', status: 'Live in this build',
    items: [
      [CheckCircle2, 'Double-entry accounts kept automatically from fees, payroll and the store: trial balance, income & expenditure, balance sheet, ledgers, journal entries'],
      [CheckCircle2, 'Bank reconciliation: statement import, auto-match by amount and date, record bank-only items; store & purchasing with GST, maker–checker approval and stock alerts'],
      [CheckCircle2, 'Weekly lesson plans against the syllabus with HoD / coordinator approval and topic-level coverage versus term progress'],
      [CheckCircle2, 'On-screen marking of masked answer scripts with moderation and push to the gradebook; college affiliation for universities (scrutiny → inspection → committee → certificate)'],
      [CheckCircle2, 'Virtual classroom with whiteboard, chat, raise-hand and attendance; app-style view for students and parents'],
    ],
  },
  {
    name: 'Phase 10 — Early years & primary', status: 'Live in this build',
    items: [
      [CheckCircle2, 'Daily reports for nursery to Grade 3 (meals, nap, mood, highlight) with parent replies; class photos and portfolios that respect each family’s photo consent'],
      [CheckCircle2, 'Development across the five NCF-FS domains with age-band milestones, observations and Vidya Pravesh; NIPUN numeracy levels against grade targets; learning-outcome tracking tied to lesson plans'],
      [CheckCircle2, 'Permission slips with e-consent and trip fees; entry-age check and a published, repeatable RTE 25% lottery'],
      [CheckCircle2, 'School meals with allergy alerts and the PM POSHAN return; medicines given at school with parent consent and a dose log; parent shop for uniforms and book kits; day-care with authorised pick-up and monthly billing'],
    ],
  },
  {
    name: 'Needs a production backend', status: 'Next',
    items: [
      [Bot, 'Server, database and live Claude integration (docs/BACKEND.md, docs/AI.md)'], [Banknote, 'Live Razorpay / Stripe charges and real SMS, WhatsApp and email sending'],
      [Award, 'Production ABC, DigiLocker and UDISE+ connections; OID4VCI reachable by phone wallets'],
      [BookOpenCheck, 'Store-published mobile apps (Capacitor wrapper of the PWA); WebRTC media server for live-class audio and video'], [Library, 'Physical RFID readers posting to /api/rfid/tap'],
    ],
  },
] as const

export default function RoadmapPage() {
  const { t } = useTranslation()
  return (
    <>
      <PageHeader title={t('nav.roadmap')} description="The full module plan is in docs/BLUEPRINT.md." />
      <div className="grid gap-4 lg:grid-cols-2">
        {PHASES.map((p) => (
          <Card key={p.name}>
            <CardHeader>
              <CardTitle>{p.name}</CardTitle>
              <Badge variant={p.status.startsWith('Live') ? 'success' : p.status === 'Next' ? 'info' : 'muted'}>{p.status}</Badge>
            </CardHeader>
            <CardContent>
              <ul className="space-y-2.5 text-sm">
                {p.items.map(([Icon, label]) => (
                  <li key={label} className="flex items-start gap-2.5">
                    <Icon className={p.status.startsWith('Live') ? 'mt-0.5 size-4 shrink-0 text-success' : 'mt-0.5 size-4 shrink-0 text-muted-foreground'} />
                    {label}
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        ))}
      </div>
    </>
  )
}
