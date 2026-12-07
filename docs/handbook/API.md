# API reference

Source inventory from main after PR #214. The Next.js endpoints are
first-party, session-based application interfaces rather than a promised public
developer API. The linked route handler and validation schema are authoritative
for exact request/response fields. Dashboard Server Actions are not REST APIs.

## Contracts

- Use the canonical application origin for browser requests. Auth uses Neon
  session cookies; server guards derive caller ID, account flags and role.
  Do not send arbitrary user IDs or tokens as proof of authorization.
- Mutating browser routes enforce same-origin checks where implemented.
  Provider webhooks and cron use independent signature/secret authorization.
- Most JSON routes use `{success, data}` or `{success:false, error, code?}`;
  webhook, analytics, maintenance, seasonal settings and FastAPI have their
  own response contracts. Do not assume all errors share one format.
- Typical statuses include 400 invalid input, 401 unauthenticated, 403 denied,
  404 missing/inaccessible resource, 409 conflicting state, 429 rate limited
  and 503 provider/service unavailable. Check each route before relying on an
  exact status. Respect Retry-After and preserve payment idempotency.
- Monetary fields ending in Cents/Minor are integers; KSh 1 = 100 minor units.
- `[id]` and `[slug]` below denote route parameters, not literal URLs.

## Next.js route inventory

### Catalogue and discovery

| Endpoint | Methods | Source |
| --- | --- | --- |
| `/api/categories` | GET | [Handler](../../src/app/api/categories/route.ts) |
| `/api/products/[id]` | GET, PATCH, DELETE | [Handler](../../src/app/api/products/%5Bid%5D/route.ts) |
| `/api/products` | GET, POST | [Handler](../../src/app/api/products/route.ts) |
| `/api/search` | GET | [Handler](../../src/app/api/search/route.ts) |
| `/api/search/suggestions` | GET | [Handler](../../src/app/api/search/suggestions/route.ts) |
| `/api/sellers/[slug]/listings` | GET | [Handler](../../src/app/api/sellers/%5Bslug%5D/listings/route.ts) |

### Buyer and account

| Endpoint | Methods | Source |
| --- | --- | --- |
| `/api/account/addresses/[id]` | PATCH, DELETE | [Handler](../../src/app/api/account/addresses/%5Bid%5D/route.ts) |
| `/api/account/addresses` | GET, POST | [Handler](../../src/app/api/account/addresses/route.ts) |
| `/api/buyer/supplier-returns` | POST | [Handler](../../src/app/api/buyer/supplier-returns/route.ts) |
| `/api/cart` | GET, POST, PATCH, DELETE | [Handler](../../src/app/api/cart/route.ts) |
| `/api/favorites` | GET, POST | [Handler](../../src/app/api/favorites/route.ts) |
| `/api/notifications` | GET | [Handler](../../src/app/api/notifications/route.ts) |
| `/api/orders/[id]/cancel` | POST | [Handler](../../src/app/api/orders/%5Bid%5D/cancel/route.ts) |
| `/api/orders/delivery-estimate` | POST | [Handler](../../src/app/api/orders/delivery-estimate/route.ts) |
| `/api/orders` | GET, POST | [Handler](../../src/app/api/orders/route.ts) |

### Payments and maintenance

| Endpoint | Methods | Source |
| --- | --- | --- |
| `/api/maintenance/reconcile` | GET | [Handler](../../src/app/api/maintenance/reconcile/route.ts) |
| `/api/payments/paystack/initialize` | POST | [Handler](../../src/app/api/payments/paystack/initialize/route.ts) |
| `/api/payments/paystack/verify` | GET, POST | [Handler](../../src/app/api/payments/paystack/verify/route.ts) |
| `/api/payments/paystack/webhook` | POST | [Handler](../../src/app/api/payments/paystack/webhook/route.ts) |

### Media, chat and support

| Endpoint | Methods | Source |
| --- | --- | --- |
| `/api/auth/callback` | GET | [Handler](../../src/app/api/auth/callback/route.ts) |
| `/api/avatar/upload` | POST | [Handler](../../src/app/api/avatar/upload/route.ts) |
| `/api/chat/ws-ticket` | POST | [Handler](../../src/app/api/chat/ws-ticket/route.ts) |
| `/api/cloudinary/sign` | POST | [Handler](../../src/app/api/cloudinary/sign/route.ts) |
| `/api/malibot/chat` | POST | [Handler](../../src/app/api/malibot/chat/route.ts) |
| `/api/supplier-enquiries` | POST | [Handler](../../src/app/api/supplier-enquiries/route.ts) |
| `/api/uploads/images` | POST | [Handler](../../src/app/api/uploads/images/route.ts) |

### Seller/supplier fulfilment

| Endpoint | Methods | Source |
| --- | --- | --- |
| `/api/seller/supplier-fulfilments` | GET | [Handler](../../src/app/api/seller/supplier-fulfilments/route.ts) |
| `/api/seller/supplier-products/[id]/import` | POST | [Handler](../../src/app/api/seller/supplier-products/%5Bid%5D/import/route.ts) |
| `/api/seller/supplier-products/[id]/pricing-preview` | POST | [Handler](../../src/app/api/seller/supplier-products/%5Bid%5D/pricing-preview/route.ts) |
| `/api/seller/supplier-products` | GET | [Handler](../../src/app/api/seller/supplier-products/route.ts) |
| `/api/supplier-fulfilments/[id]/purchase` | POST | [Handler](../../src/app/api/supplier-fulfilments/%5Bid%5D/purchase/route.ts) |
| `/api/supplier-fulfilments/[id]/transition` | POST | [Handler](../../src/app/api/supplier-fulfilments/%5Bid%5D/transition/route.ts) |

