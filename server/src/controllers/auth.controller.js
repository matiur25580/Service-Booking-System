import mongoose from "mongoose";
import { randomUUID } from "node:crypto";
import AdminAuditLog from "../models/AdminAuditLog.js";
import User from "../models/User.js";
import RefreshSession from "../models/RefreshSession.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import {
  createAccessToken,
  createRefreshToken,
  hashRefreshToken,
  createAdminMfaChallengeToken,
  verifyAdminMfaChallengeToken
} from "../utils/tokens.js";
import {
  createAdminMfaProvisioningUri,
  decryptAdminMfaSecret,
  encryptAdminMfaSecret,
  generateAdminMfaSecret,
  hashAdminMfaChallenge,
  verifyAdminTotp
} from "../utils/admin-mfa.js";

const REFRESH_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const cookieOptions = () => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: process.env.NODE_ENV === "production" ? "none" : "strict",
  path: "/api/v1/auth",
  maxAge: REFRESH_TOKEN_TTL_MS
});

const clearRefreshCookie = (res) => res.clearCookie("refreshToken", {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: process.env.NODE_ENV === "production" ? "none" : "strict",
  path: "/api/v1/auth"
});

const publicUser = (user) => ({
  id: user._id,
  name: user.name,
  email: user.email,
  role: user.role,
  ...(user.role === "admin" ? { adminMfaEnabled: Boolean(user.adminMfaEnabledAt) } : {}),
  ...(user.role === "provider" ? {
    providerVerificationStatus: user.providerVerificationStatus || "not_submitted",
    isProviderVerified: user.providerVerificationStatus === "approved"
      && user.providerVerificationExpiresAt
      && user.providerVerificationExpiresAt > new Date()
  } : {})
});

const issueSession = async (user, req) => {
  const refreshToken = createRefreshToken();
  const familyId = randomUUID();
  await RefreshSession.create({
    user: user._id,
    familyId,
    tokenHash: hashRefreshToken(refreshToken),
    expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_MS),
    userAgent: req.get("user-agent")?.slice(0, 500),
    ipAddress: req.ip
  });

  return { refreshToken, accessToken: createAccessToken(user, familyId) };
};

export const register = asyncHandler(async (req, res) => {
  const { name, email, password, role = "customer" } = req.validated.body;
  const existingUser = await User.exists({ email });
  if (existingUser) {
    return res.status(409).json({ success: false, message: "An account with this email already exists." });
  }
  const user = await User.create({ name, email, password, role });
  const { refreshToken, accessToken } = await issueSession(user, req);
  res.cookie("refreshToken", refreshToken, cookieOptions());
  return res.status(201).json({
    success: true,
    message: "Account created successfully.",
    data: { user: publicUser(user), accessToken }
  });
});

export const login = asyncHandler(async (req, res) => {
  const { email, password } = req.validated.body;
  const user = await User.findOne({ email }).select("+password");
  if (!user || !(await user.comparePassword(password))) {
    return res.status(401).json({ success: false, message: "Invalid email or password." });
  }
  if (!user.isActive) {
    return res.status(403).json({ success: false, message: "This account is inactive." });
  }
  if (user.role === "admin" && user.adminMfaEnabledAt) {
    const challengeToken = createAdminMfaChallengeToken(user._id);
    await User.updateOne(
      { _id: user._id },
      { $set: { adminMfaChallengeHash: hashAdminMfaChallenge(challengeToken) } }
    );
    return res.status(200).json({
      success: true,
      mfaRequired: true,
      data: { challengeToken, expiresInSeconds: 300 }
    });
  }

  const { refreshToken, accessToken } = await issueSession(user, req);
  res.cookie("refreshToken", refreshToken, cookieOptions());
  return res.status(200).json({
    success: true,
    message: "Login successful.",
    data: { user: publicUser(user), accessToken }
  });
});

export const beginAdminMfaEnrollment = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id).select("+password");
  if (!user || user.role !== "admin" || !user.isActive) {
    return res.status(403).json({ success: false, message: "Administrator access is required." });
  }
  if (!(await user.comparePassword(req.validated.body.password))) {
    return res.status(401).json({ success: false, message: "Password confirmation failed." });
  }
  if (user.adminMfaEnabledAt) {
    return res.status(409).json({ success: false, message: "Administrator MFA is already enabled." });
  }

  const secret = generateAdminMfaSecret();
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000);
  await User.updateOne(
    { _id: user._id, adminMfaEnabledAt: null },
    {
      $set: {
        adminMfaPendingSecretEncrypted: encryptAdminMfaSecret(secret),
        adminMfaPendingExpiresAt: expiresAt
      }
    }
  );

  return res.status(200).json({
    success: true,
    message: "Add this authenticator to your app, then confirm with a current code.",
    data: {
      secret,
      provisioningUri: createAdminMfaProvisioningUri(secret, user.email),
      expiresAt
    }
  });
});

