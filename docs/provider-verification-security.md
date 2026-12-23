# Provider Verification Document Security

## Delivery status
This PR adds the first secure-storage API foundation: S3-compatible SigV4 presigning, provider-scoped upload intents, bounded metadata, idempotency keys, ownership checks, and upload completion checks. It does **not** implement malware scanning, admin document viewing, or retention deletion. Objects remain in the private `quarantine/` prefix with status `uploaded_pending_scan`; they are not verified evidence.

Do not enable production document collection until malware scanning, audited admin access, and retention/deletion are deployed and tested.

## Storage requirements
- Dedicated private bucket with Block Public Access enabled.
- Server-side encryption (SSE-S3 or SSE-KMS); consider versioning for retention needs.
- Least-privilege API IAM permissions restricted to the quarantine prefix.
- No public ACLs; use bucket-owner-enforced object ownership.
- CORS only for the deployed client origin, PUT, and Content-Type.
- Lifecycle cleanup for abandoned quarantine objects, respecting review SLAs and legal holds.
- Never log presigned URLs, object keys, credentials, or document contents.

## Environment
Set server-only secrets: `PROVIDER_DOCUMENT_S3_BUCKET`, `PROVIDER_DOCUMENT_S3_REGION`, `PROVIDER_DOCUMENT_S3_ACCESS_KEY_ID`, `PROVIDER_DOCUMENT_S3_SECRET_ACCESS_KEY`. Optional: `PROVIDER_DOCUMENT_S3_SESSION_TOKEN`, `PROVIDER_DOCUMENT_S3_ENDPOINT`.

Upload URLs expire after five minutes and bind the Content-Type header. The browser must submit the returned form fields together with the file using multipart/form-data; do not alter the signed fields.

## API
- `POST /api/v1/provider-verification/documents/upload-intents`
- `POST /api/v1/provider-verification/documents/:id/complete`
- `GET /api/v1/provider-verification/documents`

The API creates opaque keys; clients cannot choose keys or buckets. Limits: 10 MB, PDF/JPEG/PNG, five active documents per verification. Completion performs a private-storage HEAD and compares size and Content-Type. This does not replace magic-byte validation or malware scanning.

## Required next milestone
1. Durable scan queue and isolated ClamAV/managed scanner worker.
2. Magic-byte validation and MIME spoofing rejection.
3. Fail closed and keep scanner outages quarantined.
4. Promote clean objects into a separate private verified prefix.
5. Audited admin-only short-lived downloads for clean objects.
6. Retention, legal hold, deletion, and storage/database reconciliation.
7. End-to-end tests for signature validity, malware, scanner outage, IDOR, and expired URLs.
