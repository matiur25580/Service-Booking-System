import { Router } from "express";
import {
  register,
  login,
  refresh,
  logout,
  getCurrentUser,
  verifyAdminMfaLogin,
  beginAdminMfaSetup,
  confirmAdminMfaSetup,
  rotateAdminMfaRecoveryCodes
} from "../controllers/auth.controller.js";
import { authenticate } from "../middlewares/authenticate.js";
import { authorize } from "../middlewares/authorize.js";
import { validate } from "../middlewares/validate.js";
import { requireTrustedOrigin } from "../middlewares/requireTrustedOrigin.js";
import {
  registerSchema,
  loginSchema,
  adminMfaLoginSchema,
  adminMfaSetupSchema,
  adminMfaSetupConfirmationSchema,
  adminMfaRecoveryRotationSchema
} from "../validators/auth.validators.js";
import { adminMfaRateLimiter, loginRateLimiter, registrationRateLimiter, refreshRateLimiter } from "../middlewares/auth-rate-limit.js";

const router = Router();

router.post("/register", registrationRateLimiter, validate(registerSchema), register);
router.post("/login", loginRateLimiter, validate(loginSchema), login);
router.post("/admin/mfa/verify", adminMfaRateLimiter, requireTrustedOrigin, validate(adminMfaLoginSchema), verifyAdminMfaLogin);
router.post("/admin/mfa/setup", adminMfaRateLimiter, validate(adminMfaSetupSchema), beginAdminMfaSetup);
router.post("/admin/mfa/setup/confirm", adminMfaRateLimiter, validate(adminMfaSetupConfirmationSchema), confirmAdminMfaSetup);
router.post("/admin/mfa/recovery-codes/rotate", adminMfaRateLimiter, authenticate, authorize("admin"), validate(adminMfaRecoveryRotationSchema), rotateAdminMfaRecoveryCodes);
router.post("/refresh", refreshRateLimiter, requireTrustedOrigin, refresh);
router.post("/logout", requireTrustedOrigin, logout);
router.get("/me", authenticate, getCurrentUser);

export default router;
