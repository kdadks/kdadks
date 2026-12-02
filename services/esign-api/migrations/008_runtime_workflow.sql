CREATE TABLE IF NOT EXISTS esign.tenant_registry (
  tenant_id UUID PRIMARY KEY,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO esign.tenant_registry (tenant_id)
SELECT DISTINCT tenant_id FROM esign.documents
ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS esign.provider_reference_map (
  provider TEXT NOT NULL,
  provider_reference TEXT NOT NULL,
  tenant_id UUID NOT NULL,
  request_id UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (provider, provider_reference)
);

INSERT INTO esign.provider_reference_map
  (provider, provider_reference, tenant_id, request_id)
SELECT provider, provider_reference, tenant_id, id
  FROM esign.signing_requests
 WHERE provider IS NOT NULL AND provider_reference IS NOT NULL
ON CONFLICT (provider, provider_reference) DO NOTHING;

CREATE OR REPLACE FUNCTION esign.tenant_for_provider_reference(ref TEXT)
RETURNS UUID
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, esign
AS $$
  SELECT tenant_id
    FROM provider_reference_map
   WHERE provider = 'DOCUSEAL' AND provider_reference = ref
$$;

REVOKE ALL ON FUNCTION esign.tenant_for_provider_reference(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION esign.tenant_for_provider_reference(TEXT) TO esign_app;
GRANT SELECT, INSERT ON esign.tenant_registry, esign.provider_reference_map TO esign_app;

DO $$
BEGIN
  REVOKE ALL ON SCHEMA esign FROM PUBLIC;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON SCHEMA esign FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON SCHEMA esign FROM authenticated;
  END IF;
END
$$;

ALTER TABLE esign.signing_requests
  ADD COLUMN IF NOT EXISTS signature_level TEXT NOT NULL DEFAULT 'SES',
  ADD COLUMN IF NOT EXISTS mode TEXT NOT NULL DEFAULT 'SIGN',
  ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS cancel_reason TEXT,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS idempotency_key TEXT;

ALTER TABLE esign.signing_requests
  DROP CONSTRAINT IF EXISTS signing_requests_signature_level_check,
  ADD CONSTRAINT signing_requests_signature_level_check
    CHECK (signature_level = 'SES'),
  DROP CONSTRAINT IF EXISTS signing_requests_mode_check,
  ADD CONSTRAINT signing_requests_mode_check
    CHECK (mode IN ('SIGN', 'ACKNOWLEDGE'));
CREATE UNIQUE INDEX IF NOT EXISTS idx_esign_signing_requests_idempotency
  ON esign.signing_requests (tenant_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

ALTER TABLE esign.signers
  ADD COLUMN IF NOT EXISTS signer_type TEXT NOT NULL DEFAULT 'EXTERNAL',
  ADD COLUMN IF NOT EXISTS user_id UUID,
  ADD COLUMN IF NOT EXISTS provider_submitter_id TEXT,
  ADD COLUMN IF NOT EXISTS signed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

ALTER TABLE esign.signers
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

ALTER TABLE esign.documents
  ADD COLUMN IF NOT EXISTS document_type TEXT NOT NULL DEFAULT 'GENERIC',
  ADD COLUMN IF NOT EXISTS source_type TEXT,
  ADD COLUMN IF NOT EXISTS source_id UUID,
  ADD COLUMN IF NOT EXISTS source_version INTEGER,
  ADD COLUMN IF NOT EXISTS retention_until DATE,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

ALTER TABLE esign.documents
  ALTER COLUMN source_type DROP NOT NULL;
UPDATE esign.documents SET source_type = NULL WHERE source_id IS NULL;
UPDATE esign.documents SET source_type = 'UNKNOWN'
  WHERE source_id IS NOT NULL AND source_type IS NULL;

ALTER TABLE esign.documents
  DROP CONSTRAINT IF EXISTS documents_source_pair,
  ADD CONSTRAINT documents_source_pair
    CHECK ((source_type IS NULL) = (source_id IS NULL)),
  DROP CONSTRAINT IF EXISTS documents_sha_format,
  ADD CONSTRAINT documents_sha_format
    CHECK (original_sha256 ~ '^[0-9a-f]{64}$'),
  DROP CONSTRAINT IF EXISTS documents_completed_needs_signed,
  ADD CONSTRAINT documents_completed_needs_signed
    CHECK (status <> 'COMPLETED'
      OR (signed_storage_key IS NOT NULL AND signed_sha256 IS NOT NULL)),
  DROP CONSTRAINT IF EXISTS documents_signed_sha_format,
  ADD CONSTRAINT documents_signed_sha_format
    CHECK (signed_sha256 IS NULL OR signed_sha256 ~ '^[0-9a-f]{64}$');

DROP INDEX IF EXISTS esign.idx_esign_documents_active_source;
CREATE UNIQUE INDEX idx_esign_documents_active_source
  ON esign.documents
    (tenant_id, source_type, source_id)
  WHERE source_id IS NOT NULL
    AND status IN ('DRAFT', 'SUBMITTING', 'UNKNOWN', 'SENT', 'IN_PROGRESS');

DROP INDEX IF EXISTS esign.idx_esign_documents_active_external_reference;
CREATE UNIQUE INDEX idx_esign_documents_active_external_reference
  ON esign.documents (tenant_id, external_reference)
  WHERE external_reference IS NOT NULL
    AND status IN ('DRAFT', 'SUBMITTING', 'UNKNOWN', 'SENT', 'IN_PROGRESS');

ALTER TABLE esign.signature_evidence
  ALTER COLUMN signer_id DROP NOT NULL;

ALTER TABLE esign.audit_logs
  ADD COLUMN IF NOT EXISTS dedupe_key TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_esign_audit_dedupe
  ON esign.audit_logs (tenant_id, dedupe_key)
  WHERE dedupe_key IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_esign_audit_chain
  ON esign.audit_logs (tenant_id, document_id, previous_hash);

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

ALTER TABLE esign.provider_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE esign.provider_events FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON esign.provider_events;
CREATE POLICY tenant_isolation ON esign.provider_events
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

ALTER TABLE esign.outbox
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'PENDING',
  ADD COLUMN IF NOT EXISTS attempts INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS last_error TEXT,
  ADD COLUMN IF NOT EXISTS processed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS delivered_at TIMESTAMPTZ;

UPDATE esign.outbox SET status = 'COMPLETED'
  WHERE delivered_at IS NOT NULL;
ALTER TABLE esign.outbox
  DROP CONSTRAINT IF EXISTS outbox_status_check,
  ADD CONSTRAINT outbox_status_check
    CHECK (status IN ('PENDING', 'PROCESSING', 'COMPLETED', 'FAILED'));
DROP INDEX IF EXISTS esign.idx_esign_outbox_pending;
CREATE INDEX IF NOT EXISTS idx_esign_outbox_pending
  ON esign.outbox (tenant_id, status, next_attempt_at, id)
  WHERE status IN ('PENDING', 'FAILED');

CREATE INDEX IF NOT EXISTS idx_esign_requests_expiry
  ON esign.signing_requests (tenant_id, expires_at)
  WHERE status IN ('SENT', 'IN_PROGRESS');

ALTER TABLE esign.outbox ENABLE ROW LEVEL SECURITY;
ALTER TABLE esign.outbox FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON esign.outbox;
CREATE POLICY tenant_isolation ON esign.outbox
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

GRANT USAGE ON SCHEMA esign TO esign_app;
GRANT SELECT, INSERT, UPDATE ON ALL TABLES IN SCHEMA esign TO esign_app;
REVOKE UPDATE, DELETE, TRUNCATE ON esign.audit_logs FROM esign_app;
GRANT SELECT, INSERT ON esign.provider_reference_map, esign.tenant_registry TO esign_app;
REVOKE ALL ON ALL TABLES IN SCHEMA esign FROM PUBLIC;
REVOKE ALL ON esign.provider_reference_map FROM PUBLIC;
REVOKE ALL ON esign.tenant_registry FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON ALL TABLES IN SCHEMA esign FROM anon;
    REVOKE ALL ON esign.provider_reference_map, esign.tenant_registry FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON ALL TABLES IN SCHEMA esign FROM authenticated;
    REVOKE ALL ON esign.provider_reference_map, esign.tenant_registry FROM authenticated;
  END IF;
END
$$;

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

