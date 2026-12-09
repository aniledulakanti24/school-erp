import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { BadgeCheck, Camera, CreditCard, IdCard, Printer, RefreshCw, Search, ShoppingCart, UserSquare2, XCircle } from 'lucide-react'
import { api, qs } from '@/lib/api'
import type { CardBatch, CardRow } from '@/lib/apiTypes'
import { CARD_TEMPLATES } from '@/lib/idcards'
import { errorMessage, useStaff } from '@/lib/queries'
import { toCardPhoto } from '@/lib/sheet'
import { useFormat, useMe } from '@/lib/session'
import { appUrl, cn } from '@/lib/utils'
import type { CardTemplateId } from '@/types'
import { Badge, Button, Card, Dialog, EmptyState, Input, PageHeader, Select, Skeleton, StatCard, Tabs, useToast } from '@/components/ui'
import { IdCardBack, IdCardFront, ScaledCard, isPortrait, type CardData, type Institution } from '@/components/IdCardView'
import { GenerateWizard } from './idcards/GenerateWizard'
import { OrderDialog, OrdersList } from './idcards/Orders'

type Tab = 'cards' | 'generate' | 'orders' | 'templates'

export function useInstitution(): Institution {
  const { tenant } = useMe()
  return { name: tenant?.name ?? '', shortName: tenant?.shortName ?? '', city: tenant?.city ?? '', brandColor: tenant?.brandColor ?? '#0d9488', country: tenant?.country ?? '' }
}

export default function IdCardsPage() {
  const { user } = useMe()
  const admin = user.role === 'INST_ADMIN'
  const [tab, setTab] = useState<Tab>('cards')
  const [orderIds, setOrderIds] = useState<string[] | null>(null)
  const cards = useQuery({ queryKey: ['idcards', 'all'], queryFn: () => api.get<CardRow[]>('/idcards') })
  const active = cards.data?.filter((c) => c.status === 'ACTIVE') ?? []
  return (
    <>
      <PageHeader title="ID cards" description="Bulk e-ID generation from a spreadsheet, printable cards, and physical card orders" />
      <div className="mb-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Active cards" value={active.length} icon={<IdCard />} />
        <StatCard label="With photo" value={active.filter((c) => c.holder.photo).length} icon={<Camera />} tone="info" hint={`${active.length ? Math.round((active.filter((c) => c.holder.photo).length / active.length) * 100) : 0}% of active cards`} />
        <StatCard label="Signed e-IDs" value={active.filter((c) => c.credentialId).length} icon={<BadgeCheck />} tone="success" hint="QR verifies at /verify" />
        <StatCard label="Lost / replaced" value={(cards.data ?? []).filter((c) => c.status !== 'ACTIVE').length} icon={<XCircle />} tone="danger" />
      </div>
      <Tabs className="mb-4" value={tab} onChange={setTab} items={[
        { value: 'cards', label: 'Cards' }, { value: 'generate', label: 'Generate e-IDs' },
        ...(admin ? [{ value: 'orders' as const, label: 'Physical orders' }] : []), { value: 'templates', label: 'Templates' },
      ]} />
      {tab === 'cards' && <CardsTab onOrder={(ids) => setOrderIds(ids)} />}
      {tab === 'generate' && <GenerateWizard onOrder={(b: CardBatch) => setOrderIds(b.cardIds)} />}
      {tab === 'orders' && admin && <OrdersList />}
      {tab === 'templates' && <TemplatesTab />}
      {orderIds && <OrderDialog cardIds={orderIds} onClose={() => setOrderIds(null)} onPlaced={() => setTab('orders')} />}
    </>
  )
}

