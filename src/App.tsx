import { lazy, Suspense, type ReactNode } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { SessionProvider, useSession } from '@/lib/session'
import { AppShell } from '@/components/AppShell'
import { PageTranslator } from '@/components/PageTranslator'
import { Skeleton, ToastProvider } from '@/components/ui'
import type { Role } from '@/types'
import LoginPage from '@/pages/LoginPage'
import { routerBase } from '@/lib/utils'

const DashboardPage = lazy(() => import('@/pages/dashboard/DashboardPage'))
const LearnersPage = lazy(() => import('@/pages/LearnersPage'))
const LearnerDetailPage = lazy(() => import('@/pages/LearnerDetailPage'))
const StaffPage = lazy(() => import('@/pages/StaffPage'))
const StaffDirectoryPage = lazy(() => import('@/pages/StaffDirectoryPage'))
const AcademicsPage = lazy(() => import('@/pages/AcademicsPage'))
const TimetablePage = lazy(() => import('@/pages/TimetablePage'))
const AttendancePage = lazy(() => import('@/pages/AttendancePage'))
const ResearchPage = lazy(() => import('@/pages/ResearchPage'))
const SettingsPage = lazy(() => import('@/pages/SettingsPage'))
const AuditPage = lazy(() => import('@/pages/AuditPage'))
const TenantsPage = lazy(() => import('@/pages/platform/TenantsPage'))
const FrameworksPage = lazy(() => import('@/pages/platform/FrameworksPage'))
const LanguagesPage = lazy(() => import('@/pages/platform/LanguagesPage'))
const RoadmapPage = lazy(() => import('@/pages/RoadmapPage'))
const MyProfilePage = lazy(() => import('@/pages/MyProfilePage'))
const AdmissionsPage = lazy(() => import('@/pages/AdmissionsPage'))
const PublicApplyPage = lazy(() => import('@/pages/PublicApplyPage'))
const ExamsPage = lazy(() => import('@/pages/ExamsPage'))
const ResultsPage = lazy(() => import('@/pages/ResultsPage'))
const FeesPage = lazy(() => import('@/pages/FeesPage'))
const CommunicationPage = lazy(() => import('@/pages/CommunicationPage'))
const LibraryPage = lazy(() => import('@/pages/LibraryPage'))
const LearnPage = lazy(() => import('@/pages/LearnPage'))
const ClassPage = lazy(() => import('@/pages/ClassPage'))
const InsightsPage = lazy(() => import('@/pages/InsightsPage'))
const IdCardsPage = lazy(() => import('@/pages/IdCardsPage'))
const IdCardPrintPage = lazy(() => import('@/pages/IdCardPrintPage'))
const CardOrdersPage = lazy(() => import('@/pages/platform/CardOrdersPage'))
const CredentialsPage = lazy(() => import('@/pages/CredentialsPage'))
const WalletPage = lazy(() => import('@/pages/WalletPage'))
const VerifyPage = lazy(() => import('@/pages/VerifyPage'))
const MeritPage = lazy(() => import('@/pages/MeritPage'))
const AccountingPage = lazy(() => import('@/pages/AccountingPage'))
const DeliveryPage = lazy(() => import('@/pages/DeliveryPage'))
const LibraryImportPage = lazy(() => import('@/pages/LibraryImportPage'))
const ImportPage = lazy(() => import('@/pages/ImportPage'))
const GrowthPage = lazy(() => import('@/pages/growth/GrowthPage'))
const ClassMapPage = lazy(() => import('@/pages/growth/ClassMapPage'))
const QuestionMarksPage = lazy(() => import('@/pages/growth/QuestionMarksPage'))
const ActivitiesPage = lazy(() => import('@/pages/growth/ActivitiesPage'))
const RolesPage = lazy(() => import('@/pages/RolesPage'))
const TopicsPage = lazy(() => import('@/pages/growth/TopicsPage'))
const QuestionBankPage = lazy(() => import('@/pages/growth/QuestionBankPage'))
const CampusesPage = lazy(() => import('@/pages/CampusesPage'))
const YearEndPage = lazy(() => import('@/pages/YearEndPage'))
const DevelopersPage = lazy(() => import('@/pages/DevelopersPage'))
const RfidPage = lazy(() => import('@/pages/RfidPage'))
const ReadinessPage = lazy(() => import('@/pages/platform/ReadinessPage'))
const PapersPage = lazy(() => import('@/pages/PapersPage'))
const SeatingPage = lazy(() => import('@/pages/SeatingPage'))
const WellbeingPage = lazy(() => import('@/pages/WellbeingPage'))
const PickupPage = lazy(() => import('@/pages/PickupPage'))
const SkillsPage = lazy(() => import('@/pages/SkillsPage'))
const InclusionPage = lazy(() => import('@/pages/InclusionPage'))
const SubstitutionsPage = lazy(() => import('@/pages/SubstitutionsPage'))
const FeeInsightsPage = lazy(() => import('@/pages/FeeInsightsPage'))
const AnalyticsPage = lazy(() => import('@/pages/AnalyticsPage'))
const ReadingPage = lazy(() => import('@/pages/ReadingPage'))
const HousesPage = lazy(() => import('@/pages/HousesPage'))
const ResearchHubPage = lazy(() => import('@/pages/ResearchHubPage'))
const CertificatesPage = lazy(() => import('@/pages/CertificatesPage'))
const DiaryPage = lazy(() => import('@/pages/DiaryPage'))
const HealthPage = lazy(() => import('@/pages/HealthPage'))
const FrontOfficePage = lazy(() => import('@/pages/FrontOfficePage'))
const CalendarPage = lazy(() => import('@/pages/CalendarPage'))
const FeedbackPage = lazy(() => import('@/pages/FeedbackPage'))
const MentoringPage = lazy(() => import('@/pages/MentoringPage'))
const ElectivesPage = lazy(() => import('@/pages/ElectivesPage'))
const ExamServicesPage = lazy(() => import('@/pages/ExamServicesPage'))
const GrievancesPage = lazy(() => import('@/pages/GrievancesPage'))
const AccountsPage = lazy(() => import('@/pages/AccountsPage'))
const ExpensesPage = lazy(() => import('@/pages/ExpensesPage'))
const StorePage = lazy(() => import('@/pages/StorePage'))
const LessonPlansPage = lazy(() => import('@/pages/LessonPlansPage'))
const OsmPage = lazy(() => import('@/pages/OsmPage'))
const AffiliationPage = lazy(() => import('@/pages/AffiliationPage'))
const LiveClassPage = lazy(() => import('@/pages/LiveClassPage'))
const MobileAppPage = lazy(() => import('@/pages/MobileAppPage'))
const DailyReportsPage = lazy(() => import('@/pages/DailyReportsPage'))
const MomentsPage = lazy(() => import('@/pages/MomentsPage'))
const DevelopmentPage = lazy(() => import('@/pages/DevelopmentPage'))
const NumeracyPage = lazy(() => import('@/pages/NumeracyPage'))
const PermissionsPage = lazy(() => import('@/pages/PermissionsPage'))
const EntryChecksPage = lazy(() => import('@/pages/EntryChecksPage'))
const MealsPage = lazy(() => import('@/pages/MealsPage'))
const MedicinesPage = lazy(() => import('@/pages/MedicinesPage'))
const ShopPage = lazy(() => import('@/pages/ShopPage'))
const DaycarePage = lazy(() => import('@/pages/DaycarePage'))
const OutcomesPage = lazy(() => import('@/pages/OutcomesPage'))
const FeeCounterPage = lazy(() => import('@/pages/FeeCounterPage'))
const DayBookPage = lazy(() => import('@/pages/DayBookPage'))
const DefaultersPage = lazy(() => import('@/pages/DefaultersPage'))
const AttendanceRegisterPage = lazy(() => import('@/pages/AttendanceRegisterPage'))
const ReportCardsPage = lazy(() => import('@/pages/ReportCardsPage'))
const TabulationPage = lazy(() => import('@/pages/TabulationPage'))
const ApprovalsPage = lazy(() => import('@/pages/ApprovalsPage'))
const HrPage = lazy(() => import('@/pages/HrPage'))
const StaffAttendancePage = lazy(() => import('@/pages/hr/StaffAttendancePage'))
const RecruitmentPage = lazy(() => import('@/pages/hr/RecruitmentPage'))
const AppraisalsPage = lazy(() => import('@/pages/hr/AppraisalsPage'))
const AssetsPage = lazy(() => import('@/pages/AssetsPage'))
const MarketingPage = lazy(() => import('@/pages/MarketingPage'))
const AutomationPage = lazy(() => import('@/pages/AutomationPage'))
const TransportPage = lazy(() => import('@/pages/TransportPage'))
const HostelPage = lazy(() => import('@/pages/HostelPage'))
const HpcPage = lazy(() => import('@/pages/HpcPage'))
const AccreditationPage = lazy(() => import('@/pages/AccreditationPage'))
const PlacementsPage = lazy(() => import('@/pages/PlacementsPage'))
const AlumniPage = lazy(() => import('@/pages/AlumniPage'))
const MarketplacePage = lazy(() => import('@/pages/MarketplacePage'))

