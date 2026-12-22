# Service Booking System

A full-stack local services marketplace connecting customers with independent service providers.

> **Current status:** Phases 1–14 have implementation commits. Phase 11 adds customer-facing service discovery, service details, availability selection, and booking requests. Phase 13 adds a provider workspace for service submissions, availability publishing, and booking management, plus provider/admin Playwright browser journeys. Phase 14 adds per-provider/booking GPS update rate limits, cancellation/rejection slot-release integration checks, location privacy tests, and private realtime event-routing tests. Phase 10 adds replica-set-backed API integration coverage for authentication, service moderation, booking concurrency, booking lifecycle, reviews, and admin audit data. GitHub Actions and live runtime results must still be checked independently.

## Technology

- **Frontend:** Next.js App Router, JavaScript, Tailwind CSS
- **Backend:** Node.js, Express.js
- **Database:** MongoDB, Mongoose
- **Real-time:** Socket.IO with JWT-authenticated user rooms and booking events
- **Authentication:** JWT access tokens held in memory and rotating HttpOnly refresh-token cookies
- **Authorization:** Role-based access control (RBAC)
- **Maps:** Leaflet and OpenStreetMap
- **Testing:** Jest, Supertest, mongodb-memory-server replica set, Playwright Chromium
- **API tooling:** Postman
- **Deployment target:** Render

## Product roles

- **Customer:** discover services, book providers, track bookings, and review completed work.
- **Provider:** manage profile, services, pricing, availability, and booking status.
- **Admin:** manage categories, review provider service listings, verify providers, and moderate platform activity.

## Repository structure

```text
.
├── client/                 # Next.js frontend
├── server/
│   ├── src/
│   │   ├── config/
│   │   ├── controllers/
│   │   ├── middlewares/
│   │   ├── models/
│   │   ├── routes/
│   │   ├── utils/
│   │   └── validators/
│   └── tests/               # Jest unit and API integration tests
├── docs/
└── package.json             # npm workspaces
```

## Local setup

Requirements: Node.js 20+, npm 10+, and MongoDB configured as a replica set for transaction support.

```bash
git clone https://github.com/matiur25580/Service-Booking-System.git
cd Service-Booking-System
npm install
cp server/.env.example server/.env
cp client/.env.example client/.env.local
```

Set `MONGODB_URI`, `CLIENT_URL`, and a unique `JWT_ACCESS_SECRET` in `server/.env`. Then run:

```bash
npm run dev
npm test
npm run test:ci
npm run build --workspace=client
npx playwright install chromium
npm run test:e2e
```

The integration suite starts its own single-node MongoDB replica set through mongodb-memory-server; a separate local MongoDB instance is not required to run Jest integration tests.

Frontend: http://localhost:3000  
API: http://localhost:5000  
Health: http://localhost:5000/api/v1/health

## API overview

Base URL: `/api/v1`

| Feature | Main endpoints |
| --- | --- |
| Authentication | `/auth/register`, `/auth/login`, `/auth/refresh`, `/auth/logout`, `/auth/me` |
| Categories | `GET/POST /categories`, `PATCH/DELETE /categories/:id` |
| Services | `GET /services`, `GET /services/:id`, `GET /services/mine`, `POST/PATCH/DELETE /services` |
| Availability | `GET/POST /availability`, `GET /availability/mine`, `DELETE /availability/:id` |
| Bookings | `POST /bookings`, `GET /bookings/mine`, `PATCH /bookings/:id/status`, location endpoints |
| Reviews | `POST /reviews`, `GET /reviews?serviceId=...` or `?providerId=...` |
| Admin | `GET /admin/dashboard`, `GET /admin/users`, `GET /admin/audit-logs` |

Service discovery supports text search, category/provider filters, currency-aware price filters, sorting, and pagination. New service listings require admin approval.

## Booking design

- Providers publish availability for an active service in 15-minute units.
- Service durations must be multiples of 15 minutes.
- Booking creation reserves every required consecutive slot and creates the booking in one MongoDB transaction.
- A unique provider/start-time index prevents duplicate availability inventory; a unique booking slot index is a second reservation guard.
- Concurrent booking attempts cannot both commit the same slots.
- Customer cancellation and provider rejection release reserved slots transactionally.
- Booking transitions are role-checked and recorded in status history.

**MongoDB requirement:** multi-document transactions require a replica set or sharded cluster. A standalone MongoDB instance does not support this workflow.

## Security and engineering notes

- Public registration cannot create admin accounts.
- Access tokens should remain in memory; refresh tokens are HttpOnly cookies and only their hashes are stored.
- Validate request bodies, path parameters, and query strings before controller execution.
- Provider ownership is checked in database queries, not trusted from request payloads.
- Never rely on client-side availability checks to prevent double booking.
- Socket.IO authenticates the access token during the handshake and joins only a server-derived private user room.
- Booking events are emitted only after the MongoDB transaction commits; MongoDB remains the source of truth.
- Provider GPS sharing is opt-in, scoped to an owned active booking, visible only to that booking customer, and cleared when sharing stops or the booking ends.
- Login, registration, refresh, and provider GPS update endpoints have per-process rate limits; use a shared Redis-backed rate-limit store before horizontally scaling the API.

## Testing and CI

