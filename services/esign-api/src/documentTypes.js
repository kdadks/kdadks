export const DOCUMENT_TYPES = Object.freeze({
  CONTRACT: Object.freeze({
    sourceType: 'CONTRACT',
    mode: 'SIGN',
    expiryDays: 30,
    retentionDays: 2555,
    requireEmail2fa: true,
    requiredPermission: Object.freeze({ module: 'contracts', action: 'approve' }),
    roles: Object.freeze([
      Object.freeze({ role: 'CompanySigner', signerType: 'INTERNAL', order: 1 }),
      Object.freeze({ role: 'Customer', signerType: 'EXTERNAL', order: 2 })
    ])
  }),
  QUOTE: Object.freeze({
    sourceType: 'QUOTE',
    mode: 'SIGN',
    expiryDays: 30,
    retentionDays: 2555,
    requireEmail2fa: false,
    requiredPermission: Object.freeze({ module: 'quotes', action: 'approve' }),
    roles: Object.freeze([
      Object.freeze({ role: 'Customer', signerType: 'EXTERNAL', order: 1 })
    ])
  })
});

export function getDocumentType(value) {
  return typeof value === 'string' ? DOCUMENT_TYPES[value.toUpperCase()] ?? null : null;
}
