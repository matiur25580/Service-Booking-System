import mongoose from "mongoose";

const idempotencyRecordSchema = new mongoose.Schema({
  actor: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  operation: { type: String, required: true, enum: ["booking.create.v1"] },
  key: { type: String, required: true, minlength: 8, maxlength: 128 },
  requestHash: { type: String, required: true, match: /^[a-f0-9]{64}$/ },
  resourceId: { type: mongoose.Schema.Types.ObjectId, ref: "Booking", required: true },
  responseStatus: { type: Number, required: true, default: 201 },
  expiresAt: { type: Date, required: true }
}, { timestamps: true });

idempotencyRecordSchema.index({ actor: 1, operation: 1, key: 1 }, { unique: true });
idempotencyRecordSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const IdempotencyRecord = mongoose.model("IdempotencyRecord", idempotencyRecordSchema);
export default IdempotencyRecord;
