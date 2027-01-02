/**
 * Inbound email webhook for Microsoft 365 / Power Automate email attachments.
 */

const crypto = require('node:crypto');

const XML_ATTACHMENT_MIME_TYPES = new Set([
  'application/gzip',
  'application/x-gzip',
  'application/xml',
  'text/xml',
]);

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Inbound-Email-Secret',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};

function getHeader(headers, name) {
  const key = Object.keys(headers || {}).find(header => header.toLowerCase() === name.toLowerCase());
  return key ? headers[key] : undefined;
}

function safeEqual(left, right) {
  if (typeof left !== 'string' || typeof right !== 'string') return false;
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);
  return leftBuffer.length === rightBuffer.length && crypto.timingSafeEqual(leftBuffer, rightBuffer);
}

function isAuthorized(event, secret) {
  const authorization = getHeader(event.headers, 'authorization');
  const suppliedSecret = getHeader(event.headers, 'x-inbound-email-secret');
  const bearerSecret = typeof authorization === 'string' && authorization.startsWith('Bearer ')
    ? authorization.slice('Bearer '.length)
    : undefined;

  return safeEqual(suppliedSecret, secret) || safeEqual(bearerSecret, secret);
}

function getAddress(value) {
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) return value.map(getAddress).filter(Boolean).join(', ');
  if (value && typeof value === 'object') {
    return getAddress(value.emailAddress || value.address || value.email || value.value);
  }
  return '';
}

function firstValue(payload, keys) {
  for (const key of keys) {
    if (payload[key] !== undefined && payload[key] !== null) return payload[key];
  }
  return undefined;
}

function getAttachmentContentType(attachment) {
  const contentType = firstValue(attachment, ['contentType', 'ContentType', 'mimeType']);
  if (typeof contentType !== 'string' || !contentType.trim()) {
    return 'application/octet-stream';
  }

  const trimmedContentType = contentType.trim();
  const mimeType = trimmedContentType.split(';', 1)[0].trim().toLowerCase();
  return XML_ATTACHMENT_MIME_TYPES.has(mimeType) ? mimeType : trimmedContentType;
}

function normalizeInboundEmailPayload(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error('Email payload must be a JSON object.');
  }

  const source = payload.email && typeof payload.email === 'object' ? payload.email : payload;
  const rawAttachments = firstValue(source, ['attachments', 'Attachments']);
  if (rawAttachments !== undefined && !Array.isArray(rawAttachments)) {
    throw new Error('Email attachments must be an array.');
  }

  const body = source.body && typeof source.body === 'object' ? source.body : {};
  const rawFrom = firstValue(source, ['from', 'From', 'sender', 'Sender']);
  const rawTo = firstValue(source, ['to', 'To', 'recipient', 'Recipient', 'toRecipients']);
  const bodyContent = typeof body.content === 'string' ? body.content : '';
  const bodyContentType = String(body.contentType || '').toLowerCase();

  return {
    from: getAddress(rawFrom) || 'unknown@example.com',
    to: getAddress(rawTo) || 'contact@kdadks.com',
    subject: String(firstValue(source, ['subject', 'Subject']) || 'Untitled Document'),
    date: firstValue(source, ['date', 'Date', 'receivedDateTime', 'ReceivedDateTime']) || new Date().toISOString(),
    textBody: String(firstValue(source, ['textBody', 'TextBody', 'text', 'bodyText']) || (bodyContentType === 'text' ? bodyContent : '')),
    htmlBody: String(firstValue(source, ['htmlBody', 'HtmlBody', 'HTMLBody']) || (bodyContentType === 'html' ? bodyContent : '')),
    company_settings_id: firstValue(source, ['company_settings_id', 'companySettingsId']) || null,
    attachments: (rawAttachments || []).map((attachment, index) => {
      if (!attachment || typeof attachment !== 'object') {
        throw new Error(`Attachment ${index + 1} must be an object.`);
      }

      const filename = firstValue(attachment, ['filename', 'fileName', 'name', 'Name']);
      const content = firstValue(attachment, ['content', 'Content', 'contentBytes', 'ContentBytes']);
      if (typeof filename !== 'string' || !filename.trim()) {
        throw new Error(`Attachment ${index + 1} is missing its filename.`);
      }
      if (typeof content !== 'string' || !content.trim()) {
        throw new Error(`Attachment "${filename}" is missing base64 content.`);
      }

      return {
        filename,
        content,
        contentType: getAttachmentContentType(attachment),
      };
    }),
  };
}

function decodeAttachmentContent(content) {
  const rawContent = content.startsWith('data:')
    ? content.slice(content.indexOf(',') + 1)
    : content;
  const base64 = rawContent.replace(/\s/g, '').replace(/-/g, '+').replace(/_/g, '/');

  if (!base64 || !/^[A-Za-z0-9+/]*={0,2}$/.test(base64) || base64.length % 4 === 1) {
    throw new Error('Attachment content is not valid base64.');
  }

  const fileBuffer = Buffer.from(base64, 'base64');
  if (fileBuffer.length === 0) {
    throw new Error('Attachment content is empty.');
  }
  return fileBuffer;
}

