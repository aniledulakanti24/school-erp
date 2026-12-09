import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Camera, Heart, ImagePlus, ShieldCheck, Trash2 } from 'lucide-react'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/queries'
import { useFormat, useMe } from '@/lib/session'
import { cn } from '@/lib/utils'
import type { Moment, PhotoConsent } from '@/types'
import { Badge, Button, Card, Dialog, EmptyState, Field, Input, PageHeader, Select, Skeleton, Tabs, useToast } from '@/components/ui'
import { LearnerFace } from '@/components/ChildSwitcher'

type Item = Moment & { section: string; tagged: { id: string; name: string }[]; hearted: boolean; heartCount: number; highlight?: boolean }
type StaffView = { sections: { id: string; name: string }[]; sectionId: string; feed: Item[]; roster: { id: string; name: string; consent: PhotoConsent }[] }
type FamilyView = { feed: Item[]; kids: { id: string; name: string; consent: PhotoConsent }[] }
const CONSENT: Record<PhotoConsent, { label: string; hint: string; tone: 'success' | 'info' | 'danger' }> = {
  SHARE: { label: 'Share', hint: 'Class parents, plus school event highlights for all parents', tone: 'success' },
  CLASS_ONLY: { label: 'Class only', hint: 'Only parents of my child’s class can see photos with my child', tone: 'info' },
  NONE: { label: 'No photos', hint: 'My child is never tagged or shown in shared photos', tone: 'danger' },
}

/** Class moments and children's portfolios. Every tag respects the family's photo consent. */
export default function MomentsPage() {
  const { user } = useMe()
  const family = user.role === 'GUARDIAN' || user.role === 'STUDENT'
  const [sectionId, setSection] = useState<string>()
  const q = useQuery({ queryKey: ['moments', sectionId], queryFn: () => api.get<StaffView & FamilyView>(`/moments${sectionId ? `?sectionId=${sectionId}` : ''}`) })
  const [posting, setPosting] = useState(false)
  const [tab, setTab] = useState<'all' | 'mine' | 'portfolio'>('all')
  const [open, setOpen] = useState<Item | null>(null)
  if (!q.data) return <Skeleton className="h-96" />
  const v = q.data
  const kidIds = new Set((v.kids ?? []).map((k) => k.id))
  const feed = v.feed.filter((m) => tab === 'all' || (tab === 'mine' ? m.learnerIds.some((id) => kidIds.has(id)) : m.portfolio && (!family || m.learnerIds.some((id) => kidIds.has(id)))))
  return (
    <>
      <PageHeader title={family ? 'Photos & portfolio' : 'Class moments'} crumbs={[{ label: 'Early years' }, { label: 'Moments' }]} description={family ? 'Moments from your child’s class and their portfolio of work' : 'Share class moments and build each child’s portfolio — consent is checked on every tag'}
        actions={!family && <Button onClick={() => setPosting(true)}><ImagePlus />Post</Button>} />
      {family ? <ConsentCard kids={v.kids} /> : (
        <div className="mb-4 flex flex-wrap items-end gap-3">
          <Field label="Class">{(id) => <Select id={id} value={v.sectionId} onChange={(e) => setSection(e.target.value)}>{v.sections.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>}</Field>
          <p className="text-sm text-muted-foreground">{v.roster.filter((r) => r.consent === 'NONE').length ? <><ShieldCheck className="mr-1 inline size-4 text-danger" />No photos for: <b>{v.roster.filter((r) => r.consent === 'NONE').map((r) => r.name).join(', ')}</b></> : 'Every family in this class allows photos.'}</p>
        </div>
      )}
      <Tabs className="mb-4" value={tab} onChange={setTab} items={[{ value: 'all', label: 'All' }, ...(family ? [{ value: 'mine' as const, label: 'With my child' }] : []), { value: 'portfolio', label: 'Portfolio' }]} />
      {!feed.length ? <EmptyState icon={<Camera />} title="Nothing here yet" /> : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{feed.map((m) => (
          <Card key={m.id} className="overflow-hidden">
            <button className="block w-full" onClick={() => setOpen(m)} aria-label={`Open ${m.caption}`}><img src={m.image} alt={m.caption} className="aspect-[7/4] w-full object-cover" loading="lazy" /></button>
            <div className="p-3">
              <div className="flex items-start gap-2"><p className="flex-1 font-medium">{m.caption}</p>{m.portfolio && <Badge variant="info">portfolio</Badge>}{m.highlight && <Badge variant="outline">school highlight</Badge>}</div>
              <p className="text-xs text-muted-foreground">{m.section} · {m.by}</p>
              <MomentActions m={m} family={family} />
            </div>
          </Card>))}
        </div>
      )}
      {open && <Dialog open wide onClose={() => setOpen(null)} title={open.caption} description={`${open.section} · ${open.by}`}>
        <img src={open.image} alt={open.caption} className="w-full rounded-lg" />
        {open.tagged.length > 0 && <p className="mt-2 text-sm">With {open.tagged.map((t) => t.name.split(' ')[0]).join(', ')}</p>}
      </Dialog>}
      {posting && <PostDialog v={v} onClose={() => setPosting(false)} />}
    </>
  )
}

