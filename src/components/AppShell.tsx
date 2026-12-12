import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useQuery } from '@tanstack/react-query'
import {
  Award, BadgeCheck, Banknote, BedDouble, BookOpen, BrainCircuit, Briefcase, Building2, Bus, CalendarDays, CalendarPlus,
  Check, ChevronRight, ChevronsUpDown, ClipboardCheck, FileBarChart2, FileSpreadsheet, FlaskConical, Globe2, GraduationCap,
  Zap, HeartHandshake, HelpCircle, IdCard, Layers, LayoutDashboard, Library, LogOut, Megaphone, MessagesSquare, Moon, MonitorPlay,
  Menu, Package, PanelLeft, Plus, ChevronDown, History, Keyboard, Puzzle, ScrollText, Search, Settings, ShieldCheck, Smile, Sparkles, Star, Sun, UserCircle2, UserPlus, Users,
  Wallet, Receipt, X, ListOrdered, Send, Code, Nfc, Server, Repeat, HeartPulse, KeyRound, Accessibility, FileText, Armchair, Coins, BookOpenText, Trophy, TrendingDown, BarChart3, Compass, CalendarRange, AlertOctagon, DoorOpen, FileBadge, Stethoscope, UsersRound, ListChecks, Ticket, MessageSquareHeart, NotebookPen, Landmark, Boxes, ClipboardList, ScanLine, Building, Smartphone, Images, Sprout, Calculator, BookCheck, FileSignature, UserCheck, Utensils, Pill, ShoppingBag, Baby, HandCoins, BookOpenCheck, BellRing, Table2, Tags } from 'lucide-react'
import { api } from '@/lib/api'
import { useMe, useSession } from '@/lib/session'
import { useNotificationCounts } from '@/lib/queries'
import { activeChild, flatPages, hubFor, workspaceFor, type NavItem } from '@/lib/navigation'
import type { Learner, Tenant, User } from '@/types'
import { AssistantLauncher, openAssistant } from './AssistantLauncher'
import { Avatar, Button, HeaderStyle, useToast } from './ui'
import { ShortcutsDialog, useShortcuts } from './Shortcuts'
import { SchoolMark } from './SchoolMark'
import { NotificationCenter } from './NotificationCenter'
import type { Perms } from '@/lib/permissions'
import { PHRASES } from '@/i18n/phrases'
import { pageHelp, RELEASE, RoleTour, startTour, WhatsNewDialog } from './Guide'
import { LanguagePicker, PhoneLanguageButton } from './LanguagePicker'
import { InstallButton } from './InstallButton'
import { OfflineStatus } from './OfflineStatus'
import { PunchButton } from './PunchButton'
import { A11yMenu } from './A11yMenu'
import { cn } from '@/lib/utils'
import { rememberVisit, usePins } from '@/lib/pins'

const ICONS: Record<string, ReactNode> = {
  Award: <Award />, Receipt: <Receipt />, BadgeCheck: <BadgeCheck />, Banknote: <Banknote />, BedDouble: <BedDouble />, BookOpen: <BookOpen />, BrainCircuit: <BrainCircuit />,
  Briefcase: <Briefcase />, Building2: <Building2 />, Bus: <Bus />, CalendarDays: <CalendarDays />, CalendarPlus: <CalendarPlus />, ClipboardCheck: <ClipboardCheck />,
  FileBarChart2: <FileBarChart2 />, FileSpreadsheet: <FileSpreadsheet />, FlaskConical: <FlaskConical />, Globe2: <Globe2 />, GraduationCap: <GraduationCap />,
  Zap: <Zap />, HeartHandshake: <HeartHandshake />, IdCard: <IdCard />, Layers: <Layers />, LayoutDashboard: <LayoutDashboard />, Library: <Library />, Megaphone: <Megaphone />,
  MessagesSquare: <MessagesSquare />, MonitorPlay: <MonitorPlay />, Package: <Package />, Puzzle: <Puzzle />, ScrollText: <ScrollText />, Settings: <Settings />,
  ShieldCheck: <ShieldCheck />, ListOrdered: <ListOrdered />, Nfc: <Nfc />, Server: <Server />, Repeat: <Repeat />, HeartPulse: <HeartPulse />, KeyRound: <KeyRound />, Accessibility: <Accessibility />, FileText: <FileText />, Armchair: <Armchair />, Coins: <Coins />, BookOpenText: <BookOpenText />, Trophy: <Trophy />, TrendingDown: <TrendingDown />, BarChart3: <BarChart3 />, Compass: <Compass />, CalendarRange: <CalendarRange />, AlertOctagon: <AlertOctagon />, DoorOpen: <DoorOpen />, FileBadge: <FileBadge />, Stethoscope: <Stethoscope />, UsersRound: <UsersRound />, ListChecks: <ListChecks />, Ticket: <Ticket />, MessageSquareHeart: <MessageSquareHeart />, NotebookPen: <NotebookPen />, Send: <Send />, Code: <Code />, Smile: <Smile />, Sparkles: <Sparkles />, UserPlus: <UserPlus />, Users: <Users />, Wallet: <Wallet />, Landmark: <Landmark />, Boxes: <Boxes />, ClipboardList: <ClipboardList />, ScanLine: <ScanLine />, Building: <Building />, Smartphone: <Smartphone />, Table2: <Table2 />, HandCoins: <HandCoins />, BookOpenCheck: <BookOpenCheck />, BellRing: <BellRing />, Sun: <Sun />, Images: <Images />, Sprout: <Sprout />, Calculator: <Calculator />, BookCheck: <BookCheck />, FileSignature: <FileSignature />, UserCheck: <UserCheck />, Utensils: <Utensils />, Pill: <Pill />, ShoppingBag: <ShoppingBag />, Baby: <Baby />, Tags: <Tags />, Star: <Star />,
}

const store = {
  get: (k: string, d: string) => { try { return localStorage.getItem(k) ?? d } catch { return d } },
  set: (k: string, v: string) => { try { localStorage.setItem(k, v) } catch { /* private mode */ } },
}

function useTheme() {
  const [dark, setDark] = useState(() => {
    const v = store.get('unifiedtree-erp-theme', '')
    return v ? v === 'dark' : typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches
  })
  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark)
    store.set('unifiedtree-erp-theme', dark ? 'dark' : 'light')
  }, [dark])
  return [dark, setDark] as const
}

