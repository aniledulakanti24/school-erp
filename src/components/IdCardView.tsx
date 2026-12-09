// ID card renderer. Sized in millimetres at the ISO/IEC 7810 ID-1 (CR80) size: 85.6 × 54 mm,
// so the same component previews on screen and prints at true size.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import QRCode from 'qrcode'
import JsBarcode from 'jsbarcode'
import { CARD_TEMPLATES } from '@/lib/idcards'
import { appHostPath, appUrl, cn, initials } from '@/lib/utils'
import type { CardTemplateId } from '@/types'

export interface CardData {
  cardNo: string
  templateId: CardTemplateId
  validUntil: string
  status: string
  credentialId?: string
  holderType: 'LEARNER' | 'STAFF'
  holder: {
    name: string; role: string; line1: string; line2: string; idLabel: string; idValue: string; photo?: string
    bloodGroup?: string; guardianName?: string; guardianPhone?: string; address?: string; apaarId?: string; abcId?: string
  }
}
export interface Institution { name: string; shortName: string; city: string; brandColor: string; country: string }

const W = 85.6
const H = 54

function Qr({ value, size }: { value: string; size: number }) {
  const [src, setSrc] = useState('')
  useEffect(() => {
    QRCode.toDataURL(value, { margin: 0, width: 240, errorCorrectionLevel: 'M' }).then(setSrc).catch(() => setSrc(''))
  }, [value])
  return src ? <img src={src} alt="QR code — scan to verify" style={{ width: `${size}mm`, height: `${size}mm` }} className="bg-white" /> : <div style={{ width: `${size}mm`, height: `${size}mm` }} />
}

function Barcode({ value, width, height }: { value: string; width: number; height: number }) {
  const ref = useRef<SVGSVGElement>(null)
  useEffect(() => {
    if (!ref.current || !value) return
    try {
      JsBarcode(ref.current, value, { format: 'CODE128', displayValue: false, margin: 0, height: 40, width: 1.4, background: 'transparent' })
      ref.current.setAttribute('preserveAspectRatio', 'none')
    } catch {
      /* unsupported characters: leave blank */
    }
  }, [value])
  return <svg ref={ref} aria-label={`Barcode ${value}`} style={{ width: `${width}mm`, height: `${height}mm` }} />
}

function Photo({ src, name, w, h, round, brand }: { src?: string; name: string; w: number; h: number; round?: boolean; brand: string }) {
  return src ? (
    <img src={src} alt="" className={cn('object-cover', round ? 'rounded-full' : 'rounded-[1mm]')} style={{ width: `${w}mm`, height: `${h}mm`, border: `0.5mm solid ${brand}` }} />
  ) : (
    <div className={cn('flex items-center justify-center font-bold text-white', round ? 'rounded-full' : 'rounded-[1mm]')} style={{ width: `${w}mm`, height: `${h}mm`, background: brand, fontSize: `${Math.min(w, h) * 0.38}mm` }} aria-label={`No photo — ${name}`}>
      {initials(name)}
    </div>
  )
}

const fmtDate = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })

