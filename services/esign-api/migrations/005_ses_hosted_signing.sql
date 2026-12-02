ALTER TABLE esign.signing_requests
  DROP COLUMN IF EXISTS signature_level;

ALTER TABLE esign.signers
  DROP COLUMN IF EXISTS identity_status,
  DROP COLUMN IF EXISTS identity_provider_reference,
  DROP COLUMN IF EXISTS provider_credential_id,
  DROP COLUMN IF EXISTS certificate_fingerprint,
  DROP COLUMN IF EXISTS consent_at,
  DROP COLUMN IF EXISTS consent_document_sha256,
  DROP COLUMN IF EXISTS signing_attempt_id;

ALTER TABLE esign.signature_evidence
  DROP COLUMN IF EXISTS certificate_fingerprint;

DROP TABLE IF EXISTS esign.signing_attempts;
