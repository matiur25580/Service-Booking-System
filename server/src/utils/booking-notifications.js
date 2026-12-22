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
        startAt: booking.startAt
      },
      dedupeKey: eventId + ":" + id.toString()
    };
  });

  // A single ordered insert keeps both recipient records inside the same
  // MongoDB transaction without issuing parallel save operations on its session.
  await Notification.insertMany(documents, { session, ordered: true });
};
