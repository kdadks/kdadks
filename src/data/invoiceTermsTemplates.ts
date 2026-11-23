import type { TermsTemplate } from '../types/invoice';

/**
 * Irish Entity Standard Invoice Terms & Conditions (Governed by Irish & EU Law)
 * Registered Entity: Kdadks Incorporation Limited, Ireland
 */
export const DEFAULT_IRISH_INVOICE_TERMS = `1. Governing Law & Jurisdiction: This invoice and any contract arising from it shall be governed by and construed in accordance with the laws of Ireland. The parties hereby submit to the exclusive jurisdiction of the Courts of Ireland in Dublin.
2. Payment Terms: Payment is due strictly within 30 days of the invoice date unless otherwise specified in writing.
3. Late Payment Regulations: Late payments shall accrue interest and statutory compensation in accordance with the European Communities (Late Payment in Commercial Transactions) Regulations 2012 (S.I. No. 580 of 2012) at the ECB reference rate plus 8%.
4. Remittance & Currency: All payments must be made in Euro (EUR €) free of bank deductions via electronic funds transfer (SEPA / IBAN / BIC) to the designated bank account on this invoice.
5. Value Added Tax (VAT): Invoiced pursuant to the Irish Value-Added Tax Consolidation Act 2010. Cross-border B2B supplies within the EU are subject to the reverse charge mechanism (Article 196, Directive 2006/112/EC) upon provision of a valid EU VAT number.`;

export const IRISH_PAYMENT_TERMS = `1. Payment is due strictly within 30 days of invoice date.
2. Late payments are subject to statutory interest and compensation pursuant to the European Communities (Late Payment in Commercial Transactions) Regulations 2012 (S.I. No. 580/2012).
3. All payments must be made in Euro (EUR €) net of all bank transmission charges.
4. Electronic funds transfer (SEPA / IBAN / BIC) should be made to the account designated on this invoice.
5. Invoice inquiries or billing queries must be notified in writing within 7 business days of invoice receipt.`;

export const IRISH_SERVICE_TERMS = `1. Services are invoiced in accordance with the agreed Statement of Work (SOW) or Engagement Agreement under Irish law.
2. Payment is due strictly within 30 days of the invoice date. Late payments are subject to statutory interest pursuant to S.I. No. 580/2012.
3. Additional requirements or out-of-scope work will be quoted and invoiced separately.
4. Invoiced in compliance with the Irish Value-Added Tax Consolidation Act 2010.`;

/**
 * Indian Entity Standard Invoice Terms & Conditions (Governed by Indian Law)
 * Registered Entity: KDADKS Service Private Limited, India
 */
export const DEFAULT_INDIAN_INVOICE_TERMS = `1. This invoice is subject to Indian jurisdiction.
2. All disputes will be resolved through arbitration or courts in Lucknow, Uttar Pradesh.
3. GST will be charged as applicable under the Central Goods and Services Tax Act 2017.
4. Payment is due within 30 days of invoice date.
5. These terms and conditions form an integral part of this invoice.`;

export const INDIAN_PAYMENT_TERMS = `1. Payment is due within 30 days of invoice date.
2. Late payments may incur a service charge of 2% per month.
3. All payments should be made in Indian Rupees (INR).
4. Bank charges, if any, will be borne by the client.
5. Payments should be made in favor of "KDADKS Service Private Limited".`;

export const INDIAN_SERVICE_TERMS = `1. Services will be provided as per the agreed scope of work.
2. Any additional requirements will be charged separately.
3. Client is responsible for providing necessary access and information.
4. Delivery timelines are estimates and may vary based on project complexity.
5. Support and maintenance terms as per separate agreement.`;

/**
 * Pre-defined built-in terms templates for Ireland Entity
 */
