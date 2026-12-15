import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import { Buffer } from 'node:buffer';
import { jwtVerify } from 'jose';
import { DocusealApiError } from './adapters/docusealClient.js';
import { appendAudit } from './audit.js';
import { getDocumentType } from './documentTypes.js';
import { validatePdfUpload, sha256 } from './pdf.js';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function httpError(status, code, message) {
  const error = new Error(message);
  error.status = status;
  error.code = code;
  return error;
}

async function traceStage(name, operation) {
  const startedAt = Date.now();
  console.log(`[esign-api] ${name}: started`);
  try {
    const result = await operation();
    console.log(`[esign-api] ${name}: completed in ${Date.now() - startedAt}ms`);
    return result;
  } catch (error) {
    console.error(`[esign-api] ${name}: failed after ${Date.now() - startedAt}ms`);
    throw error;
  }
}

function requireUuid(value, field) {
  if (!UUID_PATTERN.test(value ?? '')) {
    throw httpError(400, 'INVALID_ID', `${field} must be a UUID`);
  }
  return value;
}

function getHeader(headers, name) {
  if (!headers) return '';
  if (typeof headers.get === 'function') {
    return headers.get(name) ?? '';
  }
  const target = name.toLowerCase();
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === target) {
      return Array.isArray(value) ? String(value[0] ?? '') : String(value ?? '');
    }
  }
  return '';
}

async function authenticateRequest(headers, config) {
  const authorization = getHeader(headers, 'authorization');
  const token = authorization.startsWith('Bearer ')
    ? authorization.slice('Bearer '.length)
    : '';
  if (!token) {
    throw httpError(401, 'AUTHENTICATION_REQUIRED', 'A bearer token is required');
  }

  try {
    const secret = new TextEncoder().encode(config.jwtSecret);
    const { payload } = await jwtVerify(token, secret, {
      issuer: config.jwtIssuer,
      audience: config.jwtAudience,
      algorithms: ['HS256']
    });
    const now = Math.floor(Date.now() / 1000);
    if (
      !Number.isInteger(payload.iat) ||
      !Number.isInteger(payload.exp) ||
      payload.exp <= payload.iat ||
      payload.exp - payload.iat > 15 * 60 ||
      payload.iat > now + 60 ||
      typeof payload.tenant_id !== 'string' ||
      !UUID_PATTERN.test(payload.tenant_id) ||
      typeof payload.sub !== 'string' ||
      !UUID_PATTERN.test(payload.sub)
    ) {
      throw httpError(401, 'INVALID_TOKEN', 'The bearer token is invalid or expired');
    }
    return {
      tenantId: payload.tenant_id,
      actorId: payload.sub,
      actorEmail: typeof payload.email === 'string' ? payload.email.toLowerCase() : null,
      documentType: typeof payload.document_type === 'string'
        ? payload.document_type.toUpperCase()
        : null
    };
  } catch (error) {
    if (error.status) throw error;
    throw httpError(401, 'INVALID_TOKEN', 'The bearer token is invalid or expired');
  }
}

async function inTenantTransaction(pool, identity, operation) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      `SELECT set_config('app.tenant_id', $1, true),
              set_config('app.actor_id', $2, true)`,
      [identity.tenantId, identity.actorId]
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

function unavailableIntegrationResponse() {
  return {
    status: 503,
    body: {
      error: 'INTEGRATION_NOT_CONFIGURED',
      integration: 'DocuSeal',
      message: 'This operation is disabled until the DocuSeal API is configured.'
    }
  };
}

function extractWebhookSubmissionReference(payload) {
  const eventType = String(payload?.event_type ?? payload?.event ?? payload?.type ?? '').toLowerCase();
  const isSubmissionEvent =
    eventType.startsWith('submission.') || Array.isArray(payload?.data?.submitters);
  const candidates = [
    payload?.data?.submission?.id,
    payload?.submission?.id,
    payload?.data?.submission_id,
    payload?.submission_id,
    ...(isSubmissionEvent ? [payload?.data?.id] : [])
  ];
  const value = candidates.find((candidate) =>
    typeof candidate === 'string' || Number.isInteger(candidate)
  );
  return value == null ? null : String(value);
}

async function getDocumentContext(client, tenantId, documentId) {
  const result = await client.query(
    `SELECT d.id, d.title, d.status AS document_status, d.created_at, d.completed_at,
            d.original_storage_key, d.original_sha256,
            d.signed_storage_key, d.signed_sha256, d.source_type, d.source_id,
            d.document_type,
            r.id AS request_id, r.status AS request_status,
            r.signing_order, r.provider,
            r.provider_reference, r.expires_at, r.created_at AS request_created_at
       FROM esign.documents d
       LEFT JOIN LATERAL (
         SELECT id, status, signing_order, provider,
                provider_reference, expires_at, created_at
           FROM esign.signing_requests
          WHERE tenant_id = d.tenant_id AND document_id = d.id
          ORDER BY created_at DESC
          LIMIT 1
       ) r ON true
      WHERE d.tenant_id = $1 AND d.id = $2`,
    [tenantId, documentId]
  );
  const row = result.rows[0];
  if (!row) return null;

  const signers = row.request_id
    ? await client.query(
      `SELECT id, name, email, role, signing_order, signing_status
         FROM esign.signers
        WHERE tenant_id = $1 AND request_id = $2
        ORDER BY signing_order, id`,
      [tenantId, row.request_id]
    )
    : { rows: [] };

  return {
    document: {
      id: row.id,
      title: row.title,
      status: row.document_status,
      created_at: row.created_at,
      completed_at: row.completed_at,
      original_storage_key: row.original_storage_key,
      original_sha256: row.original_sha256,
      signed_storage_key: row.signed_storage_key,
      signed_sha256: row.signed_sha256,
      source_type: row.source_type,
      source_id: row.source_id,
      document_type: row.document_type
    },
    request: row.request_id
      ? {
        id: row.request_id,
        status: row.request_status,
        signing_order: row.signing_order,
        provider: row.provider,
        provider_reference: row.provider_reference,
        expires_at: row.expires_at,
        created_at: row.request_created_at
      }
      : null,
    signers: signers.rows
  };
}

/**
 * Map a DocuSeal submission payload onto local signing-request and signer state.
 * Signing URLs are exposed according to signing-order eligibility rather than
 * DocuSeal's sent_at timestamp, because submissions are created with send_email=false.
 */
