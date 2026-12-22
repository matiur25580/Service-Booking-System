import mongoose from "mongoose";

const razorpayWebhookEventSchema = new mongoose.Schema({
  eventId: { type: String, required: true, unique: true, index: true },
  eventName: { type: String, required: true },
  status: { type: String, enum: ["received", "processed", "failed"], default: "received", index: true },
  attempts: { type: Number, default: 0 },
  lastError: { type: String, maxlength: 500, default: null },
  processedAt: { type: Date, default: null }
}, { timestamps: true });

const RazorpayWebhookEvent = mongoose.model("RazorpayWebhookEvent", razorpayWebhookEventSchema);
export default RazorpayWebhookEvent;
