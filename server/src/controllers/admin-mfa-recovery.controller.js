import mongoose from "mongoose";
import AdminAuditLog from "../models/AdminAuditLog.js";
import AdminMfaRecoveryRequest from "../models/AdminMfaRecoveryRequest.js";
import RefreshSession from "../models/RefreshSession.js";
import User from "../models/User.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { decryptAdminMfaSecret, verifyAdminTotp } from "../utils/admin-mfa.js";

const REQUEST_TTL_MS = 30 * 60 * 1000;
const OPERATOR_PERMISSION = "admin:mfa-recovery";

const verifyAndConsumeOperatorStepUp = async ({ operatorId, password, code, session }) => {
  const operator = await User.findById(operatorId)
    .select("+password +adminMfaSecretEncrypted +adminPermissions")
    .session(session);
  if (!operator || operator.role !== "admin" || !operator.isActive
    || !operator.adminMfaEnabledAt || !operator.adminMfaSecretEncrypted
    || !operator.adminPermissions?.includes(OPERATOR_PERMISSION)
    || !(await operator.comparePassword(password))) {
    return false;
  }

  const secret = decryptAdminMfaSecret(operator.adminMfaSecretEncrypted);
  const verifiedStep = verifyAdminTotp(secret, code);
  if (verifiedStep === null || verifiedStep <= operator.adminMfaLastUsedStep) return false;

  const consumed = await User.updateOne(
    {
      _id: operator._id,
      role: "admin",
      isActive: true,
      adminMfaEnabledAt: { $ne: null },
      adminMfaLastUsedStep: { $lt: verifiedStep }
    },
    { $set: { adminMfaLastUsedStep: verifiedStep } },
    { session }
  );
  return consumed.modifiedCount === 1;
};

const expireRequests = async (session, filter = {}) => {
  const now = new Date();
  const expired = await AdminMfaRecoveryRequest.find({
    ...filter,
    status: "pending",
    expiresAt: { $lte: now }
  }).session(session);

  for (const request of expired) {
    const changed = await AdminMfaRecoveryRequest.updateOne(
      { _id: request._id, status: "pending", expiresAt: { $lte: now } },
      { $set: { status: "expired", reviewedAt: now } },
      { session }
    );
    if (changed.modifiedCount) {
      await AdminAuditLog.create([{
        actor: request.requester,
        action: "admin.mfa_recovery_expired",
        targetType: "User",
        targetId: request.target,
        metadata: { requestId: request._id.toString(), eventActor: "system", correlationId: request._id.toString(), outcome: "expired" }
      }], { session });
    }
  }
};

const consumeOperatorStepUp = async (args) => {
  const valid = await verifyAndConsumeOperatorStepUp(args);
  if (!valid) {
    const error = new Error("OPERATOR_STEP_UP_FAILED");
    throw error;
  }
};

const handleConflict = (res, error) => {
  if (error.message === "OPERATOR_STEP_UP_FAILED") {
    res.status(401).json({ success: false, message: "Fresh operator password and authenticator verification failed." });
    return true;
  }
  if (error.code === 11000) {
    res.status(409).json({ success: false, message: "An active recovery request already exists for this administrator." });
    return true;
  }
  if (error.message === "RECOVERY_CONFLICT") {
    res.status(409).json({ success: false, message: "The recovery request is no longer actionable. Refresh the request list." });
    return true;
  }
  return false;
};

export const createAdminMfaRecoveryRequest = asyncHandler(async (req, res) => {
  const { targetAdminId, password, code, incidentReference, verificationMethod } = req.validated.body;
  // Convert the strictly validated 24-character hex identifier to a BSON ObjectId
  // before it is used in MongoDB filters.
  const targetId = new mongoose.Types.ObjectId(targetAdminId);
  const now = new Date();
  const session = await mongoose.startSession();
  let created;
  try {
    await session.withTransaction(async () => {
      await expireRequests(session, { target: targetId });
      const target = await User.findOne({
        _id: targetId,
        role: "admin",
        isActive: true,
        adminMfaEnabledAt: { $ne: null }
      }).session(session);
      if (!target || target._id.equals(req.user._id)) throw new Error("RECOVERY_CONFLICT");

      await consumeOperatorStepUp({
        operatorId: req.user._id, password, code, session
      });

      const [request] = await AdminMfaRecoveryRequest.create([{
        target: target._id,
        requester: req.user._id,
        incidentReference,
        verificationMethod,
        expiresAt: new Date(now.getTime() + REQUEST_TTL_MS)
      }], { session });
      created = request;

      await AdminAuditLog.create([{
        actor: req.user._id,
        action: "admin.mfa_recovery_requested",
        targetType: "User",
        targetId: target._id,
        metadata: {
          requestId: request._id.toString(),
          incidentReference,
          verificationMethod,
          identityVerified: true,
          correlationId: req.id,
          outcome: "requested"
        }
      }], { session });
    });
  } catch (error) {
    if (handleConflict(res, error)) return;
    throw error;
  } finally {
    await session.endSession();
  }

  return res.status(201).json({
    success: true,
    message: "Recovery request created. A different authorized operator must independently review it.",
    data: {
      id: created._id,
      targetAdminId: created.target,
      status: created.status,
      expiresAt: created.expiresAt
    }
  });
});

export const listAdminMfaRecoveryRequests = asyncHandler(async (req, res) => {
  const page = Number(req.validated.query.page);
  const limit = Number(req.validated.query.limit);
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      await expireRequests(session);
    });
  } finally {
    await session.endSession();
  }

  const filter = { status: "pending", expiresAt: { $gt: new Date() } };
  const [requests, total] = await Promise.all([
    AdminMfaRecoveryRequest.find(filter)
      .select("target requester incidentReference verificationMethod status expiresAt createdAt")
      .populate({ path: "target", select: "name email" })
      .populate({ path: "requester", select: "name email" })
      .sort({ createdAt: 1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    AdminMfaRecoveryRequest.countDocuments(filter)
  ]);
  return res.status(200).json({
    success: true,
    data: { requests, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } }
  });
});