export function mapDocusealSubmission(submission, localSigners, docuseal, signingOrder = 'SEQUENTIAL') {
  if (!submission || !Array.isArray(submission.submitters)) {
    throw httpError(502, 'DOCUSEAL_RESPONSE_INVALID', 'DocuSeal returned invalid submission status');
  }
  const remoteSigners = new Map();
  for (const submitter of submission.submitters) {
    if (typeof submitter.external_id !== 'string' || remoteSigners.has(submitter.external_id)) {
      throw httpError(502, 'DOCUSEAL_RESPONSE_INVALID', 'DocuSeal returned invalid signer references');
    }
    remoteSigners.set(submitter.external_id, submitter);
  }

  const signerStatuses = new Map();
  const providerSubmitterIds = new Map();
  const signedAtBySigner = new Map();
  const candidateUrls = new Map();
  let hasExpiredSubmitter = false;

  for (const signer of localSigners) {
    const remote = remoteSigners.get(signer.id);
    if (!remote) {
      throw httpError(502, 'DOCUSEAL_RESPONSE_INVALID', 'DocuSeal status is missing a signer');
    }
    const status = String(remote.status ?? '').toLowerCase();
    if (!['awaiting', 'pending', 'sent', 'opened', 'completed', 'declined', 'expired'].includes(status)) {
      throw httpError(502, 'DOCUSEAL_RESPONSE_INVALID', 'DocuSeal returned an unsupported signer status');
    }
    if (status === 'expired') {
      hasExpiredSubmitter = true;
    }
    const mappedStatus = status === 'completed'
      ? 'SIGNED'
      : status === 'declined'
        ? 'DECLINED'
        : status === 'opened'
          ? 'OPENED'
          : 'PENDING';
    signerStatuses.set(signer.id, mappedStatus);
    providerSubmitterIds.set(signer.id, String(remote.id ?? signer.id));
    if (remote.completed_at) {
      signedAtBySigner.set(signer.id, remote.completed_at);
    }

    if (mappedStatus === 'PENDING' || mappedStatus === 'OPENED') {
      const signingUrl = docuseal.getSigningUrl(remote);
      if (signingUrl) {
        candidateUrls.set(signer.id, signingUrl);
      }
    }
  }

  const status = String(submission.status ?? '').toLowerCase();
  const allSigned = localSigners.length > 0 &&
    localSigners.every((signer) => signerStatuses.get(signer.id) === 'SIGNED');
  let requestStatus;
  if (submission.archived_at || status === 'archived' || status === 'cancelled') {
    requestStatus = 'CANCELLED';
  } else if (status === 'expired' || (hasExpiredSubmitter && !allSigned)) {
    requestStatus = 'EXPIRED';
  } else if (
    status === 'declined' ||
    [...signerStatuses.values()].some((signerStatus) => signerStatus === 'DECLINED')
  ) {
    requestStatus = 'DECLINED';
  } else if (status === 'completed' || allSigned) {
    if (!allSigned) {
      throw httpError(502, 'DOCUSEAL_RESPONSE_INVALID', 'DocuSeal marked an incomplete submission completed');
    }
    requestStatus = 'COMPLETED';
  } else if (['awaiting', 'pending', 'sent', 'in_progress'].includes(status)) {
    const hasActivity = submission.submitters.some(
      (submitter) =>
        submitter.opened_at ||
        submitter.completed_at ||
        String(submitter.status ?? '').toLowerCase() === 'opened'
    );
    requestStatus = hasActivity ? 'IN_PROGRESS' : 'SENT';
  } else {
    throw httpError(502, 'DOCUSEAL_RESPONSE_INVALID', 'DocuSeal returned an unsupported submission status');
  }

  const signingUrls = new Map();
  if (['SENT', 'IN_PROGRESS'].includes(requestStatus)) {
    const pendingSigners = localSigners.filter((signer) => {
      const s = signerStatuses.get(signer.id);
      return s === 'PENDING' || s === 'OPENED';
    });
    if (signingOrder === 'PARALLEL') {
      for (const signer of pendingSigners) {
        const url = candidateUrls.get(signer.id);
        if (url) signingUrls.set(signer.id, url);
      }
    } else if (pendingSigners.length > 0) {
      const activeOrder = Math.min(...pendingSigners.map((signer) => signer.signing_order ?? signer.signingOrder ?? 1));
      for (const signer of pendingSigners) {
        const order = signer.signing_order ?? signer.signingOrder ?? 1;
        if (order === activeOrder) {
          const url = candidateUrls.get(signer.id);
          if (url) signingUrls.set(signer.id, url);
        }
      }
    }
  }

  return {
    requestStatus,
    signerStatuses,
    providerSubmitterIds,
    signedAtBySigner,
    signingUrls
  };
}

async function loadCompletedPdf(docuseal, submissionId) {
  let result;
  try {
    result = await docuseal.getSubmissionDocuments(submissionId);
  } catch (error) {
    if (error instanceof DocusealApiError) {
      throw httpError(502, 'DOCUSEAL_PROVIDER_FAILED', 'DocuSeal could not return the completed PDF');
    }
    throw error;
  }
  if (!Array.isArray(result?.documents) || result.documents.length !== 1) {
    throw httpError(502, 'DOCUSEAL_DOCUMENTS_INVALID', 'DocuSeal did not return one completed PDF');
  }
  let pdf;
  try {
    pdf = await docuseal.downloadDocument(result.documents[0].url);
  } catch (error) {
    if (error instanceof DocusealApiError) {
      throw httpError(502, 'DOCUSEAL_PROVIDER_FAILED', 'The completed DocuSeal PDF could not be retrieved');
    }
    throw error;
  }
  if (!validatePdfUpload({ mimetype: 'application/pdf', buffer: pdf }).valid) {
    throw httpError(502, 'DOCUSEAL_PDF_INVALID', 'DocuSeal returned an invalid completed PDF');
  }
  return pdf;
}

export async function refreshDocusealStatus({
  pool,
  storage,
  config,
  docuseal,
  identity,
  documentId
}) {
  const context = await traceStage('status context read', () =>
    inTenantTransaction(pool, identity, (client) =>
      getDocumentContext(client, identity.tenantId, documentId)
    )
  );
  if (!context) {
    throw httpError(404, 'DOCUMENT_NOT_FOUND', 'Document not found');
  }
  const request = context.request;
  if (!request || request.provider !== 'DOCUSEAL' || !request.provider_reference) {
    return { ...context, signingUrls: new Map() };
  }
  if (!docuseal) {
    throw httpError(503, 'INTEGRATION_NOT_CONFIGURED', 'DocuSeal is required to refresh this submission');
  }
  if (!['SENT', 'IN_PROGRESS'].includes(request.status)) {
    return { ...context, signingUrls: new Map() };
  }

  let submission;
  try {
    submission = await traceStage('DocuSeal status lookup', () =>
      docuseal.getSubmission(request.provider_reference)
    );
  } catch (error) {
    if (error instanceof DocusealApiError) {
      throw httpError(502, 'DOCUSEAL_PROVIDER_FAILED', 'DocuSeal status could not be retrieved');
    }
    throw error;
  }
  const providerState = mapDocusealSubmission(
    submission,
    context.signers,
    docuseal,
    request.signing_order
  );
  let signedPdf;
  let signedStorageKey;
  let signedSha256;
  if (providerState.requestStatus === 'COMPLETED' && !context.document.signed_storage_key) {
    signedPdf = await loadCompletedPdf(docuseal, request.provider_reference);
    signedSha256 = sha256(signedPdf);
    signedStorageKey =
      `${identity.tenantId}/${documentId}/${request.id}/signed-${randomUUID()}.pdf`;
    const uploadResult = await storage.from(config.storageBucket).upload(
      signedStorageKey,
      signedPdf,
      { contentType: 'application/pdf', upsert: false }
    );
    if (uploadResult.error) {
      throw httpError(502, 'SIGNED_PDF_STORAGE_FAILED', 'The completed PDF could not be stored privately');
    }
  }

  let anotherRefreshStoredPdf = false;
  try {
    await traceStage('status persistence', () => inTenantTransaction(pool, identity, async (client) => {
      await client.query(
        `SELECT id FROM esign.documents
          WHERE tenant_id = $1 AND id = $2
          FOR UPDATE`,
        [identity.tenantId, documentId]
      );
      await client.query(
        `SELECT id FROM esign.signing_requests
          WHERE tenant_id = $1 AND id = $2
          FOR UPDATE`,
        [identity.tenantId, request.id]
      );
      const current = await getDocumentContext(client, identity.tenantId, documentId);
      if (
        !current ||
        current.request?.id !== request.id ||
        current.request.provider_reference !== request.provider_reference
      ) {
        throw httpError(409, 'SIGNING_REQUEST_CHANGED', 'The signing request changed during status refresh');
      }
      if (current.document.signed_storage_key) {
        anotherRefreshStoredPdf = Boolean(signedStorageKey);
        return;
      }
      for (const [signerId, signerStatus] of providerState.signerStatuses) {
        await client.query(
          `UPDATE esign.signers
             SET signing_status = $3,
                 provider_submitter_id = COALESCE($4, provider_submitter_id),
                 signed_at = CASE WHEN $3 = 'SIGNED'
                   THEN COALESCE(signed_at, $5::timestamptz)
                   ELSE signed_at END
            WHERE tenant_id = $1 AND id = $2`,
          [
            identity.tenantId,
            signerId,
            signerStatus,
            providerState.providerSubmitterIds.get(signerId) ?? null,
            providerState.signedAtBySigner.get(signerId) ?? null
          ]
        );
      }
      const documentStatus = providerState.requestStatus;
      await client.query(
        `UPDATE esign.signing_requests SET status = $3
          WHERE tenant_id = $1 AND id = $2`,
        [identity.tenantId, request.id, providerState.requestStatus]
      );
      await client.query(
        `UPDATE esign.documents
            SET status = $3,
                signed_storage_key = COALESCE($4, signed_storage_key),
                signed_sha256 = COALESCE($5, signed_sha256),
                completed_at = CASE WHEN $3 = 'COMPLETED' THEN COALESCE(completed_at, NOW()) ELSE NULL END
          WHERE tenant_id = $1 AND id = $2`,
        [identity.tenantId, documentId, documentStatus, signedStorageKey ?? null, signedSha256 ?? null]
      );

      const changed =
        current.request.status !== providerState.requestStatus ||
        current.signers.some((signer) =>
          signer.signing_status !== providerState.signerStatuses.get(signer.id)
        ) ||
        Boolean(signedStorageKey);
      if (changed) {
        await appendAudit(client, {
          tenantId: identity.tenantId,
          documentId,
          requestId: request.id,
          eventType: 'DOCUSEAL_STATUS_SYNCHRONIZED',
          eventData: {
            submissionStatus: providerState.requestStatus,
            signedDocumentSha256: signedSha256 ?? context.document.signed_sha256 ?? null
          }
        });
      }
      if (
        providerState.requestStatus === 'COMPLETED' &&
        current.request.status !== 'COMPLETED'
      ) {
        await client.query(
          `INSERT INTO esign.outbox
             (tenant_id, document_id, event_type, payload)
           VALUES ($1, $2, 'document.completed', $3)`,
          [
            identity.tenantId,
            documentId,
            JSON.stringify({
              documentId,
              requestId: request.id,
              providerReference: request.provider_reference,
              documentType: current.document.document_type,
              sourceType: current.document.source_type,
              sourceId: current.document.source_id,
              signedSha256: signedSha256 ?? context.document.signed_sha256 ?? null
            })
          ]
        );
      }
    }));
    if (anotherRefreshStoredPdf && signedStorageKey) {
      const cleanup = await storage.from(config.storageBucket).remove([signedStorageKey]);
      if (cleanup.error) {
        console.error('Failed to remove a duplicate DocuSeal PDF:', cleanup.error.message);
      }
      signedStorageKey = null;
    }
  } catch (error) {
    if (signedStorageKey) {
      const cleanup = await storage.from(config.storageBucket).remove([signedStorageKey]);
      if (cleanup.error) {
        console.error('Failed to remove an orphaned DocuSeal PDF:', cleanup.error.message);
      }
    }
    throw error;
  }

  const refreshed = await traceStage('refreshed status read', () =>
    inTenantTransaction(pool, identity, (client) =>
      getDocumentContext(client, identity.tenantId, documentId)
    )
  );
  return { ...refreshed, signingUrls: providerState.signingUrls };
}

