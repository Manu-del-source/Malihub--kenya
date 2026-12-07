# Audit remediation — 7 December 2026

## Changes and verification
- Patched production npm dependency graph; npm audit reports no known vulnerabilities.
  Neon Auth SDK updated to 0.7.0-beta with patched Better Auth overrides.
  The optional Next 16 peer declaration still requires legacy peer resolution
  on Next 15. This is not a change of provider or managed authentication service.
- Rebuilt the Python dependency lock; pip-audit reports no known vulnerabilities.
  CI now installs the lock and scans Python and production npm dependencies.
- Shared server session lookup and action identity reject banned or inactive mapped users.
- New transaction-local, non-owner NOLOGIN/NOBYPASSRLS account role reads
  notifications and wishlist IDs and can only mark owned notifications read.
  Tested on isolated Neon branch: own access and mark-read work; foreign and
  missing identities cannot see rows; body update, payment read and wishlist
  insert are denied. Production migration applied before deployment, without
  customer data edits; replayable by Prisma.
- Diagnostic login disabled on production. Six production database/Cloudinary/
  legacy Supabase credentials restricted to production for future Vercel deployments.
  No existing production credentials changed; no manual deployment triggered.
- MaliBot private order lookup stays on MaliHub; external AI receives only
  current general question, with common identifiers redacted, no order record
  or conversation history. Privacy notice and browser storage behavior updated.
- Rate-limit MaliBot (strict 12/minute per user) and public search (90/minute
  per trusted source, fail-open on Redis outage for read-only search). Reject
  non-HTTPS sourcing links and cross-origin schemes/ports.
- CSP blocks inline event handlers and no longer allows legacy Supabase image
  hosts. Existing production image URL fields were checked for legacy assets.

## Verification and remaining rollout
- TypeScript, full ESLint, 1,002 application tests and 505 backend tests passed.
- Preview deployments need a separate sanitized database and test media
  account; previous deployment snapshots are not retroactively modified.
  Retire legacy Supabase rollback secrets after checking deployment configuration.
- RLS is enforced only where the application enters an appropriately restricted
  role. Trusted notification creation, favorites mutations, payments, order
  fulfillment and other owner paths still require a staged privilege cutover.
  Do not switch the owner URL globally.
- CSP still allows inline scripts for existing framework/theme behavior;
  nonce rollout needs a dedicated checkout and auth browser compatibility test.
- Redaction is best-effort, not a guarantee that arbitrary user-entered personal
  information is removed. No live payment charge or production authentication
  flow was performed.
