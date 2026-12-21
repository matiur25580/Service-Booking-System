# Database Design

The MongoDB collections are introduced alongside their feature phases.

| Collection | Responsibility |
| --- | --- |
| users | Authentication identity, contact details, and role |
| refreshsessions | Hashed refresh-token sessions, expiry, and revocation |
| categories | Service taxonomy and public visibility |
| services | Provider-owned service listings, pricing, duration, moderation state |
| availabilityslots | Provider/service-specific 15-minute inventory units |
| bookings | Customer, provider, service, schedule, price snapshot, and lifecycle state |
| reviews | Customer feedback tied to completed bookings |
| notifications | Persisted in-app notifications |
| locationUpdates | Provider location samples for active bookings |

## Categories and services

Category documents contain name, generated unique slug, optional description, and isActive.

Service documents reference a provider (users) and category, and store title, description, priceAmount, three-letter currency, durationMinutes, image URLs, moderation status, and optional rejectionReason. Service duration must be a multiple of 15 minutes to match the availability inventory unit.

Indexes:
- Text index on service title and description.
- Compound index on status, category, currency, price, and creation date.
- Compound index on provider, status, and creation date.
- Unique indexes on category name and slug.

Provider ownership is enforced using both service ID and authenticated provider ID.

## Availability slots

Provider availability is stored as discrete 15-minute documents rather than an unbounded array embedded in a provider document. A provider creates an availability window for one active service; the API expands it into 15-minute slot documents.

Each slot stores provider, service, startAt, endAt, status (available, booked, or blocked), and an optional booking reference.

Indexes:
- Unique { provider: 1, startAt: 1 } prevents duplicate provider inventory at the same start time, including overlapping windows aligned to the 15-minute grid.
- { service: 1, status: 1, startAt: 1 } supports public availability lookup.
- { provider: 1, status: 1, startAt: 1 } supports provider availability management.

## Bookings and concurrency

A booking stores customer/provider/service references, reserved slot IDs, start/end timestamps, a price and currency snapshot, current status, and status history.

Booking creation runs in a MongoDB transaction:
1. Read the active service and required consecutive 15-minute availability units.
2. Verify every required unit exists and is contiguous.
3. Atomically change all selected units from available to booked.
4. Create the booking and associate the reserved units with it.
5. Commit both reservation and booking together.

If any unit was taken concurrently or the booking insert fails, the transaction aborts, so partial reservations are not retained. A unique multikey index on bookings.slotIds provides a second database-level guard against reserving the same slot in separate bookings.

Cancellation and provider rejection release all reserved units in the same transaction that updates booking status. Completed bookings retain their slot reservations as historical inventory.

**Deployment requirement:** multi-document transactions require MongoDB running as a replica set or on a sharded cluster. A standalone local MongoDB server is insufficient. MongoDB Atlas supports transactions when configured appropriately.

## Booking lifecycle and permissions

- pending → provider may confirm or reject; customer may cancel.
- confirmed → provider may set on_the_way; customer may cancel.
- on_the_way → provider may set in_progress.
- in_progress → provider may set completed.
- completed, cancelled, and rejected are terminal states.

Only the booking's customer or provider can access its status endpoint, and each role has a restricted transition set. Cancellation/rejection records a reason when supplied and releases reserved availability units transactionally.


## Reviews

The `reviews` collection stores one customer review per completed booking. Each document references the booking, customer, provider, and service and stores a 1–5 rating plus an optional comment. A unique index on `booking` enforces one review per booking at the database level. Compound indexes on `service + createdAt` and `provider + createdAt` support recent-review listing. Aggregate pipelines calculate average rating and review count; ratings are not trusted from client-side profile fields.


## Admin audit trail

The `adminauditlogs` collection records service moderation actions with the admin actor, action name, target service, relevant metadata, and timestamp. Audit entries are append-only through the application API and can be listed by admins in reverse chronological order.
