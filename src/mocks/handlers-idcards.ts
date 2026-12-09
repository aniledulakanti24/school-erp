// ID cards mock API: bulk e-ID generation (roster or spreadsheet + photo ZIP), card lifecycle,
// and physical card print orders (quote → pay → print → ship → deliver).
import { http } from 'msw'
import { getDb, persist } from './db'
import type { Db } from './seed'
import { ApiError, audit, auth, byTenant, handle, requireRole } from './handlers'
import { ensureIssued } from './handlers-phase3b'
import { cardValidity, makeCard } from './seed-idcards'
import { CARD_TEMPLATES, ORDER_STEPS, photoStem, quote, type UploadKey } from '@/lib/idcards'
import type { CardTemplateId, IdCard, Learner, PhysicalCardType, PrintOrder, Tenant, User } from '@/types'

type Row = Partial<Record<UploadKey, string>>
export interface RowResult { index: number; admissionNo: string; name: string; action: 'UPDATE' | 'CREATE' | 'ERROR'; learnerId?: string; sectionName?: string; errors: string[]; warnings: string[]; changes: string[]; photo: boolean }

const BLOOD = new Set(['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'])

function parseDate(v?: string): string | null {
  if (!v) return null
  const s = v.trim()
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s)
  if (m) return valid(+m[1], +m[2], +m[3])
  m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(s) // DD/MM/YYYY (India, Europe, Gulf)
  if (m) return valid(+m[3], +m[2], +m[1])
  return null
  function valid(y: number, mo: number, d: number) {
    const dt = new Date(Date.UTC(y, mo - 1, d))
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d && y > 1900 && dt < new Date() ? dt.toISOString().slice(0, 10) : null
  }
}

/** Sections a user may generate cards for. */
function allowedSections(db: Db, user: User) {
  if (user.role === 'INST_ADMIN') return new Set(byTenant(db.sections, user.tenantId).map((s) => s.id))
  if (user.role === 'FACULTY') {
    const set = new Set(db.sections.filter((s) => s.classTeacherId === user.personId).map((s) => s.id))
    db.slots.filter((s) => s.staffId === user.personId).forEach((s) => set.add(s.sectionId))
    return set
  }
  return new Set<string>()
}

