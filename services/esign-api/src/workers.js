import { createHmac } from 'node:crypto';
import { refreshDocusealStatus } from './app.js';
import { appendAudit } from './audit.js';

const RECONCILE_INTERVAL_MS = 60_000;
const OUTBOX_INTERVAL_MS = 5_000;

async function inTenantTransaction(pool, tenantId, operation) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      `SELECT set_config('app.tenant_id', $1, true),
              set_config('app.actor_id', $1, true)`,
      [tenantId]
    );
    const result = await operation(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

async function findUnknownSubmission(docuseal, request, signers) {
  if (!signers.length) return null;
  const response = await docuseal.listSubmissions({ query: signers[0].email, limit: 100 });
  const signerIds = new Set(signers.map((signer) => signer.id));
  const candidates = Array.isArray(response?.data) ? response.data : [];
  const exact = candidates.filter((submission) => {
    const submitters = Array.isArray(submission.submitters) ? submission.submitters : [];
    return submitters.length === signerIds.size &&
      submitters.every((submitter) => signerIds.has(String(submitter.external_id))) &&
      submitters.every((submitter) =>
        signers.some((signer) =>
          signer.id === String(submitter.external_id) &&
          signer.email.toLowerCase() === String(submitter.email ?? '').toLowerCase()
        )
      );
  });
  const createdAfter = new Date(request.created_at).getTime();
  const fresh = exact.filter((submission) =>
    Number.isFinite(Date.parse(submission.created_at)) &&
    Date.parse(submission.created_at) >= createdAfter - 60_000
  );
  return fresh.length === 1 ? fresh[0] : null;
}

async function reconcileUnknown(pool, storage, config, docuseal, tenantId, request) {
  const identity = { tenantId, actorId: tenantId };
  const signerRows = await inTenantTransaction(pool, tenantId, async (client) => {
    const result = await client.query(
      `SELECT s.id, s.email
         FROM esign.signers s
        WHERE s.tenant_id = $1 AND s.request_id = $2
        ORDER BY s.signing_order, s.id`,
      [tenantId, request.request_id]
    );
    return result.rows;
  });
  const submission = await findUnknownSubmission(docuseal, request, signerRows);
  if (!submission?.id) return;
  const providerReference = String(submission.id);
  const documentId = request.document_id;
  await inTenantTransaction(pool, tenantId, async (client) => {
    const lock = await client.query(
      `SELECT status FROM esign.signing_requests
        WHERE tenant_id = $1 AND id = $2 FOR UPDATE`,
      [tenantId, request.request_id]
    );
    if (!['UNKNOWN', 'SUBMITTING'].includes(lock.rows[0]?.status)) return;
    await client.query(
      `UPDATE esign.signing_requests
          SET status = 'SENT', provider = 'DOCUSEAL', provider_reference = $3
        WHERE tenant_id = $1 AND id = $2`,
      [tenantId, request.request_id, providerReference]
    );
    await client.query(
      `UPDATE esign.documents SET status = 'SENT'
        WHERE tenant_id = $1 AND id = $2`,
      [tenantId, documentId]
    );
    await client.query(
      `INSERT INTO esign.provider_reference_map
        (provider, provider_reference, tenant_id, request_id)
       VALUES ('DOCUSEAL', $1, $2, $3)
       ON CONFLICT (provider, provider_reference) DO NOTHING`,
      [providerReference, tenantId, request.request_id]
    );
    for (const submitter of submission.submitters ?? []) {
      if (typeof submitter.external_id !== 'string') continue;
      await client.query(
        `UPDATE esign.signers
            SET provider_submitter_id = $3
          WHERE tenant_id = $1 AND id = $2`,
        [tenantId, submitter.external_id, String(submitter.id ?? submitter.external_id)]
      );
    }
    await appendAudit(client, {
      tenantId,
      documentId,
      requestId: request.request_id,
      eventType: 'DOCUSEAL_SUBMISSION_RECONCILED',
      eventData: { providerReference }
    });
  });
  await refreshDocusealStatus({
    pool, storage, config, docuseal, identity, documentId
  });
}

async function reconcileTenant(pool, storage, config, docuseal, tenantId) {
  const requests = await inTenantTransaction(pool, tenantId, async (client) => {
    const result = await client.query(
      `SELECT r.id AS request_id, r.document_id, r.provider_reference,
              r.status, r.created_at
         FROM esign.signing_requests r
        WHERE r.tenant_id = $1
          AND r.status IN ('UNKNOWN', 'SUBMITTING', 'SENT', 'IN_PROGRESS')
          AND r.updated_at < NOW() - INTERVAL '30 seconds'
        ORDER BY r.updated_at
        LIMIT 25`,
      [tenantId]
    );
    return result.rows;
  });

  for (const request of requests) {
    try {
      if (request.status === 'SUBMITTING') {
        await inTenantTransaction(pool, tenantId, async (client) => {
          await client.query(
            `UPDATE esign.signing_requests SET status = 'UNKNOWN'
              WHERE tenant_id = $1 AND id = $2 AND status = 'SUBMITTING'`,
            [tenantId, request.request_id]
          );
          await client.query(
            `UPDATE esign.documents SET status = 'IN_PROGRESS'
              WHERE tenant_id = $1 AND id = $2 AND status = 'DRAFT'`,
            [tenantId, request.document_id]
          );
          await appendAudit(client, {
            tenantId,
            documentId: request.document_id,
            requestId: request.request_id,
            eventType: 'STALE_SUBMISSION_MARKED_UNKNOWN'
          });
        });
        request.status = 'UNKNOWN';
      }
      if (request.status === 'UNKNOWN' && !request.provider_reference) {
        await reconcileUnknown(pool, storage, config, docuseal, tenantId, request);
        continue;
      }
      if (request.status === 'UNKNOWN' && request.provider_reference) {
        await inTenantTransaction(pool, tenantId, async (client) => {
          await client.query(
            `UPDATE esign.signing_requests SET status = 'SENT'
              WHERE tenant_id = $1 AND id = $2 AND status = 'UNKNOWN'`,
            [tenantId, request.request_id]
          );
          await client.query(
            `UPDATE esign.documents SET status = 'SENT'
              WHERE tenant_id = $1 AND id = $2 AND status = 'IN_PROGRESS'`,
            [tenantId, request.document_id]
          );
          await appendAudit(client, {
            tenantId,
            documentId: request.document_id,
            requestId: request.request_id,
            eventType: 'DOCUSEAL_SUBMISSION_REFERENCE_RECONCILED',
            eventData: { providerReference: request.provider_reference }
          });
        });
      }
      if (!request.provider_reference) continue;
      await refreshDocusealStatus({
        pool,
        storage,
        config,
        docuseal,
        identity: { tenantId, actorId: tenantId },
        documentId: request.document_id
      });
    } catch (error) {
      console.error('eSign request reconciliation failed:', {
        tenantId,
        requestId: request.request_id,
        message: error.message
      });
    }
  }
}

async function claimOutbox(pool, tenantId) {
  return inTenantTransaction(pool, tenantId, async (client) => {
    const result = await client.query(
      `SELECT id, event_type, payload, attempts
         FROM esign.outbox
        WHERE tenant_id = $1
          AND status IN ('PENDING', 'FAILED')
          AND attempts < 12
          AND delivered_at IS NULL
          AND next_attempt_at <= NOW()
        ORDER BY id
        FOR UPDATE SKIP LOCKED
        LIMIT 1`,
      [tenantId]
    );
    const item = result.rows[0];
    if (!item) return null;
    await client.query(
      `UPDATE esign.outbox SET status = 'PROCESSING', attempts = attempts + 1
        WHERE tenant_id = $1 AND id = $2`,
      [tenantId, item.id]
    );
    return { ...item, attempts: item.attempts + 1 };
  });
}

async function deliverOutbox(pool, tenantId, item, config) {
  const body = JSON.stringify({
    id: String(item.id),
    tenant_id: tenantId,
    event_type: item.event_type,
    payload: item.payload
  });
  try {
    const signature = createHmac('sha256', config.outboxSecret).update(body).digest('hex');
    const response = await fetch(config.outboxUrl, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-esign-outbox-signature': signature
      },
      body,
      signal: AbortSignal.timeout(15_000)
    });
    if (!response.ok) {
      throw new Error(`Completion handler returned HTTP ${response.status}`);
    }
    await inTenantTransaction(pool, tenantId, (client) =>
      client.query(
        `UPDATE esign.outbox
            SET status = 'COMPLETED', delivered_at = NOW(), processed_at = NOW(),
                last_error = NULL
          WHERE tenant_id = $1 AND id = $2`,
        [tenantId, item.id]
      )
    );
  } catch (error) {
    const delaySeconds = Math.min(3600, 15 * (2 ** Math.min(item.attempts, 8)));
    await inTenantTransaction(pool, tenantId, (client) =>
      client.query(
        `UPDATE esign.outbox
            SET status = CASE WHEN attempts >= 12 THEN 'FAILED' ELSE 'PENDING' END,
                next_attempt_at = NOW() + ($3 * INTERVAL '1 second'),
                last_error = $4
          WHERE tenant_id = $1 AND id = $2`,
        [tenantId, item.id, delaySeconds, String(error.message).slice(0, 1000)]
      )
    );
    console.error('eSign completion outbox delivery failed:', {
      outboxId: item.id,
      tenantId,
      message: error.message
    });
  }
}

