import crypto from "node:crypto";
import jwt from "jsonwebtoken";

const accessSecret = () => {
  if (!process.env.JWT_ACCESS_SECRET) throw new Error("JWT_ACCESS_SECRET is not configured.");
  return process.env.JWT_ACCESS_SECRET;
};

export const createAccessToken = (user, sessionFamilyId) => jwt.sign(
  { sub: user._id.toString(), role: user.role, authVersion: user.authVersion || 0, ...(sessionFamilyId ? { sessionFamilyId } : {}) },
  accessSecret(),
  { expiresIn: process.env.JWT_ACCESS_EXPIRES_IN || "15m", issuer: "service-booking-api", audience: "service-booking-client" }
);

export const createAdminMfaChallengeToken = (userId) => jwt.sign(
  { sub: userId.toString(), purpose: "admin_mfa", jti: crypto.randomBytes(16).toString("hex") },
  accessSecret(),
  { expiresIn: "5m", issuer: "service-booking-api", audience: "service-booking-admin-mfa" }
);

export const verifyAdminMfaChallengeToken = (token) => {
  const payload = jwt.verify(token, accessSecret(), {
    issuer: "service-booking-api",
    audience: "service-booking-admin-mfa"
  });
  if (payload.purpose !== "admin_mfa" || !payload.sub) throw new Error("Invalid MFA challenge.");
  return payload;
};

export const createRefreshToken = () => crypto.randomBytes(48).toString("base64url");

export const hashRefreshToken = (token) =>
  crypto.createHash("sha256").update(token).digest("hex");

export const verifyAccessToken = (token) => jwt.verify(token, accessSecret(), {
  issuer: "service-booking-api",
  audience: "service-booking-client"
});