function publicStatus(context) {
  return {
    id: context.document.id,
    title: context.document.title,
    status: context.document.status,
    created_at: context.document.created_at,
    completed_at: context.document.completed_at,
    signing_request: context.request
      ? {
        id: context.request.id,
        status: context.request.status,
        provider: context.request.provider,
        signing_order: context.request.signing_order,
        expires_at: context.request.expires_at,
        created_at: context.request.created_at
      }
      : null,
    signers: context.signers.map((signer) => ({
      id: signer.id,
      name: signer.name,
      email: signer.email,
      role: signer.role,
      signing_order: signer.signing_order,
      signing_status: signer.signing_status,
      ...(context.signingUrls?.has(signer.id)
        ? { signing_url: context.signingUrls.get(signer.id) }
        : {})
    }))
  };
}

/**
 * Persist an uncertain DocuSeal submission outcome so background reconciliation
 * can resolve it without allowing blind automatic resubmission.
 */
async function markSubmissionOutcomeUnknown({
  pool,
  identity,
  documentId,
  requestId,
  providerReference = null,
  eventType,
  eventData = {}
}) {
  await inTenantTransaction(pool, identity, async (client) => {
    if (providerReference) {
      await client.query(
        `UPDATE esign.signing_requests
            SET status = 'UNKNOWN', provider = 'DOCUSEAL', provider_reference = $3
          WHERE tenant_id = $1 AND id = $2 AND status = 'SUBMITTING'`,
        [identity.tenantId, requestId, providerReference]
      );
      await client.query(
        `INSERT INTO esign.provider_reference_map
          (provider, provider_reference, tenant_id, request_id)
         VALUES ('DOCUSEAL', $1, $2, $3)
         ON CONFLICT (provider, provider_reference) DO NOTHING`,
        [providerReference, identity.tenantId, requestId]
      );
    } else {
      await client.query(
        `UPDATE esign.signing_requests SET status = 'UNKNOWN'
          WHERE tenant_id = $1 AND id = $2 AND status = 'SUBMITTING'`,
        [identity.tenantId, requestId]
      );
    }
    await client.query(
      `UPDATE esign.documents SET status = 'IN_PROGRESS'
        WHERE tenant_id = $1 AND id = $2`,
      [identity.tenantId, documentId]
    );
    await appendAudit(client, {
      tenantId: identity.tenantId,
      documentId,
      requestId,
      eventType,
      eventData
    });
  });
}

async function handleWebhook({ rawBody, headers }, { pool, storage, config, docuseal }) {
  const expected = Buffer.from(config.webhookSecret ?? '', 'utf8');
  const actual = Buffer.from(getHeader(headers, 'x-esign-webhook-secret'), 'utf8');
  if (!expected.length || expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
    throw httpError(401, 'WEBHOOK_UNAUTHORIZED', 'Webhook authentication failed');
  }
  if (!Buffer.isBuffer(rawBody)) {
    throw httpError(400, 'INVALID_WEBHOOK', 'Expected a JSON webhook body');
  }
  let payload;
  try {
    payload = JSON.parse(rawBody.toString('utf8'));
  } catch {
    throw httpError(400, 'INVALID_WEBHOOK', 'Webhook body must contain valid JSON');
  }
  const providerReference = extractWebhookSubmissionReference(payload);
  if (!providerReference) {
    throw httpError(400, 'INVALID_WEBHOOK', 'Webhook does not contain a submission reference');
  }
  const eventType = String(payload.event_type ?? payload.event ?? payload.type ?? 'unknown');
  const providerEventId = String(
    payload.event_id ??
    payload.webhook_id ??
    createHash('sha256').update(rawBody).digest('hex')
  );
  const tenantResult = await pool.query(
    'SELECT esign.tenant_for_provider_reference($1) AS tenant_id',
    [providerReference]
  );
  const tenantId = tenantResult.rows[0]?.tenant_id;
  if (!tenantId) {
    throw httpError(404, 'SUBMISSION_NOT_FOUND', 'No eSign request matches this provider submission');
  }
  const identity = { tenantId, actorId: tenantId };
  const shouldProcess = await inTenantTransaction(pool, identity, async (client) => {
    const event = await client.query(
      `INSERT INTO esign.provider_events
        (tenant_id, provider, provider_event_id, event_type, payload)
       VALUES ($1, 'DOCUSEAL', $2, $3, $4)
       ON CONFLICT (tenant_id, provider, provider_event_id) DO NOTHING
       RETURNING id`,
      [tenantId, providerEventId, eventType, JSON.stringify(payload)]
    );
    if (event.rowCount) return true;
    const existing = await client.query(
      `SELECT processed_at FROM esign.provider_events
        WHERE tenant_id = $1 AND provider = 'DOCUSEAL' AND provider_event_id = $2`,
      [tenantId, providerEventId]
    );
    return existing.rows[0]?.processed_at == null;
  });
  if (!shouldProcess) {
    return { status: 202, body: { received: true, duplicate: true } };
  }
  if (!docuseal) {
    throw httpError(503, 'INTEGRATION_NOT_CONFIGURED', 'DocuSeal is not configured');
  }
  const document = await inTenantTransaction(pool, identity, async (client) => {
    const result = await client.query(
      `SELECT document_id
         FROM esign.signing_requests
        WHERE tenant_id = $1 AND provider = 'DOCUSEAL'
          AND provider_reference = $2
        LIMIT 1`,
      [tenantId, providerReference]
    );
    return result.rows[0]?.document_id;
  });
  if (!document) {
    throw httpError(404, 'SUBMISSION_NOT_FOUND', 'The provider submission is no longer linked');
  }
  await refreshDocusealStatus({
    pool,
    storage,
    config,
    docuseal,
    identity,
    documentId: document
  });
  await inTenantTransaction(pool, identity, async (client) => {
    await client.query(
      `UPDATE esign.provider_events SET processed_at = NOW()
        WHERE tenant_id = $1 AND provider = 'DOCUSEAL' AND provider_event_id = $2`,
      [tenantId, providerEventId]
    );
  });
  return { status: 202, body: { received: true, reconciled: true } };
}

