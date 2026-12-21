# Testing Strategy

## Test layers

### Unit tests

Use Jest for deterministic, isolated tests of validators and middleware. Keep these tests fast and independent of external services.

### API integration tests

The `service-booking.integration.test.js` suite runs the real Express application against an ephemeral, single-node MongoDB replica set created by `mongodb-memory-server`. Supertest exercises HTTP routes without opening a public network port.

The replica set is intentional: booking and availability endpoints use MongoDB multi-document transactions, which a standalone in-memory MongoDB server cannot exercise.

The critical integration journey verifies:

1. Customer and provider registration.
2. Refresh-token rotation and rejection of a replayed old refresh token.
3. Rejection of public admin registration.
4. Provider service submission and admin-only approval.
5. Admin moderation audit-log creation.
6. Concurrent requests for the same availability window; exactly one booking should be created.
7. Provider booking lifecycle: `confirmed → on_the_way → in_progress → completed`.
8. Review creation for a completed booking and duplicate-review rejection.
9. Admin dashboard aggregates after the completed booking and review.

## Run locally

Node.js 20+ and npm 10+ are required.

```bash
npm install
npm run test:ci
```

The integration suite downloads/starts its own MongoDB test binary on first run. The first execution may take longer and requires network access to obtain the MongoDB binary.

## Current gaps

The current suite is API integration coverage, not a complete browser end-to-end suite. The customer-facing service discovery and booking UI is not yet implemented as a full browser journey. The following still require dedicated tests:

- Socket.IO private-room authorization and event delivery.
- Provider-location access isolation, stale-location behavior, and stop-sharing cleanup.
- Cancellation/rejection slot release and transaction rollback under partial failure.
- Real-browser authentication and responsive UI journeys using Playwright.
- Staging smoke tests against the actual hosted API and replica-set database.

Do not treat a successful integration suite as proof of production readiness. Complete the remaining privacy, realtime, browser, and staging checks before release.
