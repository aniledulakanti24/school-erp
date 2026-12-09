import { Navigate } from 'react-router-dom'
import { useSession } from '@/lib/session'
import { Skeleton } from '@/components/ui'
import FamilyApp from './app/FamilyApp'
import TeacherApp from './app/TeacherApp'

/**
 * Phone-first apps: one for teachers, one for parents and students.
 * Installed from the browser (PWA) they open full-screen like a native app; on a desktop they are shown inside a phone frame.
 */
export default function MobileAppPage() {
  const { me, loading } = useSession()
  if (loading) return <div className="p-6"><Skeleton className="h-96" /></div>
  if (!me) return <Navigate to="/login" replace />
  if (me.user.role === 'FACULTY') return <TeacherApp />
  if (me.user.role === 'STUDENT' || me.user.role === 'GUARDIAN') return <FamilyApp />
  return <Navigate to="/" replace />
}