export function ThemeToggle() {
  const [dark, setDark] = useTheme()
  return (
    <Button variant="ghost" size="icon" onClick={() => setDark(!dark)} aria-label="Toggle theme">
      {dark ? <Sun /> : <Moon />}
    </Button>
  )
}

/** Sidebar label: the workspace wording in English, the translated module name in other languages. */
function useLabel() {
  const { t, i18n } = useTranslation()
  const lang = (i18n.resolvedLanguage ?? 'en').split('-')[0]
  const en = lang === 'en'
  return (it: Pick<NavItem, 'label' | 'key'>) => (en ? it.label : t(it.key, { defaultValue: PHRASES[lang]?.[it.label] ?? it.label }))
}

/** Close a popover on outside click or Escape. */
function useDismiss(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null)
  const cb = useRef(close)
  useEffect(() => { cb.current = close })
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) cb.current() }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') cb.current() }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey) }
  }, [open])
  return ref
}

type Ws = ReturnType<typeof workspaceFor>

export function AppShell({ children }: { children: ReactNode }) {
  const { user, tenant } = useMe()
  const { role: staffRole, staffDirectory } = useMe()
  const ws = useMemo(() => workspaceFor(user.role, tenant, staffRole?.perms as Perms | undefined, staffDirectory ? [] : ['/staff/directory']), [user.role, tenant, staffRole, staffDirectory])
  const [mobileOpen, setMobileOpen] = useState(false)
  const [collapsed, setCollapsed] = useState(() => store.get('unifiedtree-erp-sidebar', '') === 'collapsed')
  const [account, setAccount] = useState(false)
  const [search, setSearch] = useState(false)
  const keys = useShortcuts(user.role)
  const location = useLocation()
  const [path, setPath] = useState(location.pathname)
  if (path !== location.pathname) { setPath(location.pathname); setMobileOpen(false); setAccount(false) }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setSearch(true) } }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  useEffect(() => { rememberVisit(user.id, location.pathname) }, [user.id, location.pathname])
  const toggleSidebar = () => {
    if (window.matchMedia('(min-width: 1024px)').matches) { const v = !collapsed; setCollapsed(v); store.set('unifiedtree-erp-sidebar', v ? 'collapsed' : '') } else setMobileOpen(true)
  }

  return (
    <div className="flex min-h-screen">
      <a href="#main" className="skip-link">Skip to main content</a>
      <aside className={cn('sticky top-0 hidden h-screen shrink-0 border-e border-sidebar-border bg-sidebar text-sidebar-foreground transition-[width] lg:block print:hidden', collapsed ? 'w-[68px]' : 'w-64')}>
        <Sidebar ws={ws} collapsed={collapsed} />
      </aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden" onClick={() => setMobileOpen(false)}>
          <div className="absolute inset-0 bg-black/40" />
          <aside className="absolute inset-y-0 start-0 w-72 border-e border-sidebar-border bg-sidebar text-sidebar-foreground shadow-pop" onClick={(e) => e.stopPropagation()}>
            <Sidebar ws={ws} collapsed={false} />
          </aside>
        </div>
      )}
      {account && <AccountDrawer ws={ws} onClose={() => setAccount(false)} />}
      {search && <CommandPalette ws={ws} onClose={() => setSearch(false)} />}
      {keys.help && <ShortcutsDialog role={user.role} onClose={() => keys.setHelp(false)} />}
      {user.role !== 'SUPER_ADMIN' && <RoleTour role={user.role} userId={user.id} />}
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar ws={ws} onToggle={toggleSidebar} onSearch={() => setSearch(true)} onAccount={() => setAccount(true)} />
        <main id="main" tabIndex={-1} className="mx-auto w-full max-w-[1320px] flex-1 px-4 pb-28 pt-4 outline-none sm:px-8 sm:pt-6 lg:pb-16 lg:pt-7"><SectionTabs ws={ws} /><PageChrome ws={ws} role={user.role}>{children}</PageChrome></main>
        <MobileNav ws={ws} onMenu={() => setMobileOpen(true)} onSearch={() => setSearch(true)} />
        <AssistantLauncher />
      </div>
    </div>
  )
}

