# Dependency Security Checks

## Reproducible installs

The repository uses npm workspaces and commits one root-level `package-lock.json` (lockfile version 3). The lockfile records the resolved dependency graph for the root, client, and server workspaces.

- Use `npm ci` for clean, reproducible installs from a reviewed lockfile.
- Use `npm install` when intentionally changing dependencies; review and commit the resulting root `package-lock.json` together with the relevant workspace manifest.
- Do not commit workspace-local lockfiles. The root lockfile is the single source of truth.
- Keep Node.js and npm within the versions declared by the root and server `engines` fields. CI uses Node.js 20.19.0.
- Dependabot is configured to update npm dependencies weekly and should include lockfile changes in its pull requests.

## Automated CI gate

The main CI workflow regenerates the root lockfile from the workspace manifests and root dependency overrides, verifies that resolved `glob` and `minimatch` versions meet the patched minimums, and installs that exact generated dependency graph with `npm ci --no-audit --no-fund`.

CI then runs `npm audit --audit-level=moderate --json` and retains the complete JSON report as a workflow artifact. The moderate threshold makes moderate-and-higher findings fail the audit command; a separate enforcement step also checks the report's total vulnerability count and fails if **any** vulnerability is reported, including low-severity findings. The required policy is therefore zero reported vulnerabilities across all severities, not merely zero high/critical findings.

The audit report is generated before the backend tests, frontend production build, and customer/provider/admin Playwright journeys. The workflow also uploads the generated lockfile for review. On same-repository pull requests, it commits the lockfile validated by that successful CI run back to the pull-request branch; on `main`, the generated lockfile is retained as an artifact for inspection and is not automatically committed.

The root manifest currently pins the overrides to `glob@14.0.9` and `minimatch@11.0.21`. CI additionally checks minimum patched-version floors (`glob@14.0.6` and `minimatch@11.0.8`); the live npm audit remains the final check for newly published advisories and other vulnerable packages.

## Triage and remediation

1. Read the complete npm audit JSON report and identify every affected direct or transitive package and dependency path, including low-severity findings.
2. Prefer a compatible patched upstream release and update the owning workspace manifest; avoid blindly applying force upgrades that can introduce breaking changes.
3. Run `npm install` to update the root lockfile, then verify a clean install with `npm ci`.
4. Run `npm audit --audit-level=moderate --json` and review the complete report. The repository CI gate requires the total vulnerability count to be zero.
5. Run backend Jest with coverage, the Next.js production build, and the customer/provider/admin Playwright journeys.
6. If no safe patched version exists, document the exact dependency path, exposure, affected feature, compensating controls, owner, and a time-bounded remediation plan. Do not suppress the advisory or weaken the zero-vulnerability gate silently.
7. Review the dependency and lockfile diff and ensure no secrets or generated local artifacts are committed.

## Limitations

- A lockfile makes dependency resolution reproducible; it does not make dependencies inherently safe or guarantee byte-for-byte identical builds across operating systems and runtime environments.
- `npm audit` is advisory-database based and does not replace CodeQL, secret scanning, malware review, license review, provenance verification, or manual security assessment.
- A passing audit means no vulnerability was reported for that resolved dependency tree by the npm advisory database at that time; it is not a guarantee that dependencies are vulnerability-free.
- Major dependency upgrades must be reviewed for breaking changes and validated by the full application test/build suite before merge.
