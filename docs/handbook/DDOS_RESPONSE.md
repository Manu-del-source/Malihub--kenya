# MaliHub DDoS and suspicious-traffic response

Owner: MaliHub operator. Scope: production storefront (Vercel), Render
backend, Neon Auth/Postgres, Upstash, Paystack. Last checked 7 December 2026.

## Normal operations / rollout

- Vercel Dashboard > MaliHub Kenya > Firewall > Overview / Traffic. Automatic
  DDoS mitigation stays on. Review the traffic of **MaliHub API flood monitor**
  (600 requests/IP/minute, regional fixed window, log-only), and managed Bot
  Protection (log-only). No permanent site-wide challenge.
- Excluded from the flood rule: /api/payments/paystack/webhook,
  /api/maintenance/* and /api/auth/*. Do not add broad bypasses or challenge
  machine-to-machine traffic; provider signatures and cron authentication
  must continue to be enforced in application code.
- Observe the rule for a representative day; check shared mobile ISP IPs,
  checkout, category/search, PWA, Google OAuth and verified crawlers. First
  test enforcement on preview with synthetic accounts and normal request
  volumes. Review with the owner before switching the production edge
  rate-limit action from log to 429. Keep bot management log-only until
  authenticated webhooks and callback routes can be safely excluded.
- Vercel Firewall Overview has automatic DDoS incident alerts. For immediate
  push delivery Vercel supports an Attack Detected event webhook or Slack
  subscription. No recipient integration is currently configured; do not
  expose an unsigned receiver or send sensitive logs to third parties.
  An hourly read-only security watch was configured to notify the operator
  of credible authentication abuse, concentrated production runtime errors,
  or firewall/auth configuration drift. No alert on normal runs. This is
  supplemental polling, not instant WAF telemetry: Vercel's metrics API
  requires Observability Plus, which was not enabled. Inspect the free
  Firewall dashboard directly for traffic/attacks. Never copy tokens, IPs
  or personal identifiers into incident reports.
- Keep all hosting plans unchanged; review usage counters and quotas. On
  Hobby, one WAF rate-limit rule is supported. Do not enable billable add-ons.
- Admin authentication: require verified provider email and a 15-minute idle
  window. Use a unique long password and MFA on the associated email/Google,
  GitHub, Vercel, Neon and Render operator accounts. Neon Managed Better Auth
  does not currently expose native MFA; do not switch providers for this change.

## Suspected attack

1. Confirm incident: check Firewall alerts, recent request rates, top paths
   and status codes (especially 429 and 5xx); check Render health and logs,
   Neon Auth logs/database utilization, Upstash errors and Paystack status.
   Distinguish genuine high demand and provider outages from attack patterns.
2. Preserve time range in UTC, affected routes, aggregate counts, service
   errors, rule IDs and reported impact in the incident record. Never paste
   raw credentials or personal data. Do not run a flood/load test against live
   infrastructure.
3. If malicious traffic is overwhelming the site, the operator can temporarily
   enable Vercel Attack Mode in the Firewall dashboard for the shortest
   available duration (start with one hour if available). This challenges
   visitors and may interrupt automated webhooks and cron calls. Monitor
   Paystack confirmations and reconciliation; do not disable signatures or auth.
4. Prefer a narrow path/IP mitigation over geographic or fingerprint-wide
   blocks. Confirm evidence and scope; avoid broad blocks of ISP NATs or
   verified bots. Keep DDoS system mitigation enabled.
5. If checkout is degraded, do not create repeat payments to test it. Check
   Paystack reference and transaction status through the normal reconciliation
   flow. Preserve pending payments; avoid manually marking them paid.
6. Review every 15 minutes; if infrastructure remains unhealthy, contact the
   affected provider. Don't rotate credentials unless evidence suggests
   compromise. Never revoke users broadly as a DDoS response.

## Recovery

- Disable Attack Mode once sustained malicious traffic has subsided and
  normal service is stable. Roll back a custom WAF rule to log if it blocks
  legitimate buyers. Do not disable the platform-wide firewall.
- Check storefront, login, checkout status, signed webhook processing,
  reconciliation, backend health, WebSocket reconnects and admin access.
- Reconcile pending payment references through the existing maintenance job,
  record any delayed confirmations and avoid duplicate fulfillment.
- Record incident duration, peak aggregate traffic, impact, rollback and
  follow-up actions. Update limits from real evidence and retain the record.

Official controls:
- https://vercel.com/docs/vercel-firewall
- https://vercel.com/docs/vercel-firewall/firewall-observability
- https://vercel.com/docs/vercel-firewall/vercel-waf/rate-limiting
- https://vercel.com/docs/vercel-firewall/attack-mode
- https://render.com/docs/ddos-protection
