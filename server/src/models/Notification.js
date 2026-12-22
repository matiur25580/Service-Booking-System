import mongoose from "mongoose";

const notificationSchema = new mongoose.Schema({
  recipient: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  type: { type: String, enum: ["booking_created", "booking_status_updated", "booking_reschedule_requested", "booking_reschedule_updated"], required: true },
  title: { type: String, required: true, trim: true, maxlength: 120 },
  message: { type: String, required: true, trim: true, maxlength: 500 },
  data: {
    bookingId: { type: mongoose.Schema.Types.ObjectId, ref: "Booking", required: true },
    status: { type: String, required: true },
    serviceTitle: { type: String, required: true, maxlength: 160 },
    startAt: { type: Date, required: true },
    requestedStartAt: { type: Date, default: null }
  },
  dedupeKey: { type: String, required: true, maxlength: 160 },
  readAt: { type: Date, default: null, index: true }
}, { timestamps: true });

notificationSchema.index({ recipient: 1, createdAt: -1 });
notificationSchema.index({ recipient: 1, readAt: 1, createdAt: -1 });
notificationSchema.index({ recipient: 1, dedupeKey: 1 }, { unique: true });

const Notification = mongoose.model("Notification", notificationSchema);
export default Notification;
