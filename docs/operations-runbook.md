# Production Operations Runbook

This runbook describes the operational controls required before the Service Booking System is used with real customers. A documented procedure is not proof that an external service has been configured or that a drill has passed.

## 1. Deployment topology

- Run the API as a stateless service behind HTTPS.
- Use MongoDB Atlas on a replica set or sharded cluster; booking transactions require transaction support.
- Configure a private Redis/Valkey service before horizontal API scaling. The candidate branch uses Redis for shared rate limits, Socket.IO fanout, and BullMQ.
- Keep the BullMQ worker lifecycle independent from web request handling when scaling workers. Avoid running more than one competing worker process per API replica without capacity planning.
- Keep the Next.js frontend and API origins explicit and use least-privilege service credentials.

## 2. Health probes

- Liveness: `GET /api/v1/health/live` answers whether the Node process is running. It must not fail merely because a dependency is temporarily unavailable.
- Readiness: `GET /api/v1/health/ready` returns HTTP 200 only when MongoDB is connected and, when REDIS_URL is configured, Redis is ready. Route traffic away from instances returning 503.
- Legacy health: `GET /api/v1/health` remains for compatibility; use readiness for deployment gates.

## 3. Structured logs and correlation

API request logs are JSON and include request ID, method, path (without query string), status, and duration. The response includes `x-request-id`. Pass this ID to support staff when investigating an issue.

Never log:
- Authorization or Cookie headers, access/refresh tokens, passwords, webhook secrets, or payment credentials.
- Full payment webhook payloads or cardholder data.
- Provider GPS coordinates or precise customer addresses.
- Request query strings where they may contain personal data.

Forward application logs to a retained log service. Set access controls and retention periods. Add alerting for sustained 5xx rates, readiness failures, Redis disconnects, worker failures, and dead-letter growth.

## 4. Suggested initial alerts

Tune thresholds after observing real traffic; these are starting points, not established SLOs.

| Signal | Initial alert condition | Response |
| --- | --- | --- |
| API 5xx | >2% for 5 minutes or >10/min | Check correlated request IDs, recent deploy, database and Redis |
| Readiness | 3 consecutive failures per instance | Remove instance from traffic; inspect MongoDB/Redis |
| Queue failures | Any job enters dead-letter state | Inspect event/job IDs, retry safely, verify inbox state |
| Queue backlog | Oldest pending event >5 minutes | Check worker capacity, Redis health, MongoDB outbox scan |
| Booking conflicts | Sudden spike above baseline | Check slot inventory, duplicate requests, index health |
| Webhook failures | Any signature failure spike or repeated 5xx | Check provider configuration and signature verification |
| Backup | Missed scheduled backup or failed restore drill | Escalate to database owner; do not claim recoverability |

## 5. Notification queue inspection and recovery

Use the admin-only queue endpoints documented in [Observability and alerting](observability.md). Start with the queue snapshot, then inspect dead-letter metadata and the associated application logs using the event's MongoDB ID. The list endpoint intentionally omits recipient IDs and notification payloads.

Before replaying a dead-letter event:
1. Confirm Redis and the notification worker are healthy.
2. Inspect the recorded error and correlated application logs.
3. Check the durable notification inbox and booking state.
4. Replay only when the underlying failure is transient or corrected.
5. Verify the event leaves dead-letter state and the expected inbox/real-time behavior is present.

Replay claim and administrator audit intent are committed together in a MongoDB transaction before queue scheduling. Concurrent requests can claim a dead-letter event only once. If BullMQ scheduling fails, the event is returned to dead-letter state and the audit entry remains as evidence of the attempt. Queue-metrics refresh is best-effort and must not reverse a successfully scheduled replay. Delivery remains at-least-once; do not interpret server-side publication as proof that a recipient device displayed the notification.

## 6. Backup and restore drill

Use Atlas automated backups/PITR where the selected cluster tier supports them. Define RPO and RTO with the service owner and document the retention policy. A successful backup job is not enough: periodically restore into a separate, disposable database and verify expected collections and representative records.

A manual archive-based drill is available:

```bash
MONGODB_URI='mongodb+srv://...' \
MONGODB_RESTORE_URI='mongodb+srv://...' \
MONGODB_SOURCE_DB='service_booking_system' \
MONGODB_RESTORE_DB='service_booking_restore_drill_20261222' \
bash server/scripts/backup-restore-drill.sh
```

The restore URI must target a separate disposable cluster/database with sufficient permissions. The script refuses identical source/target database names, does not drop target collections, writes a local compressed archive with restrictive file permissions, and verifies that restored collections/documents exist. Protect the archive with encryption and delete local copies according to the retention policy. Never store credentials or backups in Git.