export function IdCardFront({ card, inst }: { card: CardData; inst: Institution }) {
  const tpl = CARD_TEMPLATES.find((t) => t.id === card.templateId) ?? CARD_TEMPLATES[0]
  const portrait = tpl.orientation === 'PORTRAIT'
  const brand = inst.brandColor
  const h = card.holder
  const qrValue = card.credentialId ? appUrl(`/verify/${card.credentialId}`) : card.cardNo
  const roleLabel = card.holderType === 'STAFF' ? 'STAFF' : 'STUDENT'
  const box = { width: `${portrait ? H : W}mm`, height: `${portrait ? W : H}mm` }
  const inactive = card.status !== 'ACTIVE' && (
    <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
      <span className="-rotate-20 rounded border-2 border-red-600 px-2 text-[9pt] font-black uppercase tracking-widest text-red-600 opacity-80">{card.status}</span>
    </div>
  )
  const base = 'relative overflow-hidden bg-white text-slate-900 shadow-md print:shadow-none'
  const frame = { ...box, borderRadius: '3mm', fontFamily: 'Inter, "Noto Sans", system-ui, sans-serif' }

  if (card.templateId === 'MODERN') {
    return (
      <div className={base} style={frame}>
        <div className="absolute inset-x-0 top-0" style={{ height: '38mm', background: `linear-gradient(135deg, ${brand}, color-mix(in oklab, ${brand} 55%, #000))`, clipPath: 'polygon(0 0,100% 0,100% 78%,0 100%)' }} />
        <div className="relative flex flex-col items-center px-[3mm] pt-[3mm] text-center">
          <p className="text-[6.5pt] font-bold uppercase tracking-wide text-white">{inst.name}</p>
          <p className="text-[5pt] text-white/80">{inst.city} · {roleLabel}</p>
          <div className="mt-[3mm]"><Photo src={h.photo} name={h.name} w={24} h={24} round brand="#fff" /></div>
          <p className="mt-[2mm] text-[9pt] font-extrabold leading-tight">{h.name}</p>
          <p className="text-[6pt] font-medium" style={{ color: brand }}>{h.role}</p>
          <p className="text-[5.5pt] text-slate-600">{h.line1}{h.line2 ? ` · ${h.line2}` : ''}</p>
          <p className="mt-[1mm] text-[5.5pt]"><b>{h.idLabel}</b> {h.idValue}</p>
        </div>
        <div className="absolute inset-x-[3mm] bottom-[3mm] flex items-end justify-between gap-[2mm]">
          <div>
            <Barcode value={h.idValue} width={28} height={6} />
            <p className="text-[4.5pt] text-slate-500">{card.cardNo} · valid to {fmtDate(card.validUntil)}</p>
          </div>
          <Qr value={qrValue} size={13} />
        </div>
        {inactive}
      </div>
    )
  }

  if (card.templateId === 'KIDS') {
    return (
      <div className={base} style={{ ...frame, background: '#fffbea' }}>
        <div className="absolute inset-x-0 top-0 h-[16mm] rounded-b-[6mm]" style={{ background: brand }} />
        <div className="relative flex flex-col items-center px-[3mm] pt-[2.5mm] text-center">
          <p className="text-[7pt] font-extrabold text-white">{inst.name}</p>
          <div className="mt-[2mm] rounded-[4mm] bg-white p-[0.8mm] shadow"><Photo src={h.photo} name={h.name} w={27} h={30} brand={brand} /></div>
          <p className="mt-[2mm] text-[11pt] font-black leading-tight">{h.name.split(' ')[0]}</p>
          <p className="text-[7pt] font-semibold">{h.name.split(' ').slice(1).join(' ')}</p>
          <span className="mt-[1mm] rounded-full px-[2.5mm] py-[0.5mm] text-[6.5pt] font-bold text-white" style={{ background: '#f59e0b' }}>{h.line2 || h.line1}</span>
        </div>
        <div className="absolute inset-x-[3mm] bottom-[2.5mm] flex items-end justify-between">
          <div><Barcode value={h.idValue} width={26} height={5.5} /><p className="text-[4.5pt] text-slate-600">{h.idValue}</p></div>
          <Qr value={qrValue} size={12} />
        </div>
        {inactive}
      </div>
    )
  }

  if (card.templateId === 'MINIMAL') {
    return (
      <div className={base} style={frame}>
        <div className="absolute inset-y-0 left-0 w-[2mm]" style={{ background: brand }} />
        <div className="flex h-full gap-[3mm] py-[3.5mm] pr-[3mm] pl-[5mm]">
          <div className="flex flex-col gap-[1.5mm]">
            <Photo src={h.photo} name={h.name} w={21} h={26} brand={brand} />
            <Qr value={qrValue} size={13} />
          </div>
          <div className="flex min-w-0 flex-1 flex-col">
            <p className="text-[6pt] font-bold uppercase tracking-wide" style={{ color: brand }}>{inst.name}</p>
            <p className="text-[4.5pt] text-slate-500">{inst.city} · {roleLabel} IDENTITY CARD</p>
            <p className="mt-[2.5mm] text-[10pt] font-bold leading-tight">{h.name}</p>
            <p className="text-[6pt] text-slate-700">{h.role}</p>
            <p className="text-[5.5pt] text-slate-500">{h.line1}{h.line2 ? ` · ${h.line2}` : ''}</p>
            <div className="mt-auto">
              <p className="text-[5.5pt]"><b>{h.idLabel}</b> {h.idValue}</p>
              <Barcode value={h.idValue} width={44} height={6} />
              <p className="text-[4.5pt] text-slate-500">{card.cardNo} · valid to {fmtDate(card.validUntil)}</p>
            </div>
          </div>
        </div>
        {inactive}
      </div>
    )
  }

  if (card.templateId === 'CAMPUS') {
    return (
      <div className={base} style={frame}>
        <div className="absolute inset-y-0 left-0 flex w-[11mm] flex-col items-center justify-between py-[3mm] text-white" style={{ background: brand }}>
          <span className="flex size-[7mm] items-center justify-center rounded-[1.5mm] bg-white text-[5.5pt] font-black" style={{ color: brand }}>{inst.shortName.slice(0, 3)}</span>
          <span className="text-[6pt] font-bold tracking-[0.3em]" style={{ writingMode: 'vertical-rl', transform: 'rotate(180deg)' }}>{roleLabel}</span>
        </div>
        <div className="ml-[11mm] flex h-full gap-[2.5mm] p-[3mm]">
          <Photo src={h.photo} name={h.name} w={20} h={25} brand={brand} />
          <div className="flex min-w-0 flex-1 flex-col">
            <p className="truncate text-[6pt] font-bold" style={{ color: brand }}>{inst.name}</p>
            <p className="mt-[1.5mm] text-[9pt] font-bold leading-tight">{h.name}</p>
            <p className="text-[5.5pt] text-slate-700">{h.line1}</p>
            <p className="text-[5.5pt] text-slate-500">{h.line2}</p>
            <p className="mt-[1mm] text-[5.5pt]"><b>{h.idLabel}</b> {h.idValue}</p>
            {h.abcId && <p className="text-[5pt] text-slate-600">ABC {h.abcId}</p>}
            <div className="mt-auto flex items-end justify-between gap-[1.5mm]">
              <div><Barcode value={h.idValue} width={30} height={5.5} /><p className="text-[4.3pt] text-slate-500">{card.cardNo} · to {fmtDate(card.validUntil)}</p></div>
              <Qr value={qrValue} size={12} />
            </div>
          </div>
        </div>
        {inactive}
      </div>
    )
  }

  // CLASSIC
  return (
    <div className={base} style={frame}>
      <div className="flex items-center gap-[1.5mm] px-[2.5mm] py-[2mm] text-white" style={{ background: brand }}>
        <span className="flex size-[7mm] shrink-0 items-center justify-center rounded-[1.5mm] bg-white text-[5.5pt] font-black" style={{ color: brand }}>{inst.shortName.slice(0, 3)}</span>
        <div className="min-w-0">
          <p className="truncate text-[6.5pt] font-bold leading-tight">{inst.name}</p>
          <p className="text-[4.8pt] opacity-90">{inst.city} · {roleLabel} IDENTITY CARD</p>
        </div>
      </div>
      <div className="flex flex-col items-center px-[3mm] pt-[2.5mm] text-center">
        <Photo src={h.photo} name={h.name} w={22} h={27} brand={brand} />
        <p className="mt-[1.8mm] text-[8.5pt] font-bold leading-tight">{h.name}</p>
        <p className="text-[5.8pt] font-medium" style={{ color: brand }}>{h.role}</p>
        <p className="text-[5.5pt] text-slate-600">{h.line1}{h.line2 ? ` · ${h.line2}` : ''}</p>
        <p className="mt-[0.8mm] text-[5.5pt]"><b>{h.idLabel}</b> {h.idValue}</p>
        {h.apaarId && <p className="text-[5pt] text-slate-600">APAAR {h.apaarId}</p>}
      </div>
      <div className="absolute inset-x-[3mm] bottom-[2.5mm] flex items-end justify-between gap-[2mm]">
        <div>
          <Barcode value={h.idValue} width={28} height={6} />
          <p className="text-[4.5pt] text-slate-500">{card.cardNo} · valid to {fmtDate(card.validUntil)}</p>
        </div>
        <Qr value={qrValue} size={12.5} />
      </div>
      {inactive}
    </div>
  )
}

