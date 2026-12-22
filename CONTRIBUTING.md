# Contributing

Thank you for helping improve the Service Booking System. Changes should make customer, provider, and administrator workflows safer and more dependable—not simply add feature count.

## Development setup

1. Use Node.js 20+ and npm 10+.
2. Follow the installation and environment setup in [README.md](README.md).
3. Use a MongoDB replica set for transaction-backed booking tests.
4. Use a local Redis instance when testing shared rate limits, Socket.IO fanout, or BullMQ behavior.
5. Never copy production credentials or personal data into local fixtures.

## Branch and commit workflow

- Create a focused branch from the latest `main`.
- Keep pull requests small enough to review.
- Use descriptive commit messages (for example, `fix: prevent duplicate slot reservation`).
- Explain behavior changes, data/index implications, and rollout requirements.
- Do not push directly to `main` for normal feature work.

## Required quality checks

Run the checks relevant to your change:

```bash
npm run test:ci
npm run build --workspace=client
npm run test:e2e --workspace=client
```

For payment changes, also run:

```bash
npm run test:payments --workspace=server
```

For changes to booking concurrency, authorization, payments, notifications, or location privacy, add regression tests covering both the successful path and relevant failure/abuse paths.

## Engineering expectations

- Enforce authentication, authorization, and resource ownership in the API.
- Validate request bodies, parameters, and query strings at the API boundary.
- Keep booking state and slot inventory transactionally consistent.
- Make payment and webhook handlers idempotent and verify signatures server-side.
- Treat Socket.IO as a delivery channel; persisted database records remain authoritative.
- Avoid logging secrets, tokens, payment payloads, and precise location.
- Add indexes intentionally and document operational implications.
- Preserve accessibility, keyboard navigation, and responsive layouts.
- Update API, architecture, runbook, and environment documentation when behavior changes.

## Pull request expectations

Use the pull request template. Include test commands and actual results, screenshots for real UI changes, known limitations, and rollback notes. Never describe mocked tests, illustrative images, or an unverified deployment as production evidence.

## Security reports

Please follow [SECURITY.md](SECURITY.md) for responsible vulnerability reporting.
