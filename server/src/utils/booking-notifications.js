import Notification from "../models/Notification.js";

export const createBookingInboxNotifications = async ({ booking, eventId, type, actorId, session }) => {
  const serviceTitle = booking.service?.title || "Booked service";
  const recipients = [
    { id: booking.customer._id, role: "customer" },
    { id: booking.provider._id, role: "provider" }
  ];

  const documents = recipients.map(({ id, role }) => {
    const isActor = actorId && id.toString() === actorId.toString();
    let title;
    let message;

    if (type === "booking_created") {
      title = role === "provider" ? "New booking request" : "Booking request submitted";
      message = role === "provider"
        ? "A customer requested " + serviceTitle + ". Review the booking to respond."
        : "Your booking request for " + serviceTitle + " has been sent to the provider.";
    } else if (type === "booking_reschedule_requested") {
      title = role === "provider" ? "New reschedule request" : "Reschedule request sent";
      message = role === "provider"
        ? "The customer requested a new time for " + serviceTitle + ": " + booking.rescheduleRequest.requestedStartAt.toISOString() + "."
        : "Your request to move " + serviceTitle + " to " + booking.rescheduleRequest.requestedStartAt.toISOString() + " is awaiting provider approval.";
    } else if (type === "booking_reschedule_updated") {
      const decision = booking.rescheduleRequest.status;
      title = decision === "approved"
        ? (isActor ? "Reschedule approved" : "Your new booking time is confirmed")
        : decision === "rejected"
          ? (isActor ? "Reschedule declined" : "Your reschedule request was declined")
          : "Reschedule request withdrawn";
      message = decision === "approved"
        ? "The booking for " + serviceTitle + " is now scheduled for " + booking.startAt.toISOString() + "."
        : decision === "rejected"
          ? "The original booking time remains unchanged. " + (booking.rescheduleRequest.responseNote || "The provider could not accept the requested time.")
          : "The customer withdrew the reschedule request. The original booking time remains unchanged.";
    } else {
      title = isActor ? "Booking updated" : "Booking status changed";
      message = "The booking for " + serviceTitle + " is now " + booking.status.replaceAll("_", " ") + ".";
    }

    return {
      recipient: id,
      type,
      title,
      message,
      data: {
        bookingId: booking._id,
        status: booking.status,
        serviceTitle,
        startAt: booking.startAt,
        requestedStartAt: booking.rescheduleRequest?.requestedStartAt || null
      },
      dedupeKey: eventId + ":" + id.toString()
    };
  });

  await Notification.insertMany(documents, { session, ordered: true });
};
