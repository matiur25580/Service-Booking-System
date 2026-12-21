# System Architecture

## Initial architecture

The application is organized as an npm-workspaces monorepo:

- `client/`: Next.js App Router frontend.
- `server/`: Express API, MongoDB access, and Socket.IO real-time gateway.
- `docs/`: architecture, data model, and API decisions.

## Runtime boundaries

The browser communicates with the Express API over versioned HTTP endpoints under `/api/v1`. Authentication and authorization will be enforced by the API, not only by frontend route guards.

Socket.IO runs on the same HTTP server as Express. It authenticates each connection with the short-lived access JWT, checks the current active user and role, and joins the connection to a private server-derived user room. Booking events are emitted only after MongoDB transactions commit. Booking state remains persisted in MongoDB; socket events are notifications, not the source of truth. Clients reconcile missed events through the booking REST endpoints.

## Core roles

- Customer: discovers services and manages personal bookings.
- Provider: manages a provider profile, services, availability, and assigned bookings.
- Admin: moderates platform users, providers, services, and bookings.

## Important engineering decisions

1. Validate all untrusted request data at the API boundary.
2. Keep controllers thin and place business rules in service modules.
3. Enforce booking-slot uniqueness/atomic reservation in the database workflow to prevent double booking.
4. Derive permissions from authenticated server-side roles.
5. Never commit secrets; use environment variables and deployment secret stores.
6. Add automated tests around authorization, booking concurrency, and state transitions.