export function validateRows(db: Db, user: User, tenant: Tenant, rows: Row[], photoNames: string[]): RowResult[] {
  const allowed = allowedSections(db, user)
  const photos = new Set(photoNames.map((n) => n.toLowerCase().replace(/\.(jpe?g|png|webp)$/, '')))
  const seen = new Set<string>()
  return rows.map((r, index) => {
    const errors: string[] = []
    const warnings: string[] = []
    const changes: string[] = []
    const adm = (r.admissionNo ?? '').trim()
    const name = `${(r.firstName ?? '').trim()} ${(r.lastName ?? '').trim()}`.trim()
    if (!adm) errors.push('Admission No is required')
    if (!(r.firstName ?? '').trim()) errors.push('First Name is required')
    if (adm && seen.has(adm.toLowerCase())) errors.push('Duplicate admission number in this file')
    seen.add(adm.toLowerCase())
    const section = db.sections.find((s) => s.tenantId === tenant.id && s.name.toLowerCase() === (r.section ?? '').trim().toLowerCase())
    if (!(r.section ?? '').trim()) errors.push('Section is required')
    else if (!section) errors.push(`Unknown section “${r.section}”`)
    else if (!allowed.has(section.id)) errors.push(`You can only generate cards for your own sections (not ${section.name})`)
    const existing = adm ? db.learners.find((l) => l.tenantId === tenant.id && l.admissionNo.toLowerCase() === adm.toLowerCase()) : undefined
    const dob = parseDate(r.dob)
    if (r.dob && !dob) errors.push(`Date of birth “${r.dob}” is not a valid past date (use YYYY-MM-DD)`)
    if (!existing && !r.dob) errors.push('Date of birth is required for a new learner')
    if (!existing && user.role !== 'INST_ADMIN') errors.push('Only administrators can add new learners — ask the office to enrol them first')
    if (r.gender && !['F', 'M', 'X'].includes(r.gender.trim().toUpperCase())) errors.push('Gender must be F, M or X')
    if (r.bloodGroup && !BLOOD.has(r.bloodGroup.trim().toUpperCase())) errors.push(`Blood group “${r.bloodGroup}” is not recognised`)
    if (r.apaarId && !/^\d{12}$/.test(r.apaarId.replace(/\s/g, ''))) errors.push('APAAR ID must be 12 digits')
    if (r.guardianPhone && !/^\+?[\d\s()-]{7,20}$/.test(r.guardianPhone)) errors.push('Guardian phone looks invalid')
    const photoKey = (r.photo?.trim() ? r.photo.trim().toLowerCase().replace(/\.(jpe?g|png|webp)$/, '') : photoStem(adm))
    const hasPhoto = !!adm && photos.has(photoKey)
    if (r.photo?.trim() && !hasPhoto) warnings.push(`Photo “${r.photo}” not found in the ZIP`)
    if (existing) {
      if (section && existing.sectionId !== section.id) warnings.push(`Moves from ${db.sections.find((s) => s.id === existing.sectionId)?.name} to ${section.name}`)
      const cmp: [string, string | undefined, string | undefined][] = [
        ['first name', existing.firstName, r.firstName?.trim()], ['last name', existing.lastName, r.lastName?.trim()],
        ['blood group', existing.bloodGroup, r.bloodGroup?.trim().toUpperCase()], ['APAAR ID', existing.apaarId, r.apaarId?.replace(/\s/g, '')],
        ['guardian phone', existing.guardians[0]?.phone, r.guardianPhone?.trim()], ['address', existing.address, r.address?.trim()],
        ['date of birth', existing.dob, dob ?? undefined],
      ]
      cmp.forEach(([label, a, b]) => { if (b && a !== b) changes.push(label) })
      if (hasPhoto) changes.push('photo')
    }
    if (!existing && !hasPhoto && !errors.length) warnings.push('No photo — initials will be printed')
    if (existing && !hasPhoto && !existing.photo) warnings.push('No photo on file — initials will be printed')
    return {
      index, admissionNo: adm, name: name || existing ? name || `${existing?.firstName} ${existing?.lastName}` : '', action: errors.length ? 'ERROR' : existing ? 'UPDATE' : 'CREATE',
      learnerId: existing?.id, sectionName: section?.name, errors, warnings, changes, photo: hasPhoto,
    }
  })
}

function holderView(db: Db, c: IdCard) {
  if (c.holderType === 'LEARNER') {
    const l = db.learners.find((x) => x.id === c.holderId)
    const section = db.sections.find((s) => s.id === l?.sectionId)
    const program = db.programs.find((p) => p.id === l?.programId)
    return {
      name: l ? `${l.firstName} ${l.lastName}` : '—', role: 'Student', line1: program?.name ?? '', line2: section?.name ?? '', idLabel: 'Adm. No', idValue: l?.admissionNo ?? '',
      photo: l?.photo, dob: l?.dob, bloodGroup: l?.bloodGroup, guardianName: l?.guardians[0]?.name, guardianPhone: l?.guardians[0]?.phone ?? l?.phone, address: l?.address,
      apaarId: l?.apaarId, abcId: l?.abcId, sectionId: l?.sectionId, level: l?.level,
    }
  }
  const s = db.staff.find((x) => x.id === c.holderId)
  return {
    name: s?.name ?? '—', role: s?.designation ?? 'Staff', line1: s?.department ?? '', line2: s?.qualification ?? '', idLabel: 'Emp. No', idValue: s?.employeeNo ?? '',
    photo: s?.photo, dob: undefined, bloodGroup: undefined, guardianName: undefined, guardianPhone: s?.phone, address: undefined, apaarId: undefined, abcId: undefined, sectionId: undefined, level: undefined,
  }
}

const cardView = (db: Db, c: IdCard) => ({ ...c, holder: holderView(db, c) })