function Sidebar({ ws, collapsed }: { ws: Ws; collapsed: boolean }) {
  const { t } = useTranslation()
  const { user, tenant } = useMe()
  const label = useLabel()
  const counts = useNotificationCounts(user.role !== 'SUPER_ADMIN')
  const approvals = useQuery({ queryKey: ['approvals'], queryFn: () => api.get<{ items: unknown[] }>('/approvals'), enabled: user.role === 'INST_ADMIN', refetchInterval: 60_000 })
  const badges = { unread: (counts.data?.announcements ?? 0) + (counts.data?.messages ?? 0), approvals: approvals.data?.items.length ?? 0 }
  const foldKey = `unifiedtree-erp-folded-${user.id}`
  const [folded, setFolded] = useState<string[]>(() => { try { return JSON.parse(store.get(foldKey, '[]')) as string[] } catch { return [] } })
  const toggleFold = (id: string) => { const next = folded.includes(id) ? folded.filter((x) => x !== id) : [...folded, id]; setFolded(next); store.set(foldKey, JSON.stringify(next)) }
  const { pathname } = useLocation()
  const { pins: favs, toggle: toggleFav } = usePins(user.id)
  const all = flatPages(ws.groups)
  const favItems = favs.map((to) => all.find((x) => x.to === to)).filter((x): x is NavItem => !!x)
  const groups = [...(favItems.length ? [{ id: 'favourites', items: favItems }] : []), ...ws.groups]
  const [switcher, setSwitcher] = useState(false)
  const switchRef = useDismiss(switcher, () => setSwitcher(false))
  const navigate = useNavigate()
  const { signOut } = useSession()

  return (
    <nav className="flex h-full flex-col" aria-label="Main">
      <div ref={switchRef} className="relative p-3">
        <button onClick={() => setSwitcher(!switcher)} className={cn('flex w-full cursor-pointer items-center gap-3 rounded-lg p-2 text-start hover:bg-sidebar-hover', collapsed && 'justify-center p-1')} aria-expanded={switcher} aria-label="Switch institution">
          <SchoolMark tenant={tenant} />
          {!collapsed && <span className="min-w-0 flex-1"><span className="block truncate text-[13px] font-semibold text-sidebar-strong">{tenant?.name ?? 'UnifiedTree'}</span><span className="block truncate text-xs text-sidebar-muted">{t(`shell.ws_${user.role}`, ws.name)}</span></span>}
          {!collapsed && <ChevronsUpDown className="size-4 shrink-0 text-sidebar-muted" />}
        </button>
        {switcher && (
          <div className="absolute start-3 top-full z-50 w-64 rounded-xl border border-border bg-card p-2 text-foreground shadow-pop">
            <p className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{t('shell.institutions', 'Institutions')}</p>
            <div className="flex items-center gap-2 rounded-lg px-2 py-2 text-sm font-medium"><Building2 className="size-4 text-muted-foreground" /><span className="flex-1 truncate">{tenant?.name ?? 'UnifiedTree Platform'}</span><Check className="size-4 text-brand" /></div>
            <button onClick={() => { signOut(); navigate('/login') }} className="flex w-full cursor-pointer items-center gap-2 rounded-lg border-t border-border px-2 py-2 text-sm hover:bg-muted"><Plus className="size-4" />{t('shell.switchInstitution', 'Switch institution')}</button>
          </div>
        )}
      </div>
      <div className="flex-1 space-y-3 overflow-y-auto px-2.5 pb-3">
        {groups.map((g) => (
          <div key={g.id}>
            {collapsed ? <div className="mx-2 mb-1 border-t border-sidebar-border" /> : (
              <button onClick={() => toggleFold(g.id)} aria-expanded={!folded.includes(g.id)} className="mb-1 flex w-full cursor-pointer items-center justify-between px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-sidebar-muted hover:text-sidebar-strong">
                {t(`navGroup.${g.id}`, g.id)}<ChevronRight className={cn('size-3 transition-transform', !folded.includes(g.id) && 'rotate-90')} />
              </button>
            )}
            {(collapsed || !folded.includes(g.id) || g.items.some((it) => it.to === pathname || hubFor(ws.groups, pathname) === it)) && g.items.map((it) => {
              const n = it.badge ? badges[it.badge] : 0
              const fav = favs.includes(it.to)
              return (
                <div key={`${g.id}-${it.to}`} className="group relative">
                  <NavLink to={it.to} end={!it.children} title={collapsed ? label(it) : undefined}
                    className={({ isActive: exact }) => { const isActive = it.children ? hubFor(ws.groups, pathname) === it : exact; return cn('flex items-center gap-2.5 rounded-lg px-2.5 py-[7px] text-[13.5px] transition-colors [&>svg]:size-4 [&>svg]:shrink-0', collapsed && 'justify-center px-0', isActive ? 'relative bg-brand-soft font-semibold text-brand after:absolute after:inset-y-1.5 after:-end-3 after:w-[3px] after:rounded-full after:bg-brand' : 'text-sidebar-foreground hover:bg-sidebar-hover hover:text-sidebar-strong') }}>
                    {ICONS[it.icon] ?? <LayoutDashboard />}
                    {!collapsed && <span className="flex-1 truncate">{label(it)}</span>}
                    {!collapsed && it.children && !n && <span className="text-[11px] tabular-nums text-sidebar-muted group-hover:invisible">{it.children.length}</span>}
                    {n > 0 && (collapsed ? <span className="absolute end-2 top-1.5 size-2 rounded-full bg-danger" /> : <span className="rounded-full bg-sidebar-hover px-1.5 text-[11px] font-semibold tabular-nums text-sidebar-strong group-hover:invisible">{n}</span>)}
                  </NavLink>
                  {!collapsed && (
                    <button onClick={() => toggleFav(it.to)} className="absolute end-2 top-1/2 hidden -translate-y-1/2 cursor-pointer rounded p-1 text-sidebar-muted hover:text-sidebar-strong group-hover:block" aria-label={fav ? `Remove ${label(it)} from favourites` : `Add ${label(it)} to favourites`}>
                      <Star className={cn('size-3.5', fav && 'fill-current text-amber-300')} />
                    </button>
                  )}
                </div>
              )
            })}
          </div>
        ))}
      </div>
    </nav>
  )
}

