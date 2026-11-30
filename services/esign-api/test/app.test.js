import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { SignJWT } from 'jose';
import { createApp } from '../src/app.js';

const jwtSecret = 'test-secret-with-more-than-thirty-two-bytes';
const tenantId = '10101010-1010-4010-8010-101010101010';
const actorId = '20202020-2020-4020-8020-202020202020';
const documentId = '40404040-4040-4040-8040-404040404040';
const requestId = '50505050-5050-4050-8050-505050505050';
const signerId = '30303030-3030-4030-8030-303030303030';
const secondSignerId = '60606060-6060-4060-8060-606060606060';
const originalPdf = Buffer.from('%PDF-1.7\noriginal');
const originalSha256 = createHash('sha256').update(originalPdf).digest('hex');

async function createToken(claims = {}, lifetime = '1m') {
  return new SignJWT({ tenant_id: tenantId, ...claims })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(actorId)
    .setIssuedAt()
    .setIssuer('https://test.example')
    .setAudience('kdadks-esign-api')
    .setExpirationTime(lifetime)
    .sign(new TextEncoder().encode(jwtSecret));
}

function createPool(query) {
  const client = {
    query: async (sql, values = []) => query(sql, values),
    release() {}
  };
  return {
    query: async () => ({ rows: [{ '?column?': 1 }] }),
    connect: async () => client
  };
}

async function withServer(run, { pool, storage = {}, adapters = null, allowedOrigins = [] } = {}) {
  const app = createApp({
    pool: pool ?? createPool(async () => ({ rows: [], rowCount: 0 })),
    storage,
    adapters,
    config: {
      jwtSecret,
      jwtIssuer: 'https://test.example',
      jwtAudience: 'kdadks-esign-api',
      storageBucket: 'test-bucket',
      allowedOrigins
    }
  });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    await run(`http://127.0.0.1:${server.address().port}`);
  } finally {
    server.closeAllConnections();
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  }
}

test('document API rejects requests without a trusted backend JWT', async () => {
  await withServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/v1/esign/documents/${documentId}`);
    assert.equal(response.status, 401);
    assert.equal((await response.json()).error, 'AUTHENTICATION_REQUIRED');
  });
});

test('tenant-scoped routes reject tokens with malformed tenant claims', async () => {
  const token = await createToken({ tenant_id: 'not-a-uuid' });
  await withServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/v1/esign/documents/${documentId}`, {
      headers: { authorization: `Bearer ${token}` }
    });
    assert.equal(response.status, 401);
    assert.equal((await response.json()).error, 'INVALID_TOKEN');
  });
});

