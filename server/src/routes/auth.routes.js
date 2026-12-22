import { Router } from "express";
import {
  register,
  login,
  refresh,
  logout,
  getCurrentUser,
  beginAdminMfaEnrollment,
  confirmAdminMfaEnrollment,
  verifyAdminMfaLogin
} from "../controllers/auth.controller.js";
import { authenticate } from "../middlewares/authenticate.js";
import { authorize } from "../middlewares/authorize.js";
import { validate } from "../middlewares/validate.js";
import { requireTrustedOrigin } from "../middlewares/requireTrustedOrigin.js";
import {
  registerSchema,
  loginSchema,
  adminMfaEnrollmentSchema,
  adminMfaConfirmationSchema,
  adminMfaLoginSchema
} from "../validators/auth.validators.js";
import { loginRateLimiter, registrationRateLimiter, refreshRateLimiter } from "../middlewares/auth-rate-limit.js";

const router = Router();

router.post("/register", registrationRateLimiter, validate(registerSchema), register);
router.post("/login", loginRateLimiter, validate(loginSchema), login);
router.post("/admin/mfa/verify", loginRateLimiter, requireTrustedOrigin, validate(adminMfaLoginSchema), verifyAdminMfaLogin);
router.post("/admin/mfa/enroll", authenticate, authorize("admin"), validate(adminMfaEnrollmentSchema), beginAdminMfaEnrollment);
router.post("/admin/mfa/confirm", authenticate, authorize("admin"), validate(adminMfaConfirmationSchema), confirmAdminMfaEnrollment);
router.post("/refresh", refreshRateLimiter, requireTrustedOrigin, refresh);
router.post("/logout", requireTrustedOrigin, logout);
router.get("/me", authenticate, getCurrentUser);

export default router;
