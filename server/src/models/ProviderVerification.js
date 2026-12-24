import mongoose from "mongoose";

const credentialSchema = new mongoose.Schema({
  type: { type: String, required: true, enum: ["trade_license", "professional_license", "tax_registration", "insurance", "other"] },
  issuingAuthority: { type: String, required: true, trim: true, maxlength: 120 },
  referenceCode: { type: String, trim: true, maxlength: 80, default: null },
  expiresAt: { type: Date, default: null }
}, { _id: false });

const providerVerificationSchema = new mongoose.Schema({
  provider: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, unique: true, index: true },
  legalName: { type: String, required: true, trim: true, minlength: 2, maxlength: 120 },
  businessName: { type: String, trim: true, maxlength: 120, default: null },
  businessType: { type: String, required: true, enum: ["individual", "sole_proprietorship", "partnership", "company"] },
  serviceRegion: { type: String, required: true, trim: true, minlength: 2, maxlength: 160 },
  credentials: { type: [credentialSchema], default: [] },
  documents: [{ type: mongoose.Schema.Types.ObjectId, ref: "ProviderVerificationDocument" }],
  status: { type: String, enum: ["pending", "approved", "rejected"], default: "pending", index: true },
  submittedAt: { type: Date, required: true, default: Date.now },
  reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  reviewedAt: { type: Date, default: null },
  reviewNote: { type: String, trim: true, maxlength: 1000, default: null },
  validUntil: { type: Date, default: null }
}, { timestamps: true });

providerVerificationSchema.index({ status: 1, submittedAt: 1 });
providerVerificationSchema.index({ validUntil: 1, status: 1 });

const ProviderVerification = mongoose.model("ProviderVerification", providerVerificationSchema);
export default ProviderVerification;
