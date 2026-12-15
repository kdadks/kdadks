const {
  EsignAuthError,
  authorizeDocumentSigning,
  issueEsignToken
} = require('./lib/esign-auth');

function escapeHtml(value) {
  return value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[character]);
}

function validateSigningUrl(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  const configuredDomains = (process.env.ESIGN_SIGNING_DOMAINS || 'docuseal.com,docuseal.eu')
    .split(',')
    .map((domain) => domain.trim().toLowerCase())
    .filter(Boolean);
  return url.protocol === 'https:' &&
    !url.username &&
    !url.password &&
    configuredDomains.some((domain) =>
      url.hostname.toLowerCase() === domain ||
      url.hostname.toLowerCase().endsWith(`.${domain}`)
    );
}

exports.handler = async (event) => {
  const headers = {
    'Cache-Control': 'no-store',
    'Content-Type': 'application/json'
  };
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, headers, body: JSON.stringify({ error: 'METHOD_NOT_ALLOWED' }) };
  }

  try {
    const body = JSON.parse(event.body || '{}');
    const documentType = String(body.document_type || 'CONTRACT').toUpperCase();
    const user = await authorizeDocumentSigning(event, body.tenant_id, documentType);
    const { signer_email, signer_name, contract_title, signing_url } = body;
    if (
      typeof body.document_id !== 'string' ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(body.document_id) ||
      typeof signer_email !== 'string' ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(signer_email) ||
      typeof body.signer_id !== 'string' ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(body.signer_id) ||
      typeof signer_name !== 'string' ||
      !signer_name.trim() ||
      signer_name.length > 200 ||
      typeof contract_title !== 'string' ||
      !contract_title.trim() ||
      contract_title.length > 250 ||
      !validateSigningUrl(signing_url)
    ) {
      return {
        statusCode: 400,
        headers,
        body: JSON.stringify({ error: 'INVALID_SIGNING_INVITE' })
      };
    }

    const { token, api_base_url } = issueEsignToken(
      user.id,
      body.tenant_id,
      documentType,
      user.email
    );
    const normalizedSignerName = signer_name.trim();
    const normalizedTitle = contract_title.trim();
    const normalizedSignerEmail = signer_email.trim().toLowerCase();
    const supabaseKey =
      process.env.SUPABASE_PUBLISHABLE_KEY || process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
    const statusResponse = await fetch(
      `${api_base_url}/api/v1/esign/documents/${body.document_id}/status`,
      {
        headers: {
          Authorization: `Bearer ${token}`,
          ...(supabaseKey ? { apikey: supabaseKey } : {})
        },
        signal: AbortSignal.timeout(35000)
      }
    );
    if (!statusResponse.ok) {
      throw new EsignAuthError(502, 'The eSign service could not verify this invitation');
    }
    const document = await statusResponse.json();
    const signer = document.signers?.find((item) =>
      item.id === body.signer_id &&
      item.email?.toLowerCase() === normalizedSignerEmail &&
      item.name?.trim() === normalizedSignerName &&
      item.signing_url === signing_url
    );
    if (!signer || document.id !== body.document_id || document.title?.trim() !== normalizedTitle) {
      throw new EsignAuthError(403, 'This signing link is not active for the specified signer and contract');
    }

    const apiKey = process.env.RESEND_API_KEY;
    const sender = process.env.SENDER_EMAIL || 'contact@kdadks.com';
    if (!apiKey) throw new EsignAuthError(503, 'Email delivery is not configured');

    const safeName = escapeHtml(signer_name.trim());
    const safeTitle = escapeHtml(document.title);
    const safeUrl = escapeHtml(signing_url);
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        from: `KDADKS <${sender}>`,
        to: [signer_email.trim()],
        subject: `Signature requested: ${document.title.replace(/[\r\n]/g, ' ')}`,
        text: `Hello ${signer_name.trim()},\n\nPlease review and sign "${document.title}":\n${signing_url}\n`,
        html: `<p>Hello ${safeName},</p><p>Please review and sign <strong>${safeTitle}</strong>.</p><p><a href="${safeUrl}">Review and sign document</a></p>`
      }),
      signal: AbortSignal.timeout(15000)
    });
    if (!response.ok) {
      console.error('Resend rejected an eSign invitation:', response.status);
      return {
        statusCode: 502,
        headers,
        body: JSON.stringify({ error: 'SIGNING_INVITE_DELIVERY_FAILED' })
      };
    }
    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({ sent: true })
    };
  } catch (error) {
    const statusCode = error instanceof EsignAuthError ? error.statusCode : 500;
    if (statusCode >= 500) console.error('Failed to send eSign invitation:', error.message);
    return {
      statusCode,
      headers,
      body: JSON.stringify({
        error: statusCode === 500 ? 'SIGNING_INVITE_DELIVERY_FAILED' : 'SIGNING_INVITE_REQUEST_REJECTED',
        message: statusCode === 500 ? 'The signing invitation could not be sent' : error.message
      })
    };
  }
};
