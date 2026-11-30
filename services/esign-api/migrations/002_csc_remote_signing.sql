ALTER TABLE esign.signers
  ADD COLUMN IF NOT EXISTS provider_credential_id TEXT,
  ADD COLUMN IF NOT EXISTS certificate_fingerprint CHAR(64),
  ADD COLUMN IF NOT EXISTS consent_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS consent_document_sha256 CHAR(64),
  ADD COLUMN IF NOT EXISTS signing_attempt_id UUID;

ALTER TABLE esign.signers
  DROP CONSTRAINT IF EXISTS signers_identity_status_check,
  ADD CONSTRAINT signers_identity_status_check
    CHECK (identity_status IN ('PENDING', 'CREDENTIAL_CHECKED', 'VERIFIED', 'FAILED'));

ALTER TABLE esign.signers
  DROP CONSTRAINT IF EXISTS signers_signing_status_check,
  ADD CONSTRAINT signers_signing_status_check
    CHECK (signing_status IN ('PENDING', 'SIGNING', 'SIGNED', 'FAILED', 'DECLINED'));

CREATE TABLE IF NOT EXISTS esign.signing_attempts (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL,
  request_id UUID NOT NULL,
  signer_id UUID NOT NULL,
  input_document_sha256 CHAR(64) NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('STARTED', 'COMPLETED', 'FAILED', 'UNKNOWN')),
  stage TEXT NOT NULL,
  error_code TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ,
  FOREIGN KEY (tenant_id, request_id)
    REFERENCES esign.signing_requests (tenant_id, id),
  FOREIGN KEY (tenant_id, signer_id)
    REFERENCES esign.signers (tenant_id, id)
);

CREATE INDEX IF NOT EXISTS idx_esign_signing_attempts_signer
  ON esign.signing_attempts (tenant_id, signer_id, created_at DESC);

ALTER TABLE esign.signing_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE esign.signing_attempts FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON esign.signing_attempts;
CREATE POLICY tenant_isolation ON esign.signing_attempts
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
