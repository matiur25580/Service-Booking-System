export const requireTrustedOrigin = (req, res, next) => {
  const allowedOrigin = process.env.CLIENT_URL || "http://localhost:3000";
  const requestOrigin = req.get("origin");

  if (!requestOrigin || requestOrigin !== allowedOrigin) {
    return res.status(403).json({
      success: false,
      message: "Request origin is not allowed."
    });
  }

  next();
};
