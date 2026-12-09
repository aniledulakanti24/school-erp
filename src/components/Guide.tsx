// In-app guidance: a short first-run tour per role, tips for the page you are on, and release notes.
import { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { Bell, CalendarCheck, ClipboardCheck, FileSpreadsheet, Keyboard, LayoutDashboard, MousePointerClick, Palette, Search, Smartphone, Sparkles, Wallet } from 'lucide-react'
import type { Role } from '@/types'
import { Button, Dialog } from './ui'

type Step = { icon: React.ReactNode; title: string; body: string }
const TOURS: Partial<Record<Role, Step[]>> = {
  INST_ADMIN: [
    { icon: <LayoutDashboard />, title: 'Your school at a glance', body: 'The home page shows today’s attendance, fees, admissions and what needs you first. Press Customize to add, move or resize any widget.' },
    { icon: <FileSpreadsheet />, title: 'Bring your data in', body: 'Learners → Import takes your existing Excel or CSV sheet. Match the columns, fix any flagged rows, and import. Staff work the same way.' },
    { icon: <MousePointerClick />, title: 'Act on many at once', body: 'Tick students in a list to message their parents, move them to another section, assign a bus route or export them.' },
    { icon: <Bell />, title: 'Nothing slips', body: 'The bell gathers approvals, unmarked registers, early-leave requests and payments. Turn on browser notifications in its settings.' },
    { icon: <Palette />, title: 'Make it yours', body: 'Settings → Branding sets your logo, colours and motto across the site, the phone app and report cards. Simple mode hides modules you don’t use.' },
  ],
  FACULTY: [
    { icon: <LayoutDashboard />, title: 'Your day', body: 'Home shows your classes, registers to mark, work to grade and learners who need attention.' },
    { icon: <ClipboardCheck />, title: 'Attendance in seconds', body: 'Everyone starts present. Type roll numbers like “3 7 L5”, or press P, A, L or E on a learner. Parents of absent children get an SMS.' },
    { icon: <Smartphone />, title: 'On your phone', body: 'Open “App view” and add it to your home screen: mark attendance, enter marks, set homework, apply for leave and post class photos.' },
    { icon: <Keyboard />, title: 'Shortcuts', body: 'Press ? anywhere for keyboard shortcuts, Ctrl K to search, and g then a to jump to attendance.' },
  ],
  STUDENT: [
    { icon: <LayoutDashboard />, title: 'Your dashboard', body: 'See today’s classes, what is due, your attendance and marks. Customize it to show what matters to you.' },
    { icon: <CalendarCheck />, title: 'Keep above 75%', body: 'Attendance below 75% can stop you sitting exams. The trend chart shows how you are doing week by week.' },
    { icon: <Search />, title: 'Find anything', body: 'Press Ctrl K to search lessons, results, fees and pages.' },
  ],
  GUARDIAN: [
    { icon: <LayoutDashboard />, title: 'Everything about your children', body: 'Switch between children at the top. Attendance, homework, fees and messages are on one page.' },
    { icon: <Wallet />, title: 'Pay and sign in a tap', body: 'Pay fees online and sign the homework diary from the phone app.' },
    { icon: <Smartphone />, title: 'Use the app', body: 'Open App view and add it to your home screen for absence notes, bus tracking, PTM booking and photos.' },
  ],
}

const seenKey = (uid: string) => `unifiedtree-erp-tour-${uid}`
export const startTour = () => window.dispatchEvent(new Event('unifiedtree-tour'))

/** Shows once per person on their home page (parents already get their own welcome), and again from Help → Take the tour. */
export function RoleTour({ role, userId }: { role: Role; userId: string }) {
  const steps = TOURS[role]
  const { pathname } = useLocation()
  const [i, setI] = useState<number | null>(null)
  useEffect(() => {
    let seen = true
    try { seen = !!localStorage.getItem(seenKey(userId)) } catch { /* private mode */ }
    if (!seen && pathname === '/' && role !== 'GUARDIAN' && steps) setI(0)
    const on = () => setI(0)
    window.addEventListener('unifiedtree-tour', on)
    return () => window.removeEventListener('unifiedtree-tour', on)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  if (i === null || !steps) return null
  const done = () => { try { localStorage.setItem(seenKey(userId), '1') } catch { /* private mode */ } setI(null) }
  const s = steps[i]
  return (
    <Dialog open onClose={done} title={s.title} description={`Step ${i + 1} of ${steps.length}`}
      footer={<><Button variant="ghost" className="me-auto" onClick={done}>Skip</Button>{i > 0 && <Button variant="outline" onClick={() => setI(i - 1)}>Back</Button>}<Button onClick={() => (i + 1 < steps.length ? setI(i + 1) : done())}>{i + 1 < steps.length ? 'Next' : 'Done'}</Button></>}>
      <div className="flex gap-4">
        <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand [&_svg]:size-6">{s.icon}</span>
        <p className="text-sm leading-relaxed text-foreground/85">{s.body}</p>
      </div>
      <div className="mt-5 flex justify-center gap-1.5">{steps.map((_, k) => <span key={k} className={k === i ? 'h-1.5 w-5 rounded-full bg-brand' : 'size-1.5 rounded-full bg-border-strong'} />)}</div>
    </Dialog>
  )
}

/** Short, practical tips for the page you are on (shown in the Help menu). Longest matching path wins. */
const PAGE_HELP: Record<string, string[]> = {
  '/': ['Press Customize to add, remove, resize or move widgets. Your layout is saved for you.', 'Change the period at the top to compare with the same number of days before.'],
  '/learners': ['Tick learners to message parents, move section, assign a bus route or export.', 'Import brings in an Excel or CSV sheet; existing admission numbers are updated, not duplicated.', 'Click a learner for fees, health, documents and a full timeline.'],
  '/staff': ['Tick staff to message them or export a list.', 'The load bar turns red at 36 periods a week.'],
  '/attendance': ['Type roll numbers in quick entry: “3 7 12” absent, “L5” late, “E9” excused, “20-22” a range.', 'Focus a row and press P, A, L or E; it moves to the next learner.', 'A parent’s absence note pre-marks the child as excused.'],
  '/timetable': ['Drag a period to another cell to move it; dropping on a filled cell swaps them.', 'While dragging, green cells are free for that teacher and red cells clash.', 'Red outlines mark clashes, a subject three times a day, or a teacher with too many periods.'],
  '/fees/counter': ['Type a name, admission number or the last digits of a parent’s phone, then Enter. Enter again collects.', 'Use the quick-amount buttons for overdue-only or the oldest due.'],
  '/exams/report-cards': ['Design sets the layout, what is shown and the principal’s signature for every card.', 'Print class prints all cards at once, one per page (two per page in Compact).'],
  '/admissions': ['Drag cards across the board to move applicants between stages.', 'Share the public application form link on your website and social media.'],
  '/import': ['Your own column names are fine; you match them on the next screen.', 'Nothing is saved until you have checked the preview. Download the rows to fix, correct them and import again.'],
  '/settings': ['Branding changes the logo, colours and motto everywhere, including the phone app and report cards.', 'Simple mode hides modules a small school rarely needs.'],
  '/communication': ['Choose the audience carefully: whole school, a class, or only parents.', 'Message delivery shows which SMS and WhatsApp messages arrived.'],
}
export function pageHelp(path: string) {
  const key = Object.keys(PAGE_HELP).filter((k) => (k === '/' ? path === '/' : path === k || path.startsWith(k + '/'))).sort((a, b) => b.length - a.length)[0]
  return key ? PAGE_HELP[key] : null
}

export const RELEASE = '2026.12'
const NOTES: { icon: React.ReactNode; title: string; body: string }[] = [
  { icon: <FileSpreadsheet />, title: 'Import from Excel', body: 'Bring students and staff in from any spreadsheet, with column matching and error checks.' },
  { icon: <MousePointerClick />, title: 'Bulk actions', body: 'Tick rows to message parents, move sections, assign bus routes or export.' },
  { icon: <LayoutDashboard />, title: 'Complete student profile', body: 'Fees, health, conduct, documents, messages and a dated timeline on one page.' },
  { icon: <Palette />, title: 'Your school’s look', body: 'Logo, motto and colour on the sidebar, phone app, login and report cards. Three report card layouts with signatures.' },
  { icon: <Bell />, title: 'Notification centre', body: 'One place for what needs you, with browser notifications you control.' },
  { icon: <CalendarCheck />, title: 'Drag-and-drop timetable', body: 'Move or swap periods with clash warnings as you drag.' },
  { icon: <Smartphone />, title: 'Richer phone apps', body: 'Teachers enter marks and apply for leave; parents send absence notes, book PTMs and track the bus.' },
  { icon: <Sparkles />, title: 'Simple mode', body: 'Small schools can hide advanced modules from the menus.' },
]
export function WhatsNewDialog({ onClose }: { onClose: () => void }) {
  return (
    <Dialog open onClose={onClose} title="What’s new" description={`Release ${RELEASE}`} footer={<Button onClick={onClose}>Got it</Button>}>
      <ul className="space-y-3">{NOTES.map((n) => <li key={n.title} className="flex gap-3"><span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-brand-soft text-brand [&_svg]:size-4">{n.icon}</span><span><span className="block text-sm font-medium">{n.title}</span><span className="text-[13px] text-muted-foreground">{n.body}</span></span></li>)}</ul>
    </Dialog>
  )
}
