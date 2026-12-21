# Service Booking System

A real-time local services marketplace that connects customers with service providers such as electricians, plumbers, salons, and other local professionals.

> **Current status:** Phase 1 foundation and initial authentication module are implemented. Service discovery, booking, real-time updates, and tracking remain planned.

## Planned technology

- **Frontend:** Next.js App Router, JavaScript, Tailwind CSS
- **Backend:** Node.js, Express.js
- **Database:** MongoDB, Mongoose
- **Real-time:** Socket.IO
- **Authentication:** JWT with refresh-token flow
- **Authorization:** Role-based access control (RBAC)
- **Maps:** Leaflet and OpenStreetMap
- **Testing:** Jest
- **API tooling:** Postman
- **Deployment target:** Render

## Product roles

- **Customer:** discover services, book providers, track bookings, and review completed work.
- **Provider:** manage profile, services, pricing, availability, and booking status.
- **Admin:** verify providers, moderate services, manage users, and review platform activity.

## Repository structure

```text
.
├── client/                 # Next.js frontend
├── server/                 # Express API
│   └── src/
│       ├── config/
│       ├── middlewares/
│       ├── routes/
│       ├── utils/
│       ├── app.js
│       └── server.js
├── docs/
│   ├── architecture.md
│   ├── database-design.md
│   └── api-documentation.md
├── package.json            # npm workspaces
└── .gitignore
```

## Prerequisites

- Node.js 20 or newer
- npm 10 or newer
- A running MongoDB instance or MongoDB Atlas database

## Local setup

1. Clone the repository:

   ```bash
   git clone https://github.com/matiur25580/Service-Booking-System.git
   cd Service-Booking-System
   ```

2. Install all workspace dependencies from the repository root:

   ```bash
   npm install
   ```

3. Create the backend environment file:

   ```bash
   cp server/.env.example server/.env
   ```

4. Update `MONGODB_URI` in `server/.env` with your local or Atlas connection string.
5. Replace `JWT_ACCESS_SECRET` with a unique random secret of at least 32 characters. Never reuse a development secret in production.

5. Start frontend and backend together:

   ```bash
   npm run dev
   ```

   - Frontend: http://localhost:3000
   - API: http://localhost:5000
   - Health check: http://localhost:5000/api/v1/health

Run a workspace independently with `npm run dev:client` or `npm run dev:server`.

## Environment variables

| Variable | Description |
| --- | --- |
| NODE_ENV | Runtime environment |
| PORT | Express server port |
| CLIENT_URL | Allowed frontend origin for CORS |
| MONGODB_URI | MongoDB connection string |
| JWT_ACCESS_SECRET | Strong secret used to sign access tokens |
| JWT_ACCESS_EXPIRES_IN | Access-token lifetime, e.g. `15m` |

Never commit real credentials or production secrets.

## Development roadmap

1. Project foundation and architecture
2. Authentication, refresh tokens, and RBAC
3. Service catalog, categories, search, and filters
4. Provider availability and concurrency-safe booking engine
5. Socket.IO notifications and booking status updates
6. Provider live location and customer map view
7. Booking history, reviews, and admin dashboard
8. Automated tests, security hardening, deployment, and documentation

## Authentication API

Base path: `/api/v1/auth`

| Method | Endpoint | Access | Purpose |
| --- | --- | --- | --- |
| POST | `/register` | Public | Create a customer or provider account |
| POST | `/login` | Public | Verify credentials and issue tokens |
| POST | `/refresh` | Refresh cookie | Rotate refresh token and issue a new access token |
| POST | `/logout` | Refresh cookie | Revoke the current refresh session |
| GET | `/me` | Bearer access token | Return the authenticated account |

The access token is returned in the JSON response and should be sent as `Authorization: Bearer <token>`. The refresh token is stored in an HttpOnly, SameSite=Strict cookie; browser requests to auth endpoints must include credentials. Refresh tokens are opaque, stored only as SHA-256 hashes in MongoDB, rotated on refresh, and revocable on logout. Public registration cannot create admin accounts.

## Engineering principles

- Keep business logic out of route handlers.
- Validate request data and authorize every protected operation on the server.
- Treat database state as the source of truth; socket events only communicate committed changes.
- Prevent double booking with atomic database operations and appropriate indexes.
- Add tests for critical business rules and failure cases.
- Use small, descriptive commits.

## Documentation

- [Architecture](docs/architecture.md)
- [Database design](docs/database-design.md)
- [API documentation](docs/api-documentation.md)