function CardsTab({ onOrder }: { onOrder: (ids: string[]) => void }) {
  const { t } = useTranslation()
  const { user } = useMe()
  const inst = useInstitution()
  const admin = user.role === 'INST_ADMIN'
  const [q, setQ] = useState('')
  const [batchId, setBatchId] = useState('')
  const [status, setStatus] = useState('ACTIVE')
  const [holderType, setHolderType] = useState('')
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [open, setOpen] = useState<CardRow | null>(null)
  const [staffOpen, setStaffOpen] = useState(false)
  const batches = useQuery({ queryKey: ['card-batches'], queryFn: () => api.get<CardBatch[]>('/idcards/batches') })
  const { data, isLoading } = useQuery({ queryKey: ['idcards', q, batchId, status, holderType], queryFn: () => api.get<CardRow[]>(`/idcards${qs({ q, batchId, status, holderType })}`) })
  const shown = data ?? []
  const allSelected = shown.length > 0 && shown.every((c) => selected.has(c.id))
  const printHref = useMemo(() => appUrl(`/idcards/print?ids=${[...selected].join(',')}`), [selected])

  return (
    <>
      <Card className="mb-3 flex flex-wrap items-center gap-3 p-4">
        <div className="relative min-w-52 flex-1">
          <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input className="ps-9" placeholder="Name, card or admission no…" value={q} onChange={(e) => setQ(e.target.value)} aria-label={t('common.search')} />
        </div>
        <Select className="w-auto" value={batchId} onChange={(e) => setBatchId(e.target.value)} aria-label="Batch">
          <option value="">All batches</option>
          {batches.data?.map((b) => <option key={b.id} value={b.id}>{b.name} ({b.cardIds.length})</option>)}
        </Select>
        <Select className="w-auto" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status">
          <option value="">All statuses</option><option value="ACTIVE">Active</option><option value="LOST">Lost</option><option value="REPLACED">Replaced</option>
        </Select>
        {admin && <Select className="w-auto" value={holderType} onChange={(e) => setHolderType(e.target.value)} aria-label="Holder"><option value="">Students & staff</option><option value="LEARNER">Students</option><option value="STAFF">Staff</option></Select>}
        {admin && <Button variant="outline" onClick={() => setStaffOpen(true)}><UserSquare2 />Staff cards</Button>}
      </Card>
      {selected.size > 0 && (
        <Card className="mb-3 flex flex-wrap items-center gap-3 border-brand p-3">
          <span className="text-sm font-medium">{selected.size} selected</span>
          <a href={printHref} target="_blank" rel="noreferrer"><Button size="sm"><Printer />Print / save PDF</Button></a>
          {admin && <Button size="sm" variant="outline" onClick={() => onOrder([...selected])}><ShoppingCart />Order printed cards</Button>}
          <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>Clear</Button>
        </Card>
      )}
      {isLoading ? <Skeleton className="h-96" /> : !shown.length ? <Card><EmptyState icon={<IdCard />} title="No cards" description="Generate e-IDs from a spreadsheet or a class roster." /></Card> : (
        <>
          <label className="mb-2 flex items-center gap-2 text-sm"><input type="checkbox" className="size-4 accent-[var(--brand)]" checked={allSelected} onChange={(e) => setSelected(e.target.checked ? new Set(shown.map((c) => c.id)) : new Set())} />Select all {shown.length}</label>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {shown.map((c) => (
              <div key={c.id} className={cn('relative rounded-xl border p-2 transition-colors hover:border-border-strong', selected.has(c.id) ? 'border-brand bg-brand-soft' : 'border-border bg-card')}>
                <input type="checkbox" className="absolute end-3 top-3 z-10 size-4 accent-[var(--brand)]" checked={selected.has(c.id)} aria-label={`Select ${c.holder.name}`}
                  onChange={(e) => setSelected((s) => { const n = new Set(s); if (e.target.checked) n.add(c.id); else n.delete(c.id); return n })} />
                <button className="block w-full cursor-pointer" onClick={() => setOpen(c)} aria-label={`Open card of ${c.holder.name}`}>
                  <div className="flex justify-center"><ScaledCard portrait={isPortrait(c.templateId)} width={isPortrait(c.templateId) ? 120 : 180}><IdCardFront card={c} inst={inst} /></ScaledCard></div>
                  <p className="mt-2 truncate text-start text-sm font-medium">{c.holder.name}</p>
                  <p className="truncate text-start text-xs text-muted-foreground">{c.holder.line2 || c.holder.line1} · {c.cardNo}</p>
                </button>
              </div>
            ))}
          </div>
        </>
      )}
      {open && <CardDialog card={open} onClose={() => setOpen(null)} />}
      {staffOpen && <StaffCardsDialog onClose={() => setStaffOpen(false)} />}
    </>
  )
}

