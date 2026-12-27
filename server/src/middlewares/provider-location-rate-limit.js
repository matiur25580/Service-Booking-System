import { ipKeyGenerator, rateLimit } from "express-rate-limit";
import { createRedisRateLimitStore } from "../config/redis.js";

// GPS updates are bounded per provider and booking. Redis shares the counter
// across API instances; without REDIS_URL, the default store is process-local.
export const providerLocationRateLimit = rateLimit({
  windowMs: 60 * 1000,
  limit: 12,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => `${req.user?._id?.toString() || ipKeyGenerator(req.ip)}:${req.params.id}`,
  store: createRedisRateLimitStore("rate-limit:provider-location:"),
  message: {
    success: false,
    message: "Location updates are temporarily rate limited. Try again shortly."
  }
});
