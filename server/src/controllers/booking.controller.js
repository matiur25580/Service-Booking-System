import mongoose from "mongoose";
import { createHash } from "node:crypto";
import { getAllowedBookingTransitions } from "../domain/booking-state.js";
import AvailabilitySlot from "../models/AvailabilitySlot.js";
import Booking from "../models/Booking.js";
import IdempotencyRecord from "../models/IdempotencyRecord.js";
import Service from "../models/Service.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import NotificationOutboxEvent from "../models/NotificationOutboxEvent.js";
import { publishOutboxEvent } from "../queues/booking-notifications.js";
import { createBookingCreatedPayload, createBookingStatusUpdatedPayload } from "../realtime/booking.events.js";
import { createBookingInboxNotifications } from "../utils/booking-notifications.js";
import Payment from "../models/Payment.js";
import { refundBookingPaymentIfEligible } from "../services/payment.service.js";

const SLOT_MS = 15 * 60 * 1000;
const bookingPopulation = [
  { path: "service", select: "title description durationMinutes priceAmount currency" },
  { path: "customer", select: "name email" },
  { path: "provider", select: "name" }
];

const BOOKING_CREATE_OPERATION = "booking.create.v1";
const IDEMPOTENCY_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;
const BOOKING_CREATED_MESSAGE = "Booking request created. Waiting for provider confirmation.";

const readIdempotencyKey = (req) => {
  const supplied = req.get("Idempotency-Key");
  if (supplied === undefined) return null;

  const key = supplied.trim();
  if (key.length < 8 || key.length > 128 || !/^[A-Za-z0-9._:-]+$/.test(key)) {
    const error = new Error("Idempotency-Key must contain 8–128 letters, digits, dots, underscores, colons, or hyphens.");
    error.statusCode = 400;
    throw error;
  }
  return key;
};

const hashBookingIntent = ({ serviceId, startAt }) => createHash("sha256")
  .update(JSON.stringify({
    serviceId: String(serviceId).toLowerCase(),
    startAt: new Date(startAt).toISOString()
  }))
  .digest("hex");

const sendBookingReplay = async ({ res, customerId, record }) => {
  if (!record) return false;

  const booking = await Booking.findOne({ _id: record.resourceId, customer: customerId })
    .populate(bookingPopulation);
  if (!booking) {
    const error = new Error("The original booking for this idempotency key is no longer available.");
    error.statusCode = 409;
    throw error;
  }

  res.set("Idempotency-Replayed", "true");
  res.set("Idempotency-Key-Expires-At", record.expiresAt.toISOString());
  res.status(record.responseStatus || 201).json({
    success: true,
    message: BOOKING_CREATED_MESSAGE,
    data: { booking }
  });
  return true;
};

