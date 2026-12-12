import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ArrowDown, ArrowUp, ChevronsUpDown, Download, Search } from 'lucide-react'
import { cn, downloadFile } from '@/lib/utils'
import { Button, Card, EmptyState, Input } from './ui'
import { BulkBar } from './Bulk'

export interface Column<T> {
  key: string
  header: string
  cell: (row: T) => ReactNode
  /** plain value for sorting, searching and CSV export */
  value?: (row: T) => string | number | null | undefined
  className?: string
  hideBelow?: 'sm' | 'md' | 'lg'
}

/** Shared list screen: search, quick-filter tabs with counts, sortable columns, paging and CSV export. */
export function DataTable<T>({ rows, columns, rowKey, tabs, searchPlaceholder = 'Search', exportName, empty, onRowClick, pageSize = 25, toolbar, bulkActions }: {
  rows: T[]; columns: Column<T>[]; rowKey: (row: T) => string
  tabs?: { id: string; label: string; test: (row: T) => boolean }[]
  searchPlaceholder?: string; exportName?: string; empty?: ReactNode; onRowClick?: (row: T) => void; pageSize?: number; toolbar?: ReactNode
  /** turns on row tick boxes; returns the action buttons for the selected rows */
  bulkActions?: (selected: T[], clear: () => void) => ReactNode
}) {
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [q, setQ] = useState('')
  const [tab, setTab] = useState(tabs?.[0]?.id ?? '')
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 } | null>(null)
  const [page, setPage] = useState(0)
  const val = (c: Column<T>, r: T) => (c.value ? c.value(r) : null)
  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase()
    const t = tabs?.find((x) => x.id === tab)
    let out = rows.filter((r) => (!t || t.test(r)) && (!needle || columns.some((c) => String(val(c, r) ?? '').toLowerCase().includes(needle))))
    if (sort) {
      const c = columns.find((x) => x.key === sort.key)
      if (c) out = [...out].sort((a, b) => { const x = val(c, a); const y = val(c, b); return (x === y ? 0 : x === null || x === undefined ? 1 : y === null || y === undefined ? -1 : x < y ? -1 : 1) * sort.dir })
    }
    return out
  }, [rows, q, tab, sort, columns, tabs])
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize))
  const current = Math.min(page, pages - 1)
  const shown = filtered.slice(current * pageSize, (current + 1) * pageSize)
  const searchRef = useRef<HTMLInputElement>(null)
  const selectable = !!bulkActions
  const pageKeys = shown.map(rowKey)
  const allOnPage = pageKeys.length > 0 && pageKeys.every((k) => picked.has(k))
  const togglePage = () => setPicked((p) => { const n = new Set(p); if (allOnPage) pageKeys.forEach((k) => n.delete(k)); else pageKeys.forEach((k) => n.add(k)); return n })
  const toggle = (k: string) => setPicked((p) => { const n = new Set(p); if (n.has(k)) n.delete(k); else n.add(k); return n })
  const selectedRows = rows.filter((r) => picked.has(rowKey(r)))
  const clear = () => setPicked(new Set())
  // “/” jumps to the search box of the first table on the page (unless you are already typing somewhere)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey || t?.closest?.('input, textarea, select, [contenteditable="true"], [role="dialog"]')) return
      if (document.querySelector('[data-table-search]') !== searchRef.current) return
      e.preventDefault(); searchRef.current?.focus()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])
  const rowKeys = (e: React.KeyboardEvent<HTMLTableRowElement>, r: T) => {
    const go = (el: Element | null) => (el as HTMLElement | null)?.focus()
    if (e.key === 'Enter' && onRowClick) onRowClick(r)
    else if (e.key === 'ArrowDown' || e.key === 'j') { e.preventDefault(); go(e.currentTarget.nextElementSibling) }
    else if (e.key === 'ArrowUp' || e.key === 'k') { e.preventDefault(); go(e.currentTarget.previousElementSibling) }
    else if (e.key === 'ArrowRight' && current < pages - 1) setPage(current + 1)
    else if (e.key === 'ArrowLeft' && current > 0) setPage(current - 1)
  }
  const hide = { sm: 'hidden sm:table-cell', md: 'hidden md:table-cell', lg: 'hidden lg:table-cell' }
  const exportCsv = () => {
    const cols = columns.filter((c) => c.value)
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`
    downloadFile(`${exportName}.csv`, [cols.map((c) => esc(c.header)).join(','), ...filtered.map((r) => cols.map((c) => esc(val(c, r))).join(','))].join('\r\n'), 'text/csv')
  }
  return (
    <div data-datatable="">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="relative min-w-48 flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input ref={searchRef} data-table-search="" aria-label={searchPlaceholder} aria-keyshortcuts="/" className="ps-9 pe-8" placeholder={searchPlaceholder} value={q} onChange={(e) => { setQ(e.target.value); setPage(0) }} onKeyDown={(e) => { if (e.key === 'Escape') { setQ(''); e.currentTarget.blur() } else if (e.key === 'ArrowDown') { e.preventDefault(); (e.currentTarget.closest('[data-datatable]')?.querySelector('tbody tr') as HTMLElement | null)?.focus() } }} />
          {!q && <kbd className="pointer-events-none absolute end-2 top-1/2 hidden -translate-y-1/2 rounded border border-border px-1.5 text-[11px] text-muted-foreground sm:block">/</kbd>}
        </div>
        {toolbar}
        <div className="ms-auto">{exportName && <Button variant="outline" size="sm" onClick={exportCsv} disabled={!filtered.length}><Download />Export</Button>}</div>
      </div>
      {tabs && (
        <div className="mb-3 flex max-w-full gap-0.5 overflow-x-auto rounded-lg border border-border bg-muted/70 p-0.5 text-[13px] [scrollbar-width:none] sm:inline-flex sm:flex-wrap" role="tablist">
          {tabs.map((t) => { const n = rows.filter(t.test).length; return <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => { setTab(t.id); setPage(0) }} className={cn("shrink-0 cursor-pointer whitespace-nowrap rounded-md px-2.5 py-1 font-medium", tab === t.id ? 'bg-card text-foreground shadow-card ring-1 ring-border' : 'text-muted-foreground hover:text-foreground')}>{t.label} <span className="ms-1 rounded bg-muted px-1 text-[11px] tabular-nums text-muted-foreground">{n}</span></button> })}
        </div>
      )}
      <Card className="overflow-x-auto">
        {!shown.length ? (empty ?? <EmptyState title="Nothing here" description={q ? 'Try a different search.' : undefined} />) : (
          <>
          {/* phones: each row becomes a compact card — the first column as the title, the key columns as labelled details */}
          <ul className="divide-y divide-border sm:hidden">{shown.map((r) => {
            const [main, ...rest] = columns
            const details = rest.filter((c) => c.header && c.hideBelow !== 'md' && c.hideBelow !== 'lg')
            const actions = rest.filter((c) => !c.header)
            return (
              <li key={rowKey(r)} onClick={onRowClick ? () => onRowClick(r) : undefined} className={cn('flex items-start gap-3 px-3.5 py-3', onRowClick && 'cursor-pointer active:bg-muted/60')}>
                {selectable && <input type="checkbox" aria-label="Select row" checked={picked.has(rowKey(r))} onClick={(e) => e.stopPropagation()} onChange={() => toggle(rowKey(r))} className="mt-1 size-4 shrink-0 cursor-pointer accent-[var(--brand)]" />}
                <div className="min-w-0 flex-1">
                  <div className="min-w-0 text-sm font-medium">{main.cell(r)}</div>
                  {details.length > 0 && <dl className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-[12px]">{details.map((c) => <div key={c.key} className="flex min-w-0 items-center gap-1"><dt className="shrink-0 text-muted-foreground">{c.header}</dt><dd className="min-w-0 truncate font-medium [&_*]:text-[12px]">{c.cell(r)}</dd></div>)}</dl>}
                </div>
                {actions.length > 0 && <div className="flex shrink-0 items-center gap-1" onClick={(e) => e.stopPropagation()}>{actions.map((c) => <div key={c.key}>{c.cell(r)}</div>)}</div>}
              </li>
            )
          })}</ul>
          <table className="hidden w-full text-sm sm:table">
            <thead className="border-b border-border bg-muted/50 text-xs text-muted-foreground">
              <tr>{selectable && <th className="w-10 px-4"><input type="checkbox" aria-label="Select all on this page" checked={allOnPage} ref={(el) => { if (el) el.indeterminate = !allOnPage && pageKeys.some((k) => picked.has(k)) }} onChange={togglePage} className="size-4 cursor-pointer accent-[var(--brand)]" /></th>}{columns.map((c) => (
                <th key={c.key} scope="col" className={cn('h-9 px-4 text-start font-medium', c.hideBelow && hide[c.hideBelow], c.className)} aria-sort={sort?.key === c.key ? (sort.dir === 1 ? 'ascending' : 'descending') : undefined}>
                  {c.value ? <button className="inline-flex cursor-pointer items-center gap-1 hover:text-foreground" onClick={() => setSort(sort?.key === c.key ? (sort.dir === 1 ? { key: c.key, dir: -1 } : null) : { key: c.key, dir: 1 })}>{c.header}{sort?.key === c.key ? (sort.dir === 1 ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />) : <ChevronsUpDown className="size-3 opacity-40" />}</button> : c.header}
                </th>
              ))}</tr>
            </thead>
            <tbody className="divide-y divide-border">{shown.map((r) => (
              <tr key={rowKey(r)} onClick={onRowClick ? () => onRowClick(r) : undefined} className={cn('outline-none transition-colors focus-visible:bg-brand-soft', onRowClick && 'cursor-pointer hover:bg-muted/50')} tabIndex={0} onKeyDown={(e) => { if (e.key === ' ' && selectable) { e.preventDefault(); toggle(rowKey(r)) } else rowKeys(e, r) }}>
                {selectable && <td className="w-10 px-4" onClick={(e) => e.stopPropagation()}><input type="checkbox" aria-label="Select row" checked={picked.has(rowKey(r))} onChange={() => toggle(rowKey(r))} className="size-4 cursor-pointer accent-[var(--brand)]" /></td>}
                {columns.map((c) => <td key={c.key} className={cn('px-4 py-2.5 align-middle', c.hideBelow && hide[c.hideBelow], c.className)}>{c.cell(r)}</td>)}
              </tr>
            ))}</tbody>
          </table>
          </>
        )}
      </Card>
      {selectable && <BulkBar count={picked.size} total={filtered.length} onSelectAll={() => setPicked(new Set(filtered.map(rowKey)))} onClear={clear}>{bulkActions!(selectedRows, clear)}</BulkBar>}
      {pages > 1 && (
        <div className="mt-3 flex items-center justify-between text-[13px] text-muted-foreground">
          <span>{current * pageSize + 1}–{Math.min(filtered.length, (current + 1) * pageSize)} of {filtered.length}</span>
          <div className="flex gap-1"><Button size="sm" variant="outline" disabled={current === 0} onClick={() => setPage(current - 1)}>Previous</Button><Button size="sm" variant="outline" disabled={current >= pages - 1} onClick={() => setPage(current + 1)}>Next</Button></div>
        </div>
      )}
    </div>
  )
}
