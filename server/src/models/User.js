import mongoose from "mongoose";
import bcrypt from "bcryptjs";

const notificationPreferencesSchema = new mongoose.Schema({
  realtimeBookingToasts: { type: Boolean, default: true }
}, { _id: false });

const userSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, minlength: 2, maxlength: 80 },
  email: { type: String, required: true, lowercase: true, trim: true, unique: true },
  password: { type: String, required: true, minlength: 8, maxlength: 72, select: false },
  role: { type: String, enum: ["customer", "provider", "admin"], default: "customer" },
  providerVerificationStatus: {
    type: String,
    enum: ["not_submitted", "pending", "approved", "rejected"],
    default: "not_submitted"
  },
  providerVerificationExpiresAt: { type: Date, default: null },
  notificationPreferences: { type: notificationPreferencesSchema, default: () => ({}) },
  authVersion: { type: Number, default: 0 },
  // Only platform owners may provision this grant through a separately controlled process.
  // It is never writable through public registration or ordinary admin profile endpoints.
  adminPermissions: { type: [String], default: [], select: false },
  adminMfaSecretEncrypted: { type: String, select: false, default: null },
  adminMfaPendingSecretEncrypted: { type: String, select: false, default: null },
  adminMfaPendingExpiresAt: { type: Date, default: null },
  adminMfaEnabledAt: { type: Date, default: null },
  adminMfaLastUsedStep: { type: Number, default: -1 },
  adminMfaChallengeHash: { type: String, select: false, default: null },
  adminMfaRecoveryCodeHashes: { type: [String], select: false, default: [] },
  isActive: { type: Boolean, default: true }
}, { timestamps: true });

userSchema.pre("save", async function () {
  if (!this.isModified("password")) return;
  this.password = await bcrypt.hash(this.password, 12);
});

userSchema.methods.comparePassword = function (candidatePassword) {
  return bcrypt.compare(candidatePassword, this.password);
};

const User = mongoose.model("User", userSchema);
export default User;