export const createBooking = asyncHandler(async (req, res) => {
  const { serviceId, startAt } = req.validated.body;
  const start = new Date(startAt);
  if (start <= new Date() || start.getTime() % SLOT_MS !== 0) {
    return res.status(400).json({ success: false, message: "Choose a future start time aligned to a 15-minute boundary." });
  }

  const idempotencyKey = readIdempotencyKey(req);
  const requestHash = idempotencyKey ? hashBookingIntent({ serviceId, startAt }) : null;
  const idempotencyScope = idempotencyKey ? {
    actor: req.user._id,
    operation: BOOKING_CREATE_OPERATION,
    key: idempotencyKey
  } : null;

  if (idempotencyScope) {
    // MongoDB TTL cleanup is asynchronous. Remove an expired matching key
    // explicitly so a client can safely start a new intent after the window.
    await IdempotencyRecord.deleteOne({
      ...idempotencyScope,
      expiresAt: { $lte: new Date() }
    });
  }

  const session = await mongoose.startSession();
  let createdBooking;
  let createdOutboxEvent;
  let replayedRecord;

  try {
    await session.withTransaction(async () => {
      createdBooking = undefined;
      createdOutboxEvent = undefined;
      replayedRecord = undefined;

      if (idempotencyScope) {
        const existing = await IdempotencyRecord.findOne(idempotencyScope).session(session);
        if (existing) {
          if (existing.requestHash !== requestHash) {
            const error = new Error("This Idempotency-Key was already used with a different booking request.");
            error.statusCode = 409;
            throw error;
          }
          replayedRecord = existing;
          return;
        }
      }

      const service = await Service.findOne({ _id: serviceId, status: "active" }).session(session);
      if (!service) {
        const error = new Error("Active service not found.");
        error.statusCode = 404;
        throw error;
      }
      if (service.provider.equals(req.user._id)) {
        const error = new Error("Providers cannot book their own services.");
        error.statusCode = 403;
        throw error;
      }
      if (service.durationMinutes % 15 !== 0) {
        const error = new Error("This service duration is not compatible with 15-minute booking slots.");
        error.statusCode = 409;
        throw error;
      }

      const requiredSlots = service.durationMinutes / 15;
      const slots = await AvailabilitySlot.find({
        provider: service.provider,
        service: service._id,
        status: "available",
        startAt: { $gte: start, $lt: new Date(start.getTime() + service.durationMinutes * 60 * 1000) }
      }).sort({ startAt: 1 }).session(session);

      const contiguous = slots.length === requiredSlots && slots.every((slot, index) => (
        slot.startAt.getTime() === start.getTime() + index * SLOT_MS
        && slot.endAt.getTime() === slot.startAt.getTime() + SLOT_MS
      ));

      if (!contiguous) {
        const error = new Error("The selected time is no longer available. Please choose another slot.");
        error.statusCode = 409;
        throw error;
      }

      const slotIds = slots.map((slot) => slot._id);
      const reservation = await AvailabilitySlot.updateMany(
        { _id: { $in: slotIds }, status: "available" },
        { $set: { status: "booked" } },
        { session }
      );

      if (reservation.modifiedCount !== requiredSlots) {
        const error = new Error("Another customer has reserved this time. Please choose another slot.");
        error.statusCode = 409;
        throw error;
      }

      const [booking] = await Booking.create([{
        customer: req.user._id,
        provider: service.provider,
        service: service._id,
        slotIds,
        startAt: start,
        endAt: new Date(start.getTime() + service.durationMinutes * 60 * 1000),
        priceAmount: service.priceAmount,
        currency: service.currency,
        status: "pending",
        statusHistory: [{ status: "pending", changedBy: req.user._id, note: "Booking requested." }]
      }], { session });

      await AvailabilitySlot.updateMany(
        { _id: { $in: slotIds } },
        { $set: { booking: booking._id } },
        { session }
      );
      await booking.populate(bookingPopulation.map(({ path, select }) => ({
        path,
        select,
        options: { session }
      })));
      const outboxEventId = new mongoose.Types.ObjectId();
      const [outboxEvent] = await NotificationOutboxEvent.create([{
        _id: outboxEventId,
        eventName: "booking:created",
        recipientIds: [booking.provider._id, booking.customer._id],
        payload: {
          ...createBookingCreatedPayload(booking),
          eventId: outboxEventId.toString()
        }
      }], { session });
      await createBookingInboxNotifications({
        booking, eventId: outboxEventId.toString(), type: "booking_created", session
      });

      if (idempotencyScope) {
        await IdempotencyRecord.create([{
          ...idempotencyScope,
          requestHash,
          resourceId: booking._id,
          responseStatus: 201,
          expiresAt: new Date(Date.now() + IDEMPOTENCY_RETENTION_MS)
        }], { session });
      }

      createdOutboxEvent = outboxEvent;
      createdBooking = booking;
    });
  } catch (error) {
    if (idempotencyScope && error.code === 11000) {
      const existing = await IdempotencyRecord.findOne(idempotencyScope);
      if (existing) {
        if (existing.requestHash !== requestHash) {
          const conflict = new Error("This Idempotency-Key was already used with a different booking request.");
          conflict.statusCode = 409;
          throw conflict;
        }
        replayedRecord = existing;
      } else {
        throw error;
      }
    } else {
      throw error;
    }
  } finally {
    await session.endSession();
  }

  if (replayedRecord) {
    await sendBookingReplay({ res, customerId: req.user._id, record: replayedRecord });
    return;
  }

  await createdBooking.populate(bookingPopulation);
  await publishOutboxEvent(req.app.get("io"), createdOutboxEvent._id);
  return res.status(201).json({
    success: true,
    message: BOOKING_CREATED_MESSAGE,
    data: { booking: createdBooking }
  });
});

