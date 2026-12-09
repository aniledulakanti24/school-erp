// Signed outbound webhooks (Stripe-style "t=…,v1=HMAC-SHA256(t.body)"). Sandbox: deliveries are recorded, never sent.
import type { Db } from './seed'
import { toHex } from '@/lib/vc'

export const WEBHOOK_EVENTS = ['admission.allotted', 'payment.received', 'attendance.marked', 'credential.issued', 'credential.claimed', 'ping'] as const

async function hmac(secret: string, message: string) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return toHex(new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message))))
}

export async function emitWebhook(db: Db, tenantId: string, event: string, data: unknown) {
  for (const w of db.webhooks.filter((x) => x.tenantId === tenantId && x.active && x.events.includes(event))) {
    const at = new Date().toISOString()
    const payload = JSON.stringify({ id: `evt_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, type: event, created: at, data })
    const t = Math.floor(Date.parse(at) / 1000)
    const signature = `t=${t},v1=${await hmac(w.secret, `${t}.${payload}`)}`
    db.webhookDeliveries.unshift({ id: `whd_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, tenantId, webhookId: w.id, event, at, status: 200, signature, payload })
  }
  db.webhookDeliveries.splice(200)
}