export function CardDialog({ card, onClose }: { card: CardRow; onClose: () => void }) {
  const { user } = useMe()
  const inst = useInstitution()
  const f = useFormat()
  const toast = useToast()
  const qc = useQueryClient()
  const [side, setSide] = useState<'front' | 'back'>('front')
  const portrait = isPortrait(card.templateId)
  const refresh = () => { for (const k of ['idcards', 'credentials', 'card-sections']) void qc.invalidateQueries({ queryKey: [k] }) }
  const lost = useMutation({
    mutationFn: () => api.post(`/idcards/${card.id}/lost`),
    onSuccess: () => { toast('Card reported lost — its QR code no longer verifies'); refresh(); onClose() },
    onError: (e) => toast(errorMessage(e), 'error'),
  })
  const reissue = useMutation({
    mutationFn: () => api.post<CardRow>(`/idcards/${card.id}/reissue`),
    onSuccess: (c) => { toast(`Reissued as ${c.cardNo}`); refresh(); onClose() },
    onError: (e) => toast(errorMessage(e), 'error'),
  })
  const photo = useMutation({
    mutationFn: async (file: File) => api.put('/idcards/photo', { holderId: card.holderId, photo: await toCardPhoto(file) }),
    onSuccess: () => { toast('Photo updated on the card'); refresh(); onClose() },
    onError: (e) => toast(errorMessage(e), 'error'),
  })
  const staffish = user.role === 'INST_ADMIN' || user.role === 'FACULTY'
  return (
    <Dialog open onClose={onClose} wide title={card.holder.name} description={`${card.cardNo} · issued ${f.date(card.issuedAt)} · valid to ${f.date(card.validUntil)}`}
      footer={<>
        {card.status === 'ACTIVE' && <Button variant="ghost" className="me-auto text-danger" loading={lost.isPending} onClick={() => confirm('Report this card lost? Its QR code will stop verifying.') && lost.mutate()}><XCircle />Report lost</Button>}
        {user.role === 'INST_ADMIN' && <Button variant="outline" loading={reissue.isPending} onClick={() => reissue.mutate()}><RefreshCw />Reissue</Button>}
        <a href={appUrl(`/idcards/print?ids=${card.id}`)} target="_blank" rel="noreferrer"><Button><Printer />Print</Button></a>
      </>}>
      <div className="flex flex-wrap items-start gap-6">
        <div>
          <Tabs className="mb-3" value={side} onChange={setSide} items={[{ value: 'front', label: 'Front' }, { value: 'back', label: 'Back' }]} />
          <ScaledCard portrait={portrait} width={portrait ? 250 : 400}>{side === 'front' ? <IdCardFront card={card} inst={inst} /> : <IdCardBack card={card} inst={inst} />}</ScaledCard>
        </div>
        <div className="min-w-56 flex-1 space-y-2 text-sm">
          <div className="flex flex-wrap gap-1.5">
            <Badge variant={card.status === 'ACTIVE' ? 'success' : 'danger'}>{card.status.toLowerCase()}</Badge>
            <Badge variant="outline">{CARD_TEMPLATES.find((x) => x.id === card.templateId)?.name} template</Badge>
            {card.credentialId && <Badge variant="info">Signed e-ID</Badge>}
          </div>
          <p><span className="text-muted-foreground">{card.holder.idLabel}:</span> {card.holder.idValue}</p>
          <p><span className="text-muted-foreground">{card.holderType === 'STAFF' ? 'Department' : 'Programme'}:</span> {card.holder.line1} {card.holder.line2 && `· ${card.holder.line2}`}</p>
          {card.credentialId && <a className="block text-brand hover:underline" href={appUrl(`/verify/${card.credentialId}`)} target="_blank" rel="noreferrer">Open the verification page →</a>}
          {staffish && card.status === 'ACTIVE' && (
            <label className="mt-3 inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-border px-3 text-sm font-medium hover:bg-muted">
              <Camera className="size-4" />{photo.isPending ? 'Uploading…' : card.holder.photo ? 'Replace photo' : 'Add photo'}
              <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => { const file = e.target.files?.[0]; if (file) photo.mutate(file) }} />
            </label>
          )}
          <p className="pt-2 text-xs text-muted-foreground">The QR code links to a digitally signed e-ID. Reporting a card lost or reissuing it revokes the old e-ID instantly.</p>
        </div>
      </div>
    </Dialog>
  )
}

