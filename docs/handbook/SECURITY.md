# Security controls and limitations

Baseline: 7 December 2026 after PR #214. These are code and prior verification
facts, not a guarantee that the deployed site is free of vulnerabilities.

| Boundary | Current implementation |
| --- | --- |
| Identity | Neon Auth only; application database maps provider identity; no role claim accepted from browser; protected routes fail closed |
| Authorization | Server-side buyer ownership, verified seller and admin checks; shared lookup/action identity reject inactive/banned users |
| Database | 50 of 51 public tables RLS-enabled in prior production audit, internal Prisma history excepted; diagnostic login disabled |
| Scoped RLS | `malihub_address_access` for delivery addresses; `malihub_account_access` for notification reads/mark-read and wishlist ID reads; NOLOGIN/NOBYPASSRLS, transaction-local identity |
| Payments | Server amount/currency, signed raw-body webhook, provider verification and concurrency/idempotency guards |
| Web mutations | Same-origin/CSRF checks, server validation; return generic errors without secrets |
| Uploads | Authenticated application upload, decode/re-encode, MIME/size constraints; direct signature endpoint returns 410 |
| Rate limits | Redis-backed with strict sensitive writes and fail-open public reads; see policy below |
| Client hardening | CSP blocks inline event handlers; origin-specific destinations, no wildcard Supabase image host; residual inline script permission |
| AI privacy | Order lookup stays local; current general question forwarded with best-effort redaction; no client chat history forwarded |
| Maintenance | Secret-gated reconciliation and opt-in bounded raw analytics retention |
| Delivery | Server calculates configured per-county fee; no trusted routing distance service |
| Secrets | Production configuration scoped; no secret values in docs, client bundle, output or logs |

RLS is **not** a full owner privilege cutover. A table owner or BYPASSRLS role
can bypass policies; existing application operations still rely on their
server-side authorization. Keep trusted jobs and restricted identity-scoped
transactions separate. Never accept `app.user_id` from a request.
See [RLS report](../security/NEON_RLS_HARDENING_20261207.md) and
[remediation](../security/AUDIT_REMEDIATION_20261207.md).

## Rate-limit policy

| Operation | Allowance | Key |
| --- | --- | --- |
| Password login | 8/5 min; 30/5 min | Normalized account hash; source |
| Registration | 5/10 min | Source |
| Password reset request | 5/10 min; 20/10 min | Account hash; source |
| Password reset completion | 20/10 min | Source |
| Verification email/code sends | 5/10 min; 20/10 min | Account hash; source |
| Verification code checks | 8/5 min; 30/5 min | Account hash; source |
| Listing create/duplicate (API and dashboard) | 10/hour | Seller |
| Chat messages | 30/min | Sender (Redis plus database count) |
| Chat connection tickets | 20/min | User |
| WebSocket commands / joins | 120/min / 30/min | Connection |
| Cart mutations | 60/min | Buyer |
| Orders / payment initiation | 10/5 min each | Buyer |
| Provider payment status checks | 30/min | Buyer |
| Listing / chat image uploads | 30/day / 20/day | Seller / user |
| Avatar uploads | 10/hour | User |
| Public catalogue, categories, storefront, site experience, delivery estimate | 120/min combined | Source |
| Product listing/search/suggestions | 90/min within public allowance | Source |
| Supplier enquiry | 5/hour | Source |
| Analytics | 120/min source; 1200/min global | Source / global |
| MaliBot | 12/min | User |
| Paystack webhook | 120/min | Source; signature remains mandatory |

Source is the Vercel-provided forwarding header, with a shared unknown bucket
if absent. Do not trust client-supplied forwarding headers. Sensitive
operations deny when Redis is missing in production, throws, or fails to
respond within five seconds. Local development may run without Redis.
Public reads and signed payment webhooks fail open on Redis outage to
preserve availability; they still enforce limits when Redis is healthy.
HTTP limits return 429 with retry information where applicable. Server
Actions return a retry message; abusive socket commands close with 4008.

These are application-level limits, not a global DDoS shield. Neon Auth
provider endpoints and OAuth have their own provider controls; this policy
covers the MaliHub password and verification actions. Public HTML pages,
trusted jobs and independent administrative/supplier workflows are not
covered by the public API bucket. Monitor 429 rates and shared-network
false positives before changing thresholds.

## Infrastructure defense

Verified on 7 December 2026:

- Vercel automatic mitigation remains enabled. Custom WAF is active with
  `MaliHub API flood monitor`: 600 requests per IP per 60-second fixed window
  (regional counters), log-only during rollout. Paystack webhook, maintenance
  and auth callback paths are excluded. Managed Bot Protection is active
  in log mode; do not globally challenge machine-to-machine callbacks.
- Neon production auth exports logs; password reset revokes the user's
  sessions. The app requires provider-verified email for ADMIN/SUPER_ADMIN
  and a 15-minute idle session timeout (ordinary accounts: 30 minutes).
  Native managed MFA is not configured; do not describe this as MFA.
- Render's automatic edge DDoS defense and Redis-backed application limits
  remain separate controls. No DNS or hosting plan changes are required.

See [DDoS response runbook](DDOS_RESPONSE.md) for rollout, alerting, and incident procedures.

## Remaining work

- Stage least-privilege role migration for remaining owner paths, including
  payment, order, fulfillment, product and administrator workflows.
- Implement nonce-based CSP after browser compatibility testing.
- Retire unused legacy Supabase rollback secrets after dependency/rollback review;
  confirm previous deployment credential snapshots are not accessible.
- Finish fully isolated preview credentials and sanitized/synthetic data.
- Confirm live authentication/checkout and provider configuration without unsafe
  real charges. The preceding local build had an auth dependency Edge Runtime
  warning; provider integration must be checked in a real test environment.
- Verify actual cron execution, retention, restore drills and operational alerting.

## Verification

CI runs npm production dependency audit, Python locked dependency audit,
TypeScript, ESLint, backend Ruff and test suites. Prior checks: 1,002 application
tests, 505 backend tests, zero known production npm and Python dependency
findings at time of scan. Keep dependency audits current; they are not exhaustive
security testing. Never describe a check as passed unless evidence exists.

Private vulnerability reports: [security policy](../../SECURITY.md).
