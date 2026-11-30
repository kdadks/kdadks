ALTER TABLE esign.signing_requests
  DROP CONSTRAINT IF EXISTS signing_requests_status_check,
  ADD CONSTRAINT signing_requests_status_check
    CHECK (status IN (
      'DRAFT', 'SUBMITTING', 'UNKNOWN', 'SENT', 'IN_PROGRESS',
      'COMPLETED', 'DECLINED', 'EXPIRED', 'CANCELLED'
    ));

CREATE UNIQUE INDEX IF NOT EXISTS idx_esign_docuseal_submission_reference
  ON esign.signing_requests (provider_reference)
  WHERE provider = 'DOCUSEAL' AND provider_reference IS NOT NULL;
