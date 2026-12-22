import User from "../models/User.js";
import RefreshSession from "../models/RefreshSession.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import {
  createAccessToken,
  createRefreshToken,
  hashRefreshToken
} from "../utils/tokens.js";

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
  ...(user.role === "provider" ? {
    providerVerificationStatus: user.providerVerificationStatus || "not_submitted",
    isProviderVerified: user.providerVerificationStatus === "approved"
      && user.providerVerificationExpiresAt
      && user.providerVerificationExpiresAt > new Date()
  } : {})
});

const issueSession = async (user, req) => {
  const refreshToken = createRefreshToken();
  await RefreshSession.create({
    user: user._id,
    tokenHash: hashRefreshToken(refreshToken),
    expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_MS),
    userAgent: req.get("user-agent")?.slice(0, 500),
    ipAddress: req.ip
  });

  return { refreshToken, accessToken: createAccessToken(user) };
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
  const { refreshToken, accessToken } = await issueSession(user, req);
  res.cookie("refreshToken", refreshToken, cookieOptions());
  return res.status(200).json({
    success: true,
    message: "Login successful.",
    data: { user: publicUser(user), accessToken }
  });
});

export const refresh = asyncHandler(async (req, res) => {
  const currentToken = req.cookies?.refreshToken;
  if (!currentToken) {
    return res.status(401).json({ success: false, message: "Refresh token is missing." });
  }
  const now = new Date();
  const currentSession = await RefreshSession.findOneAndUpdate(
    { tokenHash: hashRefreshToken(currentToken), revokedAt: null, expiresAt: { $gt: now } },
    { $set: { revokedAt: now } },
    { new: false }
  );
  if (!currentSession) {
    clearRefreshCookie(res);
    return res.status(401).json({ success: false, message: "Refresh token is invalid or expired. Please log in again." });
  }
  const user = await User.findById(currentSession.user).select("_id name email role isActive providerVerificationStatus providerVerificationExpiresAt");
  if (!user || !user.isActive) {
    clearRefreshCookie(res);
    return res.status(401).json({ success: false, message: "Account is unavailable." });
  }
  const { refreshToken, accessToken } = await issueSession(user, req);
  res.cookie("refreshToken", refreshToken, cookieOptions());
  return res.status(200).json({
    success: true,
    data: { user: publicUser(user), accessToken }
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
