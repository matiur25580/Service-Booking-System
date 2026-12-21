import { rateLimit } from "express-rate-limit";

const createAuthLimiter = (limit, message) => rateLimit({
  windowMs: 15 * 60 * 1000,
  limit,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message },
  handler: (req, res, next, options) => {
    res.status(options.statusCode).json(options.message);
  }
});

export const loginRateLimiter = createAuthLimiter(
  10,
  "Too many login attempts. Please try again in 15 minutes."
);

export const registrationRateLimiter = createAuthLimiter(
  5,
  "Too many registration attempts. Please try again in 15 minutes."
);

export const refreshRateLimiter = createAuthLimiter(
  30,
  "Too many session refresh attempts. Please try again later."
);
