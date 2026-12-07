# Deployment and configuration

## Environments

| Environment | Web | Backend | Data |
| --- | --- | --- | --- |
| Development | localhost:3000 | localhost:8000 | Disposable database, separate auth branch, test services |
| Preview | Vercel preview | Isolated backend if needed | Sanitized/test data only; no production credentials |
| Production | www.malihubke.online | malihub-kenya.onrender.com | Live Neon database and production provider credentials |

The December remediation restricted six Vercel variables to production for
future deployments. Existing deployments are not retroactively updated. Verify
scope in the Vercel console. An isolated preview database, media account, auth
and payment configuration are still needed for fully functional previews; never
use the live database to make preview builds pass.

## Next.js / Vercel variables

Use [.env.example](../../.env.example) for placeholders. All values without
`NEXT_PUBLIC_` must stay on the server. Public values are embedded at build time.

| Variable(s) | Purpose / missing behavior |
| --- | --- |
| `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_APP_NAME` | Canonical origin and display name. Match actual HTTPS domain and auth trusted origins. |
| `DATABASE_URL`, `DIRECT_URL` | Pooled runtime and direct migration connection. Missing DB means data-dependent features cannot work. Keep separate from auth schema. |
| `NEON_AUTH_BASE_URL` (alias `NEON_AUTH_URL`), `NEON_AUTH_COOKIE_SECRET` | Neon Auth service URL and secure cookie secret; missing/invalid config fails closed on protected routes. |
| `NEON_API_KEY`, `NEON_PROJECT_ID`, `NEON_AUTH_BRANCH_ID` | Optional management API for best-effort cleanup of orphaned seller identities after provisioning failure. Restrict key scope. |
| `MALIHUB_AUTH_LINK_UNMAPPED_BY_EMAIL` | Exceptional migration-only opt-in; leave disabled for normal operation. |
| `NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Server-side validated image uploads; keep API credentials production-only and use isolated media accounts for tests. |
| `CLOUDINARY_UPLOADS_PAUSED` | Emergency product/chat upload pause; check avatar guard separately. |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | Rate limiting, realtime tickets and shared state. Redis outage behavior varies by route; strict sensitive routes fail closed. |
| `NEXT_PUBLIC_CHAT_WS_BASE_URL` | Backend WebSocket base (wss in production); if absent, realtime unavailable, HTTP chat remains. |
| `NEXT_PUBLIC_API_BASE_URL` | Backend API base, ending in /api/v1; not the WebSocket base. |
| `PAYSTACK_SECRET_KEY`, `PAYSTACK_CALLBACK_URL`, `PAYSTACK_TIMEOUT_MS` | Server-only Paystack config; callback normally canonical origin + /checkout/payment-result. Missing/invalid config prevents payment initialization. Keep test and live separate. |
| `RESEND_API_KEY`, `EMAIL_FROM` | Application email; use a verified sender. Neon Auth handles its own account email. |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | Optional MaliBot external model; general AI unavailable if missing. Local order lookup remains separate. |
| `CRON_SECRET` | Random secret for maintenance bearer authorization. Missing means cron returns 401. |
| `MALIHUB_ANALYTICS_RETENTION_DAYS` | Opt-in raw analytics deletion; integer 30–365. Operator selected 90 days. Check actual deployment value. Unset/invalid skips deletion. Does not delete orders or payment records. |
| `MALIHUB_DELIVERY_COUNTY_RATES_JSON` | County fee mapping in integer cents. Unset means delivery arranged separately at checkout; invalid/missing configured county blocks checkout. See [payments](PAYMENTS.md). |
| `ORDER_DISPATCH_SLA_HOURS` | Admin overdue monitoring only; default 48 hours is a placeholder, not promised dispatch service. |

Legacy variables `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`,
`SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_JWT_SECRET` and old auth examples
`NEXTAUTH_SECRET` / `JWT_SECRET` are not the current authentication setup.
Do not add them on new deployments. Check rollback dependencies before
retiring old credentials; never assign them to preview. No secret values
belong in Git, docs, build logs, screenshots or client-side code.

## Render / FastAPI variables

See [backend/.env.example](../../backend/.env.example) and
[settings implementation](../../backend/app/core/config.py) for all tuning
variables. Core configuration:

| Variable(s) | Purpose |
| --- | --- |
| `ENVIRONMENT=production`, `DEBUG=false`, `ENABLE_DOCS=false` | Production validation, no interactive docs |
| `DATABASE_URL` | App DB connection for SQLAlchemy (same environment as Next.js) |
| `REDIS_URL`, `REDIS_KEY_PREFIX` | TLS Redis connection and shared namespace; match the web ticket namespace |
| `CORS_ORIGINS`, `FRONTEND_URL`, `BACKEND_PUBLIC_URL` | Explicit trusted origins/URLs; no wildcard production CORS |
| `AUTH_PROVIDER=neon`, `NEON_AUTH_BASE_URL`, `NEON_AUTH_JWT_ALGORITHMS` | Single active provider/JWKS verification, matching web auth branch; never enable parallel legacy auth |
| `RATE_LIMIT_ENABLED`, `RATE_LIMIT_REQUESTS_PER_MINUTE`, `RATE_LIMIT_FAIL_OPEN` | Backend API abuse controls; review desired outage behavior |
| `RESEND_API_KEY`, `EMAIL_FROM` | Email adapter configuration if used |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Storage adapter if used |

FastAPI does not need Paystack secrets. Match the Python lockfile; backend CI
uses Python 3.12. Example service start (from backend directory):
`uvicorn app.main:app --host 0.0.0.0 --port "$PORT"`. Actual Render build and
start settings must be checked before changing them.

## Deploy safely

1. Review a single PR; run local type/lint/test/audit checks and CI. Do not
   trigger repeated manual Vercel builds to check individual changes.
2. If there is DDL, confirm the target database, backup/recovery capability,
   SQL role permissions, and test the migration on an isolated branch first.
   Prisma's committed migration directories are authoritative; historical
   `manual_*.sql` files are not a new-install checklist.
3. Production migrations are explicit maintenance operations, not implicit
   build actions. `scripts/deploy-production-migrations.mjs` skips by default;
   only explicit `MALIHUB_ALLOW_AUTOMATIC_PRODUCTION_MIGRATIONS=true` in
   Vercel Production enables it, and direct URL is required. Prefer reviewed
   separate migration deployment and confirm migration history is reconciled.
4. Check Vercel and Render deployment status, logs and service health, public
   storefront, anonymous auth boundary, then authorized staging smoke tests.
5. If a release fails, roll back the application deployment to a known-good
   revision only after checking schema compatibility. Do not auto-reverse DDL,
   change auth provider, drop data or revert payment records.

Never run demo seeds, reset, destructive schema push, or bulk cleanup against
production. See [operations and recovery](OPERATIONS.md).
