import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Camera, CameraOff, Eraser, Hand, Mic, MicOff, PhoneOff, Send, Users } from 'lucide-react'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/queries'
import { useFormat, useMe } from '@/lib/session'
import { cn } from '@/lib/utils'
import type { LiveAttendance, LiveChat, LiveSession, Role } from '@/types'
import { Avatar, Badge, Button, Card, EmptyState, Input, Skeleton, useToast } from '@/components/ui'

type View = { session: LiveSession & { course?: string; section?: string; teacher?: string }; access: string; attendance: LiveAttendance[]; chat: LiveChat[]; expected: number }
type Stroke = { color: string; pts: [number, number][] }
type Msg = { t: 'hello' | 'bye'; id: string; name: string; role: Role } | { t: 'hand'; id: string; up: boolean } | { t: 'stroke'; s: Stroke } | { t: 'clear' } | { t: 'chat' } | { t: 'sync'; strokes: Stroke[] }

/**
 * Virtual classroom. In this browser-only build, presence, raised hands and the whiteboard are shared between tabs with
 * BroadcastChannel and the camera preview stays on this device; attendance and chat are saved through the API.
 * A production deployment adds a WebRTC media server (SFU) for audio and video between participants.
 */
export default function LiveClassPage() {
  const { id = '' } = useParams()
  const { user } = useMe()
  const f = useFormat()
  const nav = useNavigate()
  const qc = useQueryClient()
  const toast = useToast()
  const q = useQuery({ queryKey: ['live', id], queryFn: () => api.get<View>(`/live/${id}`), refetchInterval: (q) => (q.state.error ? false : 5000), retry: false })
  const [peers, setPeers] = useState<Record<string, { name: string; role: Role; hand: boolean }>>({})
  const [hand, setHand] = useState(false)
  const [strokes, setStrokes] = useState<Stroke[]>([])
  const [color, setColor] = useState('#2563eb')
  const [cam, setCam] = useState<MediaStream | null>(null)
  const [mic, setMic] = useState(false)
  const [text, setText] = useState('')
  const [panel, setPanel] = useState<'chat' | 'people'>('chat')
  const ch = useRef<BroadcastChannel | null>(null)
  const video = useRef<HTMLVideoElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const drawing = useRef<Stroke | null>(null)
  const strokesRef = useRef(strokes)
  strokesRef.current = strokes
  const teacher = q.data?.access === 'TEACHER'
  const guardian = q.data?.access === 'GUARDIAN'

  // join / leave + presence channel
  useEffect(() => {
    if (!q.data || guardian) return
    void api.post(`/live/${id}/join`, {}).then(() => qc.invalidateQueries({ queryKey: ['live', id] }))
    const c = new BroadcastChannel(`unifiedtree-live-${id}`)
    ch.current = c
    const me = { id: user.id, name: user.name, role: user.role }
    c.onmessage = (e: MessageEvent<Msg>) => {
      const m = e.data
      if (m.t === 'hello') { setPeers((p) => ({ ...p, [m.id]: { name: m.name, role: m.role, hand: p[m.id]?.hand ?? false } })); if (m.id !== user.id) c.postMessage({ t: 'hello', ...me } satisfies Msg); if (strokesRef.current.length) c.postMessage({ t: 'sync', strokes: strokesRef.current } satisfies Msg) }
      if (m.t === 'bye') setPeers((p) => { const n = { ...p }; delete n[m.id]; return n })
      if (m.t === 'hand') setPeers((p) => (p[m.id] ? { ...p, [m.id]: { ...p[m.id], hand: m.up } } : p))
      if (m.t === 'stroke') setStrokes((s) => [...s, m.s])
      if (m.t === 'sync') setStrokes((s) => (s.length ? s : m.strokes))
      if (m.t === 'clear') setStrokes([])
      if (m.t === 'chat') void qc.invalidateQueries({ queryKey: ['live', id] })
    }
    c.postMessage({ t: 'hello', ...me } satisfies Msg)
    const leave = () => { c.postMessage({ t: 'bye', id: user.id, name: user.name, role: user.role } satisfies Msg); void api.post(`/live/${id}/leave`, {}) }
    window.addEventListener('pagehide', leave)
    return () => { window.removeEventListener('pagehide', leave); leave(); c.close(); ch.current = null }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, !!q.data, guardian])

  // camera stays on this device
  useEffect(() => { if (video.current) video.current.srcObject = cam }, [cam])
  useEffect(() => () => cam?.getTracks().forEach((t) => t.stop()), [cam])
  const toggleCam = async () => {
    if (cam) { cam.getTracks().forEach((t) => t.stop()); setCam(null); return }
    try { setCam(await navigator.mediaDevices.getUserMedia({ video: true, audio: false })) } catch { toast('Camera not available or permission denied', 'error') }
  }

  // whiteboard rendering
  useEffect(() => {
    const cv = canvas.current; if (!cv) return
    const ctx = cv.getContext('2d')!
    ctx.clearRect(0, 0, cv.width, cv.height)
    ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.lineJoin = 'round'
    strokes.forEach((s) => { ctx.strokeStyle = s.color; ctx.beginPath(); s.pts.forEach(([x, y], i) => (i ? ctx.lineTo(x * cv.width, y * cv.height) : ctx.moveTo(x * cv.width, y * cv.height))); ctx.stroke() })
  }, [strokes])
  const pt = (e: React.PointerEvent<HTMLCanvasElement>): [number, number] => { const r = e.currentTarget.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height] }
  const down = (e: React.PointerEvent<HTMLCanvasElement>) => { if (!teacher) return; e.currentTarget.setPointerCapture(e.pointerId); drawing.current = { color, pts: [pt(e)] } }
  const move = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current) return
    drawing.current.pts.push(pt(e))
    const cv = canvas.current!; const ctx = cv.getContext('2d')!; const p = drawing.current.pts
    ctx.strokeStyle = color; ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(p[p.length - 2][0] * cv.width, p[p.length - 2][1] * cv.height); ctx.lineTo(p[p.length - 1][0] * cv.width, p[p.length - 1][1] * cv.height); ctx.stroke()
  }
  const up = () => { const s = drawing.current; drawing.current = null; if (s && s.pts.length > 1) { setStrokes((x) => [...x, s]); ch.current?.postMessage({ t: 'stroke', s } satisfies Msg) } }

  const send = useMutation({ mutationFn: () => api.post(`/live/${id}/chat`, { text }), onSuccess: () => { setText(''); ch.current?.postMessage({ t: 'chat' } satisfies Msg); void qc.invalidateQueries({ queryKey: ['live', id] }) }, onError: (e) => toast(errorMessage(e), 'error') })
  const raise = () => { const v = !hand; setHand(v); setPeers((p) => ({ ...p, [user.id]: { name: user.name, role: user.role, hand: v } })); ch.current?.postMessage({ t: 'hand', id: user.id, up: v } satisfies Msg) }

  if (q.isError) return <EmptyState title="Live class not available" description={errorMessage(q.error)} action={<Button onClick={() => nav(-1)}>Go back</Button>} />
  if (!q.data) return <Skeleton className="h-[70vh]" />
  const { session: s } = q.data
  const present = q.data.attendance.filter((a) => !a.leftAt)
  const hands = Object.entries(peers).filter(([, p]) => p.hand)
  const nowMs = Date.now()
  const onAir = nowMs >= Date.parse(s.startsAt) - 10 * 60000 && nowMs <= Date.parse(s.startsAt) + s.minutes * 60000

  if (guardian) return (
    <Card className="p-6">
      <p className="text-lg font-semibold">{s.title}</p>
      <p className="text-sm text-muted-foreground">{s.course} · {s.section} · {f.date(s.startsAt, { dateStyle: 'medium', timeStyle: 'short' })}</p>
      <p className="mt-4 text-sm">Your child {q.data.attendance.some((a) => a.role === 'STUDENT') ? <Badge variant="success">joined this class</Badge> : <Badge variant="outline">has not joined</Badge>}</p>
      <Button className="mt-4" variant="outline" onClick={() => nav(-1)}><ArrowLeft />Back</Button>
    </Card>
  )

  return (
    <div className="flex h-[calc(100dvh-7rem)] min-h-[32rem] flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button size="icon" variant="ghost" aria-label="Back" onClick={() => nav(-1)}><ArrowLeft /></Button>
        <div className="min-w-0 flex-1"><p className="truncate font-semibold">{s.title}</p><p className="truncate text-xs text-muted-foreground">{s.course} · {s.section} · {s.teacher}</p></div>
        {onAir ? <Badge variant="danger" className="gap-1"><span className="size-2 animate-pulse rounded-full bg-white" />LIVE</Badge> : <Badge variant="outline">{Date.parse(s.startsAt) > nowMs ? `Starts ${f.date(s.startsAt, { weekday: 'short', hour: 'numeric', minute: '2-digit' })}` : 'Ended'}</Badge>}
        <Badge variant="outline"><Users className="mr-1 size-3" />{present.length}/{q.data.expected + 1}</Badge>
      </div>
      <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-[1fr_18rem]">
        <div className="flex min-h-0 flex-col gap-3">
          <Card className="relative min-h-0 flex-1 overflow-hidden bg-white">
            <canvas ref={canvas} width={1280} height={720} className={cn('size-full touch-none', teacher && 'cursor-crosshair')} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerLeave={up} aria-label="Whiteboard" />
            {!strokes.length && <p className="pointer-events-none absolute inset-0 flex items-center justify-center text-sm text-neutral-400">{teacher ? 'Draw on the whiteboard — everyone sees it' : 'The teacher’s whiteboard appears here'}</p>}
            {teacher && (
              <div className="absolute left-2 top-2 flex gap-1 rounded-lg border bg-white/90 p-1 shadow-sm">
                {['#2563eb', '#dc2626', '#16a34a', '#111827'].map((c) => <button key={c} aria-label={`Pen ${c}`} onClick={() => setColor(c)} className={cn('size-6 rounded-full border-2', color === c ? 'border-neutral-900' : 'border-transparent')} style={{ background: c }} />)}
                <button aria-label="Clear board" className="ml-1 rounded px-1 text-neutral-700 hover:bg-neutral-100" onClick={() => { setStrokes([]); ch.current?.postMessage({ t: 'clear' } satisfies Msg) }}><Eraser className="size-4" /></button>
              </div>
            )}
            <div className="absolute bottom-2 right-2 aspect-video w-32 overflow-hidden rounded-lg border-2 border-white bg-neutral-800 shadow sm:w-44">
              {cam ? <video ref={video} autoPlay muted playsInline className="size-full -scale-x-100 object-cover" /> : <div className="flex size-full items-center justify-center"><Avatar name={user.name} /></div>}
            </div>
          </Card>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <Button variant={mic ? 'default' : 'outline'} onClick={() => setMic(!mic)} aria-pressed={mic}>{mic ? <Mic /> : <MicOff />}<span className="hidden sm:inline">{mic ? 'Mute' : 'Unmute'}</span></Button>
            <Button variant={cam ? 'default' : 'outline'} onClick={() => void toggleCam()} aria-pressed={!!cam}>{cam ? <Camera /> : <CameraOff />}<span className="hidden sm:inline">Camera</span></Button>
            {!teacher && <Button variant={hand ? 'soft' : 'outline'} onClick={raise} aria-pressed={hand}><Hand />{hand ? 'Lower hand' : 'Raise hand'}</Button>}
            <Button variant="destructive" onClick={() => nav(-1)}><PhoneOff />Leave</Button>
          </div>
          <p className="text-center text-[11px] text-muted-foreground">Demo: board, hands and presence sync between browser tabs; your camera is shown only to you. Production adds a WebRTC media server for audio/video.</p>
        </div>
        <Card className="flex min-h-72 flex-col overflow-hidden">
          <div className="flex border-b text-sm">
            {(['chat', 'people'] as const).map((p) => <button key={p} onClick={() => setPanel(p)} className={cn('flex-1 py-2 font-medium', panel === p ? 'border-b-2 border-brand text-brand' : 'text-muted-foreground')}>{p === 'chat' ? 'Chat' : `People (${present.length})`}{p === 'people' && hands.length > 0 && <Badge variant="warning" className="ml-1">✋ {hands.length}</Badge>}</button>)}
          </div>
          {panel === 'chat' ? (<>
            <ul className="min-h-0 flex-1 space-y-2 overflow-y-auto p-3 text-sm" aria-live="polite">
              {q.data.chat.map((m) => <li key={m.id}><span className={cn('font-medium', m.role === 'FACULTY' && 'text-brand')}>{m.name}</span> <span className="text-[10px] text-muted-foreground">{f.date(m.at, { timeStyle: 'short' })}</span><p className="break-words">{m.text}</p></li>)}
              {!q.data.chat.length && <li className="text-muted-foreground">No messages yet.</li>}
            </ul>
            <form className="flex gap-2 border-t p-2" onSubmit={(e) => { e.preventDefault(); if (text.trim()) send.mutate() }}>
              <Input aria-label="Message" value={text} maxLength={500} placeholder="Message everyone" onChange={(e) => setText(e.target.value)} />
              <Button size="icon" aria-label="Send" loading={send.isPending}><Send /></Button>
            </form>
          </>) : (
            <ul className="min-h-0 flex-1 space-y-1 overflow-y-auto p-3 text-sm">
              {hands.map(([pid, p]) => <li key={`h${pid}`} className="flex items-center gap-2 rounded bg-warning/10 px-2 py-1"><Hand className="size-4 text-warning" />{p.name}</li>)}
              {present.map((a) => <li key={a.userId} className="flex items-center gap-2 py-1"><Avatar name={a.name} className="size-7 text-xs" /><span className="flex-1 truncate">{a.name}</span><span className="text-[10px] text-muted-foreground">{a.role === 'FACULTY' ? 'host' : `joined ${f.date(a.joinedAt, { timeStyle: 'short' })}`}</span></li>)}
              {teacher && <li className="pt-2 text-xs text-muted-foreground">Attendance is recorded from join and leave times.</li>}
            </ul>
          )}
        </Card>
      </div>
    </div>
  )
}
