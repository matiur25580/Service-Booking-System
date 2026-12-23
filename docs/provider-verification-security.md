# Provider Verification Document Security

## Delivery status

This change introduces the first secure-storage API foundation: private S3-compatible storage signing, provider-scoped upload intents, bounded file metadata, idempotency keys, ownership checks, and upload completion checks. It does **not** implement malware scanning, admin document viewing, or retention deletion. Uploaded objects remain under the private `quarantine/` prefix with database state `uploaded_pending_scan`; they must never be treated as verified evidence.

Do not enable production document collection until the malware-scanning worker and admin access audit flow have been deployed and tested.

## Storage requirements

- Use a dedicated private bucket with Block Public Access enabled.
- Enable server-side encryption (SSE-S3 or SSE-KMS) and bucket versioning where retention requirements need it.
- Grant the API only the minimum object permissions needed for the quarantine prefix.
- Do not grant public ACLs; disable ACLs with bucket-owner-enforced object ownership.
- Configure bucket CORS to allow only the deployed client origin, PUT, and the Content-Type request header. Expose only headers required by the client.
- Configure lifecycle cleanup for abandoned `quarantine/` objects. Lifecycle expiry must be longer than the maximum upload/scan/review SLA and must not silently remove records under legal hold.
- Never log presigned URLs, object keys, credentials, or document content.

## Environment

Set these server-only values in the deployment secret manager:

- `PROVIDER_DOCUMENT_S3_BUCKET`
- `PROVIDER_DOCUMENT_S3_REGION`
- `PROVIDER_DOCUMENT_S3_ACCESS_KEY_ID`
- `PROVIDER_DOCUMENT_S3_SECRET_ACCESS_KEY`
- Optional: `PROVIDER_DOCUMENT_S3_SESSION_TOKEN`
- Optional: `PROVIDER_DOCUMENT_S3_ENDPOINT` for an S3-compatible service.

The signing implementation uses short-lived SigV4 presigned URLs. Upload URLs expire after five minutes. The client must send the exact signed Content-Type header.

## API

- `POST /api/v1/provider-verification/documents/upload-intents`
- `POST /api/v1/provider-verification/documents/:id/complete`
- `GET /api/v1/provider-verification/documents`

The provider must own the pending verification and the document. The API creates object keys; clients cannot choose keys or bucket names. Each upload is limited to 10 MB, PDF/JPEG/PNG, and five active documents per verification. Idempotency keys are unique per provider.

Completion performs a private-storage HEAD request and compares object size and Content-Type with the authorized metadata. This is not a substitute for magic-byte inspection or malware scanning: both remain mandatory before any administrator can view or approve a document.

## Next required security milestone

1. Add a durable scan queue and isolated scanner worker (ClamAV or a managed malware scanning service).
2. Verify file signatures/magic bytes and reject MIME spoofing.
3. Keep scanner failures quarantined; never fail open.
4. Promote clean objects from quarantine to a separate private verified prefix.
5. Add audited, admin-only, short-lived download access for clean objects.
6. Add retention, legal-hold, and deletion workflows with object/database reconciliation.
7. Add end-to-end tests for storage signature correctness, malicious fixtures, scanner outage, cross-provider IDOR, and expired URLs.