async function processOutbox(pool, config) {
  if (!config.outboxUrl || !config.outboxSecret) return;
  const tenants = await pool.query('SELECT tenant_id FROM esign.tenant_registry');
  for (const { tenant_id: tenantId } of tenants.rows) {
    const item = await claimOutbox(pool, tenantId);
    if (item) await deliverOutbox(pool, tenantId, item, config);
  }
}

export function startWorkers({ pool, storage, config, docuseal }) {
  if (!docuseal) {
    console.warn('eSign reconciliation worker disabled: DocuSeal is not configured');
  }
  if (!config.outboxUrl || !config.outboxSecret) {
    console.warn('eSign completion outbox worker disabled: delivery configuration is incomplete');
  }
  let stopped = false;
  let reconcileTimer;
  let outboxTimer;

  const reconcile = async () => {
    try {
      if (docuseal) {
        const tenants = await pool.query('SELECT tenant_id FROM esign.tenant_registry');
        for (const { tenant_id: tenantId } of tenants.rows) {
          await reconcileTenant(pool, storage, config, docuseal, tenantId);
        }
      }
    } catch (error) {
      console.error('eSign reconciliation worker failed:', error);
    } finally {
      if (!stopped) reconcileTimer = setTimeout(reconcile, RECONCILE_INTERVAL_MS);
    }
  };
  const outbox = async () => {
    try {
      await processOutbox(pool, config);
    } catch (error) {
      console.error('eSign outbox worker failed:', error);
    } finally {
      if (!stopped) outboxTimer = setTimeout(outbox, OUTBOX_INTERVAL_MS);
    }
  };

  void reconcile();
  void outbox();
  return () => {
    stopped = true;
    clearTimeout(reconcileTimer);
    clearTimeout(outboxTimer);
  };
}
