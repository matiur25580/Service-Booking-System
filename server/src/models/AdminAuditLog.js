import mongoose from "mongoose";

const adminAuditLogSchema = new mongoose.Schema({
  actor: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  action: {
    type: String,
    required: true,
    enum: [
      "service.approved", "service.rejected",
      "provider.verification_approved", "provider.verification_rejected",
      "notification_outbox.replay_requested"
    ]
  },
  targetType: { type: String, required: true, enum: ["Service", "ProviderVerification", "NotificationOutboxEvent"] },
  targetId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
  metadata: { type: mongoose.Schema.Types.Mixed, default: {} }
}, { timestamps: true });

adminAuditLogSchema.index({ createdAt: -1 });

const AdminAuditLog = mongoose.model("AdminAuditLog", adminAuditLogSchema);
export default AdminAuditLog;
