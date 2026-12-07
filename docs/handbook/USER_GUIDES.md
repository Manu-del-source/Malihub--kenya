# Buyer, seller and administrator guides

These are the current application workflows. Labels may differ slightly on mobile.
Do not promise features, stock, fees, support times or courier coverage without
checking the current site.

## Buyer

1. Register or sign in at `/register` or `/login`. Complete verification and
   profile setup when prompted; use `/forgot-password` for password recovery.
2. Browse `/marketplace`, categories, search, seller storefronts and product
   details. Check description, pack size, price and availability.
3. Save favorites (`/buyer/wishlist`), add quantities to cart
   (`/buyer/cart`), and add an address under Account → Delivery addresses.
4. Proceed to `/checkout`; select address, review the total and delivery charge
   or separate arrangement, then create order(s). Choose M-Pesa, Airtel Money
   or card. Authorize only through the official provider prompt.
5. Use `/buyer/orders` and order details to see authoritative payment status,
   courier name/tracking and fulfillment. On uncertain payment use Check
   status; don't pay again until the original attempt has been verified.
6. Confirm receipt only after physically receiving and checking the item.
   Cancel an unpaid order if cancellation is offered. For disputed charges,
   returns, suspected fraud or a missing package, contact MaliHub support.
7. Notifications are under `/notifications`. MaliBot at
   `/messages/assistant` can explain general workflows and look up an owned
   order by order number locally. Never submit PINs, OTPs, passwords or card
   details to MaliBot or another person.

See [payments](PAYMENTS.md) and [safety reporting](../SAFETY-AND-REPORTING.md).

## Seller

1. Use Seller Centre (`/seller-center`) and the seller onboarding/activation
   flow available to your account, or follow an administrator invitation.
   Approval/verification is separate from email verification.
2. Set the shop's public display name, accurate business details and location.
   Never represent an unverified profile as verified.
3. Open Seller → Listings (`/seller/listings`); upload legitimate images,
   select category, enter description, price, stock and applicable pack/size
   details. Review listing state after submitting for moderation.
4. Review orders (`/seller/orders`). Fulfill only after the system reports
   verified payment. Record courier/tracking and dispatch; record delivery only
   with evidence. Buyer receipt confirmation completes the order.
5. Check sales and notifications. Seller payouts are handled manually by
   MaliHub at present: verify statement, applicable commission/adjustments,
   available balances and recipient. Never collect payment off-platform or
   request a customer's payment PIN.
6. If allowed to use supplier catalogues, verify supplier product and pricing
   before import. Maintain stock/cost accuracy. Supplier purchase and status
   controls record manual operations, not automatic supplier payment.

See [seller guide](../SELLER-GUIDE.md),
[approved supplier operations](../DROPSHIPPING-OPERATIONS.md) and
[seller onboarding](../admin/MANUAL-SELLER-ONBOARDING.md).

## Administrator

Access `/admin` only using your authorized admin identity. Do not share the
operator account. Regular buyers/sellers must not access admin pages or actions.

| Admin section | Operator workflow |
| --- | --- |
| Overview | Review platform activity, orders, listings and alerts |
| Users | Review accounts, roles and restrictions; document reason for changes |
| Sellers | Create/invite sellers, review verification separately from email activation; do not delete real financial history |
| Listings & categories | Moderate, approve/reject when permitted; keep category metadata accurate |
| Orders | Inspect payment, shipment and tracking; use audited fulfillment overrides only with evidence and reason. Never mark payment successful manually |
| Revenue/reports | Review recorded sales, fees and settlements; don't invent fee values |
| Analytics | Review aggregated interaction metrics; restricted access, raw retention separately configured |
| Seasonal mode | Enable/schedule supported decorative experience; confirm start/end and preview appearance |
| Dropshipping | Review suppliers, approve/verify supplier products, oversee fulfillment and returns |
| Private sourcing | Manage local sourcing products and create listings via approved workflow |
| Supplier enquiries | Triage inbound supplier applications, verify claims independently |
| Audit | Review privileged changes without copying sensitive customer data |

Admin support: follow [support procedures](../SUPPORT-PROCEDURES.md) and
[incident response](OPERATIONS.md). A record of a manual supplier purchase does
not transfer money; reconcile it with the actual provider/receipt. Do not
delete user/seller/order/payment data casually; data cleanup and production
migration require separate authorization and verification.

## Local sourcing model

For the operator's local buy-after-order workflow, maintain verified product
cost and supplier availability. List only with truthful availability; when a
customer's payment is verified, confirm supplier stock and price, purchase
manually, arrange delivery, and record fulfillment references and tracking.
If stock/price changes, route the issue to support before spending; do not
invent a successful supplier purchase or refund. The application does not
guarantee carrier integration, automatic supplier payments or supplier inventory
synchronization.
