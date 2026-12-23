# Application Threat Model

## Scope

This document records the principal trust boundaries and abuse cases for the Service Booking System. It is a working engineering artifact, not a penetration-test report or certification.

## Assets to protect

- User identity, password hashes, access tokens, and refresh sessions.
- Booking ownership, appointment times, and provider availability inventory.
- Payment order identifiers, payment state, webhook events, and refund state.
- Provider verification metadata and administrative audit history.
- Optional provider location during an eligible active booking.
- Notification inbox contents and private real-time events.
- Deployment credentials, database connection strings, and signing secrets.

## Actors and trust boundaries

| Actor / component | Trust level | Required controls |
| --- | --- | --- |
| Anonymous browser | Untrusted | Public endpoint rate limits, strict validation, safe errors |
| Authenticated customer | Limited | Customer role checks and booking ownership |
| Authenticated provider | Limited | Provider role checks and assigned-resource ownership |
| Administrator | Privileged | Trusted provisioning, least privilege, mandatory encrypted TOTP MFA, single-use hashed recovery codes, re-authenticated recovery-code rotation, and one-time challenges |
| Express API | Trusted enforcement boundary | Authentication, authorization, validation, business invariants |
| MongoDB | Authoritative state store | Transactions, unique indexes, least-privilege credentials, backups |
| Redis / BullMQ | Supporting infrastructure | Private networking, access controls, bounded retries, recovery |
| Razorpay | External payment processor | HMAC verification, amount/currency/order reconciliation, idempotency |
| Browser Socket.IO client | Untrusted transport peer | JWT handshake, server-derived rooms, event authorization |

## High-priority abuse cases and mitigations

| Threat | Potential impact | Existing controls / required verification |
| --- | --- | --- |
| Credential stuffing or brute force | Account takeover | Login rate limits; verify shared Redis behavior and tune thresholds |
| Administrator password compromise | Privileged platform takeover | Mandatory TOTP challenge after password for every admin; un-enrolled and legacy admin sessions are blocked, TOTP secrets are encrypted, recovery codes are hashed and single-use, rotation requires password plus fresh TOTP, and recovery events are audited |
| Refresh-token theft or replay | Session takeover | Hashed refresh tokens, transactional rotation, per-device family IDs, family-wide revocation on replay, access-token binding to an active family, and periodic Socket.IO family checks; test replay, logout, device isolation, and concurrent client refresh behavior |
| Cross-role or IDOR access | Exposure or mutation of another user's data | Backend role and ownership checks; maintain negative authorization tests for every resource |
| Concurrent booking race | Double booking or lost availability | Transactional slot reservation and unique indexes; run concurrent conflict and rollback tests |
| Forged or replayed payment webhook | Incorrect payment/refund state | Raw-body HMAC verification and event ID deduplication; test duplicate, delayed, and out-of-order events |
| Payment amount tampering | Financial loss | Server-derived amount and gateway amount/currency/order reconciliation |
| Private socket event leakage | Booking or location disclosure | Authenticated sockets and server-derived rooms; test cross-user subscription attempts |
| Location misuse | Physical privacy harm | Explicit sharing, booking-scoped access, rate limits, clearing and retention policy |
| Malicious provider evidence | Malware execution or sensitive document exposure | PDF/JPEG/PNG signature allowlist, 8 MiB cap, ClamAV fail-closed scan, private S3-compatible storage, admin-only 60-second signed URLs, and audited reads; verify bucket policy and scanner availability in staging |
| Queue outage or duplicate delivery | Delayed or repeated notifications | Transactional outbox, retries, dead-letter state, event IDs; test recovery and idempotent clients |
| Malicious dependency or vulnerable package | Supply-chain compromise | Dependabot and CodeQL automation; review updates and run dependency/security audits |
| Secret committed to Git | Infrastructure compromise | Secret hygiene, least privilege, rotation; enable repository secret scanning and push protection in GitHub settings |

## Security invariants

1. The API—not client-supplied role fields or UI state—decides access.
2. Every private resource query is scoped to the authenticated actor or an explicitly authorized administrator.
3. A booking and its reserved slots must commit or roll back together.
4. A payment is never marked captured solely because the browser reports success.
5. Webhook signatures are checked against the exact raw request body before processing.
6. Real-time rooms are derived by the server after authentication; clients cannot choose arbitrary private room names.
7. Precise location is returned only to an authorized participant while sharing is active and eligible.
8. Logs and test fixtures must not contain secrets or real personal data.

## Verification plan

- Add and maintain negative tests for customer/provider/admin authorization boundaries.
- Exercise concurrent booking, transaction rollback, cancellation, and reschedule conflict cases.
- Test refresh rotation, replay, family-wide revocation, independent-device isolation, logout, and account deactivation; browser requests coordinate refresh within and across tabs using single-flight, Web Locks, and BroadcastChannel.
- Test invalid webhook signatures, duplicate event IDs, amount mismatch, and out-of-order payment events.
- Test socket authentication expiry, unauthorized room access, and participant-only delivery.
- Run dependency review, CodeQL, staging smoke tests, and periodic external security review.
- Record staging evidence, incident response ownership, backup restore results, and remediation status before production sign-off.

## Known gaps

- Mandatory administrator MFA is enforced at login and by access-token middleware; first-login enrollment is challenge-bound, TOTP secrets are encrypted, ten recovery codes are hash-stored and single-use, and rotation requires password plus a fresh TOTP. Trusted-operator identity verification and a documented manual recovery runbook remain operational prerequisites for an admin who loses both factors; no self-service reset endpoint exists.
- A password-change and password-recovery API flow is not currently exposed; when implemented, it must verify the current credential, increment `authVersion`, revoke all refresh-session families, and invalidate outstanding MFA challenges.
- No independent penetration test or formal security assessment is claimed.
- GitHub secret scanning, push protection, branch protection, and required reviews must be enabled and verified in repository settings.
- Centralized security alerting and production incident drills remain operational prerequisites.
- Provider evidence upload and restricted admin access are implemented behind private S3-compatible storage and ClamAV configuration. Uploads fail closed without both dependencies. A jurisdiction-specific retention schedule, object lifecycle policy, restore testing, and staging verification remain required before production use.
