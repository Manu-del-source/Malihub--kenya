# Current system architecture

Baseline: main after PR #214, 7 December 2026. Versions are pinned in
[`package.json`](../../package.json) and
[`backend/requirements.lock.txt`](../../backend/requirements.lock.txt).

```mermaid
flowchart TD
  Browser[Buyer / seller / admin] --> Web[Next.js on Vercel]
  Web --> Auth[Neon Auth]
  Web --> DB[(Neon Postgres)]
  Web --> Payments[Paystack]
  Payments -->|signed webhook| Web
  Web --> Media[Cloudinary]
  Web --> Email[Resend]
  Web --> Redis[(Upstash Redis)]
  Browser -->|one-use chat ticket| Backend[FastAPI on Render]
  Backend --> Redis
  Backend --> DB
  Web -->|general support only| Gemini[Gemini]
```

## Responsibilities and trust boundaries

| Component | Owns | Does not own |
| --- | --- | --- |
| Next.js 15 app | Storefront, dashboards, listings, cart, checkout, payment verification, administration and APIs | Credential storage |
| Neon Auth | Sessions, credentials, email verification, reset, Google sign-in | Application roles or orders |
| Neon Postgres | Marketplace records, orders, payment ledger, stock, shipments, audit events | Passwords / wallet PINs |
| FastAPI | Chat WebSocket, membership checks, liveness/readiness, provider registry | Paystack collection or webhook settlement |
| Redis | Rate limits, expiring WebSocket tickets, chat pub/sub | Durable order records |
| Cloudinary | Server-validated and re-encoded image assets | Authentication |
| Gemini | General MaliBot support responses | Private order lookup (local) |
| Resend | Application transactional email | Neon Auth account verification delivery |

Authentication: middleware guards protected routes; the verified provider
identity maps to `users.auth_user_id` and internal `users.id`. User role and
account flags come from Postgres, not the browser/token. Server Actions and APIs
still authorize the relevant operation; mapped banned/inactive accounts are
rejected by shared user lookup. See [auth details](../auth/ARCHITECTURE.md).

Data access: Prisma owns the public schema and migrations. FastAPI SQLAlchemy
maps shared tables, not schema creation. Restricted transaction-local roles
enforce ownership on saved addresses, notification reads/mark-read and wishlist
ID reads. Other server paths still use existing trusted access and authorization;
RLS enabled does not mean all owner queries are RLS-protected.
See [security](SECURITY.md).

## Domain boundaries

- Catalogue: categories, sellers, listings, price tiers, pack sizes, moderated
  listing visibility, search and favorites. Search indexing is in migration
  `20261010180000_add_product_search_vector`.
- Orders: carts are converted into one pending order per seller; server derives
  price and inventory. Payment and order status are separate from shipment status.
- Payments: Paystack only. See [payment flow](PAYMENTS.md). No automatic seller
  payout guarantee, escrow promise or live refund automation should be inferred
  from schema models.
- Supplier sourcing: supplier intake, governance, product verification, private
  sourcing, supplier fulfilment and returns are separate from seller verification.
- Analytics and seasonal modes: administrator screens, site experience settings
  and bounded maintenance retention; not an external analytics warehouse.

## Environments

Use separate development, preview and production credentials and data. A
preview with missing database or auth config may have limited functionality;
do not fix it by attaching production data. See [deployment](DEPLOYMENT.md).
