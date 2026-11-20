/**
 * Admin Document Service
 * Central service for Document Library, Supabase Storage uploads, single/bulk downloads,
 * contextual entity attachments, entity resolution (IND vs IRL), unique document numbering (IND/DOC/XXXX, IRL/DOC/XXXX),
 * and inbound email ingestion (contact@kdadks.com).
 */

import { supabase, isSupabaseConfigured } from '../config/supabase';
import type {
  AdminDocument,
  CreateDocumentPayload,
  DocumentFilters,
  InboundEmailPayload,
  BulkDownloadProgress,
  DocumentEntityCode,
  EntityAssociationStatus
} from '../types/adminDocument';
import { createZipBlob, triggerBlobDownload, downloadFileFromUrl } from '../utils/zipUtils';

export class AdminDocumentService {
  public static readonly BUCKET_NAME = 'admin-documents';

  /**
   * Sanitizes a file name for storage path
   */
  private static sanitizeFileName(name: string): string {
    return name.replace(/[^a-zA-Z0-9._-]/g, '_');
  }

  /**
   * Resolves the company entity code ('IND' vs 'IRL') from company_settings_id or default company
   */
  static async resolveCompanyEntity(companySettingsId?: string | null): Promise<{
    entityCode: DocumentEntityCode;
    isIrish: boolean;
    companyId: string | null;
  }> {
    if (!isSupabaseConfigured) {
      return { entityCode: 'IND', isIrish: false, companyId: null };
    }

    try {
      if (companySettingsId) {
        const { data } = await supabase
          .from('company_settings')
          .select('id, is_default, country:countries(code), cro_number, vat_number')
          .eq('id', companySettingsId)
          .maybeSingle();

        if (data) {
          const countryObj = Array.isArray(data.country) ? data.country[0] : data.country;
          const code = (countryObj?.code || '').toUpperCase();
          const isIrish = code === 'IE' || code === 'IRL' || Boolean(data.cro_number) || Boolean(data.vat_number);
          return {
            entityCode: isIrish ? 'IRL' : 'IND',
            isIrish,
            companyId: data.id,
          };
        }
      }

      // Default or fallback company
      const { data: allCompanies } = await supabase
        .from('company_settings')
        .select('id, is_default, country:countries(code), cro_number, vat_number')
        .eq('is_active', true);

      if (allCompanies && allCompanies.length > 0) {
        type CompanyRow = {
          id: string;
          is_default?: boolean | null;
          country?: { code?: string } | Array<{ code?: string }> | null;
          cro_number?: string | null;
          vat_number?: string | null;
        };
        const rows = allCompanies as CompanyRow[];
        const defaultComp = rows.find(c => c.is_default) || rows[0];
        const countryObj = Array.isArray(defaultComp.country) ? defaultComp.country[0] : defaultComp.country;
        const code = (countryObj?.code || '').toUpperCase();
        const isIrish = code === 'IE' || code === 'IRL' || Boolean(defaultComp.cro_number) || Boolean(defaultComp.vat_number);
        return {
          entityCode: isIrish ? 'IRL' : 'IND',
          isIrish,
          companyId: defaultComp.id,
        };
      }
    } catch (err) {
      console.warn('Error resolving entity for document:', err);
    }

    return { entityCode: 'IND', isIrish: false, companyId: null };
  }

  /**
   * Generates a unique document identifier: IND/DOC/XXXX or IRL/DOC/XXXX
   */
  static async generateDocumentNumber(companySettingsId?: string | null): Promise<string> {
    const { entityCode } = await this.resolveCompanyEntity(companySettingsId);
    const prefix = `${entityCode}/DOC/`;

    if (!isSupabaseConfigured) {
      const fallbackNum = Math.floor(1000 + Math.random() * 9000);
      return `${prefix}${fallbackNum}`;
    }

    try {
      const { data, error } = await supabase
        .from('documents')
        .select('document_number')
        .like('document_number', `${prefix}%`)
        .order('created_at', { ascending: false })
        .limit(100);

      if (!error && data && data.length > 0) {
        let maxSeq = 0;
        data.forEach(item => {
          if (item.document_number && item.document_number.startsWith(prefix)) {
            const numPart = item.document_number.slice(prefix.length);
            const parsed = parseInt(numPart, 10);
            if (!isNaN(parsed) && parsed > maxSeq) {
              maxSeq = parsed;
            }
          }
        });
        const nextSeq = maxSeq + 1;
        return `${prefix}${String(nextSeq).padStart(4, '0')}`;
      }
    } catch (err) {
      console.warn('Error querying document sequence:', err);
    }

    return `${prefix}0001`;
  }

