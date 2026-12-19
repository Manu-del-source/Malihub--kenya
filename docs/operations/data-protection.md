# MaliHub data protection implementation and operator checklist

Status: working control inventory, not an ODPC certificate or legal opinion. Updated 2026-12-16.

## Immediate operator decisions (before rollout)

- Confirm the legal operating entity, all processing purposes, annual turnover, headcount, and whether any non-exempt activity applies. Seek ODPC determination if uncertain. Record the result; do not advertise registration before a certificate is issued.
- Confirm every active vendor, the service's legal entity and role, signed processing terms (where applicable), actual data centre and support-access countries, onward transfers, transfer basis, and deletion/incident obligations. Do not assume a provider's security page proves Kenyan compliance.
- Set and document `MALIHUB_ANALYTICS_RETENTION_DAYS` on the production scheduler only after the operator approves the period and historical-data treatment. Suggested starting point: 90 days (operational proposal, not a statutory period). The existing authenticated reconciliation job accepts 30–365 days and deletes at most 1,000 expired analytics rows per run; monitor the backlog and `expiredAnalytics` result. Confirm the cron actually runs. No production setting is changed by this PR.
- Review previously collected event labels, paths, referrers and relevant backups for retention or authorized redaction. Preserve evidence if legally required. Never copy personal data into tickets.
- Check Google Analytics settings separately: consent gating exists in code, but enhanced measurement, search parameters, page URL/referrer handling, ads features, retention, and regional settings are external controls. Disable collection of personal information and unnecessary features; verify network traffic with opt-out and opt-in.

## Vendor / international transfer register

Complete one record per actual service, including provider and legal entity, role (processor/controller), purpose, personal data, storage/processing/support countries, onward recipients, contract/DPA and safeguard evidence, transfer assessment, retention/deletion, approved by/date, and review date. Pending verification is not an approval.

| Service to assess | Expected function (verify actual deployment) |
| --- | --- |
| Vercel | Website hosting/edge and request logs |
| Render | Backend services and logs |
| Neon | DB and authentication |
| Upstash | Rate-limit/cache/realtime infrastructure |
| Cloudinary | Image uploads and delivery |
| Resend | Transactional messages |
| Paystack | Hosted checkout and reconciliation; assess whether it acts as an independent controller |
| Google Analytics | Consent-based analytics |
| Google Gemini | Support question classification (review restrictions and provider terms) |
| GlitchTip | Sanitized error telemetry and connection metadata |
| Telegram | Private admin alerts and internal links |
| Delivery and fulfillment providers | Necessary order fulfillment information |

## Proposed retention register (approval required)

Record the actual lawful purpose, owner, retention trigger, approved period, legal hold, deletion/anonymization method, backup expiration and review frequency. Review at least quarterly as an internal target. No period below overrides Kenyan tax, contract, dispute, or other applicable obligations.

| Data group | Purpose and proposed review/action |
| --- | --- |
| First-party site analytics | Improve usage metrics; proposed 90-day period; existing bounded cleanup, verify backups |
| Optional provider analytics | Usage metrics with consent; configure provider-specific minimum useful period and verify deletion |
| Accounts, profiles, addresses, chat, verification evidence | Provide marketplace support; review at account closure and after relevant unresolved disputes; remove unnecessary identifiers and files |
| Orders, payment, tax and dispute records | Fulfillment and legal/business records; confirm applicable statutory periods with adviser; restrict access and delete unrelated identifiers where feasible |
| Security, audit and monitoring logs | Security/accountability; approve risk-based window and provider retention; isolate evidence subject to holds |
| Telegram alerts and outbox | Timely operational alerts; review queue and private-chat history; minimize content; define deletion window and confirm controls |
| Backups and replicas | Recovery; define rotation, restore and expiry; ensure restored records are subject to re-applied erasure/restriction instructions |

## Privacy request procedure

Use support@malihubke.online with subject "Privacy request". Log only case ID, type, receipt date, identity verification status, due date, assigned owner, outcome and dates; keep evidence securely apart. Verify identity proportionately before disclosing personal data; never request passwords, OTPs or unnecessary ID copies. Search relevant stores and authorized providers; export only requester's own information, redact other people's data, deliver securely, and communicate reasons for any lawful restriction.

Track access requests (7 days under General Regulations r. 9), rectification and erasure requests (review 14-day applicable deadlines), portability (30 days), objections and restrictions as applicable. Confirm precise deadlines and exceptions against the current law. If data must be kept for statutory/evidential reasons, limit access/processing and explain the decision. These are manual owner procedures, not a self-service deletion/export feature.

## Incident response

1. Restrict access, preserve relevant evidence, record awareness time in UTC and EAT, revoke compromised credentials, and determine affected data and people.
2. Assess real risk of harm; for a qualifying controller breach, notify ODPC within 72 hours of awareness and inform affected people as required. If acting as processor, notify the controller without delay and where reasonably practicable within 48 hours. Document reasons for any delay.
3. Coordinate provider containment, restoration and secure communications; assign decisions, track notification timestamps, and document remediation and lessons. Do not include secrets or unnecessary personal information in Telegram alerts.

## Source references

- Data Protection Act 2019, sections 25, 26, 31, 39–43, 48–49: https://www.odpc.go.ke/wp-content/uploads/2024/02/TheDataProtectionAct__No24of2019.pdf
- Data Protection (General) Regulations 2021, especially regulations 9–19 and cross-border transfer provisions: https://www.odpc.go.ke/wp-content/uploads/2024/03/THE-DATA-PROTECTION-GENERAL-REGULATIONS-2021-1.pdf
- Data Protection (Registration of Data Controllers and Data Processors) Regulations 2021: https://odpc.go.ke/wp-content/uploads/2024/03/THE-DATA-PROTECTION-REGISTRATION-OF-DATA-CONTROLLERS-AND-DATA-PROCESSORS-REGULATIONS-2021.pdf
- Office of the Data Protection Commissioner: https://www.odpc.go.ke/
