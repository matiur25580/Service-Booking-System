import { timingSafeEqual } from "node:crypto";

const BUCKETS = [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5];
const requestCounters = new Map();
const requestDurations = new Map();
let requestsInFlight = 0;
const QUEUE_STATES = ["waiting", "active", "delayed", "failed", "completed", "paused"];
const OUTBOX_STATUSES = ["pending", "delivered", "dead_letter"];
let notificationQueueMetrics = {
  jobs: Object.fromEntries(QUEUE_STATES.map((state) => [state, 0])),
  outbox: Object.fromEntries(OUTBOX_STATUSES.map((status) => [status, 0])),
  oldestPendingAgeSeconds: 0
};
let notificationJobFailures = 0;

export const setNotificationQueueMetrics = ({ jobs = {}, outbox = {}, oldestPendingAgeSeconds = 0 } = {}) => {
  notificationQueueMetrics = {
    jobs: Object.fromEntries(QUEUE_STATES.map((state) => [state, Math.max(0, Number(jobs[state]) || 0)])),
    outbox: Object.fromEntries(OUTBOX_STATUSES.map((status) => [status, Math.max(0, Number(outbox[status]) || 0)])),
    oldestPendingAgeSeconds: Math.max(0, Number(oldestPendingAgeSeconds) || 0)
  };
};

export const recordNotificationJobFailure = () => {
  notificationJobFailures += 1;
};

const labelKey = (labels) => JSON.stringify(labels);
const escapeLabel = (value) => String(value).replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/"/g, '\\"');
const labelsToString = (labels) => Object.entries(labels)
  .map(([key, value]) => key + '="' + escapeLabel(value) + '"')
  .join(",");

const getRouteLabel = (req) => {
  const routePath = req.route?.path;
  if (!routePath) return "unmatched";
  const path = Array.isArray(routePath) ? routePath[0] : routePath;
  return ((req.baseUrl || "") + path).replace(/\/+/g, "/");
};

export const metricsMiddleware = (req, res, next) => {
  if (req.path.endsWith("/metrics")) return next();

  requestsInFlight += 1;
  const startedAt = process.hrtime.bigint();
  let recorded = false;

  const record = () => {
    if (recorded) return;
    recorded = true;
    requestsInFlight = Math.max(0, requestsInFlight - 1);

    const durationSeconds = Number(process.hrtime.bigint() - startedAt) / 1e9;
    const labels = {
      method: req.method,
      route: getRouteLabel(req),
      status_code: String(res.statusCode)
    };
    const key = labelKey(labels);
    requestCounters.set(key, { labels, value: (requestCounters.get(key)?.value || 0) + 1 });

    const duration = requestDurations.get(key) || {
      labels,
      count: 0,
      sum: 0,
      buckets: BUCKETS.map(() => 0)
    };
    duration.count += 1;
    duration.sum += durationSeconds;
    BUCKETS.forEach((bucket, index) => {
      if (durationSeconds <= bucket) duration.buckets[index] += 1;
    });
    requestDurations.set(key, duration);
  };

  res.once("finish", record);
  res.once("close", record);
  next();
};

export const renderPrometheusMetrics = () => {
  const lines = [
    "# HELP http_requests_total Total completed HTTP requests.",
    "# TYPE http_requests_total counter"
  ];

  for (const item of requestCounters.values()) {
    lines.push("http_requests_total{" + labelsToString(item.labels) + "} " + item.value);
  }

  lines.push(
    "# HELP http_request_duration_seconds HTTP request duration in seconds.",
    "# TYPE http_request_duration_seconds histogram"
  );
  for (const duration of requestDurations.values()) {
    const baseLabels = {
      method: duration.labels.method,
      route: duration.labels.route,
      status_code: duration.labels.status_code
    };
    BUCKETS.forEach((bucket, index) => {
      lines.push("http_request_duration_seconds_bucket{" + labelsToString({ ...baseLabels, le: String(bucket) }) + "} " + duration.buckets[index]);
    });
    lines.push("http_request_duration_seconds_bucket{" + labelsToString({ ...baseLabels, le: "+Inf" }) + "} " + duration.count);
    lines.push("http_request_duration_seconds_sum{" + labelsToString(baseLabels) + "} " + duration.sum);
    lines.push("http_request_duration_seconds_count{" + labelsToString(baseLabels) + "} " + duration.count);
  }

  for (const [state, value] of Object.entries(notificationQueueMetrics.jobs)) {
    if (state === "waiting") {
      lines.push(
        "# HELP booking_notification_jobs Current BullMQ booking notification jobs by state.",
        "# TYPE booking_notification_jobs gauge"
      );
    }
    lines.push("booking_notification_jobs{state=\"" + state + "\"} " + value);
  }

  for (const [status, value] of Object.entries(notificationQueueMetrics.outbox)) {
    if (status === "pending") {
      lines.push(
        "# HELP notification_outbox_events Current durable notification outbox events by status.",
        "# TYPE notification_outbox_events gauge"
      );
    }
    lines.push("notification_outbox_events{status=\"" + status + "\"} " + value);
  }

  lines.push(
    "# HELP notification_outbox_oldest_pending_age_seconds Age of the oldest pending notification outbox event.",
    "# TYPE notification_outbox_oldest_pending_age_seconds gauge",
    "notification_outbox_oldest_pending_age_seconds " + notificationQueueMetrics.oldestPendingAgeSeconds,
    "# HELP booking_notification_job_failures_total Total failed booking notification job attempts observed by this process.",
    "# TYPE booking_notification_job_failures_total counter",
    "booking_notification_job_failures_total " + notificationJobFailures
  );

  const memory = process.memoryUsage();
  lines.push(
    "# HELP http_requests_in_flight HTTP requests currently being handled.",
    "# TYPE http_requests_in_flight gauge",
    "http_requests_in_flight " + requestsInFlight,
    "# HELP process_uptime_seconds Process uptime in seconds.",
    "# TYPE process_uptime_seconds gauge",
    "process_uptime_seconds " + process.uptime(),
    "# HELP process_resident_memory_bytes Resident memory size in bytes.",
    "# TYPE process_resident_memory_bytes gauge",
    "process_resident_memory_bytes " + memory.rss,
    "# HELP process_heap_used_bytes V8 heap used in bytes.",
    "# TYPE process_heap_used_bytes gauge",
    "process_heap_used_bytes " + memory.heapUsed
  );

  return lines.join("\n") + "\n";
};

export const metricsAccess = (req, res, next) => {
  const configuredToken = process.env.METRICS_TOKEN;
  if (!configuredToken) return res.sendStatus(404);

  const authorization = req.get("authorization") || "";
  const suppliedToken = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  const expected = Buffer.from(configuredToken);
  const supplied = Buffer.from(suppliedToken);
  const valid = expected.length === supplied.length && timingSafeEqual(expected, supplied);

  if (!valid) return res.sendStatus(401);
  return next();
};
