import rateLimit from "express-rate-limit";

// GPS updates are intentionally bounded per provider and booking. Use a shared
// Redis-backed store before horizontally scaling the API; the default store is per process.
export const providerLocationRateLimit = rateLimit({
  windowMs: 60 * 1000,
  limit: 12,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  keyGenerator: (req) => `${req.user?._id?.toString() || req.ip}:${req.params.id}`,
  message: {
    success: false,
    message: "Location updates are temporarily rate limited. Try again shortly."
  }
});
