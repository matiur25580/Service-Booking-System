import { getUserRoom } from "./socket.js";

const toBookingPayload = (booking) => ({
  id: booking._id.toString(),
  status: booking.status,
  startAt: booking.startAt,
  endAt: booking.endAt,
  priceAmount: booking.priceAmount,
  currency: booking.currency,
  service: booking.service ? {
    id: booking.service._id.toString(),
    title: booking.service.title
  } : null,
  customer: booking.customer ? {
    id: booking.customer._id.toString(),
    name: booking.customer.name
  } : null,
  provider: booking.provider ? {
    id: booking.provider._id.toString(),
    name: booking.provider.name
  } : null,
  updatedAt: booking.updatedAt
});

export const createBookingCreatedPayload = (booking) => ({
  event: "booking.created",
  booking: toBookingPayload(booking)
});

export const createBookingStatusUpdatedPayload = (booking, changedBy) => ({
  event: "booking.status_updated",
  changedBy: changedBy.toString(),
  booking: toBookingPayload(booking)
});

export const emitBookingCreated = (io, booking) => {
  if (!io) return;
  const payload = createBookingCreatedPayload(booking);
  io.to(getUserRoom(booking.provider._id)).emit("booking:created", payload);
  io.to(getUserRoom(booking.customer._id)).emit("booking:created", payload);
};

export const emitBookingStatusUpdated = (io, booking, changedBy) => {
  if (!io) return;
  const payload = createBookingStatusUpdatedPayload(booking, changedBy);
  io.to(getUserRoom(booking.provider._id)).emit("booking:status_updated", payload);
  io.to(getUserRoom(booking.customer._id)).emit("booking:status_updated", payload);
};

export const emitProviderLocation = (io, booking, location) => {
  if (!io) return;
  io.to(getUserRoom(booking.customer._id || booking.customer)).emit("booking:provider_location", {
    bookingId: booking._id.toString(),
    location
  });
};

export const emitProviderLocationCleared = (io, booking) => {
  if (!io) return;
  io.to(getUserRoom(booking.customer._id || booking.customer)).emit("booking:provider_location_cleared", {
    bookingId: booking._id.toString()
  });
};
