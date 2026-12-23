# Service Booking System

A real-time, role-based local services marketplace and field-service coordination platform. It connects customers with independent professionals while giving providers and administrators purpose-built workspaces for bookings, availability, service quality, and operational oversight.

> **Project status & evidence boundary** — The repository contains implemented customer, provider, and admin workflows, transactional booking controls, authenticated Socket.IO events, provider location sharing, reviews, moderation, audit records, Redis/BullMQ distributed reliability, durable notifications, Razorpay order/refund workflows, and transactional booking rescheduling. CI success does not prove a hosted staging deployment or a real Razorpay Test Mode transaction. CI success is not the same as a verified hosted staging deployment. The dashboard images below are explicitly illustrative concepts, not screenshots captured from a running deployment.

## Contents

- [Product vision](#product-vision)
- [Core capabilities](#core-capabilities)
- [Role-based workspaces](#role-based-workspaces)
- [Architecture and technology](#architecture-and-technology)
- [Repository structure](#repository-structure)
- [Booking integrity and lifecycle](#booking-integrity-and-lifecycle)
- [Real-time events and location privacy](#real-time-events-and-location-privacy)
- [Security and trust](#security-and-trust)
- [Testing and quality engineering](#testing-and-quality-engineering)
- [Illustrative dashboard gallery](#illustrative-dashboard-gallery)
- [Local development](#local-development)
- [Environment configuration](#environment-configuration)
- [API overview](#api-overview)
- [Deployment and operations](#deployment-and-operations)
- [Enterprise roadmap](#enterprise-roadmap)
- [Known limitations and verification status](#known-limitations-and-verification-status)
- [Documentation](#documentation)
- [Contributing](#contributing)

## Product vision

The platform is designed around three connected experiences:

1. **Marketplace experience:** customers discover approved local services, compare providers, choose available time slots, and submit booking requests.
2. **Provider operations:** professionals manage service listings, pricing, working hours, booking requests, job progress, and optional live location sharing.
3. **Platform governance:** administrators manage categories, moderate service listings, review users and providers, and inspect audit activity.

The product separates the customer-facing marketplace from provider operational workflows. MongoDB is the source of truth for booking state; real-time events communicate changes but do not replace persisted records.

## Core capabilities

### Customer marketplace
- Browse active, approved service listings.
- Search by text and filter by category, provider, currency, and price.
- Sort and paginate service results.
- Inspect service details, provider information, price, duration, and available start times.
- Submit a booking request after selecting a valid available time.
- View booking history and status progression.
- Request a new appointment time for a confirmed booking; the provider approves or declines, with atomic slot replacement on approval.
- Track a provider during eligible active bookings when the provider has explicitly enabled location sharing.
- Submit a review for completed work, subject to API-side eligibility and duplicate-review rules.

### Provider workspace
- Manage provider profile and service listings.
- Submit new services for administrative moderation.
- Maintain service pricing and duration.
- Publish weekly availability windows.
- Review incoming bookings and perform permitted lifecycle transitions.
- Submit business and credential details plus scanned private PDF/JPEG/PNG evidence for admin verification; monitor approval, rejection, and expiry status. Evidence uploads require private S3-compatible storage and a reachable ClamAV scanner; the API fails closed until configured.
- Review and approve or decline customer reschedule requests without losing the original appointment reservation.
- Start and stop GPS sharing for eligible active bookings.
- Review booking activity and earnings summary surfaces where available in the UI.

### Admin and governance
- Manage service categories and platform users.
- Review and approve or reject provider service submissions.
- Review provider credential metadata, approve/reject trust requests, and set verification validity periods with an audit trail.
- Access dashboard summaries and audit-log records.
- Enforce role-specific access at the API boundary.
- Keep privileged admin account provisioning outside public registration.

### Distributed reliability and payment operations
- Redis-backed shared rate limits and Socket.IO Redis adapter for multi-instance deployments.
- MongoDB transactional notification outbox with BullMQ workers, bounded retries, exponential backoff, dead-letter state, and pending-event recovery.
- Durable participant-scoped notification inbox with unread counts, mark-read operations, and per-account live pop-up preferences.
- Razorpay Test Mode integration: server-priced orders, Checkout signature verification, signed webhook processing, duplicate-event protection, and full-refund workflow.
- Payment and notification workflows include idempotency and reconciliation boundaries.

**Delivery boundary:** outbox `delivered` means server-side Socket.IO publication, not recipient-device acknowledgement or display. Razorpay credentials, webhook setup, and a real Test Mode transaction must be configured and verified in staging before any production payment release.

## Role-based workspaces

| Role | Primary responsibilities | Access principle |
| --- | --- | --- |
| Customer | Discover services, book, view own bookings, track eligible active booking, review completed work | Own customer resources only |
| Provider | Manage own profile/services/availability, handle assigned bookings, share location for eligible bookings | Ownership checked by the API |
| Admin | Moderate listings, manage platform records, inspect audit activity | Privileged routes require admin authorization |

The frontend may guide users to the appropriate workspace, but authorization is always enforced by backend middleware and resource-level ownership checks.

## Architecture and technology

| Layer | Technology | Responsibility |
| --- | --- | --- |
| Web application | Next.js 16 App Router, React 19, JavaScript | Marketplace, account, provider and admin experiences |
| Styling | Tailwind CSS 4 | Responsive UI styling |
| API | Node.js, Express.js | Versioned REST endpoints and business rules |
| Data | MongoDB, Mongoose | Users, services, availability, bookings, reviews, audit data |
| Authentication | JWT access token + rotating refresh cookie | Short-lived API access and session renewal |
| Authorization | Role-based access control | Customer/provider/admin permissions |
| Real-time | Socket.IO | Authenticated private booking and location events |
| Maps | Leaflet, OpenStreetMap | Provider location visualization |
| Validation | Zod | Request body, parameter, and query validation |
| Testing | Jest, Supertest, mongodb-memory-server, Playwright | Unit, API integration, and browser journey verification |
| Delivery | GitHub Actions, Render Blueprint | CI checks and staging infrastructure definition |
| Reliability | Redis, Socket.IO Redis adapter, BullMQ | Shared limits, multi-instance events, durable outbox delivery |
| Payments | Razorpay | Server-priced orders, signed webhooks, full-refund workflow (Test Mode staging verification required) |

### High-level request flow

```text
Browser (Next.js)
   |  HTTPS REST + authenticated Socket.IO
   v
Express API  ---- request validation / authentication / RBAC
   |
   +---- MongoDB (source of truth, transactions, unique indexes)
   |
   +---- Redis (shared rate limits + Socket.IO adapter)
   |
   +---- BullMQ worker (durable notification outbox delivery)
   |
   +---- Razorpay API (orders, payment verification, refunds)
```

## Repository structure

```text
.
├── client/                         # Next.js App Router application
│   ├── src/app/                    # Customer, provider, admin and auth routes
│   ├── src/components/             # Shared UI and authentication components
│   └── src/lib/                    # API and client utilities
├── server/
│   ├── src/
│   │   ├── config/                 # Database, environment and service config
│   │   ├── controllers/            # HTTP request handlers
│   │   ├── middlewares/            # Auth, RBAC, validation and security
│   │   ├── models/                 # Mongoose data models
│   │   ├── routes/                 # Versioned API route definitions
│   │   ├── utils/                  # Shared domain and event helpers
│   │   └── validators/              # Zod request schemas
│   ├── tests/                      # Jest and API integration tests
│   └── scripts/                    # Operational and staging scripts
├── docs/                           # Architecture, testing, operations, roadmap
│   └── assets/dashboard/            # Clearly labelled illustrative dashboard SVGs
├── .github/workflows/              # CI workflow
├── render.yaml                     # Render staging Blueprint
└── package.json                    # npm workspaces and root scripts
```

## Booking integrity and lifecycle

Booking correctness is a core domain requirement, not a frontend-only availability check.

1. Providers publish availability in 15-minute units for active services.
2. Service durations must be multiples of 15 minutes.
3. Booking creation identifies the complete consecutive slot window required by the service.
4. Slot reservation and booking creation occur in one MongoDB transaction.
5. Unique indexes protect provider/time inventory and booking-slot reservation.
6. Concurrent requests for the same inventory cannot both commit successfully.
7. Customer cancellation and provider rejection release reserved slots transactionally.
8. Role-checked state transitions are recorded in booking status history.

Typical lifecycle:

`pending → confirmed → on_the_way → in_progress → completed`

Cancellation and provider rejection are handled through separate permitted transitions. The API remains authoritative when availability changes between browsing and booking submission.

**Database requirement:** multi-document transactions require a MongoDB replica set or sharded cluster. A standalone MongoDB server is not sufficient.

## Real-time events and location privacy

### Booking events
- Socket.IO authenticates connections using the short-lived access JWT.
- The server derives private user-room membership from the authenticated user; clients cannot choose another user's room.
- Booking events target the relevant customer/provider participants.
- MongoDB remains the source of truth, and clients can reconcile missed updates through REST endpoints.

### Provider location
- Sharing is explicitly initiated by the provider for an eligible owned booking in `on_the_way` or `in_progress`.
- Only the customer associated with that booking can receive the location event.
- Location is treated as stale after two minutes.
- The provider can stop sharing; saved coordinates are cleared.
- Coordinates are cleared when the booking completes, is cancelled, or is rejected.
- Browser geolocation requires user permission and production HTTPS.

### Notification delivery boundary
Notification records are written to a MongoDB outbox in the booking transaction and delivered through a worker. Retries and dead-letter state improve recovery, but a Socket.IO emit is not proof that a recipient device displayed the message. The durable notification inbox stores booking and reschedule events with unread state. Device-level delivery acknowledgement and customer-controlled notification preferences remain future enhancements.

## Security and trust

- Public registration cannot create administrator accounts.
- Access tokens remain in memory; refresh tokens use HttpOnly cookies and stored token hashes.
- Refresh-token rotation and replay rejection are covered by automated tests.
- CORS is configured for the intended frontend origin with credentials.
- Helmet and request-size limits provide baseline HTTP hardening.
- Zod validates request bodies, parameters, and query strings before controller execution.
- Provider ownership is verified in database queries, not trusted from request payloads.
- Sensitive booking and location events use server-derived private rooms.
- Location visibility is restricted to the customer on the active booking.
- Authentication and location endpoints use shared Redis counters when `REDIS_URL` is configured; the process-local fallback is for single-process development.
- Secrets belong in environment configuration or a secret manager, never in source control or README examples.

**Production hardening still recommended:** provider identity/credential verification, stronger abuse and fraud controls, security monitoring, dependency/SBOM policy, external penetration testing, and documented data-retention procedures. Administrator MFA is mandatory in the application; production still requires verifying the encryption key, enrolling every admin, and rehearsing trusted-operator recovery.

## Testing and quality engineering

### Backend
- Jest unit tests cover validators, authorization, and event-routing helpers.
- Supertest API integration tests use an ephemeral MongoDB replica set through mongodb-memory-server.
- Integration coverage includes authentication and refresh rotation, service moderation, audit creation, booking concurrency, booking lifecycle, durable customer/provider notification history, unread counts, mark-read ownership isolation, mark-all-read, duplicate-review prevention, slot release, reschedule approval/rejection/withdrawal and competing-slot conflicts, provider-location ownership, rate limits, and location clearing.
- Real Socket.IO client/server tests cover authenticated handshakes, expired/rejected credentials, private-room membership, participant-only booking events, customer-only location events, and disconnect cleanup.
- Redis integration tests cover cross-instance rate limits, multi-node Socket.IO fanout, and BullMQ outbox delivery when a Redis test service is configured.

### Frontend
- Next.js production build is part of CI.
- Playwright Chromium covers customer marketplace and booking journeys plus provider/admin workflows.
- Browser tests mock API responses at the network boundary; they verify UI behavior, not hosted database connectivity.

### CI
GitHub Actions runs backend Jest coverage, the frontend production build, and customer/provider/admin Playwright journeys on relevant pushes and pull requests targeting `main`.

Run the local checks:

```bash
npm run test:ci
npm run build --workspace=client
npx playwright install chromium
npm run test:e2e
```

## Illustrative dashboard gallery

The following 12 screens are **conceptual UI illustrations created for product communication**. They use synthetic sample content and are not captured from a live application, do not prove that every shown metric or interaction is currently implemented, and should not be presented as production screenshots. They are arranged in a single vertical column for easy reading.

### 01 — Customer marketplace
A discovery-first landing workspace helps customers find relevant local professionals through service categories, search, featured providers, and clear service entry points.

![Illustrative customer marketplace dashboard](docs/assets/dashboard/01-marketplace.svg)

### 02 — Service details and booking
A focused service page brings provider context, pricing, duration, ratings, date selection, and available slots together so customers can make an informed booking request.

![Illustrative service details and booking dashboard](docs/assets/dashboard/02-service-detail.svg)

### 03 — Customer booking hub
A single booking workspace groups upcoming and completed requests, highlights status progression, and makes the next customer action easy to understand.

![Illustrative customer bookings dashboard](docs/assets/dashboard/03-customer-bookings.svg)

### 04 — Provider overview
A provider command view summarizes daily workload, booking volume, earnings indicators, and the upcoming schedule without mixing customer and admin responsibilities.

![Illustrative provider overview dashboard](docs/assets/dashboard/04-provider-overview.svg)

### 05 — Provider service management
A structured catalog table makes service categories, pricing, and moderation states scannable while keeping listing maintenance in the provider workspace.

![Illustrative provider services dashboard](docs/assets/dashboard/05-provider-services.svg)

### 06 — Availability management
A weekly schedule interface communicates working days and time windows clearly, helping providers publish predictable availability for the booking engine.

![Illustrative provider availability dashboard](docs/assets/dashboard/06-availability.svg)

### 07 — Booking operations board
A status-oriented board gives operational teams a quick view of pending, confirmed, en-route, and in-progress work across the booking lifecycle.

![Illustrative booking operations dashboard](docs/assets/dashboard/07-booking-operations.svg)

### 08 — Live provider tracking
A booking-scoped map concept keeps the customer informed about an active provider journey while emphasizing controlled sharing and update freshness.

![Illustrative live tracking dashboard](docs/assets/dashboard/08-live-tracking.svg)

### 09 — Admin command center
An executive overview concept brings marketplace activity, booking trends, user growth, and provider activity into one governance-oriented workspace.

![Illustrative admin overview dashboard](docs/assets/dashboard/09-admin-overview.svg)

### 10 — Service moderation queue
A moderation queue concept supports consistent listing review, approval, rejection, and quality control before services appear in the public marketplace.

![Illustrative moderation dashboard](docs/assets/dashboard/10-moderation.svg)

### 11 — User and provider management
A role-aware administration view makes account state and provider verification easier to inspect, supporting trust and controlled platform access.

![Illustrative users and providers dashboard](docs/assets/dashboard/11-users-providers.svg)

### 12 — Audit and reliability overview
A reliability concept surfaces API/worker health, event history, and notification queue states. These are proposed observability surfaces, not a claim that a live monitoring console is already deployed.

![Illustrative audit and reliability dashboard](docs/assets/dashboard/12-audit-reliability.svg)

## Local development

### Requirements
- Node.js 20.19.0 or later
- npm 10 or later
- MongoDB replica-set URI for transaction-backed application workflows
- Playwright Chromium for browser tests

### Install

```bash
git clone https://github.com/matiur25580/Service-Booking-System.git
cd Service-Booking-System
npm ci
cp server/.env.example server/.env
cp client/.env.example client/.env.local
```

Configure the required environment values before starting the app.

### Run

```bash
npm run dev
```

- Frontend: http://localhost:3000
- API: http://localhost:5000
- Health: http://localhost:5000/api/v1/health
Liveness: http://localhost:5000/api/v1/health/live
Readiness: http://localhost:5000/api/v1/health/ready

### Useful scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start API and frontend in development |
| `npm run dev:server` | Start the Express API |
| `npm run dev:client` | Start the Next.js frontend |
| `npm test` | Run backend Jest tests |
| `npm run test:ci` | Run backend tests with CI coverage settings |
| `npm run build --workspace=client` | Build the frontend for production |
| `npm run test:e2e` | Run Playwright browser journeys |
| `npm run test:staging` | Run read-only staging smoke checks |

## Environment configuration

Never commit real credentials. Use local `.env` files for development and the hosting provider's secret environment settings for staging/production.

| Variable | Location | Purpose |
| --- | --- | --- |
| `MONGODB_URI` | API | MongoDB replica-set connection string |
| `JWT_ACCESS_SECRET` | API | High-entropy access-token signing secret |
| `JWT_ACCESS_EXPIRES_IN` | API | Access-token lifetime (example: `15m`) |
| `ADMIN_MFA_ENCRYPTION_KEY` | API | 32-byte hexadecimal AES-256-GCM key for encrypted administrator TOTP secrets |
| `CLIENT_URL` | API | Exact allowed frontend origin for CORS |
| `NEXT_PUBLIC_API_URL` | Frontend | API origin, without the `/api/v1` suffix |
| `REDIS_URL` | API | Private Redis/Valkey connection URL for shared limits, Socket.IO adapter, and BullMQ |

The frontend API client appends `/api/v1` to `NEXT_PUBLIC_API_URL`. Do not include that suffix in the environment value. Redis is optional for single-process development; do not horizontally scale the API until a shared private Redis endpoint is configured. Generate the administrator MFA key with `openssl rand -hex 32`, keep it stable in a secret manager, and never commit the real value. Every administrator must complete authenticator enrollment at first login; ten one-time recovery codes are issued once and stored as hashes. Administrators can rotate them after password and TOTP verification.

## API overview

Base path: `/api/v1`

| Domain | Representative endpoints |
| --- | --- |
| Authentication | `/auth/register`, `/auth/login`, `/auth/refresh`, `/auth/logout`, `/auth/me` |
| Categories | `GET/POST /categories`, `PATCH/DELETE /categories/:id` |
| Services | `GET /services`, `GET /services/:id`, `GET /services/mine`, service create/update/delete |
| Availability | `GET/POST /availability`, `GET /availability/mine`, `DELETE /availability/:id` |
| Bookings | `POST /bookings`, `GET /bookings/mine`, status, reschedule request/response/withdrawal, and location endpoints |
| Notifications | `GET /notifications`, `GET /notifications/unread-count`, `PATCH /notifications/:id/read`, `PATCH /notifications/read-all` |
| Reviews | `POST /reviews`, `GET /reviews?serviceId=...`, provider review query |
| Admin | `GET /admin/dashboard`, `GET /admin/users`, `GET /admin/audit-logs` |

See [API documentation](docs/api-documentation.md) for detailed request and response contracts.

## Deployment and operations

A Render Blueprint is provided in `render.yaml` for separate staging API and frontend services. The Blueprint does not provision MongoDB Atlas or Redis.

Before staging deployment:
1. Configure a MongoDB replica-set database and secure `MONGODB_URI` in the hosting dashboard.
2. Set the exact frontend origin in API `CLIENT_URL`.
3. Set the API origin in frontend `NEXT_PUBLIC_API_URL`.
4. Configure a private `REDIS_URL` before enabling multi-instance behavior.
5. Review the proposed Blueprint resources and environment keys.
6. Deploy only after the authorized project owner explicitly approves the deployment.
7. Run the read-only staging smoke test and verify real customer/provider/admin flows.

Example smoke check:

```bash
STAGING_API_URL=https://your-api-host.example \
STAGING_CLIENT_URL=https://your-frontend-host.example \
npm run test:staging
```

The smoke test checks health, database connectivity, and CORS behavior. It does not create accounts or bookings.

## Enterprise roadmap

The roadmap prioritizes dependable booking operations and trust before adding complexity.

| Priority | Capability | Why it matters | Status |
| --- | --- | --- | --- |
| P0 | Staging readiness, secrets, health checks, recovery runbooks | Establish a verifiable release foundation | In progress / blocked by external configuration |
| P0 | Redis shared limits, multi-node Socket.IO, durable notification outbox | Improve distributed reliability | Merged into main; staging Redis verification remains |
| P0 | Queue metrics, dead-letter review/replay, replay audit consistency, tracing, alerting | Make background delivery supportable | Queue metrics and guarded replay merged; transactional replay audit and failure-safe metrics handling under review; tracing and external alert routing remain planned |
| P0 | Booking-create idempotency, transactional record persistence, atomic webhook claims | Prevent duplicate booking effects and concurrent webhook processing | Implemented; staging verification pending |
| P1 | Durable notification inbox API, unread state, recipient isolation and idempotent read operations | Recover booking history after missed real-time events | Implemented; device acknowledgement and preferences remain planned |
| P1 | Provider verification, credential expiry, trust and safety workflows | Improve marketplace quality and customer confidence | Planned |
| P1 | Booking reschedule request/approval with transactional slot replacement | Support schedule changes without double-booking or losing the original slot | Merged into main; backend integration, frontend build, and browser CI passed |
| P1 | Disputes, cancellation policy, service evidence and support cases | Support real-world service operations | Planned |
| P1 | Fine-grained permissions, admin MFA, session/device management | Strengthen privileged access | Mandatory first-login TOTP enrollment, login challenge, single-use hashed recovery codes, and re-authenticated recovery-code rotation implemented; trusted-operator recovery runbook and device/session management remain operational follow-ups |
| P2 | Razorpay order verification, signed webhooks, idempotent full refunds | Enable commercial transactions safely | Implemented; real Test Mode verification pending |
| P2 | Provider payouts, immutable financial ledger, reconciliation and settlement reports | Support provider settlements safely | Planned |
| P2 | Provider performance analytics, SLA reporting, cohort and demand insights | Improve operational decisions | Planned |
| P2 | Multi-region readiness, backup restore drills, capacity tests and SLOs | Prepare for scale with measurable reliability | Planned |
| P3 | Multi-tenancy for business accounts, teams, branches and scoped data access | Support larger service organizations | Planned |
| P3 | Smart scheduling and demand-aware recommendations with explainable rules | Reduce operational friction | Research / planned |

**Feature discipline:** roadmap items are not represented as implemented until code, automated tests, documentation, and verification evidence exist. Payments, payouts, identity verification, multi-tenancy, AI recommendations, and production observability are not currently claimed as complete.

## Known limitations and verification status

- Booking rescheduling and lifecycle transition policy are merged into `main` and covered by replica-set integration tests.
- Booking creation supports optional customer-scoped idempotency keys with a seven-day retention window; webhook event processing uses an atomic five-minute lease.
- A hosted staging deployment and live staging smoke test have not been verified.
- MongoDB staging credentials and connection configuration must be provided securely by the project owner.
- The illustrative dashboard gallery is not evidence of live UI implementation or production data.
- Playwright browser tests mock API responses; they do not prove live staging integration.
- Redis Free resources are not suitable as durable production queue infrastructure; confirm persistence, capacity, and paid-plan cost before production use.
- BullMQ outbox delivery is at-least-once at the server-side publish boundary; the durable inbox stores booking and reschedule history, but does not claim recipient-device acknowledgement.
- Provider payouts, expanded provider trust operations, full observability, and multi-tenant business accounts remain roadmap items. Provider identity metadata review and the private evidence upload/access workflow are implemented, but require private storage and malware-scanner configuration before uploads can be enabled in an environment. Razorpay Test Mode implementation exists, but a real staging transaction/webhook run remains pending.

## Documentation

- [Architecture](docs/architecture.md)
- [Database design](docs/database-design.md)
- [API documentation](docs/api-documentation.md)
- [Testing strategy](docs/testing-strategy.md)
- [Production readiness](docs/production-readiness.md)
- [Production operations runbook](docs/operations-runbook.md)
- [Payment and refund integration design](docs/payment-integration.md)
- [Render staging deployment guide](docs/render-staging-deployment.md)
- [Enterprise product roadmap](docs/enterprise-product-roadmap.md)
- [Enterprise quality scorecard](docs/enterprise-quality-scorecard.md)
- [Booking lifecycle and state transition model](docs/booking-lifecycle.md)
- [Idempotency and retry guarantees](docs/idempotency-and-retries.md)
- [Application threat model](docs/threat-model.md)
- [Provider verification evidence security](docs/provider-verification-security.md)
- [Contributor guide](CONTRIBUTING.md)
- [Security policy](SECURITY.md)

Repository automation: Dependabot dependency updates, CodeQL security analysis, structured issue templates, and a pull request engineering checklist.

## Contributing

1. Create a focused feature branch from the latest agreed base.
2. Keep API authorization and validation server-side.
3. Add tests for business rules, permission boundaries, concurrency, and failure cases.
4. Update relevant documentation and environment examples.
5. Run backend tests, frontend production build, and browser tests.
6. Include evidence and known limitations in the pull request.
7. Never commit secrets, real customer data, or production credentials.

---

Built as an enterprise-oriented engineering portfolio project: reliability, security, booking correctness, and evidence-backed delivery take priority over feature count.
