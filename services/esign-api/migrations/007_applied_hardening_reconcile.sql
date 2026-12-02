BEGIN;

ALTER TABLE esign.signing_requests
  ADD COLUMN IF NOT EXISTS signature_level TEXT;

UPDATE esign.signing_requests
  SET signature_level = 'SES'
  WHERE signature_level IS NULL;

ALTER TABLE esign.signing_requests
  ALTER COLUMN signature_level SET DEFAULT 'SES',
  ALTER COLUMN signature_level SET NOT NULL,
  ADD COLUMN IF NOT EXISTS mode TEXT NOT NULL DEFAULT 'SIGN',
  ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS cancel_reason TEXT,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

ALTER TABLE esign.signing_requests
  DROP CONSTRAINT IF EXISTS signing_requests_signature_level_check;
ALTER TABLE esign.signing_requests
  ADD CONSTRAINT signing_requests_signature_level_check
    CHECK (signature_level = 'SES');

ALTER TABLE esign.signing_requests
  DROP CONSTRAINT IF EXISTS signing_requests_mode_check;
ALTER TABLE esign.signing_requests
  ADD CONSTRAINT signing_requests_mode_check
    CHECK (mode IN ('SIGN', 'ACKNOWLEDGE'));

ALTER TABLE esign.signing_requests
  ALTER COLUMN provider SET DEFAULT 'DOCUSEAL';

ALTER TABLE esign.signers
  ADD COLUMN IF NOT EXISTS signer_type TEXT,
  ADD COLUMN IF NOT EXISTS user_id UUID,
  ADD COLUMN IF NOT EXISTS provider_submitter_id TEXT,
  ADD COLUMN IF NOT EXISTS signed_at TIMESTAMPTZ;

UPDATE esign.signers
  SET signer_type = 'EXTERNAL'
  WHERE signer_type IS NULL;

ALTER TABLE esign.signers
  ALTER COLUMN signer_type SET DEFAULT 'EXTERNAL',
  ALTER COLUMN signer_type SET NOT NULL,
  DROP CONSTRAINT IF EXISTS signers_signer_type_check,
  ADD CONSTRAINT signers_signer_type_check
    CHECK (signer_type IN ('INTERNAL', 'EXTERNAL')),
  DROP CONSTRAINT IF EXISTS signers_signing_status_check,
  ADD CONSTRAINT signers_signing_status_check
    CHECK (signing_status IN ('PENDING', 'OPENED', 'SIGNED', 'DECLINED'));

CREATE UNIQUE INDEX IF NOT EXISTS idx_esign_signers_unique_role
  ON esign.signers (tenant_id, request_id, lower(email), role);

CREATE UNIQUE INDEX IF NOT EXISTS idx_esign_signers_provider
  ON esign.signers (tenant_id, provider_submitter_id)
  WHERE provider_submitter_id IS NOT NULL;

ALTER TABLE esign.signature_evidence
  ALTER COLUMN signer_id DROP NOT NULL;

ALTER TABLE esign.documents
  ADD COLUMN IF NOT EXISTS document_type TEXT NOT NULL DEFAULT 'GENERIC',
  ADD COLUMN IF NOT EXISTS source_type TEXT,
  ADD COLUMN IF NOT EXISTS source_id UUID,
  ADD COLUMN IF NOT EXISTS source_version INTEGER,
  ADD COLUMN IF NOT EXISTS retention_until DATE,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

ALTER TABLE esign.documents
  DROP CONSTRAINT IF EXISTS documents_source_pair;
ALTER TABLE esign.documents
  ADD CONSTRAINT documents_source_pair
    CHECK ((source_type IS NULL) = (source_id IS NULL));

ALTER TABLE esign.documents
  DROP CONSTRAINT IF EXISTS documents_sha_format;
ALTER TABLE esign.documents
  ADD CONSTRAINT documents_sha_format
    CHECK (original_sha256 ~ '^[0-9a-f]{64}$');

ALTER TABLE esign.documents
  DROP CONSTRAINT IF EXISTS documents_completed_needs_signed;
ALTER TABLE esign.documents
  ADD CONSTRAINT documents_completed_needs_signed
    CHECK (status <> 'COMPLETED'
      OR (signed_storage_key IS NOT NULL
        AND signed_sha256 IS NOT NULL));

DROP INDEX IF EXISTS esign.idx_esign_documents_tenant_external_reference;

CREATE UNIQUE INDEX IF NOT EXISTS idx_esign_documents_active_source
  ON esign.documents (tenant_id, source_type, source_id)
  WHERE source_id IS NOT NULL
    AND status IN ('DRAFT', 'SENT', 'IN_PROGRESS');

ALTER TABLE esign.audit_logs
  ADD COLUMN IF NOT EXISTS dedupe_key TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_esign_audit_dedupe
  ON esign.audit_logs (tenant_id, dedupe_key)
  WHERE dedupe_key IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_esign_audit_chain
  ON esign.audit_logs (tenant_id, document_id, previous_hash);

CREATE OR REPLACE FUNCTION esign.guard_status()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD.status IN ('COMPLETED', 'DECLINED', 'EXPIRED', 'CANCELLED')
     AND NEW.status IS DISTINCT FROM OLD.status THEN
    RAISE EXCEPTION 'esign: % is terminal, cannot move to %',
      OLD.status, NEW.status;
  END IF;
  NEW.updated_at := NOW();
  RETURN NEW;
END
$$;

DROP TRIGGER IF EXISTS documents_guard ON esign.documents;
CREATE TRIGGER documents_guard
  BEFORE UPDATE ON esign.documents
  FOR EACH ROW EXECUTE FUNCTION esign.guard_status();

DROP TRIGGER IF EXISTS requests_guard ON esign.signing_requests;
CREATE TRIGGER requests_guard
  BEFORE UPDATE ON esign.signing_requests
  FOR EACH ROW EXECUTE FUNCTION esign.guard_status();

CREATE TABLE IF NOT EXISTS esign.provider_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL,
  provider TEXT NOT NULL,
  provider_event_id TEXT NOT NULL,
  event_type TEXT,
  payload JSONB NOT NULL DEFAULT '{}',
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  processed_at TIMESTAMPTZ,
  UNIQUE (tenant_id, provider, provider_event_id)
);

CREATE INDEX IF NOT EXISTS idx_esign_requests_expiry
  ON esign.signing_requests (tenant_id, expires_at)
  WHERE status IN ('SENT', 'IN_PROGRESS');

COMMIT;
