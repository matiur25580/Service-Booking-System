import mongoose from "mongoose";

const availabilitySlotSchema = new mongoose.Schema({
  provider: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  service: { type: mongoose.Schema.Types.ObjectId, ref: "Service", required: true },
  startAt: { type: Date, required: true },
  endAt: { type: Date, required: true },
  status: { type: String, enum: ["available", "booked", "blocked"], default: "available" },
  booking: { type: mongoose.Schema.Types.ObjectId, ref: "Booking", default: null }
}, { timestamps: true });

availabilitySlotSchema.index({ provider: 1, startAt: 1 }, { unique: true });
availabilitySlotSchema.index({ service: 1, status: 1, startAt: 1 });
availabilitySlotSchema.index({ provider: 1, status: 1, startAt: 1 });

const AvailabilitySlot = mongoose.model("AvailabilitySlot", availabilitySlotSchema);
export default AvailabilitySlot;
