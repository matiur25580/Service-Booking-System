# Redis runtime configuration

Set `REDIS_URL` to enable shared infrastructure. The API creates one Redis connection for rate-limit counters and dedicated publisher/subscriber connections for the Socket.IO Redis adapter.

- When `REDIS_URL` is absent, local development and existing single-process tests use the default in-memory rate-limit store and single-node Socket.IO adapter.
- When `REDIS_URL` is present, startup must connect all Redis clients before the HTTP server begins listening. A failed initial connection prevents startup; the API does not silently downgrade to process-local limits.
- If Redis becomes unavailable after startup, Redis-backed rate-limit operations fail closed rather than bypassing abuse controls. Socket.IO cross-instance delivery is temporarily unavailable until Redis connectivity recovers.
- Use a private Redis endpoint, TLS where supported, least-privilege credentials, and a dedicated database/namespace for each environment. Never commit a real URL or password.
- Configure a shared Redis service before running more than one API instance. Do not treat this optional local fallback as a horizontally scalable production configuration.

The Redis integration suite is enabled when `REDIS_URL` is present. It verifies shared rate-limit counters across independent Express instances and private Socket.IO room delivery across two independent Socket.IO servers.
