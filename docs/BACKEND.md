# Backend contract

The app talks to `/api/*` through one fetch wrapper (`src/lib/api.ts`). In this build a Mock Service Worker answers every call from data held in IndexedDB. A real backend replaces the mock by implementing the same routes and JSON shapes, then setting `VITE_API_BASE`.

The **Production readiness** page (platform admin → Platform console) lists every route live from the running mock, shows the data collections with record counts, and exports an OpenAPI 3.1 file.

## Conventions

- JSON in, JSON out. Errors are `{ "message": "…" }` with 400 (validation), 401 (not signed in), 403 (role), 404, 409 (conflict).
- Every record carries `tenantId`. The server must derive the tenant from the session, never from the request body.
- Writes replayed from the offline outbox send `X-Queued-At: <ISO time>`. If the record changed after that time by someone else, answer **409** and keep the newer version (see `PUT /api/attendance/sheet`, `PUT /api/exams/:id/sheet`).

## Replace before go-live

| Area | In this build | Production |
|---|---|---|
| Sign-in | Demo users, `X-User-Id` header | OIDC / SAML / OTP, short-lived JWT + refresh cookie |
| Storage | IndexedDB per browser | PostgreSQL, row-level security on `tenant_id` |
| Residency | Browser | Region per tenant (DPDP Act 2023, GDPR, UAE PDPL) |
| Credential keys | Generated in the browser | KMS / HSM; `did:web` documents hosted; public OID4VCI issuer |
| Payments | Test mode | Razorpay / Stripe orders server-side; verify webhook signatures |
| Messaging | Simulated delivery log | DLT SMS, WhatsApp Cloud API, SES / SendGrid; delivery receipts update the log |
| Government APIs | Sandbox | DigiLocker issuer, ABC, UDISE+ — credentials stay server-side |
| AI | On-device + rules | Server proxy to Claude with tenant scoping (see `AI.md`) |
| Webhooks | Signed, recorded only | Queue with retries; header `UnifiedTree-Signature: t=…,v1=HMAC-SHA256(t.body)` |
| RFID | Simulated readers | Readers `POST /api/rfid/tap { uid, reader }` with a device key |
| Mobile | Installable PWA, offline outbox | Capacitor wrapper, FCM / APNs push |

## Offline-first behaviour

`src/lib/offline.ts` keeps the last response of every GET per user and an outbox for three write types: attendance registers, marks sheets and lesson progress. While offline, other writes are refused with a clear message. On reconnect the outbox replays in order; server rejections are listed in the top-bar connection menu. Signing out drops the user's cached pages.
