import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  handler,
  normalizeInboundEmailPayload,
  decodeAttachmentContent,
  isAuthorized,
} = require('../netlify/functions/inbound-email.js');

test('normalizes Microsoft Graph / Power Automate email and attachment fields', () => {
  const email = normalizeInboundEmailPayload({
    from: { emailAddress: { address: 'vendor@example.com' } },
    toRecipients: [{ emailAddress: { address: 'contact@kdadks.com' } }],
    subject: 'Invoice',
    receivedDateTime: '2026-11-21T12:00:00Z',
    body: { contentType: 'text', content: 'Please see attached.' },
    attachments: [{
      name: 'invoice.pdf',
      contentType: 'application/pdf',
      contentBytes: 'SGVsbG8=',
    }],
  });

  assert.equal(email.from, 'vendor@example.com');
  assert.equal(email.to, 'contact@kdadks.com');
  assert.equal(email.textBody, 'Please see attached.');
  assert.deepEqual(email.attachments, [{
    filename: 'invoice.pdf',
    content: 'SGVsbG8=',
    contentType: 'application/pdf',
  }]);
});

test('normalizes the existing flat JSON attachment payload', () => {
  const email = normalizeInboundEmailPayload({
    from: 'sender@example.com',
    attachments: [{ filename: 'scan.png', content: 'AQID', contentType: 'image/png' }],
  });

  assert.equal(email.from, 'sender@example.com');
  assert.equal(email.attachments[0].filename, 'scan.png');
  assert.deepEqual(decodeAttachmentContent(email.attachments[0].content), Buffer.from([1, 2, 3]));
});

test('rejects attachments without base64 content instead of creating empty files', () => {
  assert.throws(
    () => normalizeInboundEmailPayload({ attachments: [{ name: 'empty.pdf' }] }),
    /missing base64 content/
  );
  assert.throws(() => decodeAttachmentContent('not base64!'), /not valid base64/);
});

test('requires a matching webhook secret', () => {
  assert.equal(
    isAuthorized({ headers: { authorization: 'Bearer correct-secret' } }, 'correct-secret'),
    true
  );
  assert.equal(
    isAuthorized({ headers: { 'X-Inbound-Email-Secret': 'wrong-secret' } }, 'correct-secret'),
    false
  );
});

test('rejects webhook requests without the configured secret', async () => {
  const originalSecret = process.env.INBOUND_EMAIL_WEBHOOK_SECRET;
  process.env.INBOUND_EMAIL_WEBHOOK_SECRET = 'configured-secret';

  try {
    const response = await handler({
      httpMethod: 'POST',
      headers: {},
      body: JSON.stringify({ attachments: [] }),
    });
    assert.equal(response.statusCode, 401);
  } finally {
    if (originalSecret === undefined) delete process.env.INBOUND_EMAIL_WEBHOOK_SECRET;
    else process.env.INBOUND_EMAIL_WEBHOOK_SECRET = originalSecret;
  }
});