function MomentActions({ m, family }: { m: Item; family: boolean }) {
  const f = useFormat()
  const qc = useQueryClient()
  const toast = useToast()
  const heart = useMutation({ mutationFn: () => api.post(`/moments/${m.id}/heart`, {}), onSuccess: () => qc.invalidateQueries({ queryKey: ['moments'] }) })
  const del = useMutation({ mutationFn: () => api.del(`/moments/${m.id}`), onSuccess: () => { toast('Removed'); void qc.invalidateQueries({ queryKey: ['moments'] }) }, onError: (e) => toast(errorMessage(e), 'error') })
  return (
    <div className="mt-2 flex items-center gap-2 text-xs text-muted-foreground">
      <span className="flex-1">{f.date(m.date, { day: 'numeric', month: 'short' })}{m.tagged.length > 0 && ` · ${m.tagged.length} child${m.tagged.length > 1 ? 'ren' : ''}`}</span>
      {family ? <button onClick={() => heart.mutate()} aria-pressed={m.hearted} aria-label="Like" className="flex items-center gap-1"><Heart className={cn('size-4', m.hearted && 'fill-rose-500 text-rose-500')} />{m.heartCount || ''}</button>
        : <><span className="flex items-center gap-1"><Heart className="size-3.5" />{m.heartCount}</span><button aria-label="Remove post" onClick={() => { if (confirm('Remove this post for everyone?')) del.mutate() }} className="rounded p-1 hover:bg-muted"><Trash2 className="size-3.5" /></button></>}
    </div>
  )
}

function ConsentCard({ kids }: { kids: FamilyView['kids'] }) {
  const qc = useQueryClient()
  const toast = useToast()
  const save = useMutation({ mutationFn: (b: { learnerId: string; level: PhotoConsent }) => api.put<{ untagged: number }>('/consent/photo', b), onSuccess: (r) => { toast(r.untagged ? `Saved. Your child was removed from ${r.untagged} existing post(s)` : 'Photo consent saved'); void qc.invalidateQueries({ queryKey: ['moments'] }) }, onError: (e) => toast(errorMessage(e), 'error') })
  return (
    <Card className="mb-4 p-4">
      <p className="flex items-center gap-2 font-semibold"><ShieldCheck className="size-4 text-brand" />Photo consent</p>
      <p className="text-xs text-muted-foreground">You decide who can see photos of your child. You can change this at any time.</p>
      <div className="mt-3 grid gap-3 md:grid-cols-2">{kids.map((k) => (
        <div key={k.id} className="flex items-start gap-3 rounded-2xl bg-muted/50 p-3">
          <LearnerFace name={k.name} className="size-11" />
          <div className="min-w-0 flex-1">
            <p className="mb-2 text-sm font-semibold">{k.name}</p>
            <Tabs value={k.consent} onChange={(c) => save.mutate({ learnerId: k.id, level: c })} items={(Object.keys(CONSENT) as PhotoConsent[]).map((c) => ({ value: c, label: CONSENT[c].label }))} />
            <p className="mt-1.5 text-xs text-muted-foreground">{CONSENT[k.consent].hint}</p>
          </div>
        </div>))}
      </div>
    </Card>
  )
}

