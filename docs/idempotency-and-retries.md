# Idempotency and Retry Safety

## Booking creation

`POST /api/v1/bookings` accepts an optional `Idempotency-Key` request header. Clients should generate a cryptographically random key for one booking intent and reuse that exact key for retries of that intent. A new user intent must use a new key.

- Keys are scoped to the authenticated customer and the `booking.create.v1` operation.
- Accepted format: 8–128 ASCII letters, digits, dots, underscores, colons, or hyphens.
- The server hashes the normalized service ID and start time. Reusing a key with a different request returns HTTP 409.
- The idempotency record and booking, slot reservation, inbox notifications, and notification outbox event commit in the same MongoDB transaction.
- A unique compound index arbitrates concurrent requests. A retry returns the original booking and sets `Idempotency-Replayed: true`.
- Records expire after seven days. Clients must not reuse keys after that retention window.
- Requests without the header retain the legacy behavior and do not receive duplicate-request protection. New clients should always send the header.

## Payment order retries

Payment creation is already scoped to one payment record per booking using a unique database index. The API reuses an existing Razorpay order for that booking rather than creating another order. If the gateway response is ambiguous after a timeout, the payment enters `order_creation_unknown`; the server refuses to blindly create a second chargeable order. Reconciliation must establish the gateway order state before retrying order creation.

Refund requests reuse a persisted provider idempotency key and an atomic claim/lease so concurrent cancellation retries do not issue parallel refund requests.

## Webhook delivery

Razorpay webhook event IDs are unique. The receiver verifies the signature against the raw request body and atomically claims an event before applying its business effect.

- Processed event IDs are acknowledged as duplicates without reapplying effects.
- Concurrent deliveries that encounter an event with an active processing lease receive HTTP 503 with `Retry-After: 30`, asking the payment provider to redeliver instead of acknowledging unfinished work. The receiver does not start a second worker.
- Failed events can be retried.
- A processing lease can be reclaimed after five minutes if a worker crashes.
- Payment state updates remain conditional and payment/refund operations retain their own idempotency safeguards.

## Operational boundaries

Idempotency is not a substitute for authorization, transaction boundaries, unique booking-slot constraints, or gateway reconciliation. Monitor old `order_creation_unknown` payments and webhook events that repeatedly fail. TTL deletion is asynchronous; the application removes an expired matching booking key before accepting its reuse.
