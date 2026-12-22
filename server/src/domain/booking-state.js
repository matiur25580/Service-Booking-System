/**
 * Booking lifecycle policy.
 *
 * Keep actor-specific transitions in one domain module so HTTP handlers,
 * background workers, and future administrative workflows can share the
 * same business invariant instead of maintaining duplicated conditionals.
 *
 * This module is deliberately pure: persistence, authorization ownership,
 * side effects, and timestamps remain the responsibility of application
 * services/controllers.
 */

export const BOOKING_STATUSES = Object.freeze([
  "pending",
  "confirmed",
  "on_the_way",
  "in_progress",
  "completed",
  "cancelled",
  "rejected"
]);

const TRANSITIONS_BY_ACTOR = Object.freeze({
  customer: Object.freeze({
    pending: Object.freeze(["cancelled"]),
    confirmed: Object.freeze(["cancelled"])
  }),
  provider: Object.freeze({
    pending: Object.freeze(["confirmed", "rejected"]),
    confirmed: Object.freeze(["on_the_way"]),
    on_the_way: Object.freeze(["in_progress"]),
    in_progress: Object.freeze(["completed"])
  })
});

/**
 * Return the statuses an actor may transition a booking into.
 * Unknown roles and terminal/unknown states intentionally return no options.
 */
export const getAllowedBookingTransitions = ({ actorRole, currentStatus }) => (
  TRANSITIONS_BY_ACTOR[actorRole]?.[currentStatus] || []
);

/**
 * Check whether a requested lifecycle transition is valid for an actor.
 * Resource ownership must be checked separately before calling this function.
 */
export const isBookingTransitionAllowed = ({ actorRole, currentStatus, nextStatus }) => (
  getAllowedBookingTransitions({ actorRole, currentStatus }).includes(nextStatus)
);
