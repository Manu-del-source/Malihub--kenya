# December 6, 2026 production audit remediation

This change is intentionally read-only with respect to existing production data until deployed and configured. No migrations or demo data deletion are required.

## Release checklist

- Verify Upstash Redis production credentials are configured before deployment. Sensitive request limits now fail closed if configuration is missing; do not release until Redis connectivity is confirmed.
- Set a strong random server-only `CRON_SECRET` on Vercel. The maintenance endpoint checks a bearer token and runs daily at 02:15 UTC (05:15 EAT). It verifies a bounded batch of Paystack attempts, with a 45-second processing budget; monitor backlog and errors. Paystack webhook retries also recover identical events that previously failed transient verification; financial claims remain conditional and idempotent.
- Set `MALIHUB_DELIVERY_COUNTY_RATES_JSON` only with actual approved county delivery rates in minor units (100 = KSh 1). Rates apply once per seller order, and unpriced counties are blocked when configured. Without tariffs, buyers see delivery arranged separately rather than a free-delivery promise. Never invent tariffs.
- If a retention policy is approved, set `MALIHUB_ANALYTICS_RETENTION_DAYS` to 30–365. Unset means no analytics deletion. Cleanup is capped at 1,000 expired records per invocation.
- Storefronts use business-name and stable seller UUID; old storefront slugs redirect. Verify business names are appropriate for publication. Public catalog and checkout exclude the reserved demo seed slug namespace (`seed-` / `seed `), with no physical deletion.
- Linked supplier stock must be approved, active, sufficiently stocked and verified within 48 hours before checkout. A supplier snapshot is not a supplier reservation: continue fulfilment confirmation. Manually sourced listings require operational verification by the seller.
- Verify mobile checkout, hosted Paystack test-mode payment, seller storefronts and canonical/sitemap URLs in a preview before enabling production traffic. Do not initiate real payments for testing.

## Remaining security and operations work

- CSP frame restrictions are tightened. Next.js still needs inline scripts/styles under the existing rendering strategy; nonce-based CSP requires a separate staged compatibility review of rendering, caching, Paystack, analytics and uploads, not a blind removal. Legacy Supabase avatar image origin and rollback code remain until existing avatar URLs and rollback needs are inventoried. No authentication migration is included.
- Analytics rate limits reduce spoofed/bulk events but anonymous telemetry is still not authoritative; treat commerce reports as database-derived, not browser-derived.
- Reconciliation is bounded rather than a full backlog processor; monitor the queue and investigate aged pending attempts. Delivery rates, supplier data freshness and retention policies require operator inputs.
