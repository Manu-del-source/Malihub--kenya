# MaliHub documentation index

Updated 7 December 2026 against the code after PR #214. This index identifies
the current operational reference. Configuration and provider-account state
must still be checked in the relevant console; documentation is not a live audit.

## Current handbook

| Document | Audience |
| --- | --- |
| [System architecture](handbook/ARCHITECTURE.md) | Developers, technical handover |
| [API reference](handbook/API.md) | Developers, QA |
| [Deployment and environment variables](handbook/DEPLOYMENT.md) | Developers, operator |
| [Checkout, payment and delivery](handbook/PAYMENTS.md) | Developers, support, operator |
| [Buyer, seller and admin workflows](handbook/USER_GUIDES.md) | Support, operator |
| [Operations, recovery and incident response](handbook/OPERATIONS.md) | Operator, technical handover |
| [Security controls and outstanding work](handbook/SECURITY.md) | Developers, security reviewers |

## Detailed references

- [Auth implementation](auth/ARCHITECTURE.md) and [migration history](auth/MIGRATION.md)
- [Order state machine](ORDER-LIFECYCLE.md) and [buyer protection boundary](buyer-protection/IMPLEMENTATION_BOUNDARY.md)
- [Manual seller onboarding](admin/MANUAL-SELLER-ONBOARDING.md), [seller guide](SELLER-GUIDE.md)
- [Dropshipping operations](DROPSHIPPING-OPERATIONS.md), [governance](DROPSHIPPING-GOVERNANCE-PHASE.md), [seller import](DROPSHIPPING-SELLER-IMPORT.md)
- [Support triage](SUPPORT-PROCEDURES.md), [safety reporting](SAFETY-AND-REPORTING.md), [launch checklist](LAUNCH-CHECKLIST.md)
- [Revenue dashboard](admin-revenue-dashboard.md)
- [Cloudinary guardrails](security/CLOUDINARY_UPLOAD_GUARDRAILS.md), [RLS hardening](security/NEON_RLS_HARDENING_20261207.md), [December remediation](security/AUDIT_REMEDIATION_20261207.md)
- [Private security reporting](../SECURITY.md)

## Historical reference (not deployment instructions)

The original [architecture and phase checklist](../ARCHITECTURE.md),
[Paystack integration plan](PAYSTACK-INTEGRATION-PLAN.md),
[checkout payment report](CHECKOUT-PAYMENT-REPORT.md),
[PayHero design](PAYMENTS-PAYHERO.md), [Supabase removal plan](SUPABASE-REMOVAL-PLAN.md)
and its Phase 4/5 reports, October production status, auth reports/POC,
dropshipping implementation phase documents and dated audit reports describe
the state at the time they were written. They are preserved for provenance and
must not override current code or the handbook. PayHero and Supabase Auth
are not active production providers.

## Keeping documentation current

When changing a route or schema, update the affected handbook section and test
contract in the same PR. Deployment/configuration changes must record the
variable name, scope, owner and behavior when missing (never the value of a secret).
Keep dated audits intact: add a new dated note for later verification.
Document limitations as limitations, not shipped features.
