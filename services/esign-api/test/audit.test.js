import test from 'node:test';
import assert from 'node:assert/strict';
import { createAuditHash } from '../src/audit.js';

test('audit hashes are stable when JSON object key order differs', () => {
  const first = createAuditHash(null, {
    eventType: 'DOCUMENT_CREATED',
    eventData: { title: 'Contract', hash: 'abc' }
  });
  const second = createAuditHash(null, {
    eventData: { hash: 'abc', title: 'Contract' },
    eventType: 'DOCUMENT_CREATED'
  });

  assert.equal(first, second);
  assert.match(first, /^[a-f0-9]{64}$/);
});

test('audit hash links change when the prior event hash changes', () => {
  const event = { eventType: 'SIGNERS_ADDED', eventData: { count: 1 } };

  assert.notEqual(createAuditHash(null, event), createAuditHash('a'.repeat(64), event));
});
