import { randomUUID } from 'node:crypto';
import express from 'express';
import helmet from 'helmet';
import multer from 'multer';
import { jwtVerify } from 'jose';
import { DocusealApiError } from './adapters/docusealClient.js';
import { appendAudit } from './audit.js';
import { validatePdfUpload, sha256 } from './pdf.js';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024, files: 1 }
});

function httpError(status, code, message) {
  const error = new Error(message);
  error.status = status;
  error.code = code;
  return error;
}

function requireUuid(value, field) {
  if (!UUID_PATTERN.test(value ?? '')) {
    throw httpError(400, 'INVALID_ID', `${field} must be a UUID`);
  }
  return value;
}

function requireIdentity(config) {
  const secret = new TextEncoder().encode(config.jwtSecret);
  return async (req, res, next) => {
    try {
      const authorization = req.get('authorization') ?? '';
      const token = authorization.startsWith('Bearer ')
        ? authorization.slice('Bearer '.length)
        : '';
      if (!token) {
        throw httpError(401, 'AUTHENTICATION_REQUIRED', 'A bearer token is required');
      }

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
      req.esignIdentity = { tenantId: payload.tenant_id, actorId: payload.sub };
      next();
    } catch (error) {
      next(error.status
        ? error
        : httpError(401, 'INVALID_TOKEN', 'The bearer token is invalid or expired'));
    }
  };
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

function unavailableIntegration(res) {
  return res.status(503).json({
    error: 'INTEGRATION_NOT_CONFIGURED',
    integration: 'DocuSeal',
    message: 'This operation is disabled until the DocuSeal API is configured.'
  });
}

async function getDocumentContext(client, tenantId, documentId) {
  const result = await client.query(
    `SELECT d.id, d.title, d.status AS document_status, d.created_at, d.completed_at,
            d.original_storage_key, d.original_sha256,
            d.signed_storage_key, d.signed_sha256,
            r.id AS request_id, r.status AS request_status,
            r.signature_level, r.signing_order, r.provider,
            r.provider_reference, r.expires_at, r.created_at AS request_created_at
       FROM esign.documents d
       LEFT JOIN LATERAL (
         SELECT id, status, signature_level, signing_order, provider,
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
      signed_sha256: row.signed_sha256
    },
    request: row.request_id
      ? {
        id: row.request_id,
        status: row.request_status,
        signature_level: row.signature_level,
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

function mapDocusealSubmission(submission, localSigners, docuseal) {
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
  const signingUrls = new Map();
  for (const signer of localSigners) {
    const remote = remoteSigners.get(signer.id);
    if (!remote) {
      throw httpError(502, 'DOCUSEAL_RESPONSE_INVALID', 'DocuSeal status is missing a signer');
    }
    const status = String(remote.status ?? '').toLowerCase();
    if (!['pending', 'sent', 'opened', 'completed', 'declined'].includes(status)) {
      throw httpError(502, 'DOCUSEAL_RESPONSE_INVALID', 'DocuSeal returned an unsupported signer status');
    }
    signerStatuses.set(signer.id, status === 'completed'
      ? 'SIGNED'
      : status === 'declined'
        ? 'DECLINED'
        : 'PENDING');

    const invited = ['sent', 'opened'].includes(status) || Boolean(remote.sent_at || remote.opened_at);
    const signingUrl = docuseal.getSigningUrl(remote);
    if (
      signerStatuses.get(signer.id) === 'PENDING' &&
      invited &&
      signingUrl
    ) {
      signingUrls.set(signer.id, signingUrl);
    }
  }

  const status = String(submission.status ?? '').toLowerCase();
  const allSigned = localSigners.length > 0 &&
    localSigners.every((signer) => signerStatuses.get(signer.id) === 'SIGNED');
  let requestStatus;
  if (submission.archived_at || status === 'archived' || status === 'cancelled') {
    requestStatus = 'CANCELLED';
  } else if (status === 'expired') {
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
  } else if (['pending', 'sent', 'in_progress'].includes(status)) {
    const hasActivity = submission.submitters.some(
      (submitter) => submitter.opened_at || submitter.completed_at
    );
    requestStatus = hasActivity ? 'IN_PROGRESS' : 'SENT';
  } else {
    throw httpError(502, 'DOCUSEAL_RESPONSE_INVALID', 'DocuSeal returned an unsupported submission status');
  }

  if (!['SENT', 'IN_PROGRESS'].includes(requestStatus)) {
    signingUrls.clear();
  }
  return { requestStatus, signerStatuses, signingUrls };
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

async function refreshDocusealStatus({
  pool,
  storage,
  config,
  docuseal,
  identity,
  documentId
}) {
  const context = await inTenantTransaction(pool, identity, (client) =>
    getDocumentContext(client, identity.tenantId, documentId)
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
    submission = await docuseal.getSubmission(request.provider_reference);
  } catch (error) {
    if (error instanceof DocusealApiError) {
      throw httpError(502, 'DOCUSEAL_PROVIDER_FAILED', 'DocuSeal status could not be retrieved');
    }
    throw error;
  }
  const providerState = mapDocusealSubmission(submission, context.signers, docuseal);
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
    await inTenantTransaction(pool, identity, async (client) => {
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
          `UPDATE esign.signers SET signing_status = $3
            WHERE tenant_id = $1 AND id = $2`,
          [identity.tenantId, signerId, signerStatus]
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
    });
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

  const refreshed = await inTenantTransaction(pool, identity, (client) =>
    getDocumentContext(client, identity.tenantId, documentId)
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

export function createApp({ pool, storage, config, adapters = null }) {
  const app = express();
  const router = express.Router();
  const authenticate = requireIdentity(config);
  const allowedOrigins = new Set(config.allowedOrigins ?? []);

  app.disable('x-powered-by');
  app.use((req, res, next) => {
    const origin = req.get('origin');
    if (origin && allowedOrigins.has(origin)) {
      res.set('Access-Control-Allow-Origin', origin);
      res.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.set('Access-Control-Allow-Headers', 'Authorization, Content-Type');
      res.set('Vary', 'Origin');
    }
    if (req.method === 'OPTIONS') {
      if (!origin || !allowedOrigins.has(origin)) {
        res.status(403).end();
        return;
      }
      res.status(204).end();
      return;
    }
    next();
  });
  app.use(helmet());
  app.use(express.json({ limit: '1mb' }));

  app.get('/health', async (req, res, next) => {
    try {
      await pool.query('SELECT 1');
      res.json({ status: 'ok' });
    } catch (error) {
      next(error);
    }
  });

  router.use(authenticate);

  router.post('/documents', upload.single('file'), async (req, res, next) => {
    let storageKey;
    try {
      const title = typeof req.body.title === 'string' ? req.body.title.trim() : '';
      if (!title || title.length > 250) {
        throw httpError(400, 'INVALID_TITLE', 'title must contain 1 to 250 characters');
      }
      const externalReference = req.body.external_reference || null;
      if (externalReference && !UUID_PATTERN.test(externalReference)) {
        throw httpError(400, 'INVALID_EXTERNAL_REFERENCE', 'external_reference must be a UUID');
      }
      const pdfCheck = validatePdfUpload(req.file);
      if (!pdfCheck.valid) {
        throw httpError(400, pdfCheck.error, 'Upload a valid PDF document');
      }

      const { tenantId, actorId } = req.esignIdentity;
      const documentId = randomUUID();
      storageKey = `${tenantId}/${documentId}/original.pdf`;
      const originalSha256 = sha256(req.file.buffer);
      const uploadResult = await storage.from(config.storageBucket).upload(
        storageKey,
        req.file.buffer,
        { contentType: 'application/pdf', upsert: false }
      );
      if (uploadResult.error) {
        throw httpError(502, 'DOCUMENT_STORAGE_FAILED', 'The original PDF could not be stored');
      }

      try {
        const document = await inTenantTransaction(pool, req.esignIdentity, async (client) => {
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
        res.status(201).json(document);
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
    } catch (error) {
      next(error);
    }
  });

  router.get('/documents/:id', async (req, res, next) => {
    try {
      const documentId = requireUuid(req.params.id, 'document id');
      const document = await inTenantTransaction(pool, req.esignIdentity, async (client) => {
        const result = await client.query(
          `SELECT id, title, original_sha256, signed_sha256, mime_type,
                  status, created_by, created_at, completed_at
             FROM esign.documents
            WHERE tenant_id = $1 AND id = $2`,
          [req.esignIdentity.tenantId, documentId]
        );
        return result.rows[0];
      });
      if (!document) {
        throw httpError(404, 'DOCUMENT_NOT_FOUND', 'Document not found');
      }
      res.json(document);
    } catch (error) {
      next(error);
    }
  });

  router.post('/documents/:id/signers', async (req, res, next) => {
    try {
      const documentId = requireUuid(req.params.id, 'document id');
      const { signers, signing_order: signingOrder = 'SEQUENTIAL' } = req.body ?? {};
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

      const { tenantId } = req.esignIdentity;
      const result = await inTenantTransaction(pool, req.esignIdentity, async (client) => {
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
            (id, tenant_id, document_id, signature_level, signing_order)
           VALUES ($1, $2, $3, 'SES', $4)`,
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
      res.status(201).json(result);
    } catch (error) {
      next(error);
    }
  });

  router.post('/documents/:id/send', async (req, res, next) => {
    let reservation;
    try {
      const docuseal = adapters?.docuseal;
      if (!docuseal) return unavailableIntegration(res);
      const documentId = requireUuid(req.params.id, 'document id');
      reservation = await inTenantTransaction(pool, req.esignIdentity, async (client) => {
        const document = await client.query(
          `SELECT id, title, status, original_storage_key, original_sha256
             FROM esign.documents
            WHERE tenant_id = $1 AND id = $2
            FOR UPDATE`,
          [req.esignIdentity.tenantId, documentId]
        );
        if (!document.rows[0]) {
          throw httpError(404, 'DOCUMENT_NOT_FOUND', 'Document not found');
        }
        if (document.rows[0].status !== 'DRAFT') {
          throw httpError(409, 'DOCUMENT_NOT_DRAFT', 'Only draft documents can be sent');
        }
        const signingRequest = await client.query(
          `SELECT id, signing_order, status
             FROM esign.signing_requests
            WHERE tenant_id = $1 AND document_id = $2 AND status = 'DRAFT'
            ORDER BY created_at DESC
            LIMIT 1
            FOR UPDATE`,
          [req.esignIdentity.tenantId, documentId]
        );
        if (!signingRequest.rows[0]) {
          throw httpError(409, 'SIGNING_REQUEST_REQUIRED', 'Add signers before sending');
        }
        const signerRows = await client.query(
          `SELECT id, name, email, role, signing_order
             FROM esign.signers
            WHERE tenant_id = $1 AND request_id = $2
            ORDER BY signing_order, id`,
          [req.esignIdentity.tenantId, signingRequest.rows[0].id]
        );
        if (!signerRows.rows.length) {
          throw httpError(409, 'SIGNERS_REQUIRED', 'Add at least one signer before sending');
        }
        await client.query(
          `UPDATE esign.signing_requests SET status = 'SUBMITTING'
            WHERE tenant_id = $1 AND id = $2`,
          [req.esignIdentity.tenantId, signingRequest.rows[0].id]
        );
        await client.query(
          `UPDATE esign.documents SET status = 'IN_PROGRESS'
            WHERE tenant_id = $1 AND id = $2`,
          [req.esignIdentity.tenantId, documentId]
        );
        await appendAudit(client, {
          tenantId: req.esignIdentity.tenantId,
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
        await inTenantTransaction(pool, req.esignIdentity, async (client) => {
          await client.query(
            `UPDATE esign.signing_requests SET status = 'DRAFT'
              WHERE tenant_id = $1 AND id = $2 AND status = 'SUBMITTING'`,
            [req.esignIdentity.tenantId, reservation.request.id]
          );
          await client.query(
            `UPDATE esign.documents SET status = 'DRAFT'
              WHERE tenant_id = $1 AND id = $2`,
            [req.esignIdentity.tenantId, documentId]
          );
          await appendAudit(client, {
            tenantId: req.esignIdentity.tenantId,
            documentId,
            requestId: reservation.request.id,
            eventType: 'DOCUSEAL_SUBMISSION_PREPARATION_FAILED',
            eventData: { code: error.code ?? 'DOCUMENT_PREPARATION_FAILED' }
          });
        });
        throw error;
      }

      let submission;
      try {
        submission = await docuseal.createSubmission({
          name: reservation.document.title,
          fileName: `${documentId}.pdf`,
          pdf: originalPdf,
          signingOrder: reservation.request.signing_order,
          submitters: reservation.signers.map((signer) => ({
            id: signer.id,
            name: signer.name,
            email: signer.email,
            role: signer.role,
            signingOrder: signer.signing_order
          }))
        });
      } catch (error) {
        const mayHaveCreated = error.mayHaveCreated === true;
        await inTenantTransaction(pool, req.esignIdentity, async (client) => {
          await client.query(
            `UPDATE esign.signing_requests SET status = $3
              WHERE tenant_id = $1 AND id = $2 AND status = 'SUBMITTING'`,
            [req.esignIdentity.tenantId, reservation.request.id, mayHaveCreated ? 'UNKNOWN' : 'DRAFT']
          );
          await client.query(
            `UPDATE esign.documents SET status = $3
              WHERE tenant_id = $1 AND id = $2`,
            [req.esignIdentity.tenantId, documentId, mayHaveCreated ? 'IN_PROGRESS' : 'DRAFT']
          );
          await appendAudit(client, {
            tenantId: req.esignIdentity.tenantId,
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
        throw httpError(
          mayHaveCreated ? 503 : 502,
          mayHaveCreated ? 'DOCUSEAL_SUBMISSION_OUTCOME_UNKNOWN' : 'DOCUSEAL_SUBMISSION_FAILED',
          mayHaveCreated
            ? 'DocuSeal may have created the submission; do not retry automatically'
            : 'DocuSeal did not create the submission'
        );
      }

      try {
        await inTenantTransaction(pool, req.esignIdentity, async (client) => {
          const current = await client.query(
            `SELECT status FROM esign.signing_requests
              WHERE tenant_id = $1 AND id = $2 FOR UPDATE`,
            [req.esignIdentity.tenantId, reservation.request.id]
          );
          if (current.rows[0]?.status !== 'SUBMITTING') {
            throw httpError(409, 'SIGNING_REQUEST_CHANGED', 'The signing request changed during submission');
          }
          await client.query(
            `UPDATE esign.signing_requests
                SET status = 'SENT', provider = 'DOCUSEAL', provider_reference = $3
              WHERE tenant_id = $1 AND id = $2`,
            [req.esignIdentity.tenantId, reservation.request.id, String(submission.id)]
          );
          await client.query(
            `UPDATE esign.documents SET status = 'SENT'
              WHERE tenant_id = $1 AND id = $2`,
            [req.esignIdentity.tenantId, documentId]
          );
          await appendAudit(client, {
            tenantId: req.esignIdentity.tenantId,
            documentId,
            requestId: reservation.request.id,
            eventType: 'DOCUSEAL_SUBMISSION_CREATED',
            eventData: { providerSubmissionId: String(submission.id) }
          });
        });
      } catch (error) {
        try {
          await inTenantTransaction(pool, req.esignIdentity, async (client) => {
            await client.query(
              `UPDATE esign.signing_requests
                  SET status = 'UNKNOWN', provider = 'DOCUSEAL', provider_reference = $3
                WHERE tenant_id = $1 AND id = $2 AND status = 'SUBMITTING'`,
              [req.esignIdentity.tenantId, reservation.request.id, String(submission.id)]
            );
            await client.query(
              `UPDATE esign.documents SET status = 'IN_PROGRESS'
                WHERE tenant_id = $1 AND id = $2`,
              [req.esignIdentity.tenantId, documentId]
            );
          });
        } catch (stateError) {
          console.error('Failed to persist DocuSeal submission reference:', stateError);
        }
        throw httpError(
          503,
          'DOCUSEAL_SUBMISSION_STATE_UNKNOWN',
          'DocuSeal created the submission but local state could not be confirmed; do not retry'
        );
      }

      let submissionForLinks = submission;
      let links;
      try {
        links = mapDocusealSubmission(submissionForLinks, reservation.signers, docuseal).signingUrls;
        if (links.size === 0) {
          submissionForLinks = await docuseal.getSubmission(String(submission.id));
          links = mapDocusealSubmission(submissionForLinks, reservation.signers, docuseal).signingUrls;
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

      res.status(201).json({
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
      });
    } catch (error) {
      next(error);
    }
  });

  router.get('/documents/:id/status', async (req, res, next) => {
    try {
      const documentId = requireUuid(req.params.id, 'document id');
      const context = await refreshDocusealStatus({
        pool,
        storage,
        config,
        docuseal: adapters?.docuseal ?? null,
        identity: req.esignIdentity,
        documentId
      });
      res.json(publicStatus(context));
    } catch (error) {
      next(error);
    }
  });

  router.get('/documents/by-reference/:reference/status', async (req, res, next) => {
    try {
      const reference = requireUuid(req.params.reference, 'external reference');
      const documentId = await inTenantTransaction(pool, req.esignIdentity, async (client) => {
        const result = await client.query(
          `SELECT id
             FROM esign.documents
            WHERE tenant_id = $1 AND external_reference = $2`,
          [req.esignIdentity.tenantId, reference]
        );
        return result.rows[0]?.id;
      });
      if (!documentId) {
        throw httpError(404, 'DOCUMENT_NOT_FOUND', 'No eSign document exists for this contract');
      }
      const context = await refreshDocusealStatus({
        pool,
        storage,
        config,
        docuseal: adapters?.docuseal ?? null,
        identity: req.esignIdentity,
        documentId
      });
      res.json(publicStatus(context));
    } catch (error) {
      next(error);
    }
  });

  router.get('/documents/:id/audit', async (req, res, next) => {
    try {
      const documentId = requireUuid(req.params.id, 'document id');
      const events = await inTenantTransaction(pool, req.esignIdentity, async (client) => {
        const exists = await client.query(
          'SELECT 1 FROM esign.documents WHERE tenant_id = $1 AND id = $2',
          [req.esignIdentity.tenantId, documentId]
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
          [req.esignIdentity.tenantId, documentId]
        );
        return result.rows;
      });
      res.json({ events });
    } catch (error) {
      next(error);
    }
  });

  router.get('/documents/:id/download', async (req, res, next) => {
    try {
      const documentId = requireUuid(req.params.id, 'document id');
      await refreshDocusealStatus({
        pool,
        storage,
        config,
        docuseal: adapters?.docuseal ?? null,
        identity: req.esignIdentity,
        documentId
      });
      const document = await inTenantTransaction(pool, req.esignIdentity, async (client) => {
        const result = await client.query(
          `SELECT signed_storage_key, signed_sha256, status
             FROM esign.documents
            WHERE tenant_id = $1 AND id = $2`,
          [req.esignIdentity.tenantId, documentId]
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
      res.type('application/pdf');
      res.set('Cache-Control', 'no-store');
      res.set('Content-Disposition', `attachment; filename="${documentId}.pdf"`);
      res.send(pdf);
    } catch (error) {
      next(error);
    }
  });

  app.use('/api/v1/esign', router);
  app.use((req, res) => res.status(404).json({ error: 'NOT_FOUND' }));
  app.use((error, req, res, next) => {
    if (res.headersSent) {
      next(error);
      return;
    }
    if (error instanceof multer.MulterError) {
      const tooLarge = error.code === 'LIMIT_FILE_SIZE';
      res.status(tooLarge ? 413 : 400).json({
        error: tooLarge ? 'FILE_TOO_LARGE' : 'INVALID_UPLOAD',
        message: tooLarge ? 'PDF uploads are limited to 25 MB' : 'The upload could not be accepted'
      });
      return;
    }
    if (error.status) {
      res.status(error.status).json({ error: error.code, message: error.message });
      return;
    }
    console.error('eSign API request failed:', error);
    res.status(500).json({ error: 'INTERNAL_ERROR', message: 'The request could not be completed' });
  });

  return app;
}
