import { useTranslation } from 'react-i18next'
import { Star } from 'lucide-react'
import type { LearnerSummary, StudentDashboard } from '@/lib/apiTypes'
import { useMe } from '@/lib/session'
import { cn } from '@/lib/utils'
import { LearnerLms } from './LmsWidgets'
import { StudentHome } from './StudentHome'
import { KidsSnapshot } from './StudentSnapshot'

const KID_COLORS = ['bg-sky-400', 'bg-amber-400', 'bg-emerald-400', 'bg-pink-400', 'bg-violet-400', 'bg-orange-400', 'bg-teal-400']
const SUBJECT_EMOJI: [RegExp, string][] = [
  [/math|number/i, '🔢'], [/english|story/i, '📖'], [/hindi|sanskrit/i, '🪔'], [/evs|science|world/i, '🌱'],
  [/computer/i, '💻'], [/art|music|play/i, '🎨'], [/physical/i, '⚽'],
]
const emojiFor = (name: string) => SUBJECT_EMOJI.find(([re]) => re.test(name))?.[1] ?? '📚'

/** Child-friendly view (under 11): big tiles, emoji, stars instead of percentages. */
function KidsView({ d }: { d: LearnerSummary }) {
  const { t } = useTranslation()
  const { tenant } = useMe()
  const stars = d.attendance.recent.filter((r) => r.status !== 'A').length
  return (
    <div className="kids-font space-y-6">
      <div className="rounded-3xl bg-gradient-to-br from-brand to-sky-500 p-6 text-white shadow-lg sm:p-8">
        <p className="text-4xl font-bold sm:text-5xl">{t('kids.hello', { name: d.learner.firstName })} 👋</p>
        <p className="mt-2 text-lg opacity-90">{d.learner.sectionName} · {tenant?.name}</p>
      </div>

      <KidsSnapshot learnerId={d.learner.id} />

      <section>
        <h2 className="mb-3 text-2xl font-bold">{t('kids.myDay')} ☀️</h2>
        {d.today.length === 0 ? (
          <p className="text-lg text-muted-foreground">🎉 {t('dash.noClasses')}</p>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {d.today.map((c, i) => (
              <div key={c.id} className={cn('rounded-2xl p-4 text-white shadow', KID_COLORS[i % KID_COLORS.length])}>
                <p className="text-4xl">{emojiFor(c.courseName)}</p>
                <p className="mt-2 text-lg font-bold leading-tight">{c.courseName}</p>
                <p className="text-sm opacity-90">#{c.period}</p>
              </div>
            ))}
          </div>
        )}
      </section>

      <LearnerLms kid />

      <section className="rounded-3xl border-2 border-dashed border-amber-300 bg-amber-50 p-6 dark:bg-amber-950/30">
        <h2 className="text-2xl font-bold">{t('kids.myAttendance')} ⭐</h2>
        <div className="mt-3 flex flex-wrap gap-1">
          {d.attendance.recent.map((r) => (
            <Star key={r.date} className={cn('size-7', r.status !== 'A' ? 'fill-amber-400 text-amber-400' : 'text-muted-foreground/40')} />
          ))}
        </div>
        <p className="mt-3 text-lg">{stars} ⭐ — {t('kids.great')}</p>
      </section>
    </div>
  )
}

export default function StudentDashboardView({ d }: { d: StudentDashboard }) {
  return d.age < 11 ? <KidsView d={d} /> : <StudentHome d={d} />
}