function StaffCardsDialog({ onClose }: { onClose: () => void }) {
  const staff = useStaff()
  const toast = useToast()
  const qc = useQueryClient()
  const [ids, setIds] = useState<Set<string>>(new Set())
  const [templateId, setTemplateId] = useState<CardTemplateId>('MINIMAL')
  const m = useMutation({
    mutationFn: () => api.post<{ cards: number }>('/idcards/staff', { staffIds: [...ids], templateId }),
    onSuccess: (r) => { toast(`${r.cards} staff cards generated`); void qc.invalidateQueries({ queryKey: ['idcards'] }); void qc.invalidateQueries({ queryKey: ['card-batches'] }); onClose() },
    onError: (e) => toast(errorMessage(e), 'error'),
  })
  return (
    <Dialog open onClose={onClose} wide title="Staff ID cards"
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button disabled={!ids.size} loading={m.isPending} onClick={() => m.mutate()}><CreditCard />Generate {ids.size || ''}</Button></>}>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <Select className="w-auto" value={templateId} onChange={(e) => setTemplateId(e.target.value as CardTemplateId)} aria-label="Template">
          {CARD_TEMPLATES.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </Select>
        <Button size="sm" variant="ghost" onClick={() => setIds(new Set(staff.data?.map((s) => s.id)))}>Select all</Button>
      </div>
      <div className="grid max-h-80 gap-1 overflow-y-auto sm:grid-cols-2">
        {staff.data?.map((s) => (
          <label key={s.id} className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-muted">
            <input type="checkbox" className="size-4 accent-[var(--brand)]" checked={ids.has(s.id)} onChange={(e) => setIds((x) => { const n = new Set(x); if (e.target.checked) n.add(s.id); else n.delete(s.id); return n })} />
            <span className="flex-1">{s.name}<span className="block text-xs text-muted-foreground">{s.designation} · {s.department}</span></span>
          </label>
        ))}
      </div>
    </Dialog>
  )
}

function TemplatesTab() {
  const inst = useInstitution()
  const { tenant } = useMe()
  const sample = (templateId: CardTemplateId): CardData => ({
    cardNo: `${tenant?.shortName}-L2026-00042`, templateId, validUntil: `${new Date().getFullYear() + 1}-03-31T23:59:59Z`, status: 'ACTIVE', holderType: 'LEARNER', credentialId: 'sample',
    holder: { name: 'Aanya Sharma', role: 'Student', line1: tenant?.type === 'SCHOOL' ? 'Grade 3' : 'B.Tech Computer Science', line2: tenant?.type === 'SCHOOL' ? 'G3-A' : 'Semester 5', idLabel: 'Adm. No', idValue: `${tenant?.shortName}/2026/0042`, bloodGroup: 'O+', guardianName: 'Rakesh Sharma', guardianPhone: '+91 98450 12345', address: `12, MG Road, ${tenant?.city}`, apaarId: tenant?.country === 'IN' ? '123456789012' : undefined },
  })
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {CARD_TEMPLATES.map((t) => (
        <Card key={t.id} className="p-4">
          <p className="font-semibold">{t.name} <span className="text-xs font-normal text-muted-foreground">· {t.orientation.toLowerCase()} · best for {t.bestFor}</span></p>
          <p className="mb-3 text-sm text-muted-foreground">{t.description}</p>
          <div className={cn('flex flex-wrap gap-3')}>
            <ScaledCard portrait={isPortrait(t.id)} width={isPortrait(t.id) ? 170 : 260}><IdCardFront card={sample(t.id)} inst={inst} /></ScaledCard>
            <ScaledCard portrait={isPortrait(t.id)} width={isPortrait(t.id) ? 170 : 260}><IdCardBack card={sample(t.id)} inst={inst} /></ScaledCard>
          </div>
        </Card>
      ))}
      <Card className="p-4 text-sm text-muted-foreground md:col-span-2">
        All templates use your institution’s brand colour (Settings → Branding) and print at the standard bank-card size (CR80, 85.6 × 54 mm). Fronts and backs print on separate sheets, mirrored for double-sided printers.
      </Card>
    </div>
  )
}
