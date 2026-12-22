# Security Policy

## Supported versions

Security fixes are applied to the latest version on the default branch. Older snapshots and forks are not guaranteed to receive updates.

## Reporting a vulnerability

Please do **not** open a public GitHub issue for an exploitable vulnerability.

Use GitHub's **Report a vulnerability** / private vulnerability reporting feature for this repository when available. Include:

- A concise description and potential impact.
- Affected routes, components, versions, or commits.
- Reproduction steps or a minimal proof of concept.
- Any suggested mitigation.
- Whether the issue is known to be actively exploited.

Avoid including real customer data, credentials, access tokens, payment details, or precise location data in reports.

## Response expectations

The maintainer will acknowledge a report as soon as reasonably possible, investigate reproducibility and impact, and coordinate a fix and disclosure timeline with the reporter. Do not publicly disclose details before a fix or coordinated disclosure agreement.

## Security design boundaries

The application handles authentication sessions, customer/provider personal data, booking records, payment metadata, and optional provider location. Contributors must:

- Never commit secrets, production exports, or real personal data.
- Keep authorization and ownership checks on the server.
- Validate all untrusted input at API boundaries.
- Verify payment signatures and webhook authenticity server-side.
- Avoid logging credentials, tokens, payment payloads, or precise location.
- Add regression tests for security fixes.