  /**
   * Auto-detects company entity from inbound email contents sent to contact@kdadks.com
   */
  static detectEntityFromEmail(emailData: {
    subject?: string;
    from?: string;
    textBody?: string;
    htmlBody?: string;
  }): { entityCode: DocumentEntityCode | null; confidence: 'high' | 'medium' | 'none' } {
    const combined = `${emailData.subject || ''} ${emailData.from || ''} ${emailData.textBody || ''} ${emailData.htmlBody || ''}`.toLowerCase();

    // High confidence checks
    if (combined.includes('[irl]') || combined.includes('kdadks ireland') || combined.includes('ireland entity')) {
      return { entityCode: 'IRL', confidence: 'high' };
    }
    if (combined.includes('[ind]') || combined.includes('kdadks india') || combined.includes('india entity')) {
      return { entityCode: 'IND', confidence: 'high' };
    }

    // Medium confidence checks (currency, jurisdiction, tax terms)
    const irishHints = ['dublin', 'cro ', 'cro:', 'vat 3', 'revenue.ie', 'eur', '€', '.ie', 'euro', 'ie/'];
    const indianHints = ['gstin', 'gst ', 'gst:', 'gstr-3b', 'gstr', 'pan ', 'pan:', 'inr', '₹', 'rupees', '.in', 'bengaluru', 'bangalore', 'mumbai', 'delhi'];

    let irlScore = 0;
    let indScore = 0;

    irishHints.forEach(h => {
      if (combined.includes(h)) irlScore++;
    });
    indianHints.forEach(h => {
      if (combined.includes(h)) indScore++;
    });

    if (irlScore > indScore && irlScore > 0) {
      return { entityCode: 'IRL', confidence: 'medium' };
    }
    if (indScore > irlScore && indScore > 0) {
      return { entityCode: 'IND', confidence: 'medium' };
    }

    return { entityCode: null, confidence: 'none' };
  }

  /**
   * Associate / reassociate a document with an entity (updating company_settings_id, entity_code, and document_number)
   */
  static async associateDocumentWithEntity(
    documentId: string,
    companySettingsId: string | null
  ): Promise<AdminDocument | null> {
    if (!isSupabaseConfigured) return null;

    try {
      const { entityCode } = await this.resolveCompanyEntity(companySettingsId);
      const newDocNumber = await this.generateDocumentNumber(companySettingsId);

      const updates: Partial<AdminDocument> = {
        company_settings_id: companySettingsId,
        entity_code: entityCode,
        document_number: newDocNumber,
        entity_association_status: companySettingsId ? 'associated' : 'unassigned',
        updated_at: new Date().toISOString(),
      };

      const { data, error } = await supabase
        .from('documents')
        .update(updates)
        .eq('id', documentId)
        .select()
        .single();

      if (error) throw error;
      return data as AdminDocument;
    } catch (err) {
      console.error('Error associating document with entity:', err);
      return null;
    }
  }

