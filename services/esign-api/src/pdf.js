import { Buffer } from 'node:buffer';
import { createHash } from 'node:crypto';

const MAX_PDF_BYTES = 25 * 1024 * 1024;

export function validatePdfUpload(file) {
  if (!file) {
    return { valid: false, error: 'PDF_FILE_REQUIRED' };
  }
  if (file.mimetype !== 'application/pdf') {
    return { valid: false, error: 'PDF_CONTENT_TYPE_REQUIRED' };
  }
  if (file.buffer.length > MAX_PDF_BYTES) {
    return { valid: false, error: 'PDF_FILE_TOO_LARGE' };
  }
  if (file.buffer.length < 5 || file.buffer.subarray(0, 5).toString() !== '%PDF-') {
    return { valid: false, error: 'PDF_SIGNATURE_INVALID' };
  }
  return { valid: true };
}

export function sha256(buffer) {
  return createHash('sha256').update(buffer).digest('hex');
}
