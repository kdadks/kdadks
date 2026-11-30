CREATE SCHEMA IF NOT EXISTS esign;

CREATE TABLE IF NOT EXISTS esign.documents (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL,
  title TEXT NOT NULL CHECK (char_length(title) BETWEEN 1 AND 250),
  original_storage_key TEXT NOT NULL,
  original_sha256 CHAR(64) NOT NULL,
  signed_storage_key TEXT,
  signed_sha256 CHAR(64),
  mime_type TEXT NOT NULL DEFAULT 'application/pdf'
    CHECK (mime_type = 'application/pdf'),
  status TEXT NOT NULL DEFAULT 'DRAFT'
    CHECK (status IN (
      'DRAFT', 'SENT', 'IN_PROGRESS', 'COMPLETED',
      'DECLINED', 'EXPIRED', 'CANCELLED'
    )),
  created_by UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ,
  UNIQUE (tenant_id, id)
);

CREATE TABLE IF NOT EXISTS esign.signing_requests (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL,
  document_id UUID NOT NULL,
  signature_level TEXT NOT NULL CHECK (signature_level IN ('SES', 'AES')),
  signing_order TEXT NOT NULL DEFAULT 'SEQUENTIAL'
    CHECK (signing_order IN ('SEQUENTIAL', 'PARALLEL')),
  provider TEXT,
  provider_reference TEXT,
  status TEXT NOT NULL DEFAULT 'DRAFT'
    CHECK (status IN (
      'DRAFT', 'SENT', 'IN_PROGRESS', 'COMPLETED',
      'DECLINED', 'EXPIRED', 'CANCELLED'
    )),
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, id),
  FOREIGN KEY (tenant_id, document_id)
    REFERENCES esign.documents (tenant_id, id)
);

CREATE TABLE IF NOT EXISTS esign.signers (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL,
  request_id UUID NOT NULL,
  name TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 200),
  email TEXT NOT NULL CHECK (char_length(email) <= 320),
  role TEXT NOT NULL DEFAULT 'SIGNER',
  signing_order INTEGER NOT NULL DEFAULT 1 CHECK (signing_order > 0),
  identity_status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK (identity_status IN ('PENDING', 'VERIFIED', 'FAILED')),
  signing_status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK (signing_status IN ('PENDING', 'SIGNED', 'DECLINED')),
  identity_provider_reference TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, id),
  FOREIGN KEY (tenant_id, request_id)
    REFERENCES esign.signing_requests (tenant_id, id)
);

CREATE TABLE IF NOT EXISTS esign.signature_evidence (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL,
  request_id UUID NOT NULL,
  signer_id UUID NOT NULL,
  evidence_type TEXT NOT NULL,
  storage_key TEXT,
  evidence_hash CHAR(64),
  certificate_fingerprint TEXT,
  validation_status TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (tenant_id, request_id)
    REFERENCES esign.signing_requests (tenant_id, id),
  FOREIGN KEY (tenant_id, signer_id)
    REFERENCES esign.signers (tenant_id, id)
);

CREATE TABLE IF NOT EXISTS esign.audit_logs (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id UUID NOT NULL,
  document_id UUID NOT NULL,
  request_id UUID,
  signer_id UUID,
  event_type TEXT NOT NULL,
  event_data JSONB NOT NULL DEFAULT '{}',
  previous_hash CHAR(64),
  event_hash CHAR(64) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (tenant_id, document_id)
    REFERENCES esign.documents (tenant_id, id),
  FOREIGN KEY (tenant_id, request_id)
    REFERENCES esign.signing_requests (tenant_id, id),
  FOREIGN KEY (tenant_id, signer_id)
    REFERENCES esign.signers (tenant_id, id)
);

CREATE INDEX IF NOT EXISTS idx_esign_documents_tenant
  ON esign.documents (tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_esign_requests_document
  ON esign.signing_requests (tenant_id, document_id);
CREATE INDEX IF NOT EXISTS idx_esign_signers_request
  ON esign.signers (tenant_id, request_id);
CREATE INDEX IF NOT EXISTS idx_esign_audit_document
  ON esign.audit_logs (tenant_id, document_id, created_at, id);

CREATE OR REPLACE FUNCTION esign.prevent_audit_log_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'eSign audit log rows are immutable';
END
$$;

DROP TRIGGER IF EXISTS audit_logs_immutable ON esign.audit_logs;
CREATE TRIGGER audit_logs_immutable
  BEFORE UPDATE OR DELETE ON esign.audit_logs
  FOR EACH ROW EXECUTE FUNCTION esign.prevent_audit_log_mutation();

DO $$
DECLARE
  table_name TEXT;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'documents', 'signing_requests', 'signers',
    'signature_evidence', 'audit_logs'
  ]
  LOOP
    EXECUTE format('ALTER TABLE esign.%I ENABLE ROW LEVEL SECURITY', table_name);
    EXECUTE format('ALTER TABLE esign.%I FORCE ROW LEVEL SECURITY', table_name);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON esign.%I', table_name);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON esign.%I USING ' ||
      '(tenant_id = NULLIF(current_setting(''app.tenant_id'', true), '''')::uuid) ' ||
      'WITH CHECK (tenant_id = NULLIF(current_setting(''app.tenant_id'', true), '''')::uuid)',
      table_name
    );
  END LOOP;
END
$$;
