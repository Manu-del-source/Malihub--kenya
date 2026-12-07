# Checkout, Paystack and delivery

Current implementation, not a promise of provider availability. Paystack is
MaliHub's sole buyer collection provider. FastAPI has no Paystack webhook or
collection adapter.

## Buyer flow

1. Buyer adds listings to cart and chooses a saved delivery address.
2. The server validates the address belongs to the buyer, reserves stock and
   creates one `PENDING` order per seller. Amounts are server-derived integer
   minor units (100 cents = KSh 1).
3. The payment screen lets the buyer choose M-Pesa, Airtel Money or card.
   Card opens Paystack's hosted checkout. A mobile wallet requires a Kenyan
   number and triggers a Paystack wallet charge; the customer authorizes on
   their own device when prompted. MaliHub must never request a PIN or OTP.
4. Initialization means an attempt was created, not that money was received.
   The screen can poll status or use **Check status**. On uncertainty, verify
   the existing reference rather than collect again.
5. Only signed Paystack webhook processing or server-side provider verification
   can establish successful collection and move the order to `PAID`.
6. Seller/administrator records fulfillment and tracking as allowed; buyer
   confirms receipt to complete the order. Payment success is not delivery.

```mermaid
sequenceDiagram
  participant B as Buyer
  participant M as MaliHub
  participant P as Paystack
  B->>M: Confirm order and choose channel
  M->>P: Initialize / charge (server amount)
  P-->>B: Hosted card checkout / wallet prompt
  P-->>M: Signed payment event
  M->>P: Verify reference, amount, currency
  M-->>B: Authoritative payment status
```

## Endpoints

| Method/path | Contract |
| --- | --- |
| POST `/api/orders` | Create orders from the authenticated buyer's cart and saved address |
| POST `/api/payments/paystack/initialize` | Accept UUID `orderId`, optional `channel` (`card`, `mpesa`, `airtel`), valid Kenyan `phone` required only for wallet. Card response includes access code/reference; wallet response has mode, reference and confirmation state. |
| GET `/api/payments/paystack/verify?orderId=…` | Read own local payment snapshot; no provider write |
| POST `/api/payments/paystack/verify` | Accept `orderId`; ask Paystack and settle if verified |
| POST `/api/payments/paystack/webhook` | Provider-only signature and verification; raw-body HMAC-SHA512 |
| GET `/api/maintenance/reconcile` | Secret-protected bounded reconciliation |

Related source: [payment validation](../../src/lib/validations/payment.ts),
[order state machine](../../src/lib/order-state-machine.ts),
[initialization](../../src/app/api/payments/paystack/initialize/route.ts),
[verification](../../src/app/api/payments/paystack/verify/route.ts).

## Delivery

`MALIHUB_DELIVERY_COUNTY_RATES_JSON` is a JSON object mapping exact Kenyan county
names to nonnegative integer cents. Example only: `{"Nairobi":25000,"Kiambu":35000}`
means KSh 250 and KSh 350; these are **not** confirmed live tariffs. Review the
actual carrier rates before publishing. Rates are per seller order. When county
pricing is absent, checkout explicitly displays delivery arranged separately;
when configured, an invalid or missing county must not silently become free shipping.
The estimate endpoint returns a county quote, not a routing/distance calculation
or courier booking. Verify delivery address, tracking and actual carrier support.

## Reconciliation and settlement

The Vercel cron in `vercel.json` runs at 02:15 UTC (05:15 EAT) daily. It
requires `Authorization: Bearer <CRON_SECRET>`. It checks up to 30 older
pending/processing Paystack attempts or successful payments on pending orders,
within a 45-second work budget; counts returned are for that invocation, not a
global backlog. Never invoke it during a read-only audit (it can settle payments
and delete expired analytics). See [operations](OPERATIONS.md).

Order statuses: `PENDING → PAID → SHIPPED → DELIVERED → COMPLETED` (buyer
can also complete from SHIPPED). Pending cancellation restores reserved stock
only when permitted by the service. `CONFIRMED` is legacy; `REFUNDED` is
terminal and not an unrestricted status switch. Payment statuses are separate:
PENDING, PROCESSING, SUCCESS, FAILED, CANCELLED, REFUNDED.

MaliHub currently operates manual seller payouts; verify financial records and
provider balances before each transfer. Do not promise escrow, instant refunds
or automated seller payouts. Record provider-confirmed outcomes, not screenshots
or buyer claims, and use the approved support process for disputed payments.

## Configuration and test

Set the secret and callback in the correct Vercel environment; the provider
webhook points to the production canonical origin plus
`/api/payments/paystack/webhook`. Check Paystack's dashboard separately for
enabled channels and live/test mode. Test with isolated credentials and synthetic
orders; no real charges without approval. Verify duplicated requests, forged
webhooks, incorrect amount/currency, timeout/unknown state, replay, cancellation
race and own-versus-foreign order access. Never log full wallet numbers,
provider secrets or customer authorization data.