export function IdCardBack({ card, inst }: { card: CardData; inst: Institution }) {
  const tpl = CARD_TEMPLATES.find((t) => t.id === card.templateId) ?? CARD_TEMPLATES[0]
  const portrait = tpl.orientation === 'PORTRAIT'
  const h = card.holder
  const brand = inst.brandColor
  const box = { width: `${portrait ? H : W}mm`, height: `${portrait ? W : H}mm`, borderRadius: '3mm', fontFamily: 'Inter, "Noto Sans", system-ui, sans-serif' }
  const row = (k: string, v?: string) => v ? <p className="text-[5.5pt] leading-snug"><span className="text-slate-500">{k}: </span><b>{v}</b></p> : null
  return (
    <div className="relative overflow-hidden bg-white text-slate-900 shadow-md print:shadow-none" style={box}>
      <div className="h-[2mm]" style={{ background: brand }} />
      <div className={cn('flex h-[calc(100%-2mm)] flex-col p-[3mm]', !portrait && 'flex-row gap-[3mm]')}>
        <div className="flex-1">
          <p className="text-[6pt] font-bold uppercase tracking-wide" style={{ color: brand }}>{card.holderType === 'STAFF' ? 'Contact' : 'In case of emergency'}</p>
          {h.bloodGroup && (
            <div className="my-[1.5mm] flex items-center gap-[1.5mm]">
              <span className="rounded-[1mm] bg-red-600 px-[1.5mm] py-[0.5mm] text-[8pt] font-black text-white">{h.bloodGroup}</span>
              <span className="text-[5pt] text-slate-500">Blood group</span>
            </div>
          )}
          {row(card.holderType === 'STAFF' ? 'Phone' : 'Guardian', h.guardianName)}
          {row(card.holderType === 'STAFF' ? 'Mobile' : 'Phone', h.guardianPhone)}
          {row('Address', h.address)}
          {row('APAAR ID', h.apaarId)}
          {row('ABC ID', h.abcId)}
          {row('Card no.', card.cardNo)}
          {row('Valid until', fmtDate(card.validUntil))}
        </div>
        <div className={cn('flex flex-col justify-end', portrait ? 'mt-[2mm]' : 'w-[30mm]')}>
          <div className="mb-[1mm] h-[6mm] border-b border-slate-400" />
          <p className="text-[5pt] text-slate-500">{card.holderType === 'STAFF' ? 'Registrar / HR' : 'Principal / Registrar'}</p>
          <p className="mt-[2mm] text-[5pt] leading-snug text-slate-600">If found, please return to <b>{inst.name}</b>, {inst.city}. This card is property of the institution and is not transferable.</p>
          <p className="mt-[1mm] text-[4.5pt] text-slate-500">Scan the QR on the front to verify — {appHostPath('/verify')}</p>
        </div>
      </div>
    </div>
  )
}

/** Card scaled to fit a given on-screen width (keeps true proportions). */
export function ScaledCard({ children, portrait, width }: { children: ReactNode; portrait: boolean; width: number }) {
  const mmPx = 96 / 25.4
  const natural = (portrait ? H : W) * mmPx
  const s = width / natural
  return (
    <div style={{ width, height: (portrait ? W : H) * mmPx * s }}>
      <div style={{ transform: `scale(${s})`, transformOrigin: 'top left', width: natural }}>{children}</div>
    </div>
  )
}

export const isPortrait = (t: CardTemplateId) => (CARD_TEMPLATES.find((x) => x.id === t)?.orientation ?? 'PORTRAIT') === 'PORTRAIT'
