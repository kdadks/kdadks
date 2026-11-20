/**
 * Types for Admin Document Library, Inbound Email Ingestion, and Entity Attachments
 */

export type DocumentCategory =
  | 'general'
  | 'income_invoice'
  | 'expense_invoice'
  | 'customer_invoice'
  | 'vendor_bill'
  | 'contract_agreement'
  | 'bank_proof'
  | 'tax_compliance'
  | 'receipt'
  | 'identity_proof'
  | 'email_attachment'
  | 'other';

export type DocumentEntityType =
  | 'general'
  | 'income'
  | 'expense'
  | 'invoice'
  | 'customer'
  | 'employee'
  | 'contract'
  | 'quote'
  | 'email';

export type DocumentSource = 'ui' | 'contextual' | 'email' | 'system';

export type DocumentEntityCode = 'IND' | 'IRL' | 'GLB';

export type EntityAssociationStatus = 'associated' | 'pending_review' | 'unassigned';

export interface AdminDocument {
  id: string;
  document_number: string; // Unique identifier: IND/DOC/XXXX or IRL/DOC/XXXX
  title: string;
  file_name: string;
  file_size: number; // bytes
  mime_type: string;
  storage_bucket: string;
  storage_path: string;
  file_url: string;
  category: DocumentCategory;
  entity_type?: DocumentEntityType | null;
  entity_id?: string | null;
  entity_code: DocumentEntityCode;
  entity_association_status: EntityAssociationStatus;
  source: DocumentSource;
  source_email?: string | null;
  source_email_subject?: string | null;
  source_email_date?: string | null;
  description?: string | null;
  tags?: string[] | null;
  company_settings_id?: string | null;
  uploaded_by?: string | null;
  uploaded_by_name?: string | null;
  uploaded_at: string; // ISO string
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface CreateDocumentPayload {
  title: string;
  file: File;
  category: DocumentCategory;
  document_number?: string;
  entity_code?: DocumentEntityCode;
  entity_association_status?: EntityAssociationStatus;
  description?: string;
  tags?: string[];
  entity_type?: DocumentEntityType;
  entity_id?: string;
  source?: DocumentSource;
  source_email?: string;
  source_email_subject?: string;
  source_email_date?: string;
  company_settings_id?: string | null;
}

export interface DocumentFilters {
  search?: string;
  category?: DocumentCategory | 'all';
  entity_type?: DocumentEntityType | 'all';
  entity_id?: string;
  entity_code?: DocumentEntityCode | 'all';
  entity_association_status?: EntityAssociationStatus | 'all';
  source?: DocumentSource | 'all';
  startDate?: string;
  endDate?: string;
  company_settings_id?: string | null;
}

export interface InboundEmailAttachment {
  filename: string;
  content: string; // Base64 or plain string
  contentType: string;
  size?: number;
}

export interface InboundEmailPayload {
  from: string;
  to?: string;
  subject: string;
  date?: string;
  textBody?: string;
  htmlBody?: string;
  attachments: InboundEmailAttachment[];
  company_settings_id?: string | null;
}

export interface BulkDownloadProgress {
  total: number;
  completed: number;
  currentFileName: string;
  isZipping: boolean;
  error?: string;
}
