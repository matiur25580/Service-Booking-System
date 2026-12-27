# Production Readiness Checklist

This checklist is the release gate for the Service Booking System. A successful CI run is necessary, but it does not replace a staging deployment and real integration tests.

## Environment and secrets

- [ ] Set `NODE_ENV=production`.
- [ ] Set `MONGODB_URI` to a production MongoDB deployment.
- [ ] Use a MongoDB replica set or sharded cluster; booking transactions require transaction support.
- [ ] Set `CLIENT_URL` to the exact HTTPS frontend origin.
- [ ] Set a unique, cryptographically random `JWT_ACCESS_SECRET` (at least 32 random bytes); never reuse the example value.
- [ ] Set `JWT_ACCESS_EXPIRES_IN` to the approved short access-token lifetime.
- [ ] Set `ADMIN_MFA_ENCRYPTION_KEY` to a unique 32-byte hex key generated with `openssl rand -hex 32`; keep it stable and backed up in the secret manager.
- [ ] Configure the frontend `NEXT_PUBLIC_API_URL` to the HTTPS API origin.
- [ ] Keep secrets in the hosting provider's secret/environment settings, never in Git.

## API and security

- [ ] Confirm HTTPS is enforced at the hosting edge; browser geolocation requires a secure context.
- [ ] Verify CORS allows only the intended frontend origin and credentials.
- [ ] Keep Helmet enabled and request body size limits in place.
- [ ] Verify login, registration, refresh, and provider-location rate limits in staging.
- [ ] Configure a private Redis service and set REDIS_URL before running multiple API instances. Authentication, registration, refresh, and provider-location rate-limit counters then use a shared Redis store; without REDIS_URL, the fallback is process-local and suitable only for single-process development.
- [ ] Confirm admin registration is disabled and admin accounts are provisioned through a trusted process.
- [ ] Verify every administrator completes mandatory TOTP enrollment on first login; confirm unenrolled and legacy admin access/refresh sessions cannot reach admin routes.
- [ ] Verify ten recovery codes are shown only once, stored as hashes, individually single-use, and audited when consumed; verify rotation requires the current password plus a fresh TOTP code and invalidates the previous set.
- [x] Implement dedicated dual-control administrator MFA recovery endpoints with three distinct identities, dedicated operator grants, password + single-use TOTP step-up, 30-minute expiry, atomic MFA reset, auth-version increment, refresh-session revocation, and audit events. CI must pass on the release SHA.
- [ ] Provision named `admin:mfa-recovery` operators through the approved audited access-management process; verify no ordinary admin receives this grant by default.
- [ ] Approve independent identity-verification channels and rehearse success, rejection, expiry, replay, concurrent approval, transaction rollback, session revocation, and forced re-enrollment in staging with disposable accounts before production use.
- [ ] Obtain security-owner sign-off and document operator roster, incident escalation, audit retention, and rollback.
- [ ] Verify customer/provider/admin authorization for every protected route.
- [ ] Confirm refresh cookies are HttpOnly, Secure in production, and use the configured SameSite policy.
- [ ] Review logs to ensure passwords, access tokens, refresh tokens, and sensitive location data are never logged.
- [ ] Define a retention policy for provider location and admin audit data.

## Database and booking integrity

- [ ] Confirm all production indexes exist, including unique availability slot and review-per-booking indexes.
- [ ] Verify the replica-set-backed API integration suite passes in CI.
- [ ] Test two concurrent booking requests for the same slot; only one must succeed.
- [ ] Test transaction rollback when any slot in a multi-slot booking is unavailable.
- [ ] Test slot release on cancellation and provider rejection.
- [ ] Test reschedule request ownership, 12-hour cutoff, provider approval/rejection, customer withdrawal, and concurrent slot conflicts. Confirm approval atomically reserves the new slots and releases the original slots while a conflict leaves the original appointment unchanged.
- [ ] Verify provider GPS updates are rate-limited per provider/booking and use a shared store in multi-instance deployments.
- [ ] Test refresh-token rotation and revoked-session rejection.
- [ ] Configure automated backups and verify a restore procedure.

## Frontend and realtime

- [ ] Run the production Next.js build.
- [ ] Test login, refresh restoration, logout, and protected navigation in a real browser.
- [ ] Test provider location permission denial, sharing, stopping, reconnecting, and stale-location handling.
- [ ] Verify Socket.IO rooms only deliver private booking events to the intended customer/provider.
- [ ] Verify a user's live booking pop-up preference persists across sessions and disabling it does not remove durable inbox history.
- [ ] Run and verify the real Socket.IO integration suite: authenticated handshakes, token expiry disconnect, private room membership, participant-only booking events, customer-only location events, and disconnect cleanup.
- [ ] Verify multi-instance event delivery after configuring the Redis Socket.IO adapter in staging; the CI Redis integration test verifies two local server instances, but hosted staging still needs its own check.
- [ ] Confirm map tiles and geolocation work over HTTPS.