/** Resize in the browser so phone photos upload quickly (max 1280 px, JPEG). */
async function shrink(file: File) {
  const img = await createImageBitmap(file)
  const s = Math.min(1, 1280 / Math.max(img.width, img.height))
  const c = document.createElement('canvas'); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s)
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
  return c.toDataURL('image/jpeg', 0.8)
}

function PostDialog({ v, onClose }: { v: StaffView; onClose: () => void }) {
  const qc = useQueryClient()
  const toast = useToast()
  const [b, setB] = useState({ caption: '', kind: 'PHOTO' as Moment['kind'], image: '', learnerIds: [] as string[], portfolio: false })
  const save = useMutation({ mutationFn: () => api.post('/moments', { ...b, sectionId: v.sectionId }), onSuccess: () => { toast('Posted to class parents'); void qc.invalidateQueries({ queryKey: ['moments'] }); onClose() }, onError: (e) => toast(errorMessage(e), 'error') })
  const toggle = (id: string) => setB({ ...b, learnerIds: b.learnerIds.includes(id) ? b.learnerIds.filter((x) => x !== id) : [...b.learnerIds, id] })
  return (
    <Dialog open wide onClose={onClose} title="Post a moment" description="Only children whose families allow photos can be tagged."
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button loading={save.isPending} onClick={() => save.mutate()}>Post</Button></>}>
      <div className="grid gap-3 sm:grid-cols-[1fr_10rem]">
        <Field label="Caption">{(id) => <Input id={id} value={b.caption} placeholder="e.g. Making rangoli for Diwali" onChange={(e) => setB({ ...b, caption: e.target.value })} />}</Field>
        <Field label="Type">{(id) => <Select id={id} value={b.kind} onChange={(e) => setB({ ...b, kind: e.target.value as Moment['kind'] })}><option value="PHOTO">Class photo</option><option value="ARTWORK">Artwork / work sample</option><option value="EVENT">School event</option></Select>}</Field>
      </div>
      <Field className="mt-3" label="Photo (optional — an illustration is used if you skip it)">{(id) => <Input id={id} type="file" accept="image/*" capture="environment" onChange={async (e) => { const file = e.target.files?.[0]; if (file) setB({ ...b, image: await shrink(file) }) }} />}</Field>
      {b.image && <img src={b.image} alt="" className="mt-2 max-h-48 rounded-lg" />}
      <p className="mb-1 mt-3 text-sm font-medium">Children in this {b.portfolio ? 'portfolio item (choose one)' : 'photo'}</p>
      <div className="flex flex-wrap gap-1.5">{v.roster.map((r) => (
        <button key={r.id} disabled={r.consent === 'NONE'} onClick={() => toggle(r.id)} title={r.consent === 'NONE' ? 'Family has not given photo consent' : CONSENT[r.consent].hint}
          className={cn('rounded-full border px-2.5 py-1 text-sm disabled:cursor-not-allowed disabled:line-through disabled:opacity-50', b.learnerIds.includes(r.id) ? 'border-brand bg-brand-soft' : 'hover:bg-muted')}>{r.name.split(' ')[0]}{r.consent === 'CLASS_ONLY' && ' ·'}</button>))}
      </div>
      <p className="mt-1 text-xs text-muted-foreground">Struck-through names have no photo consent. “·” means class parents only.</p>
      <label className="mt-3 flex items-center gap-2 text-sm"><input type="checkbox" checked={b.portfolio} onChange={(e) => setB({ ...b, portfolio: e.target.checked })} />Add to the child’s portfolio (one child)</label>
    </Dialog>
  )
}
