// shadcn-style primitives built on Tailwind tokens.
import {
  createContext, forwardRef, useCallback, useContext, useEffect, useId, useState,
  type ButtonHTMLAttributes, type HTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes,
  type TdHTMLAttributes, type ThHTMLAttributes, useRef } from 'react'
import { createPortal } from 'react-dom'
import { cva, type VariantProps } from 'class-variance-authority'
import { CheckCircle2, Loader2, Sparkle, X, XCircle } from 'lucide-react'
import { cn, initials } from '@/lib/utils'

// ---------- Button ----------
const buttonVariants = cva(
  'inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-md text-[13px] font-medium transition-[background-color,border-color,color,box-shadow] disabled:pointer-events-none disabled:opacity-50 cursor-pointer select-none [&_svg]:size-4 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        default: 'bg-brand text-brand-foreground shadow-card hover:bg-[color-mix(in_oklab,var(--brand)_88%,black)]',
        outline: 'border border-border-strong bg-card text-foreground shadow-card hover:bg-muted',
        ghost: 'text-foreground/80 hover:bg-muted hover:text-foreground',
        soft: 'bg-brand-soft text-brand hover:bg-brand/15',
        destructive: 'bg-danger text-white shadow-card hover:brightness-110',
      },
      size: { sm: 'h-7 px-2.5 text-xs', md: 'h-8 px-3', lg: 'h-10 px-5 text-sm', icon: 'size-8' },
    },
    defaultVariants: { variant: 'default', size: 'md' },
  },
)

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  loading?: boolean
}
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(({ className, variant, size, loading, children, disabled, ...props }, ref) => (
  <button ref={ref} className={cn(buttonVariants({ variant, size }), className)} disabled={disabled || loading} {...props}>
    {loading && <Loader2 className="animate-spin" />}
    {children}
  </button>
))
Button.displayName = 'Button'

// ---------- Card ----------
export const Card = ({ className, ...p }: HTMLAttributes<HTMLDivElement>) => (
  <div className={cn('rounded-2xl border border-border/70 bg-card shadow-card', className)} {...p} />
)
export const CardHeader = ({ className, ...p }: HTMLAttributes<HTMLDivElement>) => (
  <div className={cn('flex items-start justify-between gap-3 px-5 pb-3 pt-4', className)} {...p} />
)
export const CardTitle = ({ className, ...p }: HTMLAttributes<HTMLHeadingElement>) => (
  <h3 className={cn('text-[15px] font-semibold leading-tight tracking-tight', className)} {...p} />
)
export const CardDescription = ({ className, ...p }: HTMLAttributes<HTMLParagraphElement>) => (
  <p className={cn('text-sm text-muted-foreground', className)} {...p} />
)
export const CardContent = ({ className, ...p }: HTMLAttributes<HTMLDivElement>) => <div className={cn('p-5 pt-0', className)} {...p} />

// ---------- Form ----------
export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(({ className, ...p }, ref) => (
  <input
    ref={ref}
    className={cn('h-8 w-full rounded-md px-2.5 text-[13px] placeholder:text-muted-foreground/80 border border-border-strong bg-card shadow-card transition-[border-color,box-shadow] hover:border-[color-mix(in_oklab,var(--border-strong)_70%,var(--foreground))] focus-visible:border-brand focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60', className)}
    {...p}
  />
))
Input.displayName = 'Input'

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(({ className, ...p }, ref) => (
  <select ref={ref} className={cn('h-8 w-full rounded-md px-2 text-[13px] border border-border-strong bg-card shadow-card transition-[border-color,box-shadow] hover:border-[color-mix(in_oklab,var(--border-strong)_70%,var(--foreground))] focus-visible:border-brand focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60', className)} {...p} />
))
Select.displayName = 'Select'

export function Field({ label, children, hint, className }: { label: string; children: (id: string) => ReactNode; hint?: string; className?: string }) {
  const id = useId()
  return (
    <div className={cn('space-y-1.5', className)}>
      <label htmlFor={id} className="text-xs font-medium text-foreground/80">{label}</label>
      {children(id)}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  )
}