  /**
   * Uploads a single document file to Supabase storage and creates a DB record with unique document_number
   */
  static async uploadDocument(payload: CreateDocumentPayload): Promise<AdminDocument> {
    const file = payload.file;
    const sanitized = this.sanitizeFileName(file.name);
    const timestamp = Date.now();
    const storagePath = `${payload.category || 'general'}/${timestamp}_${sanitized}`;

    let fileUrl = '';
    let storageBucket = this.BUCKET_NAME;

    // 1. Upload to Supabase Storage if configured
    if (isSupabaseConfigured) {
      try {
        const { error: uploadError } = await supabase.storage
          .from(this.BUCKET_NAME)
          .upload(storagePath, file, {
            cacheControl: '3600',
            upsert: true,
          });

        if (!uploadError) {
          const { data: urlData } = supabase.storage
            .from(this.BUCKET_NAME)
            .getPublicUrl(storagePath);
          fileUrl = urlData?.publicUrl || '';
        } else {
          console.warn('Storage bucket upload failed, attempting fallback to employee-documents:', uploadError);
          const { error: fallbackError } = await supabase.storage
            .from('employee-documents')
            .upload(storagePath, file, { cacheControl: '3600', upsert: true });

          if (!fallbackError) {
            storageBucket = 'employee-documents';
            const { data: fbUrlData } = supabase.storage
              .from('employee-documents')
              .getPublicUrl(storagePath);
            fileUrl = fbUrlData?.publicUrl || '';
          }
        }
      } catch (err) {
        console.warn('Supabase storage upload error:', err);
      }
    }

    if (!fileUrl) {
      fileUrl = URL.createObjectURL(file);
    }

    // 2. Resolve Entity and Generate Document Number (IND/DOC/XXXX or IRL/DOC/XXXX)
    const { entityCode, companyId } = await this.resolveCompanyEntity(payload.company_settings_id);
    const targetCompanyId = payload.company_settings_id ?? companyId;
    const documentNumber = payload.document_number || (await this.generateDocumentNumber(targetCompanyId));
    const associationStatus: EntityAssociationStatus =
      payload.entity_association_status || (targetCompanyId ? 'associated' : 'unassigned');

    const now = new Date().toISOString();
    const docRecord = {
      document_number: documentNumber,
      title: payload.title || file.name,
      file_name: file.name,
      file_size: file.size,
      mime_type: file.type || 'application/octet-stream',
      storage_bucket: storageBucket,
      storage_path: storagePath,
      file_url: fileUrl,
      category: payload.category || 'general',
      entity_type: payload.entity_type || 'general',
      entity_id: payload.entity_id || null,
      entity_code: entityCode,
      entity_association_status: associationStatus,
      source: payload.source || 'ui',
      source_email: payload.source_email || null,
      source_email_subject: payload.source_email_subject || null,
      source_email_date: payload.source_email_date || (payload.source === 'email' ? now : null),
      description: payload.description || null,
      tags: payload.tags || [],
      company_settings_id: targetCompanyId,
      uploaded_at: now,
      is_active: true,
    };

    if (isSupabaseConfigured) {
      try {
        const { data, error } = await supabase
          .from('documents')
          .insert([docRecord])
          .select()
          .single();

        if (!error && data) {
          return data as AdminDocument;
        }
        if (error) {
          console.warn('Failed to insert into documents table, continuing with memory doc:', error.message);
        }
      } catch (err) {
        console.warn('Database error inserting document:', err);
      }
    }

    return {
      id: `doc_${timestamp}_${Math.random().toString(36).substring(2, 7)}`,
      ...docRecord,
      created_at: now,
      updated_at: now,
    } as AdminDocument;
  }

  /**
   * Upload multiple documents in bulk
   */
  static async uploadBulkDocuments(
    files: File[],
    commonMeta: Partial<CreateDocumentPayload>
  ): Promise<AdminDocument[]> {
    const uploadedDocs: AdminDocument[] = [];
    for (const file of files) {
      const doc = await this.uploadDocument({
        file,
        title: file.name,
        category: commonMeta.category || 'general',
        description: commonMeta.description,
        tags: commonMeta.tags,
        entity_type: commonMeta.entity_type,
        entity_id: commonMeta.entity_id,
        source: commonMeta.source || 'ui',
        company_settings_id: commonMeta.company_settings_id,
      });
      uploadedDocs.push(doc);
    }
    return uploadedDocs;
  }

