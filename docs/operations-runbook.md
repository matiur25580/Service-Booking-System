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

## Administrator authenticator recovery

The application does not currently issue backup codes or support self-service MFA reset. If an administrator loses the authenticator device:

1. Open an incident/ticket and verify the administrator's identity through an independent, previously approved channel. Do not rely only on the signed-in browser session.
2. Obtain approval from a second trusted repository/platform owner before changing the account.
3. In a controlled maintenance window, remove the affected account's adminMfaSecretEncrypted, adminMfaPendingSecretEncrypted, adminMfaPendingExpiresAt, adminMfaEnabledAt, and adminMfaChallengeHash fields; increment authVersion by one; and revoke every active RefreshSession for that user.
4. Record the operator, approver, account ID, incident reference, timestamp, and reason in the organization's external incident/audit system. Never copy the TOTP secret into the ticket.
5. Require the administrator to sign in, enroll a new authenticator, and verify a fresh MFA challenge before restoring privileged production access.

Keep ADMIN_MFA_ENCRYPTION_KEY stable and backed up in the secret manager. Rotating or losing this key makes existing encrypted TOTP secrets unreadable; schedule a coordinated re-enrollment and key rotation rather than changing it ad hoc. TOTP enrollment is currently opt-in per administrator, so production release owners must verify that every production administrator is enrolled before treating MFA as enforced.
