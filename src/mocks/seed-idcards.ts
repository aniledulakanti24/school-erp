// Demo ID cards: e-IDs for the demo sections and staff, plus two physical print orders.
import type { Db } from './seed'
import { quote } from '@/lib/idcards'
import type { Credential, IdCard, PrintOrder, Tenant } from '@/types'

const iso = (now: Date, days: number, h = 10) => {
  const d = new Date(now)
  d.setDate(d.getDate() + days)
  d.setHours(h, 0, 0, 0)
  return d.toISOString()
}

export function cardValidity(t: Tenant, db: Db, now: Date) {
  // valid to the end of the academic year (end of the last term), or 12 months
  const ends = db.terms.filter((x) => x.tenantId === t.id).map((x) => x.end).sort()
  return ends.length ? `${ends[ends.length - 1]}T23:59:59.000Z` : iso(now, 365)
}

/** Creates a card (and, for learners, its e-ID credential stub, signed later by the issuer service). */
export function makeCard(db: Db, t: Tenant, holderType: IdCard['holderType'], holderId: string, templateId: IdCard['templateId'], batchId: string, issuedAt: string, issuedBy: string, validUntil: string): IdCard {
  const seq = db.idCards.filter((c) => c.tenantId === t.id).length + 1
  const year = new Date(issuedAt).getFullYear()
  const card: IdCard = {
    id: `card-${t.id}-${Date.now().toString(36)}-${seq}`, tenantId: t.id, cardNo: `${t.shortName}-${holderType === 'STAFF' ? 'S' : 'L'}${year}-${String(seq).padStart(5, '0')}`,
    holderType, holderId, templateId, issuedAt, validUntil, status: 'ACTIVE', batchId, issuedBy,
  }
  const statusIndex = Math.max(0, ...db.credentials.filter((c) => c.tenantId === t.id).map((c) => c.statusIndex)) + 1
  const cred: Credential = {
    id: `cred-${t.id}-id-${card.cardNo.toLowerCase()}`, tenantId: t.id, learnerId: holderId, template: 'IDENTITY_CARD',
    params: { cardNo: card.cardNo, validUntil, holderType }, title: holderType === 'STAFF' ? 'Staff identity card' : 'Student identity card',
    issuedAt, issuedBy, vc: null, statusIndex, status: 'ACTIVE', shared: true,
  }
  db.credentials.push(cred)
  card.credentialId = cred.id
  db.idCards.push(card)
  return card
}

export function seedIdCards(db: Db, now: Date) {
  const plan: [string, string[], IdCard['templateId'], number][] = [
    ['gps', ['gps-p-g3-s-g3a', 'gps-p-g10-s-g10a'], 'CLASSIC', 40],
    ['iit', ['iit-p-btcse-s-btcses5'], 'CAMPUS', 60],
    ['mru', ['mru-p-bsccs-s-bsccss1', 'mru-p-phdcs-s-phdcscohort'], 'MODERN', 70],
  ]
  for (const [tid, sections, template, daysAgo] of plan) {
    const t = db.tenants.find((x) => x.id === tid)!
    const admin = db.users.find((u) => u.tenantId === tid && u.role === 'INST_ADMIN')!
    const validUntil = cardValidity(t, db, now)
    const issuedAt = iso(now, -daysAgo)
    const batchId = `batch-${tid}-1`
    const cardIds: string[] = []
    for (const s of sections) {
      for (const l of db.learners.filter((x) => x.sectionId === s && x.status === 'ACTIVE')) {
        cardIds.push(makeCard(db, t, 'LEARNER', l.id, template, batchId, issuedAt, admin.name, validUntil).id)
      }
    }
    db.cardBatches.push({ id: batchId, tenantId: tid, name: `Start of year — ${sections.map((s) => db.sections.find((x) => x.id === s)?.name).join(', ')}`, source: 'ROSTER', templateId: template, createdAt: issuedAt, createdBy: admin.name, cardIds, stats: { rows: cardIds.length, created: cardIds.length, updated: 0, photos: 0, skipped: 0 } })
    // staff cards
    const staffBatch = `batch-${tid}-staff`
    const staffIds = db.staff.filter((x) => x.tenantId === tid).slice(0, 8).map((st) => makeCard(db, t, 'STAFF', st.id, 'MINIMAL', staffBatch, iso(now, -daysAgo + 2), admin.name, validUntil).id)
    db.cardBatches.push({ id: staffBatch, tenantId: tid, name: 'Staff cards', source: 'ROSTER', templateId: 'MINIMAL', createdAt: iso(now, -daysAgo + 2), createdBy: admin.name, cardIds: staffIds, stats: { rows: staffIds.length, created: staffIds.length, updated: 0, photos: 0, skipped: 0 } })
  }

  // Physical orders: Greenfield delivered, Indus printing
  const order = (tid: string, n: number, cardIds: string[], cardType: PrintOrder['cardType'], status: PrintOrder['status'], days: number) => {
    const t = db.tenants.find((x) => x.id === tid)!
    const admin = db.users.find((u) => u.tenantId === tid && u.role === 'INST_ADMIN')!
    const spares = 10
    const q = quote(t.currency, cardType, cardIds.length + spares)
    const steps: PrintOrder['status'][] = ['PLACED', 'PAID', 'PRINTING', 'SHIPPED', 'DELIVERED']
    const upto = steps.indexOf(status)
    const notes: Record<string, string> = {
      PLACED: 'Order placed', PAID: 'Payment received (test mode)', PRINTING: 'Artwork approved, printing started',
      SHIPPED: 'Handed to Blue Dart', DELIVERED: 'Delivered and signed for at the front office',
    }
    db.printOrders.push({
      id: `ord-${tid}-${n}`, tenantId: tid, number: `UT-CARD-${new Date().getFullYear()}-${String(1000 + n)}`, cardIds, cardType,
      quantity: cardIds.length + spares, spares, currency: q.currency, lines: q.lines, total: q.total,
      address: { name: `${admin.name} (${admin.title})`, line1: `${t.name}, Main Campus`, city: t.city, postalCode: t.country === 'IN' ? (tid === 'gps' ? '560001' : '411001') : '00000', phone: t.country === 'IN' ? '+91 80 4000 1234' : '+971 4 400 1234', country: t.country },
      status, payment: { method: 'UPI', reference: `pay_test_${tid}${n}`, at: iso(now, -days, 11) },
      tracking: upto >= 3 ? { carrier: 'Blue Dart', number: `BD${8000000000 + n * 7919}` } : undefined,
      timeline: steps.slice(0, upto + 1).map((s, i) => ({ status: s, at: iso(now, -days + i * 2, 11 + i), note: notes[s] })),
      createdBy: admin.name, createdAt: iso(now, -days, 10),
    })
  }
  order('gps', 1, db.idCards.filter((c) => c.tenantId === 'gps' && c.holderType === 'LEARNER').map((c) => c.id), 'PVC_LANYARD', 'DELIVERED', 34)
  order('iit', 2, db.idCards.filter((c) => c.tenantId === 'iit' && c.holderType === 'LEARNER').map((c) => c.id), 'RFID', 'PRINTING', 4)
}
