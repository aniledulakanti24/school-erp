import type { Tenant } from '@/types'
import { cn } from '@/lib/utils'

/** The school's crest if one is uploaded, otherwise its initials on the brand colour. */
export function SchoolMark({ tenant, className }: { tenant: Pick<Tenant, 'shortName' | 'logo' | 'brandColor' | 'name'> | null | undefined; className?: string }) {
  if (tenant?.logo) return <img src={tenant.logo} alt={`${tenant.name} logo`} className={cn('size-8 shrink-0 rounded-lg bg-white object-contain p-0.5 shadow-card', className)} />
  return <span className={cn('flex size-8 shrink-0 items-center justify-center rounded-lg bg-brand text-[13px] font-bold text-white shadow-card', className)} style={tenant ? { background: tenant.brandColor } : undefined}>{tenant ? tenant.shortName.slice(0, 2) : 'UT'}</span>
}