export const listMyBookings = asyncHandler(async (req, res) => {
  const { page, limit, status } = req.validated.query;
  const ownerField = req.user.role === "customer" ? "customer" : "provider";
  const filter = { [ownerField]: req.user._id };
  if (status) filter.status = status;

  const [bookings, total] = await Promise.all([
    Booking.find(filter)
      .populate(bookingPopulation)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Booking.countDocuments(filter)
  ]);

  const payments = await Payment.find({ booking: { $in: bookings.map((booking) => booking._id) } })
    .select("booking status refundStatus amountPaise currency")
    .lean();
  const paymentByBooking = new Map(payments.map((payment) => [payment.booking.toString(), payment]));
  const bookingsWithPayments = bookings.map((booking) => ({
    ...booking,
    payment: paymentByBooking.get(booking._id.toString()) || null
  }));

  return res.status(200).json({
    success: true,
    data: { bookings: bookingsWithPayments, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } }
  });
});

export const updateBookingStatus = asyncHandler(async (req, res) => {
  const { status, note } = req.validated.body;
  const session = await mongoose.startSession();
  let updatedBooking;
  let updatedOutboxEvent;

  try {
    await session.withTransaction(async () => {
      const booking = await Booking.findById(req.validated.params.id).session(session);
      if (!booking) {
        const error = new Error("Booking not found.");
        error.statusCode = 404;
        throw error;
      }

      const isCustomer = booking.customer.equals(req.user._id) && req.user.role === "customer";
      const isProvider = booking.provider.equals(req.user._id) && req.user.role === "provider";
      if (!isCustomer && !isProvider) {
        const error = new Error("You do not have access to this booking.");
        error.statusCode = 403;
        throw error;
      }

      const actorRole = isCustomer ? "customer" : "provider";
      const allowed = getAllowedBookingTransitions({
        actorRole,
        currentStatus: booking.status
      });

      if (!allowed.includes(status)) {
        const error = new Error(`Transition from ${booking.status} to ${status} is not allowed for this account.`);
        error.statusCode = 409;
        throw error;
      }

      if (status === "cancelled" || status === "rejected") {
        const released = await AvailabilitySlot.updateMany(
          { _id: { $in: booking.slotIds }, booking: booking._id, status: "booked" },
          { $set: { status: "available", booking: null } },
          { session }
        );
        if (released.modifiedCount !== booking.slotIds.length) {
          const error = new Error("Could not safely release every reserved slot.");
          error.statusCode = 409;
          throw error;
        }
      }

      if (["cancelled", "rejected"].includes(status) && booking.rescheduleRequest?.status === "pending") {
        const pendingRequest = booking.rescheduleRequest;
        pendingRequest.status = "withdrawn";
        pendingRequest.respondedAt = new Date();
        pendingRequest.responseNote = "The booking was " + status + " before the reschedule request was resolved.";
        booking.rescheduleHistory.push({
          fromStartAt: booking.startAt,
          toStartAt: pendingRequest.requestedStartAt,
          requestedBy: pendingRequest.requestedBy,
          respondedBy: req.user._id,
          decision: "withdrawn",
          note: pendingRequest.responseNote
        });
      }

      booking.status = status;
      if (["completed", "cancelled", "rejected"].includes(status)) {
        booking.providerLocation = undefined;
      }
      if (status === "cancelled" || status === "rejected") {
        booking.cancellationReason = note || (status === "rejected" ? "Rejected by provider." : null);
      }
      booking.statusHistory.push({ status, changedBy: req.user._id, note });
      await booking.save({ session });
      await booking.populate(bookingPopulation.map(({ path, select }) => ({
        path,
        select,
        options: { session }
      })));
      const outboxEventId = new mongoose.Types.ObjectId();
      const [outboxEvent] = await NotificationOutboxEvent.create([{
        _id: outboxEventId,
        eventName: "booking:status_updated",
        recipientIds: [booking.provider._id, booking.customer._id],
        payload: {
          ...createBookingStatusUpdatedPayload(booking, req.user._id),
          eventId: outboxEventId.toString()
        }
      }], { session });
      await createBookingInboxNotifications({
        booking, eventId: outboxEventId.toString(), type: "booking_status_updated",
        actorId: req.user._id, session
      });
      updatedOutboxEvent = outboxEvent;
      updatedBooking = booking;
    });
  } finally {
    await session.endSession();
  }

  await updatedBooking.populate(bookingPopulation);
  let refund = null;
  if (["cancelled", "rejected"].includes(status)) {
    try {
      refund = await refundBookingPaymentIfEligible(updatedBooking._id);
    } catch (error) {
      // Booking status is durable. The payment record remains refund_pending and
      // an admin can retry with the same provider idempotency key.
      console.error("Automatic booking refund requires reconciliation:", {
        bookingId: updatedBooking._id.toString(), message: error.message
      });
      refund = { pending: true };
    }
  }
  try {
    await publishOutboxEvent(req.app.get("io"), updatedOutboxEvent._id);
  } catch (error) {
    console.error("Booking status notification remains in the durable outbox:", error.message);
  }
  return res.status(200).json({
    success: true,
    message: status === "cancelled" || status === "rejected"
      ? "Booking status updated. Any captured payment is being fully refunded."
      : "Booking status updated.",
    data: { booking: updatedBooking, refund }
  });
});


