import mongoose from "mongoose";

const notificationOutboxEventSchema = new mongoose.Schema({
  eventName: {
    type: String,
    enum: ["booking:created", "booking:status_updated", "booking:reschedule_updated"],
    required: true
  },
  recipientIds: {
    type: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
    required: true,
    validate: {
      validator: (value) => Array.isArray(value) && value.length > 0,
      message: "An outbox event must have at least one recipient."
    }
  },
  payload: { type: mongoose.Schema.Types.Mixed, required: true },
  status: {
    type: String,
    enum: ["pending", "delivered", "dead_letter"],
    default: "pending",
    index: true
  },
  attempts: { type: Number, default: 0, min: 0 },
  lastError: { type: String, maxlength: 1000, default: null },
  deliveredAt: { type: Date, default: null }
}, { timestamps: true });

notificationOutboxEventSchema.index({ status: 1, createdAt: 1 });

const NotificationOutboxEvent = mongoose.model("NotificationOutboxEvent", notificationOutboxEventSchema);
export default NotificationOutboxEvent;