export const confirmAdminMfaEnrollment = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id)
    .select("+password +adminMfaPendingSecretEncrypted");
  if (!user || user.role !== "admin" || !user.isActive) {
    return res.status(403).json({ success: false, message: "Administrator access is required." });
  }
  if (!(await user.comparePassword(req.validated.body.password))) {
    return res.status(401).json({ success: false, message: "Password confirmation failed." });
  }
  if (!user.adminMfaPendingSecretEncrypted
    || !user.adminMfaPendingExpiresAt
    || user.adminMfaPendingExpiresAt <= new Date()) {
    return res.status(409).json({ success: false, message: "MFA enrollment has expired. Start enrollment again." });
  }

  const secret = decryptAdminMfaSecret(user.adminMfaPendingSecretEncrypted);
  const verifiedStep = verifyAdminTotp(secret, req.validated.body.code);
  if (verifiedStep === null) {
    return res.status(400).json({ success: false, message: "The authenticator code is invalid or expired." });
  }

  const now = new Date();
  const session = await mongoose.startSession();
  let enabled;
  try {
    await session.withTransaction(async () => {
      enabled = await User.updateOne(
        {
          _id: user._id,
          adminMfaEnabledAt: null,
          adminMfaPendingExpiresAt: { $gt: now },
          adminMfaPendingSecretEncrypted: user.adminMfaPendingSecretEncrypted
        },
        {
          $set: {
            adminMfaSecretEncrypted: user.adminMfaPendingSecretEncrypted,
            adminMfaEnabledAt: now,
            adminMfaLastUsedStep: verifiedStep,
            adminMfaChallengeHash: null
          },
          $unset: {
            adminMfaPendingSecretEncrypted: 1,
            adminMfaPendingExpiresAt: 1
          },
          $inc: { authVersion: 1 }
        },
        { session }
      );
      if (enabled.modifiedCount) {
        await AdminAuditLog.create([{
          actor: user._id,
          action: "admin.mfa_enabled",
          targetType: "User",
          targetId: user._id,
          metadata: { method: "totp" }
        }], { session });
        await RefreshSession.updateMany(
          { user: user._id, revokedAt: null },
          { $set: { revokedAt: now } },
          { session }
        );
      }
    });
  } finally {
    await session.endSession();
  }
  if (!enabled?.modifiedCount) {
    return res.status(409).json({ success: false, message: "MFA enrollment changed; start again." });
  }

  clearRefreshCookie(res);
  return res.status(200).json({
    success: true,
    message: "Administrator MFA enabled. Sign in again using your authenticator code."
  });
});

export const verifyAdminMfaLogin = asyncHandler(async (req, res) => {
  let challenge;
  try {
    challenge = verifyAdminMfaChallengeToken(req.validated.body.challengeToken);
  } catch {
    return res.status(401).json({ success: false, message: "MFA challenge is invalid or expired." });
  }

  const user = await User.findById(challenge.sub)
    .select("+adminMfaSecretEncrypted +adminMfaChallengeHash");
  if (!user || user.role !== "admin" || !user.isActive
    || !user.adminMfaEnabledAt || !user.adminMfaSecretEncrypted) {
    return res.status(401).json({ success: false, message: "MFA challenge is invalid or expired." });
  }

  const secret = decryptAdminMfaSecret(user.adminMfaSecretEncrypted);
  const verifiedStep = verifyAdminTotp(secret, req.validated.body.code);
  if (verifiedStep === null) {
    return res.status(401).json({ success: false, message: "Authenticator code is invalid." });
  }

  const authenticatedUser = await User.findOneAndUpdate(
    {
      _id: user._id,
      role: "admin",
      isActive: true,
      adminMfaEnabledAt: { $ne: null },
      adminMfaChallengeHash: hashAdminMfaChallenge(req.validated.body.challengeToken),
      adminMfaLastUsedStep: { $lt: verifiedStep }
    },
    {
      $set: { adminMfaChallengeHash: null, adminMfaLastUsedStep: verifiedStep }
    },
    { new: true }
  );
  if (!authenticatedUser) {
    return res.status(401).json({ success: false, message: "MFA challenge or authenticator code has already been used." });
  }

  const { refreshToken, accessToken } = await issueSession(authenticatedUser, req);
  res.cookie("refreshToken", refreshToken, cookieOptions());
  return res.status(200).json({
    success: true,
    message: "Administrator login successful.",
    data: { user: publicUser(authenticatedUser), accessToken }
  });
});

