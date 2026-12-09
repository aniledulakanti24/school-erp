import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import type { Role } from '@/types'
import { Dialog } from './ui'

/** “g” then a letter jumps to a page. Only pages the role can open are listed. */
const GOTO: { key: string; to: string; label: string; roles: Role[] }[] = [
  { key: 'h', to: '/', label: 'Home', roles: ['INST_ADMIN', 'FACULTY', 'STUDENT', 'GUARDIAN'] },
  { key: 'a', to: '/attendance', label: 'Attendance', roles: ['INST_ADMIN', 'FACULTY'] },
  { key: 'l', to: '/learners', label: 'Learners', roles: ['INST_ADMIN', 'FACULTY'] },
  { key: 'e', to: '/exams', label: 'Exams and marks', roles: ['INST_ADMIN', 'FACULTY'] },
  { key: 't', to: '/timetable', label: 'Timetable', roles: ['INST_ADMIN', 'FACULTY', 'STUDENT'] },
  { key: 'c', to: '/fees/counter', label: 'Fee counter', roles: ['INST_ADMIN'] },
  { key: 'f', to: '/fees', label: 'Fees', roles: ['INST_ADMIN', 'STUDENT', 'GUARDIAN'] },
  { key: 'm', to: '/communication?tab=messages', label: 'Messages', roles: ['INST_ADMIN', 'FACULTY', 'STUDENT', 'GUARDIAN'] },
  { key: 'r', to: '/results', label: 'Results', roles: ['STUDENT', 'GUARDIAN'] },
]
const typing = (t: EventTarget | null) => !!(t as HTMLElement | null)?.closest?.('input, textarea, select, [contenteditable="true"]')

export function useShortcuts(role: Role) {
  const navigate = useNavigate()
  const [help, setHelp] = useState(false)
  const pending = useRef(0)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || typing(e.target) || document.querySelector('[role="dialog"]')) return
      if (e.key === '?') { e.preventDefault(); setHelp(true); return }
      // “/” on pages with their own search box (lists built on DataTable handle it themselves)
      if (e.key === '/' && !document.querySelector('[data-table-search]')) {
        const box = document.querySelector<HTMLInputElement>('main input[aria-label*="earch" i], main input[placeholder*="earch" i]')
        if (box) { e.preventDefault(); box.focus() }
        return
      }
      if (e.key === 'g') { pending.current = Date.now(); return }
      if (Date.now() - pending.current < 1200) {
        pending.current = 0
        const hit = GOTO.find((g) => g.key === e.key && g.roles.includes(role))
        if (hit) { e.preventDefault(); navigate(hit.to) }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [navigate, role])
  return { help, setHelp }
}

const Key = ({ k }: { k: string }) => <kbd className="inline-flex min-w-6 items-center justify-center rounded border border-border-strong bg-muted px-1.5 py-0.5 text-[11px] font-medium">{k}</kbd>

export function ShortcutsDialog({ role, onClose }: { role: Role; onClose: () => void }) {
  const rows: [string[], string][] = [
    [['Ctrl', 'K'], 'Search everything'],
    [['/'], 'Search the list on this page'],
    [['↑', '↓'], 'Move between rows (or j / k)'],
    [['Enter'], 'Open the selected row'],
    [['←', '→'], 'Previous / next page of a list'],
    [['Esc'], 'Close a dialog or clear the search'],
    [['?'], 'Show this help'],
  ]
  return (
    <Dialog open onClose={onClose} title="Keyboard shortcuts" description="Work faster without the mouse">
      <div className="grid gap-5 sm:grid-cols-2">
        <section>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Everywhere</h3>
          <ul className="space-y-2 text-[13px]">{rows.map(([keys, label]) => <li key={label} className="flex items-center justify-between gap-3"><span>{label}</span><span className="flex gap-1">{keys.map((k) => <Key key={k} k={k} />)}</span></li>)}</ul>
        </section>
        <section>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Go to (press g, then)</h3>
          <ul className="space-y-2 text-[13px]">{GOTO.filter((g) => g.roles.includes(role)).map((g) => <li key={g.key} className="flex items-center justify-between gap-3"><span>{g.label}</span><span className="flex gap-1"><Key k="g" /><Key k={g.key} /></span></li>)}</ul>
          {(role === 'INST_ADMIN' || role === 'FACULTY') && <p className="mt-3 text-xs text-muted-foreground">Attendance register: press P, A, L or E on a learner, or type roll numbers in the quick-entry box.</p>}
        </section>
      </div>
    </Dialog>
  )
}