  /**
   * Fetch documents with optional filtering (including entity_code and association status)
   */
  static async getDocuments(filters?: DocumentFilters): Promise<AdminDocument[]> {
    if (!isSupabaseConfigured) {
      return [];
    }

    try {
      let query = supabase
        .from('documents')
        .select('*')
        .eq('is_active', true)
        .order('uploaded_at', { ascending: false });

      if (filters?.category && filters.category !== 'all') {
        query = query.eq('category', filters.category);
      }
      if (filters?.entity_type && filters.entity_type !== 'all') {
        query = query.eq('entity_type', filters.entity_type);
      }
      if (filters?.entity_id) {
        query = query.eq('entity_id', filters.entity_id);
      }
      if (filters?.entity_code && filters.entity_code !== 'all') {
        query = query.eq('entity_code', filters.entity_code);
      }
      if (filters?.entity_association_status && filters.entity_association_status !== 'all') {
        query = query.eq('entity_association_status', filters.entity_association_status);
      }
      if (filters?.source && filters.source !== 'all') {
        query = query.eq('source', filters.source);
      }
      if (filters?.startDate) {
        query = query.gte('uploaded_at', filters.startDate);
      }
      if (filters?.endDate) {
        query = query.lte('uploaded_at', filters.endDate);
      }
      if (filters?.company_settings_id) {
        query = query.or(`company_settings_id.eq.${filters.company_settings_id},company_settings_id.is.null`);
      }

      const { data, error } = await query;
      if (error) {
        console.warn('Error fetching documents from Supabase:', error.message);
        return [];
      }

      let results: AdminDocument[] = (data || []) as AdminDocument[];

      // Client-side text search if provided
      if (filters?.search && filters.search.trim()) {
        const q = filters.search.toLowerCase().trim();
        results = results.filter(d =>
          (d.document_number && d.document_number.toLowerCase().includes(q)) ||
          d.title.toLowerCase().includes(q) ||
          d.file_name.toLowerCase().includes(q) ||
          (d.description && d.description.toLowerCase().includes(q)) ||
          (d.source_email && d.source_email.toLowerCase().includes(q)) ||
          (d.source_email_subject && d.source_email_subject.toLowerCase().includes(q)) ||
          (d.tags && d.tags.some(t => t.toLowerCase().includes(q)))
        );
      }

      return results;
    } catch (err) {
      console.warn('Exception querying documents:', err);
      return [];
    }
  }

  /**
   * Fetch a single document by ID
   */
  static async getDocumentById(id: string): Promise<AdminDocument | null> {
    if (!isSupabaseConfigured) return null;
    try {
      const { data, error } = await supabase
        .from('documents')
        .select('*')
        .eq('id', id)
        .single();
      if (error || !data) return null;
      return data as AdminDocument;
    } catch {
      return null;
    }
  }

  /**
   * Fetch all documents linked to a specific entity record (e.g. income or expense ID)
   */
  static async getDocumentsByEntity(entityType: string, entityId: string): Promise<AdminDocument[]> {
    if (!isSupabaseConfigured || !entityId) return [];
    try {
      const { data, error } = await supabase
        .from('documents')
        .select('*')
        .eq('entity_type', entityType)
        .eq('entity_id', entityId)
        .eq('is_active', true)
        .order('uploaded_at', { ascending: false });

      if (error) throw error;
      return (data || []) as AdminDocument[];
    } catch (err) {
      console.warn('Error fetching documents by entity:', err);
      return [];
    }
  }

  /**
   * Links documents to an entity
   */
  static async linkDocumentsToEntity(documentIds: string[], entityType: string, entityId: string): Promise<void> {
    if (!isSupabaseConfigured || !documentIds.length) return;
    try {
      await supabase
        .from('documents')
        .update({
          entity_type: entityType,
          entity_id: entityId,
          updated_at: new Date().toISOString()
        })
        .in('id', documentIds);
    } catch (err) {
      console.warn('Error linking documents to entity:', err);
    }
  }

