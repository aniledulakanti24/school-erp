import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { CheckCircle2, Copy, Play, XCircle } from 'lucide-react'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/queries'
import { Button, Dialog, Skeleton, useToast } from '@/components/ui'

type Offer = { offer: { credential_issuer: string; credential_configuration_ids: string[]; grants: Record<string, { 'pre-authorized_code': string }> }; uri: string; txCode: string; expiresAt: string }
type Step = { label: string; ok: boolean; detail: string }

const b64u = (b: Uint8Array | string) => btoa(typeof b === 'string' ? unescape(encodeURIComponent(b)) : String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

/** Run the OID4VCI pre-authorised code flow exactly as an external wallet would (holder key, token, proof JWT, credential). */
async function simulateWallet(o: Offer, log: (s: Step) => void) {
  const issuer = o.offer.credential_issuer
  const meta = await (await fetch(`${issuer}/.well-known/openid-credential-issuer`)).json() as { credential_endpoint: string; token_endpoint: string; display: { name: string }[] }
  log({ label: 'Read issuer metadata', ok: !!meta.credential_endpoint, detail: `${meta.display?.[0]?.name} · ${Object.keys((meta as { credential_configurations_supported?: object }).credential_configurations_supported ?? {}).length} credential types` })
  const keys = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])
  const jwk = await crypto.subtle.exportKey('jwk', keys.publicKey)
  const did = `did:jwk:${b64u(JSON.stringify({ crv: jwk.crv, kty: jwk.kty, x: jwk.x, y: jwk.y }))}`
  log({ label: 'Created holder key', ok: true, detail: `${did.slice(0, 38)}…` })
  const code = o.offer.grants['urn:ietf:params:oauth:grant-type:pre-authorized_code']['pre-authorized_code']
  const tokRes = await fetch(meta.token_endpoint, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:pre-authorized_code', 'pre-authorized_code': code, tx_code: o.txCode }) })
  const tok = await tokRes.json() as { access_token?: string; c_nonce?: string; error_description?: string }
  log({ label: 'Exchanged pre-authorised code + PIN for an access token', ok: tokRes.ok, detail: tokRes.ok ? `token ${tok.access_token!.slice(0, 10)}…, nonce ${tok.c_nonce}` : tok.error_description ?? 'failed' })
  if (!tokRes.ok) return
  const header = b64u(JSON.stringify({ typ: 'openid4vci-proof+jwt', alg: 'ES256', jwk: { kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y } }))
  const payload = b64u(JSON.stringify({ aud: issuer, iat: Math.floor(Date.now() / 1000), nonce: tok.c_nonce }))
  const sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, keys.privateKey, new TextEncoder().encode(`${header}.${payload}`)))
  log({ label: 'Signed key-proof JWT (ES256)', ok: true, detail: 'proves the wallet holds the private key' })
  const credRes = await fetch(meta.credential_endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok.access_token}` }, body: JSON.stringify({ credential_configuration_id: o.offer.credential_configuration_ids[0], proof: { proof_type: 'jwt', jwt: `${header}.${payload}.${b64u(sig)}` } }) })
  const cred = await credRes.json() as { credentials?: { credential: { credentialSubject: { id: string } } }[]; error_description?: string }
  const vc = cred.credentials?.[0]?.credential
  log({ label: 'Received the credential', ok: credRes.ok && !!vc, detail: credRes.ok ? `bound to holder: ${vc?.credentialSubject.id === did ? 'yes' : 'no'}` : cred.error_description ?? 'failed' })
  if (!vc) return
  const check = await api.post<{ ok: boolean; reason?: string }>('/oid4vci/verify-bound', { vc })
  log({ label: 'Verified the institution’s signature', ok: check.ok, detail: check.ok ? 'ecdsa-jcs-2019 proof is valid' : check.reason ?? 'invalid' })
}

/** Offer a credential to any OpenID4VCI wallet (EUDI, Microsoft Entra Verified ID, Sphereon…) via QR code. */
export function Oid4vciDialog({ credentialId, title, onClose }: { credentialId: string; title: string; onClose: () => void }) {
  const toast = useToast()
  const [o, setO] = useState<Offer | null>(null)
  const [qr, setQr] = useState('')
  const [steps, setSteps] = useState<Step[]>([])
  const [running, setRunning] = useState(false)
  useEffect(() => {
    let live = true
    api.post<Offer>('/oid4vci/offers', { credentialId }).then(async (r) => { if (!live) return; setO(r); setQr(await QRCode.toDataURL(r.uri, { margin: 1, width: 260, errorCorrectionLevel: 'L' })) }).catch((e) => toast(errorMessage(e), 'error'))
    return () => { live = false }
  }, [credentialId, toast])
  const run = async () => {
    if (!o) return
    setSteps([]); setRunning(true)
    try { await simulateWallet(o, (s) => setSteps((x) => [...x, s])) } catch (e) { setSteps((x) => [...x, { label: 'Error', ok: false, detail: e instanceof Error ? e.message : String(e) }]) } finally { setRunning(false) }
  }
  return (
    <Dialog open wide onClose={onClose} title="Add to another wallet" description={`${title} · OpenID for Verifiable Credential Issuance (pre-authorised code)`} footer={<Button variant="outline" onClick={onClose}>Close</Button>}>
      {!o ? <Skeleton className="h-64" /> : (
        <div className="grid gap-5 sm:grid-cols-[260px_minmax(0,1fr)]">
          <div className="text-center">
            {qr && <img src={qr} alt="Credential offer QR code" className="mx-auto rounded-lg bg-white p-2" width={260} height={260} />}
            <p className="mt-2 text-sm">PIN <span className="font-mono text-lg font-semibold tracking-widest">{o.txCode}</span></p>
            <p className="text-xs text-muted-foreground">Expires {new Date(o.expiresAt).toLocaleTimeString()} · one use</p>
          </div>
          <div className="min-w-0 space-y-3 text-sm">
            <p>Scan with an OpenID4VCI wallet, then enter the PIN. The wallet proves it holds a key and receives a copy of the credential bound to it.</p>
            <Button size="sm" variant="outline" onClick={() => { void navigator.clipboard.writeText(o.uri); toast('Offer link copied') }}><Copy />Copy offer link</Button>
            <p className="rounded-lg bg-warning/10 p-2 text-xs text-warning">This demo’s issuer runs inside your browser, so phone wallets cannot reach it. Use the simulated wallet to run the same protocol end to end.</p>
            <Button size="sm" loading={running} onClick={() => void run()} disabled={steps.length > 0 && !running}><Play />Run simulated wallet</Button>
            {steps.length > 0 && (
              <ol className="space-y-1.5">
                {steps.map((s, i) => <li key={i} className="flex items-start gap-2">{s.ok ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" /> : <XCircle className="mt-0.5 size-4 shrink-0 text-danger" />}<span><span className="font-medium">{s.label}</span><span className="block break-all text-xs text-muted-foreground">{s.detail}</span></span></li>)}
              </ol>
            )}
          </div>
        </div>
      )}
    </Dialog>
  )
}
