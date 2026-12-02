import { createHash } from 'node:crypto';

function stableValue(value) {
  if (Array.isArray(value)) {
    return value.map(stableValue);
  }
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.keys(value).sort().map((key) => [key, stableValue(value[key])])
    );
  }
  return value;
}

export function createAuditHash(previousHash, event) {
  const canonicalEvent = JSON.stringify(stableValue(event));
  return createHash('sha256')
    .update(`${previousHash ?? ''}\n${canonicalEvent}`)
    .digest('hex');
}

export async function appendAudit(client, {
  tenantId,
  documentId,
  requestId = null,
  signerId = null,
  eventType,
  eventData = {},
  dedupeKey = null
}) {
  await client.query(
    `SELECT id
       FROM esign.documents
      WHERE tenant_id = $1 AND id = $2
      FOR UPDATE`,
    [tenantId, documentId]
  );
  const previous = await client.query(
    `SELECT event_hash
       FROM esign.audit_logs
      WHERE tenant_id = $1 AND document_id = $2
      ORDER BY id DESC
      LIMIT 1`,
    [tenantId, documentId]
  );
  const previousHash = previous.rows[0]?.event_hash
    ?? '0'.repeat(64);
  const createdAt = new Date().toISOString();
  const event = {
    tenantId,
    documentId,
    requestId,
    signerId,
    eventType,
    eventData,
    createdAt
  };
  const eventHash = createAuditHash(previousHash, event);

  await client.query(
    `INSERT INTO esign.audit_logs
      (tenant_id, document_id, request_id, signer_id, event_type,
       event_data, dedupe_key, previous_hash, event_hash, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
    [
      tenantId,
      documentId,
      requestId,
      signerId,
      eventType,
      JSON.stringify(eventData),
      dedupeKey,
      previousHash,
      eventHash,
      createdAt
    ]
  );
}