const RESCHEDULE_NOTICE_HOURS = 12;

const createRescheduleEventPayload = (booking) => ({
  event: "booking.reschedule_updated",
  booking: {
    id: booking._id.toString(),
    status: booking.status,
    startAt: booking.startAt,
    endAt: booking.endAt,
    serviceTitle: booking.service?.title || "Booked service"
  },
  rescheduleRequest: {
    status: booking.rescheduleRequest.status,
    requestedStartAt: booking.rescheduleRequest.requestedStartAt,
    responseNote: booking.rescheduleRequest.responseNote
  }
});

const getAvailableRescheduleSlots = async ({ booking, startAt, session }) => {
  const service = await Service.findById(booking.service).session(session);
  if (!service || service.durationMinutes % 15 !== 0) {
    const error = new Error("The booked service is not available for rescheduling.");
    error.statusCode = 409;
    throw error;
  }

  const requiredSlots = service.durationMinutes / 15;
  const endAt = new Date(startAt.getTime() + service.durationMinutes * 60 * 1000);
  const slots = await AvailabilitySlot.find({
    provider: booking.provider,
    service: booking.service,
    status: "available",
    startAt: { $gte: startAt, $lt: endAt }
  }).sort({ startAt: 1 }).session(session);

  const contiguous = slots.length === requiredSlots && slots.every((slot, index) => (
    slot.startAt.getTime() === startAt.getTime() + index * SLOT_MS
    && slot.endAt.getTime() === slot.startAt.getTime() + SLOT_MS
  ));
  if (!contiguous) {
    const error = new Error("The requested time is no longer available. Choose another time.");
    error.statusCode = 409;
    throw error;
  }
  return { slots, endAt };
};

const persistRescheduleNotification = async ({ booking, actorId, type, session }) => {
  await booking.populate(bookingPopulation.map(({ path, select }) => ({
    path,
    select,
    options: { session }
  })));
  const eventId = new mongoose.Types.ObjectId();
  const [event] = await NotificationOutboxEvent.create([{
    _id: eventId,
    eventName: "booking:reschedule_updated",
    recipientIds: [booking.provider._id, booking.customer._id],
    payload: {
      ...createRescheduleEventPayload(booking),
      eventId: eventId.toString()
    }
  }], { session });
  await createBookingInboxNotifications({
    booking,
    eventId: eventId.toString(),
    type,
    actorId,
    session
  });
  return event;
};