export const refresh = asyncHandler(async (req, res) => {
  const currentToken = req.cookies?.refreshToken;
  if (!currentToken) {
    return res.status(401).json({ success: false, message: "Refresh token is missing." });
  }

  const now = new Date();
  const tokenHash = hashRefreshToken(currentToken);
  const transaction = await mongoose.startSession();
  let outcome = null;

  try {
    await transaction.withTransaction(async () => {
      outcome = null;
      const currentSession = await RefreshSession.findOneAndUpdate(
        { tokenHash, revokedAt: null, expiresAt: { $gt: now } },
        { $set: { revokedAt: now } },
        { new: false, session: transaction }
      );

      if (!currentSession) {
        const reusedSession = await RefreshSession.findOne({ tokenHash })
          .session(transaction)
          .select("user familyId revokedAt expiresAt");

        if (reusedSession?.revokedAt && reusedSession.expiresAt > now) {
          // New sessions have a family ID. Legacy sessions predate family tracking,
          // so revoke every active refresh session for that user when replayed.
          const familyFilter = reusedSession.familyId
            ? { user: reusedSession.user, familyId: reusedSession.familyId, revokedAt: null }
            : { user: reusedSession.user, revokedAt: null };
          await RefreshSession.updateMany(
            familyFilter,
            { $set: { revokedAt: now } },
            { session: transaction }
          );
          if (!reusedSession.familyId) {
            // Legacy access JWTs were not bound to a family, so invalidate
            // every pre-migration access token for this account as well.
            await User.updateOne(
              { _id: reusedSession.user },
              { $inc: { authVersion: 1 } },
              { session: transaction }
            );
          }
          outcome = { type: "replay" };
        } else {
          outcome = { type: "invalid" };
        }
        return;
      }

      const familyId = currentSession.familyId || `legacy:${currentSession._id.toString()}`;
      if (!currentSession.familyId) {
        await RefreshSession.updateOne(
          { _id: currentSession._id },
          { $set: { familyId } },
          { session: transaction }
        );
      }

      const user = await User.findById(currentSession.user)
        .select("_id name email role isActive authVersion adminMfaEnabledAt providerVerificationStatus providerVerificationExpiresAt")
        .session(transaction);

      if (!user || !user.isActive) {
        await RefreshSession.updateMany(
          { user: currentSession.user, familyId, revokedAt: null },
          { $set: { revokedAt: now } },
          { session: transaction }
        );
        outcome = { type: "unavailable" };
        return;
      }

      const refreshToken = createRefreshToken();
      await RefreshSession.create([{
        user: user._id,
        familyId,
        tokenHash: hashRefreshToken(refreshToken),
        expiresAt: new Date(now.getTime() + REFRESH_TOKEN_TTL_MS),
        userAgent: req.get("user-agent")?.slice(0, 500),
        ipAddress: req.ip
      }], { session: transaction });

      outcome = {
        type: "success",
        refreshToken,
        accessToken: createAccessToken(user, familyId),
        user: publicUser(user)
      };
    });
  } finally {
    await transaction.endSession();
  }

  if (outcome?.type !== "success") {
    clearRefreshCookie(res);
    return res.status(401).json({
      success: false,
      message: outcome?.type === "unavailable"
        ? "Account is unavailable."
        : "Refresh token is invalid, expired, or has already been used. Please log in again."
    });
  }

  res.cookie("refreshToken", outcome.refreshToken, cookieOptions());
  return res.status(200).json({
    success: true,
    data: { user: outcome.user, accessToken: outcome.accessToken }
  });
});

export const logout = asyncHandler(async (req, res) => {
  const currentToken = req.cookies?.refreshToken;
  if (currentToken) {
    await RefreshSession.updateOne(
      { tokenHash: hashRefreshToken(currentToken), revokedAt: null },
      { $set: { revokedAt: new Date() } }
    );
  }
  clearRefreshCookie(res);
  return res.status(200).json({ success: true, message: "Logged out successfully." });
});

export const getCurrentUser = asyncHandler(async (req, res) => {
  return res.status(200).json({
    success: true,
    data: { user: publicUser(req.user) }
  });
});
