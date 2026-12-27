import mongoose from "mongoose";

const adminMfaRecoveryRequestSchema = new mongoose.Schema({
  // The partial unique index below is the target lookup index; avoid a second
  // target_1 index with a conflicting non-unique definition.
  target: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  requester: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  approver: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  status: {
    type: String,
    enum: ["pending", "approved", "rejected", "expired"],
    default: "pending",
    required: true
  },
  incidentReference: { type: String, required: true, trim: true, maxlength: 100 },
  verificationMethod: {
    type: String,
    enum: ["pre_registered_phone", "video_with_known_contact", "in_person"],
    required: true
  },
  expiresAt: { type: Date, required: true, index: true },
  reviewedAt: { type: Date, default: null },
  rejectionReasonCode: {
    type: String,
    enum: ["identity_verification_failed", "evidence_insufficient", "policy_violation", "other"],
    default: null
  }
}, { timestamps: true });

adminMfaRecoveryRequestSchema.index(
  { target: 1 },
  { unique: true, partialFilterExpression: { status: "pending" } }
);
adminMfaRecoveryRequestSchema.index({ status: 1, expiresAt: 1, createdAt: -1 });

const AdminMfaRecoveryRequest = mongoose.model("AdminMfaRecoveryRequest", adminMfaRecoveryRequestSchema);
export default AdminMfaRecoveryRequest;
