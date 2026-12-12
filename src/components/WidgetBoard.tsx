import { Fragment, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, ArrowRight, Check, ChevronDown, ChevronRight, ChevronUp, GripVertical, LayoutGrid, Plus, RotateCcw, Search, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button, Card, Dialog, Input, SectionHeading } from './ui'

export type WidgetSize = 's' | 'm' | 'l' | 'full'
export interface WidgetDef { id: string; title: string; section: string; kind: 'Number' | 'List' | 'Chart'; icon: ReactNode; size: WidgetSize; render: () => ReactNode }
type Item = { id: string; size: WidgetSize }
type Board = { id: string; name: string; items: Item[] }
type Saved = { boards: Board[]; active: string }

const SPAN: Record<WidgetSize, string> = { s: 'col-span-6 xl:col-span-3', m: 'col-span-12 lg:col-span-6', l: 'col-span-12 lg:col-span-8', full: 'col-span-12' }
const SIZE_LABEL: Record<WidgetSize, string> = { s: 'Small', m: 'Medium', l: 'Large', full: 'Full width' }

/**
 * CRM-style customisable dashboard: several dashboards as tabs, a customise mode (drag, resize, move, remove),
 * an “Add widgets” catalogue with search and categories, and a reset. Layouts are saved per person on this device.
 */
