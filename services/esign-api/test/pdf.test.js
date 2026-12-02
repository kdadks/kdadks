import test from 'node:test';
import assert from 'node:assert/strict';
import { sha256, validatePdfUpload } from '../src/pdf.js';

test('PDF upload validation requires the PDF content type and file signature', () => {
  assert.deepEqual(validatePdfUpload(undefined), {
    valid: false,
    error: 'PDF_FILE_REQUIRED'
  });
  assert.deepEqual(validatePdfUpload({
    mimetype: 'text/plain',
    buffer: Buffer.from('%PDF-1.7')
  }), {
    valid: false,
    error: 'PDF_CONTENT_TYPE_REQUIRED'
  });
  assert.deepEqual(validatePdfUpload({
    mimetype: 'application/pdf',
    buffer: Buffer.from('not a PDF')
  }), {
    valid: false,
    error: 'PDF_SIGNATURE_INVALID'
  });
  assert.deepEqual(validatePdfUpload({
    mimetype: 'application/pdf',
    buffer: { length: 25 * 1024 * 1024 + 1 }
  }), {
    valid: false,
    error: 'PDF_FILE_TOO_LARGE'
  });
  assert.deepEqual(validatePdfUpload({
    mimetype: 'application/pdf',
    buffer: Buffer.from('%PDF-1.7')
  }), { valid: true });
});

test('document digest is a lowercase SHA-256 hex string', () => {
  assert.equal(
    sha256(Buffer.from('document')),
    '43cc23fa52b87b4cc1d02b5b114154151d6adddb17c9fddc06b027fa99e24008'
  );
});
