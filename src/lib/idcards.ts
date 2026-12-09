// ID card templates, the bulk-upload spreadsheet format and physical-card pricing.
// Shared by the mock backend and the UI so quotes and validation always agree.
import type { CardTemplateId, PhysicalCardType } from '@/types'

export interface CardTemplate {
  id: CardTemplateId
  name: string
  description: string
  orientation: 'PORTRAIT' | 'LANDSCAPE'
  bestFor: string
}

export const CARD_TEMPLATES: CardTemplate[] = [
  { id: 'CLASSIC', name: 'Classic', description: 'Brand-colour header band, centred photo, details below.', orientation: 'PORTRAIT', bestFor: 'Schools' },
  { id: 'MODERN', name: 'Modern', description: 'Diagonal colour block with a large photo and bold name.', orientation: 'PORTRAIT', bestFor: 'Colleges & universities' },
  { id: 'MINIMAL', name: 'Minimal', description: 'Clean white card, thin brand rule, compact type.', orientation: 'LANDSCAPE', bestFor: 'Staff & postgraduates' },
  { id: 'KIDS', name: 'Kids', description: 'Rounded, playful colours and a big photo — easy for young children.', orientation: 'PORTRAIT', bestFor: 'Pre-primary & primary' },
  { id: 'CAMPUS', name: 'Campus', description: 'Landscape layout with photo left and a full-height colour strip.', orientation: 'LANDSCAPE', bestFor: 'Engineering & research campuses' },
]

/** Columns of the bulk-upload sheet. Header matching is case- and spacing-insensitive. */
export const UPLOAD_COLUMNS = [
  { key: 'admissionNo', header: 'Admission No', required: true, example: 'GPS/2026/0201', note: 'Matches an existing learner, or creates a new one' },
  { key: 'firstName', header: 'First Name', required: true, example: 'Aarav' },
  { key: 'lastName', header: 'Last Name', required: false, example: 'Sharma' },
  { key: 'section', header: 'Section', required: true, example: 'G3-A', note: 'Section code exactly as in Academics' },
  { key: 'dob', header: 'Date of Birth', required: false, example: '2018-06-14', note: 'YYYY-MM-DD or a date cell; required for new learners' },
  { key: 'gender', header: 'Gender', required: false, example: 'M', note: 'F, M or X' },
  { key: 'bloodGroup', header: 'Blood Group', required: false, example: 'B+' },
  { key: 'guardianName', header: 'Guardian Name', required: false, example: 'Rakesh Sharma' },
  { key: 'guardianPhone', header: 'Guardian Phone', required: false, example: '+91 98450 12345' },
  { key: 'address', header: 'Address', required: false, example: '12, MG Road, Bengaluru' },
  { key: 'apaarId', header: 'APAAR ID', required: false, example: '123456789012', note: '12 digits (India)' },
  { key: 'photo', header: 'Photo File', required: false, example: 'GPS-2026-0201.jpg', note: 'File name inside the photo ZIP. Default: admission no. with / replaced by -' },
] as const

export type UploadKey = (typeof UPLOAD_COLUMNS)[number]['key']

/** Default photo file stem for an admission number (slashes are not allowed in file names). */
export const photoStem = (admissionNo: string) => admissionNo.trim().replace(/[\\/:*?"<>|\s]+/g, '-').toLowerCase()

export const CARD_TYPES: { id: PhysicalCardType; name: string; description: string }[] = [
  { id: 'PVC', name: 'PVC card', description: '0.76 mm CR80 PVC, full-colour both sides, matte finish' },
  { id: 'PVC_LANYARD', name: 'PVC card + lanyard & holder', description: 'Printed lanyard in your brand colour with a clear holder' },
  { id: 'RFID', name: 'RFID card (125 kHz)', description: 'Works with RFID attendance kiosks, library gates and door access' },
  { id: 'NFC_SMART', name: 'NFC smart card (13.56 MHz)', description: 'Tap-to-verify on phones; stores the signed e-ID; MIFARE DESFire EV3' },
]

interface PriceBook { unit: Record<PhysicalCardType, number>; shipping: number; freeShippingFrom: number; taxName: string; taxRate: number }
const PRICES: Record<string, PriceBook> = {
  INR: { unit: { PVC: 45, PVC_LANYARD: 70, RFID: 120, NFC_SMART: 180 }, shipping: 250, freeShippingFrom: 200, taxName: 'GST 18%', taxRate: 0.18 },
  AED: { unit: { PVC: 6, PVC_LANYARD: 9, RFID: 15, NFC_SMART: 22 }, shipping: 60, freeShippingFrom: 200, taxName: 'VAT 5%', taxRate: 0.05 },
  USD: { unit: { PVC: 1.5, PVC_LANYARD: 2.4, RFID: 4, NFC_SMART: 6 }, shipping: 25, freeShippingFrom: 200, taxName: 'Sales tax (est.)', taxRate: 0.08 },
}

export function quote(currency: string, cardType: PhysicalCardType, quantity: number) {
  const book = PRICES[currency] ?? PRICES.USD
  const cur = PRICES[currency] ? currency : 'USD'
  const unit = book.unit[cardType]
  const cards = Math.round(unit * quantity * 100) / 100
  // volume discount: 10% from 500 cards, 15% from 1,000
  const discountRate = quantity >= 1000 ? 0.15 : quantity >= 500 ? 0.1 : 0
  const discount = Math.round(cards * discountRate * 100) / 100
  const shipping = quantity >= book.freeShippingFrom ? 0 : book.shipping
  const taxable = cards - discount + shipping
  const tax = Math.round(taxable * book.taxRate * 100) / 100
  const lines = [
    { label: `${quantity} × ${CARD_TYPES.find((t) => t.id === cardType)!.name} @ ${unit}`, amount: cards },
    ...(discount ? [{ label: `Volume discount (${discountRate * 100}%)`, amount: -discount }] : []),
    { label: shipping ? 'Shipping (tracked courier)' : `Shipping (free from ${book.freeShippingFrom} cards)`, amount: shipping },
    { label: book.taxName, amount: tax },
  ]
  return { currency: cur, unit, lines, total: Math.round((taxable + tax) * 100) / 100, leadDays: cardType === 'NFC_SMART' ? 10 : 6 }
}

export const ORDER_STEPS = ['PLACED', 'PAID', 'PRINTING', 'SHIPPED', 'DELIVERED'] as const
