import { createHash } from 'node:crypto';

export function validatePdfUpload(file) {
  if (!file) {
    return { valid: false, error: 'PDF_FILE_REQUIRED' };
  }
  if (file.mimetype !== 'application/pdf') {
    return { valid: false, error: 'PDF_CONTENT_TYPE_REQUIRED' };
  }
  if (file.buffer.length < 5 || file.buffer.subarray(0, 5).toString() !== '%PDF-') {
    return { valid: false, error: 'PDF_SIGNATURE_INVALID' };
  }
  return { valid: true };
}

export function sha256(buffer) {
  return createHash('sha256').update(buffer).digest('hex');
}
