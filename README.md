# Service Booking System

A real-time local services marketplace that connects customers with service providers such as electricians, plumbers, salons, and other local professionals.

> **Current status:** Phase 1 foundation, Phase 2 authentication/RBAC, and the initial Phase 3 service catalog API are implemented. Runtime and database integration testing remain to be completed locally.

## Technology

- **Frontend:** Next.js App Router, JavaScript, Tailwind CSS
- **Backend:** Node.js, Express.js
- **Database:** MongoDB, Mongoose
- **Real-time:** Socket.IO (planned)
- **Authentication:** JWT access tokens and rotating refresh tokens
- **Authorization:** Role-based access control (RBAC)
- **Maps:** Leaflet and OpenStreetMap (planned)
- **Testing:** Jest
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
```

## Local setup

Requirements: Node.js 20+, npm 10+, and MongoDB.

```bash
git clone https://github.com/matiur25580/Service-Booking-System.git
cd Service-Booking-System
npm install
cp server/.env.example server/.env
```

Set `MONGODB_URI`, `CLIENT_URL`, and a unique `JWT_ACCESS_SECRET` in `server/.env`. Then run:

```bash
npm run dev
npm test
```

Frontend: http://localhost:3000  
API: http://localhost:5000  
Health: http://localhost:5000/api/v1/health

## API overview

Base URL: `/api/v1`

### Authentication

| Method | Endpoint | Access | Purpose |
| --- | --- | --- | --- |
| POST | `/auth/register` | Public | Register customer/provider |
| POST | `/auth/login` | Public | Login |
| POST | `/auth/refresh` | Refresh cookie + trusted origin | Rotate refresh session |
| POST | `/auth/logout` | Refresh cookie + trusted origin | Revoke refresh session |
| GET | `/auth/me` | Authenticated | Current user |

### Categories

| Method | Endpoint | Access | Purpose |
| --- | --- | --- | --- |
| GET | `/categories` | Public | List active categories |
| POST | `/categories` | Admin | Create category |
| PATCH | `/categories/:id` | Admin | Update category |
| DELETE | `/categories/:id` | Admin | Deactivate category; blocked while active/pending services depend on it |

### Services

| Method | Endpoint | Access | Purpose |
| --- | --- | --- | --- |
| GET | `/services` | Public | Search and filter active services |
| GET | `/services/:id` | Public | Service details for active listing |
| GET | `/services/mine` | Provider | List own service listings |
| POST | `/services` | Provider | Create listing; starts in pending review |
| PATCH | `/services/:id` | Owning provider | Update own listing; resubmits for review |
| DELETE | `/services/:id` | Owning provider | Deactivate own listing |
| PATCH | `/services/:id/moderation` | Admin | Approve or reject listing |

Public listing query parameters: `q`, `category` (category slug), `providerId`, `minPrice`, `maxPrice`, `currency`, `page`, `limit`, and `sort` (`newest`, `price_asc`, `price_desc`). Price filtering/sorting requires an explicit currency so values in different currencies are never compared as if equivalent. Page size is capped at 50.

New or provider-edited services are not publicly visible until an admin approves them. Rejecting a listing requires a reason. Provider ownership is checked in the database query, not trusted from request payloads.

## Security and engineering notes

- Public registration cannot create admin accounts.
- Access tokens should remain in memory; refresh tokens are HttpOnly cookies and only their hashes are stored.
- Validate request bodies, path parameters, and query strings before controller execution.
- Keep business logic in controllers/services, not route definitions.
- Prevent double booking with atomic database operations and database indexes when the booking phase is implemented.
- Add integration tests for authorization and persistence before production deployment.

## Development roadmap

1. Project foundation and architecture — implemented
2. Authentication, refresh tokens, and RBAC — implementation committed; runtime tests pending
3. Service catalog, categories, search, filters, and moderation — initial API implementation committed; runtime tests pending
4. Provider availability and concurrency-safe booking engine
5. Socket.IO notifications and booking status updates
6. Provider live location and customer map view
7. Booking history, reviews, and admin dashboard
8. Automated integration tests, security hardening, deployment, and documentation

## Documentation

- [Architecture](docs/architecture.md)
- [Database design](docs/database-design.md)
- [API documentation](docs/api-documentation.md)
