# Administrator MFA Trusted-Operator Recovery Design

> **Status: implemented behind an explicit operator grant; not approved for production until staging rehearsal and security-owner sign-off.** The API is fail-closed and does not grant recovery permission to any administrator by default. This document describes implemented behavior and remaining release gates.

## Security objective

Recover an administrator who has lost both their authenticator and every unused recovery code without creating a self-service MFA bypass or allowing one operator to reset another privileged account unilaterally.

## Non-negotiable controls

1. **Three distinct identities:** the affected administrator, the recovery requester, and the approving operator must be three different accounts. The requester and approver must be active, already-enrolled administrators with a dedicated recovery-operator permission. The affected account cannot request or approve its own recovery.
2. **Two-person control:** one operator opens the request; a second operator independently verifies and approves it. No single-person, support-ticket-only, email-only, or database-console override is permitted.
3. **Independent identity verification:** verify the affected administrator through a pre-registered out-of-band channel that is independent of the account being recovered. Record the verification method and incident/evidence reference, not identity documents, secrets, or unnecessary personal data.
4. **Fresh operator authentication:** both operators must re-authenticate with their own password and a fresh TOTP challenge immediately before their respective actions. A recovery code must not satisfy operator step-up authentication.
5. **Short-lived request:** requests expire after 30 minutes, cannot be extended, and can be approved only once. A new request requires fresh verification.
6. **Fail closed:** missing evidence, unavailable second operator, ambiguous identity, stale authentication, database/transaction failure, or audit-write failure must leave the target's MFA and sessions unchanged.
7. **No secret disclosure:** never reveal, export, email, or log the target's old TOTP secret or recovery-code hashes. Successful recovery must force a new TOTP enrollment and issue a fresh one-time recovery-code set.

## Proposed workflow and state machine

`pending -> approved | rejected | expired`

- **Open request:** an authorized recovery operator selects the target administrator, supplies an incident reference, a constrained verification-method value, and a short factual rationale. The API stores only the target, requester, timestamps, expiry, state, incident reference, and constrained verification-method code. It must reject self-recovery and duplicate active requests for the same target.
- **Review request:** a different authorized operator retrieves the pending request. The response must omit MFA secrets, recovery hashes, password data, tokens, and unnecessary target profile fields.
- **Approve:** the second operator confirms independent verification and submits a fresh TOTP/password step-up. The server rechecks requester/approver/target separation, both operators' active status and permission, request expiry/state, and target identity inside a MongoDB transaction.
- **Atomic recovery:** in that same transaction, mark the request approved; clear the target's encrypted active and pending TOTP secrets, pending setup expiry, recovery-code hashes, login challenge hash, and last-used TOTP step; increment `authVersion`; revoke every target refresh session; and append audit events for request and approval. Do not change the target's password or reactivate a disabled account.
- **Re-enrollment:** the target can authenticate only through the existing mandatory first-login enrollment flow. Privileged access remains blocked until new TOTP enrollment succeeds and fresh recovery codes are issued.
- **Reject/expire:** record the operator, timestamp, and bounded reason code. Rejected or expired requests cannot be reopened or replayed.

## Audit requirements

Record append-only events for request creation, approval, rejection, and expiry. Each event must include target ID, actor ID, request ID, timestamp, outcome, incident reference, verification-method code, and a correlation ID. Never store passwords, TOTP values/secrets, recovery codes/hashes, session tokens, identity-document contents, or raw evidence. Restrict audit-log read access and alert on repeated requests, rejected attempts, and unusual operator activity.

## API contract to implement

The implemented API is a dedicated admin security surface, separate from ordinary user-facing MFA endpoints:

- `POST /api/v1/admin/security/mfa-recovery-requests` — create a request.
- `GET /api/v1/admin/security/mfa-recovery-requests` — list only actionable/minimal request metadata.
- `POST /api/v1/admin/security/mfa-recovery-requests/:id/approve` — second operator approves and triggers the atomic reset.
- `POST /api/v1/admin/security/mfa-recovery-requests/:id/reject` — second operator rejects.

All endpoints require an authenticated, MFA-enrolled admin with the explicit `admin:mfa-recovery` grant, strict Zod validation, the shared admin-MFA rate limiter, and a trusted Origin on mutations. Request creation and approval/rejection each require the acting operator's password plus a fresh, single-use TOTP step-up. The requester, approver, and target must be three distinct accounts. Do not expose a generic endpoint that accepts arbitrary user IDs and clears MFA fields.

The grant is stored in the non-public `User.adminPermissions` field, defaults to an empty array, and is not writable through registration or ordinary admin APIs. A platform owner must provision named recovery operators through a separately approved, audited access-management process. No operator is enabled by default. The API requires the requester and approver to attest that independent identity verification was completed; it records the constrained verification method and incident reference, never raw identity evidence.

## Required tests before merge

- Reject requester=target, approver=target, requester=approver, non-admin, inactive operator, and operator without the dedicated permission.
- Reject missing/invalid incident reference, unsupported verification method, stale step-up, expired request, duplicate active request, and replayed approval.
- Prove that approval by the requester is impossible and a second distinct operator is mandatory.
- Prove transaction rollback leaves MFA fields, authVersion, refresh sessions, request state, and audit records consistent when any write fails.
- Prove successful approval clears only the target's MFA state, increments authVersion, revokes all target sessions, and forces fresh enrollment.
- Prove secrets and evidence contents never appear in API responses or audit metadata.
- Run concurrency tests for two simultaneous approvals; exactly one may succeed.
- Run the full backend suite, frontend build, security analysis, and browser journeys.

## Staging rehearsal and production approval

Before production use, the platform owner must name recovery operators, grant the dedicated permission through a separately controlled process, define accepted out-of-band identity-verification channels, approve retention and alerting, and rehearse success, rejection, expiry, replay, concurrency, and rollback using disposable staging accounts. Capture sanitized evidence and obtain explicit security-owner sign-off. Confirm the normal admin MFA enrollment flow works after recovery.

**Production gate:** implementation is not production approval. Do not use manual database edits as a substitute. If two authorized operators or the approved verification channel are unavailable, keep the workflow closed and escalate to the platform/security owner.
