# API Documentation

Base URL: http://localhost:5000/api/v1

All endpoints return JSON. Authentication uses short-lived bearer access tokens; refresh tokens are HttpOnly cookies.

## Health

### GET /health
Returns API availability, process uptime, timestamp, and MongoDB connection state.

## Authentication

### POST /auth/register
Creates a customer or provider account. Public registration cannot assign the admin role. Role defaults to customer.

### POST /auth/login
Returns an access token in JSON and sets a refresh token in an HttpOnly cookie for accounts without MFA. Enrolled administrators receive a challenge token and must complete POST /auth/admin/mfa/verify before a session is issued.

### Mandatory administrator MFA

Every administrator login is challenged after password verification. An administrator who has not enrolled receives no access token or refresh cookie and must complete first-login MFA setup before receiving a session. Legacy administrator access tokens are rejected by authentication middleware until MFA is enabled; legacy refresh sessions cannot be used to bypass enrollment.

- `POST /auth/admin/mfa/setup` — first-login enrollment. Body: `{ "challengeToken": "...", "password": "current-password" }`. Revalidates the short-lived five-minute password challenge and current password, creates a 10-minute pending TOTP enrollment, and returns a one-time manual secret plus an `otpauth://` provisioning URI. Requires `ADMIN_MFA_ENCRYPTION_KEY`.
- `POST /auth/admin/mfa/setup/confirm` — confirms first-login enrollment. Body: `{ "challengeToken": "...", "password": "current-password", "code": "123456" }`. On success, enables encrypted TOTP, invalidates prior sessions, creates a new session, and returns ten one-time recovery codes. Save the codes immediately; they are never retrievable in plaintext again.
- `POST /auth/admin/mfa/verify` — completes a returning administrator's password login challenge. Body accepts exactly one of `{ "challengeToken": "...", "code": "123456" }` or `{ "challengeToken": "...", "recoveryCode": "ABCD-EF01-2345-6789-ABCD-EF01" }`. Challenges expire after five minutes and are single-use. TOTP codes use a one-step clock-skew window and cannot be reused; each recovery code is single-use and stored only as a SHA-256 hash.
- `POST /auth/admin/mfa/recovery-codes/rotate` — authenticated administrator only. Body: `{ "password": "current-password", "code": "123456" }`. Re-authenticates with password and a fresh TOTP code, replaces all recovery-code hashes, invalidates every previous recovery code, and returns ten new one-time codes.
Recovery-code use and rotation are written to the administrator audit trail. Recovery codes cannot be viewed or restored by support staff. If an administrator loses both the authenticator and all recovery codes, access requires a separately verified trusted-operator recovery procedure; no self-service MFA reset endpoint is exposed.
 
### POST /auth/refresh
Send the refresh cookie with the request. The server revokes the used refresh session and issues a replacement refresh cookie and access token. Clients should serialize refresh attempts to avoid concurrent use of the same token.

### POST /auth/logout
Revokes the refresh session associated with the cookie and clears the cookie.

### GET /auth/me
Requires Authorization: Bearer <access-token> and returns the authenticated user's public profile.

## Categories

- GET /categories — public; returns active categories.
- POST /categories — admin; creates a category.
- PATCH /categories/:id — admin; updates name/description and regenerates slug when name changes.
- DELETE /categories/:id — admin; soft-deactivates only when no active or pending-review services depend on it.

## Services

- GET /services — public; returns active services with text search, category/provider filters, currency-aware price filters, sorting, and pagination.
- GET /services/:id — public; returns an active service.
- GET /services/mine — provider; lists own services.
- POST /services — provider; creates a listing in pending_review.
- PATCH /services/:id — owning provider; updates and resubmits for review.
- DELETE /services/:id — owning provider; soft-deactivates.
- PATCH /services/:id/moderation — admin; approves or rejects. Rejection requires a reason.

Service fields include title, description, categoryId, priceAmount, durationMinutes, and optional currency/images. Duration must be a multiple of 15 minutes.

## Availability

Availability is represented by 15-minute inventory units. A provider creates a window for one of their active services; the API expands it into discrete slots. Window boundaries must align to 15 minutes and a window cannot exceed seven days.