export const IRISH_INVOICE_TERMS_TEMPLATES: TermsTemplate[] = [
  {
    id: 'builtin-irl-general-terms',
    name: 'General Terms (Irish Law)',
    category: 'general',
    content: DEFAULT_IRISH_INVOICE_TERMS,
    is_default: true,
    is_active: true,
    entity_law: 'IRL',
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString()
  },
  {
    id: 'builtin-irl-payment-terms',
    name: 'Standard Payment Terms (Irish Law)',
    category: 'payment',
    content: IRISH_PAYMENT_TERMS,
    is_default: false,
    is_active: true,
    entity_law: 'IRL',
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString()
  },
  {
    id: 'builtin-irl-service-terms',
    name: 'Professional Services Terms (Irish Law)',
    category: 'service',
    content: IRISH_SERVICE_TERMS,
    is_default: false,
    is_active: true,
    entity_law: 'IRL',
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString()
  }
];

/**
 * Pre-defined built-in terms templates for Indian Entity
 */
export const INDIAN_INVOICE_TERMS_TEMPLATES: TermsTemplate[] = [
  {
    id: 'builtin-ind-general-terms',
    name: 'General Terms (Indian Law)',
    category: 'general',
    content: DEFAULT_INDIAN_INVOICE_TERMS,
    is_default: true,
    is_active: true,
    entity_law: 'IND',
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString()
  },
  {
    id: 'builtin-ind-payment-terms',
    name: 'Standard Payment Terms (Indian Law)',
    category: 'payment',
    content: INDIAN_PAYMENT_TERMS,
    is_default: false,
    is_active: true,
    entity_law: 'IND',
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString()
  },
  {
    id: 'builtin-ind-service-terms',
    name: 'Service Terms (Indian Law)',
    category: 'service',
    content: INDIAN_SERVICE_TERMS,
    is_default: false,
    is_active: true,
    entity_law: 'IND',
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString()
  }
];

/**
 * Determine whether a company object represents the Irish legal entity
 */
export const isCompanyIrish = (company?: any): boolean => {
  if (!company) return false;
  const code = (company.country?.code || company.country_code || company.country_id || '').toUpperCase();
  if (code === 'IE' || code === 'IRL') return true;
  if (company.cro_number || company.vat_number) return true;
  const name = company.company_name || company.legal_name || '';
  if (/ireland|incorporation|limited|ltd/i.test(name) && !/private limited|pvt/i.test(name)) return true;
  return false;
};

/**
 * Determine whether an invoice represents the Irish legal entity
 */
export const isInvoiceIrish = (invoice?: any, company?: any): boolean => {
  if (invoice?.invoice_number && (invoice.invoice_number.includes('/IRL/') || invoice.invoice_number.startsWith('INV/IRL'))) {
    return true;
  }
  if (invoice?.currency_code === 'EUR') {
    return true;
  }
  return isCompanyIrish(company || invoice?.company_settings);
};

/**
 * Detect whether terms and conditions text contains Indian law specific terms
 */
export const isIndianTermsContent = (terms?: string | null): boolean => {
  if (!terms) return false;
  return /Indian jurisdiction|Lucknow|Indian Rupees|KDADKS Service Private Limited|Central Goods and Services|arbitration in Lucknow/i.test(terms);
};

/**
 * Resolve effective invoice terms based on entity law jurisdiction.
 * If the invoice belongs to the Irish entity, ensure Indian terms copied by mistake are replaced by Irish Law terms.
 */
export const getEffectiveInvoiceTerms = (terms: string | undefined | null, isIrish: boolean): string => {
  if (isIrish) {
    if (!terms || terms.trim() === '' || isIndianTermsContent(terms)) {
      return DEFAULT_IRISH_INVOICE_TERMS;
    }
    return terms;
  }
  if (!terms || terms.trim() === '') {
    return DEFAULT_INDIAN_INVOICE_TERMS;
  }
  return terms;
};

/**
 * Get terms templates list relevant for the given entity
 */
export const getEntityTermsTemplates = (isIrish: boolean): TermsTemplate[] => {
  return isIrish ? IRISH_INVOICE_TERMS_TEMPLATES : INDIAN_INVOICE_TERMS_TEMPLATES;
};
