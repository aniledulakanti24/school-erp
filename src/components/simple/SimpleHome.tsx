import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { LayoutGrid, Smartphone } from 'lucide-react'
import type { LearnerSummary } from '@/lib/apiTypes'
import { useMe } from '@/lib/session'
import { firstName } from '@/lib/utils'
import { HomeAside, HomeLayout, WelcomeBanner } from '@/components/HomeLayout'
import { useLearnerProgress } from '@/pages/dashboard/widgets'
import { useSimple } from '@/i18n/simple'
import { Button } from '@/components/ui'
import { ChildSwitcher, ProfileSwitcher, toSwitchKid } from '@/components/ChildSwitcher'
import { PracticeDialog } from '@/pages/growth/PracticeDialog'
import { ParentToday } from './ParentToday'
import { StudentPath } from './StudentPath'

/** Parents and school students start on the simple screen; the choice is remembered per person on this device. */
export function useSimpleHome() {
  const { user } = useMe()
  const key = `unifiedtree-erp-simple-home-${user.id}`
  const [on, set] = useState(() => { try { return localStorage.getItem(key) !== '0' } catch { return true } })
  const setOn = (v: boolean) => { set(v); try { localStorage.setItem(key, v ? '1' : '0') } catch { /* private mode */ } }
  return [on, setOn] as const
}

export function ViewToggle({ simple, onChange }: { simple: boolean; onChange: (v: boolean) => void }) {
  const { s } = useSimple()
  return <Button variant="outline" onClick={() => onChange(!simple)}>{simple ? <LayoutGrid /> : <Smartphone />}{simple ? s('detailedView') : s('simpleView')}</Button>
}

/** The full-site version of the simple screens, centred and phone-sized so it reads the same everywhere. */
export function SimpleHomePage({ kids, role, onDetailed }: { kids: LearnerSummary[]; role: 'GUARDIAN' | 'STUDENT'; onDetailed: () => void }) {
  const nav = useNavigate()
  const { s } = useSimple()
  const [id, setId] = useState(kids[0]?.learner.id ?? '')
  const kid = kids.find((k) => k.learner.id === id) ?? kids[0]
  const [practice, setPractice] = useState<{ courseId: string; topicId: string; topic: string } | null>(null)
  const lp = useLearnerProgress(kid?.learner.id)
  const { user } = useMe()
  if (!kid) return null
  return (
    <HomeLayout aside={<HomeAside name={`${kid.learner.firstName} ${kid.learner.lastName}`} role={kid.learner.sectionName} photo={kid.learner.photo} progressTitle={s('progress')} progress={lp.progress} switcher={<ProfileSwitcher kids={kids.map((k) => toSwitchKid(k.learner))} value={kid.learner.id} onChange={setId} />} />}>
    <WelcomeBanner kind={role === 'GUARDIAN' ? 'parent' : 'student'} title={role === 'GUARDIAN' ? s('hi', { name: firstName(user.name) }) : s('hi', { name: kid.learner.firstName })} message={role === 'GUARDIAN' ? `${kid.learner.firstName} · ${kid.learner.sectionName}` : s('classesToday', { n: kid.today.length })} />
    <div className="mx-auto max-w-2xl">
      <div className="mb-4 flex flex-col gap-3 md:flex-row md:items-center">
        <ChildSwitcher className="min-w-0 flex-1 xl:hidden" kids={kids.map((k) => toSwitchKid(k.learner))} value={kid.learner.id} onChange={setId} />
        <div className="flex justify-end md:ms-auto"><ViewToggle simple onChange={onDetailed} /></div>
      </div>
      {role === 'GUARDIAN'
        ? <ParentToday kid={kid} on={{ pay: () => nav('/fees'), homework: () => nav('/diary'), fees: () => nav('/fees'), bus: () => nav('/transport'), photos: () => nav('/moments'), progress: () => nav('/growth'), absence: () => nav('/app'), practise: setPractice, meeting: () => nav('/calendar') }} />
        : <StudentPath learnerId={kid.learner.id} firstName={kid.learner.firstName} onPractise={setPractice} greet={false} />}
      <p className="mt-6 text-center text-xs text-muted-foreground">{s('detailedView')}: <button onClick={onDetailed} className="font-medium text-brand underline">{s('seeMore')}</button></p>
      {practice && <PracticeDialog learnerId={kid.learner.id} {...practice} onClose={() => setPractice(null)} />}
    </div>
    </HomeLayout>
  )
}
