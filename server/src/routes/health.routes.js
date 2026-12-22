import { Router } from "express";
import mongoose from "mongoose";
import { isRedisConfigured, isRedisReady } from "../config/redis.js";
import { metricsAccess, renderPrometheusMetrics } from "../observability/metrics.js";

const router = Router();

router.get("/metrics", metricsAccess, (req, res) => {
  res.type("text/plain; version=0.0.4; charset=utf-8").send(renderPrometheusMetrics());
});

router.get("/live", (req, res) => {
  res.status(200).json({
    success: true,
    data: { status: "live", timestamp: new Date().toISOString(), uptime: process.uptime() }
  });
});

router.get("/ready", (req, res) => {
  const databaseConnected = mongoose.connection.readyState === 1;
  const redisConfigured = isRedisConfigured();
  const redisReady = isRedisReady();
  const ready = databaseConnected && redisReady;

  res.status(ready ? 200 : 503).json({
    success: ready,
    message: ready ? "Service is ready." : "One or more required dependencies are unavailable.",
    data: {
      status: ready ? "ready" : "not_ready",
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
      database: databaseConnected ? "connected" : "disconnected",
      redis: redisConfigured ? (redisReady ? "connected" : "disconnected") : "not_configured"
    }
  });
});

router.get("/", (req, res) => {
  const databaseConnected = mongoose.connection.readyState === 1;

  res.status(200).json({
    success: true,
    message: "Service Booking API is running.",
    data: {
      status: "ok",
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
      database: databaseConnected ? "connected" : "disconnected"
    }
  });
});

export default router;