## Release and observability

- [ ] Wait for the GitHub Actions CI workflow to pass on the release commit.
- [ ] Deploy to staging before production.
- [ ] Run API smoke tests and browser end-to-end booking tests against staging.
- [ ] Verify health endpoint: `GET /api/v1/health`.
- [ ] Configure uptime/error monitoring and alerting.
- [ ] Document rollback steps and confirm a previous deployment can be restored.

## Current automation scope

GitHub Actions runs the backend Jest suite with coverage and builds the Next.js frontend on pushes and pull requests targeting `main`. The Jest suite includes replica-set-backed API integration checks for booking concurrency, cancellation/rejection slot release, reschedule approval/rejection/withdrawal and transactional slot replacement, provider-location ownership, location rate limits, and location clearing. Unit tests verify private realtime event routing helpers. The backend Jest suite includes real Socket.IO authentication tests and, when REDIS_URL is supplied, Redis-backed integration checks for shared rate-limit counters across two Express instances and private-room event delivery across two Socket.IO servers. CI still does not deploy the application or verify hosted staging behavior, Redis failover under load, or production capacity.


## Staging smoke-test command

After deploying the API and configuring its environment, run the lightweight remote checks from the repository root:

```bash
STAGING_API_URL=https://your-api-host.example STAGING_CLIENT_URL=https://your-frontend-host.example npm run test:staging
```

The script verifies the API health payload, MongoDB connectivity, the configured frontend CORS origin with credentials, and rejection of an untrusted origin. It does not create data or authenticate as a user. Replace the example hostnames with the actual staging origins; do not commit secrets or real environment values.


## Enterprise hardening and payment release gates

Redis/BullMQ reliability, health probes, request logging, payment integration, and operational assets are merged into `main`. The following checks remain release gates and are not production sign-off:
- [ ] Verify the new `/health/live` and `/health/ready` probes in CI and on staging. Configure the host health check to use `/api/v1/health/ready`.
- [ ] Confirm JSON request logs and `x-request-id` correlation in the hosted log service. Logs intentionally omit query strings, headers, bodies, cookies, tokens, and GPS coordinates.
- [ ] Run the new responsive and keyboard-navigation Playwright checks at 320, 360, 375, 390, 768, 1024, and 1280 CSS pixels. These checks are not a substitute for a full WCAG 2.2 AA audit with assistive technology.
- [ ] Configure Actions secrets `STAGING_API_URL` and `STAGING_CLIENT_URL`, then manually run `.github/workflows/staging-smoke.yml`.
- [ ] Provision Atlas backup/PITR policy and complete a restore drill using `server/scripts/backup-restore-drill.sh` against a separate disposable target. Record actual RPO/RTO and verify restored application reads.
- [ ] Configure a log/metrics/alerting provider and route test alerts to an on-call recipient. Structured request logs and readiness probes alone do not constitute full monitoring.
- [ ] Set a unique METRICS_TOKEN, scrape /api/v1/health/metrics over HTTPS, and verify per-instance request rate, 5xx ratio, latency, in-flight requests, and process memory dashboards. See [observability and alerting](observability.md).
- [ ] Configure Razorpay Test Mode credentials (`RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`) in staging only.
- [ ] Configure the Razorpay Test Mode webhook at `/api/v1/payments/webhook` for `payment.authorized`, `payment.captured`, `payment.failed`, `order.paid`, and `refund.processed`.
- [ ] Run a real test checkout and verify the matching order/payment in the Razorpay Test Dashboard.
- [ ] Verify full refunds on customer cancellation and provider rejection, including duplicate webhook deliveries, pending refunds, failed refund retry, and late capture after cancellation.
- [ ] Complete staging payment integration tests and verify gateway amount/currency against stored booking values before considering live mode.
- [ ] Review the [Razorpay payment integration guide](payment-integration.md). Payment order creation, Checkout verification, signed webhook handling, and full-refund initiation are implemented on `main`; actual sandbox transaction/webhook verification remains pending. Provider payouts and split settlements are intentionally not implemented.

See [operations runbook](operations-runbook.md) for health probes, log hygiene, alert thresholds, staging verification, and backup/restore operations.


## Provider verification release gates

- [ ] Verify provider-only submission and admin-only review authorization in staging.
- [ ] Confirm approval/rejection updates the provider account and audit record atomically.
- [ ] Verify expired credentials and expired approval windows no longer produce a public verified badge.
- [ ] Establish the operational process and evidence sources administrators use to validate credentials with issuing authorities.
- [ ] Before accepting identity-document uploads, configure private object storage, short-lived signed access, file type/size validation, malware scanning, access audit events, and retention/deletion policy. The current release stores credential metadata only and must not be represented as document upload/identity-proof automation.