test('tenant-scoped routes reject backend tokens with excessive lifetime', async () => {
  const token = await createToken({}, '16m');
  await withServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/v1/esign/documents/${documentId}`, {
      headers: { authorization: `Bearer ${token}` }
    });
    assert.equal(response.status, 401);
    assert.equal((await response.json()).error, 'INVALID_TOKEN');
  });
});

test('DocuSeal send fails closed when the provider is not configured', async () => {
  const token = await createToken();
  await withServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/v1/esign/documents/${documentId}/send`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}` }
    });
    assert.equal(response.status, 503);
    assert.equal((await response.json()).error, 'INTEGRATION_NOT_CONFIGURED');
  });
});

test('send creates a DocuSeal submission and returns signer links without inviting by email', async () => {
  const state = { requestStatus: 'DRAFT' };
  const docusealCalls = [];
  const pool = createPool(async (sql, values) => {
    if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK' || sql.includes('set_config')) {
      return { rows: [], rowCount: 0 };
    }
    if (sql.includes('SELECT id, title, status, original_storage_key')) {
      return {
        rows: [{
          id: documentId,
          title: 'Test contract',
          status: 'DRAFT',
          original_storage_key: `${tenantId}/${documentId}/original.pdf`,
          original_sha256: originalSha256
        }],
        rowCount: 1
      };
    }
    if (sql.includes('SELECT id, signing_order, status')) {
      return {
        rows: [{ id: requestId, signing_order: 'SEQUENTIAL', status: state.requestStatus }],
        rowCount: 1
      };
    }
    if (sql.includes('SELECT status FROM esign.signing_requests')) {
      return { rows: [{ status: state.requestStatus }], rowCount: 1 };
    }
    if (sql.includes('SELECT id, name, email, role, signing_order')) {
      return {
        rows: [
          {
            id: signerId,
            name: 'Test Signer',
            email: 'signer@example.test',
            role: 'Signer1',
            signing_order: 1
          },
          {
            id: secondSignerId,
            name: 'Second Signer',
            email: 'second@example.test',
            role: 'Signer2',
            signing_order: 2
          }
        ],
        rowCount: 2
      };
    }
    if (sql.includes('SELECT id FROM esign.documents')) {
      return { rows: [{ id: documentId }], rowCount: 1 };
    }
    if (sql.includes('SELECT event_hash FROM esign.audit_logs')) {
      return { rows: [], rowCount: 0 };
    }
    if (sql.includes("SET status = 'SUBMITTING'")) {
      state.requestStatus = 'SUBMITTING';
    }
    if (sql.includes("SET status = 'SENT'")) {
      state.requestStatus = 'SENT';
    }
    return { rows: [], rowCount: 1 };
  });
  const storage = {
    from: () => ({
      download: async () => ({
        data: { arrayBuffer: async () => Uint8Array.from(originalPdf).buffer },
        error: null
      })
    })
  };
  const docuseal = {
    async createSubmission(input) {
      docusealCalls.push(input);
      return {
        id: 987,
        status: 'pending',
        submitters: [
          {
            external_id: signerId,
            status: 'sent',
            sent_at: '2026-11-30T00:00:00.000Z',
            embed_src: 'https://docuseal.com/s/opaque-signer-token'
          },
          {
            external_id: secondSignerId,
            status: 'pending',
            embed_src: 'https://docuseal.com/s/second-signer-token'
          }
        ]
      };
    },
    isAllowedDocumentUrl: (url) => url.startsWith('https://docuseal.com/'),
    getSigningUrl: (submitter) => submitter.embed_src
  };
  const token = await createToken();

  await withServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/v1/esign/documents/${documentId}/send`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}` }
    });
    assert.equal(response.status, 201);
    assert.deepEqual(await response.json(), {
      request_id: requestId,
      provider: 'DOCUSEAL',
      status: 'SENT',
      notification_required: true,
      signers: [{
        id: signerId,
        name: 'Test Signer',
        email: 'signer@example.test',
        role: 'Signer1',
        signing_url: 'https://docuseal.com/s/opaque-signer-token'
      }]
    });
  }, { pool, storage, adapters: { docuseal } });

  assert.equal(docusealCalls.length, 1);
  assert.equal(docusealCalls[0].signingOrder, 'SEQUENTIAL');
  assert.equal(docusealCalls[0].submitters[0].role, 'Signer1');
  assert.equal(docusealCalls[0].submitters[1].role, 'Signer2');
  assert.equal(docusealCalls[0].submitters.length, 2);
});

test('ambiguous DocuSeal submission creation is not automatically retried', async () => {
  const state = { requestStatus: 'DRAFT', documentStatus: 'DRAFT', auditCount: 0 };
  let createCalls = 0;
  const pool = createPool(async (sql, values) => {
    if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK' || sql.includes('set_config')) {
      return { rows: [], rowCount: 0 };
    }
    if (sql.includes('SELECT id, title, status, original_storage_key')) {
      return {
        rows: [{
          id: documentId,
          title: 'Test contract',
          status: state.documentStatus,
          original_storage_key: `${tenantId}/${documentId}/original.pdf`,
          original_sha256: originalSha256
        }],
        rowCount: 1
      };
    }
    if (sql.includes('SELECT id, signing_order, status')) {
      return {
        rows: [{ id: requestId, signing_order: 'SEQUENTIAL', status: state.requestStatus }],
        rowCount: 1
      };
    }
    if (sql.includes('SELECT id, name, email, role, signing_order')) {
      return {
        rows: [{
          id: signerId,
          name: 'Test Signer',
          email: 'signer@example.test',
          role: 'Signer1',
          signing_order: 1
        }],
        rowCount: 1
      };
    }
    if (sql.includes('SELECT id FROM esign.documents')) {
      return { rows: [{ id: documentId }], rowCount: 1 };
    }
    if (sql.includes('SELECT event_hash FROM esign.audit_logs')) {
      return { rows: [], rowCount: 0 };
    }
    if (sql.includes('INSERT INTO esign.audit_logs')) {
      state.auditCount += 1;
    }
    if (sql.includes("SET status = 'SUBMITTING'")) {
      state.requestStatus = 'SUBMITTING';
    } else if (sql.includes('UPDATE esign.signing_requests SET status = $3')) {
      state.requestStatus = values[2];
    }
    if (sql.includes("UPDATE esign.documents SET status = 'IN_PROGRESS'")) {
      state.documentStatus = 'IN_PROGRESS';
    } else if (sql.includes('UPDATE esign.documents SET status = $3')) {
      state.documentStatus = values[2];
    }
    return { rows: [], rowCount: 1 };
  });
  const storage = {
    from: () => ({
      download: async () => ({
        data: { arrayBuffer: async () => Uint8Array.from(originalPdf).buffer },
        error: null
      })
    })
  };
  const docuseal = {
    async createSubmission() {
      createCalls += 1;
      const error = new Error('upstream failure');
      error.statusCode = 500;
      error.mayHaveCreated = true;
      throw error;
    }
  };
  const token = await createToken();

  await withServer(async (baseUrl) => {
    const first = await fetch(`${baseUrl}/api/v1/esign/documents/${documentId}/send`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}` }
    });
    assert.equal(first.status, 503);
    assert.equal((await first.json()).error, 'DOCUSEAL_SUBMISSION_OUTCOME_UNKNOWN');

    const retry = await fetch(`${baseUrl}/api/v1/esign/documents/${documentId}/send`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}` }
    });
    assert.equal(retry.status, 409);
    assert.equal((await retry.json()).error, 'DOCUMENT_NOT_DRAFT');
  }, { pool, storage, adapters: { docuseal } });

  assert.equal(createCalls, 1);
  assert.equal(state.requestStatus, 'UNKNOWN');
  assert.equal(state.documentStatus, 'IN_PROGRESS');
});

test('completed DocuSeal submissions are copied to private storage before download', async () => {
  const signedPdf = Buffer.from('%PDF-1.7\ncompleted');
  const document = {
    id: documentId,
    title: 'Test contract',
    document_status: 'SENT',
    created_at: '2026-11-30T00:00:00.000Z',
    completed_at: null,
    original_storage_key: `${tenantId}/${documentId}/original.pdf`,
    original_sha256: originalSha256,
    signed_storage_key: null,
    signed_sha256: null
  };
  const request = {
    id: requestId,
    request_status: 'SENT',
    signature_level: 'SES',
    signing_order: 'SEQUENTIAL',
    provider: 'DOCUSEAL',
    provider_reference: '987',
    expires_at: null,
    request_created_at: '2026-11-30T00:00:00.000Z'
  };
  const signer = {
    id: signerId,
    name: 'Test Signer',
    email: 'signer@example.test',
    role: 'Signer1',
    signing_order: 1,
    identity_status: 'PENDING',
    signing_status: 'PENDING'
  };
  const storedFiles = new Map([[document.original_storage_key, originalPdf]]);
  const state = { auditEvents: [] };
  const pool = createPool(async (sql, values) => {
    if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK' || sql.includes('set_config')) {
      return { rows: [], rowCount: 0 };
    }
    if (sql.includes('SELECT d.id, d.title, d.status AS document_status')) {
      return {
        rows: [{
          ...document,
          request_id: request.id,
          request_status: request.request_status,
          signature_level: request.signature_level,
          signing_order: request.signing_order,
          provider: request.provider,
          provider_reference: request.provider_reference,
          expires_at: request.expires_at,
          request_created_at: request.request_created_at
        }],
        rowCount: 1
      };
    }
    if (sql.includes('SELECT id, name, email, role, signing_order, signing_status')) {
      return { rows: [{ ...signer }], rowCount: 1 };
    }
    if (sql.includes('SELECT id FROM esign.documents')) {
      return { rows: [{ id: documentId }], rowCount: 1 };
    }
    if (sql.includes('SELECT event_hash FROM esign.audit_logs')) {
      const last = state.auditEvents.at(-1);
      return { rows: last ? [{ event_hash: last.event_hash }] : [], rowCount: last ? 1 : 0 };
    }
    if (sql.includes('INSERT INTO esign.audit_logs')) {
      state.auditEvents.push({
        previous_hash: values[6],
        event_hash: values[7],
        event_type: values[4]
      });
      return { rows: [], rowCount: 1 };
    }
    if (sql.includes('UPDATE esign.signers SET signing_status')) {
      signer.signing_status = values[2];
      return { rows: [], rowCount: 1 };
    }
    if (sql.includes('UPDATE esign.signing_requests SET status = $3')) {
      request.request_status = values[2];
      return { rows: [], rowCount: 1 };
    }
    if (sql.includes('UPDATE esign.documents') && sql.includes('signed_storage_key = COALESCE')) {
      document.document_status = values[2];
      document.signed_storage_key = values[3] ?? document.signed_storage_key;
      document.signed_sha256 = values[4] ?? document.signed_sha256;
      document.completed_at = values[2] === 'COMPLETED'
        ? '2026-11-30T00:01:00.000Z'
        : null;
      return { rows: [], rowCount: 1 };
    }
    if (sql.includes('SELECT signed_storage_key, signed_sha256, status')) {
      return {
        rows: [{
          signed_storage_key: document.signed_storage_key,
          signed_sha256: document.signed_sha256,
          status: document.document_status
        }],
        rowCount: 1
      };
    }
    return { rows: [], rowCount: 0 };
  });
  const storage = {
    from: () => ({
      upload: async (key, bytes) => {
        storedFiles.set(key, Buffer.from(bytes));
        return { error: null };
      },
      download: async (key) => ({
        data: storedFiles.has(key)
          ? { arrayBuffer: async () => Uint8Array.from(storedFiles.get(key)).buffer }
          : null,
        error: storedFiles.has(key) ? null : new Error('not found')
      }),
      remove: async (keys) => {
        for (const key of keys) storedFiles.delete(key);
        return { error: null };
      }
    })
  };
  let submissionReads = 0;
  let documentReads = 0;
  const docuseal = {
    async getSubmission() {
      submissionReads += 1;
      return {
        id: 987,
        status: 'completed',
        submitters: [{
          external_id: signerId,
          status: 'completed',
          completed_at: '2026-11-30T00:01:00.000Z'
        }]
      };
    },
    async getSubmissionDocuments() {
      documentReads += 1;
      return { documents: [{ url: 'https://docuseal.com/file/signed.pdf' }] };
    },
    async downloadDocument(url) {
      assert.equal(url, 'https://docuseal.com/file/signed.pdf');
      return signedPdf;
    },
    isAllowedDocumentUrl: () => true,
    getSigningUrl: () => null
  };
  const token = await createToken();

  await withServer(async (baseUrl) => {
    const statusResponse = await fetch(
      `${baseUrl}/api/v1/esign/documents/${documentId}/status`,
      { headers: { authorization: `Bearer ${token}` } }
    );
    assert.equal(statusResponse.status, 200);
    const status = await statusResponse.json();
    assert.equal(status.status, 'COMPLETED');
    assert.equal(status.signers[0].signing_status, 'SIGNED');
    assert.equal(status.signers[0].signing_url, undefined);
    assert.equal(status.signing_request.status, 'COMPLETED');

    const downloadResponse = await fetch(
      `${baseUrl}/api/v1/esign/documents/${documentId}/download`,
      { headers: { authorization: `Bearer ${token}` } }
    );
    assert.equal(downloadResponse.status, 200);
    assert.equal(downloadResponse.headers.get('content-type'), 'application/pdf');
    assert.deepEqual(Buffer.from(await downloadResponse.arrayBuffer()), signedPdf);
  }, { pool, storage, adapters: { docuseal } });

  assert.equal(submissionReads, 1);
  assert.equal(documentReads, 1);
  assert.equal(document.document_status, 'COMPLETED');
  assert.ok(document.signed_storage_key);
  assert.equal(document.signed_sha256, createHash('sha256').update(signedPdf).digest('hex'));
});

test('the removed direct signer-completion route is not exposed', async () => {
  const token = await createToken();
  await withServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/v1/esign/signing/${signerId}/complete`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}` }
    });
    assert.equal(response.status, 404);
    assert.equal((await response.json()).error, 'NOT_FOUND');
  });
});

test('contract-reference status lookup is registered and tenant-scoped', async () => {
  const token = await createToken();
  let contextTenant;
  const pool = createPool(async (sql, values) => {
    if (sql.includes("set_config('app.tenant_id'")) contextTenant = values[0];
    if (sql.includes('FROM esign.documents')) return { rows: [], rowCount: 0 };
    return { rows: [], rowCount: 0 };
  });
  await withServer(async (baseUrl) => {
    const response = await fetch(
      `${baseUrl}/api/v1/esign/documents/by-reference/${documentId}/status`,
      { headers: { authorization: `Bearer ${token}` } }
    );
    assert.equal(response.status, 404);
    assert.equal((await response.json()).error, 'DOCUMENT_NOT_FOUND');
    assert.equal(contextTenant, tenantId);
  }, { pool });
});

test('CORS allows configured Admin origins and rejects unconfigured origins', async () => {
  await withServer(async (baseUrl) => {
    const allowed = await fetch(`${baseUrl}/api/v1/esign/documents`, {
      method: 'OPTIONS',
      headers: {
        origin: 'https://admin.example.test',
        'access-control-request-method': 'POST'
      }
    });
    assert.equal(allowed.status, 204);
    assert.equal(allowed.headers.get('access-control-allow-origin'), 'https://admin.example.test');

    const rejected = await fetch(`${baseUrl}/api/v1/esign/documents`, {
      method: 'OPTIONS',
      headers: {
        origin: 'https://untrusted.example.test',
        'access-control-request-method': 'POST'
      }
    });
    assert.equal(rejected.status, 403);
  }, { allowedOrigins: ['https://admin.example.test'] });
});
