import { afterEach, describe, expect, it } from "@jest/globals";
import express from "express";
import request from "supertest";
import {
  metricsAccess,
  metricsMiddleware,
  renderPrometheusMetrics,
  setNotificationQueueMetrics,
  recordNotificationJobFailure
} from "../src/observability/metrics.js";

describe("Prometheus observability metrics", () => {
  const originalToken = process.env.METRICS_TOKEN;

  afterEach(() => {
    if (originalToken === undefined) delete process.env.METRICS_TOKEN;
    else process.env.METRICS_TOKEN = originalToken;
  });

  const createApp = () => {
    const app = express();
    app.use(metricsMiddleware);
    app.get("/api/v1/probe/:id", (req, res) => res.status(200).json({ ok: true }));
    app.get("/metrics", metricsAccess, (req, res) => {
      res.type("text/plain; version=0.0.4; charset=utf-8").send(renderPrometheusMetrics());
    });
    return app;
  };

  it("records request counts and latency with route templates, not raw identifiers", async () => {
    const app = createApp();
    await request(app).get("/api/v1/probe/private-user-id");

    const metrics = renderPrometheusMetrics();
    expect(metrics).toContain('http_requests_total{method="GET",route="/api/v1/probe/:id",status_code="200"} 1');
    expect(metrics).toContain("http_request_duration_seconds_bucket");
    expect(metrics).not.toContain("private-user-id");
    expect(metrics).toContain("process_heap_used_bytes");
  });

  it("exposes bounded-cardinality notification queue and outbox metrics", () => {
    setNotificationQueueMetrics({
      jobs: { waiting: 4, active: 2, failed: 1 },
      outbox: { pending: 3, delivered: 18, dead_letter: 1 },
      oldestPendingAgeSeconds: 42
    });
    recordNotificationJobFailure();

    const metrics = renderPrometheusMetrics();
    expect(metrics).toContain('booking_notification_jobs{state="waiting"} 4');
    expect(metrics).toContain('booking_notification_jobs{state="failed"} 1');
    expect(metrics).toContain('notification_outbox_events{status="dead_letter"} 1');
    expect(metrics).toContain("notification_outbox_oldest_pending_age_seconds 42");
    expect(metrics).toContain("booking_notification_job_failures_total 1");
    expect(metrics).not.toContain("booking-outbox-");
  });

  it("hides the metrics endpoint when no access token is configured", async () => {
    delete process.env.METRICS_TOKEN;
    await request(createApp()).get("/metrics").expect(404);
  });

  it("requires the configured bearer token", async () => {
    process.env.METRICS_TOKEN = "test-metrics-secret";
    await request(createApp()).get("/metrics").expect(401);
    const response = await request(createApp())
      .get("/metrics")
      .set("Authorization", "Bearer test-metrics-secret")
      .expect(200);
    expect(response.headers["content-type"]).toContain("text/plain");
    expect(response.text).toContain("http_requests_total");
  });
});
