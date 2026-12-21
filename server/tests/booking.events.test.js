import { describe, expect, test } from "@jest/globals";
import {
  emitBookingCreated,
  emitBookingStatusUpdated
} from "../src/realtime/booking.events.js";

const makeBooking = () => ({
  _id: "booking-1",
  status: "pending",
  startAt: new Date("2027-01-05T10:00:00.000Z"),
  endAt: new Date("2027-01-05T11:00:00.000Z"),
  priceAmount: 75,
  currency: "USD",
  service: { _id: "service-1", title: "Home plumbing" },
  customer: { _id: "customer-1", name: "Customer One", email: "private@example.com" },
  provider: { _id: "provider-1", name: "Provider One" },
  updatedAt: new Date("2027-01-01T00:00:00.000Z")
});

const createIoMock = () => {
  const emitted = [];
  return {
    emitted,
    to(room) {
      return {
        emit(event, payload) {
          emitted.push({ room, event, payload });
        }
      };
    }
  };
};

describe("booking realtime event publishers", () => {
  test("notifies only the booking customer and provider when a booking is created", () => {
    const io = createIoMock();
    emitBookingCreated(io, makeBooking());

    expect(io.emitted).toHaveLength(2);
    expect(io.emitted.map(({ room }) => room).sort()).toEqual(["user:customer-1", "user:provider-1"]);
    expect(io.emitted.every(({ event }) => event === "booking:created")).toBe(true);
    expect(io.emitted[0].payload.event).toBe("booking.created");
    expect(io.emitted[0].payload.booking.service.title).toBe("Home plumbing");
    expect(io.emitted[0].payload.booking.customer.email).toBeUndefined();
    expect(io.emitted[0].payload.booking).not.toHaveProperty("password");
  });

  test("notifies both parties after a status transition with the actor ID", () => {
    const io = createIoMock();
    const booking = makeBooking();
    booking.status = "confirmed";

    emitBookingStatusUpdated(io, booking, "provider-1");

    expect(io.emitted).toHaveLength(2);
    expect(io.emitted.every(({ event }) => event === "booking:status_updated")).toBe(true);
    expect(io.emitted[0].payload.event).toBe("booking.status_updated");
    expect(io.emitted[0].payload.changedBy).toBe("provider-1");
    expect(io.emitted[0].payload.booking.status).toBe("confirmed");
  });

  test("does not throw when the HTTP app has no Socket.IO instance", () => {
    expect(() => emitBookingCreated(null, makeBooking())).not.toThrow();
    expect(() => emitBookingStatusUpdated(undefined, makeBooking(), "provider-1")).not.toThrow();
  });
});