function getSupabaseClient() {
  const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const supabaseKey = process.env.SUPABASE_SECRET_KEY;
  if (!supabaseUrl || !supabaseKey) {
    throw new Error('Missing Supabase URL or server-side secret key configuration.');
  }

  const { createClient } = require('@supabase/supabase-js');
  return createClient(supabaseUrl, supabaseKey, {
    db: { schema: 'kdadks' },
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

exports.handler = async event => {
  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 200, headers: CORS_HEADERS, body: '' };
  }

  if (event.httpMethod !== 'POST') {
    return {
      statusCode: 405,
      headers: CORS_HEADERS,
      body: JSON.stringify({ error: 'Method Not Allowed' }),
    };
  }

  const webhookSecret = process.env.INBOUND_EMAIL_WEBHOOK_SECRET;
  if (!webhookSecret) {
    console.error('Missing INBOUND_EMAIL_WEBHOOK_SECRET configuration.');
    return {
      statusCode: 500,
      headers: CORS_HEADERS,
      body: JSON.stringify({ error: 'Inbound email webhook is not configured.' }),
    };
  }

  if (!isAuthorized(event, webhookSecret)) {
    return {
      statusCode: 401,
      headers: CORS_HEADERS,
      body: JSON.stringify({ error: 'Unauthorized inbound email request.' }),
    };
  }

  let email;
  try {
    const requestBody = event.isBase64Encoded
      ? Buffer.from(event.body || '', 'base64').toString('utf8')
      : event.body || '{}';
    email = normalizeInboundEmailPayload(JSON.parse(requestBody));
    email.attachments = email.attachments.map(attachment => ({
      ...attachment,
      fileBuffer: decodeAttachmentContent(attachment.content),
    }));
  } catch (error) {
    return {
      statusCode: 400,
      headers: CORS_HEADERS,
      body: JSON.stringify({ error: error.message || 'Invalid email payload.' }),
    };
  }

  if (email.attachments.length === 0) {
    return {
      statusCode: 200,
      headers: CORS_HEADERS,
      body: JSON.stringify({ message: 'Email received, but no attachments to ingest.', ingested: 0 }),
    };
  }

  const ingestedDocuments = [];
  try {
    const supabase = getSupabaseClient();
    const combined = `${email.subject} ${email.from} ${email.textBody} ${email.htmlBody}`.toLowerCase();
    const isIrish =
      combined.includes('[irl]') ||
      combined.includes('ireland') ||
      combined.includes('.ie') ||
      combined.includes('dublin') ||
      combined.includes('euro') ||
      combined.includes('eur');

    const entityCode = isIrish ? 'IRL' : 'IND';
    const prefix = `${entityCode}/DOC/`;
    const associationStatus = email.company_settings_id ? 'associated' : 'pending_review';
    const { data: existing, error: sequenceError } = await supabase
      .from('documents')
      .select('document_number')
      .like('document_number', `${prefix}%`)
      .order('created_at', { ascending: false })
      .limit(50);

    if (sequenceError) throw sequenceError;

    let nextSeq = 1;
    for (const item of existing || []) {
      if (item.document_number?.startsWith(prefix)) {
        const number = Number.parseInt(item.document_number.slice(prefix.length), 10);
        if (Number.isFinite(number) && number >= nextSeq) nextSeq = number + 1;
      }
    }

    for (let index = 0; index < email.attachments.length; index++) {
      const attachment = email.attachments[index];
      const { fileBuffer } = attachment;
      const filename = attachment.filename;
      const sanitizedFilename = filename.replace(/[^a-zA-Z0-9._-]/g, '_') || 'attachment.bin';
      const storagePath = `email_attachment/${Date.now()}_${crypto.randomUUID()}_${sanitizedFilename}`;
      const documentNumber = `${prefix}${String(nextSeq + index).padStart(4, '0')}`;

      const { error: uploadError } = await supabase.storage
        .from('kdadks-admin-documents')
        .upload(storagePath, fileBuffer, {
          contentType: attachment.contentType,
          cacheControl: '3600',
          upsert: false,
        });

      if (uploadError) {
        throw new Error(`Failed to store attachment "${filename}": ${uploadError.message}`);
      }

      const { data: signedData } = await supabase.storage
        .from('kdadks-admin-documents')
        .createSignedUrl(storagePath, 3600);
      const documentPayload = {
        document_number: documentNumber,
        title: filename,
        file_name: filename,
        file_size: fileBuffer.length,
        mime_type: attachment.contentType,
        storage_bucket: 'kdadks-admin-documents',
        storage_path: storagePath,
        file_url: signedData?.signedUrl || '',
        category: 'email_attachment',
        entity_type: 'email',
        entity_code: entityCode,
        entity_association_status: associationStatus,
        source: 'email',
        source_email: email.from,
        source_email_subject: email.subject,
        source_email_date: email.date,
        description: `Attachment from email: "${email.subject}" to ${email.to}`,
        tags: ['email-ingestion', 'contact@kdadks.com', `entity-${entityCode.toLowerCase()}`],
        company_settings_id: email.company_settings_id,
        uploaded_at: new Date().toISOString(),
        is_active: true,
      };

      const { data: insertedDocument, error: insertError } = await supabase
        .from('documents')
        .insert([documentPayload])
        .select()
        .single();

      if (insertError || !insertedDocument) {
        const { error: cleanupError } = await supabase.storage
          .from('kdadks-admin-documents')
          .remove([storagePath]);
        if (cleanupError) {
          console.error(`Failed to remove unattached file "${storagePath}":`, cleanupError);
        }
        throw new Error(`Failed to record attachment "${filename}": ${insertError?.message || 'No document returned.'}`);
      }

      ingestedDocuments.push(insertedDocument);
    }

    return {
      statusCode: 200,
      headers: CORS_HEADERS,
      body: JSON.stringify({
        success: true,
        message: `Successfully ingested ${ingestedDocuments.length} attachment(s) from ${email.from} for ${entityCode} entity`,
        entity: entityCode,
        ingested: ingestedDocuments.length,
        documents: ingestedDocuments,
      }),
    };
  } catch (error) {
    console.error('Inbound email error:', error);
    return {
      statusCode: 500,
      headers: CORS_HEADERS,
      body: JSON.stringify({
        error: 'Failed to process inbound email attachments.',
        details: error.message,
        partial_ingested: ingestedDocuments.length,
      }),
    };
  }
};