const publishRescheduleNotification = async (event) => {
  try {
    await publishOutboxEvent(null, event._id);
  } catch (error) {
    console.error("Reschedule notification remains in the durable outbox:", error.message);
  }
};

export const requestBookingReschedule = asyncHandler(async (req, res) => {
  const { startAt: requestedStartAt, reason } = req.validated.body;
  const newStart = new Date(requestedStartAt);
  const minimumStart = Date.now() + RESCHEDULE_NOTICE_HOURS * 60 * 60 * 1000;
  if (newStart.getTime() < minimumStart || newStart.getTime() % SLOT_MS !== 0) {
    return res.status(400).json({
      success: false,
      message: "Choose a new start time at least 12 hours from now and aligned to a 15-minute boundary."
    });
  }

  const session = await mongoose.startSession();
  let updatedBooking;
  let outboxEvent;
  try {
    await session.withTransaction(async () => {
      const booking = await Booking.findById(req.validated.params.id).session(session);
      if (!booking) {
        const error = new Error("Booking not found.");
        error.statusCode = 404;
        throw error;
      }
      if (!booking.customer.equals(req.user._id) || req.user.role !== "customer") {
        const error = new Error("Only the customer who owns this booking can request a new time.");
        error.statusCode = 403;
        throw error;
      }
      if (booking.status !== "confirmed" || booking.startAt.getTime() < minimumStart) {
        const error = new Error("Rescheduling is available only for confirmed bookings at least 12 hours before the appointment.");
        error.statusCode = 409;
        throw error;
      }
      if (booking.rescheduleRequest?.status === "pending") {
        const error = new Error("A reschedule request is already awaiting provider approval.");
        error.statusCode = 409;
        throw error;
      }
      if (newStart.getTime() === booking.startAt.getTime()) {
        const error = new Error("The requested time must differ from the current appointment.");
        error.statusCode = 400;
        throw error;
      }

      const { endAt } = await getAvailableRescheduleSlots({ booking, startAt: newStart, session });
      booking.rescheduleRequest = {
        requestedBy: req.user._id,
        originalStartAt: booking.startAt,
        requestedStartAt: newStart,
        requestedEndAt: endAt,
        requestedAt: new Date(),
        status: "pending",
        respondedAt: null,
        responseNote: reason || null
      };
      await booking.save({ session });
      outboxEvent = await persistRescheduleNotification({
        booking, actorId: req.user._id, type: "booking_reschedule_requested", session
      });
      updatedBooking = booking;
    });
  } finally {
    await session.endSession();
  }

  await publishRescheduleNotification(outboxEvent);
  return res.status(201).json({
    success: true,
    message: "Reschedule request sent. Your current appointment remains reserved until the provider responds.",
    data: { booking: updatedBooking }
  });
});