### POST /availability
Provider only. Request body fields: serviceId, startAt, endAt. A duplicate/overlapping provider window returns HTTP 409. Creation is transactional, so a conflict does not leave partial slot documents.

### GET /availability
Public. Requires serviceId, from, and to query parameters. Returns available 15-minute units for an active service.

Example:
GET /availability?serviceId=507f1f77bcf86cd799439011&from=2027-01-05T00:00:00.000Z&to=2027-01-06T00:00:00.000Z

### GET /availability/mine
Provider only. Lists the provider's future availability units (up to 500).

### DELETE /availability/:id
Provider only. Removes an owned, future, available slot. Booked slots cannot be removed.

## Bookings

### POST /bookings
Customer only. Request body fields: serviceId and startAt. The service duration determines how many consecutive 15-minute units are required. The API reserves all units and creates the booking in one MongoDB transaction. A competing request receives HTTP 409 if the selected inventory is no longer available. The booking begins in pending.

Clients should send an `Idempotency-Key` header (8–128 safe ASCII characters) and reuse the same key only when retrying the same booking intent. The key is scoped to the authenticated customer and normalized request payload. A replay returns the original booking with HTTP 201 and `Idempotency-Replayed: true`; reusing a key with a different payload returns HTTP 409. Keys are retained for seven days. Requests without the header remain supported but are not protected from duplicate submissions.

### GET /bookings/mine
Customer/provider only. Returns the authenticated user's bookings with pagination and optional status filter.

### POST /bookings/:id/reschedule
Customer who owns a confirmed booking only. Body: `{ "startAt": "2027-02-10T10:00:00.000Z", "reason": "Optional note" }`. The requested start must be at least 12 hours in the future, aligned to a 15-minute boundary, and currently available for the full service duration. This is a request, not an immediate booking change: the original appointment remains reserved until provider approval. The request itself does not hold the proposed inventory, so availability is rechecked during approval.

### PATCH /bookings/:id/reschedule
Assigned provider only. Body: `{ "decision": "approve" | "reject", "note": "Optional response" }`. Approval atomically reserves every requested slot, releases every original slot, and updates the booking's start/end time in one MongoDB transaction. If another customer takes the requested time before approval, the API returns HTTP 409 and leaves the original booking and slots unchanged. Rejection leaves the original appointment unchanged.

### DELETE /bookings/:id/reschedule
Customer who owns the booking only. Withdraws a pending request. The original appointment remains reserved.

Rescheduling is available only while a booking is confirmed and at least 12 hours before the original appointment. A customer can have only one pending request per booking. Decisions and prior changes are retained in `rescheduleHistory`. Request and decision events create participant-scoped inbox notifications and durable outbox events. Rescheduling does not change the agreed service price or payment state.

### PATCH /bookings/:id/status
Only the booking's customer or provider may update it.

| Current status | Actor | Allowed next status |
| --- | --- | --- |
| pending | Provider | confirmed, rejected |
| pending | Customer | cancelled |
| confirmed | Provider | on_the_way |
| confirmed | Customer | cancelled |
| on_the_way | Provider | in_progress |
| in_progress | Provider | completed |

Cancellation and rejection release reserved availability units in the same transaction as the status update. Completed, cancelled, and rejected bookings are terminal.

## Cookie and browser integration

- Cookie name: refreshToken; HttpOnly enabled.
- SameSite: Strict in development; None + Secure in production for separately hosted frontend/API.
- Cookie path: /api/v1/auth; refresh session lifetime: 7 days.
- Browser requests use credentials: include (or Axios withCredentials: true).
- CORS allows the exact frontend origin configured by CLIENT_URL.
- Refresh and logout require the trusted frontend Origin.

## Roles and security

- Roles: customer, provider, admin.
- Admin accounts must be provisioned through a trusted administrative process.
- Passwords are hashed with bcryptjs; only refresh-token hashes are stored.
- Protected routes use authenticate; role-restricted routes additionally use authorize(...roles).
- Keep access tokens in memory rather than localStorage.
- Production deployments must use HTTPS and a unique, high-entropy JWT_ACCESS_SECRET.

