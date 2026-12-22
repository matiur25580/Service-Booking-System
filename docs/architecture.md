# System Architecture

## Initial architecture

The application is organized as an npm-workspaces monorepo:

- `client/`: Next.js App Router frontend.
- `server/`: Express API, MongoDB access, and Socket.IO real-time gateway.
- `docs/`: architecture, data model, and API decisions.

## Runtime boundaries

The browser communicates with the Express API over versioned HTTP endpoints under `/api/v1`. Authentication and authorization will be enforced by the API, not only by frontend route guards.

Socket.IO runs on the same HTTP server as Express. It authenticates each connection with the short-lived access JWT, checks the current active user and role, and joins the connection to a private server-derived user room. When REDIS_URL is configured, each API instance uses the Socket.IO Redis adapter so private-room broadcasts reach connected participants on every instance. Booking notifications use a MongoDB transactional outbox: booking state and its notification event are committed in the same transaction. BullMQ workers deliver pending outbox events with bounded exponential retries; exhausted jobs are marked `dead_letter` in MongoDB, and a recovery scan re-enqueues pending records if Redis enqueueing was interrupted. Workers emit through the Socket.IO Redis adapter, so one claimed job can reach participants connected to any API instance. Delivery is at-least-once at the server-side Socket.IO publish boundary; the outbox `delivered` state means the event was emitted by the worker, not acknowledged by a recipient device. Clients should treat event IDs as idempotency keys and reconcile missed events through the booking REST endpoints. Booking state remains persisted in MongoDB; socket events are notifications, not the source of truth.

Authentication, registration, refresh, and provider-location rate limits use Redis-backed stores when REDIS_URL is configured. This shares counters across instances. Without Redis, the application intentionally uses process-local defaults for single-process development; horizontal scaling must not be enabled until shared Redis is provisioned.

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