// ---------- Badge ----------
const badgeVariants = cva('inline-flex items-center gap-1 rounded-md px-1.5 py-px text-[11.5px] font-medium leading-5 whitespace-nowrap ring-1 ring-inset', {
  variants: {
    variant: {
      default: 'bg-brand-soft text-brand ring-brand/20',
      muted: 'bg-muted text-muted-foreground ring-border',
      success: 'bg-success/10 text-success ring-success/20',
      warning: 'bg-warning/10 text-warning ring-warning/25',
      danger: 'bg-danger/10 text-danger ring-danger/20',
      info: 'bg-info/10 text-info ring-info/20',
      outline: 'bg-card text-foreground/80 ring-border-strong',
    },
  },
  defaultVariants: { variant: 'default' },
})
export const Badge = ({ className, variant, ...p }: HTMLAttributes<HTMLSpanElement> & VariantProps<typeof badgeVariants>) => (
  <span className={cn(badgeVariants({ variant }), className)} {...p} />
)

// ---------- Avatar ----------
const AVATAR_COLORS = ['#5b67f1', '#8e94f2', '#f2787a', '#7b6cf0', '#4f8bf0', '#e7739b', '#6f7ce8', '#a083f0'] // lavender-theme family
export function Avatar({ name, className }: { name: string; className?: string }) {
  const color = AVATAR_COLORS[[...name].reduce((a, c) => a + c.charCodeAt(0), 0) % AVATAR_COLORS.length]
  return (
    <span
      className={cn('inline-flex size-8 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold text-white', className)}
      style={{ background: color }}
      aria-hidden
    >
      {initials(name)}
    </span>
  )
}

// ---------- Table ----------
export const Table = ({ className, ...p }: HTMLAttributes<HTMLTableElement>) => (
  <div className="w-full overflow-x-auto">
    <table className={cn('w-full text-sm', className)} {...p} />
  </div>
)
export const Th = ({ className, ...p }: ThHTMLAttributes<HTMLTableCellElement>) => (
  <th className={cn('h-9 border-b border-border bg-muted/50 px-3 text-start sm:px-4 text-xs font-medium text-muted-foreground first:rounded-tl-lg last:rounded-tr-lg', className)} {...p} />
)
export const Td = ({ className, ...p }: TdHTMLAttributes<HTMLTableCellElement>) => (
  <td className={cn('border-b border-border px-3 py-2.5 align-middle sm:px-4', className)} {...p} />
)

// ---------- Misc ----------
export const Skeleton = ({ className }: { className?: string }) => <div className={cn('animate-pulse rounded-lg bg-muted', className)} />

export function Progress({ value, className, tone }: { value: number; className?: string; tone?: 'brand' | 'success' | 'warning' | 'danger' }) {
  const color = { brand: 'bg-brand', success: 'bg-success', warning: 'bg-warning', danger: 'bg-danger' }[tone ?? 'brand']
  return (
    <div className={cn('h-1.5 w-full overflow-hidden rounded-full bg-muted', className)} role="progressbar" aria-valuenow={value} aria-valuemin={0} aria-valuemax={100}>
      <div className={cn('h-full rounded-full transition-all', color)} style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
    </div>
  )
}