## Error responses

Validation errors return HTTP 400. Invalid credentials or expired tokens return HTTP 401. Insufficient role permissions return HTTP 403. Missing resources return HTTP 404. Conflicts such as unavailable slots or duplicate records return HTTP 409.


## Durable notification inbox

Booking creation and booking status transitions create one inbox record for each booking participant in the same MongoDB transaction as the booking and notification-outbox event. This makes notification history durable even when a browser is offline or a Socket.IO event is missed.

All routes below require an access token. Every query and mutation is scoped to the authenticated recipient; clients cannot read or mark another user's notifications.

- `GET /notifications?page=1&limit=20&unreadOnly=false` — list the current user's notifications, newest first. `limit` is capped at 50. The response includes `notifications`, `unreadCount`, and pagination metadata.
- `GET /notifications/unread-count` — return the current user's unread count.
- `PATCH /notifications/:id/read` — mark one owned notification as read. Repeating the request is idempotent; an ID belonging to another account returns 404.
- `PATCH /notifications/read-all` — mark all of the current user's unread notifications as read and return the modified count.

Notification records contain a type, concise title/message, booking reference, status, service title, booking start time, creation time, and nullable `readAt`. They intentionally do not copy authentication secrets, email addresses, GPS coordinates, or arbitrary client-provided payloads.

A unique recipient/dedupe-key index prevents duplicate inbox records for the same outbox event and recipient. The booking transaction atomically persists the booking, outbox event, and inbox records. Socket.IO remains the low-latency live update path; clients can use the inbox API to recover history after reconnecting.

Current scope includes booking-created, booking-status-updated, and reschedule-request/decision notifications for customer/provider participants. `GET /notifications/preferences` returns the authenticated account's settings; `PATCH /notifications/preferences` accepts `{ "realtimeBookingToasts": true | false }`. Live booking pop-up alerts default to enabled and are applied by the realtime client. Turning pop-ups off does not delete, suppress, or change the durable inbox history. Preferences are private to the authenticated account. Email/push channels, quiet hours, retention/archival jobs, and explicit recipient-device acknowledgement remain future work. The outbox's delivered state still means server-side Socket.IO publication, not device display.

## Real-time booking events (Socket.IO)

The Socket.IO server shares the HTTP API origin and port. The browser must connect with the short-lived access token in the handshake auth payload; do not send the refresh cookie or place tokens in query strings.

Example client connection:

```js
import { io } from "socket.io-client";

const socket = io(process.env.NEXT_PUBLIC_API_URL, {
  auth: { accessToken },
  withCredentials: true,
  transports: ["websocket", "polling"]
});
```

The server verifies the access JWT, checks that the account is active and its current role matches the token, then joins the socket to a private room derived from the authenticated user ID. Clients cannot request arbitrary room membership.

Server-to-client events:

- `booking:created` — emitted to the customer and provider when a booking transaction commits.
- `booking:status_updated` — emitted to both parties after a valid status transition commits.

Each event contains an `event` discriminator and a sanitized `booking` summary (IDs, status, times, price/currency, service title, and party names). The status event also contains `changedBy`. Passwords, access tokens, refresh tokens, and email addresses are never included.

Events are notifications, not durable messages. Clients should reconnect and refetch `GET /bookings/mine` to reconcile missed events. Socket connections must be re-authenticated with a fresh access token after expiry.


## Provider live location

- `PUT /bookings/:id/location` — provider-only; share latitude, longitude, and optional accuracy for an owned booking in `on_the_way` or `in_progress` status.
- `GET /bookings/:id/location` — customer-only; retrieve the latest fresh location for their own active booking. Locations older than two minutes are not returned.
- `DELETE /bookings/:id/location` — provider-only; stop sharing and clear the stored location.
- Location updates are emitted only to the booking customer's authenticated Socket.IO room as `booking:provider_location`; stopping sharing emits `booking:provider_location_cleared`.
- GPS coordinates are cleared when the booking is completed, cancelled, or rejected. Location sharing requires explicit browser permission and HTTPS in production.


