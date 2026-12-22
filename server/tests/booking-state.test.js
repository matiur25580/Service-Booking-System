import {
  BOOKING_STATUSES,
  getAllowedBookingTransitions,
  isBookingTransitionAllowed
} from "../src/domain/booking-state.js";

describe("booking lifecycle policy", () => {
  test("exposes the complete set of persisted booking statuses", () => {
    expect(BOOKING_STATUSES).toEqual([
      "pending",
      "confirmed",
      "on_the_way",
      "in_progress",
      "completed",
      "cancelled",
      "rejected"
    ]);
  });

  test.each([
    ["customer", "pending", ["cancelled"]],
    ["customer", "confirmed", ["cancelled"]],
    ["provider", "pending", ["confirmed", "rejected"]],
    ["provider", "confirmed", ["on_the_way"]],
    ["provider", "on_the_way", ["in_progress"]],
    ["provider", "in_progress", ["completed"]],
    ["customer", "completed", []],
    ["customer", "cancelled", []],
    ["customer", "rejected", []],
    ["provider", "completed", []],
    ["provider", "cancelled", []],
    ["provider", "rejected", []],
    ["admin", "pending", []],
    ["anonymous", "pending", []],
    ["unknown-role", "unknown-state", []]
  ])("%s may transition %s to exactly %j", (actorRole, currentStatus, expected) => {
    expect(getAllowedBookingTransitions({ actorRole, currentStatus })).toEqual(expected);
  });

  test.each([
    ["customer", "pending", "cancelled", true],
    ["customer", "confirmed", "cancelled", true],
    ["provider", "pending", "confirmed", true],
    ["provider", "pending", "rejected", true],
    ["provider", "confirmed", "on_the_way", true],
    ["provider", "on_the_way", "in_progress", true],
    ["provider", "in_progress", "completed", true],
    ["customer", "pending", "confirmed", false],
    ["customer", "confirmed", "completed", false],
    ["provider", "pending", "cancelled", false],
    ["provider", "completed", "confirmed", false],
    ["admin", "pending", "cancelled", false],
    ["provider", "unknown", "completed", false]
  ])("allows=%s", (actorRole, currentStatus, nextStatus, expected) => {
    expect(isBookingTransitionAllowed({ actorRole, currentStatus, nextStatus })).toBe(expected);
  });

  test("every configured transition targets a known booking status", () => {
    for (const actorRole of ["customer", "provider"]) {
      for (const currentStatus of BOOKING_STATUSES) {
        for (const nextStatus of getAllowedBookingTransitions({ actorRole, currentStatus })) {
          expect(BOOKING_STATUSES).toContain(nextStatus);
        }
      }
    }
  });

  test("does not expose mutable transition policy arrays", () => {
    const transitions = getAllowedBookingTransitions({
      actorRole: "provider",
      currentStatus: "pending"
    });

    expect(Object.isFrozen(transitions)).toBe(true);
  });
});
