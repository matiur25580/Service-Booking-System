import mongoose from "mongoose";

const providerVerificationDocumentSchema = new mongoose.Schema({
  provider: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  verification: { type: mongoose.Schema.Types.ObjectId, ref: "ProviderVerification", required: true, index: true },
  credentialType: {
    type: String, required: true,
    enum: ["trade_license", "professional_license", "tax_registration", "insurance", "other"]
  },
  originalFilename: { type: String, required: true, maxlength: 160 },
  declaredContentType: { type: String, required: true, enum: ["application/pdf", "image/jpeg", "image/png"] },
  fileSize: { type: Number, required: true, min: 1, max: 10 * 1024 * 1024 },
  objectKey: { type: String, required: true, select: false },
  idempotencyKey: { type: String, required: true, select: false },
  status: {
    type: String,
    enum: ["initiated", "uploaded_pending_scan", "rejected", "deleted"],
    default: "initiated",
    index: true
  },
  scanStatus: {
    type: String,
    enum: ["not_started", "pending", "clean", "infected", "error"],
    default: "not_started",
    index: true
  },
  uploadExpiresAt: { type: Date, required: true },
  uploadedAt: { type: Date, default: null },
  scannedAt: { type: Date, default: null },
  checksumSha256: { type: String, default: null },
  storageEtag: { type: String, default: null },
  deletedAt: { type: Date, default: null }
}, { timestamps: true });

providerVerificationDocumentSchema.index({ provider: 1, idempotencyKey: 1 }, { unique: true });
providerVerificationDocumentSchema.index({ verification: 1, status: 1, createdAt: -1 });

const ProviderVerificationDocument = mongoose.model(
  "ProviderVerificationDocument", providerVerificationDocumentSchema
);
export default ProviderVerificationDocument;
