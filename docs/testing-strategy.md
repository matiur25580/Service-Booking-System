# Testing Strategy

## Test layers

### Unit tests

Use Jest for deterministic, isolated tests of validators and middleware. Keep these tests fast and independent of external services.

### API integration tests

The `service-booking.integration.test.js` suite runs the real Express application against an ephemeral, single-node MongoDB replica set created by `mongodb-memory-server`. Supertest exercises HTTP routes without opening a public network port.

The replica set is intentional: booking and availability endpoints use MongoDB multi-document transactions, which a standalone in-memory MongoDB server cannot exercise.

The critical integration journey verifies customer/provider registration, refresh-token rotation and replay rejection, public admin-registration rejection, provider service submission, admin approval and audit log, concurrent booking attempts, provider booking lifecycle, review creation, duplicate-review rejection, and admin dashboard aggregates.

## Browser end-to-end tests

Playwright runs Chromium against the Next.js development server. The API is intercepted at the browser boundary, so these deterministic UI journeys do not require a running Express server, MongoDB, real user accounts, or paid external services.

The current browser suite verifies:

1. Customer opens the marketplace and searches approved services.
2. An authenticated customer loads service details, sees a complete contiguous availability window, submits a booking request, and reaches the bookings page.
3. A booking conflict is displayed, availability is refreshed, and the customer can retry.

Run locally:

```bash
npm install
npx playwright install chromium
npm run test:e2e --workspace=client
```

Playwright configuration starts the frontend automatically at `http://127.0.0.1:3000`. The test suite mocks `/api/v1/*` responses and blocks Socket.IO network connections to keep the browser journeys isolated and repeatable.

To inspect failures:

```bash
npm run test:e2e --workspace=client -- --headed
npm run test:e2e --workspace=client -- --debug
```

## CI

GitHub Actions installs Chromium, runs the backend Jest suite, builds the Next.js app, and executes the Playwright browser journeys. Browser test results are only verified when the corresponding workflow run completes successfully.

## Remaining gaps

The current Playwright suite is a focused customer marketplace journey, not full platform browser coverage. Still required:

- Provider registration, service creation, availability management, and booking status UI journeys.
- Admin moderation and audit-log browser journeys.
- Socket.IO private-room authorization and real event delivery.
- Provider-location access isolation, stale-location behavior, and stop-sharing cleanup.
- Cancellation/rejection slot release and transaction rollback under partial failure.
- Staging smoke tests against the actual hosted API and replica-set database.

Do not treat mocked browser tests or a successful API integration suite as proof of production readiness. Complete privacy, realtime, provider/admin, and staging checks before release.
