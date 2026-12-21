# Database Design

The MongoDB collections are introduced alongside their feature phases.

| Collection | Responsibility |
| --- | --- |
| users | Authentication identity, contact details, and role |
| refreshsessions | Hashed refresh-token sessions, expiry, and revocation |
| categories | Service taxonomy and public visibility |
| services | Provider-owned service listings, pricing, duration, moderation state |
| providerProfiles | Provider-specific profile, verification, and service area |
| availabilitySlots | Provider availability and reservable time windows |
| bookings | Customer, provider, service, schedule, and lifecycle state |
| reviews | Customer feedback tied to completed bookings |
| notifications | Persisted in-app notifications |
| locationUpdates | Provider location samples for active bookings |

## Categories

Category documents contain `name`, generated unique `slug`, optional `description`, and `isActive`. Public category discovery returns active categories only. Category deactivation is blocked while active or pending-review services depend on it.

## Services

Service documents reference a provider (`users`) and category, and store `title`, `description`, `priceAmount`, ISO-style three-letter `currency`, `durationMinutes`, image URLs, moderation `status`, and optional `rejectionReason`.

Moderation states:

- `pending_review`: new or provider-edited listing awaiting admin approval.
- `active`: approved and visible to customers.
- `rejected`: admin rejected the listing; provider can edit and resubmit.
- `inactive`: provider deactivated the listing.

Indexes:

- Text index on service title and description for catalog search.
- Compound index on status, category, price, and creation date for public catalog filters.
- Compound index on provider, status, and creation date for provider dashboards.
- Unique indexes on category name and slug.

Provider ownership is enforced by querying service records with both `_id` and the authenticated provider ID. A provider ID supplied by the client is never used to establish ownership.

## Booking integrity

A client-side availability check is not sufficient. The booking workflow must reserve a slot atomically on the server and enforce uniqueness at the database level. The implementation will define a canonical slot identity and indexes before enabling booking creation.

## Booking lifecycle

Initial lifecycle proposal:

`pending → confirmed → on_the_way → in_progress → completed`

Cancellation and rejection transitions, allowed actors, and terminal states will be specified in the booking-domain implementation.
