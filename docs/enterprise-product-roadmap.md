# Enterprise Product Roadmap

This document describes proposed product capabilities beyond the currently implemented booking marketplace. Items in this roadmap are **planned, not implemented**, until their code, tests, documentation, and deployment evidence exist.

## Product direction

Evolve Service Booking System into a multi-sided **Local Services Marketplace & Field Operations Platform** for customers, independent professionals, and service businesses. The product should support the complete service lifecycle: discovery, trust, booking, dispatch, fulfillment, payment, dispute resolution, retention, and operational analytics.

Keep the current modular monolith (Next.js + Express + MongoDB) while product-market fit and operational needs are still being validated. Introduce infrastructure such as Redis and background workers behind clear interfaces. Do not split into microservices prematurely.

## Product principles

- Reliability before feature count: booking correctness, payment reconciliation, and privacy are non-negotiable.
- Server-authoritative workflows: never trust client prices, availability, roles, payment state, or provider location.
- Explicit state machines: every booking, payment, verification, dispute, and payout transition has allowed transitions and an audit trail.
- Idempotent external effects: retries must not create duplicate bookings, charges, refunds, notifications, or payouts.
- Privacy by design: collect the minimum data, scope access by booking/organization, and define retention and deletion policies.
- Progressive delivery: feature flags, staging validation, rollback plans, and observable releases.
- Accessible and mobile-first workflows for customers and field providers.

## Existing foundation

The repository already documents and tests customer/provider/admin roles, service discovery and moderation, availability inventory, transactional booking slot reservation, booking lifecycle history, authenticated Socket.IO events, provider live-location privacy, reviews, audit logs, customer marketplace UI, provider/admin workflows, durable notification inbox, Redis/BullMQ reliability, Razorpay order/refund flows, Jest integration coverage, Playwright browser journeys, and a Render staging Blueprint. The current feature branch adds customer-initiated rescheduling with provider approval, transactional inventory replacement, history, and participant notifications.

The latest verified GitHub Actions run should be treated as evidence only for the commit and checks shown on the Actions page. A green CI run does not prove a hosted staging deployment, production readiness, payment integration, or multi-instance scalability.

## Priority roadmap

### P0 — Operational foundation (before adding revenue-critical features)

1. **Shared infrastructure and resilience**
   - Add Redis-backed distributed rate limits and Socket.IO adapter before running multiple API instances.
   - Add a background worker and durable queue (for example BullMQ) for email, SMS/push delivery, cleanup, and retryable integrations.
   - Add bounded retries, exponential backoff, dead-letter handling, job dashboards, and idempotency keys.
   - Define health/readiness checks, graceful shutdown, database connection limits, and queue failure behavior.

2. **Observability and production operations**
   - Structured JSON logs with request/correlation IDs and redaction of secrets, tokens, payment data, and precise location.
   - OpenTelemetry traces across HTTP, database, queue, and realtime boundaries.
   - Metrics for booking conversion, booking conflicts, API latency/error rate, queue lag, notification delivery, and payment reconciliation.
   - Dashboards, actionable alerts, service-level objectives, incident runbooks, backup verification, and restore drills.

3. **Security and account trust**
   - MFA/passkeys for provider and admin accounts; secure recovery and session/device management.
   - Provider legal/business profile and credential metadata submission, admin approve/reject review, validity expiry, private evidence upload, file-signature validation, ClamAV scanning, private S3-compatible storage, short-lived admin preview URLs, and audited evidence access are implemented on the feature branch. Uploads remain disabled until private object storage and ClamAV are configured in the target environment.
   - Centralized authorization policy tests, admin step-up authentication, abuse reporting, and security event alerts.
   - Data export/deletion workflows, retention schedules, consent records, and access logging for sensitive data.

### P1 — Marketplace depth and trust

4. **Advanced discovery and provider matching**
   - Geospatial service areas and radius/coverage search with indexed location queries.
   - Provider availability-aware ranking using service fit, distance, response time, verified skills, completion rate, and customer ratings.
   - Transparent ranking explanations and customer controls; avoid opaque or discriminatory ranking.
   - Saved providers, favorites, recently viewed services, and comparison.

5. **Provider business workspace**
   - Organization accounts with owner, manager, dispatcher, and technician roles.
   - Team member invitations, scoped permissions, technician skills, working hours, leave, service territories, and workload calendar.
   - Dispatch board with assign/reassign, capacity constraints, appointment windows, and escalation for unaccepted jobs.
   - Provider performance reports and configurable operating hours.

6. **Customer communication and retention**
   - In-app notification center with read state and preferences.
   - Email/SMS/push notifications through queued, retryable delivery with delivery status.
   - Booking reminders, arrival notifications, and customer/provider message thread scoped to a booking.
   - In-app live booking pop-up preference is implemented per account; durable inbox history remains available when pop-ups are disabled. Remaining work: email/SMS/push templates, localization, quiet hours, channel-specific opt-outs, and abuse/report controls.