  /**
   * Update document metadata
   */
  static async updateDocument(id: string, updates: Partial<AdminDocument>): Promise<AdminDocument | null> {
    if (!isSupabaseConfigured) return null;
    try {
      const { data, error } = await supabase
        .from('documents')
        .update({
          ...updates,
          updated_at: new Date().toISOString()
        })
        .eq('id', id)
        .select()
        .single();

      if (error) throw error;
      return data as AdminDocument;
    } catch (err) {
      console.error('Error updating document:', err);
      return null;
    }
  }

  /**
   * Delete a single document (from storage and DB)
   */
  static async deleteDocument(id: string): Promise<boolean> {
    if (!isSupabaseConfigured) return false;
    try {
      const { data: doc } = await supabase
        .from('documents')
        .select('storage_bucket, storage_path')
        .eq('id', id)
        .single();

      if (doc?.storage_path) {
        await supabase.storage
          .from(doc.storage_bucket || this.BUCKET_NAME)
          .remove([doc.storage_path]);
      }

      const { error } = await supabase
        .from('documents')
        .delete()
        .eq('id', id);

      return !error;
    } catch (err) {
      console.error('Error deleting document:', err);
      return false;
    }
  }

  /**
   * Delete multiple documents in bulk
   */
  static async bulkDeleteDocuments(ids: string[]): Promise<boolean> {
    if (!isSupabaseConfigured || !ids.length) return false;
    try {
      const { data: docs } = await supabase
        .from('documents')
        .select('id, storage_bucket, storage_path')
        .in('id', ids);

      if (docs && docs.length > 0) {
        const pathsByBucket: Record<string, string[]> = {};
        docs.forEach(d => {
          const bucket = d.storage_bucket || this.BUCKET_NAME;
          if (!pathsByBucket[bucket]) pathsByBucket[bucket] = [];
          if (d.storage_path) pathsByBucket[bucket].push(d.storage_path);
        });

        for (const [bucket, paths] of Object.entries(pathsByBucket)) {
          if (paths.length) {
            await supabase.storage.from(bucket).remove(paths);
          }
        }
      }

      const { error } = await supabase
        .from('documents')
        .delete()
        .in('id', ids);

      return !error;
    } catch (err) {
      console.error('Error bulk deleting documents:', err);
      return false;
    }
  }

  /**
   * Download a single document
   */
  static async downloadDocument(doc: AdminDocument): Promise<void> {
    await downloadFileFromUrl(doc.file_url, doc.file_name);
  }

  /**
   * Download multiple documents as a bundled ZIP file
   */
  static async downloadBulkDocumentsAsZip(
    docs: AdminDocument[],
    onProgress?: (progress: BulkDownloadProgress) => void
  ): Promise<void> {
    if (!docs.length) return;

    const filesForZip: Array<{ name: string; data: Uint8Array; lastModified?: Date }> = [];
    const total = docs.length;

    for (let i = 0; i < total; i++) {
      const doc = docs[i];
      if (onProgress) {
        onProgress({
          total,
          completed: i,
          currentFileName: doc.file_name,
          isZipping: false,
        });
      }

      try {
        const response = await fetch(doc.file_url);
        if (response.ok) {
          const buffer = await response.arrayBuffer();
          // Prefix filename with document number for clear uniqueness inside zip
          const zipEntryName = doc.document_number
            ? `${doc.document_number.replace(/\//g, '_')}_${doc.file_name}`
            : doc.file_name;

          filesForZip.push({
            name: zipEntryName,
            data: new Uint8Array(buffer),
            lastModified: new Date(doc.uploaded_at),
          });
        }
      } catch (err) {
        console.warn(`Failed to fetch file ${doc.file_name} for zipping:`, err);
      }
    }

    if (onProgress) {
      onProgress({
        total,
        completed: total,
        currentFileName: 'Packaging ZIP archive...',
        isZipping: true,
      });
    }

    if (filesForZip.length === 0) {
      throw new Error('No files could be downloaded for the ZIP archive.');
    }

    const zipBlob = createZipBlob(filesForZip);
    const dateStr = new Date().toISOString().split('T')[0];
    const zipName = `kdadks_documents_${dateStr}.zip`;

    triggerBlobDownload(zipBlob, zipName);
  }

