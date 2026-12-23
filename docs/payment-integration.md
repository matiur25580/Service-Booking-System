# Razorpay Payment and Full Refund Integration

## Delivery status

The repository now contains a Razorpay Standard Checkout integration intended for **Test Mode**. The integration code and deterministic signature tests are committed on the enterprise-hardening branch. A real sandbox transaction and webhook delivery still require the repository owner to configure Razorpay test credentials and a public HTTPS staging endpoint; those actions have not been performed from this workspace.

Provider payouts and split settlements are intentionally out of scope.

## Implemented flow

1. An authenticated customer requests a payment order for their own booking.
2. The server reads the amount and currency from the persisted booking; client-supplied amounts are never accepted.
3. Only INR bookings are currently supported. Rupee amounts are converted to paise and stored as integer minor units.
4. The server creates one local payment record and a Razorpay Order. Existing orders are reused for retries; an ambiguous network timeout is marked for reconciliation rather than blindly creating another order.
5. Razorpay Checkout opens in the browser with the server-created order ID and public Key ID. The Key Secret is never sent to the browser.
6. The checkout callback is verified on the server with HMAC-SHA256 using the order ID stored in MongoDB, not an untrusted order ID supplied as the signature input.
7. The server fetches the payment from Razorpay and checks order ID, amount, currency, and gateway status. A captured payment is recorded as captured; an authorised-but-not-captured payment is not treated as paid.
8. Webhooks are verified against the exact raw HTTP request bytes using `RAZORPAY_WEBHOOK_SECRET`. The event ID is persisted with a unique index to deduplicate provider retries.
9. `payment.captured` and `order.paid` events reconcile captured payment state. `payment.authorized` does not mark a payment captured. `payment.failed` cannot overwrite a captured payment.
10. If a booking is cancelled by its customer or rejected by its provider, the server initiates a full refund for a captured payment. A late capture for an already cancelled/rejected booking also triggers a refund.
11. Refund requests use the full captured amount, a persisted receipt and a stable `X-Refund-Idempotency` key. The payment remains `refund_pending` until the provider reports processing completion. The `refund.processed` webhook updates the final state.
12. If a refund API call fails or times out, the payment remains recoverable. An admin can retry using the protected endpoint; the same idempotency key is reused.

## Environment configuration

Set these server-only variables in the staging service:

```dotenv
RAZORPAY_KEY_ID=rzp_test_xxxxxxxxxxxxxx
RAZORPAY_KEY_SECRET=your_test_key_secret
RAZORPAY_WEBHOOK_SECRET=your_test_webhook_secret
```

Never add real values to Git, client-side `NEXT_PUBLIC_*` variables, screenshots, tickets, or CI logs. Use separate Test Mode and Live Mode credentials and webhook secrets. The public Key ID is returned to an authenticated customer only when creating checkout; the secret stays on the server.

The client must already have:

```dotenv
NEXT_PUBLIC_API_URL=https://your-staging-api.example.com
```

## Razorpay Dashboard setup (Test Mode)

1. Enable Standard Checkout and use the Test Mode API Key ID and Key Secret.
2. Ensure automatic payment capture is enabled for the account or configure an explicit capture process before accepting real payments. This code deliberately does not treat `authorized` as `captured`.
3. Add a webhook URL:
   `https://YOUR-STAGING-API/api/v1/payments/webhook`
4. Set a dedicated webhook secret and configure the same value as `RAZORPAY_WEBHOOK_SECRET`.
5. Subscribe to:
   - `payment.authorized`
   - `payment.captured`
   - `payment.failed`
   - `order.paid`
   - `refund.processed`
6. Keep the endpoint publicly reachable over HTTPS (port 443). Test Mode webhooks are separate from Live Mode webhooks.

Razorpay recommends server-created Orders, mandatory server-side Checkout signature verification, and webhooks for asynchronous payment state. Webhook delivery can be retried and duplicated, so the receiver verifies signatures and deduplicates by event ID.

## API contract

