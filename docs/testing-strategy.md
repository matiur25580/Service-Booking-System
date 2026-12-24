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


## Provider and admin browser workflows

The provider workspace is available at `/provider` for authenticated provider accounts and is linked from the account page. It supports:

- Submitting a service listing with category, description, price, currency, and a 15-minute-aligned duration; new listings remain pending until admin moderation.
- Publishing a future availability window for an active service; the API expands the window into 15-minute slots and rejects overlaps.
- Reviewing customer bookings and advancing valid provider transitions (confirm, on the way, start, complete) or rejecting pending requests.

The additional Playwright suite verifies provider service submission, availability publication, booking confirmation, and admin service approval with an audit-log entry. API responses are mocked at the browser boundary, so these tests verify frontend workflows and request behavior—not database transactions or actual server authorization. Those remain covered by API integration tests and must also be exercised in staging.


## Realtime, location privacy, and reservation safety

The booking integration suite now also exercises:

- Customer cancellation and provider rejection each release every reserved slot, with slot state checked directly in MongoDB.
- A provider can publish a location only through the authenticated provider route while the booking is trackable; only the owning customer can retrieve it.
- A different customer cannot retrieve another customer's provider coordinates.
- Provider GPS updates are limited to 12 requests per minute per provider/booking key; the thirteenth request in the same window is rejected with HTTP 429.
- Stopping location sharing clears the stored coordinates and subsequent customer reads return 404.

`booking-events.test.js` verifies booking events target only the customer/provider private user rooms, provider location events target only the customer room, and booking status payloads do not include provider coordinates.

Rate limits use a Redis-backed store when REDIS_URL is configured and fall back to express-rate-limit's process-local store only for single-process development. Configure shared Redis before running multiple API instances. These helper tests are complemented by `socket.integration.test.js`, which starts a real Socket.IO server over an ephemeral HTTP server and connects real `socket.io-client` clients. It verifies valid and rejected credentials, inactive-user rejection, token-expiry disconnect, server-derived private room membership, participant-only booking events, customer-only provider-location events, and room cleanup after disconnect. The suite uses an ephemeral MongoDB replica set for real user lookups; it does not prove hosted staging behavior. The separate Redis integration suite verifies two-node event fanout and BullMQ outbox delivery.


## Real Socket.IO integration tests

Run the real transport/authentication suite with:

```bash
npm test --workspace=server -- --runInBand socket.integration.test.js
```

The test suite uses WebSocket transport and an ephemeral HTTP server. It does not mock Socket.IO server behavior or user lookup. It verifies the server-side authentication middleware and room/event isolation. Multi-instance delivery still requires a shared Socket.IO adapter (for example, Redis) and a separate multi-node staging test.


## Staging smoke tests

`npm run test:staging` runs `server/scripts/staging-smoke-test.js` against explicitly supplied `STAGING_API_URL` and `STAGING_CLIENT_URL`. It checks the public health response, MongoDB connectivity, credentialed CORS for the intended frontend, and that an untrusted origin receives no CORS grant. It is a deployment smoke check, not a substitute for authenticated booking journeys or browser E2E tests.


## Redis distributed integration tests

The Redis integration suite is enabled when CI or a developer environment supplies `REDIS_URL`. It starts two independent Express applications with the same Redis rate-limit namespace and verifies that their request counters are shared. It also starts two independent authenticated Socket.IO servers with separate Redis publisher/subscriber connections and verifies that a private user-room event emitted by the second server reaches a client connected to the first server. A BullMQ integration journey persists an outbox event, queues it on one API node, and verifies delivery to a socket connected to another node plus the durable outbox state in MongoDB. This verifies server-side event publication, not acknowledgement by a recipient device. Exhausted retries are retained as `dead_letter` outbox records for operational review.

Run with a reachable Redis instance:

```bash
REDIS_URL=redis://127.0.0.1:6379 npm test --workspace=server -- --runInBand redis.integration.test.js
```

The test uses an ephemeral MongoDB replica set for the Socket.IO authentication lookup. It does not validate Redis failover, network partitions, TLS/ACL configuration, hosted Redis latency, or production load. Ordinary Jest tests deliberately retain process-local rate-limit stores unless they explicitly opt into the Redis integration helper.


## Responsive and keyboard accessibility smoke coverage

`accessibility-responsive.spec.js` adds deterministic browser checks for the login form:
- common mobile, tablet, and desktop viewport widths from 320px to 1280px;
- no horizontal document overflow;
- visible, correctly associated email/password labels;
- sequential keyboard navigation through the back link, form fields, and submit button.

These are regression smoke tests, not a full WCAG 2.2 AA audit. Before release, run an automated axe scan and manual keyboard/screen-reader review across customer, provider, and admin workflows, including dialogs, maps, validation errors, color contrast, focus visibility, reduced motion, and touch target sizing.


## Provider verification evidence

- The provider verification integration suite uses a MongoDB replica set and verifies provider-only uploads, admin-only document access, audited reads, clean-document approval gating, and the existing verification approval lifecycle. The storage/scanner adapter is mocked in this suite so tests do not require cloud credentials or a running ClamAV daemon.
- `provider-verification-security.test.js` verifies file-signature rejection and fail-closed behavior when the malware scanner is not configured.
- `client/e2e/provider-verification.spec.js` verifies the provider upload UI with API responses mocked at the browser boundary. This does not replace the API integration tests or a staging test against real private storage and ClamAV.
- Before production release, verify public bucket access is blocked, scanner outage blocks uploads, signed preview URLs expire after 60 seconds, and object deletion/retention procedures work in the selected storage provider.