  /**
   * Download multiple documents individually in sequence
   */
  static async downloadBulkDocumentsIndividually(docs: AdminDocument[]): Promise<void> {
    for (const doc of docs) {
      await downloadFileFromUrl(doc.file_url, doc.file_name);
      await new Promise(res => setTimeout(res, 300));
    }
  }

  /**
   * Ingest documents from an inbound email sent to contact@kdadks.com
   * Resolves target entity automatically or flags for review
   */
  static async ingestEmailDocuments(payload: InboundEmailPayload): Promise<AdminDocument[]> {
    const ingested: AdminDocument[] = [];
    const dateStr = payload.date || new Date().toISOString();

    // 1. Detect target entity if not passed explicitly
    let targetCompanyId = payload.company_settings_id || null;
    let detectedEntityCode: DocumentEntityCode | null = null;

    if (!targetCompanyId) {
      const detected = this.detectEntityFromEmail({
        subject: payload.subject,
        from: payload.from,
        textBody: payload.textBody,
        htmlBody: payload.htmlBody,
      });

      if (detected.entityCode) {
        detectedEntityCode = detected.entityCode;
        try {
          const { data: companies } = await supabase
            .from('company_settings')
            .select('id, is_default, country:countries(code), cro_number, vat_number')
            .eq('is_active', true);

          if (companies) {
            type CompanyRow = {
              id: string;
              is_default?: boolean | null;
              country?: { code?: string } | Array<{ code?: string }> | null;
              cro_number?: string | null;
              vat_number?: string | null;
            };
            const rows = companies as CompanyRow[];
            const match = rows.find(c => {
              const countryObj = Array.isArray(c.country) ? c.country[0] : c.country;
              const code = (countryObj?.code || '').toUpperCase();
              const isIrish = code === 'IE' || code === 'IRL' || Boolean(c.cro_number) || Boolean(c.vat_number);
              return detected.entityCode === 'IRL' ? isIrish : !isIrish;
            });
            if (match) targetCompanyId = match.id;
          }
        } catch {
          // ignore error
        }
      }
    }

    const associationStatus: EntityAssociationStatus = targetCompanyId ? 'associated' : 'pending_review';

    for (const att of payload.attachments) {
      let fileBytes: Uint8Array;
      if (typeof att.content === 'string') {
        if (att.content.startsWith('data:')) {
          const base64Data = att.content.split(',')[1];
          const binaryStr = atob(base64Data);
          fileBytes = new Uint8Array(binaryStr.length);
          for (let i = 0; i < binaryStr.length; i++) {
            fileBytes[i] = binaryStr.charCodeAt(i);
          }
        } else {
          try {
            const binaryStr = atob(att.content);
            fileBytes = new Uint8Array(binaryStr.length);
            for (let i = 0; i < binaryStr.length; i++) {
              fileBytes[i] = binaryStr.charCodeAt(i);
            }
          } catch {
            fileBytes = new TextEncoder().encode(att.content);
          }
        }
      } else {
        fileBytes = new Uint8Array(0);
      }

      const file = new File([fileBytes], att.filename, {
        type: att.contentType || 'application/octet-stream',
      });

      const doc = await this.uploadDocument({
        file,
        title: att.filename,
        category: 'email_attachment',
        description: `Ingested from email: "${payload.subject}" from ${payload.from}`,
        tags: [
          'email-ingestion',
          'contact@kdadks.com',
          detectedEntityCode ? `entity-${detectedEntityCode.toLowerCase()}` : 'unassigned-entity'
        ],
        source: 'email',
        source_email: payload.from,
        source_email_subject: payload.subject,
        source_email_date: dateStr,
        entity_type: 'email',
        company_settings_id: targetCompanyId,
        entity_association_status: associationStatus,
      });

      ingested.push(doc);
    }

    return ingested;
  }
}
