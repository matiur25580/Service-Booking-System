import { verifyAccessToken } from "../utils/tokens.js";
import User from "../models/User.js";
import RefreshSession from "../models/RefreshSession.js";

export const authenticate = async (req, res, next) => {
  try {
    const authorization = req.headers.authorization;
    if (!authorization?.startsWith("Bearer ")) {
      return res.status(401).json({ success: false, message: "Authentication required." });
    }

    const token = authorization.slice(7);
    const payload = verifyAccessToken(token);
    const [user, activeSession] = await Promise.all([
      User.findById(payload.sub).select("_id name email role isActive authVersion adminMfaEnabledAt providerVerificationStatus providerVerificationExpiresAt notificationPreferences"),
      payload.sessionFamilyId
        ? RefreshSession.exists({
          user: payload.sub,
          familyId: payload.sessionFamilyId,
          revokedAt: null,
          expiresAt: { $gt: new Date() }
        })
        : Promise.resolve(true)
    ]);

    if (!user || !user.isActive || !activeSession || user.role !== payload.role || (user.role === "admin" && !user.adminMfaEnabledAt) || (payload.authVersion ?? 0) !== (user.authVersion ?? 0)) {
      return res.status(401).json({ success: false, message: "Invalid, inactive, or MFA-unenrolled administrator account." });
    }

    req.user = user;
    next();
  } catch {
    return res.status(401).json({ success: false, message: "Invalid or expired access token." });
  }
};