async function handleCreateUploadUrl({ identity, body }, { storage, config }) {
  const documentType = typeof body.document_type === 'string'
    ? body.document_type.toUpperCase()
    : '';
  if (!getDocumentType(documentType) || identity.documentType !== documentType) {
    throw httpError(403, 'DOCUMENT_TYPE_NOT_AUTHORIZED', 'This token is not authorized for this document type');
  }

  const documentId = randomUUID();
  const storageKey = `${identity.tenantId}/${documentId}/original.pdf`;
  const result = await storage.from(config.storageBucket).createSignedUploadUrl(storageKey, {
    upsert: false
  });
  if (result.error || !result.data?.token) {
    throw httpError(502, 'DOCUMENT_STORAGE_FAILED', 'A secure PDF upload could not be prepared');
  }
  return {
    status: 201,
    body: {
      document_id: documentId,
      storage_key: storageKey,
      upload_token: result.data.token,
      bucket: config.storageBucket
    }
  };
}

async function handleCreateSigningRequest(
  { identity, body, headers, file },
  { pool, storage, config, docuseal }
) {
  if (!docuseal) return unavailableIntegrationResponse();
  let storageKey;
  let persisted = false;
  try {
    const documentType = typeof body.document_type === 'string'
      ? body.document_type.toUpperCase()
      : '';
    const definition = getDocumentType(documentType);
    if (!definition || identity.documentType !== documentType) {
      throw httpError(403, 'DOCUMENT_TYPE_NOT_AUTHORIZED', 'This token is not authorized for this document type');
    }

    const title = typeof body.title === 'string' ? body.title.trim() : '';
    if (!title || title.length > 250) {
      throw httpError(400, 'INVALID_TITLE', 'title must contain 1 to 250 characters');
    }
    const sourceId = body.source_id || null;
    if (!sourceId || !UUID_PATTERN.test(sourceId)) {
      throw httpError(400, 'INVALID_SOURCE_ID', 'A valid source_id UUID is required');
    }
    const sourceType = body.source_type || definition.sourceType;
    if (sourceId && sourceType !== definition.sourceType) {
      throw httpError(400, 'INVALID_SOURCE_TYPE', 'source_type does not match the document type');
    }
    const sourceVersion = Number(body.source_version ?? 1);
    if (!Number.isInteger(sourceVersion) || sourceVersion < 1) {
      throw httpError(400, 'INVALID_SOURCE_VERSION', 'source_version must be a positive integer');
    }
    const externalReference = body.external_reference || sourceId;
    if (externalReference && !UUID_PATTERN.test(externalReference)) {
      throw httpError(400, 'INVALID_EXTERNAL_REFERENCE', 'external_reference must be a UUID');
    }

    let signerInputs;
    try {
      signerInputs = Array.isArray(body.signers)
        ? body.signers
        : JSON.parse(body.signers || '[]');
    } catch {
      throw httpError(400, 'INVALID_SIGNERS', 'signers must be a JSON array');
    }
    if (!Array.isArray(signerInputs) || signerInputs.length !== definition.roles.length) {
      throw httpError(400, 'INVALID_SIGNERS', 'Provide exactly the registered signer roles for this document type');
    }
    const preparedSigners = definition.roles.map((roleDefinition, index) => {
      const input = signerInputs[index];
      const name = typeof input?.name === 'string' ? input.name.trim() : '';
      const email = typeof input?.email === 'string' ? input.email.trim().toLowerCase() : '';
      if (
        input?.role !== roleDefinition.role ||
        input?.signing_order !== roleDefinition.order ||
        !name ||
        name.length > 200 ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
        email.length > 320
      ) {
        throw httpError(400, 'INVALID_SIGNER', `Signer ${index + 1} does not match the ${documentType} role registry`);
      }
      if (
        roleDefinition.signerType === 'INTERNAL' &&
        input.user_id !== undefined &&
        input.user_id !== null &&
        input.user_id !== identity.actorId
      ) {
        throw httpError(403, 'INTERNAL_SIGNER_MISMATCH', 'The internal signer user_id does not match the authenticated actor');
      }
      return {
        id: randomUUID(),
        name,
        email,
        role: roleDefinition.role,
        signingOrder: roleDefinition.order,
        signerType: roleDefinition.signerType,
        userId: roleDefinition.signerType === 'INTERNAL' ? identity.actorId : null,
        requireEmail2fa: definition.requireEmail2fa
      };
    });

    const idempotencyKey =
      getHeader(headers, 'idempotency-key') || body.idempotency_key || randomUUID();
    if (!UUID_PATTERN.test(idempotencyKey)) {
      throw httpError(400, 'INVALID_IDEMPOTENCY_KEY', 'idempotency_key must be a UUID');
    }
    const { tenantId, actorId } = identity;
    const requestedDocumentId = body.document_id
      ? requireUuid(body.document_id, 'document_id')
      : null;
    if (requestedDocumentId && file) {
      throw httpError(400, 'INVALID_UPLOAD', 'Use either a signed Storage upload or a multipart PDF, not both');
    }
    if (requestedDocumentId) {
      storageKey = `${tenantId}/${requestedDocumentId}/original.pdf`;
    }
    const prior = await inTenantTransaction(pool, identity, async (client) => {
      const result = await client.query(
        `SELECT r.id AS request_id, r.document_id, r.status
           FROM esign.signing_requests r
          WHERE r.tenant_id = $1 AND r.idempotency_key = $2`,
        [identity.tenantId, idempotencyKey]
      );
      return result.rows[0] ?? null;
    });
    if (prior) {
      if (prior.status === 'UNKNOWN' || prior.status === 'SUBMITTING') {
        throw httpError(409, 'SIGNING_REQUEST_RECONCILIATION_REQUIRED', 'This idempotency key already has an unresolved request');
      }
      if (requestedDocumentId && prior.document_id !== requestedDocumentId && storageKey) {
        const cleanup = await storage.from(config.storageBucket).remove([storageKey]);
        if (cleanup.error) {
          console.error('Failed to remove unused eSign upload:', cleanup.error.message);
        }
      }
      return {
        status: 200,
        body: {
          document_id: prior.document_id,
          request_id: prior.request_id,
          status: prior.status,
          replayed: true
        }
      };
    }

    const documentId = requestedDocumentId ?? randomUUID();
    storageKey ??= `${tenantId}/${documentId}/original.pdf`;
    let pdfBuffer;
    let pdfMimeType;
    if (file) {
      pdfBuffer = file.buffer;
      pdfMimeType = file.mimetype;
    } else {
      const download = await storage.from(config.storageBucket).download(storageKey);
      if (download.error || !download.data) {
        throw httpError(400, 'INVALID_UPLOAD', 'Upload the signing PDF before creating the request');
      }
      pdfBuffer = Buffer.from(await download.data.arrayBuffer());
      pdfMimeType = download.data.type || 'application/pdf';
    }
    const pdfCheck = validatePdfUpload({ mimetype: pdfMimeType, buffer: pdfBuffer });
    if (!pdfCheck.valid) {
      throw httpError(400, pdfCheck.error, 'Upload a valid PDF document');
    }
    const requestId = randomUUID();
    const originalSha256 = sha256(pdfBuffer);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + definition.expiryDays * 86400000);
    const retentionUntil = new Date(now.getTime() + definition.retentionDays * 86400000)
      .toISOString()
      .slice(0, 10);
    if (file) {
      const uploadResult = await storage.from(config.storageBucket).upload(
        storageKey,
        pdfBuffer,
        { contentType: 'application/pdf', upsert: false }
      );
      if (uploadResult.error) {
        throw httpError(502, 'DOCUMENT_STORAGE_FAILED', 'The original PDF could not be stored');
      }
    }

    await inTenantTransaction(pool, identity, async (client) => {
      await client.query(
        `INSERT INTO esign.tenant_registry (tenant_id)
         VALUES ($1) ON CONFLICT DO NOTHING`,
        [tenantId]
      );
      await client.query(
        `INSERT INTO esign.documents
          (id, tenant_id, title, original_storage_key, original_sha256,
           external_reference, source_type, source_id, source_version,
           document_type, retention_until, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
        [
          documentId,
          tenantId,
          title,
          storageKey,
          originalSha256,
          externalReference,
          sourceId ? sourceType : null,
          sourceId,
          sourceId ? sourceVersion : null,
          documentType,
          retentionUntil,
          actorId
        ]
      );
      await client.query(
        `INSERT INTO esign.signing_requests
          (id, tenant_id, document_id, signature_level, mode, signing_order,
           provider, idempotency_key, status, expires_at)
         VALUES ($1, $2, $3, 'SES', $4, 'SEQUENTIAL', 'DOCUSEAL', $5, 'SUBMITTING', $6)`,
        [requestId, tenantId, documentId, definition.mode, idempotencyKey, expiresAt.toISOString()]
      );
      for (const signer of preparedSigners) {
        await client.query(
          `INSERT INTO esign.signers
            (id, tenant_id, request_id, name, email, role, signing_order,
             signer_type, user_id)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
          [
            signer.id,
            tenantId,
            requestId,
            signer.name,
            signer.email,
            signer.role,
            signer.signingOrder,
            signer.signerType,
            signer.userId
          ]
        );
      }
      await appendAudit(client, {
        tenantId,
        documentId,
        requestId,
        eventType: 'SIGNING_REQUEST_CREATED',
        eventData: {
          documentType,
          mode: definition.mode,
          originalSha256,
          idempotencyKey,
          signerCount: preparedSigners.length
        }
      });
    });
    persisted = true;

    let submission;
    try {
      submission = await docuseal.createSubmission({
        name: title,
        fileName: `${documentId}.pdf`,
        pdf: pdfBuffer,
        signingOrder: 'SEQUENTIAL',
        idempotencyKey,
        expiresAt: expiresAt.toISOString(),
        submitters: preparedSigners
      });
    } catch (error) {
      const unknown = error.mayHaveCreated === true;
      console.error('DocuSeal createSubmission failed:', {
        documentId,
        requestId,
        statusCode: error.statusCode ?? null,
        detail: error.detail ?? null
      });
      await inTenantTransaction(pool, identity, async (client) => {
        await client.query(
          `UPDATE esign.signing_requests SET status = $3
            WHERE tenant_id = $1 AND id = $2`,
          [tenantId, requestId, unknown ? 'UNKNOWN' : 'DRAFT']
        );
        await client.query(
          `UPDATE esign.documents SET status = $3
            WHERE tenant_id = $1 AND id = $2`,
          [tenantId, documentId, unknown ? 'IN_PROGRESS' : 'DRAFT']
        );
        await appendAudit(client, {
          tenantId,
          documentId,
          requestId,
          eventType: unknown ? 'DOCUSEAL_SUBMISSION_OUTCOME_UNKNOWN' : 'DOCUSEAL_SUBMISSION_REJECTED',
          eventData: {
            idempotencyKey,
            statusCode: Number.isInteger(error.statusCode) ? error.statusCode : null
          }
        });
      });
      const rejectionHint = !unknown && error.statusCode
        ? ` (HTTP ${error.statusCode}${error.detail ? `: ${error.detail}` : ''})`
        : '';
      throw httpError(
        unknown ? 503 : 502,
        unknown ? 'DOCUSEAL_SUBMISSION_OUTCOME_UNKNOWN' : 'DOCUSEAL_SUBMISSION_FAILED',
        unknown
          ? 'DocuSeal may have accepted the request. Reconcile it before retrying.'
          : `DocuSeal rejected the signing request${rejectionHint}.`
      );
    }

    const providerReference = String(submission.id);
    let initialState;
    try {
      initialState = mapDocusealSubmission(submission, preparedSigners, docuseal, 'SEQUENTIAL');
      if (initialState.signingUrls.size === 0) {
        const refreshedSubmission = await docuseal.getSubmission(providerReference);
        initialState = mapDocusealSubmission(refreshedSubmission, preparedSigners, docuseal, 'SEQUENTIAL');
      }
    } catch (error) {
      // Record the provider reference before propagating so the submission is never orphaned in SUBMITTING.
      await markSubmissionOutcomeUnknown({
        pool,
        identity,
        documentId,
        requestId,
        providerReference,
        eventType: 'DOCUSEAL_SUBMISSION_OUTCOME_UNKNOWN',
        eventData: { providerReference, idempotencyKey, reason: error.code ?? 'MAPPING_FAILED' }
      }).catch((stateError) => {
        console.error('Failed to persist DocuSeal submission reference:', stateError);
      });
      throw error;
    }

    await inTenantTransaction(pool, identity, async (client) => {
      await client.query(
        `UPDATE esign.signing_requests
            SET status = 'SENT', provider_reference = $3
          WHERE tenant_id = $1 AND id = $2 AND status = 'SUBMITTING'`,
        [tenantId, requestId, providerReference]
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
         ON CONFLICT (provider, provider_reference)
         DO UPDATE SET tenant_id = EXCLUDED.tenant_id, request_id = EXCLUDED.request_id`,
        [providerReference, tenantId, requestId]
      );
      for (const signer of preparedSigners) {
        const remote = submission.submitters.find((item) => item.external_id === signer.id);
        if (!remote) continue;
        await client.query(
          `UPDATE esign.signers
              SET provider_submitter_id = $3, signing_status = $4
            WHERE tenant_id = $1 AND id = $2`,
          [
            tenantId,
            signer.id,
            String(remote.id ?? signer.id),
            initialState.signerStatuses.get(signer.id) ?? 'PENDING'
          ]
        );
      }
      await appendAudit(client, {
        tenantId,
        documentId,
        requestId,
        eventType: 'DOCUSEAL_SUBMISSION_CREATED',
        eventData: { providerReference, idempotencyKey }
      });
    });

    return {
      status: 201,
      body: {
        document_id: documentId,
        request_id: requestId,
        status: 'SENT',
        provider: 'DOCUSEAL',
        signers: preparedSigners.map((signer) => ({
          id: signer.id,
          name: signer.name,
          email: signer.email,
          role: signer.role,
          signing_status: initialState.signerStatuses.get(signer.id) ?? 'PENDING',
          ...(initialState.signingUrls.has(signer.id)
            ? { signing_url: initialState.signingUrls.get(signer.id) }
            : {})
        }))
      }
    };
  } catch (error) {
    if (storageKey && !persisted) {
      const cleanup = await storage.from(config.storageBucket).remove([storageKey]);
      if (cleanup.error) {
        console.error('Failed to remove orphaned eSign upload:', cleanup.error.message);
      }
    }
    throw error;
  }
}

async function handleCreateDocument({ identity, body, file }, { pool, storage, config }) {
  const title = typeof body.title === 'string' ? body.title.trim() : '';
  if (!title || title.length > 250) {
    throw httpError(400, 'INVALID_TITLE', 'title must contain 1 to 250 characters');
  }
  const externalReference = body.external_reference || null;
  if (externalReference && !UUID_PATTERN.test(externalReference)) {
    throw httpError(400, 'INVALID_EXTERNAL_REFERENCE', 'external_reference must be a UUID');
  }
  const pdfCheck = validatePdfUpload(file);
  if (!pdfCheck.valid) {
    throw httpError(400, pdfCheck.error, 'Upload a valid PDF document');
  }

  const { tenantId, actorId } = identity;
  const documentId = randomUUID();
  const storageKey = `${tenantId}/${documentId}/original.pdf`;
  const originalSha256 = sha256(file.buffer);
  const uploadResult = await storage.from(config.storageBucket).upload(
    storageKey,
    file.buffer,
    { contentType: 'application/pdf', upsert: false }
  );
  if (uploadResult.error) {
    throw httpError(502, 'DOCUMENT_STORAGE_FAILED', 'The original PDF could not be stored');
  }

  try {
    const document = await inTenantTransaction(pool, identity, async (client) => {
      await client.query(
        `INSERT INTO esign.tenant_registry (tenant_id)
         VALUES ($1) ON CONFLICT DO NOTHING`,
        [tenantId]
      );
      const inserted = await client.query(
        `INSERT INTO esign.documents
          (id, tenant_id, title, original_storage_key, original_sha256,
           external_reference, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING id, title, original_sha256, external_reference, status, created_at`,
        [documentId, tenantId, title, storageKey, originalSha256, externalReference, actorId]
      );
      await appendAudit(client, {
        tenantId,
        documentId,
        eventType: 'DOCUMENT_CREATED',
        eventData: { originalSha256, mimeType: 'application/pdf' }
      });
      return inserted.rows[0];
    });
    return { status: 201, body: document };
  } catch (error) {
    const cleanup = await storage.from(config.storageBucket).remove([storageKey]);
    if (cleanup.error) {
      console.error('Failed to remove orphaned eSign upload:', cleanup.error.message);
    }
    if (error.code === '23505' && externalReference) {
      throw httpError(409, 'CONTRACT_ALREADY_SENT', 'This contract already has an eSign document');
    }
    throw error;
  }
}

async function handleGetDocument({ identity, params }, { pool }) {
  const documentId = requireUuid(params.id, 'document id');
  const document = await inTenantTransaction(pool, identity, async (client) => {
    const result = await client.query(
      `SELECT id, title, original_sha256, signed_sha256, mime_type,
              status, created_by, created_at, completed_at
         FROM esign.documents
        WHERE tenant_id = $1 AND id = $2`,
      [identity.tenantId, documentId]
    );
    return result.rows[0];
  });
  if (!document) {
    throw httpError(404, 'DOCUMENT_NOT_FOUND', 'Document not found');
  }
  return { status: 200, body: document };
}

async function handleAddSigners({ identity, params, body }, { pool }) {
  const documentId = requireUuid(params.id, 'document id');
  const { signers, signing_order: signingOrder = 'SEQUENTIAL' } = body ?? {};
  if (!Array.isArray(signers) || signers.length < 1 || signers.length > 20) {
    throw httpError(400, 'INVALID_SIGNERS', 'Provide between 1 and 20 signers');
  }
  if (!['SEQUENTIAL', 'PARALLEL'].includes(signingOrder)) {
    throw httpError(400, 'INVALID_SIGNING_ORDER', 'signing_order must be SEQUENTIAL or PARALLEL');
  }

  const orders = new Set();
  const roles = new Set();
  const preparedSigners = signers.map((signer, index) => {
    const name = typeof signer?.name === 'string' ? signer.name.trim() : '';
    const email = typeof signer?.email === 'string' ? signer.email.trim() : '';
    const role = typeof signer?.role === 'string' && signer.role.trim()
      ? signer.role.trim()
      : `Signer${index + 1}`;
    if (
      !name ||
      name.length > 200 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      email.length > 320 ||
      role.length > 100
    ) {
      throw httpError(400, 'INVALID_SIGNER', 'Each signer needs a valid name, email, and role');
    }
    const order = signer.signing_order ?? index + 1;
    if (!Number.isInteger(order) || order < 1 || orders.has(order)) {
      throw httpError(400, 'INVALID_SIGNING_ORDER', 'Signer order values must be unique positive integers');
    }
    if (roles.has(role)) {
      throw httpError(400, 'DUPLICATE_SIGNER_ROLE', 'Each signer role must be unique');
    }
    orders.add(order);
    roles.add(role);
    return { name, email, role, signingOrder: order };
  });

  const { tenantId } = identity;
  const result = await inTenantTransaction(pool, identity, async (client) => {
    const document = await client.query(
      `SELECT id, status FROM esign.documents
        WHERE tenant_id = $1 AND id = $2 FOR UPDATE`,
      [tenantId, documentId]
    );
    if (!document.rows[0]) {
      throw httpError(404, 'DOCUMENT_NOT_FOUND', 'Document not found');
    }
    if (document.rows[0].status !== 'DRAFT') {
      throw httpError(409, 'DOCUMENT_NOT_DRAFT', 'Signers can only be changed on draft documents');
    }

    const requestId = randomUUID();
    await client.query(
      `INSERT INTO esign.signing_requests
        (id, tenant_id, document_id, signing_order)
       VALUES ($1, $2, $3, $4)`,
      [requestId, tenantId, documentId, signingOrder]
    );
    const createdSigners = [];
    for (const signer of preparedSigners) {
      const signerId = randomUUID();
      const inserted = await client.query(
        `INSERT INTO esign.signers
          (id, tenant_id, request_id, name, email, role, signing_order)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING id, name, email, role, signing_order, signing_status, created_at`,
        [
          signerId,
          tenantId,
          requestId,
          signer.name,
          signer.email,
          signer.role,
          signer.signingOrder
        ]
      );
      createdSigners.push(inserted.rows[0]);
    }
    await appendAudit(client, {
      tenantId,
      documentId,
      requestId,
      eventType: 'SIGNERS_ADDED',
      eventData: { signerCount: createdSigners.length, signingOrder }
    });
    return { request_id: requestId, signers: createdSigners };
  });
  return { status: 201, body: result };
}

async function handleSendDocument({ identity, params }, { pool, storage, config, docuseal }) {
  if (!docuseal) return unavailableIntegrationResponse();
  const documentId = requireUuid(params.id, 'document id');
  const reservation = await inTenantTransaction(pool, identity, async (client) => {
    const document = await client.query(
      `SELECT id, title, status, original_storage_key, original_sha256, document_type
         FROM esign.documents
        WHERE tenant_id = $1 AND id = $2
        FOR UPDATE`,
      [identity.tenantId, documentId]
    );
    if (!document.rows[0]) {
      throw httpError(404, 'DOCUMENT_NOT_FOUND', 'Document not found');
    }
    if (document.rows[0].status !== 'DRAFT') {
      throw httpError(409, 'DOCUMENT_NOT_DRAFT', 'Only draft documents can be sent');
    }
    const signingRequest = await client.query(
      `SELECT id, signing_order, status, idempotency_key, expires_at
         FROM esign.signing_requests
        WHERE tenant_id = $1 AND document_id = $2 AND status = 'DRAFT'
        ORDER BY created_at DESC
        LIMIT 1
        FOR UPDATE`,
      [identity.tenantId, documentId]
    );
    if (!signingRequest.rows[0]) {
      throw httpError(409, 'SIGNING_REQUEST_REQUIRED', 'Add signers before sending');
    }
    const signerRows = await client.query(
      `SELECT id, name, email, role, signing_order, signer_type
         FROM esign.signers
        WHERE tenant_id = $1 AND request_id = $2
        ORDER BY signing_order, id`,
      [identity.tenantId, signingRequest.rows[0].id]
    );
    if (!signerRows.rows.length) {
      throw httpError(409, 'SIGNERS_REQUIRED', 'Add at least one signer before sending');
    }
    await client.query(
      `UPDATE esign.signing_requests SET status = 'SUBMITTING'
        WHERE tenant_id = $1 AND id = $2`,
      [identity.tenantId, signingRequest.rows[0].id]
    );
    await client.query(
      `UPDATE esign.documents SET status = 'IN_PROGRESS'
        WHERE tenant_id = $1 AND id = $2`,
      [identity.tenantId, documentId]
    );
    await appendAudit(client, {
      tenantId: identity.tenantId,
      documentId,
      requestId: signingRequest.rows[0].id,
      eventType: 'DOCUSEAL_SUBMISSION_STARTED',
      eventData: { signerCount: signerRows.rows.length }
    });
    return {
      document: document.rows[0],
      request: signingRequest.rows[0],
      signers: signerRows.rows
    };
  });

  let originalPdf;
  try {
    const download = await storage
      .from(config.storageBucket)
      .download(reservation.document.original_storage_key);
    if (download.error) {
      throw httpError(502, 'DOCUMENT_STORAGE_FAILED', 'The original PDF could not be retrieved');
    }
    originalPdf = Buffer.from(await download.data.arrayBuffer());
    if (sha256(originalPdf) !== reservation.document.original_sha256) {
      throw httpError(409, 'DOCUMENT_INTEGRITY_FAILURE', 'Stored PDF hash does not match workflow metadata');
    }
  } catch (error) {
    await inTenantTransaction(pool, identity, async (client) => {
      await client.query(
        `UPDATE esign.signing_requests SET status = 'DRAFT'
          WHERE tenant_id = $1 AND id = $2 AND status = 'SUBMITTING'`,
        [identity.tenantId, reservation.request.id]
      );
      await client.query(
        `UPDATE esign.documents SET status = 'DRAFT'
          WHERE tenant_id = $1 AND id = $2`,
        [identity.tenantId, documentId]
      );
      await appendAudit(client, {
        tenantId: identity.tenantId,
        documentId,
        requestId: reservation.request.id,
        eventType: 'DOCUSEAL_SUBMISSION_PREPARATION_FAILED',
        eventData: { code: error.code ?? 'DOCUMENT_PREPARATION_FAILED' }
      });
    });
    throw error;
  }

  const definition = reservation.document.document_type
    ? getDocumentType(reservation.document.document_type)
    : null;
  let submission;
  try {
    submission = await docuseal.createSubmission({
      name: reservation.document.title,
      fileName: `${documentId}.pdf`,
      pdf: originalPdf,
      signingOrder: reservation.request.signing_order,
      ...(reservation.request.idempotency_key
        ? { idempotencyKey: reservation.request.idempotency_key }
        : {}),
      ...(reservation.request.expires_at
        ? { expiresAt: new Date(reservation.request.expires_at).toISOString() }
        : {}),
      submitters: reservation.signers.map((signer) => ({
        id: signer.id,
        name: signer.name,
        email: signer.email,
        role: signer.role,
        signingOrder: signer.signing_order,
        ...(definition?.requireEmail2fa ? { requireEmail2fa: true } : {})
      }))
    });
  } catch (error) {
    const mayHaveCreated = error.mayHaveCreated === true;
    console.error('DocuSeal send submission failed:', {
      documentId,
      requestId: reservation.request.id,
      statusCode: error.statusCode ?? null,
      detail: error.detail ?? null
    });
    await inTenantTransaction(pool, identity, async (client) => {
      await client.query(
        `UPDATE esign.signing_requests SET status = $3
          WHERE tenant_id = $1 AND id = $2 AND status = 'SUBMITTING'`,
        [identity.tenantId, reservation.request.id, mayHaveCreated ? 'UNKNOWN' : 'DRAFT']
      );
      await client.query(
        `UPDATE esign.documents SET status = $3
          WHERE tenant_id = $1 AND id = $2`,
        [identity.tenantId, documentId, mayHaveCreated ? 'IN_PROGRESS' : 'DRAFT']
      );
      await appendAudit(client, {
        tenantId: identity.tenantId,
        documentId,
        requestId: reservation.request.id,
        eventType: mayHaveCreated
          ? 'DOCUSEAL_SUBMISSION_OUTCOME_UNKNOWN'
          : 'DOCUSEAL_SUBMISSION_REJECTED',
        eventData: {
          statusCode: Number.isInteger(error.statusCode) ? error.statusCode : null
        }
      });
    });
    const rejectionHint = !mayHaveCreated && error.statusCode
      ? ` (HTTP ${error.statusCode}${error.detail ? `: ${error.detail}` : ''})`
      : '';
    throw httpError(
      mayHaveCreated ? 503 : 502,
      mayHaveCreated ? 'DOCUSEAL_SUBMISSION_OUTCOME_UNKNOWN' : 'DOCUSEAL_SUBMISSION_FAILED',
      mayHaveCreated
        ? 'DocuSeal may have created the submission; do not retry automatically'
        : `DocuSeal did not create the submission${rejectionHint}`
    );
  }

  const providerReference = String(submission.id);
  try {
    await inTenantTransaction(pool, identity, async (client) => {
      const current = await client.query(
        `SELECT status FROM esign.signing_requests
          WHERE tenant_id = $1 AND id = $2 FOR UPDATE`,
        [identity.tenantId, reservation.request.id]
      );
      if (current.rows[0]?.status !== 'SUBMITTING') {
        throw httpError(409, 'SIGNING_REQUEST_CHANGED', 'The signing request changed during submission');
      }
      await client.query(
        `UPDATE esign.signing_requests
            SET status = 'SENT', provider = 'DOCUSEAL', provider_reference = $3
          WHERE tenant_id = $1 AND id = $2`,
        [identity.tenantId, reservation.request.id, providerReference]
      );
      await client.query(
        `INSERT INTO esign.provider_reference_map
          (provider, provider_reference, tenant_id, request_id)
         VALUES ('DOCUSEAL', $1, $2, $3)
         ON CONFLICT (provider, provider_reference) DO NOTHING`,
        [providerReference, identity.tenantId, reservation.request.id]
      );
      await client.query(
        `UPDATE esign.documents SET status = 'SENT'
          WHERE tenant_id = $1 AND id = $2`,
        [identity.tenantId, documentId]
      );
      await appendAudit(client, {
        tenantId: identity.tenantId,
        documentId,
        requestId: reservation.request.id,
        eventType: 'DOCUSEAL_SUBMISSION_CREATED',
        eventData: { providerSubmissionId: providerReference }
      });
    });
  } catch (error) {
    await markSubmissionOutcomeUnknown({
      pool,
      identity,
      documentId,
      requestId: reservation.request.id,
      providerReference,
      eventType: 'DOCUSEAL_SUBMISSION_OUTCOME_UNKNOWN',
      eventData: { providerReference, reason: error.code ?? 'STATE_CONFIRMATION_FAILED' }
    }).catch((stateError) => {
      console.error('Failed to persist DocuSeal submission reference:', stateError);
    });
    throw httpError(
      503,
      'DOCUSEAL_SUBMISSION_STATE_UNKNOWN',
      'DocuSeal created the submission but local state could not be confirmed; do not retry'
    );
  }

  let submissionForLinks = submission;
  let links;
  try {
    links = mapDocusealSubmission(
      submissionForLinks,
      reservation.signers,
      docuseal,
      reservation.request.signing_order
    ).signingUrls;
    if (links.size === 0) {
      submissionForLinks = await docuseal.getSubmission(providerReference);
      links = mapDocusealSubmission(
        submissionForLinks,
        reservation.signers,
        docuseal,
        reservation.request.signing_order
      ).signingUrls;
    }
    if (links.size === 0) {
      throw new Error('Some signer links are missing');
    }
  } catch {
    throw httpError(
      502,
      'DOCUSEAL_SIGNING_LINKS_UNAVAILABLE',
      'Submission was created, but signing links could not be retrieved. Refresh document status before retrying delivery.'
    );
  }

  return {
    status: 201,
    body: {
      request_id: reservation.request.id,
      provider: 'DOCUSEAL',
      status: 'SENT',
      notification_required: true,
      signers: reservation.signers.filter((signer) => links.has(signer.id)).map((signer) => ({
        id: signer.id,
        name: signer.name,
        email: signer.email,
        role: signer.role,
        signing_url: links.get(signer.id)
      }))
    }
  };
}

async function handleGetDocumentStatus({ identity, params }, { pool, storage, config, docuseal }) {
  const documentId = requireUuid(params.id, 'document id');
  const context = await refreshDocusealStatus({
    pool,
    storage,
    config,
    docuseal,
    identity,
    documentId
  });
  return { status: 200, body: publicStatus(context) };
}

async function handleGetStatusByReference({ identity, params }, { pool, storage, config, docuseal }) {
  const reference = requireUuid(params.reference, 'external reference');
  const documentId = await traceStage('contract reference lookup', () =>
    inTenantTransaction(pool, identity, async (client) => {
      const result = await client.query(
        `SELECT id
           FROM esign.documents
           WHERE tenant_id = $1 AND external_reference = $2
           ORDER BY created_at DESC
           LIMIT 1`,
        [identity.tenantId, reference]
      );
      return result.rows[0]?.id;
    })
  );
  if (!documentId) {
    throw httpError(404, 'DOCUMENT_NOT_FOUND', 'No eSign document exists for this contract');
  }
  const context = await refreshDocusealStatus({
    pool,
    storage,
    config,
    docuseal,
    identity,
    documentId
  });
  return { status: 200, body: publicStatus(context) };
}

async function handleGetAudit({ identity, params }, { pool }) {
  const documentId = requireUuid(params.id, 'document id');
  const events = await inTenantTransaction(pool, identity, async (client) => {
    const exists = await client.query(
      'SELECT 1 FROM esign.documents WHERE tenant_id = $1 AND id = $2',
      [identity.tenantId, documentId]
    );
    if (!exists.rowCount) {
      throw httpError(404, 'DOCUMENT_NOT_FOUND', 'Document not found');
    }
    const result = await client.query(
      `SELECT id, request_id, signer_id, event_type, event_data,
              previous_hash, event_hash, created_at
         FROM esign.audit_logs
        WHERE tenant_id = $1 AND document_id = $2
        ORDER BY id`,
      [identity.tenantId, documentId]
    );
    return result.rows;
  });
  return { status: 200, body: { events } };
}

async function handleDownloadDocument({ identity, params }, { pool, storage, config, docuseal }) {
  const documentId = requireUuid(params.id, 'document id');
  await refreshDocusealStatus({
    pool,
    storage,
    config,
    docuseal,
    identity,
    documentId
  });
  const document = await inTenantTransaction(pool, identity, async (client) => {
    const result = await client.query(
      `SELECT signed_storage_key, signed_sha256, status
         FROM esign.documents
        WHERE tenant_id = $1 AND id = $2`,
      [identity.tenantId, documentId]
    );
    return result.rows[0];
  });
  if (!document) {
    throw httpError(404, 'DOCUMENT_NOT_FOUND', 'Document not found');
  }
  if (document.status !== 'COMPLETED' || !document.signed_storage_key) {
    throw httpError(409, 'DOCUMENT_NOT_COMPLETE', 'Only completed documents can be downloaded');
  }
  const download = await storage.from(config.storageBucket).download(document.signed_storage_key);
  if (download.error) {
    throw httpError(502, 'DOCUMENT_STORAGE_FAILED', 'The signed PDF could not be retrieved');
  }
  const pdf = Buffer.from(await download.data.arrayBuffer());
  if (sha256(pdf) !== document.signed_sha256) {
    throw httpError(409, 'DOCUMENT_INTEGRITY_FAILURE', 'Stored signed PDF hash does not match metadata');
  }
  const signedUrl = await storage.from(config.storageBucket).createSignedUrl(
    document.signed_storage_key,
    60,
    { download: `${documentId}.pdf` }
  );
  if (signedUrl.error || !signedUrl.data?.signedUrl) {
    throw httpError(502, 'DOCUMENT_STORAGE_FAILED', 'A secure signed PDF link could not be created');
  }
  return {
    status: 200,
    headers: { 'Cache-Control': 'no-store' },
    body: { download_url: signedUrl.data.signedUrl }
  };
}

const ROUTES = [
  { method: 'POST', pattern: '/signing-requests/upload-url', handler: handleCreateUploadUrl },
  { method: 'POST', pattern: '/signing-requests', handler: handleCreateSigningRequest },
  { method: 'POST', pattern: '/documents', handler: handleCreateDocument },
  { method: 'GET', pattern: '/documents/by-reference/:reference/status', handler: handleGetStatusByReference },
  { method: 'GET', pattern: '/documents/:id/status', handler: handleGetDocumentStatus },
  { method: 'GET', pattern: '/documents/:id/audit', handler: handleGetAudit },
  { method: 'GET', pattern: '/documents/:id/download', handler: handleDownloadDocument },
  { method: 'POST', pattern: '/documents/:id/signers', handler: handleAddSigners },
  { method: 'POST', pattern: '/documents/:id/send', handler: handleSendDocument },
  { method: 'GET', pattern: '/documents/:id', handler: handleGetDocument }
];

function matchRoute(method, apiPath) {
  for (const route of ROUTES) {
    if (route.method !== method) continue;
    const routeParts = route.pattern.split('/');
    const pathParts = apiPath.split('/');
    if (routeParts.length !== pathParts.length) continue;
    const params = {};
    let matched = true;
    for (let i = 0; i < routeParts.length; i += 1) {
      const expected = routeParts[i];
      const actual = pathParts[i];
      if (expected.startsWith(':')) {
        params[expected.slice(1)] = decodeURIComponent(actual);
      } else if (expected !== actual) {
        matched = false;
        break;
      }
    }
    if (matched) return { handler: route.handler, params };
  }
  return null;
}

/**
 * Create a framework-agnostic eSign request dispatcher shared between Express
 * (Node tests/server) and the Deno Supabase Edge Function.
 *
 * @param {{
 *   pool: any,
 *   storage: any,
 *   config: any,
 *   adapters?: { docuseal?: import('./adapters/docusealClient.js').DocusealClient | null } | null
 * }} options
 * @returns {(request: {
 *   method: string,
 *   path: string,
 *   headers: any,
 *   body?: Record<string, any>,
 *   rawBody?: Buffer,
 *   file?: { buffer: Buffer, mimetype: string } | null
 * }) => Promise<{ status: number, headers?: Record<string, string>, body: any }>}
 */
export function createEsignHandler({ pool, storage, config, adapters = null }) {
  const deps = {
    pool,
    storage,
    config,
    docuseal: adapters?.docuseal ?? null
  };

  return async (request) => {
    const method = String(request.method || 'GET').toUpperCase();
    const path = request.path || '/';
    try {
      if (method === 'GET' && path === '/health') {
        await pool.query('SELECT 1');
        return { status: 200, body: { status: 'ok' } };
      }

      if (method === 'POST' && (path === '/api/v1/esign/webhooks/docuseal' || path === '/webhook')) {
        return await handleWebhook(
          { rawBody: request.rawBody, headers: request.headers },
          deps
        );
      }

      const apiPrefix = '/api/v1/esign';
      if (!path.startsWith(apiPrefix)) {
        return { status: 404, body: { error: 'NOT_FOUND' } };
      }
      const subPath = path.slice(apiPrefix.length) || '/';
      const match = matchRoute(method, subPath);
      if (!match) {
        return { status: 404, body: { error: 'NOT_FOUND' } };
      }

      const identity = await authenticateRequest(request.headers, config);
      return await match.handler(
        {
          identity,
          params: match.params,
          body: request.body ?? {},
          headers: request.headers,
          file: request.file ?? null
        },
        deps
      );
    } catch (error) {
      if (error.status) {
        return {
          status: error.status,
          body: { error: error.code, message: error.message }
        };
      }
      console.error('eSign API request failed:', error);
      return {
        status: 500,
        body: { error: 'INTERNAL_ERROR', message: 'The request could not be completed' }
      };
    }
  };
}
