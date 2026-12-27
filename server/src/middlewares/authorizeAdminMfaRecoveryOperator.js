import User from "../models/User.js";

export const authorizeAdminMfaRecoveryOperator = async (req, res, next) => {
  try {
    const operator = await User.findById(req.user?._id).select("+adminPermissions");
    if (!operator || operator.role !== "admin" || !operator.isActive
      || !operator.adminMfaEnabledAt
      || !operator.adminPermissions?.includes("admin:mfa-recovery")) {
      return res.status(403).json({
        success: false,
        message: "Dedicated administrator MFA recovery-operator permission is required."
      });
    }
    next();
  } catch (error) {
    next(error);
  }
};
