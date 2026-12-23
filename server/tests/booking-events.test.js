import { describe, expect, it, jest } from "@jest/globals";
import {
  emitBookingCreated,
  emitBookingStatusUpdated,
  emitProviderLocation,
  emitProviderLocationCleared
} from "../src/realtime/booking.events.js";

const booking = {
  _id: "64b000000000000000000001",
  customer: { _id: "64b000000000000000000002", name: "Customer" },
  provider: { _id: "64b000000000000000000003", name: "Provider" },
  service: { _id: "64b000000000000000000004", title: "Plumbing" },
  status: "on_the_way",
  startAt: new Date("2030-01-01T10:00:00.000Z"),
  endAt: new Date("2030-01-01T10:30:00.000Z"),
  priceAmount: 1200,
  currency: "INR",
  providerLocation: { latitude: 25.1, longitude: 88.1 }
};

function createIoMock() {
  const emitted = [];
  return {
    emitted,
    to: jest.fn((room) => ({
      emit: (event, payload) => emitted.push({ room, event, payload })
    }))
  };
}

describe("private realtime booking events", () => {
  it("sends booking-created events only to the booking customer and provider rooms", () => {
    const io = createIoMock();
    emitBookingCreated(io, booking);

    expect(io.emitted.map(({ room }) => room).sort()).toEqual([
      "user:64b000000000000000000002",
      "user:64b000000000000000000003"
    ]);
    expect(io.emitted.every(({ event }) => event === "booking:created")).toBe(true);
    expect(io.emitted[0].payload.booking).not.toHaveProperty("providerLocation");
  });

  it("sends booking status updates only to the booking participants", () => {
    const io = createIoMock();
    emitBookingStatusUpdated(io, booking, booking.provider._id);

    expect(io.emitted).toHaveLength(2);
    expect(io.emitted.map(({ room }) => room).sort()).toEqual([
      "user:64b000000000000000000002",
      "user:64b000000000000000000003"
    ]);
    expect(io.emitted[0].payload.changedBy).toBe(booking.provider._id);
  });

  it("sends provider location and clear events only to the customer room", () => {
    const io = createIoMock();
    const location = { latitude: 25.1, longitude: 88.1, accuracy: 10, updatedAt: new Date() };

    emitProviderLocation(io, booking, location);
    emitProviderLocationCleared(io, booking);

    expect(io.emitted).toHaveLength(2);
    expect(io.emitted[0].room).toBe("user:64b000000000000000000002");
    expect(io.emitted[0].event).toBe("booking:provider_location");
    expect(io.emitted[1].room).toBe("user:64b000000000000000000002");
    expect(io.emitted[1].event).toBe("booking:provider_location_cleared");
  });

  it("does not throw when realtime transport is unavailable", () => {
    expect(() => emitBookingCreated(null, booking)).not.toThrow();
    expect(() => emitBookingStatusUpdated(null, booking, booking.provider._id)).not.toThrow();
    expect(() => emitProviderLocation(null, booking, {})).not.toThrow();
    expect(() => emitProviderLocationCleared(null, booking)).not.toThrow();
  });
});
