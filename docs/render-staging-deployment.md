# Render Staging Deployment Guide

This repository includes a Render Blueprint at `/render.yaml` for a separate staging API and Next.js frontend. The Blueprint does not contain database credentials or other hard-coded secrets.

## Before creating the staging services

1. Confirm that you have a MongoDB Atlas database dedicated to staging. The booking engine uses MongoDB transactions, so the deployment must connect to a replica set (Atlas cluster or another supported replica-set deployment).
2. Create or select the staging database and database user. Use a least-privilege account scoped to the staging database.
3. Configure Atlas network access for the Render service's outbound IP addresses using the current Render service details. Avoid opening database access to the entire internet as a permanent configuration.
4. Review the latest GitHub Actions run. The Blueprint uses `autoDeployTrigger: checksPass` so automatic deployments wait for successful repository checks.

## Create services from the Blueprint

1. Open the Render Dashboard and choose **New → Blueprint**.
2. Connect the GitHub repository `matiur25580/Service-Booking-System` and select the `main` branch.
3. Review the proposed resources. The Blueprint creates two web services:
   - `service-booking-api-staging`
   - `service-booking-client-staging`
4. Before deploying, provide the prompted values for `MONGODB_URI`, `CLIENT_URL`, and `ADMIN_MFA_ENCRYPTION_KEY` on the API service, and `NEXT_PUBLIC_API_URL` on the frontend service. Generate the MFA key with `openssl rand -hex 32` and keep it stable in Render's secret settings. If a private Redis instance is provisioned, also set `REDIS_URL` on the API service. Do not commit these values to Git.
5. Use the exact HTTPS origins assigned by Render:
   - `CLIENT_URL`: frontend origin, e.g. `https://your-frontend.onrender.com`
   - `NEXT_PUBLIC_API_URL`: API origin, e.g. `https://your-api.onrender.com`
6. Set the frontend `NEXT_PUBLIC_API_URL` before its first build because Next.js embeds public environment variables into the client build.
7. Render generates `JWT_ACCESS_SECRET` from the Blueprint. Keep the generated value private. Every production/staging administrator must enroll TOTP MFA before privileged access is considered fully hardened.
8. Deploy the Blueprint only after reviewing the resource names, plan, region, and environment prompts.

If Render creates both services before their final URLs are known, deploy the API first, copy its assigned URL into the frontend's `NEXT_PUBLIC_API_URL`, then set the API's `CLIENT_URL` to the frontend's assigned URL and redeploy the API. Redeploy the frontend after confirming its API URL.

## Verify the deployment

From the repository root, run:

```bash
STAGING_API_URL=https://your-api.onrender.com \
STAGING_CLIENT_URL=https://your-frontend.onrender.com \
npm run test:staging
```

The smoke test checks:
- Frontend root reachability and HTML response (30-second timeout; redirects fail).
- API health response and MongoDB connection state.
- Credentialed CORS for the exact frontend origin.
- No CORS grant for an untrusted origin.

Then perform manual/browser verification with dedicated staging accounts:
1. Register a customer and a provider.
2. Sign in as provider, submit a service, and publish availability.
3. Approve the service using a separately provisioned admin account.
4. Sign in as customer, book an available slot, and verify a competing booking receives a conflict.
5. Confirm the booking as provider and test the status lifecycle.
6. Verify Socket.IO notifications and provider location privacy with a second customer account.
7. Complete the booking and submit a review.

Use only synthetic staging data. Do not use real customer information.

## Current limitations

- The Blueprint provisions application services only. It does not create a MongoDB Atlas cluster, a Redis instance, or configure Atlas/Redis network access. `REDIS_URL` is an optional external secret; provide it before enabling multi-instance API scaling. When configured, it is shared by distributed rate limiting, the Socket.IO adapter, and BullMQ booking-notification workers. MongoDB stores the transactional outbox so pending events can be recovered after a process interruption.
- The Render Dashboard must be connected to this repository and the Blueprint must be explicitly deployed by an authorized workspace member.
- The smoke test is read-only and does not create accounts or bookings.
- Free Render services may sleep when idle; the first request after inactivity can be delayed.
- Successful GitHub CI, a successful Render deploy, and a passing staging smoke test are separate checks. Record each result independently.
- Use the [staging release evidence template](staging-release-evidence.md) to record the candidate commit, deployment status, verification results, blockers, and release decision.

