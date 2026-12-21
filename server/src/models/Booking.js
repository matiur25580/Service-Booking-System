import mongoose from "mongoose";

const bookingSchema = new mongoose.Schema({
  customer: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  provider: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  service: { type: mongoose.Schema.Types.ObjectId, ref: "Service", required: true },
  slotIds: {
    type: [{ type: mongoose.Schema.Types.ObjectId, ref: "AvailabilitySlot" }],
    required: true,
    validate: {
      validator: (value) => Array.isArray(value) && value.length > 0,
      message: "A booking must reserve at least one availability slot."
    }
  },
  startAt: { type: Date, required: true },
  endAt: { type: Date, required: true },
  priceAmount: { type: Number, required: true, min: 0 },
  currency: { type: String, required: true, uppercase: true },
  status: {
    type: String,
    enum: ["pending", "confirmed", "on_the_way", "in_progress", "completed", "cancelled", "rejected"],
    default: "pending",
    index: true
  },
  cancellationReason: { type: String, trim: true, maxlength: 500, default: null },
  providerLocation: {
    latitude: { type: Number, min: -90, max: 90 },
    longitude: { type: Number, min: -180, max: 180 },
    accuracy: { type: Number, min: 0, max: 10000 },
    updatedAt: { type: Date }
  },
  statusHistory: [{
    status: {
      type: String,
      enum: ["pending", "confirmed", "on_the_way", "in_progress", "completed", "cancelled", "rejected"]
    },
    changedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    note: { type: String, trim: true, maxlength: 500 },
    changedAt: { type: Date, default: Date.now }
  }]
}, { timestamps: true });

bookingSchema.index({ slotIds: 1 }, { unique: true });
bookingSchema.index({ customer: 1, createdAt: -1 });
bookingSchema.index({ provider: 1, status: 1, startAt: 1 });

const Booking = mongoose.model("Booking", bookingSchema);
export default Booking;
