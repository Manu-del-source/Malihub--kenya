# Operations, troubleshooting and incident response

This runbook is for the operator. Names of console settings and status evidence
are recorded; do not place credentials or customer data in this document.

## Routine checks

| Frequency | Check |
| --- | --- |
| Each deployment | CI, active commit, Vercel/Render logs, landing page, protected route redirect, health/readiness |
| Daily | Pending/failed payments, overdue dispatches, supplier orders, support requests and maintenance results |
| Weekly | Dependency/security alerts, access roles, provider usage/quota, backups and retention, stale preview deployments |
| Before production changes | Confirm target and least privilege, recovery point and reviewed migration/rollback plan |

The Vercel maintenance endpoint is a mutating job. Review run logs for 401,
provider errors, checked count and expired analytics. If 30 candidates are
returned or the deadline is reached, investigate backlog without assuming
all transactions were processed. The selected analytics policy is 90 days;
verify it is effective rather than assuming the env is configured.

Read-only health endpoints:
- GET `/api/v1/health` on the backend (process alive).
- GET `/api/v1/health/ready` (database and Redis readiness).
- GET `/api/v1/payments/providers` (backend provider registry; not a Paystack test).

## Troubleshooting

| Symptom | First check | Recovery |
| --- | --- | --- |
| Sign-in loop / protected routes inaccessible | Vercel auth URL, cookie secret, trusted origins, auth branch and internal identity mapping | Review redacted logs; test isolated sign-in; never switch to legacy auth to bypass authorization |
| Payment screen stuck | Existing order's payment status, provider reference and verify endpoint | Check actual Paystack status; do not start duplicate charge or manually mark paid |
| Reconciliation 401 | CRON_SECRET present in correct environment and authorization | Correct secret configuration, then observe next scheduled run |
| Missing county fee | JSON setting and county capitalization; fee in cents | Confirm carrier tariffs and recalculate; do not invent free delivery |
| Image upload 429/503 | Redis, Cloudinary quota, pause flag and validation | Fix provider settings; don't allow unsigned upload or skip validation |
| Chat realtime unavailable | WebSocket base URL, Render readiness, Redis ticket namespace and CORS | HTTP fallback; restore backend/Redis; issue new ticket, never reuse old one |
| Preview lacks data | Isolated preview env configuration | Use synthetic fixture data, never production DB |
| Prisma role error | Expected restricted roles, grants/membership and migration state | Apply reviewed migration to correct environment; do not bypass RLS |
| MaliBot unavailable | Gemini config/availability and strict Redis limiter | Direct users to My Orders/support; private order lookup is local |
| Deploy failure | Build logs, dependency lock, runtime/peer compatibility, env scope | Fix or roll back app revision; keep live database/config intact |

## Backups and recovery

Neon is the durable application database. The operator must verify the actual
project's restore history/window and retention plan in the Neon console; this
repo does not establish a backup schedule, guaranteed RPO/RTO or tested restore
SLA. Do not assume a database branch is a secure backup or sanitized preview.

1. Before a risky change, record UTC time, current deployment commit, migration
   state and available recovery points. Prefer an isolated branch restore or
   approved encrypted backup. Never export unredacted customer data to a laptop.
2. In a recovery drill, restore into a separate restricted environment; use
   synthetic/read-only checks or an approved sanitized copy. No live Paystack
   credentials, emails, webhooks or customer notifications in restored services.
3. Validate row counts, constraints, roles, application identity mapping,
   order/payment reconciliation and image references; compare recoverability
   with provider records. Retain provider settlement truth even after restore.
4. If a real recovery is required, stop affected writes as appropriate, record
   impact and obtain explicit approval for cutover. Preserve the current
   database until validated; never overwrite live data blindly.
5. Record outcome/time, discrepancies and follow-up. Independently secure Neon
   Auth recovery/configuration, Cloudinary assets and provider records; an
   application DB restore alone cannot recover those systems. Redis is transient.

## Incident response

- **Detect and triage:** record time, affected service, release, scope, severity,
  evidence and owner. Do not include credentials or unnecessary personal data.
- **Contain:** disable only affected feature or compromised credential, use
  appropriate dashboard controls (e.g. product/chat upload pause), restrict
  access, and preserve evidence. A payment incident is not permission to alter
  financial states.
- **Investigate:** use redacted logs, provider events, audit records, and
  isolated/non-destructive reproduction; avoid probing unrelated accounts.
- **Recover:** patch and test, validate authorized flows, rotate compromised
  secrets with coordinated consumer updates; monitor after the cutover.
- **Communicate:** use designated support/private security channels. Assess
  applicable reporting obligations with qualified assistance if customer data
  is involved; do not publish exploit details or promises unsupported by facts.
- **Review:** root cause, affected data/time window, remediation, owner and
  verification. Update handbook and dated audit report.

See [private security reporting](../../SECURITY.md) and
[support procedures](../SUPPORT-PROCEDURES.md).