export function EmptyState({ icon, title, description, action }: { icon?: ReactNode; title: string; description?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-6 py-12 text-center">
      <div className="relative mb-3 flex size-16 items-center justify-center rounded-full bg-brand-soft text-brand [&_svg]:size-7" aria-hidden>
        <span className="absolute -end-1 -top-1 size-4 rounded-full bg-coral/70" /><span className="absolute -bottom-0.5 -start-2 size-2.5 rounded-full bg-lilac" />
        {icon ?? <Sparkle />}
      </div>
      <p className="text-[15px] font-semibold">{title}</p>
      {description && <p className="max-w-sm text-sm leading-relaxed text-muted-foreground">{description}</p>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  )
}

/** Family screens (parents and students) show page titles as a soft banner with the section's icon. Set by the app shell. */
export const HeaderStyle = createContext<{ hero: boolean; icon?: ReactNode }>({ hero: false })

export function PageHeader({ title, description, actions, crumbs }: { title: string; description?: ReactNode; actions?: ReactNode; crumbs?: { label: string; to?: string }[] }) {
  const style = useContext(HeaderStyle)
  if (style.hero) return (
    <div className="relative mb-4 overflow-hidden rounded-3xl bg-brand-soft px-4 py-3.5 sm:mb-6 sm:px-7 sm:py-6">
      {style.icon && <span aria-hidden className="pointer-events-none absolute -bottom-10 end-1/3 text-brand opacity-[0.07] [&_svg]:size-44">{style.icon}</span>}
      <div className="relative flex flex-wrap items-center gap-3 sm:gap-4">
        {style.icon && <span aria-hidden className="flex size-10 shrink-0 sm:size-12 items-center justify-center rounded-2xl bg-card text-brand shadow-card [&_svg]:size-6">{style.icon}</span>}
        <div className="min-w-0 flex-1">
          <h1 className="text-[19px] font-semibold leading-tight tracking-tight sm:text-2xl">{title}</h1>
          {description && <p className="mt-1 hidden max-w-3xl text-sm sm:block text-foreground/70">{description}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        <div data-child-slot className="hidden empty:hidden md:block" />
      </div>
    </div>
  )
  return (
    <div className="mb-4 sm:mb-7">
      {crumbs && crumbs.length > 0 && (
        <nav aria-label="Breadcrumb" className="mb-2 hidden flex-wrap items-center gap-1.5 text-xs text-muted-foreground sm:flex">
          {crumbs.map((c, i) => <span key={i} className="flex items-center gap-1">{c.to ? <a href={c.to} onClick={(e) => { e.preventDefault(); window.history.pushState({}, '', c.to); window.dispatchEvent(new PopStateEvent('popstate')) }} className="hover:text-foreground hover:underline">{c.label}</a> : <span aria-current="page">{c.label}</span>}{i < crumbs.length - 1 && <span aria-hidden className="text-border-strong">/</span>}</span>)}
        </nav>
      )}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-[22px] font-semibold leading-tight tracking-tight sm:text-2xl">{title}</h1>
          {description && <p className="mt-1.5 hidden max-w-3xl text-sm text-muted-foreground sm:block">{description}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        {/* Where a page's child switcher moves on wider screens (filled by ChildSwitcher through a portal). */}
        <div data-child-slot className="hidden self-start empty:hidden md:block" />
      </div>
    </div>
  )
}

export function Sparkline({ data, className, tone = 'brand', area }: { data: (number | null)[]; className?: string; tone?: 'brand' | 'success' | 'warning' | 'danger' | 'info'; area?: boolean }) {
  const vals = data.filter((v): v is number => v !== null)
  if (vals.length < 2) return null
  const min = Math.min(...vals); const max = Math.max(...vals); const span = max - min || 1
  const xy = data.map((v, i) => (v === null ? null : [(i / (data.length - 1)) * 100, 28 - ((v - min) / span) * 22] as const)).filter((p): p is readonly [number, number] => !!p)
  const pts = xy.map(([x, y]) => `${x},${y}`).join(' ')
  const color = `var(--${tone})`
  return (
    <svg viewBox="0 0 100 30" preserveAspectRatio="none" className={cn('h-8 w-full', className)} aria-hidden>
      {area && <polygon points={`${xy[0][0]},30 ${pts} ${xy[xy.length - 1][0]},30`} fill={color} opacity="0.1" />}
      <polyline points={pts} fill="none" stroke={color} strokeWidth="1.75" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
    </svg>
  )
}

const TONE_CHIP = { brand: 'bg-brand-soft text-brand', success: 'bg-success/12 text-success', warning: 'bg-warning/12 text-warning', danger: 'bg-danger/10 text-danger', info: 'bg-info/10 text-info' }
/** Trend pill: arrow and change, green when the change is good, red when bad. */
export function DeltaPill({ delta }: { delta: { text: string; good: boolean | null } }) {
  const down = /^[-−]/.test(delta.text)
  return <span className={cn('inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-xs font-medium', delta.good === null ? 'bg-muted text-muted-foreground' : delta.good ? 'bg-success/12 text-success' : 'bg-danger/10 text-danger')}>{delta.good !== null && (down ? '↘' : '↗')} {delta.text.replace(/^[+]/, '')}</span>
}

/** CRM-style figure card: icon chip and label, big number with trend pill, hint, area sparkline along the bottom. */
export function StatCard({ label, value, icon, hint, tone = 'brand', delta, spark, to, onClick }: {
  label: string; value: ReactNode; icon?: ReactNode; hint?: ReactNode; tone?: 'brand' | 'success' | 'warning' | 'danger' | 'info'
  /** change versus the previous period; good decides the colour (e.g. more absences is bad), null is neutral */
  delta?: { text: string; good: boolean | null }; spark?: (number | null)[]; to?: string
  /** makes the card a button (e.g. apply a filter) */
  onClick?: () => void
}) {
  const hasSpark = !!spark && spark.filter((v) => v !== null).length > 1
  const body = (
    <Card data-stat className={cn('relative flex h-full flex-col overflow-hidden p-3.5 sm:p-4', hasSpark && 'pb-0 sm:pb-0', (to || onClick) && 'transition-[border-color,box-shadow] hover:border-border-strong hover:shadow-pop')}>
      <div className="flex items-center gap-2.5">
        {icon && <span className={cn('flex size-8 shrink-0 items-center justify-center rounded-lg [&_svg]:size-4', TONE_CHIP[tone])}>{icon}</span>}
        <p className="line-clamp-2 text-[12px] font-medium leading-tight text-muted-foreground sm:text-[13px]">{label}</p>
      </div>
      <p className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[21px] font-semibold leading-none tracking-tight tabular-nums sm:mt-3 sm:gap-2 sm:text-[26px]">{value}{delta && <DeltaPill delta={delta} />}</p>
      {hint && <div className="mt-1.5 line-clamp-2 text-[11px] text-muted-foreground sm:text-xs">{hint}</div>}
      {hasSpark ? <Sparkline data={spark!} tone={tone === 'warning' ? 'warning' : tone === 'danger' ? 'danger' : 'info'} area className="-mx-3.5 mt-auto h-9 w-[calc(100%+1.75rem)] pt-2 sm:-mx-4 sm:h-10 sm:w-[calc(100%+2rem)]" /> : <div className="mt-auto" />}
    </Card>
  )
  if (onClick && !to) return <button type="button" onClick={onClick} className="block h-full w-full cursor-pointer text-start">{body}</button>
  return to ? <a href={to} className="block h-full" onClick={(e) => { e.preventDefault(); window.history.pushState({}, '', to); window.dispatchEvent(new PopStateEvent('popstate')) }}>{body}</a> : body
}

/** CRM-style section heading with a rule: “My day ———”. */
export function SectionHeading({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return <div className="mb-3 mt-2 flex items-center gap-3"><h2 className="shrink-0 text-[15px] font-semibold text-foreground">{children}</h2><span className="h-px flex-1 bg-border/70" />{action}</div>
}

// ---------- Tabs ----------
export function Tabs<T extends string>({ value, onChange, items, className }: { value: T; onChange: (v: T) => void; items: { value: T; label: ReactNode }[]; className?: string }) {
  return (
    <div role="tablist" className={cn('inline-flex max-w-full gap-1 overflow-x-auto rounded-full border border-border/70 bg-card p-1 shadow-card [scrollbar-width:none] sm:flex-wrap [&::-webkit-scrollbar]:hidden', className)}>
      {items.map((it) => (
        <button
          key={it.value}
          role="tab"
          aria-selected={value === it.value}
          onClick={() => onChange(it.value)}
          className={cn(
            'shrink-0 cursor-pointer whitespace-nowrap rounded-full px-3 py-1.5 text-[13px] font-medium transition-colors sm:px-3.5',
            value === it.value ? 'bg-brand text-white shadow-sm' : 'text-muted-foreground hover:bg-brand-soft hover:text-brand',
          )}
        >
          {it.label}
        </button>
      ))}
    </div>
  )
}

// ---------- Dialog ----------
export function Dialog({ open, onClose, title, description, children, footer, wide }: {
  open: boolean; onClose: () => void; title: string; description?: string; children: ReactNode; footer?: ReactNode; wide?: boolean
}) {
  const panel = useRef<HTMLDivElement>(null)
  const closeRef = useRef(onClose)
  useEffect(() => { closeRef.current = onClose })
  useEffect(() => {
    if (!open) return
    const before = document.activeElement as HTMLElement | null
    const focusables = () => [...(panel.current?.querySelectorAll<HTMLElement>('a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])') ?? [])]
    // focus the first field (or the dialog itself) so keyboard and screen-reader users land inside
    const first = focusables().find((el) => el.matches('input,select,textarea')) ?? panel.current
    first?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { closeRef.current(); return }
      if (e.key !== 'Tab') return
      const list = focusables()
      if (!list.length) return
      const i = list.indexOf(document.activeElement as HTMLElement)
      if (e.shiftKey && (i <= 0)) { e.preventDefault(); list[list.length - 1].focus() }
      else if (!e.shiftKey && i === list.length - 1) { e.preventDefault(); list[0].focus() }
    }
    window.addEventListener('keydown', onKey)
    return () => { window.removeEventListener('keydown', onKey); before?.focus?.() }
  }, [open])
  if (!open) return null
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-zinc-950/40 p-0 backdrop-blur-[2px] sm:items-center sm:p-4" onMouseDown={onClose}>
      <div
        ref={panel}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={cn('max-h-[92vh] w-full overflow-y-auto rounded-t-2xl border border-border bg-card shadow-pop outline-none sm:rounded-xl', wide ? 'sm:max-w-3xl' : 'sm:max-w-lg')}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 px-5 pb-2 pt-5">
          <div>
            <h2 className="text-base font-semibold tracking-tight">{title}</h2>
            {description && <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>}
          </div>
          <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close"><X /></Button>
        </div>
        <div className="px-5 pb-5 pt-2">{children}</div>
        {footer && <div className="flex flex-wrap items-center justify-end gap-2 rounded-b-xl border-t border-border bg-muted/40 px-5 py-3">{footer}</div>}
      </div>
    </div>,
    document.body,
  )
}

// ---------- Toast ----------
interface Toast { id: number; message: string; tone: 'success' | 'error' }
const ToastContext = createContext<(message: string, tone?: Toast['tone']) => void>(() => {})

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])
  const push = useCallback((message: string, tone: Toast['tone'] = 'success') => {
    const id = Date.now() + Math.random()
    setToasts((t) => [...t, { id, message, tone }])
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4000)
  }, [])
  return (
    <ToastContext.Provider value={push}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-24 z-[60] lg:bottom-4 flex flex-col items-center gap-2 px-4" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className="pointer-events-auto flex max-w-md items-center gap-2 rounded-lg border border-border bg-card px-3.5 py-2.5 text-[13px] font-medium shadow-pop">
            {t.tone === 'success' ? <CheckCircle2 className="size-4 text-success" /> : <XCircle className="size-4 text-danger" />}
            {t.message}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}
export const useToast = () => useContext(ToastContext)

// ---------- Fact grid: many small figures in one quiet card ----------
export type Fact = { label: string; value: ReactNode; hint?: ReactNode; to?: string }
export function FactGrid({ items, className }: { items: Fact[]; className?: string }) {
  const go = (to: string) => (e: { preventDefault: () => void }) => { e.preventDefault(); window.history.pushState({}, '', to); window.dispatchEvent(new PopStateEvent('popstate')) }
  return (
    <div className={cn('grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-border bg-border shadow-card sm:grid-cols-4', className)}>
      {items.map((f) => {
        const body = <><p className="truncate text-xs font-medium text-muted-foreground">{f.label}</p><p className="mt-1 text-lg font-semibold leading-tight tracking-tight tabular-nums">{f.value}</p>{f.hint && <div className="mt-0.5 truncate text-xs text-muted-foreground">{f.hint}</div>}</>
        return f.to
          ? <a key={f.label} href={f.to} onClick={go(f.to)} className="block bg-card p-3.5 transition-colors hover:bg-muted/40">{body}</a>
          : <div key={f.label} className="bg-card p-3.5">{body}</div>
      })}
    </div>
  )
}
