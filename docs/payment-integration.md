# Payment Gateway and Refund Design

## Status

**Not implemented or sandbox-verified.** This document records the proposed safe integration boundary; it is not a claim that the application currently accepts payments or issues refunds.

## Provider choice

For the initial India-focused marketplace, evaluate Razorpay Orders, Payments, Webhooks, and Refunds. Keep the provider behind a small payment adapter so a future provider can be introduced without embedding gateway-specific logic in booking controllers.

Official references:
- Razorpay webhooks: https://razorpay.com/docs/webhooks
- Razorpay webhook validation: https://razorpay.com/docs/webhooks/validate-test
- OWASP webhook security: https://cheatsheetseries.owasp.org/cheatsheets/Webhook_Security_Cheat_Sheet.html

## Required domain model

Use a separate Payment collection rather than treating a booking's status as proof of payment. Store:
- booking ID, customer ID, provider ID, amount in the smallest currency unit, and ISO currency code;
- gateway name, gateway order ID, gateway payment ID, and gateway refund IDs;
- payment state: created, authorized, captured, failed, partially_refunded, refunded;
- idempotency key, provider webhook event IDs, timestamps, and sanitized failure codes;
- immutable ledger entries for capture, refund, fee, and payout movements.

Add unique indexes for gateway order IDs, gateway event IDs, and idempotency keys. Do not store PAN, CVV, raw card data, or payment credentials.

## Required flow

1. Customer can initiate payment only for a booking they own and an amount/currency read from the persisted booking, never from client-supplied price fields.
2. Create a gateway order with a server-generated idempotency key; persist the local payment intent/order mapping before returning checkout details.
3. Client completes hosted checkout. A client callback is only a UX signal, not proof of settlement.
4. Verify webhook signature against the exact raw request bytes using the provider's documented algorithm and secret.
5. Deduplicate webhook deliveries by provider event ID. Process state transitions transactionally and reject stale/out-of-order transitions.
6. Mark a payment captured only from a verified provider event or a server-to-server provider verification call.
7. Refunds must be authorized by an explicit business policy and role, capped at the captured non-refunded amount, idempotent, and reconciled with the provider's refund status.
8. Record every financial state transition in an append-only ledger and expose reconciliation reports for unmatched provider/local records.

## Refund policy decisions required

Before implementation, the product owner must decide:
- Whether customer cancellation before provider acceptance is fully refundable.
- Whether provider rejection is always fully refundable.
- How late cancellation and partial service completion are handled.
- Whether platform fees are refundable and who bears gateway fees.
- Whether provider payouts are in scope for this release.
- Who may initiate/approve refunds and what audit evidence is retained.

Do not invent these rules in code. Do not automatically refund merely because a booking status changes until the policy and failure-recovery workflow are approved.

## Sandbox acceptance tests

- Valid order creation uses the persisted booking amount/currency and rejects another customer's booking.
- Duplicate order requests return the same logical order or a deterministic conflict.
- Invalid webhook signature is rejected; raw-body mutation invalidates the signature.
- Duplicate webhook event is processed once.
- Out-of-order/duplicate capture events cannot double-credit the ledger.
- Refund cannot exceed captured amount minus prior refunds.
- Duplicate refund request does not create a second gateway refund.
- Provider timeout leaves a reconcilable pending state, not a false success.
- Payment failure does not mark booking paid.
- All webhook and refund operations are auditable without logging secrets or personal card data.

## Environment variables (names reserved for the future integration)

```dotenv
PAYMENT_PROVIDER=razorpay
RAZORPAY_KEY_ID=
RAZORPAY_KEY_SECRET=
RAZORPAY_WEBHOOK_SECRET=
```

Use sandbox credentials in staging and separate live credentials in production. Configure webhook URLs in the provider dashboard. Do not add credentials to GitHub, README files, CI logs, or client-side environment variables.
