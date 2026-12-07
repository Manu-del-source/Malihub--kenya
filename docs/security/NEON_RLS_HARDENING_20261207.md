# Neon RLS hardening (2026-12-07)

## Scope

- Enable RLS on the eight remaining application tables: auth_session_activity,
  delivery_addresses, onboarding_emails, product_price_tiers,
  seller_invitation_tokens, site_analytics_events, site_experience_settings,
  supplier_leads. The seven server-only tables default to deny for non-owner
  roles; no new client privileges are granted.
- Provide a dedicated NOLOGIN, NOINHERIT, NOBYPASSRLS role with CRUD on delivery
  addresses only. The address book, checkout and saved-address order lookup
  enter that role within a single Prisma transaction, setting the internal
  authenticated user ID with a parameterized, transaction-local setting.
- Keep the existing application ownership checks and CSRF checks. Do not
  introduce new auth providers, change account roles, or alter payment flows.
- Do not grant the existing read-only probe write permissions.

## Deployment

Apply the reviewed SQL migration before deploying the app on each database
environment. Production SQL was applied as a separate maintenance transaction,
not as a Vercel build side effect. The migration is replayable by Prisma
(the four named policies are replaced atomically). The underlying trusted
Prisma login must be authorized to SET ROLE malihub_address_access. Do not give
the role credentials to a browser or accept app.user_id from a request.

## Verification

- On a separate Neon branch, synthetic address fixtures confirmed own reads,
  inserts, updates and deletes; cross-account reads, updates and deletes were
  invisible; attempted foreign-owner INSERT and ownership transfer failed.
  Missing identity saw no addresses. The address role could not read payments.
- Buyer/seller participant and admin-only audit visibility was checked using
  the existing read-only probe on the isolated branch.
- Production verification found 50/51 public tables with RLS enabled (sole
  exception: internal _prisma_migrations), four address policies, and only
  delivery_addresses accessible to the new restricted role.
- TypeScript type-check, targeted ESLint and 995 automated tests passed,
  including Paystack verification/reconciliation tests. This is not a live
  payment charge or end-to-end production checkout test.

## Remaining rollout

RLS flags alone do not enforce policies against the underlying owner or any
BYPASSRLS role. Only address-book paths explicitly switch to the new role
after this change is deployed. Existing application paths remain subject to
their prior server-side authorization; the read-only probe is not a runtime
role. Do not blindly replace DATABASE_URL or FORCE RLS globally. Inventory
all Prisma and backend call sites, partition trusted identity and job roles,
build operation-specific policies with least privilege, and test buyer, seller,
admin, webhook, payment reconciliation and fulfillment before a broader cutover.
