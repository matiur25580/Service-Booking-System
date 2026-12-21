import { Router } from "express";
import {
  register,
  login,
  refresh,
  logout,
  getCurrentUser
} from "../controllers/auth.controller.js";
import { authenticate } from "../middlewares/authenticate.js";
import { validate } from "../middlewares/validate.js";
import { requireTrustedOrigin } from "../middlewares/requireTrustedOrigin.js";
import { registerSchema, loginSchema } from "../validators/auth.validators.js";
import { loginRateLimiter, registrationRateLimiter, refreshRateLimiter } from "../middlewares/auth-rate-limit.js";

const router = Router();

router.post("/register", registrationRateLimiter, validate(registerSchema), register);
router.post("/login", loginRateLimiter, validate(loginSchema), login);
router.post("/refresh", refreshRateLimiter, requireTrustedOrigin, refresh);
router.post("/logout", requireTrustedOrigin, logout);
router.get("/me", authenticate, getCurrentUser);

export default router;
