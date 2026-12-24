# Provider Verification Evidence Security

## Scope and delivery boundary

Provider verification metadata and administrator decisions already exist. This phase adds private identity/business evidence handling. Document uploads remain disabled until both private S3-compatible object storage and a reachable ClamAV daemon are configured. The API must fail closed when either dependency is unavailable.

## Security requirements

- Accept only PDF, JPEG, and PNG files; maximum size is 8 MiB per file.
- Validate the file signature server-side. The browser-provided MIME type and filename are untrusted.
- Scan the complete in-memory upload with ClamAV before writing it to object storage.
- Store objects in a private bucket with public access blocked and server-side encryption enabled.
- Never return storage keys or permanent object URLs from API responses.
- Authorize document reads through the API; issue 60-second signed URLs only after admin authentication and audit logging.
- Limit a provider to five evidence documents per verification submission.
- Keep provider ownership and verification ownership on every query.
- Do not approve a verification unless at least one associated document has a clean scan result.
- Do not log document bytes, signed URLs, credentials, or sensitive document contents.

## Required environment

Set these values in the server environment only:

- `PROVIDER_DOCUMENT_S3_BUCKET`
- `PROVIDER_DOCUMENT_S3_REGION`
- `PROVIDER_DOCUMENT_S3_ACCESS_KEY_ID`
- `PROVIDER_DOCUMENT_S3_SECRET_ACCESS_KEY`
- Optional: `PROVIDER_DOCUMENT_S3_ENDPOINT` for S3-compatible providers such as private R2/MinIO endpoints.
- Optional: `PROVIDER_DOCUMENT_S3_FORCE_PATH_STYLE=true` for compatible local storage.
- `CLAMAV_HOST`
- Optional: `CLAMAV_PORT=3310`

Use a dedicated bucket with public access blocked, least-privilege credentials scoped to the document prefix, encryption at rest, and lifecycle/backup controls. Do not expose these variables to Next.js or commit their values.

## Upload and review lifecycle

1. Provider submits business/credential metadata.
2. Provider uploads a supported evidence document to the authenticated provider endpoint.
3. API checks size and file signature, scans with ClamAV, then writes to private object storage.
4. API persists metadata and associates it with the provider's pending verification.
5. Admin queue shows safe document metadata, never object keys.
6. An authorized admin requests a document preview; the API writes an access audit event and returns a 60-second signed URL.
7. Admin can approve only after at least one clean document is attached. Existing credential-expiry and transactional review checks still apply.

## Retention and deletion

Evidence contains sensitive personal/business information. Define a jurisdiction-appropriate retention schedule before production use. Deletion must remove the object from private storage and retain only a minimal non-sensitive audit tombstone where legally required. Do not add a MongoDB TTL index that deletes metadata without deleting the corresponding object.

## Operational acceptance gates

- Private bucket policy and public-access block verified.
- ClamAV daemon is reachable from the API runtime; unavailable scanner blocks uploads.
- S3 credentials are least-privilege and server-only.
- API integration tests prove role isolation, ownership checks, MIME/signature mismatch rejection, size limits, scan failure behavior, document-count limits, audited admin access, and approval gating.
- Staging test verifies signed URL expiry and that direct public object access is denied.
