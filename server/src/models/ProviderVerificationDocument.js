import mongoose from "mongoose";

const providerVerificationDocumentSchema = new mongoose.Schema({
  provider: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  verification: { type: mongoose.Schema.Types.ObjectId, ref: "ProviderVerification", required: true, index: true },
  storageKey: { type: String, required: true, unique: true, select: false },
  originalName: { type: String, required: true, maxlength: 180 },
  mimeType: { type: String, required: true, enum: ["application/pdf", "image/jpeg", "image/png"] },
  size: { type: Number, required: true, min: 1, max: 8 * 1024 * 1024 },
  sha256: { type: String, required: true, match: /^[a-f0-9]{64}$/ },
  scanStatus: { type: String, required: true, enum: ["clean", "quarantined"], default: "clean" },
  scannedAt: { type: Date, required: true },
  uploadedAt: { type: Date, default: Date.now, required: true },
  deletedAt: { type: Date, default: null }
}, { timestamps: true });

providerVerificationDocumentSchema.index({ verification: 1, uploadedAt: -1 });
providerVerificationDocumentSchema.index({ provider: 1, deletedAt: 1 });

const ProviderVerificationDocument = mongoose.model("ProviderVerificationDocument", providerVerificationDocumentSchema);
export default ProviderVerificationDocument;