function TopBar({ ws, onToggle, onSearch, onAccount }: { ws: Ws; onToggle: () => void; onSearch: () => void; onAccount: () => void }) {
  const { pathname } = useLocation()
  const tips = pageHelp(pathname)
  const [news, setNews] = useState(false)
  const unseen = (() => { try { return localStorage.getItem('unifiedtree-erp-release') !== RELEASE } catch { return false } })()
  const { t } = useTranslation()
  const label = useLabel()
  const { user, tenant } = useMe()
  const navigate = useNavigate()
  const [menu, setMenu] = useState<'' | 'new' | 'bell' | 'help' | 'quick' | 'me'>('')
  const close = () => setMenu('')
  const newRef = useDismiss(menu === 'new', close)
  const bellRef = useDismiss(menu === 'bell', close)
  const helpRef = useDismiss(menu === 'help', close)
  const quickRef = useDismiss(menu === 'quick', close)
  const meRef = useDismiss(menu === 'me', close)
  const { pins, recent, toggle, isPinned } = usePins(user.id)
  const pages = usePageIndex(ws)
  const toast = useToast()
  const pop = 'absolute end-0 top-full z-50 mt-2 rounded-xl border border-border bg-card p-1 shadow-pop'
  const hub = hubFor(ws.groups, pathname)
  const item = (hub?.children ? activeChild(hub, pathname) : undefined) ?? flatPages(ws.groups).find((p) => p.to === pathname)
  const divider = <span className="mx-1 hidden h-6 w-px bg-border sm:block" aria-hidden />

  return (
    <header className="sticky top-0 z-30 border-b border-border/80 bg-card/95 shadow-[0_1px_0_rgba(17,24,39,0.02),0_6px_16px_-12px_rgba(76,81,191,0.25)] backdrop-blur-md print:hidden">
      <div className="flex h-14 items-center gap-2 px-3 sm:px-5">
        <Button variant="ghost" size="icon" className="hidden shrink-0 lg:inline-flex" onClick={onToggle} aria-label="Toggle sidebar"><PanelLeft /></Button>
        {/* phones and tablets: school mark and the current page instead of the menu button (the menu lives in the bottom bar) */}
        <div className="flex min-w-0 flex-1 items-center gap-2.5 lg:hidden">
          <SchoolMark tenant={tenant} />
          <div className="min-w-0 leading-tight"><p className="truncate text-[15px] font-semibold">{item ? label(item) : t("shell.home", "Home")}</p><p className="truncate text-[11px] text-muted-foreground">{tenant?.name ?? "UnifiedTree"}</p></div>
        </div>

        <div ref={quickRef} className="group/title relative hidden min-w-0 items-center gap-0.5 lg:flex">
          <button onClick={() => setMenu(menu === 'quick' ? '' : 'quick')} aria-expanded={menu === 'quick'} aria-label="Quick access: pinned and recent pages" className="flex min-w-0 cursor-pointer items-center gap-2.5 rounded-xl py-1 pe-2 ps-1 text-start transition-colors hover:bg-muted/70">
            <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-brand-soft text-brand [&_svg]:size-4">{(item && ICONS[item.icon]) ?? <LayoutDashboard />}</span>
            <span className="max-w-56 truncate text-[15px] font-semibold text-foreground">{item ? label(item) : tenant?.name ?? 'Home'}</span>
            <ChevronDown className={cn('size-4 shrink-0 text-muted-foreground transition-transform', menu === 'quick' && 'rotate-180')} />
          </button>
          {item && <button onClick={() => { toggle(item.to); toast(isPinned(item.to) ? 'Removed from favourites' : 'Added to favourites') }} aria-pressed={isPinned(item.to)} aria-label={isPinned(item.to) ? 'Remove from favourites' : 'Add to favourites'} title={isPinned(item.to) ? 'Remove from favourites' : 'Add to favourites'} className={cn('grid size-8 shrink-0 cursor-pointer place-items-center rounded-lg transition hover:bg-muted', isPinned(item.to) ? 'text-amber-500' : 'text-muted-foreground opacity-0 group-hover/title:opacity-100 focus-visible:opacity-100')}><Star className={cn('size-4', isPinned(item.to) && 'fill-current')} /></button>}
          {menu === 'quick' && <QuickAccess pages={pages} pins={pins} recent={recent.filter((x) => x !== pathname)} onUnpin={toggle} onGo={(to) => { close(); navigate(to) }} />}
        </div>

        <button onClick={onSearch} className="group mx-auto hidden h-9 min-w-0 flex-1 cursor-pointer items-center sm:flex gap-2.5 rounded-full border border-transparent bg-muted/70 px-3.5 text-[13px] text-muted-foreground transition-all hover:border-border hover:bg-card md:max-w-sm xl:max-w-md" aria-label="Search everything">
          <Search className="size-4 shrink-0 transition-colors group-hover:text-brand" /><span className="flex-1 truncate text-start">{t('shell.searchEverything', 'Search everything…')}</span>
          <kbd className="hidden rounded-md border border-border bg-card px-1.5 py-0.5 font-sans text-[11px] font-medium shadow-sm sm:inline">Ctrl K</kbd>
        </button>

        <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
          <div ref={newRef} className="relative hidden lg:block">
            <Button onClick={() => setMenu(menu === 'new' ? '' : 'new')} aria-expanded={menu === 'new'} aria-label={t('shell.new', 'New')} className="rounded-full shadow-sm"><Plus /><span className="hidden sm:inline">{t('shell.new', 'New')}</span></Button>
            {menu === 'new' && (
              <div className={cn(pop, 'w-60')}>
                <p className="px-3 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Create</p>
                {ws.newMenu.map((x) => <button key={x.label} onClick={() => { close(); navigate(x.to) }} className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-sm hover:bg-muted [&>span>svg]:size-4"><span className="grid size-7 place-items-center rounded-lg bg-brand-soft text-brand">{ICONS[x.icon] ?? <Plus />}</span>{x.label}</button>)}
              </div>
            )}
          </div>
          <PhoneLanguageButton />
          <PunchButton />
          {tenant && <Button variant="ghost" onClick={openAssistant} className="hidden rounded-full text-brand hover:bg-brand-soft lg:inline-flex"><Sparkles />{t('shell.ask', 'Ask')}</Button>}
          {divider}
          {user.role !== 'SUPER_ADMIN' && <div ref={bellRef}><NotificationCenter open={menu === 'bell'} onToggle={() => setMenu(menu === 'bell' ? '' : 'bell')} onClose={close} /></div>}
          <div ref={helpRef} className="relative hidden sm:block">
            <Button variant="ghost" size="icon" className="relative" onClick={() => setMenu(menu === 'help' ? '' : 'help')} aria-label="Help"><HelpCircle />{unseen && <span className="absolute end-1.5 top-1.5 size-2 rounded-full bg-brand ring-2 ring-card" />}</Button>
            {menu === 'help' && (
              <div className={cn(pop, 'w-80 text-sm')}>
                {tips && <div className="mb-1 border-b border-border px-3 pb-2 pt-2"><p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">On this page</p><ul className="space-y-1.5 text-[13px]">{tips.map((x) => <li key={x} className="flex gap-2"><span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-brand" />{x}</li>)}</ul></div>}
                <p className="px-3 py-2 font-semibold">{t('shell.help', 'Help')}</p>
                <button onClick={() => { close(); startTour() }} className="flex w-full cursor-pointer items-center rounded-lg px-3 py-2 hover:bg-muted">Take the tour</button>
                <button onClick={() => { close(); window.dispatchEvent(new KeyboardEvent('keydown', { key: '?' })) }} className="flex w-full cursor-pointer items-center justify-between rounded-lg px-3 py-2 hover:bg-muted">Keyboard shortcuts<kbd className="rounded border border-border px-1.5 text-[11px]">?</kbd></button>
                <button onClick={() => { close(); setNews(true); try { localStorage.setItem('unifiedtree-erp-release', RELEASE) } catch { /* private mode */ } }} className="flex w-full cursor-pointer items-center justify-between rounded-lg px-3 py-2 hover:bg-muted">{t('shell.whatsNew', 'What’s new')}{unseen && <span className="rounded-full bg-brand px-1.5 text-[10px] font-semibold text-brand-foreground">new</span>}</button>
                <button onClick={() => { close(); onSearch() }} className="flex w-full cursor-pointer items-center justify-between rounded-lg px-3 py-2 hover:bg-muted">{t('shell.searchEverything', 'Search everything…')}<kbd className="rounded border border-border px-1.5 text-[11px]">Ctrl K</kbd></button>
                {tenant && <button onClick={() => { close(); openAssistant() }} className="flex w-full cursor-pointer items-center rounded-lg px-3 py-2 hover:bg-muted">{t('shell.askAssistant', 'Ask the assistant')}</button>}
                <Link to="/roadmap" onClick={close} className="flex rounded-lg px-3 py-2 hover:bg-muted">Product roadmap</Link>
                <Link to="/verify" onClick={close} className="flex rounded-lg px-3 py-2 hover:bg-muted">{t('shell.verify', 'Verify a certificate')}</Link>
              </div>
            )}
          </div>
          {news && <WhatsNewDialog onClose={() => setNews(false)} />}
          <div className="hidden items-center sm:flex">
            {(user.role === 'FACULTY' || user.role === 'INST_ADMIN') && <OfflineStatus />}
            <InstallButton />
            <A11yMenu />
            <LanguagePicker compact />
          </div>
          {divider}
          <div ref={meRef} className="relative">
            <button onClick={() => setMenu(menu === 'me' ? '' : 'me')} aria-expanded={menu === 'me'} className="flex shrink-0 cursor-pointer items-center gap-1 rounded-full p-0.5 pe-1.5 transition-colors hover:bg-muted" aria-label="Your account">
              <Avatar name={user.name} className="size-8" />
              <ChevronDown className={cn("hidden size-3.5 text-muted-foreground transition-transform sm:block", menu === "me" && "rotate-180")} />
            </button>
            {menu === 'me' && <ProfileMenu onClose={close} onAccount={onAccount} />}
          </div>
        </div>
      </div>
    </header>
  )
}


