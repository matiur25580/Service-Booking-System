# Staging release evidence

Use this template for each candidate deployment. Do not copy credentials, tokens, connection strings, customer data, or private dashboard URLs into this record.

## Deployment identity

| Field | Value |
| --- | --- |
| Verification date/time (UTC) | |
| Release commit SHA | |
| API deployed commit SHA | |
| Frontend deployed commit SHA | |
| API origin (HTTPS) | |
| Frontend origin (HTTPS) | |
| Verifier | |
| CI run link | |
| Render deploy status | |

## Verification results

Use **PASS**, **FAIL**, **BLOCKED**, or **NOT RUN**. Never infer PASS from configuration or CI alone.

| Check | Result | Evidence / notes |
| --- | --- | --- |
| API liveness | | |
| API readiness and MongoDB connection | | |
| Trusted and untrusted CORS | | |
| Frontend reachability | | |
| Redis connectivity | | |
| Notification worker and delivery | | |
| Booking concurrency | | |
| Authentication and role boundaries | | |
| Socket.IO participant isolation | | |
| Razorpay Test Mode order and webhook | | |
| Rollback readiness | | |

## Smoke test

Run from the repository root with the candidate staging origins:

```bash
STAGING_API_URL=https://your-api.onrender.com \
STAGING_CLIENT_URL=https://your-frontend.onrender.com \
npm run test:staging
```

Record the command exit status and a sanitized CI log or artifact link. A successful smoke test does not prove booking, Redis, worker, or payment integration.

## Release decision

- Decision: **GO / NO-GO / CONDITIONAL**
- Blockers:
- Accepted risks and owner:
- Rollback target commit and procedure:
- Follow-up issue links:

A GO requires explicit approval and successful mandatory checks under the project's release policy. Any failed or unverified mandatory check remains a blocker until resolved or formally accepted by the authorized release owner.
