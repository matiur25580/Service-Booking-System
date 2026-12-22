import express from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import cookieParser from "cookie-parser";
import { requestContext } from "./middlewares/request-context.js";
import { metricsMiddleware } from "./observability/metrics.js";
import healthRoutes from "./routes/health.routes.js";
import authRoutes from "./routes/auth.routes.js";
import categoryRoutes from "./routes/category.routes.js";
import serviceRoutes from "./routes/service.routes.js";
import availabilityRoutes from "./routes/availability.routes.js";
import bookingRoutes from "./routes/booking.routes.js";
import reviewRoutes from "./routes/review.routes.js";
import adminRoutes from "./routes/admin.routes.js";
import notificationRoutes from "./routes/notification.routes.js";
import paymentRoutes from "./routes/payment.routes.js";
import providerVerificationRoutes from "./routes/provider-verification.routes.js";
import { notFound } from "./middlewares/notFound.js";
import { errorHandler } from "./middlewares/errorHandler.js";

const app = express();

app.use(requestContext);
app.use(metricsMiddleware);
app.use(helmet());
app.use(cors({
  origin: process.env.CLIENT_URL || "http://localhost:3000",
  credentials: true
}));
app.use(express.json({
  limit: "1mb",
  verify: (req, res, buffer) => { req.rawBody = Buffer.from(buffer); }
}));
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

// Keep request logs structured and exclude query strings, headers, bodies,
// cookies, tokens, and provider coordinates.
app.use(morgan((tokens, req, res) => JSON.stringify({
  level: Number(tokens.status(req, res)) >= 500 ? "error" : "info",
  event: "http.request",
  requestId: req.id,
  method: tokens.method(req, res),
  path: req.path,
  status: Number(tokens.status(req, res)),
  durationMs: Number(tokens["response-time"](req, res))
})));

app.get("/", (req, res) => {
  res.json({
    success: true,
    message: "Welcome to the Service Booking API.",
    requestId: req.id
  });
});

app.use("/api/v1/health", healthRoutes);
app.use("/api/v1/auth", authRoutes);
app.use("/api/v1/categories", categoryRoutes);
app.use("/api/v1/services", serviceRoutes);
app.use("/api/v1/availability", availabilityRoutes);
app.use("/api/v1/bookings", bookingRoutes);
app.use("/api/v1/reviews", reviewRoutes);
app.use("/api/v1/admin", adminRoutes);
app.use("/api/v1/notifications", notificationRoutes);
app.use("/api/v1/payments", paymentRoutes);
app.use("/api/v1/provider-verification", providerVerificationRoutes);

app.use(notFound);
app.use(errorHandler);

export default app;
