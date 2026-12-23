import { ipKeyGenerator, rateLimit } from "express-rate-limit";
import { createRedisRateLimitStore } from "../config/redis.js";

const createAuthLimiter = (limit, message, prefix) => rateLimit({
  windowMs: 15 * 60 * 1000,
  limit,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => {
    const ip = ipKeyGenerator(req.ip);
    return process.env.NODE_ENV === "test"
      ? `${process.env.AUTH_RATE_LIMIT_TEST_NAMESPACE || "jest"}:${ip}`
      : ip;
  },
  store: createRedisRateLimitStore(prefix),
  message: { success: false, message },
  handler: (req, res, next, options) => {
    res.status(options.statusCode).json(options.message);
  }
});

export const loginRateLimiter = createAuthLimiter(
  10,
  "Too many login attempts. Please try again in 15 minutes.",
  "rate-limit:auth:login:"
);

export const adminMfaRateLimiter = createAuthLimiter(
  10,
  "Too many administrator MFA attempts. Please try again in 15 minutes.",
  "rate-limit:auth:admin-mfa:"
);

export const registrationRateLimiter = createAuthLimiter(
  5,
  "Too many registration attempts. Please try again in 15 minutes.",
  "rate-limit:auth:registration:"
);

export const refreshRateLimiter = createAuthLimiter(
  30,
  "Too many session refresh attempts. Please try again later.",
  "rate-limit:auth:refresh:"
);
