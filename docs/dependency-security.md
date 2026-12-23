# Dependency Security Checks

## Reproducible installs

The repository uses npm workspaces and commits one root-level `package-lock.json` (lockfile version 3). The lockfile records the resolved dependency graph for the root, client, and server workspaces.

- Use `npm ci` for CI and clean/reproducible local installs.
- Use `npm install` when intentionally changing dependencies; review and commit the resulting root `package-lock.json` together with the relevant workspace manifest.
- Do not commit workspace-local lockfiles. The root lockfile is the single source of truth.
- Keep Node.js and npm within the versions declared by the root and server `engines` fields. CI uses Node.js 20.19.0.
- Dependabot is configured to update npm dependencies weekly and should include lockfile changes in its pull requests.

## Automated CI gate

The main CI workflow runs `npm ci --no-audit --no-fund` to install the exact committed dependency graph, followed by `npm audit --audit-level=high`. A pull request or main-branch push therefore fails the CI verification job when npm reports a high- or critical-severity advisory for the lockfile-resolved dependency tree.

The audit is intentionally run before browser installation and application tests so dependency findings are reported early. It does not automatically update packages or suppress advisories.

## Triage and remediation

1. Read the complete npm advisory output and identify the affected direct or transitive package and dependency path.
2. Prefer a compatible patched release and update the owning workspace manifest; avoid blindly applying force upgrades that can introduce breaking changes.
3. Run `npm install` to update the root lockfile, then verify a clean install with `npm ci`.
4. Run `npm audit --audit-level=high`, backend Jest, the Next.js production build, and relevant Playwright journeys.
5. If no safe patched version exists, document the exposure, affected feature, compensating controls, owner, and a time-bounded remediation plan. Do not silently lower the audit threshold or ignore the advisory.
6. Review the dependency and lockfile diff and ensure no secrets or generated local artifacts are committed.

## Limitations

- A lockfile makes dependency resolution reproducible; it does not make dependencies inherently safe or guarantee byte-for-byte identical builds across operating systems and runtime environments.
- `npm audit` is advisory-database based and does not replace CodeQL, secret scanning, malware review, license review, provenance verification, or manual security assessment.
- A passing audit means no advisory at or above the configured severity was reported for that resolved tree at that time; it is not a guarantee that dependencies are vulnerability-free.
- Major dependency upgrades must be reviewed for breaking changes and validated by the full application test/build suite before merge.