| Method | Endpoint | Access | Purpose |
| --- | --- | --- | --- |
| POST | `/api/v1/payments/bookings/:bookingId/order` | Customer, own booking | Create/reuse Razorpay Order |
| POST | `/api/v1/payments/verify` | Customer, own order | Verify Checkout signature and fetch gateway payment |
| GET | `/api/v1/payments/bookings/:bookingId` | Customer, own booking | Read payment/refund status |
| POST | `/api/v1/payments/webhook` | Razorpay signature | Verify and process provider events |
| POST | `/api/v1/payments/admin/bookings/:bookingId/refund/retry` | Admin | Retry a failed/pending full refund |

The booking list response also includes a safe payment summary for the signed-in booking owner.

## Refund policy encoded

- Customer cancellation of a pending or confirmed booking releases the reserved slots and triggers a full refund if payment was captured.
- Provider rejection of a pending booking releases the reserved slots and triggers a full refund if payment was captured.
- A payment that is only authorised is not described as refunded; if it is later captured after the booking was cancelled/rejected, the capture reconciliation path initiates the full refund.
- Refunds are not issued for completed bookings by this automatic policy.
- Razorpay can return a pending refund. The UI and database must not call that a completed refund until `refund.processed` confirms processing.

Razorpay only permits refunds for captured payments. The normal refund API accepts the amount in the currency's smallest unit; this integration sends the full amount in paise for INR.

## Test coverage and acceptance

Automated unit tests cover:
- valid Checkout signature;
- tampered order/payment fields;
- malformed signature rejection;
- valid raw-body webhook signature;
- altered raw-body rejection;
- rejection of non-Buffer webhook bodies.

Before marking sandbox verification complete, run these additional integration scenarios using Razorpay Test Mode and a dedicated staging database:

- Customer A cannot create or verify Customer B's booking payment.
- Tampered Checkout signature and wrong order/payment pair are rejected.
- Gateway amount/currency mismatch is rejected.
- Duplicate and concurrent webhook deliveries do not duplicate payment/refund state.
- `payment.authorized` does not show "paid"; `payment.captured` does.
- Customer cancellation and provider rejection both trigger the entire captured amount as a refund.
- A late capture for a cancelled/rejected booking triggers a full refund.
- Refund API timeout and retry reuse the same idempotency key and receipt.
- `refund.processed` updates pending refund state; failed refunds remain visible and recoverable.
- A failed payment does not mark the booking as paid.
- Verify all payment/refund state transitions against Razorpay Dashboard Test Mode records.

The deterministic signature test command is:

```bash
npm run test:payments --workspace=server
npm run test --workspace=server
```

## Operational limitations before production

- No live or test API keys have been provisioned in this repository or workspace.
- No real sandbox checkout, refund, webhook delivery, or reconciliation run has yet been observed.
- Refund retry is admin-triggered; a dedicated scheduled refund reconciliation worker and alerting are still recommended before production.
- There is no provider payout, split settlement, platform commission, tax invoice, or settlement reconciliation implementation.
- The UI exposes customer checkout and basic payment/refund state; it is not a complete finance operations console.
- Obtain legal/accounting review of cancellation terms, refund communications, gateway fees, taxes, and customer disclosures before live transactions.


## Refund webhook integrity hardening

The webhook receiver now validates every matched refund against the stored payment before changing financial state:

- The refund must reference the exact stored Razorpay payment ID.
- The refund amount must equal the captured payment amount in paise; partial, inflated, or malformed amounts are rejected.
- The refund currency must match the stored payment currency.
- Only Razorpay refund states `pending`, `processed`, and `failed` are accepted.
- A different refund ID cannot replace an active refund record. A new ID is allowed only after the previous attempt is explicitly marked failed.
- The payment update is conditional on the payment still being in `refund_pending` or already `refunded`. An unmatched state transition fails the webhook so the provider can retry instead of silently acknowledging a financial inconsistency.

Automated unit coverage verifies valid full refunds and rejects mismatched payment IDs, partial/inflated amounts, currency mismatches, unsupported states, missing refund IDs, and conflicting active refund IDs. These deterministic tests do not replace a real Razorpay Test Mode transaction and webhook delivery.