export function WidgetBoard({ storageKey, sections, widgets, defaults, toolbar, insert }: { storageKey: string; sections: { id: string; label: string }[]; widgets: WidgetDef[]; defaults: string[]; toolbar?: ReactNode; insert?: { after: string; node: ReactNode } }) {
  const byId = useMemo(() => new Map(widgets.map((w) => [w.id, w])), [widgets])
  const fresh = (): Saved => ({ boards: [{ id: 'overview', name: 'Overview', items: defaults.filter((id) => byId.has(id)).map((id) => ({ id, size: byId.get(id)!.size })) }], active: 'overview' })
  const [saved, setSaved] = useState<Saved>(() => { try { const s = JSON.parse(localStorage.getItem(storageKey) ?? 'null') as Saved | null; if (s?.boards?.length) return s } catch { /* private mode */ } return fresh() })
  const [editing, setEditing] = useState(false)
  // phones get a calm, simple home: the first few figures, then one button for everything else
  const phone = usePhone()
  const [more, setMore] = useState(false)
  const simple = phone && !more && !editing
  const [adding, setAdding] = useState(false)
  const [drag, setDrag] = useState<string | null>(null)
  const save = (next: Saved) => { setSaved(next); try { localStorage.setItem(storageKey, JSON.stringify(next)) } catch { /* private mode */ } }
  const board = saved.boards.find((b) => b.id === saved.active) ?? saved.boards[0]
  const items = board.items.filter((i) => byId.has(i.id))
  const setItems = (next: Item[]) => save({ ...saved, boards: saved.boards.map((b) => (b.id === board.id ? { ...b, items: next } : b)) })
  const move = (id: string, dir: -1 | 1) => { const i = items.findIndex((x) => x.id === id); const j = i + dir; if (j < 0 || j >= items.length) return; const next = [...items];[next[i], next[j]] = [next[j], next[i]]; setItems(next) }
  const dropBefore = (target: string) => { if (!drag || drag === target) return; const it = items.find((x) => x.id === drag)!; const rest = items.filter((x) => x.id !== drag); const k = rest.findIndex((x) => x.id === target); rest.splice(k, 0, it); setItems(rest) }
  const newBoard = () => { const name = window.prompt('Name your new dashboard', 'My dashboard'); if (!name?.trim()) return; const id = `b${Date.now().toString(36)}`; save({ boards: [...saved.boards, { id, name: name.trim().slice(0, 40), items: [] }], active: id }); setEditing(true); setAdding(true) }
  const removeBoard = (id: string) => { if (!window.confirm('Delete this dashboard?')) return; const boards = saved.boards.filter((b) => b.id !== id); save({ boards, active: boards[0].id }) }
  const reset = () => { if (board.id === 'overview') setItems(fresh().boards[0].items); else setItems([]) }
  // keep the order of the layout, grouped into sections the first time each section appears
  const groups = sections.map((s) => ({ ...s, items: items.filter((i) => byId.get(i.id)!.section === s.id) })).filter((g) => g.items.length)
  const sectionOrder = [...new Set(items.map((i) => byId.get(i.id)!.section))]
  groups.sort((a, b) => sectionOrder.indexOf(a.id) - sectionOrder.indexOf(b.id))
  const shown = simple ? groups.slice(0, 1).map((g) => ({ ...g, items: g.items.slice(0, 4) })) : groups
  const hidden = groups.reduce((a, g) => a + g.items.length, 0) - shown.reduce((a, g) => a + g.items.length, 0)
  return (
    <div>
      <div className={cn('mb-5 flex-wrap items-center gap-2 print:hidden', simple ? 'hidden' : 'flex')}>
        <div className="flex items-center gap-0.5 rounded-xl border border-border/70 bg-card p-1 shadow-sm" role="tablist" aria-label="Dashboards">
          {saved.boards.map((b) => (
            <span key={b.id} className={cn('inline-flex items-center rounded-lg text-[13px] font-medium transition-colors', b.id === board.id ? 'bg-brand-soft text-brand' : 'text-muted-foreground hover:bg-muted')}>
              <button role="tab" aria-selected={b.id === board.id} onClick={() => save({ ...saved, active: b.id })} className="cursor-pointer px-3 py-1">{b.name}</button>
              {editing && b.id !== 'overview' && b.id === board.id && <button aria-label={`Delete ${b.name}`} onClick={() => removeBoard(b.id)} className="me-1 rounded p-0.5 hover:bg-muted"><X className="size-3.5" /></button>}
            </span>
          ))}
          <button onClick={newBoard} aria-label="New dashboard" title="New dashboard" className="grid size-7 cursor-pointer place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"><Plus className="size-4" /></button>
        </div>
        {toolbar}
        <div className={cn("ms-auto flex-wrap items-center gap-2 sm:flex", editing ? "flex" : "hidden")}>
          {editing ? <>
            <Button variant="outline" onClick={reset}><RotateCcw />Reset</Button>
            <Button variant="outline" onClick={() => setAdding(true)}><Plus />Add widgets</Button>
            <Button onClick={() => setEditing(false)}><Check />Done</Button>
          </> : <Button onClick={() => setEditing(true)}><LayoutGrid />Customize</Button>}
        </div>
      </div>
      {editing && <p className="mb-4 rounded-lg bg-info/10 px-3 py-2 text-[13px] text-info">Drag a widget to move it, change its size, or remove it. Your layout is only for you, and it’s saved as you go.</p>}
      {!items.length && <Card className="flex flex-col items-center gap-3 px-6 py-12 text-center"><LayoutGrid className="size-8 text-muted-foreground" /><p className="font-medium">This dashboard is empty</p><Button onClick={() => { setEditing(true); setAdding(true) }}><Plus />Add widgets</Button></Card>}
      {insert && !simple && !groups.some((g) => g.id === insert.after) && insert.node}
      {shown.map((g) => (
        <Fragment key={g.id}>
        <section className="mb-6">
          <SectionHeading>{g.label}</SectionHeading>
          <div className="grid grid-cols-12 gap-3 sm:gap-4">
            {g.items.map((it) => {
              const w = byId.get(it.id)!
              return (
                <div key={it.id} className={cn(SPAN[it.size], 'flex min-w-0 flex-col', editing && 'rounded-xl outline-2 outline-dashed outline-offset-2 outline-border-strong', drag === it.id && 'opacity-50')}
                  draggable={editing} onDragStart={() => setDrag(it.id)} onDragEnd={() => setDrag(null)} onDragOver={(e) => { if (editing) e.preventDefault() }} onDrop={() => { dropBefore(it.id); setDrag(null) }}>
                  {editing && (
                    <div className="mb-1.5 flex items-center gap-1 rounded-lg border border-border bg-card px-1.5 py-1 shadow-card">
                      <GripVertical className="size-4 cursor-grab text-muted-foreground" aria-hidden />
                      <span className="min-w-0 flex-1 truncate text-xs font-medium">{w.title}</span>
                      <select aria-label={`${w.title} size`} value={it.size} onChange={(e) => setItems(items.map((x) => (x.id === it.id ? { ...x, size: e.target.value as WidgetSize } : x)))} className="h-6 rounded border border-border-strong bg-card px-1 text-xs">{(Object.keys(SIZE_LABEL) as WidgetSize[]).map((s) => <option key={s} value={s}>{SIZE_LABEL[s]}</option>)}</select>
                      <button aria-label="Move left" onClick={() => move(it.id, -1)} className="rounded p-0.5 hover:bg-muted"><ArrowLeft className="size-3.5" /></button>
                      <button aria-label="Move right" onClick={() => move(it.id, 1)} className="rounded p-0.5 hover:bg-muted"><ArrowRight className="size-3.5" /></button>
                      <button aria-label={`Remove ${w.title}`} onClick={() => setItems(items.filter((x) => x.id !== it.id))} className="rounded p-0.5 hover:bg-danger/10 hover:text-danger"><X className="size-3.5" /></button>
                    </div>
                  )}
                  <div className={cn('min-h-0 flex-1 [&>*]:h-full', editing && 'pointer-events-none select-none')}>{w.render()}</div>
                </div>
              )
            })}
          </div>
        </section>
        {!simple && insert?.after === g.id && insert.node}
        </Fragment>
      ))}
      {simple && hidden > 0 && <Button variant="outline" className="mb-6 h-12 w-full rounded-2xl text-[15px]" onClick={() => setMore(true)}><ChevronDown />Show more details</Button>}
      {phone && more && !editing && <Button variant="ghost" className="mb-6 w-full" onClick={() => { setMore(false); window.scrollTo({ top: 0, behavior: 'smooth' }) }}><ChevronUp />Show less</Button>}
      {adding && <AddWidgets sections={sections} widgets={widgets} active={new Set(items.map((i) => i.id))}
        onToggle={(id) => setItems(items.some((i) => i.id === id) ? items.filter((i) => i.id !== id) : [...items, { id, size: byId.get(id)!.size }])} onClose={() => setAdding(false)} />}
    </div>
  )
}