7. **Booking lifecycle improvements**
   - Customer rescheduling with atomic release-and-reserve semantics and a 12-hour cutoff is implemented on `main`; approval rechecks availability inside a MongoDB transaction. Remaining work: configurable policies, customer/provider messaging, and calendar integration.
   - Recurring bookings, waitlists, cancellation policies, no-show tracking, and provider/customer dispute workflow.
   - Attachments and before/after service evidence with private access, malware scanning, and retention rules.
   - Booking SLA timers and escalation policies.

### P2 — Payments and business operations

8. **Payments, refunds, and provider payouts**
   - Integrate a payment provider behind a gateway abstraction; choose the provider based on target geography and compliance.
   - Server-created payment intents/orders, signed webhook verification, idempotent processing, and immutable payment ledger entries.
   - Support authorization/capture where appropriate, refunds, partial refunds, cancellations, chargebacks, and reconciliation.
   - Provider payout onboarding, payout holds, settlement reports, and auditable payout status.
   - Never store raw card data. Keep payment state separate from booking state and reconcile webhook events against provider APIs.

9. **Pricing and growth tools**
   - Coupons, referral credits, service bundles, subscriptions/memberships, and campaign attribution.
   - Versioned price quotes with tax/fee breakdowns and expiry; customer confirmation before price changes.
   - Configurable cancellation/no-show fees with clear customer disclosure and refund rules.
   - Fraud/abuse limits and promotion budget controls.

10. **Disputes and service quality**
    - Case management with evidence, messages, deadlines, resolution reasons, and role-scoped access.
    - Refund/credit decisions with approval thresholds and audit history.
    - Provider quality signals, repeat-issue detection, review moderation, and appeals.
    - Post-service CSAT/NPS surveys and quality trend dashboards.

### P3 — Intelligence and scale

11. **Operational intelligence**
    - Demand heatmaps, provider capacity forecasts, cancellation patterns, service-level performance, and revenue reporting.
    - Exportable, permission-scoped reports with timezone/currency correctness.
    - Data warehouse/event pipeline only when reporting volume and product needs justify it.

12. **Assistive AI (human-controlled)**
    - Natural-language service discovery and booking assistance grounded in live catalog and availability data.
    - Provider job summaries and suggested schedules based on explicit constraints.
    - Support-agent case summaries and knowledge retrieval with citations to internal policy.
    - AI must not autonomously approve providers, change prices, issue refunds, make sensitive eligibility decisions, or expose private customer data. Log model actions and require human confirmation for consequential actions.

13. **Platform scale and integrations**
    - Tenant isolation for service businesses, organization-level billing, configurable roles, and per-tenant settings.
    - Versioned public API, scoped API keys, webhook subscriptions, delivery retries, and developer documentation.
    - Load testing, capacity planning, database index reviews, caching strategy, and multi-region design only when measured demand requires it.

## Suggested delivery order and acceptance gates

| Delivery | Scope | Required evidence before moving on |
| --- | --- | --- |
| 0 | CI green, staging deployment, secrets configured, smoke test, manual role journeys | Successful GitHub Actions run, healthy staging API/database, verified CORS, documented rollback |
| 1 | Redis rate limits + Socket.IO adapter | Multi-instance tests proving shared limits and cross-instance private event delivery |
| 2 | Queue + notification center | Retry/idempotency tests, dead-letter visibility, preference/opt-out tests |
| 3 | Provider verification + organization/team model | RBAC matrix, audit tests, document access controls, tenant isolation tests |
| 4 | Geospatial discovery + matching | Query/index explain plans, ranking tests, privacy and fairness review |
| 5 | Booking reschedule request/approval | Replica-set integration tests for slot replacement, conflict handling, role ownership, and notification history |
| 6 | Payments, refunds, payouts | Signed webhook tests, replay/idempotency tests, reconciliation reports, sandbox certification |
| 7 | Observability and analytics | Trace coverage, dashboards, alerts, SLOs, incident and restore drills |
| 8 | AI-assisted workflows | Evaluation set, privacy review, grounded outputs, human approval and audit trail |

## What makes this project interview-worthy

Demonstrate a few deep, verifiable engineering problems rather than a long list of shallow screens:

- Atomic reservation under concurrent booking attempts and rescheduling without double-booking or releasing the original slot prematurely.
- Idempotent payment and webhook processing with reconciliation.
- Multi-tenant authorization and organization-scoped data isolation.
- Reliable asynchronous notifications with retries and dead-letter handling.
- Multi-instance realtime delivery without leaking private booking events.
- Geospatial search with measured query plans.
- End-to-end observability, incident response, and tested backup restoration.

For every delivered capability, include architecture decisions, API contract, data model/index rationale, threat model, automated tests, screenshots or a demo, and operational runbook. Keep this roadmap updated as features move from proposed to implemented and verified.
