# Service Booking System

A full-stack local services marketplace connecting customers with independent service providers.

> **Current status:** Phases 1–9 have implementation commits, including transactional bookings, real-time tracking, reviews, admin moderation, automated Jest coverage, authentication rate limits, and a GitHub Actions CI workflow. CI execution and live database/browser integration checks must still be verified.

## Technology

- **Frontend:** Next.js App Router, JavaScript, Tailwind CSS
- **Backend:** Node.js, Express.js
- **Database:** MongoDB, Mongoose
- **Real-time:** Socket.IO with JWT-authenticated user rooms and booking events
- **Authentication:** JWT access tokens held in memory and rotating HttpOnly refresh-token cookies
- **Authorization:** Role-based access control (RBAC)
- **Maps:** Leaflet and OpenStreetMap
- **Testing:** Jest
- **API tooling:** Postman
- **Deployment target:** Render

## Product roles

- **Customer:** discover services, book providers, track bookings, and review completed work.
- **Provider:** manage profile, services, pricing, availability, and booking status.
- **Admin:** manage categories, review provider service listings, verify providers, and moderate platform activity.

## Repository structure

.
├── client/                 # Next.js frontend
├── server/
│   └── src/
│       ├── config/
│       ├── controllers/
│       ├── middlewares/
│       ├── models/
│       ├── routes/
│       ├── utils/
│       └── validators/
├── docs/
└── package.json            # npm workspaces

## Local setup

Requirements: Node.js 20+, npm 10+, and MongoDB configured as a replica set for transaction support.

    git clone https://github.com/matiur25580/Service-Booking-System.git
    cd Service-Booking-System
    npm install
    cp server/.env.example server/.env
    cp client/.env.example client/.env.local

Set MONGODB_URI, CLIENT_URL, and a unique JWT_ACCESS_SECRET in server/.env. Then run:

    npm run dev
    npm test\n    npm run test:ci

Frontend: http://localhost:3000  
API: http://localhost:5000  
Health: http://localhost:5000/api/v1/health

## API overview

Base URL: /api/v1

| Feature | Main endpoints |
| --- | --- |
| Authentication | /auth/register, /auth/login, /auth/refresh, /auth/logout, /auth/me |
| Categories | GET/POST /categories, PATCH/DELETE /categories/:id |
| Services | GET /services, GET /services/:id, GET /services/mine, POST/PATCH/DELETE /services |
| Availability | GET/POST /availability, GET /availability/mine, DELETE /availability/:id |
| Bookings | POST /bookings, GET /bookings/mine, PATCH /bookings/:id/status, PUT/GET/DELETE /bookings/:id/location |\n| Reviews | POST /reviews, GET /reviews?serviceId=... or ?providerId=... |\n| Admin | GET /admin/dashboard, GET /admin/users; PATCH /services/:id/moderation |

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
- Login, registration, and refresh endpoints have per-process rate limits; use a shared rate-limit store before horizontally scaling the API.\n- Run integration, socket authorization, location privacy, and concurrency tests before production deployment.

## Development roadmap

1. Project foundation and architecture — implementation committed; runtime checks pending
2. Authentication, refresh tokens, and RBAC — implementation committed; runtime checks pending
3. Service catalog, categories, search, filters, and moderation — implementation committed; runtime checks pending
4. Provider availability and transactional booking engine — initial API implementation committed; transaction/concurrency tests pending
5. Socket.IO server authentication, private user rooms, and booking-created/status-updated events — implementation committed; runtime verification pending
6. Frontend authentication UI, refresh-cookie restoration, protected account page, and Socket.IO session integration — implementation committed; runtime verification pending
7. Provider live location sharing, customer-only tracking map, and location privacy controls — implementation committed; runtime verification pending
8. Booking history, reviews, and admin dashboard
9. Automated validation tests, auth rate limiting, CI workflow, and production readiness checklist — implementation committed; CI execution and staging verification pending

## Live location tracking

- Providers can explicitly start GPS sharing from **My bookings** while a booking is `on_the_way` or `in_progress`.
- Customers can open **Track provider** from their own active booking to view the latest position on an OpenStreetMap map.
- The browser requests geolocation permission; production must use HTTPS.
- Location updates are rate-limited in the browser, delivered to the booking customer over Socket.IO, and considered stale after two minutes.
- Providers can stop sharing; the last saved coordinates are deleted. Coordinates are also cleared when a booking is completed, cancelled, or rejected.
- The API verifies booking ownership and role for every location operation. A customer cannot query another customer’s booking location.

## Frontend authentication

- Visit `/register` to create a customer or provider account and `/login` to sign in.
- `/account` is protected by the client auth state and redirects unauthenticated visitors to login.
- The frontend attempts refresh-cookie restoration on app load; refresh/logout requests include credentials and must originate from the configured `CLIENT_URL`.
- Access tokens stay in memory and are passed to Socket.IO; they are not persisted in localStorage or sessionStorage.
- Set `NEXT_PUBLIC_API_URL` in `client/.env.local` to the API origin (default `http://localhost:5000`).
- Public registration cannot create admin accounts. Provision admins through a trusted administrative process.

## Documentation

- Architecture: docs/architecture.md
- Database design: docs/database-design.md
- API documentation: docs/api-documentation.md


## Reviews and administration

- Customers can submit one 1–5 star review after a booking is completed. The server verifies booking ownership and completion; a unique booking index prevents duplicate reviews.
- Public review endpoints provide paginated service/provider feedback and aggregate ratings.
- Admins can open `/admin` to see platform totals, average rating, recent bookings, pending service moderation, and the moderation audit trail.
- Admin APIs expose a paginated user directory, dashboard statistics, and moderation audit logs. Service approvals/rejections are recorded with the acting admin and service metadata. Service moderation remains available through the admin-only service moderation endpoint.
\n\n## Continuous integration and production readiness\n\n- GitHub Actions runs the backend Jest suite with coverage and builds the Next.js client on pushes and pull requests targeting `main`.\n- Run `npm run test:ci` locally to execute Jest in CI mode with coverage.\n- Authentication endpoints have dedicated login, registration, and refresh rate limits. The default in-memory store is not shared between API instances.\n- Review [docs/production-readiness.md](docs/production-readiness.md) before staging or production deployment.\n- CI currently does not provision MongoDB or run transaction, Socket.IO, or browser end-to-end tests.\n