function AddWidgets({ sections, widgets, active, onToggle, onClose }: { sections: { id: string; label: string }[]; widgets: WidgetDef[]; active: Set<string>; onToggle: (id: string) => void; onClose: () => void }) {
  const [q, setQ] = useState('')
  const [cat, setCat] = useState('all')
  const list = widgets.filter((w) => (cat === 'all' || w.section === cat) && w.title.toLowerCase().includes(q.trim().toLowerCase()))
  return (
    <Dialog open wide onClose={onClose} title="Add widgets" footer={<Button onClick={onClose}>Done</Button>}>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <div className="relative min-w-56 flex-1"><Search className="pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input autoFocus className="ps-8" placeholder={`Search ${widgets.length} widgets…`} value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <span className="text-xs text-muted-foreground">{active.size} on your dashboard</span>
      </div>
      <div className="mb-3 flex flex-wrap gap-1 rounded-lg border border-border bg-muted/60 p-0.5 text-[13px]" role="tablist">
        {[{ id: 'all', label: 'All' }, ...sections].map((s) => <button key={s.id} role="tab" aria-selected={cat === s.id} onClick={() => setCat(s.id)} className={cn('rounded-md px-2.5 py-1 font-medium', cat === s.id ? 'bg-card shadow-card ring-1 ring-border' : 'text-muted-foreground hover:text-foreground')}>{s.label}</button>)}
      </div>
      <div className="grid max-h-[52vh] gap-2 overflow-y-auto sm:grid-cols-2">
        {list.map((w) => { const on = active.has(w.id); return (
          <div key={w.id} className={cn('flex items-center gap-3 rounded-lg border p-2.5', on ? 'border-brand/40 bg-brand-soft' : 'border-border')}>
            <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-brand-soft text-brand [&_svg]:size-4">{w.icon}</span>
            <span className="min-w-0 flex-1"><span className="block truncate text-[13px] font-medium">{w.title}</span><span className="text-xs text-muted-foreground">{w.kind}</span></span>
            <Button size="sm" variant="outline" onClick={() => onToggle(w.id)}>{on ? <><Check />Added</> : <><Plus />Add</>}</Button>
          </div>) })}
        {!list.length && <p className="col-span-2 py-6 text-center text-[13px] text-muted-foreground">No widgets match.</p>}
      </div>
    </Dialog>
  )
}