function canSeeCard(db: Db, user: User, c: IdCard) {
  if (c.tenantId !== user.tenantId) return false
  if (user.role === 'INST_ADMIN') return true
  if (c.holderType !== 'LEARNER') return user.role === 'FACULTY' && c.holderId === user.personId
  if (user.role === 'STUDENT') return c.holderId === user.personId
  if (user.role === 'GUARDIAN') return !!user.learnerIds?.includes(c.holderId)
  if (user.role === 'FACULTY') {
    const l = db.learners.find((x) => x.id === c.holderId)
    return !!l && allowedSections(db, user).has(l.sectionId)
  }
  return false
}

/** Retire any active card of this holder, revoking its e-ID. */
function retireCards(db: Db, holderId: string, status: 'REPLACED' | 'LOST' | 'REVOKED', reason: string) {
  for (const c of db.idCards.filter((x) => x.holderId === holderId && x.status === 'ACTIVE')) {
    c.status = status
    const cred = db.credentials.find((x) => x.id === c.credentialId)
    if (cred && cred.status === 'ACTIVE') {
      cred.status = 'REVOKED'
      cred.revokedAt = new Date().toISOString()
      cred.revokeReason = reason
    }
  }
}

function applyRow(db: Db, tenant: Tenant, r: Row, res: RowResult, photo?: string): Learner | undefined {
  const section = db.sections.find((s) => s.tenantId === tenant.id && s.name === res.sectionName)!
  const program = db.programs.find((p) => p.id === section.programId)!
  const dob = parseDate(r.dob)
  if (res.action === 'UPDATE') {
    const l = db.learners.find((x) => x.id === res.learnerId)!
    if (r.firstName?.trim()) l.firstName = r.firstName.trim()
    if (r.lastName?.trim()) l.lastName = r.lastName.trim()
    if (dob) l.dob = dob
    if (r.gender?.trim()) l.gender = r.gender.trim().toUpperCase() as Learner['gender']
    if (r.bloodGroup?.trim()) l.bloodGroup = r.bloodGroup.trim().toUpperCase()
    if (r.apaarId?.trim()) l.apaarId = r.apaarId.replace(/\s/g, '')
    if (r.address?.trim()) l.address = r.address.trim()
    if (r.guardianName?.trim() || r.guardianPhone?.trim()) {
      const g = l.guardians[0] ?? { name: '', relation: 'Guardian' as const, phone: '', email: '' }
      if (r.guardianName?.trim()) g.name = r.guardianName.trim()
      if (r.guardianPhone?.trim()) g.phone = r.guardianPhone.trim()
      if (!l.guardians.length) l.guardians.push(g)
    }
    if (section.id !== l.sectionId) {
      l.sectionId = section.id
      l.programId = program.id
      l.level = program.level
    }
    if (photo) l.photo = photo
    return l
  }
  if (res.action === 'CREATE') {
    const l: Learner = {
      id: `${tenant.id}-l-${Date.now().toString(36)}${res.index}`, tenantId: tenant.id, admissionNo: res.admissionNo, firstName: r.firstName!.trim(), lastName: (r.lastName ?? '').trim(),
      gender: (r.gender?.trim().toUpperCase() as Learner['gender']) || 'X', dob: dob!, level: program.level, programId: program.id, sectionId: section.id,
      rollNo: db.learners.filter((x) => x.sectionId === section.id).length + 1, apaarId: r.apaarId?.replace(/\s/g, '') || undefined, bloodGroup: r.bloodGroup?.trim().toUpperCase() || undefined,
      address: r.address?.trim() ?? '', nationality: tenant.country,
      guardians: r.guardianName?.trim() || r.guardianPhone?.trim() ? [{ name: r.guardianName?.trim() ?? '', relation: 'Guardian', phone: r.guardianPhone?.trim() ?? '', email: '' }] : [],
      photo, status: 'ACTIVE', enrolledOn: new Date().toISOString().slice(0, 10),
    }
    db.learners.push(l)
    return l
  }
}