Record the drill date, source snapshot/backup ID, target, elapsed time, collection/document counts, errors, and measured RPO/RTO. A drill is not complete until a human confirms application-level reads from the restored dataset.

## 7. Staging verification

Configure repository Actions secrets `STAGING_API_URL` and `STAGING_CLIENT_URL`, then manually run the **Staging smoke verification** workflow. It checks the API health payload, database connectivity, credentialed CORS for the intended frontend, and rejection of an untrusted origin.

After the read-only smoke check, use dedicated synthetic accounts to verify customer/provider/admin journeys, a concurrent booking conflict, cancellation and slot release, Redis-backed two-instance fanout, and notification recovery. The workflow does not deploy services, create test accounts, run payment transactions, or verify live GPS hardware.

## 8. Incident response and rollback

1. Identify affected service, start time, and customer impact.
2. Capture request IDs, deployment SHA, health state, queue depth, and dependency status.
3. Avoid copying secrets or personal data into tickets.
4. Roll back to the last known-good deployment when a release caused the incident.
5. For payment incidents, reconcile provider-side order/payment/refund state before changing local records.
6. For booking incidents, preserve booking and slot history; never manually delete inventory records to silence an alert.
7. Record timeline, root cause, remediation, and follow-up tests.

## 9. External prerequisites still requiring owner action

- Provision and secure staging MongoDB replica-set and Redis services.
- Configure Render services, domains, environment secrets, and network access.
- Configure a log/metrics/alerting provider and verify notifications reach an on-call recipient.
- Enable Atlas backup/PITR according to budget and retention requirements; perform and record a restore drill.
- Configure payment provider sandbox/live accounts, webhook secrets, refund permissions, and settlement reconciliation.
- Run real device/browser accessibility review and staging E2E tests.

## Administrator MFA recovery

The dual-control API is implemented and documented in [Trusted-Operator Recovery Design](admin-mfa-operator-recovery-design.md), but is not approved for production until named operators are provisioned, verification channels are approved, and staging rehearsal/security sign-off are complete. Do not use manual database changes.

The application requires administrators to complete TOTP enrollment before privileged access. Enrollment also issues ten recovery codes; the application stores hashes, displays the codes only once, and treats each code as single-use. Recovery-code rotation requires the current password and a fresh TOTP challenge, and invalidates the previous set.

### If an administrator still has a recovery code

1. Direct the administrator to use the application's supported recovery-code flow.
2. Treat each recovery code as a secret equivalent to a one-time authenticator credential. It must not be pasted into tickets, chat, email, or incident notes.
3. After successful recovery, require the administrator to enroll or confirm a working authenticator and rotate the remaining recovery codes from the authenticated security settings.
4. Verify the administrator can complete a fresh MFA challenge before restoring normal privileged work.

### If the administrator has lost both the authenticator and every unused recovery code

There is no self-service bypass for this situation. The trusted-operator API is available only to accounts explicitly granted `admin:mfa-recovery`; it must not be used in production until the platform/security owner approves the named operators and verification channels and a staging rehearsal has passed.

Until that procedure has been approved:
- Do not manually edit MFA fields, delete MFA secrets, change authentication versions, or delete refresh sessions based on an informal request.
- Open an incident and suspend the affected administrator's privileged access through an already-supported, audited account/session control. If no safe supported control is available, escalate to the platform owner and hosting/database security owner before taking action.
- Verify identity through an independent, pre-established channel and require approval from a second trusted operator.
- If the production gates are approved, use the dedicated `/api/v1/admin/security/mfa-recovery-requests` workflow: one operator creates the request with password + fresh TOTP and records the approved out-of-band verification method/incident reference; a different operator reviews and approves with their own password + fresh TOTP. The application atomically clears the target MFA state, increments `authVersion`, revokes refresh sessions, and records audit events. The target must complete mandatory TOTP enrollment again.
- Test success, rejection, expiry, replay, concurrent approval, transaction rollback, session revocation, and forced re-enrollment against disposable staging accounts. Review audit evidence and document operator roles, approvals, rollback, and emergency contacts before declaring the runbook complete.

Keep `ADMIN_MFA_ENCRYPTION_KEY` stable and backed up in the secret manager. Rotating or losing this key can make existing encrypted TOTP secrets unreadable; schedule a coordinated re-enrollment and key rotation rather than changing it ad hoc. Production release owners must verify that every production administrator has completed mandatory enrollment and safely stored their one-time recovery codes.
