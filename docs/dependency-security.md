# Dependency Security Checks

## Automated CI gate

The main CI workflow runs `npm audit --audit-level=high` immediately after installing the npm workspaces. A pull request or main-branch push therefore fails the CI verification job when npm reports a high- or critical-severity advisory in the resolved dependency tree.

The audit is intentionally run before browser installation and application tests so dependency findings are reported early. It does not automatically update packages or suppress advisories.

## Triage and remediation

1. Read the complete npm advisory output and identify the affected direct or transitive package and dependency path.
2. Prefer a compatible patched release and update the owning workspace manifest; avoid blindly applying force upgrades that can introduce breaking changes.
3. Reinstall dependencies and rerun `npm audit`, backend Jest, the Next.js production build, and relevant Playwright journeys.
4. If no safe patched version exists, document the exposure, affected feature, compensating controls, owner, and a time-bounded remediation plan. Do not silently lower the audit threshold or ignore the advisory.
5. Review the resulting dependency diff and ensure no secrets or generated local artifacts are committed.

## Limitations

- The current repository does not commit an npm lockfile. The audit evaluates the dependency tree resolved during that CI run; it does not provide reproducible, lockfile-pinned installs. Adding and maintaining a reviewed root `package-lock.json` remains a separate supply-chain improvement.
- `npm audit` is advisory-database based and does not replace CodeQL, secret scanning, malware review, license review, or manual security assessment.
- A passing audit means no advisory at or above the configured severity was reported for that resolved tree at that time; it is not a guarantee that dependencies are vulnerability-free.
