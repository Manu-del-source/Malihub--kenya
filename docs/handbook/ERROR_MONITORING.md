# GlitchTip production error monitoring

MaliHub supports a Sentry-compatible **GlitchTip** project. This is an optional,
best-effort error tracker, not an authentication, WAF, DDoS or uptime control.
The browser, Next.js server/edge and FastAPI share an event project but tag
events with their respective service. No new infrastructure is required.

## Configuration

- Vercel: set `NEXT_PUBLIC_SENTRY_DSN` in **Production only**. Vercel exposes
  `NEXT_PUBLIC_VERCEL_ENV=production` for production builds. Never configure preview.
- Render: set `SENTRY_DSN` on the MaliHub API, with its existing
  `ENVIRONMENT=production`. Save without triggering an extra deployment.
- Both use the project DSN (not the separate CSP reporting URL).
  Only HTTPS DSNs on `app.glitchtip.com` with a numeric project ID are accepted.
  Missing or invalid DSNs disable reporting.

Values are configured in the providers, not committed. Source map upload,
tracing, sessions, replay and log forwarding are not enabled. Browser CSP
permits only the exact GlitchTip host when a valid DSN is configured.
Events are rebuilt from an allowlist: generic exception class, static stack
locations, timestamp and service. The exception message, request URL/body,
headers, cookies, locals, breadcrumbs, identity and payment data are stripped.
This reduces diagnostic detail; use existing provider logs for details.

## Verification and incident handling

Deploy once through the normal PR/merge process. In GlitchTip, configure issue
email notifications for the operator, confirm the error quota and keep paid
overages disabled. The hosted free allocation is 1,000 events per month; check
usage and reduce noise if necessary. Test by capturing a synthetic exception
using a local controlled build with monitoring enabled temporarily; do not
add an unauthenticated endpoint or intentionally fail a live payment. Check
that the event has the expected service tag and no sensitive fields. Remove
the temporary test afterward. For live failures, correlate the service and
timestamp with Vercel or Render logs, then follow the security handbook.
To disable future reporting, remove the relevant DSN and redeploy once.