- Unit tests cover validators and role authorization.
- The API integration suite uses Supertest and an ephemeral MongoDB replica set.
- The replica-set-backed integration suite covers customer/provider registration, refresh-token rotation and replay rejection, admin-only service approval, audit-log creation, simultaneous booking attempts, provider booking transitions, duplicate-review prevention, cancellation/rejection slot release, provider-location ownership, location rate limits, and location clearing.
- Realtime unit tests verify booking event delivery targets only the relevant private user rooms and provider-location events target only the booking customer.
- GitHub Actions runs the Jest suite with coverage, builds the Next.js frontend, and executes Playwright customer, provider, and admin browser journeys on pushes and pull requests targeting `main`.
- The Playwright suite uses mocked API responses and covers marketplace search, booking submission/conflict recovery, provider service submission, availability publication, booking confirmation, and admin service approval/audit visibility.
- Real authenticated Socket.IO handshakes, multi-instance event delivery, and a deployed staging environment remain unverified. The location rate limiter currently uses an in-memory per-process store.

Run:

```bash
npm run test:ci
npm run build --workspace=client
```

## Development roadmap

1. Project foundation and architecture
2. Authentication, refresh tokens, and RBAC
3. Service catalog, categories, search, filters, and moderation
4. Provider availability and transactional booking engine
5. Socket.IO authentication, private user rooms, and booking events
6. Frontend authentication and account session
7. Provider live location sharing and customer tracking map
8. Reviews, admin dashboard, and moderation audit
9. Validation tests, authentication rate limits, CI workflow, and production readiness
10. Replica-set-backed API integration tests for critical business journeys
11. Customer marketplace browsing, service details, availability selection, and booking request UI
12. Playwright Chromium end-to-end tests for customer marketplace journeys
13. Provider workspace and provider/admin browser workflow tests
14. GPS update rate limits, private realtime event routing tests, location privacy, and booking slot-release integration tests

Implementation is committed for these phases. Runtime verification remains dependent on a successful local or GitHub Actions test/build run and staging checks.

## Live location tracking

- Providers can explicitly start GPS sharing from **My bookings** while a booking is `on_the_way` or `in_progress`.
- Customers can open **Track provider** from their own active booking to view the latest position on an OpenStreetMap map.
- The browser requests geolocation permission; production must use HTTPS.
- Location updates are rate-limited in the browser, delivered to the booking customer over Socket.IO, and considered stale after two minutes.
- Providers can stop sharing; the last saved coordinates are deleted. Coordinates are also cleared when a booking is completed, cancelled, or rejected.
- The API verifies booking ownership and role for every location operation.

## Customer marketplace

- Visit `/services` to browse active approved service listings. Search by text, filter by category and currency, sort by newest or price, and paginate results.
- Open a service detail page to view the provider, price, duration, and available start times.
- Select a date within the next seven days and an available start time. The interface checks for a complete contiguous 15-minute slot window matching the service duration before allowing a booking request.
- Booking creation is customer-only and is revalidated atomically by the API. Successful requests appear in `/account/bookings`; provider confirmation is still required.
- Availability can change between viewing and submission. The API remains authoritative and the interface reports conflicts so the customer can choose another time.

## Frontend authentication

- Visit `/register` to create a customer or provider account and `/login` to sign in.
- `/account` is protected by the client auth state and redirects unauthenticated visitors to login.
- The frontend attempts refresh-cookie restoration on app load; refresh/logout requests include credentials and must originate from the configured `CLIENT_URL`.
- Access tokens stay in memory and are passed to Socket.IO; they are not persisted in localStorage or sessionStorage.
- Set `NEXT_PUBLIC_API_URL` in `client/.env.local` to the API origin (default `http://localhost:5000`).
- Public registration cannot create admin accounts. Provision admins through a trusted administrative process.

## Documentation

- Architecture: [docs/architecture.md](docs/architecture.md)
- Database design: [docs/database-design.md](docs/database-design.md)
- API documentation: [docs/api-documentation.md](docs/api-documentation.md)
- Production readiness: [docs/production-readiness.md](docs/production-readiness.md)
- Testing strategy: [docs/testing-strategy.md](docs/testing-strategy.md)
- Enterprise product roadmap: [docs/enterprise-product-roadmap.md](docs/enterprise-product-roadmap.md)
- Enterprise quality scorecard: [docs/enterprise-quality-scorecard.md](docs/enterprise-quality-scorecard.md)


## Browser end-to-end testing

- Playwright Chromium tests cover customer service discovery/search, the authenticated service availability-to-booking journey, and recovery from a booking conflict.
- Browser tests mock the API at the network boundary; they do not require a live MongoDB database or real accounts.
- Install browsers with `npx playwright install chromium`, then run `npm run test:e2e --workspace=client`.
- GitHub Actions installs Chromium and runs the browser suite after the backend Jest suite and frontend production build.
- These tests verify the customer marketplace UI journey; provider/admin browser coverage, real Socket.IO delivery, and staging smoke tests remain outstanding.


## Realtime integration verification

The backend test suite includes real Socket.IO client/server integration coverage for authenticated WebSocket handshakes, rejected and expired credentials, private user-room membership, participant-only booking events, customer-only provider-location events, and disconnect cleanup. These tests run locally and in CI; they do not replace multi-instance Redis-adapter verification or a hosted staging smoke test.


## Staging smoke checks

After deploying the API and frontend to staging, verify the health endpoint, database connectivity, and CORS configuration:

```bash
STAGING_API_URL=https://your-api-host.example STAGING_CLIENT_URL=https://your-frontend-host.example npm run test:staging
```

This command performs read-only HTTP checks and does not create test accounts or bookings. It requires the API and frontend staging origins to be supplied explicitly.


## Render staging deployment

A Render Blueprint is provided in `render.yaml` for separate staging API and Next.js services. Before deploying, configure a staging MongoDB Atlas replica-set URI and the exact frontend/API HTTPS origins in the Render Dashboard. Follow [the Render staging deployment guide](docs/render-staging-deployment.md); do not commit environment secrets.