type PageInfo = { to: string; label: string; hint?: string; icon: ReactNode }

/** Every page the current workspace can open, keyed by path, for pinned and recent lists. */
function usePageIndex(ws: Ws) {
  const label = useLabel()
  const { t } = useTranslation()
  const map = new Map<string, PageInfo>()
  for (const g of ws.groups) for (const hub of g.items) for (const it of hub.children ?? [hub]) if (!map.has(it.to)) { const hint = hub.children ? label(hub) : t(`navGroup.${g.id}`, g.id); map.set(it.to, { to: it.to, label: label(it), hint: hint === label(it) ? undefined : hint, icon: ICONS[it.icon] }) }
  for (const x of ws.admin) if (!map.has(x.to)) map.set(x.to, { to: x.to, label: x.label, hint: x.hint, icon: ICONS[x.icon] })
  return map
}

function QuickAccess({ pages, pins, recent, onUnpin, onGo }: { pages: Map<string, PageInfo>; pins: string[]; recent: string[]; onUnpin: (to: string) => void; onGo: (to: string) => void }) {
  const pinned = pins.map((p) => pages.get(p)).filter((p): p is PageInfo => !!p)
  const recents = recent.map((p) => pages.get(p)).filter((p): p is PageInfo => !!p && !pins.includes(p.to)).slice(0, 5)
  const row = (p: PageInfo, i: number, pin: boolean) => (
    <div key={p.to} className="anim-rise group/row flex items-center rounded-lg hover:bg-muted" style={{ '--i': i } as React.CSSProperties}>
      <button onClick={() => onGo(p.to)} className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 px-2.5 py-2 text-start text-sm">
        <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-brand-soft text-brand [&>svg]:size-4">{p.icon}</span>
        <span className="min-w-0 flex-1"><span className="block truncate font-medium">{p.label}</span>{p.hint && <span className="block truncate text-[11px] text-muted-foreground">{p.hint}</span>}</span>
      </button>
      {pin && <button onClick={() => onUnpin(p.to)} aria-label={`Unpin ${p.label}`} className="me-1.5 grid size-7 cursor-pointer place-items-center rounded-md text-amber-500 opacity-70 hover:bg-card hover:opacity-100"><Star className="size-3.5 fill-current" /></button>}
    </div>
  )
  return (
    <div className="absolute start-0 top-full z-50 mt-2 w-80 rounded-2xl border border-border bg-card p-2 shadow-pop">
      <p className="flex items-center gap-1.5 px-2.5 pb-1 pt-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground"><Star className="size-3 fill-amber-400 text-amber-400" />Pinned</p>
      {pinned.length ? pinned.map((p, i) => row(p, i, true)) : <p className="mx-1 mb-1 rounded-xl bg-muted/50 px-3 py-3 text-[12px] text-muted-foreground">Tap the <Star className="inline size-3 -translate-y-px" /> next to a page title to pin pages you open often.</p>}
      <p className="mt-1 flex items-center gap-1.5 border-t border-border px-2.5 pb-1 pt-2.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground"><History className="size-3" />Recently opened</p>
      {recents.length ? recents.map((p, i) => row(p, i + pinned.length, false)) : <p className="px-2.5 py-2 text-[12px] text-muted-foreground">Pages you visit will show up here.</p>}
    </div>
  )
}