/** Card shell for list and chart widgets: title, optional subtitle and “View all”. */
export function WidgetCard({ title, subtitle, to, children, className }: { title: string; subtitle?: string; to?: string; children: ReactNode; className?: string }) {
  return (
    <Card className={cn('flex h-full flex-col', className)}>
      <div className="flex items-start justify-between gap-3 px-4 pb-2 pt-4">
        <div className="min-w-0"><h3 className="text-[15px] font-semibold leading-tight">{title}</h3>{subtitle && <p className="mt-0.5 text-xs text-muted-foreground">{subtitle}</p>}</div>
        {to && <Link to={to} className="shrink-0 text-xs font-medium text-brand hover:underline">View all</Link>}
      </div>
      <div className="min-h-0 flex-1 px-4 pb-4">{children}</div>
    </Card>
  )
}

/** List row with a tinted icon chip, title and subtitle, optional right side, and a chevron when it links somewhere. */
export function ListRow({ icon, title, sub, right, to, tone = 'brand' }: { icon: ReactNode; title: ReactNode; sub?: ReactNode; right?: ReactNode; to?: string; tone?: 'brand' | 'warning' | 'danger' | 'info' | 'success' }) {
  const chip = { brand: 'bg-brand-soft text-brand', warning: 'bg-warning/12 text-warning', danger: 'bg-danger/10 text-danger', info: 'bg-info/10 text-info', success: 'bg-success/12 text-success' }[tone]
  const body = <>
    <span className={cn('flex size-8 shrink-0 items-center justify-center rounded-lg [&_svg]:size-4', chip)}>{icon}</span>
    <span className="min-w-0 flex-1"><span className="block truncate text-[13px] font-medium">{title}</span>{sub && <span className="block truncate text-xs text-muted-foreground">{sub}</span>}</span>
    {right}
    {to && <ChevronRight className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" />}
  </>
  return to ? <Link to={to} className="-mx-2 flex items-center gap-3 rounded-lg px-2 py-2 transition-colors hover:bg-muted/60">{body}</Link> : <div className="flex items-center gap-3 py-2">{body}</div>
}

/** Empty state inside a widget, CRM style: icon and one line. */
export function WidgetEmpty({ icon, text }: { icon: ReactNode; text: string }) {
  return <div className="flex h-full min-h-28 flex-col items-center justify-center gap-2 text-center text-[13px] text-muted-foreground [&_svg]:size-6">{icon}{text}</div>
}

const phoneQuery = '(max-width: 639px)'
function usePhone() {
  return useSyncExternalStore((cb) => { const m = window.matchMedia(phoneQuery); m.addEventListener('change', cb); return () => m.removeEventListener('change', cb) }, () => window.matchMedia(phoneQuery).matches, () => false)
}
