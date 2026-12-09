import { useQuery } from '@tanstack/react-query'
import { Factory, Package, Truck } from 'lucide-react'
import { api } from '@/lib/api'
import type { OrderRow } from '@/lib/apiTypes'
import { PageHeader, StatCard } from '@/components/ui'
import { OrdersList } from '../idcards/Orders'

/** Fulfilment desk for the UnifiedTree operations team: every institution's physical card orders. */
export default function CardOrdersPage() {
  const { data } = useQuery({ queryKey: ['card-orders'], queryFn: () => api.get<OrderRow[]>('/card-orders') })
  const by = (s: string) => data?.filter((o) => o.status === s).length ?? 0
  return (
    <>
      <PageHeader title="Card orders" description="Physical ID card orders from all institutions — move each one through printing, shipping and delivery" />
      <div className="mb-4 grid gap-4 sm:grid-cols-3">
        <StatCard label="To print (paid)" value={by('PAID')} icon={<Package />} tone="warning" />
        <StatCard label="Printing" value={by('PRINTING')} icon={<Factory />} tone="info" />
        <StatCard label="In transit" value={by('SHIPPED')} icon={<Truck />} tone="success" />
      </div>
      <OrdersList operator />
    </>
  )
}