function ProfileMenu({ onClose, onAccount }: { onClose: () => void; onAccount: () => void }) {
  const { t } = useTranslation()
  const { user, tenant } = useMe()
  const { signOut } = useSession()
  const navigate = useNavigate()
  const [dark, setDark] = useTheme()
  const item = 'flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-start text-sm hover:bg-muted [&>svg]:size-4 [&>svg]:text-muted-foreground'
  return (
    <div className="absolute end-0 top-full z-50 mt-2 w-72 overflow-hidden rounded-2xl border border-border bg-card shadow-pop">
      <div className="bg-gradient-to-br from-brand-soft to-lilac p-4">
        <div className="flex items-center gap-3">
          <Avatar name={user.name} className="size-11 ring-2 ring-card" />
          <div className="min-w-0"><p className="truncate font-semibold">{user.name}</p><p className="truncate text-xs text-muted-foreground">{user.title || t(`roles.${user.role}`)}</p></div>
        </div>
        <div className="mt-3 flex flex-wrap gap-1.5 text-[11px] font-medium">
          <span className="rounded-full bg-card/80 px-2 py-0.5">{t(`roles.${user.role}`)}</span>
          {tenant && <span className="max-w-full truncate rounded-full bg-card/80 px-2 py-0.5">{tenant.name}</span>}
        </div>
      </div>
      <div className="p-1.5">
        {user.role === 'STUDENT' && <button onClick={() => { onClose(); navigate('/me') }} className={item}><UserCircle2 />{t('shell.viewProfile', 'View my profile')}</button>}
        <button onClick={() => { onClose(); onAccount() }} className={item}><Settings /><span className="flex-1">{t('shell.yourAccount', 'Your account')}</span><span className="text-[11px] text-muted-foreground">Settings & more</span></button>
        <button onClick={() => { onClose(); window.dispatchEvent(new KeyboardEvent('keydown', { key: '?' })) }} className={item}><Keyboard /><span className="flex-1">Keyboard shortcuts</span><kbd className="rounded border border-border px-1.5 text-[11px]">?</kbd></button>
        <button onClick={() => { onClose(); onAccount() }} className={item}><Repeat /><span className="flex-1">{t('shell.viewAs', 'View as')}</span><span className="rounded-full bg-muted px-1.5 text-[10px] font-semibold text-muted-foreground">Demo</span></button>
      </div>
      <div className="flex items-center justify-between gap-2 border-t border-border p-2">
        <div className="flex rounded-lg bg-muted p-0.5 text-[13px]" role="group" aria-label="Theme">
          <button onClick={() => setDark(false)} aria-pressed={!dark} className={cn('flex cursor-pointer items-center gap-1 rounded-md px-2.5 py-1', !dark && 'bg-card font-medium shadow-sm')}><Sun className="size-3.5" />{t('shell.light', 'Light')}</button>
          <button onClick={() => setDark(true)} aria-pressed={dark} className={cn('flex cursor-pointer items-center gap-1 rounded-md px-2.5 py-1', dark && 'bg-card font-medium shadow-sm')}><Moon className="size-3.5" />{t('shell.dark', 'Dark')}</button>
        </div>
        <Button variant="ghost" size="sm" className="text-danger" onClick={() => { signOut(); navigate('/login') }}><LogOut />{t('common.signOut')}</Button>
      </div>
    </div>
  )
}

function AccountDrawer({ ws, onClose }: { ws: Ws; onClose: () => void }) {
  const { t } = useTranslation()
  const { user, tenant } = useMe()
  const { signIn, signOut } = useSession()
  const navigate = useNavigate()
  const [dark, setDark] = useTheme()
  const [viewAs, setViewAs] = useState(false)
  const ref = useDismiss(true, onClose)
  const demo = useQuery({ queryKey: ['demo-users'], queryFn: () => api.get<{ tenants: Tenant[]; users: User[] }>('/demo-users'), enabled: viewAs })
  const others = (demo.data?.users ?? []).filter((u) => u.id !== user.id && (u.tenantId === user.tenantId || u.role === 'SUPER_ADMIN' || user.role === 'SUPER_ADMIN'))
  const go = (to: string) => { onClose(); navigate(to) }

  return (
    <div className="fixed inset-0 z-50 bg-black/30 print:hidden">
      <div ref={ref} role="dialog" aria-label={t('shell.yourAccount', 'Your account')} className="flex h-full w-full max-w-sm flex-col bg-card shadow-pop lg:ms-64">
        <div className="flex items-start justify-between border-b border-border p-4">
          <div><p className="font-semibold">{t('shell.yourAccount', 'Your account')}</p><p className="text-xs text-muted-foreground">{t('shell.accountHint', 'Profile, settings and preferences')}</p></div>
          <Button variant="ghost" size="icon" onClick={onClose} aria-label={t('common.close')}><X /></Button>
        </div>
        <div className="flex-1 overflow-y-auto p-4">
          <div className="rounded-xl bg-brand-soft p-4">
            <div className="flex items-center gap-3">
              <Avatar name={user.name} className="size-12" />
              <div className="min-w-0"><p className="truncate font-semibold">{user.name}</p><p className="truncate text-xs text-muted-foreground">{user.title}</p><p className="truncate text-xs text-muted-foreground">{tenant?.name ?? 'UnifiedTree'} · {t(`roles.${user.role}`)}</p></div>
            </div>
            {user.role === 'STUDENT' && <button onClick={() => go('/me')} className="mt-3 flex w-full cursor-pointer items-center gap-2 rounded-lg bg-card px-3 py-2 text-sm font-medium hover:bg-muted"><UserCircle2 className="size-4" /><span className="flex-1 text-start">{t('shell.viewProfile', 'View my profile')}</span><ChevronRight className="size-4 rtl:rotate-180" /></button>}
          </div>
          {ws.admin.length > 0 && (
            <>
              <p className="mb-1 mt-5 px-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{user.role === 'INST_ADMIN' || user.role === 'SUPER_ADMIN' ? t('shell.administration', 'Administration') : t('shell.more', 'More')}</p>
              {ws.admin.map((x) => (
                <button key={x.to} onClick={() => go(x.to)} className="flex w-full cursor-pointer items-center gap-3 rounded-lg px-2 py-2.5 text-start hover:bg-muted [&>svg]:size-4 [&>svg]:shrink-0 [&>svg]:text-muted-foreground">
                  {ICONS[x.icon]}<span className="min-w-0 flex-1"><span className="block text-sm font-medium">{x.label}</span><span className="block truncate text-xs text-muted-foreground">{x.hint}</span></span><ChevronRight className="rtl:rotate-180" />
                </button>
              ))}
            </>
          )}
          <p className="mb-1 mt-5 px-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{t('shell.demo', 'Demo')}</p>
          <button onClick={() => setViewAs(!viewAs)} className="flex w-full cursor-pointer items-center gap-3 rounded-lg px-2 py-2.5 text-start hover:bg-muted" aria-expanded={viewAs}>
            <Users className="size-4 text-muted-foreground" /><span className="min-w-0 flex-1"><span className="block text-sm font-medium">{t('shell.viewAs', 'View as')}</span><span className="block text-xs text-muted-foreground">{t('shell.viewAsHint', 'See the ERP as another person')}</span></span><ChevronRight className={cn('size-4 transition', viewAs && 'rotate-90')} />
          </button>
          {viewAs && (
            <div className="ms-9 space-y-1">
              {!demo.data ? <p className="text-xs text-muted-foreground">{t('common.loading')}</p> : others.map((u) => (
                <button key={u.id} onClick={async () => { await signIn(u.id); onClose(); navigate('/') }} className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-start text-sm hover:bg-muted">
                  <Avatar name={u.name} className="size-7 text-[10px]" /><span className="min-w-0 flex-1 truncate">{u.name}</span><span className="text-xs text-muted-foreground">{t(`roles.${u.role}`)}</span>
                </button>
              ))}
            </div>
          )}
        </div>
        <p className="hidden border-t border-border px-4 py-2 text-xs text-muted-foreground lg:block">Tip: press <kbd className="rounded border border-border-strong bg-muted px-1">?</kbd> anywhere for keyboard shortcuts</p>
        <div className="flex items-center justify-between gap-2 border-t border-border p-3">
          <div className="flex rounded-lg bg-muted p-1 text-sm">
            <button onClick={() => setDark(false)} className={cn('flex cursor-pointer items-center gap-1.5 rounded-md px-3 py-1', !dark && 'bg-card font-medium shadow-sm')}><Sun className="size-4" />{t('shell.light', 'Light')}</button>
            <button onClick={() => setDark(true)} className={cn('flex cursor-pointer items-center gap-1.5 rounded-md px-3 py-1', dark && 'bg-card font-medium shadow-sm')}><Moon className="size-4" />{t('shell.dark', 'Dark')}</button>
          </div>
          <Button variant="ghost" className="text-danger" onClick={() => { signOut(); navigate('/login') }}><LogOut />{t('common.signOut')}</Button>
        </div>
      </div>
    </div>
  )
}

