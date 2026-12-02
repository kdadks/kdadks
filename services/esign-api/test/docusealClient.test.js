import test from 'node:test';
import assert from 'node:assert/strict';
import { DocusealApiError, DocusealClient } from '../src/adapters/docusealClient.js';

const apiKey = 'sandbox-api-key';
const signerId = '30303030-3030-4030-8030-303030303030';

test('DocuSeal PDF submissions set expiry, idempotency and optional email 2FA', async () => {
  let request;
  const client = new DocusealClient({
    baseUrl: 'https://api.docuseal.com',
    apiKey,
    fetchImpl: async (url, options) => {
      request = { url, options, body: JSON.parse(options.body) };
      return new Response(JSON.stringify({
        id: 123,
        status: 'pending',
        submitters: [{ external_id: signerId, status: 'sent' }]
      }), { status: 201 });
    }
  });

  const result = await client.createSubmission({
    name: 'Contract',
    fileName: 'contract.pdf',
    pdf: Buffer.from('%PDF-1.7\n'),
    signingOrder: 'SEQUENTIAL',
    idempotencyKey: '70707070-7070-4070-8070-707070707070',
    expiresAt: '2027-01-01T00:00:00.000Z',
    submitters: [{
      id: signerId,
      name: 'Test Signer',
      email: 'signer@example.test',
      role: 'Signer1',
      signingOrder: 1,
      requireEmail2fa: true
    }]
  });

  assert.equal(result.id, 123);
  assert.equal(request.url, 'https://api.docuseal.com/submissions/pdf');
  assert.equal(request.options.headers['X-Auth-Token'], apiKey);
  assert.equal(request.options.headers['Idempotency-Key'], '70707070-7070-4070-8070-707070707070');
  assert.equal(request.body.send_email, false);
  assert.equal(request.body.order, 'preserved');
  assert.equal(request.body.expire_at, '2027-01-01T00:00:00.000Z');
  assert.equal(request.body.documents[0].file, Buffer.from('%PDF-1.7\n').toString('base64'));
  assert.deepEqual(request.body.submitters, [{
    name: 'Test Signer',
    email: 'signer@example.test',
    role: 'Signer1',
    order: 0,
    external_id: signerId,
    require_email_2fa: true,
    send_email: false
  }]);
});

test('parallel DocuSeal submissions request simultaneous signing', async () => {
  let body;
  const client = new DocusealClient({
    baseUrl: 'https://api.docuseal.com',
    apiKey,
    fetchImpl: async (_url, options) => {
      body = JSON.parse(options.body);
      return new Response(JSON.stringify({ id: 124, submitters: [] }), { status: 201 });
    }
  });

  await client.createSubmission({
    name: 'Parallel contract',
    fileName: 'contract.pdf',
    pdf: Buffer.from('%PDF-1.7\n'),
    signingOrder: 'PARALLEL',
    submitters: []
  });

  assert.equal(body.order, 'random');
});

test('ambiguous DocuSeal create failures are marked as potentially created', async () => {
  const client = new DocusealClient({
    baseUrl: 'https://api.docuseal.com',
    apiKey,
    fetchImpl: async () => new Response('upstream failure', { status: 500 })
  });

  await assert.rejects(
    client.createSubmission({
      name: 'Contract',
      fileName: 'contract.pdf',
      pdf: Buffer.from('%PDF-1.7\n'),
      signingOrder: 'SEQUENTIAL',
      submitters: []
    }),
    (error) => {
      assert.ok(error instanceof DocusealApiError);
      assert.equal(error.mayHaveCreated, true);
      assert.equal(error.statusCode, 500);
      return true;
    }
  );
});

test('DocuSeal download refuses URLs outside the configured provider domain', async () => {
  let called = false;
  const client = new DocusealClient({
    baseUrl: 'https://api.docuseal.com',
    apiKey,
    fetchImpl: async () => {
      called = true;
      return new Response('%PDF-1.7\n');
    }
  });

  await assert.rejects(
    client.downloadDocument('https://attacker.example/document.pdf'),
    /outside the configured provider/
  );
  assert.equal(called, false);
});

test('DocuSeal signer slugs can restore links after a notification retry', () => {
  const client = new DocusealClient({
    baseUrl: 'https://api.docuseal.com',
    apiKey
  });

  assert.equal(
    client.getSigningUrl({ slug: 'opaque_slug-123' }),
    'https://docuseal.com/s/opaque_slug-123'
  );
  assert.equal(
    client.getSigningUrl({ embed_src: 'https://attacker.example/phishing' }),
    null
  );
});
