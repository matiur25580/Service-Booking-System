# Database Design

The initial MongoDB model is expected to use these collections. Exact schemas and indexes will be finalized before each feature is implemented.

| Collection | Responsibility |
| --- | --- |
| users | Authentication identity, contact details, and role |
| providerProfiles | Provider-specific profile, verification, and service area |
| categories | Service taxonomy |
| services | Provider-owned service listings, pricing, and duration |
| availabilitySlots | Provider availability and reservable time windows |
| bookings | Customer, provider, service, schedule, and lifecycle state |
| reviews | Customer feedback tied to completed bookings |
| notifications | Persisted in-app notifications |
| locationUpdates | Provider location samples for active bookings |

## Booking integrity

A client-side availability check is not sufficient. The booking workflow must reserve a slot atomically on the server and enforce uniqueness at the database level. The implementation will define a canonical slot identity and indexes before enabling booking creation.

## Booking lifecycle

Initial lifecycle proposal:

`pending → confirmed → on_the_way → in_progress → completed`

Cancellation and rejection transitions, allowed actors, and terminal states will be specified in the booking-domain implementation.