export const approveAdminMfaRecoveryRequest = asyncHandler(async (req, res) => {
  const { password, code } = req.validated.body;
  const requestId = req.validated.params.id;
  const approverId = req.user._id;
  const now = new Date();
  const expirySession = await mongoose.startSession();
  try {
    await expirySession.withTransaction(async () => {
      await expireRequests(expirySession, { _id: requestId });
    });
  } finally {
    await expirySession.endSession();
  }

  const session = await mongoose.startSession();
  let targetId;
  try {
    await session.withTransaction(async () => {
      const recovery = await AdminMfaRecoveryRequest.findOne({
        _id: requestId,
        status: "pending",
        expiresAt: { $gt: now }
      }).session(session);
      if (!recovery || recovery.requester.equals(approverId)
        || recovery.target.equals(approverId)) throw new Error("RECOVERY_CONFLICT");

      await consumeOperatorStepUp({ operatorId: approverId, password, code, session });

      const target = await User.findOneAndUpdate(
        {
          _id: recovery.target,
          role: "admin",
          isActive: true,
          adminMfaEnabledAt: { $ne: null },
          adminMfaSecretEncrypted: { $ne: null }
        },
        {
          $set: {
            adminMfaSecretEncrypted: null,
            adminMfaPendingSecretEncrypted: null,
            adminMfaPendingExpiresAt: null,
            adminMfaEnabledAt: null,
            adminMfaLastUsedStep: -1,
            adminMfaChallengeHash: null,
            adminMfaRecoveryCodeHashes: []
          },
          $inc: { authVersion: 1 }
        },
        { new: true, session }
      );
      if (!target) throw new Error("RECOVERY_CONFLICT");

      const changed = await AdminMfaRecoveryRequest.updateOne(
        { _id: recovery._id, status: "pending", expiresAt: { $gt: now } },
        { $set: { status: "approved", approver: approverId, reviewedAt: now } },
        { session }
      );
      if (changed.modifiedCount !== 1) throw new Error("RECOVERY_CONFLICT");

      await RefreshSession.updateMany(
        { user: target._id, revokedAt: null },
        { $set: { revokedAt: now } },
        { session }
      );
      await AdminAuditLog.create([{
        actor: approverId,
        action: "admin.mfa_recovery_approved",
        targetType: "User",
        targetId: target._id,
        metadata: {
          requestId: recovery._id.toString(),
          requesterId: recovery.requester.toString(),
          incidentReference: recovery.incidentReference,
          verificationMethod: recovery.verificationMethod,
          identityVerified: true,
          sessionsRevokedAt: now.toISOString(),
          forcedReenrollment: true,
          correlationId: req.id,
          outcome: "approved"
        }
      }], { session });
      targetId = target._id;
    });
  } catch (error) {
    if (handleConflict(res, error)) return;
    throw error;
  } finally {
    await session.endSession();
  }

  return res.status(200).json({
    success: true,
    message: "Recovery approved. All target sessions were revoked; the administrator must enroll a new authenticator before accessing admin features.",
    data: { targetAdminId: targetId, status: "approved", sessionsRevoked: true, reenrollmentRequired: true }
  });
});

export const rejectAdminMfaRecoveryRequest = asyncHandler(async (req, res) => {
  const { password, code, reasonCode } = req.validated.body;
  const requestId = req.validated.params.id;
  const approverId = req.user._id;
  const now = new Date();
  const expirySession = await mongoose.startSession();
  try {
    await expirySession.withTransaction(async () => {
      await expireRequests(expirySession, { _id: requestId });
    });
  } finally {
    await expirySession.endSession();
  }

  const session = await mongoose.startSession();
  let targetId;
  try {
    await session.withTransaction(async () => {
      const recovery = await AdminMfaRecoveryRequest.findOne({
        _id: requestId,
        status: "pending",
        expiresAt: { $gt: now }
      }).session(session);
      if (!recovery || recovery.requester.equals(approverId)
        || recovery.target.equals(approverId)) throw new Error("RECOVERY_CONFLICT");

      await consumeOperatorStepUp({ operatorId: approverId, password, code, session });

      const changed = await AdminMfaRecoveryRequest.updateOne(
        { _id: recovery._id, status: "pending", expiresAt: { $gt: now } },
        { $set: {
          status: "rejected",
          approver: approverId,
          reviewedAt: now,
          rejectionReasonCode: reasonCode
        } },
        { session }
      );
      if (changed.modifiedCount !== 1) throw new Error("RECOVERY_CONFLICT");

      await AdminAuditLog.create([{
        actor: approverId,
        action: "admin.mfa_recovery_rejected",
        targetType: "User",
        targetId: recovery.target,
        metadata: {
          requestId: recovery._id.toString(),
          requesterId: recovery.requester.toString(),
          incidentReference: recovery.incidentReference,
          verificationMethod: recovery.verificationMethod,
          correlationId: req.id,
          outcome: "rejected",
          reasonCode
        }
      }], { session });
      targetId = recovery.target;
    });
  } catch (error) {
    if (handleConflict(res, error)) return;
    throw error;
  } finally {
    await session.endSession();
  }

  return res.status(200).json({
    success: true,
    message: "Recovery request rejected. The target account's MFA and sessions were not changed.",
    data: { targetAdminId: targetId, status: "rejected" }
  });
});