### Administration and site experience

| Endpoint | Methods | Source |
| --- | --- | --- |
| `/api/admin/cloudinary-usage` | GET | [Handler](../../src/app/api/admin/cloudinary-usage/route.ts) |
| `/api/admin/orders/[id]/supplier-fulfilments/ensure` | POST | [Handler](../../src/app/api/admin/orders/%5Bid%5D/supplier-fulfilments/ensure/route.ts) |
| `/api/admin/private-sourcing/supplier-products/[id]/create-listing` | POST | [Handler](../../src/app/api/admin/private-sourcing/supplier-products/%5Bid%5D/create-listing/route.ts) |
| `/api/admin/supplier-enquiries/[id]` | PATCH | [Handler](../../src/app/api/admin/supplier-enquiries/%5Bid%5D/route.ts) |
| `/api/admin/supplier-enquiries` | GET | [Handler](../../src/app/api/admin/supplier-enquiries/route.ts) |
| `/api/admin/supplier-fulfilments` | GET | [Handler](../../src/app/api/admin/supplier-fulfilments/route.ts) |
| `/api/admin/supplier-products/[id]` | PATCH | [Handler](../../src/app/api/admin/supplier-products/%5Bid%5D/route.ts) |
| `/api/admin/supplier-products/[id]/verify` | POST | [Handler](../../src/app/api/admin/supplier-products/%5Bid%5D/verify/route.ts) |
| `/api/admin/supplier-products` | GET | [Handler](../../src/app/api/admin/supplier-products/route.ts) |
| `/api/admin/supplier-returns/[id]` | PATCH | [Handler](../../src/app/api/admin/supplier-returns/%5Bid%5D/route.ts) |
| `/api/admin/supplier-returns` | GET | [Handler](../../src/app/api/admin/supplier-returns/route.ts) |
| `/api/admin/suppliers/[id]/products` | GET, POST | [Handler](../../src/app/api/admin/suppliers/%5Bid%5D/products/route.ts) |
| `/api/admin/suppliers/[id]` | GET, PUT, PATCH | [Handler](../../src/app/api/admin/suppliers/%5Bid%5D/route.ts) |
| `/api/admin/suppliers` | GET, POST | [Handler](../../src/app/api/admin/suppliers/route.ts) |
| `/api/analytics/collect` | POST | [Handler](../../src/app/api/analytics/collect/route.ts) |
| `/api/site-experience` | GET, PUT | [Handler](../../src/app/api/site-experience/route.ts) |

Catalogue read endpoints expose public catalogue data; write operations still
require role and ownership checks. Buyer routes use the authenticated
application identity. Admin routes require admin authority, while supplier
fulfilment routes additionally check the permitted actor and ownership.
Site-experience GET is public; PUT is administrator-only. Analytics collection
accepts bounded anonymous interaction events, not private order records.

The retired auth callback (GET) and direct Cloudinary signing endpoint (POST)
return 410. Do not build new clients on these routes.

## Selected request bodies

| Route and method | Body / query |
| --- | --- |
| POST /api/cart | `{"productId":"<uuid>","quantity":1}` (quantity defaults to 1) |
| PATCH /api/cart | `{"productId":"<uuid>","quantity":2}`; DELETE takes productId |
| POST /api/orders | `{"deliveryAddressId":"<uuid>"}`; trusted address and totals resolved server-side |
| POST /api/orders/delivery-estimate | `{"county":"Nairobi"}`; quote if configured |
| POST /api/favorites | `{"productId":"<uuid>"}` |
| GET /api/payments/paystack/verify | `?orderId=<uuid>` |
| POST /api/payments/paystack/verify | `{"orderId":"<uuid>"}` |
| POST /api/payments/paystack/initialize | `{"orderId":"<uuid>","channel":"card"}`; wallet requires Kenyan phone |
| POST /api/chat/ws-ticket | Optional `{"chatId":"<uuid>"}`; session-bound one-use ticket |

See [payment flow](PAYMENTS.md) for settlement and the special maintenance
authorization. Use non-production fixtures.

## FastAPI router (Render)

| Method | Path | Purpose |
| --- | --- | --- |
| GET | / | Service information |
| GET | /api/v1 | API index |
| GET | /api/v1/health | Liveness |
| GET | /api/v1/health/ready | Dependencies/readiness |
| GET | /api/v1/payments/providers | Registry info only; no payment collection |
| WebSocket | /api/v1/chat/ws?ticket=… | Redis GETDEL one-use ticket and participant checks on join |

The default API prefix is /api/v1, configurable in backend settings. Ticket
lifetime is 60 seconds; obtain it via the authenticated Next.js route. Never
log ticket URLs. See [chat endpoint](../../backend/app/api/v1/endpoints/chat.py)
and [ticket handler](../../src/app/api/chat/ws-ticket/route.ts).
OpenAPI/Swagger can be enabled in non-production; production docs disabled
by default.

## Server Actions and schemas

Account, authentication, seller listings/onboarding, orders, admin,
notifications and messaging also use server actions colocated with their App
Router pages. Read those actions and `src/lib/validations/` alongside the
route handler when implementing a change. Do not call internal actions as if
they were stable third-party endpoints. Extend tests for cross-account,
role, CSRF, validation and duplicate-request cases.
