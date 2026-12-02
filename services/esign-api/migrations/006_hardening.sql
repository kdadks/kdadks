ALTER TABLE esign.documents
  ADD COLUMN IF NOT EXISTS source_type TEXT NOT NULL DEFAULT 'UNKNOWN',
  ADD COLUMN IF NOT EXISTS source_id UUID,
  ADD COLUMN IF NOT EXISTS source_version INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS document_type TEXT NOT NULL DEFAULT 'GENERAL',
  ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS cancel_reason TEXT,
  ADD COLUMN IF NOT EXISTS declined_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS retention_until TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

DROP INDEX IF EXISTS esign.idx_esign_documents_tenant_external_reference;
CREATE UNIQUE INDEX IF NOT EXISTS idx_esign_documents_active_external_reference
  ON esign.documents (tenant_id, external_reference)
  WHERE external_reference IS NOT NULL
    AND status IN ('DRAFT', 'SUBMITTING', 'UNKNOWN', 'SENT', 'IN_PROGRESS');

CREATE UNIQUE INDEX IF NOT EXISTS idx_esign_documents_active_source
  ON esign.documents (
    tenant_id, source_type, source_id, source_version, document_type
  )
  WHERE source_id IS NOT NULL
    AND status IN ('DRAFT', 'SUBMITTING', 'UNKNOWN', 'SENT', 'IN_PROGRESS');

ALTER TABLE esign.documents
  ADD CONSTRAINT documents_original_sha256_format
  CHECK (original_sha256 ~ '^[0-9a-f]{64}$');

ALTER TABLE esign.signing_requests
  ADD COLUMN IF NOT EXISTS idempotency_key TEXT,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

CREATE UNIQUE INDEX IF NOT EXISTS idx_esign_signing_requests_provider_reference
  ON esign.signing_requests (provider, provider_reference)
  WHERE provider IS NOT NULL AND provider_reference IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_esign_signing_requests_idempotency
  ON esign.signing_requests (tenant_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_esign_documents_expires
  ON esign.signing_requests (tenant_id, expires_at)
  WHERE expires_at IS NOT NULL;

ALTER TABLE esign.signers
  ADD COLUMN IF NOT EXISTS signer_type TEXT NOT NULL DEFAULT 'EXTERNAL'
    CHECK (signer_type IN ('INTERNAL', 'EXTERNAL')),
  ADD COLUMN IF NOT EXISTS user_id UUID,
  ADD COLUMN IF NOT EXISTS provider_submitter_id TEXT,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

CREATE UNIQUE INDEX IF NOT EXISTS idx_esign_signers_request_email_role
  ON esign.signers (request_id, lower(email), role);

ALTER TABLE esign.signature_evidence
  ALTER COLUMN signer_id DROP NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_esign_audit_document_previous_hash
  ON esign.audit_logs (tenant_id, document_id, previous_hash)
  WHERE previous_hash IS NOT NULL;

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

CREATE TABLE IF NOT EXISTS esign.outbox (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL,
  document_id UUID NOT NULL,
  event_type TEXT NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING', 'PROCESSING', 'COMPLETED', 'FAILED')),
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  processed_at TIMESTAMPTZ,
  FOREIGN KEY (tenant_id, document_id)
    REFERENCES esign.documents (tenant_id, id)
);

CREATE INDEX IF NOT EXISTS idx_esign_outbox_pending
  ON esign.outbox (tenant_id, status, next_attempt_at);

CREATE OR REPLACE FUNCTION esign.validate_document_status_transition()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD.status = NEW.status THEN
    RETURN NEW;
  END IF;
  IF OLD.status = 'COMPLETED'
     OR (OLD.status = 'CANCELLED' AND NEW.status <> 'CANCELLED')
     OR (OLD.status = 'DECLINED' AND NEW.status NOT IN ('DECLINED', 'CANCELLED'))
     OR (OLD.status = 'EXPIRED' AND NEW.status NOT IN ('EXPIRED', 'CANCELLED')) THEN
    RAISE EXCEPTION 'invalid eSign document status transition: % -> %',
      OLD.status, NEW.status;
  END IF;
  NEW.updated_at := NOW();
  RETURN NEW;
END
$$;

DROP TRIGGER IF EXISTS documents_status_transition ON esign.documents;
CREATE TRIGGER documents_status_transition
  BEFORE UPDATE OF status ON esign.documents
  FOR EACH ROW EXECUTE FUNCTION esign.validate_document_status_transition();

ALTER TABLE esign.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE esign.audit_logs FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON esign.audit_logs;
DROP POLICY IF EXISTS audit_select ON esign.audit_logs;
DROP POLICY IF EXISTS audit_insert ON esign.audit_logs;
CREATE POLICY audit_select ON esign.audit_logs FOR SELECT
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
CREATE POLICY audit_insert ON esign.audit_logs FOR INSERT
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

ALTER TABLE esign.provider_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE esign.provider_events FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON esign.provider_events;
CREATE POLICY tenant_isolation ON esign.provider_events
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

ALTER TABLE esign.outbox ENABLE ROW LEVEL SECURITY;
ALTER TABLE esign.outbox FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON esign.outbox;
CREATE POLICY tenant_isolation ON esign.outbox
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

DROP TRIGGER IF EXISTS audit_logs_immutable ON esign.audit_logs;
CREATE TRIGGER audit_logs_immutable
  BEFORE UPDATE OR DELETE ON esign.audit_logs
  FOR EACH ROW EXECUTE FUNCTION esign.prevent_audit_log_mutation();

DROP TRIGGER IF EXISTS audit_logs_immutable_truncate ON esign.audit_logs;
CREATE TRIGGER audit_logs_immutable_truncate
  BEFORE TRUNCATE ON esign.audit_logs
  FOR EACH STATEMENT EXECUTE FUNCTION esign.prevent_audit_log_mutation();