## Reviews

- `POST /reviews` — authenticated customer only. Body: `bookingId`, integer `rating` (1–5), and optional `comment` (up to 1,000 characters). The booking must belong to the customer and be completed.
- A unique database index on `reviews.booking` prevents more than one review per booking, including concurrent duplicate submissions.
- `GET /reviews?serviceId=...` or `GET /reviews?providerId=...` — public, paginated reviews and aggregate average rating/count for the selected service or provider.

## Admin

All admin endpoints require a valid access token and the admin role.

- `GET /admin/dashboard` — platform totals (users by role, active/pending services, booking lifecycle totals, review count and average rating), the latest eight bookings, and up to 20 pending service listings for moderation.
- `GET /admin/users?page=1&limit=20&role=provider` — paginated user directory; password hashes are never selected.
- `GET /admin/audit-logs?page=1&limit=20` — paginated admin moderation audit trail, including actor, action, target, and metadata.
- Existing `PATCH /services/:id/moderation` remains the admin service approval/rejection endpoint. Admins can approve or reject provider-submitted services with a rejection reason.


## Provider verification and trust

Provider verification is separate from service-listing moderation. Providers can submit their legal/business profile and credential metadata; administrators must independently check the supplied details with the issuing authority before approving. Public registry reference codes may be supplied, but full government identity numbers, passwords, bank details, and document URLs must not be submitted.

- `GET /provider-verification/mine` — provider only; returns the provider's verification record, effective status, and whether the verification is currently valid.
- `PUT /provider-verification` — provider only; submit or resubmit legal name, optional business name, business type, service region, and 1–10 credential metadata records. A pending request or currently valid approval cannot be overwritten.
- `GET /admin/provider-verifications?page=1&limit=20&status=pending` — admin only; paginated review queue. Status may be `pending`, `approved`, `rejected`, or `expired`.
- `PATCH /admin/provider-verifications/:id/review` — admin only; body: `{ "decision": "approve", "note": "Registry checked", "validUntil": "2030-01-01T00:00:00.000Z" }` or `{ "decision": "reject", "note": "Reason for rejection" }`. Approval requires a future validity date; rejection requires a reason. A request can be reviewed only once while pending.

The verification record, provider account status, and admin audit entry are updated in one MongoDB transaction. Public service responses include a derived `provider.isVerified` trust signal; it is true only while the approved verification has not expired. Expired approvals are treated as unverified even if an expiry-maintenance job has not run.

**Evidence/storage boundary:** this release stores credential metadata and an optional public registry reference only. It does not upload or persist identity documents. Private document upload, malware scanning, restricted admin document access, and retention/deletion controls require a configured private object-storage integration and remain a release-gated follow-up; do not attach sensitive files through public URLs.


## Provider verification evidence endpoints

All routes require a valid access token. Provider endpoints require the `provider` role; administrator document access requires the `admin` role.

| Method | Endpoint | Purpose |
| --- | --- | --- |
| GET | `/api/v1/provider-verification/mine` | Read the authenticated provider verification status and safe evidence metadata. |
| PUT | `/api/v1/provider-verification` | Submit or resubmit business and credential metadata. Resubmission invalidates prior evidence attachments. |
| POST | `/api/v1/provider-verification/documents` | Upload one PDF/JPEG/PNG evidence file as multipart field `document` (8 MiB maximum; five files per submission). File signature and ClamAV scan are required before private storage. |
| GET | `/api/v1/admin/provider-verifications` | List provider verification submissions and safe evidence metadata. |
| GET | `/api/v1/admin/provider-verifications/:id/documents/:documentId/access` | Record an audit event and return a 60-second signed preview URL for a clean document. |
| PATCH | `/api/v1/admin/provider-verifications/:id/review` | Approve/reject a submission. Approval requires at least one clean evidence document and still enforces credential expiry. |

Uploads fail closed until private S3-compatible storage and a reachable ClamAV daemon are configured. Storage keys are never returned to clients. See [provider verification evidence security](provider-verification-security.md) for deployment configuration and bucket requirements.