export const respondToBookingReschedule = asyncHandler(async (req, res) => {
  const { decision, note } = req.validated.body;
  const session = await mongoose.startSession();
  let updatedBooking;
  let outboxEvent;
  try {
    await session.withTransaction(async () => {
      const booking = await Booking.findById(req.validated.params.id).session(session);
      if (!booking) {
        const error = new Error("Booking not found.");
        error.statusCode = 404;
        throw error;
      }
      if (!booking.provider.equals(req.user._id) || req.user.role !== "provider") {
        const error = new Error("Only the provider assigned to this booking can respond.");
        error.statusCode = 403;
        throw error;
      }
      if (booking.status !== "confirmed" || booking.rescheduleRequest?.status !== "pending") {
        const error = new Error("There is no pending reschedule request for this booking.");
        error.statusCode = 409;
        throw error;
      }

      const request = booking.rescheduleRequest;
      if (decision === "approve") {
        if (request.requestedStartAt.getTime() < Date.now() + RESCHEDULE_NOTICE_HOURS * 60 * 60 * 1000) {
          const error = new Error("The requested time is now inside the 12-hour rescheduling notice window.");
          error.statusCode = 409;
          throw error;
        }
        const { slots, endAt } = await getAvailableRescheduleSlots({
          booking, startAt: request.requestedStartAt, session
        });
        const newSlotIds = slots.map((slot) => slot._id);
        const reservation = await AvailabilitySlot.updateMany(
          { _id: { $in: newSlotIds }, status: "available", booking: null },
          { $set: { status: "booked", booking: booking._id } },
          { session }
        );
        if (reservation.modifiedCount !== newSlotIds.length) {
          const error = new Error("The requested time was just booked by someone else. The original appointment is unchanged.");
          error.statusCode = 409;
          throw error;
        }

        const released = await AvailabilitySlot.updateMany(
          { _id: { $in: booking.slotIds }, booking: booking._id, status: "booked" },
          { $set: { status: "available", booking: null } },
          { session }
        );
        if (released.modifiedCount !== booking.slotIds.length) {
          const error = new Error("Could not safely release the original appointment slots.");
          error.statusCode = 409;
          throw error;
        }

        const previousStartAt = booking.startAt;
        booking.slotIds = newSlotIds;
        booking.startAt = request.requestedStartAt;
        booking.endAt = endAt;
        request.status = "approved";
        request.respondedAt = new Date();
        request.responseNote = note || null;
        booking.rescheduleHistory.push({
          fromStartAt: previousStartAt,
          toStartAt: booking.startAt,
          requestedBy: request.requestedBy,
          respondedBy: req.user._id,
          decision: "approved",
          note: note || null
        });
      } else {
        request.status = "rejected";
        request.respondedAt = new Date();
        request.responseNote = note || "The provider could not accept the requested time.";
        booking.rescheduleHistory.push({
          fromStartAt: booking.startAt,
          toStartAt: request.requestedStartAt,
          requestedBy: request.requestedBy,
          respondedBy: req.user._id,
          decision: "rejected",
          note: request.responseNote
        });
      }

      await booking.save({ session });
      outboxEvent = await persistRescheduleNotification({
        booking, actorId: req.user._id, type: "booking_reschedule_updated", session
      });
      updatedBooking = booking;
    });
  } finally {
    await session.endSession();
  }

  await publishRescheduleNotification(outboxEvent);
  return res.status(200).json({
    success: true,
    message: decision === "approve"
      ? "Reschedule approved. The new time is reserved and the original slots have been released."
      : "Reschedule declined. The original appointment remains unchanged.",
    data: { booking: updatedBooking }
  });
});

export const withdrawBookingReschedule = asyncHandler(async (req, res) => {
  const session = await mongoose.startSession();
  let updatedBooking;
  let outboxEvent;
  try {
    await session.withTransaction(async () => {
      const booking = await Booking.findById(req.validated.params.id).session(session);
      if (!booking) {
        const error = new Error("Booking not found.");
        error.statusCode = 404;
        throw error;
      }
      if (!booking.customer.equals(req.user._id) || req.user.role !== "customer") {
        const error = new Error("Only the customer who owns this booking can withdraw the request.");
        error.statusCode = 403;
        throw error;
      }
      if (booking.rescheduleRequest?.status !== "pending") {
        const error = new Error("There is no pending reschedule request to withdraw.");
        error.statusCode = 409;
        throw error;
      }

      const request = booking.rescheduleRequest;
      request.status = "withdrawn";
      request.respondedAt = new Date();
      request.responseNote = "Withdrawn by customer.";
      booking.rescheduleHistory.push({
        fromStartAt: booking.startAt,
        toStartAt: request.requestedStartAt,
        requestedBy: req.user._id,
        respondedBy: req.user._id,
        decision: "withdrawn",
        note: request.responseNote
      });
      await booking.save({ session });
      outboxEvent = await persistRescheduleNotification({
        booking, actorId: req.user._id, type: "booking_reschedule_updated", session
      });
      updatedBooking = booking;
    });
  } finally {
    await session.endSession();
  }

  await publishRescheduleNotification(outboxEvent);
  return res.status(200).json({
    success: true,
    message: "Reschedule request withdrawn. Your original appointment remains unchanged.",
    data: { booking: updatedBooking }
  });
});
