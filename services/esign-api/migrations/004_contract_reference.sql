ALTER TABLE esign.documents
  ADD COLUMN IF NOT EXISTS external_reference UUID;

CREATE UNIQUE INDEX IF NOT EXISTS idx_esign_documents_tenant_external_reference
  ON esign.documents (tenant_id, external_reference)
  WHERE external_reference IS NOT NULL;
