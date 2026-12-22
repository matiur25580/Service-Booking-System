import mongoose from "mongoose";
import ProviderVerification from "../models/ProviderVerification.js";
import User from "../models/User.js";
import AdminAuditLog from "../models/AdminAuditLog.js";
import { asyncHandler } from "../utils/asyncHandler.js";

const effectiveStatus = (record) => record.status === "approved" && record.validUntil && record.validUntil <= new Date()
  ? "expired"
  : record.status;

export const getMyProviderVerification = asyncHandler(async (req, res) => {
  const verification = await ProviderVerification.findOne({ provider: req.user._id })
    .populate({ path: "reviewedBy", select: "name" })
    .lean();
  return res.status(200).json({
    success: true,
    data: {
      verification: verification ? { ...verification, effectiveStatus: effectiveStatus(verification) } : null,
      status: req.user.providerVerificationStatus || "not_submitted",
      isVerified: req.user.providerVerificationStatus === "approved"
        && req.user.providerVerificationExpiresAt
        && req.user.providerVerificationExpiresAt > new Date()
    }
  });
});

export const submitProviderVerification = asyncHandler(async (req, res) => {
  const existing = await ProviderVerification.findOne({ provider: req.user._id });
  if (existing?.status === "pending") {
    return res.status(409).json({ success: false, message: "A provider verification is already awaiting review." });
  }
  if (existing?.status === "approved" && existing.validUntil > new Date()) {
    return res.status(409).json({ success: false, message: "Your provider verification is still valid." });
  }

  const { legalName, businessName, businessType, serviceRegion, credentials } = req.validated.body;
  const normalizedCredentials = credentials.map((item) => ({
    ...item,
    referenceCode: item.referenceCode || null,
    expiresAt: item.expiresAt ? new Date(item.expiresAt) : null
  }));
  const verification = existing || new ProviderVerification({ provider: req.user._id });
  Object.assign(verification, {
    legalName, businessName: businessName || null, businessType, serviceRegion,
    credentials: normalizedCredentials,
    status: "pending",
    submittedAt: new Date(),
    reviewedBy: null,
    reviewedAt: null,
    reviewNote: null,
    validUntil: null
  });
  await verification.save();
  await User.updateOne({ _id: req.user._id, role: "provider" }, {
    $set: { providerVerificationStatus: "pending", providerVerificationExpiresAt: null }
  });

  return res.status(existing ? 200 : 201).json({
    success: true,
    message: "Verification submitted for admin review.",
    data: { verification }
  });
});

export const listProviderVerifications = asyncHandler(async (req, res) => {
  const { page, limit, status } = req.validated.query;
  const filter = status === "expired"
    ? { status: "approved", validUntil: { $lte: new Date() } }
    : status ? { status } : {};
  const [records, total] = await Promise.all([
    ProviderVerification.find(filter)
      .populate({ path: "provider", select: "name email isActive" })
      .populate({ path: "reviewedBy", select: "name" })
      .sort({ submittedAt: 1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    ProviderVerification.countDocuments(filter)
  ]);
  return res.status(200).json({
    success: true,
    data: {
      verifications: records.map((record) => ({ ...record, effectiveStatus: effectiveStatus(record) })),
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) }
    }
  });
});

export const reviewProviderVerification = asyncHandler(async (req, res) => {
  const { decision, note, validUntil } = req.validated.body;
  const now = new Date();
  if (decision === "approve") {
    const currentRecord = await ProviderVerification.findOne({ _id: req.validated.params.id, status: "pending" }).lean();
    if (currentRecord) {
      const credentialExpiryDates = currentRecord.credentials
        .map((credential) => credential.expiresAt)
        .filter(Boolean)
        .map((date) => new Date(date));
      const earliestCredentialExpiry = credentialExpiryDates.length
        ? new Date(Math.min(...credentialExpiryDates.map((date) => date.getTime())))
        : null;
      if (earliestCredentialExpiry && earliestCredentialExpiry <= now) {
        return res.status(409).json({ success: false, message: "An expired credential cannot be approved. Ask the provider to submit current credentials." });
      }
      if (earliestCredentialExpiry && new Date(validUntil) > earliestCredentialExpiry) {
        return res.status(400).json({ success: false, message: "Verification cannot outlast the earliest credential expiry date." });
      }
    }
  }
  const session = await mongoose.startSession();
  let reviewedRecord = null;
  try {
    await session.withTransaction(async () => {
      reviewedRecord = await ProviderVerification.findOneAndUpdate(
        { _id: req.validated.params.id, status: "pending" },
        {
          $set: {
            status: decision === "approve" ? "approved" : "rejected",
            reviewedBy: req.user._id,
            reviewedAt: now,
            reviewNote: note || null,
            validUntil: decision === "approve" ? new Date(validUntil) : null
          }
        },
        { new: true, session, runValidators: true }
      );
      if (!reviewedRecord) return;

      const providerStatus = decision === "approve" ? "approved" : "rejected";
      await User.updateOne(
        { _id: reviewedRecord.provider, role: "provider" },
        {
          $set: {
            providerVerificationStatus: providerStatus,
            providerVerificationExpiresAt: decision === "approve" ? new Date(validUntil) : null
          }
        },
        { session }
      );
      await AdminAuditLog.create([{
        actor: req.user._id,
        action: decision === "approve" ? "provider.verification_approved" : "provider.verification_rejected",
        targetType: "ProviderVerification",
        targetId: reviewedRecord._id,
        metadata: {
          providerId: reviewedRecord.provider,
          businessName: reviewedRecord.businessName,
          decision: providerStatus,
          reviewNote: note || null,
          validUntil: decision === "approve" ? new Date(validUntil) : null
        }
      }], { session });
    });
  } finally {
    await session.endSession();
  }

  if (!reviewedRecord) {
    return res.status(409).json({ success: false, message: "This verification is no longer pending review." });
  }
  return res.status(200).json({
    success: true,
    message: decision === "approve" ? "Provider verification approved." : "Provider verification rejected.",
    data: { verification: reviewedRecord }
  });
});
