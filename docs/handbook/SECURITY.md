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
| Rate limits | Redis-backed; sensitive MaliBot strict 12/min/user; search 90/min/source fail-open on outage; route-specific limits vary |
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
