export const errorHandler = (error, req, res, next) => {
  if (res.headersSent) return next(error);

  let statusCode = error.statusCode || 500;
  let message = error.message || "Internal server error";

  if (error.code === 11000) {
    statusCode = 409;
    message = "A record with this value already exists.";
  } else if (error.name === "ValidationError") {
    statusCode = 400;
    message = "The submitted data is invalid.";
  } else if (statusCode >= 500 && process.env.NODE_ENV === "production") {
    message = "Internal server error";
  }

  if (statusCode >= 500) {
    console.error(JSON.stringify({
      level: "error",
      event: "http.error",
      requestId: req.id,
      method: req.method,
      route: req.route?.path ? (req.baseUrl || "") + req.route.path : "unmatched",
      statusCode,
      errorName: error.name || "Error"
    }));
  }

  res.status(statusCode).json({
    success: false,
    message,
    requestId: req.id,
    ...(process.env.NODE_ENV === "development" && { stack: error.stack })
  });
};
