# Manual seller settlements

The admin workspace is at `/admin/settlements`. Sellers see their own weekly statements at `/seller/earnings`. The existing Prisma tables support both pages without a migration. Server actions default to read-only. Set `MALIHUB_MANUAL_SETTLEMENTS=true` in an isolated test environment to exercise changes.

## Before operating

Confirm the provider arrangement for collecting on behalf of sellers, settle seller terms, choose how to handle delivery and payment costs, and establish a secure place for recipient verification records. Use an isolated Paystack test account for an end-to-end checkout rehearsal. This workflow makes no provider calls and cannot establish account approval or cleared funds.

1. An admin enters the agreed default commission in basis points. For example, 1,000 means 10%. A new rate closes the previous default period prospectively. Seller and category rules take precedence. Keep historical rules active with their end dates. Review orders without a rule at payment time separately using the original agreement. Do not backdate new terms.
2. The verified seller requests a bank or M-Pesa destination using only the last four digits. The administrator confirms the business and full recipient details through a trusted independent channel. File verification evidence securely against the displayed verification ID. Never use a four-digit match alone to authorize a transfer. Activate the verified entry or suspend it. A replacement requires another verification.
3. Compare the successful Paystack transaction with the order and the actual merchant settlement. Check cleared funds, receipt, any inspection window, refunds, returns, disputes and prior off-platform settlements. Approve each line individually. The calculation uses merchandise less completed merchandise refunds and net commission. Delivery and processor charges are excluded. Confirm any allocation separately. Refunds use the revenue dashboard's merchandise-first convention.
4. Statements are computed on demand from approval timestamps through Sunday 23:59:59 EAT. A changed unpaid amount requires review and enters the week of reapproval. Check audit events for older approvals. Tuesday is the target for eligible transfers. A closed statement does not authorize payment.
5. For each eligible order, reserve the transfer, verify the latest status and external records again, then send it once through the approved business channel. One transfer per order in this version. Record its unique reference only after confirmed success. Keep proof and the actual transfer date externally. The system timestamps the administrator's confirmation. Only the reserving administrator can record or release the reservation. Release it only if definitely unsent. Never send a second transfer after an error, delay or uncertain response.
6. A hold, destination suspension or amount change after sending requires separate reconciliation. Retain the reservation and proof while investigating. Escalate lost operator access, refunds after payment, failed refunds, full reversals, disputed balances and missing historical rules for manual review. The dashboard cannot reverse an external payment. Tell sellers about delays.

Disable the flag to freeze writes. Preserve settlement, payout and audit records. Existing buyer checkout remains independent.

## Local verification

Use a new empty local PostgreSQL database named `malihub_settlement_test`. Set DATABASE_URL and DIRECT_URL to that disposable local database. After applying the Prisma schema there, run the following command. It leaves synthetic fixtures in the test database and refuses non-loopback targets.

```sh
MALIHUB_SETTLEMENT_TEST_URL="$DATABASE_URL" node --import tsx --test src/services/__tests__/seller-settlement.test.ts
```

The normal test suite skips the database scenario unless this explicit test URL is provided. Exercise seller and administrator sessions separately before rollout.
