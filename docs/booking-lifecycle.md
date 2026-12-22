# Booking Lifecycle

## Purpose

A booking is a stateful business resource. Its lifecycle is enforced on the server and must not be inferred from client-side controls.

## State model

```mermaid
stateDiagram-v2
    [*] --> pending
    pending --> confirmed: Provider confirms
    pending --> rejected: Provider rejects
    pending --> cancelled: Customer cancels
    confirmed --> on_the_way: Provider starts travel
    confirmed --> cancelled: Customer cancels
    on_the_way --> in_progress: Provider starts service
    in_progress --> completed: Provider completes service
    rejected --> [*]
    cancelled --> [*]
    completed --> [*]
```

## Actor transition matrix

| Current state | Customer | Provider |
| --- | --- | --- |
| pending | cancelled | confirmed, rejected |
| confirmed | cancelled | on_the_way |
| on_the_way | — | in_progress |
| in_progress | — | completed |
| completed | — | — |
| cancelled | — | — |
| rejected | — | — |

A dash means no direct status transition is permitted.

## Enforcement boundaries

1. Authentication identifies the actor.
2. Route authorization restricts the actor role.
3. The controller verifies that the actor owns the customer/provider side of this booking.
4. The pure policy in `server/src/domain/booking-state.js` validates the actor-specific transition.
5. The controller performs related slot release, history, outbox, and notification writes in the existing MongoDB transaction.
6. Refund processing remains a separate payment workflow after the booking transaction commits.

The lifecycle policy does not replace resource ownership checks or database transaction requirements.

## Rescheduling

Rescheduling is a separate request/approval sub-workflow and does not itself change the booking's primary lifecycle status. The original slot remains reserved until an approved new slot is reserved and the original slot is released in the same transaction.

## Testing expectations

- Every permitted actor/state transition has a positive test.
- Terminal states reject further primary lifecycle transitions.
- Customer and provider capabilities remain distinct.
- Ownership and transaction behavior are covered by integration tests, not inferred from the pure policy tests.

## Booking status versus payment status

The booking lifecycle and payment lifecycle are separate state machines. A booking status must not be used as proof that a payment was authorized, captured, refunded, or reconciled. Payment state is derived from verified provider events and the payment records; booking transitions may trigger payment workflows, but payment callbacks must not bypass booking ownership and lifecycle validation.