export const idCardHandlers = [
  http.get('/api/idcards', handle(async ({ request, url }) => {
    const { db, user } = auth(request)
    await ensureIssued(db)
    const q = (url.searchParams.get('q') ?? '').toLowerCase()
    const batchId = url.searchParams.get('batchId')
    const status = url.searchParams.get('status')
    const holderType = url.searchParams.get('holderType')
    const sectionId = url.searchParams.get('sectionId')
    return byTenant(db.idCards, user.tenantId)
      .filter((c) => canSeeCard(db, user, c) && (!batchId || c.batchId === batchId) && (!status || c.status === status) && (!holderType || c.holderType === holderType))
      .map((c) => cardView(db, c))
      .filter((c) => (!sectionId || c.holder.sectionId === sectionId) && (!q || `${c.holder.name} ${c.cardNo} ${c.holder.idValue}`.toLowerCase().includes(q)))
      .sort((a, b) => b.issuedAt.localeCompare(a.issuedAt) || a.holder.name.localeCompare(b.holder.name))
  })),

  http.get('/api/idcards/batches', handle(({ request }) => {
    const { db, user } = auth(request)
    requireRole(user, 'INST_ADMIN', 'FACULTY')
    return byTenant(db.cardBatches, user.tenantId).filter((b) => user.role === 'INST_ADMIN' || b.createdBy === user.name).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  })),

  http.get('/api/idcards/sections', handle(({ request }) => {
    const { db, user } = auth(request)
    requireRole(user, 'INST_ADMIN', 'FACULTY')
    const allowed = allowedSections(db, user)
    return byTenant(db.sections, user.tenantId).filter((s) => allowed.has(s.id)).map((s) => {
      const ls = db.learners.filter((l) => l.sectionId === s.id && l.status === 'ACTIVE')
      return { id: s.id, name: s.name, termLabel: s.termLabel, learners: ls.length, withCard: ls.filter((l) => db.idCards.some((c) => c.holderId === l.id && c.status === 'ACTIVE')).length, withPhoto: ls.filter((l) => l.photo).length }
    }).filter((s) => s.learners > 0)
  })),

  http.get('/api/idcards/roster', handle(({ request, url }) => {
    const { db, user } = auth(request)
    requireRole(user, 'INST_ADMIN', 'FACULTY')
    const ids = (url.searchParams.get('sectionIds') ?? '').split(',').filter(Boolean)
    const allowed = allowedSections(db, user)
    return db.learners.filter((l) => ids.includes(l.sectionId) && allowed.has(l.sectionId) && l.status === 'ACTIVE').sort((a, b) => a.sectionId.localeCompare(b.sectionId) || a.rollNo - b.rollNo).map((l) => ({
      admissionNo: l.admissionNo, firstName: l.firstName, lastName: l.lastName, section: db.sections.find((s) => s.id === l.sectionId)?.name ?? '', dob: l.dob, gender: l.gender,
      bloodGroup: l.bloodGroup ?? '', guardianName: l.guardians[0]?.name ?? '', guardianPhone: l.guardians[0]?.phone ?? '', address: l.address, apaarId: l.apaarId ?? '', photo: '',
      learnerId: l.id, hasCard: db.idCards.some((c) => c.holderId === l.id && c.status === 'ACTIVE'), hasPhoto: !!l.photo,
    }))
  })),

  http.post('/api/idcards/validate', handle(async ({ request }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN', 'FACULTY')
    const { rows, photoNames } = (await request.json()) as { rows: Row[]; photoNames: string[] }
    if (!Array.isArray(rows) || !rows.length) throw new ApiError(400, 'The sheet has no data rows')
    if (rows.length > 2000) throw new ApiError(400, 'Up to 2,000 rows per upload')
    return validateRows(db, user, tenant!, rows, photoNames ?? [])
  })),

  http.post('/api/idcards/generate', handle(async ({ request }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN', 'FACULTY')
    const b = (await request.json()) as { name: string; source: 'ROSTER' | 'EXCEL'; templateId: CardTemplateId; validUntil?: string; learnerIds?: string[]; rows?: Row[]; photos?: Record<string, string> }
    if (!CARD_TEMPLATES.some((t) => t.id === b.templateId)) throw new ApiError(400, 'Choose a card template')
    const validUntil = b.validUntil ? new Date(`${b.validUntil}T23:59:59Z`).toISOString() : cardValidity(tenant!, db, new Date())
    if (validUntil < new Date().toISOString()) throw new ApiError(400, 'Validity date must be in the future')
    const photos = Object.fromEntries(Object.entries(b.photos ?? {}).map(([k, v]) => [k.toLowerCase().replace(/\.(jpe?g|png|webp)$/, ''), v]))
    const stats = { rows: 0, created: 0, updated: 0, photos: 0, skipped: 0 }
    const learners: Learner[] = []
    if (b.source === 'EXCEL') {
      const rows = b.rows ?? []
      const results = validateRows(db, user, tenant!, rows, Object.keys(photos))
      stats.rows = rows.length
      results.forEach((res, i) => {
        if (res.action === 'ERROR') { stats.skipped++; return }
        const r = rows[i]
        const key = r.photo?.trim() ? r.photo.trim().toLowerCase().replace(/\.(jpe?g|png|webp)$/, '') : photoStem(res.admissionNo)
        const photo = photos[key]
        if (photo) stats.photos++
        const l = applyRow(db, tenant!, r, res, photo)
        if (l) {
          learners.push(l)
          if (res.action === 'CREATE') stats.created++
          else stats.updated++
        }
      })
    } else {
      const allowed = allowedSections(db, user)
      for (const id of b.learnerIds ?? []) {
        const l = db.learners.find((x) => x.id === id && x.tenantId === tenant!.id && x.status === 'ACTIVE')
        if (!l || !allowed.has(l.sectionId)) { stats.skipped++; continue }
        learners.push(l)
      }
      stats.rows = (b.learnerIds ?? []).length
    }
    if (!learners.length) throw new ApiError(400, 'No valid rows to generate cards for')
    const batchId = `batch-${tenant!.id}-${Date.now().toString(36)}`
    const at = new Date().toISOString()
    const cardIds = learners.map((l) => {
      retireCards(db, l.id, 'REPLACED', 'Replaced by a newly issued identity card')
      return makeCard(db, tenant!, 'LEARNER', l.id, b.templateId, batchId, at, user.name, validUntil).id
    })
    const batch = { id: batchId, tenantId: tenant!.id, name: b.name?.trim() || `Batch ${new Date().toLocaleDateString()}`, source: b.source, templateId: b.templateId, createdAt: at, createdBy: user.name, cardIds, stats }
    db.cardBatches.push(batch)
    await ensureIssued(db)
    audit(db, user, `Generated ${cardIds.length} e-ID cards (${b.source === 'EXCEL' ? `spreadsheet: ${stats.created} new, ${stats.updated} updated, ${stats.photos} photos` : 'from roster'})`, 'ID cards')
    persist()
    return batch
  })),

  http.post('/api/idcards/staff', handle(async ({ request }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const { staffIds, templateId } = (await request.json()) as { staffIds: string[]; templateId: CardTemplateId }
    const at = new Date().toISOString()
    const batchId = `batch-${tenant!.id}-${Date.now().toString(36)}`
    const cardIds = staffIds.filter((id) => db.staff.some((s) => s.id === id && s.tenantId === tenant!.id)).map((id) => {
      retireCards(db, id, 'REPLACED', 'Replaced by a newly issued identity card')
      return makeCard(db, tenant!, 'STAFF', id, templateId, batchId, at, user.name, cardValidity(tenant!, db, new Date())).id
    })
    db.cardBatches.push({ id: batchId, tenantId: tenant!.id, name: 'Staff cards', source: 'ROSTER', templateId, createdAt: at, createdBy: user.name, cardIds, stats: { rows: staffIds.length, created: cardIds.length, updated: 0, photos: 0, skipped: staffIds.length - cardIds.length } })
    await ensureIssued(db)
    audit(db, user, `Generated ${cardIds.length} staff ID cards`, 'ID cards')
    persist()
    return { cards: cardIds.length }
  })),

  http.post('/api/idcards/:id/lost', handle<{ id: string }>(async ({ request, params }) => {
    const { db, user } = auth(request)
    const c = db.idCards.find((x) => x.id === params.id)
    if (!c || !canSeeCard(db, user, c)) throw new ApiError(404, 'Card not found')
    if (c.status !== 'ACTIVE') throw new ApiError(409, 'This card is not active')
    retireCards(db, c.holderId, 'LOST', 'Card reported lost')
    await ensureIssued(db)
    audit(db, user, `Reported card ${c.cardNo} lost — e-ID revoked`, 'ID cards')
    persist()
    return cardView(db, c)
  })),

  http.post('/api/idcards/:id/reissue', handle<{ id: string }>(async ({ request, params }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const old = db.idCards.find((x) => x.id === params.id && x.tenantId === user.tenantId)
    if (!old) throw new ApiError(404, 'Card not found')
    retireCards(db, old.holderId, 'REPLACED', 'Replaced by a reissued identity card')
    const batchId = `batch-${tenant!.id}-reissue`
    const card = makeCard(db, tenant!, old.holderType, old.holderId, old.templateId, batchId, new Date().toISOString(), user.name, old.validUntil)
    const batch = db.cardBatches.find((b) => b.id === batchId)
    if (batch) batch.cardIds.push(card.id)
    else db.cardBatches.push({ id: batchId, tenantId: tenant!.id, name: 'Reissued cards', source: 'ROSTER', templateId: old.templateId, createdAt: card.issuedAt, createdBy: user.name, cardIds: [card.id], stats: { rows: 1, created: 1, updated: 0, photos: 0, skipped: 0 } })
    await ensureIssued(db)
    audit(db, user, `Reissued card ${old.cardNo} as ${card.cardNo}`, 'ID cards')
    persist()
    return cardView(db, card)
  })),

  http.put('/api/idcards/photo', handle(async ({ request }) => {
    const { db, user } = auth(request)
    requireRole(user, 'INST_ADMIN', 'FACULTY')
    const { holderId, photo } = (await request.json()) as { holderId: string; photo: string }
    if (!/^data:image\/(jpeg|png|webp);base64,/.test(photo ?? '') || photo.length > 200_000) throw new ApiError(400, 'Photo must be a JPEG/PNG/WebP image under 150 KB')
    const l = db.learners.find((x) => x.id === holderId && x.tenantId === user.tenantId)
    const s = l ? undefined : db.staff.find((x) => x.id === holderId && x.tenantId === user.tenantId)
    if (l && !allowedSections(db, user).has(l.sectionId)) throw new ApiError(403, 'Not your section')
    if (s && user.role !== 'INST_ADMIN') throw new ApiError(403, 'Only administrators can change staff photos')
    if (!l && !s) throw new ApiError(404, 'Person not found')
    if (l) l.photo = photo
    if (s) s.photo = photo
    persist()
    return { ok: true }
  })),

  // ---------- physical card orders ----------
  http.post('/api/card-orders/quote', handle(async ({ request }) => {
    const { user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const { cardType, quantity } = (await request.json()) as { cardType: PhysicalCardType; quantity: number }
    if (!(quantity > 0)) throw new ApiError(400, 'Quantity must be at least 1')
    return quote(tenant!.currency, cardType, quantity)
  })),

  http.get('/api/card-orders', handle(({ request }) => {
    const db = getDb()
    const { user } = auth(request)
    requireRole(user, 'INST_ADMIN', 'SUPER_ADMIN')
    const list = user.role === 'SUPER_ADMIN' ? db.printOrders : byTenant(db.printOrders, user.tenantId)
    return list.map((o) => ({ ...o, tenantName: db.tenants.find((t) => t.id === o.tenantId)?.name ?? '' })).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  })),

  http.post('/api/card-orders', handle(async ({ request }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const b = (await request.json()) as { cardIds: string[]; cardType: PhysicalCardType; spares: number; address: PrintOrder['address'] }
    const cards = (b.cardIds ?? []).filter((id) => db.idCards.some((c) => c.id === id && c.tenantId === tenant!.id && c.status === 'ACTIVE'))
    if (!cards.length) throw new ApiError(400, 'Select at least one active card to print')
    const a = b.address
    if (!a?.name?.trim() || !a.line1?.trim() || !a.city?.trim() || !a.postalCode?.trim() || !a.phone?.trim()) throw new ApiError(400, 'Complete the delivery address')
    const spares = Math.max(0, Math.min(500, Math.round(Number(b.spares) || 0)))
    const q = quote(tenant!.currency, b.cardType, cards.length + spares)
    const n = db.printOrders.length + 1
    const now = new Date().toISOString()
    const order: PrintOrder = {
      id: `ord-${tenant!.id}-${Date.now().toString(36)}`, tenantId: tenant!.id, number: `UT-CARD-${new Date().getFullYear()}-${String(1000 + n)}`, cardIds: cards, cardType: b.cardType,
      quantity: cards.length + spares, spares, currency: q.currency, lines: q.lines, total: q.total, address: { ...a, country: tenant!.country }, status: 'PLACED',
      timeline: [{ status: 'PLACED', at: now, note: `Order placed for ${cards.length} cards + ${spares} spares` }], createdBy: user.name, createdAt: now,
    }
    db.printOrders.push(order)
    audit(db, user, `Placed print order ${order.number} (${order.quantity} × ${b.cardType})`, 'ID cards')
    persist()
    return order
  })),

  http.post('/api/card-orders/:id/pay', handle<{ id: string }>(async ({ request, params }) => {
    const { db, user } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const o = db.printOrders.find((x) => x.id === params.id && x.tenantId === user.tenantId)
    if (!o) throw new ApiError(404, 'Order not found')
    if (o.status !== 'PLACED') throw new ApiError(409, 'This order is already paid or closed')
    const { method } = (await request.json()) as { method: string }
    const at = new Date().toISOString()
    o.payment = { method: method || 'CARD', reference: `pay_test_${Date.now().toString(36)}`, at }
    o.status = 'PAID'
    o.timeline.push({ status: 'PAID', at, note: `Payment received via ${method} (test mode)` })
    audit(db, user, `Paid print order ${o.number} (test mode)`, 'ID cards')
    persist()
    return o
  })),

  http.patch('/api/card-orders/:id', handle<{ id: string }>(async ({ request, params }) => {
    const { db, user } = auth(request)
    const o = db.printOrders.find((x) => x.id === params.id)
    if (!o) throw new ApiError(404, 'Order not found')
    const b = (await request.json()) as { status: PrintOrder['status']; carrier?: string; trackingNo?: string; note?: string }
    const at = new Date().toISOString()
    if (b.status === 'CANCELLED') {
      if (!(user.role === 'SUPER_ADMIN' || (user.role === 'INST_ADMIN' && user.tenantId === o.tenantId))) throw new ApiError(403, 'Not allowed')
      if (!['PLACED', 'PAID'].includes(o.status)) throw new ApiError(409, 'Orders can be cancelled only before printing starts')
      o.timeline.push({ status: 'CANCELLED', at, note: o.status === 'PAID' ? 'Cancelled — full refund issued (test mode)' : 'Cancelled before payment' })
      o.status = 'CANCELLED'
    } else {
      requireRole(user, 'SUPER_ADMIN') // fulfilment is done by the UnifiedTree operations team
      const next = ORDER_STEPS[ORDER_STEPS.indexOf(o.status as (typeof ORDER_STEPS)[number]) + 1]
      if (b.status !== next) throw new ApiError(409, `Next step is ${next ?? 'none'}`)
      if (b.status === 'SHIPPED') {
        if (!b.carrier?.trim() || !b.trackingNo?.trim()) throw new ApiError(400, 'Carrier and tracking number are required to ship')
        o.tracking = { carrier: b.carrier.trim(), number: b.trackingNo.trim() }
      }
      o.status = b.status
      o.timeline.push({ status: b.status, at, note: b.note?.trim() || (b.status === 'PRINTING' ? 'Artwork approved, printing started' : b.status === 'SHIPPED' ? `Handed to ${o.tracking?.carrier}` : 'Delivered') })
    }
    audit(db, user, `Order ${o.number} → ${o.status.toLowerCase()}`, 'ID cards')
    persist()
    return o
  })),
]

export { holderView }
