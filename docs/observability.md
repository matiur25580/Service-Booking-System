# Observability and alerting

The API exposes structured request logs, correlation IDs, health probes, and an optional Prometheus metrics endpoint. This is an instrumentation foundation; a monitoring backend, dashboards, alert routing, and on-call ownership must still be configured in the hosting environment.

## Metrics endpoint

Set a long, random METRICS_TOKEN in the API environment. Without this setting, the metrics route returns 404. With it configured, scrape:

~~~http
GET /api/v1/health/metrics
Authorization: Bearer <METRICS_TOKEN>
~~~

The response uses Prometheus text exposition format. Protect the token as a secret, use HTTPS, and configure the monitoring service to send the bearer token from its secret store. Do not expose the metrics endpoint to browsers or public dashboards.

Available metrics:

- http_requests_total: completed HTTP requests by method, route template, and status code.
- http_request_duration_seconds: request latency histogram, sum, and count.
- http_requests_in_flight: requests currently being processed.
- process_uptime_seconds, process_resident_memory_bytes, and process_heap_used_bytes: process health signals.

Route labels use Express route templates rather than concrete URL paths. Query strings, request bodies, cookies, authorization headers, user IDs, booking IDs, and provider coordinates are not metric labels. The metrics scrape itself is excluded from request counters to avoid scrape feedback.

Metrics are process-local. When running multiple API instances, scrape every instance or use a service-discovery target per instance; do not sum process gauges as if they were a single process. These metrics do not yet replace dedicated MongoDB, Redis, BullMQ, payment, or business-event instrumentation.

## Suggested initial alerts

Tune thresholds after collecting a representative staging baseline. These are starting points, not proven SLOs:

| Signal | Initial alert condition | Response |
| --- | --- | --- |
| HTTP 5xx ratio | > 5% over 5 minutes with at least 20 requests | Check correlated request IDs and recent deploys |
| API latency | p95 > 1 second for 10 minutes | Inspect slow routes, MongoDB query plans, and dependency latency |
| In-flight requests | Sustained growth without recovery | Check blocked downstream calls and event-loop pressure |
| Memory | RSS > 80% of the container memory limit | Inspect heap trend, recent traffic, and memory growth |
| Readiness | /api/v1/health/ready fails for 2 consecutive checks | Check MongoDB and configured Redis availability |

Avoid paging on a single transient sample. Route alerts to a monitored channel with an owner and documented escalation path.

## Operational verification

1. Deploy to staging with a unique METRICS_TOKEN.
2. Confirm unauthenticated metrics requests return 401 and requests without a configured token return 404.
3. Scrape metrics with the bearer token and verify counters increase after safe API requests.
4. Confirm dynamic IDs and query strings never appear as labels.
5. Configure per-instance scraping and dashboard panels for request rate, 5xx ratio, latency percentiles, in-flight requests, and process memory.
6. Trigger a controlled staging alert and verify notification delivery and acknowledgement.
7. Record the dashboard URL, alert owner, escalation route, and retention period in the incident handover.

## Current limitations

This implementation does not persist metrics across process restarts and does not provide distributed traces, MongoDB/Redis/BullMQ metrics, payment reconciliation metrics, booking conversion metrics, or a hosted dashboard. Add those integrations only alongside an explicit backend, sampling policy, privacy review, and operational owner. Structured JSON request logs and health checks remain useful even when metrics scraping is not enabled.
