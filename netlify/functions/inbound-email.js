/**
 * Inbound Email Webhook Handler
 * Netlify Function for handling inbound emails sent to contact@kdadks.com
 * Ingests attachments into Supabase Storage ('admin-documents'), detects/associates entity (IND vs IRL),
 * generates unique document numbers (IND/DOC/XXXX or IRL/DOC/XXXX), and tracks them in 'documents' table.
 */

const { supabase } = require('./lib/supabase');

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Requested-With',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};

exports.handler = async (event, context) => {
  // Handle CORS preflight
  if (event.httpMethod === 'OPTIONS') {
    return {
      statusCode: 200,
      headers: CORS_HEADERS,
      body: '',
    };
  }

  if (event.httpMethod !== 'POST') {
    return {
      statusCode: 405,
      headers: CORS_HEADERS,
      body: JSON.stringify({ error: 'Method Not Allowed' }),
    };
  }

  try {
    let payload;
    try {
      payload = JSON.parse(event.body || '{}');
    } catch {
      return {
        statusCode: 400,
        headers: CORS_HEADERS,
        body: JSON.stringify({ error: 'Invalid JSON body' }),
      };
    }

    const {
      from = 'unknown@example.com',
      to = 'contact@kdadks.com',
      subject = 'Untitled Document',
      date = new Date().toISOString(),
      attachments = [],
      company_settings_id = null
    } = payload;

    if (!Array.isArray(attachments) || attachments.length === 0) {
      return {
        statusCode: 200,
        headers: CORS_HEADERS,
        body: JSON.stringify({
          message: 'Email received, but no attachments to ingest.',
          ingested: 0,
        }),
      };
    }

    // Entity detection for contact@kdadks.com (used for both IND and IRL entities)
    const combined = `${subject || ''} ${from || ''}`.toLowerCase();
    const isIrish =
      combined.includes('[irl]') ||
      combined.includes('ireland') ||
      combined.includes('.ie') ||
      combined.includes('dublin') ||
      combined.includes('euro') ||
      combined.includes('eur');

    const entityCode = isIrish ? 'IRL' : 'IND';
    const prefix = `${entityCode}/DOC/`;
    const associationStatus = company_settings_id ? 'associated' : 'pending_review';

    // Find next sequence number
    let nextSeq = 1;
    try {
      const { data: existing } = await supabase
        .from('documents')
        .select('document_number')
        .like('document_number', `${prefix}%`)
        .order('created_at', { ascending: false })
        .limit(50);

      if (existing && existing.length > 0) {
        let max = 0;
        existing.forEach(item => {
          if (item.document_number && item.document_number.startsWith(prefix)) {
            const num = parseInt(item.document_number.slice(prefix.length), 10);
            if (!isNaN(num) && num > max) max = num;
          }
        });
        nextSeq = max + 1;
      }
    } catch (e) {
      console.warn('Could not determine next document number sequence:', e);
    }

    const ingestedDocuments = [];

    for (let i = 0; i < attachments.length; i++) {
      const att = attachments[i];
      const filename = att.filename || `attachment_${Date.now()}.bin`;
      const contentType = att.contentType || 'application/octet-stream';
      const sanitizedFilename = filename.replace(/[^a-zA-Z0-9._-]/g, '_');
      const timestamp = Date.now();
      const storagePath = `email_attachment/${timestamp}_${sanitizedFilename}`;

      const documentNumber = `${prefix}${String(nextSeq + i).padStart(4, '0')}`;

      // Decode base64 content
      let fileBuffer;
      if (typeof att.content === 'string') {
        const rawContent = att.content.startsWith('data:')
          ? att.content.split(',')[1]
          : att.content;
        fileBuffer = Buffer.from(rawContent, 'base64');
      } else {
        fileBuffer = Buffer.from('');
      }

      // Upload file to Supabase storage
      let fileUrl = '';
      const { data: uploadData, error: uploadError } = await supabase.storage
        .from('admin-documents')
        .upload(storagePath, fileBuffer, {
          contentType,
          cacheControl: '3600',
          upsert: true,
        });

      if (!uploadError) {
        const { data: urlData } = supabase.storage
          .from('admin-documents')
          .getPublicUrl(storagePath);
        fileUrl = urlData?.publicUrl || '';
      }

      // Insert record in documents table
      const docPayload = {
        document_number: documentNumber,
        title: filename,
        file_name: filename,
        file_size: fileBuffer.length,
        mime_type: contentType,
        storage_bucket: 'admin-documents',
        storage_path: storagePath,
        file_url: fileUrl,
        category: 'email_attachment',
        entity_type: 'email',
        entity_code: entityCode,
        entity_association_status: associationStatus,
        source: 'email',
        source_email: from,
        source_email_subject: subject,
        source_email_date: date,
        description: `Attachment from email: "${subject}" to ${to}`,
        tags: ['email-ingestion', 'contact@kdadks.com', `entity-${entityCode.toLowerCase()}`],
        company_settings_id,
        uploaded_at: new Date().toISOString(),
        is_active: true,
      };

      const { data: insertedDoc, error: insertError } = await supabase
        .from('documents')
        .insert([docPayload])
        .select()
        .single();

      if (!insertError && insertedDoc) {
        ingestedDocuments.push(insertedDoc);
      } else {
        console.warn('Failed to insert document record:', insertError);
        ingestedDocuments.push(docPayload);
      }
    }

    return {
      statusCode: 200,
      headers: CORS_HEADERS,
      body: JSON.stringify({
        success: true,
        message: `Successfully ingested ${ingestedDocuments.length} attachment(s) from ${from} for ${entityCode} entity`,
        entity: entityCode,
        ingested: ingestedDocuments.length,
        documents: ingestedDocuments,
      }),
    };
  } catch (err) {
    console.error('Inbound email error:', err);
    return {
      statusCode: 500,
      headers: CORS_HEADERS,
      body: JSON.stringify({
        error: 'Internal server error processing inbound email',
        details: err.message,
      }),
    };
  }
};