type Hit = { id: string; group: string; label: string; hint?: string; to: string; icon: ReactNode }

function CommandPalette({ ws, onClose }: { ws: Ws; onClose: () => void }) {
  const { t } = useTranslation()
  const { user } = useMe()
  const label = useLabel()
  const navigate = useNavigate()
  const [q, setQ] = useState('')
  const [active, setActive] = useState(0)
  const ref = useDismiss(true, onClose)
  const staff = user.role === 'INST_ADMIN' || user.role === 'FACULTY'
  const learners = useQuery({
    queryKey: ['palette-learners', q], enabled: staff && q.trim().length >= 2,
    queryFn: () => api.get<{ items: Learner[] }>(`/learners?q=${encodeURIComponent(q.trim())}&pageSize=6`),
  })
  const needle = q.trim().toLowerCase()
  const pages: Hit[] = [
    ...ws.groups.flatMap((g) => g.items.flatMap((hub) => (hub.children ?? [hub]).map((it) => ({ id: `p${it.to}`, group: t('shell.pages', 'Pages'), label: label(it), hint: hub.children ? label(hub) : t(`navGroup.${g.id}`, g.id), to: it.to, icon: ICONS[it.icon] })))),
    ...ws.admin.map((x) => ({ id: `a${x.to}`, group: t('shell.pages', 'Pages'), label: x.label, hint: x.hint, to: x.to, icon: ICONS[x.icon] })),
  ].filter((h, i, arr) => arr.findIndex((y) => y.to === h.to) === i)
  const actions: Hit[] = ws.newMenu.map((x) => ({ id: `n${x.label}`, group: t('shell.create', 'Create'), label: `${t('shell.new', 'New')} ${x.label.toLowerCase()}`, to: x.to, icon: <Plus /> }))
  const people: Hit[] = needle.length >= 2 ? (learners.data?.items ?? []).map((l) => ({ id: `l${l.id}`, group: t('nav.learners'), label: `${l.firstName} ${l.lastName}`, hint: l.admissionNo, to: `/learners/${l.id}`, icon: <GraduationCap /> })) : []
  const { pins, recent } = usePins(user.id)
  const byPath = new Map(pages.map((p) => [p.to, p]))
  const quick: Hit[] = needle ? [] : [
    ...pins.flatMap((to) => { const p = byPath.get(to); return p ? [{ ...p, id: `pin${to}`, group: 'Pinned', icon: <Star className="fill-amber-400 !text-amber-400" /> }] : [] }),
    ...recent.filter((to) => !pins.includes(to)).slice(0, 4).flatMap((to) => { const p = byPath.get(to); return p ? [{ ...p, id: `rec${to}`, group: 'Recent', icon: <History /> }] : [] }),
  ]
  const hits = [...quick, ...[...pages, ...actions].filter((h) => !needle || `${h.label} ${h.hint ?? ''}`.toLowerCase().includes(needle)).concat(people)].slice(0, needle ? 14 : 18)
  const pick = (h?: Hit) => { if (!h) return; onClose(); navigate(h.to) }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 p-4 pt-[12vh]">
      <div ref={ref} role="dialog" aria-label="Search" className="w-full max-w-xl overflow-hidden rounded-xl border border-border bg-card shadow-pop">
        <div className="flex items-center gap-2 border-b border-border px-4">
          <Search className="size-4 text-muted-foreground" />
          <input autoFocus value={q} onChange={(e) => { setQ(e.target.value); setActive(0) }} placeholder={staff ? t('shell.searchHintStaff', 'Search pages, actions and learners…') : t('shell.searchHint', 'Search pages and actions…')}
            className="h-12 flex-1 bg-transparent text-sm outline-none" aria-label="Search"
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(a + 1, hits.length - 1)) }
              if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)) }
              if (e.key === 'Enter') pick(hits[active])
            }} />
          <kbd className="rounded border border-border px-1.5 text-[11px] text-muted-foreground">Esc</kbd>
        </div>
        <ul className="max-h-[55vh] overflow-y-auto p-2" role="listbox" aria-label="Results">
          {!hits.length && <li className="p-6 text-center text-sm text-muted-foreground">{t('shell.noResults', 'No results')}</li>}
          {hits.map((h, i) => (
            <li key={h.id} role="option" aria-selected={i === active}>
              {(i === 0 || hits[i - 1].group !== h.group) && <p className="px-3 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{h.group}</p>}
              <button onMouseEnter={() => setActive(i)} onClick={() => pick(h)} className={cn('flex w-full cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-start text-sm [&>svg]:size-4 [&>svg]:shrink-0 [&>svg]:text-muted-foreground', i === active && 'bg-muted')}>
                {h.icon}<span className="flex-1 truncate">{h.label}</span>{h.hint && <span className="truncate text-xs text-muted-foreground">{h.hint}</span>}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}

/** Phones and tablets: an app-style bottom bar with home, search, create, the assistant and the full menu. */
function MobileNav({ ws, onMenu, onSearch }: { ws: Ws; onMenu: () => void; onSearch: () => void }) {
  const { t } = useTranslation()
  const { tenant } = useMe()
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const [sheet, setSheet] = useState(false)
  const tab = 'flex flex-1 cursor-pointer flex-col items-center justify-center gap-0.5 text-[10.5px] font-medium transition-colors [&>svg]:size-[22px]'
  const idle = 'text-muted-foreground hover:text-foreground'
  return (
    <>
      <nav aria-label="Quick navigation" className="fixed inset-x-0 bottom-0 z-30 border-t border-border/80 bg-card/95 pb-[env(safe-area-inset-bottom)] shadow-[0_-6px_20px_-12px_rgba(17,24,39,0.25)] backdrop-blur-md lg:hidden print:hidden">
        <div className="mx-auto flex h-16 max-w-lg items-stretch px-2">
          <Link to="/" aria-current={pathname === '/' ? 'page' : undefined} className={cn(tab, pathname === '/' ? 'text-brand' : idle)}><LayoutDashboard />{t('shell.home', 'Home')}</Link>
          <button onClick={onSearch} className={cn(tab, idle)}><Search />{t('shell.search', 'Search')}</button>
          {ws.newMenu.length > 0 && (
            <div className="flex flex-1 items-start justify-center">
              <button onClick={() => setSheet(true)} aria-label={t('shell.new', 'New')} className="-mt-5 grid size-14 cursor-pointer place-items-center rounded-full bg-brand text-white shadow-lg shadow-brand/30 ring-4 ring-card transition active:scale-95 [&>svg]:size-6"><Plus /></button>
            </div>
          )}
          {tenant && <button onClick={openAssistant} className={cn(tab, idle)}><Sparkles />{t('shell.ask', 'Ask')}</button>}
          <button onClick={onMenu} className={cn(tab, idle)}><Menu />{t('shell.menu', 'Menu')}</button>
        </div>
      </nav>
      {sheet && createPortal(
        <div className="fixed inset-0 z-50 flex items-end bg-zinc-950/40 backdrop-blur-[2px] lg:hidden" onClick={() => setSheet(false)}>
          <div role="dialog" aria-label="Create" className="anim-rise w-full rounded-t-3xl bg-card p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] shadow-pop" onClick={(e) => e.stopPropagation()}>
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-border" />
            <p className="mb-2 px-1 text-sm font-semibold">{t('shell.create', 'Create new')}</p>
            <div className="grid grid-cols-3 gap-2">
              {ws.newMenu.map((x) => (
                <button key={x.label} onClick={() => { setSheet(false); navigate(x.to) }} className="flex cursor-pointer flex-col items-center gap-1.5 rounded-2xl border border-border/70 p-3 text-center text-[12px] font-medium leading-tight hover:bg-muted [&>span>svg]:size-5">
                  <span className="grid size-10 place-items-center rounded-xl bg-brand-soft text-brand">{ICONS[x.icon] ?? <Plus />}</span>{x.label}
                </button>
              ))}
            </div>
          </div>
        </div>, document.body)}
    </>
  )
}

/** Tabs for the pages folded into one sidebar entry, shown above the page. */
function SectionTabs({ ws }: { ws: Ws }) {
  const { pathname } = useLocation()
  const label = useLabel()
  const hub = hubFor(ws.groups, pathname)
  if (!hub?.children) return null
  const current = activeChild(hub, pathname)
  return (
    <nav aria-label={label(hub)} className="-mx-4 mb-4 overflow-x-auto sm:mb-5 px-4 pb-1 [scrollbar-width:none] sm:-mx-8 sm:px-8 print:hidden [&::-webkit-scrollbar]:hidden">
      <div className="flex min-w-max items-center gap-2">
        <span className="me-2 hidden items-center gap-2 text-[13px] font-semibold text-foreground sm:flex"><span className="flex size-7 items-center justify-center rounded-lg bg-brand-soft text-brand [&>svg]:size-4">{ICONS[hub.icon]}</span>{label(hub)}</span>
        {hub.children.map((c) => (
          <NavLink key={c.to} to={c.to} aria-current={current === c ? 'page' : undefined} ref={(el) => { if (el && current === c) el.scrollIntoView({ block: 'nearest', inline: 'nearest' }) }}
            className={cn('flex items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1 text-[12.5px] font-medium transition-colors sm:px-3.5 sm:py-1.5 sm:text-[13px] [&>svg]:size-3.5 sm:[&>svg]:size-4', current === c ? 'border-brand bg-brand text-white shadow-sm' : 'border-border/70 bg-card text-muted-foreground hover:border-brand/40 hover:text-brand')}>
            {ICONS[c.icon]}{label(c)}
          </NavLink>
        ))}
      </div>
    </nav>
  )
}

/** Parents and students get banner-style page titles carrying the current page's icon; the home page has its own banner. */
function PageChrome({ ws, role, children }: { ws: Ws; role: string; children: ReactNode }) {
  const { pathname } = useLocation()
  const family = role === 'GUARDIAN' || role === 'STUDENT'
  const hub = hubFor(ws.groups, pathname)
  const item = (hub?.children ? activeChild(hub, pathname) : undefined) ?? flatPages(ws.groups).find((p) => p.to === pathname)
  const value = useMemo(() => ({ hero: family && pathname !== '/', icon: item ? ICONS[item.icon] : undefined }), [family, pathname, item])
  return <HeaderStyle.Provider value={value}>{children}</HeaderStyle.Provider>
}
