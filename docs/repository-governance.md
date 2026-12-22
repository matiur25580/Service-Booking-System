# Repository Governance and Release Protection

This document describes the repository-level controls expected for a safer contribution and release process. A committed CODEOWNERS file and PR checklist do not automatically enforce GitHub branch protection; the repository owner must enable the settings below in GitHub.

## Code ownership

- `.github/CODEOWNERS` assigns the repository owner as the default code owner.
- Authentication, authorization, data models, API routes, security utilities, CI configuration, and deployment configuration are explicitly listed as sensitive paths.
- GitHub requests code-owner review automatically only when the relevant branch-protection or ruleset setting is enabled.

## Recommended protection for `main`

Configure a GitHub ruleset or branch protection rule for `main` with:

1. Require a pull request before merging.
2. Require at least one approving review; enable **Require review from Code Owners**.
3. Dismiss stale approvals when new commits are pushed.
4. Require approval of the most recent reviewable push where available.
5. Require the CI and CodeQL checks to pass before merging. Select the exact check names shown by recent successful workflow runs.
6. Require branches to be up to date before merging, if the repository's team size and merge cadence make this practical.
7. Require conversation resolution.
8. Block force pushes and branch deletion.
9. Restrict direct pushes to trusted maintainers where appropriate.

Do not enable a required check until its exact check name has appeared on a successful run; otherwise GitHub may leave pull requests permanently blocked.

## Dependency security

The CI workflow runs an npm audit gate and fails on high- or critical-severity advisories in the resolved dependency tree. See [dependency security checks](dependency-security.md) for triage and limitations. The repository currently has no committed npm lockfile, so the audit is not a reproducible lockfile-pinned dependency check.

## Pull-request evidence

The PR template asks contributors to document authorization, validation, transaction/idempotency invariants, sensitive-data handling, tests, staging evidence, rollout risk, and rollback. Reviewers should treat unchecked items as questions to resolve, not as proof that a control is satisfied.

## Vulnerability reporting

See [SECURITY.md](../SECURITY.md) for the coordinated vulnerability-reporting process. Do not report exploitable vulnerabilities through public issues or pull requests.

## Current enforcement boundary

This repository change adds ownership metadata and contribution guidance only. It does **not** change GitHub repository settings, enforce mandatory approvals, create a staffed security response process, or prove that a deployment is secure. The owner must configure and verify branch protection in GitHub Settings before describing those controls as enforced.