const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, refetchOnWindowFocus: false } } })

function Loading() {
  return (
    <div className="space-y-4">
      <Skeleton className="h-8 w-64" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-28" />)}
      </div>
      <Skeleton className="h-72" />
    </div>
  )
}

function Protected({ children, roles }: { children: ReactNode; roles?: Role[] }) {
  const { me, loading } = useSession()
  if (loading) return <div className="p-6"><Loading /></div>
  if (!me) return <Navigate to="/login" replace />
  if (roles && !roles.includes(me.user.role)) return <Navigate to="/" replace />
  return (
    <AppShell>
      <Suspense fallback={<Loading />}>{children}</Suspense>
    </AppShell>
  )
}

const ADMIN: Role[] = ['INST_ADMIN']
const STAFFISH: Role[] = ['INST_ADMIN', 'FACULTY']

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <SessionProvider>
          <PageTranslator />
          <BrowserRouter basename={routerBase}>
            <Routes>
              <Route path="/login" element={<LoginPage />} />
              <Route path="/" element={<Protected><DashboardPage /></Protected>} />
              <Route path="/learners" element={<Protected roles={STAFFISH}><LearnersPage /></Protected>} />
              <Route path="/learners/:id" element={<Protected roles={['INST_ADMIN', 'FACULTY', 'GUARDIAN']}><LearnerDetailPage /></Protected>} />
              <Route path="/me" element={<Protected roles={['STUDENT']}><MyProfilePage /></Protected>} />
              <Route path="/staff" element={<Protected roles={ADMIN}><StaffPage /></Protected>} />
              <Route path="/staff/directory" element={<Protected roles={['INST_ADMIN', 'FACULTY', 'STUDENT', 'GUARDIAN']}><StaffDirectoryPage /></Protected>} />
              <Route path="/academics" element={<Protected roles={ADMIN}><AcademicsPage /></Protected>} />
              <Route path="/timetable" element={<Protected roles={['INST_ADMIN', 'FACULTY', 'STUDENT']}><TimetablePage /></Protected>} />
              <Route path="/attendance" element={<Protected roles={STAFFISH}><AttendancePage /></Protected>} />
              <Route path="/research" element={<Protected roles={['INST_ADMIN', 'FACULTY', 'STUDENT']}><ResearchPage /></Protected>} />
              <Route path="/settings" element={<Protected roles={ADMIN}><SettingsPage /></Protected>} />
              <Route path="/audit" element={<Protected roles={['INST_ADMIN', 'SUPER_ADMIN']}><AuditPage /></Protected>} />
              <Route path="/platform/tenants" element={<Protected roles={['SUPER_ADMIN']}><TenantsPage /></Protected>} />
              <Route path="/platform/frameworks" element={<Protected roles={['SUPER_ADMIN']}><FrameworksPage /></Protected>} />
              <Route path="/platform/languages" element={<Protected roles={['SUPER_ADMIN']}><LanguagesPage /></Protected>} />
              <Route path="/roadmap" element={<Protected><RoadmapPage /></Protected>} />
              <Route path="/admissions" element={<Protected roles={ADMIN}><AdmissionsPage /></Protected>} />
              <Route path="/exams" element={<Protected roles={STAFFISH}><ExamsPage /></Protected>} />
              <Route path="/results" element={<Protected roles={['STUDENT', 'GUARDIAN']}><ResultsPage /></Protected>} />
              <Route path="/fees" element={<Protected roles={['INST_ADMIN', 'STUDENT', 'GUARDIAN']}><FeesPage /></Protected>} />
              <Route path="/communication" element={<Protected roles={['INST_ADMIN', 'FACULTY', 'STUDENT', 'GUARDIAN']}><CommunicationPage /></Protected>} />
              <Route path="/learn" element={<Protected roles={['INST_ADMIN', 'FACULTY', 'STUDENT', 'GUARDIAN']}><LearnPage /></Protected>} />
              <Route path="/learn/:sectionId/:courseId" element={<Protected roles={['INST_ADMIN', 'FACULTY', 'STUDENT', 'GUARDIAN']}><ClassPage /></Protected>} />
              <Route path="/credentials" element={<Protected roles={ADMIN}><CredentialsPage /></Protected>} />
              <Route path="/idcards" element={<Protected roles={STAFFISH}><IdCardsPage /></Protected>} />
              <Route path="/idcards/print" element={<Suspense fallback={<div className="p-6"><Loading /></div>}><IdCardPrintPage /></Suspense>} />
              <Route path="/platform/card-orders" element={<Protected roles={['SUPER_ADMIN']}><CardOrdersPage /></Protected>} />
              <Route path="/wallet" element={<Protected roles={['STUDENT', 'GUARDIAN']}><WalletPage /></Protected>} />
              <Route path="/verify" element={<Suspense fallback={<div className="p-6"><Loading /></div>}><VerifyPage /></Suspense>} />
              <Route path="/verify/:id" element={<Suspense fallback={<div className="p-6"><Loading /></div>}><VerifyPage /></Suspense>} />
              <Route path="/insights" element={<Protected roles={STAFFISH}><InsightsPage /></Protected>} />
              <Route path="/library" element={<Protected roles={['INST_ADMIN', 'STUDENT', 'GUARDIAN']}><LibraryPage /></Protected>} />
              <Route path="/admissions/merit" element={<Protected roles={ADMIN}><MeritPage /></Protected>} />
              <Route path="/fees/accounting" element={<Protected roles={ADMIN}><AccountingPage /></Protected>} />
              <Route path="/communication/delivery" element={<Protected roles={ADMIN}><DeliveryPage /></Protected>} />
              <Route path="/library/import" element={<Protected roles={ADMIN}><LibraryImportPage /></Protected>} />
              <Route path="/import" element={<Protected roles={ADMIN}><ImportPage /></Protected>} />
              <Route path="/growth" element={<Protected><GrowthPage /></Protected>} />
              <Route path="/growth/class" element={<Protected roles={['INST_ADMIN', 'FACULTY']}><ClassMapPage /></Protected>} />
              <Route path="/growth/:learnerId" element={<Protected><GrowthPage /></Protected>} />
              <Route path="/exams/questions" element={<Protected roles={['INST_ADMIN', 'FACULTY']}><QuestionMarksPage /></Protected>} />
              <Route path="/activities" element={<Protected><ActivitiesPage /></Protected>} />
              <Route path="/settings/roles" element={<Protected roles={ADMIN}><RolesPage /></Protected>} />
              <Route path="/exams/topics" element={<Protected roles={['INST_ADMIN', 'FACULTY']}><TopicsPage /></Protected>} />
              <Route path="/exams/question-bank" element={<Protected roles={['INST_ADMIN', 'FACULTY']}><QuestionBankPage /></Protected>} />
              <Route path="/campuses" element={<Protected roles={ADMIN}><CampusesPage /></Protected>} />
              <Route path="/settings/year-end" element={<Protected roles={ADMIN}><YearEndPage /></Protected>} />
              <Route path="/developers" element={<Protected roles={ADMIN}><DevelopersPage /></Protected>} />
              <Route path="/rfid" element={<Protected roles={ADMIN}><RfidPage /></Protected>} />
              <Route path="/platform/readiness" element={<Protected roles={['SUPER_ADMIN']}><ReadinessPage /></Protected>} />
              <Route path="/exams/papers" element={<Protected roles={STAFFISH}><PapersPage /></Protected>} />
              <Route path="/exams/seating" element={<Protected roles={ADMIN}><SeatingPage /></Protected>} />
              <Route path="/wellbeing" element={<Protected roles={['INST_ADMIN', 'FACULTY', 'STUDENT', 'GUARDIAN']}><WellbeingPage /></Protected>} />
              <Route path="/pickup" element={<Protected roles={['INST_ADMIN', 'GUARDIAN']}><PickupPage /></Protected>} />
              <Route path="/skills" element={<Protected roles={['INST_ADMIN', 'FACULTY', 'STUDENT', 'GUARDIAN']}><SkillsPage /></Protected>} />
              <Route path="/inclusion" element={<Protected roles={STAFFISH}><InclusionPage /></Protected>} />
              <Route path="/substitutions" element={<Protected roles={STAFFISH}><SubstitutionsPage /></Protected>} />
              <Route path="/fees/insights" element={<Protected roles={['INST_ADMIN', 'STUDENT', 'GUARDIAN']}><FeeInsightsPage /></Protected>} />
              <Route path="/analytics" element={<Protected roles={ADMIN}><AnalyticsPage /></Protected>} />
              <Route path="/reading" element={<Protected roles={['INST_ADMIN', 'FACULTY', 'STUDENT', 'GUARDIAN']}><ReadingPage /></Protected>} />
              <Route path="/houses" element={<Protected roles={['INST_ADMIN', 'FACULTY', 'STUDENT', 'GUARDIAN']}><HousesPage /></Protected>} />
              <Route path="/research/hub" element={<Protected roles={['INST_ADMIN', 'FACULTY', 'STUDENT']}><ResearchHubPage /></Protected>} />
              <Route path="/certificates" element={<Protected roles={ADMIN}><CertificatesPage /></Protected>} />
              <Route path="/diary" element={<Protected roles={['INST_ADMIN', 'FACULTY', 'STUDENT', 'GUARDIAN']}><DiaryPage /></Protected>} />
              <Route path="/health" element={<Protected roles={['INST_ADMIN', 'FACULTY', 'STUDENT', 'GUARDIAN']}><HealthPage /></Protected>} />
              <Route path="/front-office" element={<Protected roles={['INST_ADMIN', 'FACULTY', 'GUARDIAN']}><FrontOfficePage /></Protected>} />
              <Route path="/calendar" element={<Protected roles={['INST_ADMIN', 'FACULTY', 'STUDENT', 'GUARDIAN']}><CalendarPage /></Protected>} />
              <Route path="/feedback" element={<Protected roles={['INST_ADMIN', 'FACULTY', 'STUDENT']}><FeedbackPage /></Protected>} />
              <Route path="/mentoring" element={<Protected roles={['INST_ADMIN', 'FACULTY', 'STUDENT']}><MentoringPage /></Protected>} />
              <Route path="/electives" element={<Protected roles={['INST_ADMIN', 'FACULTY', 'STUDENT']}><ElectivesPage /></Protected>} />
              <Route path="/exam-services" element={<Protected roles={['INST_ADMIN', 'STUDENT', 'GUARDIAN']}><ExamServicesPage /></Protected>} />
              <Route path="/grievances" element={<Protected roles={['INST_ADMIN', 'FACULTY', 'STUDENT', 'GUARDIAN']}><GrievancesPage /></Protected>} />
              <Route path="/accounts" element={<Protected roles={ADMIN}><AccountsPage /></Protected>} />
              <Route path="/expenses" element={<Protected roles={ADMIN}><ExpensesPage /></Protected>} />
              <Route path="/store" element={<Protected roles={ADMIN}><StorePage /></Protected>} />
              <Route path="/lesson-plans" element={<Protected roles={STAFFISH}><LessonPlansPage /></Protected>} />
              <Route path="/exams/osm" element={<Protected roles={STAFFISH}><OsmPage /></Protected>} />
              <Route path="/affiliation" element={<Protected roles={ADMIN}><AffiliationPage /></Protected>} />
              <Route path="/live/:id" element={<Protected roles={['INST_ADMIN', 'FACULTY', 'STUDENT', 'GUARDIAN']}><LiveClassPage /></Protected>} />
              <Route path="/app" element={<Suspense fallback={null}><MobileAppPage /></Suspense>} />
              <Route path="/daily" element={<Protected roles={['INST_ADMIN', 'FACULTY', 'STUDENT', 'GUARDIAN']}><DailyReportsPage /></Protected>} />
              <Route path="/moments" element={<Protected roles={['INST_ADMIN', 'FACULTY', 'STUDENT', 'GUARDIAN']}><MomentsPage /></Protected>} />
              <Route path="/development" element={<Protected roles={['INST_ADMIN', 'FACULTY', 'STUDENT', 'GUARDIAN']}><DevelopmentPage /></Protected>} />
              <Route path="/numeracy" element={<Protected roles={['INST_ADMIN', 'FACULTY', 'STUDENT', 'GUARDIAN']}><NumeracyPage /></Protected>} />
              <Route path="/outcomes" element={<Protected roles={['INST_ADMIN', 'FACULTY', 'STUDENT', 'GUARDIAN']}><OutcomesPage /></Protected>} />
              <Route path="/permissions" element={<Protected roles={['INST_ADMIN', 'FACULTY', 'GUARDIAN']}><PermissionsPage /></Protected>} />
              <Route path="/admissions/entry" element={<Protected roles={ADMIN}><EntryChecksPage /></Protected>} />
              <Route path="/meals" element={<Protected roles={['INST_ADMIN', 'STUDENT', 'GUARDIAN']}><MealsPage /></Protected>} />
              <Route path="/medicines" element={<Protected roles={['INST_ADMIN', 'FACULTY', 'GUARDIAN']}><MedicinesPage /></Protected>} />
              <Route path="/shop" element={<Protected roles={['INST_ADMIN', 'GUARDIAN']}><ShopPage /></Protected>} />
              <Route path="/daycare" element={<Protected roles={['INST_ADMIN', 'FACULTY', 'GUARDIAN']}><DaycarePage /></Protected>} />
              <Route path="/fees/counter" element={<Protected roles={ADMIN}><FeeCounterPage /></Protected>} />
              <Route path="/fees/daybook" element={<Protected roles={ADMIN}><DayBookPage /></Protected>} />
              <Route path="/fees/defaulters" element={<Protected roles={ADMIN}><DefaultersPage /></Protected>} />
              <Route path="/attendance/register" element={<Protected roles={STAFFISH}><AttendanceRegisterPage /></Protected>} />
              <Route path="/exams/report-cards" element={<Protected roles={['INST_ADMIN', 'FACULTY', 'STUDENT', 'GUARDIAN']}><ReportCardsPage /></Protected>} />
              <Route path="/exams/tabulation" element={<Protected roles={STAFFISH}><TabulationPage /></Protected>} />
              <Route path="/approvals" element={<Protected roles={ADMIN}><ApprovalsPage /></Protected>} />
              <Route path="/hr" element={<Protected roles={STAFFISH}><HrPage /></Protected>} />
              <Route path="/hr/attendance" element={<Protected roles={['INST_ADMIN', 'FACULTY']}><StaffAttendancePage /></Protected>} />
              <Route path="/hr/recruitment" element={<Protected roles={ADMIN}><RecruitmentPage /></Protected>} />
              <Route path="/hr/appraisals" element={<Protected roles={['INST_ADMIN', 'FACULTY']}><AppraisalsPage /></Protected>} />
              <Route path="/assets" element={<Protected roles={ADMIN}><AssetsPage /></Protected>} />
              <Route path="/marketing" element={<Protected roles={ADMIN}><MarketingPage /></Protected>} />
              <Route path="/automation" element={<Protected roles={ADMIN}><AutomationPage /></Protected>} />
              <Route path="/transport" element={<Protected roles={['INST_ADMIN', 'FACULTY', 'STUDENT', 'GUARDIAN']}><TransportPage /></Protected>} />
              <Route path="/hostel" element={<Protected roles={['INST_ADMIN', 'FACULTY', 'STUDENT']}><HostelPage /></Protected>} />
              <Route path="/hpc" element={<Protected roles={STAFFISH}><HpcPage /></Protected>} />
              <Route path="/accreditation" element={<Protected roles={ADMIN}><AccreditationPage /></Protected>} />
              <Route path="/placements" element={<Protected roles={['INST_ADMIN', 'FACULTY', 'STUDENT', 'GUARDIAN']}><PlacementsPage /></Protected>} />
              <Route path="/alumni" element={<Protected roles={['INST_ADMIN', 'STUDENT']}><AlumniPage /></Protected>} />
              <Route path="/marketplace" element={<Protected roles={ADMIN}><MarketplacePage /></Protected>} />
              <Route path="/apply/:subdomain" element={<Suspense fallback={<div className="p-6"><Loading /></div>}><PublicApplyPage /></Suspense>} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </BrowserRouter>
        </SessionProvider>
      </ToastProvider>
    </QueryClientProvider>
  )
}
