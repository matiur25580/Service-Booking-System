import multer from "multer";
import { ipKeyGenerator, rateLimit } from "express-rate-limit";
import { createRedisRateLimitStore } from "../config/redis.js";

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024, files: 1, fields: 0, parts: 1 },
  fileFilter: (req, file, callback) => {
    const allowed = new Set(["application/pdf", "image/jpeg", "image/png"]);
    if (!allowed.has(file.mimetype)) {
      const error = new Error("Only PDF, JPEG, and PNG documents are accepted.");
      error.statusCode = 415;
      return callback(error);
    }
    callback(null, true);
  }
});

export const providerVerificationDocumentUploadLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => String(req.user?._id || "anonymous") + ":" + ipKeyGenerator(req.ip),
  store: createRedisRateLimitStore("rate-limit:provider-verification-upload:"),
  message: { success: false, message: "Too many document uploads. Please try again later." }
});
export const receiveProviderVerificationDocument = (req, res, next) => {
  upload.single("document")(req, res, (error) => {
    if (!error) return next();
    if (error instanceof multer.MulterError) {
      const statusCode = error.code === "LIMIT_FILE_SIZE" ? 413 : 400;
      return res.status(statusCode).json({
        success: false,
        message: error.code === "LIMIT_FILE_SIZE"
          ? "Document exceeds the 8 MB upload limit."
          : "Invalid document upload."
      });
    }
    return res.status(error.statusCode || 400).json({
      success: false,
      message: error.message || "Invalid document upload."
    });
  });
};
