const { createClient } = require('@supabase/supabase-js');
const { createHmac } = require('node:crypto');

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const DOCUMENT_PERMISSION = Object.freeze({
  CONTRACT: { module: 'contracts', action: 'approve' },
  QUOTE: { module: 'quotes', action: 'approve' }
});

class EsignAuthError extends Error {
  constructor(statusCode, message) {
    super(message);
    this.statusCode = statusCode;
  }
}

function getBearerToken(event) {
  const authorization = event.headers?.authorization || event.headers?.Authorization || '';
  return authorization.startsWith('Bearer ') ? authorization.slice(7) : '';
}

function getSupabaseAdmin() {
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new EsignAuthError(500, 'Supabase server credentials are not configured');
  }
  return createClient(url, key, {
    db: { schema: 'kdadks' },
    auth: { autoRefreshToken: false, persistSession: false }
  });
}

async function authorizeDocumentSigning(event, tenantId, documentType = 'CONTRACT') {
  const type = String(documentType || '').toUpperCase();
  const permission = DOCUMENT_PERMISSION[type];
  if (!permission) {
    throw new EsignAuthError(400, 'A supported document_type is required');
  }
  if (!UUID_PATTERN.test(tenantId || '')) {
    throw new EsignAuthError(400, 'A valid tenant ID is required');
  }

  const bearer = getBearerToken(event);
  if (!bearer) throw new EsignAuthError(401, 'A Supabase access token is required');

  const supabase = getSupabaseAdmin();
  const { data: userData, error: userError } = await supabase.auth.getUser(bearer);
  const user = userData?.user;
  if (userError || !user?.id) {
    throw new EsignAuthError(401, 'The Supabase access token is invalid or expired');
  }
  if (type === 'CONTRACT' && !user.email_confirmed_at) {
    throw new EsignAuthError(403, 'Confirm your account email before signing as the contract owner');
  }

  if (user.email?.toLowerCase() !== 'admin@kdadks.com') {
    const query = supabase
      .from('user_role_assignments')
      .select('id, user_id, email, status, company_settings_id, role:role_id(slug, status, permissions)')
      .eq('status', 'active');
    const queries = [query.eq('user_id', user.id)];
    if (user.email) {
      queries.push(
        supabase
          .from('user_role_assignments')
          .select('id, user_id, email, status, company_settings_id, role:role_id(slug, status, permissions)')
          .eq('status', 'active')
          .eq('email', user.email)
      );
    }

    const results = await Promise.all(queries);
    if (results.some((result) => result.error)) {
      throw new EsignAuthError(503, 'Document signing permission could not be verified');
    }
    const assignments = [...new Map(
      results.flatMap((result) => result.data ?? []).map((assignment) => [assignment.id, assignment])
    ).values()];
    const assigned = assignments.some((assignment) => {
      const role = Array.isArray(assignment.role) ? assignment.role[0] : assignment.role;
      const identityMatches =
        assignment.user_id === user.id ||
        (user.email && assignment.email?.toLowerCase() === user.email.toLowerCase());
      const scopeMatches =
        assignment.company_settings_id === null ||
        assignment.company_settings_id === undefined ||
        assignment.company_settings_id === tenantId;
      const actions = role?.permissions?.[permission.module];
      return identityMatches &&
        scopeMatches &&
        role?.status === 'active' &&
        (role.slug === 'super_admin' ||
          (Array.isArray(actions) && actions.includes(permission.action)));
    });
    if (!assigned) {
      throw new EsignAuthError(403, `You do not have ${permission.module} approval permission for this entity`);
    }
  }

  return user;
}

async function authorizeContractSigning(event, tenantId) {
  return authorizeDocumentSigning(event, tenantId, 'CONTRACT');
}

function issueEsignToken(userId, tenantId, documentType = 'CONTRACT', email = null) {
  const secret = process.env.ESIGN_JWT_SECRET;
  const issuer = process.env.ESIGN_JWT_ISSUER;
  const audience = process.env.ESIGN_JWT_AUDIENCE;
  const apiBaseUrl = process.env.ESIGN_API_BASE_URL;
  if (!secret || Buffer.byteLength(secret, 'utf8') < 32 || !issuer || !audience || !apiBaseUrl) {
    throw new EsignAuthError(503, 'eSign token or API configuration is incomplete');
  }

  const now = Math.floor(Date.now() / 1000);
  const payload = {
    iss: issuer,
    aud: audience,
    sub: userId,
    tenant_id: tenantId,
    document_type: String(documentType).toUpperCase(),
    ...(email ? { email: email.toLowerCase() } : {}),
    iat: now,
    exp: now + 10 * 60
  };
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const unsigned = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode(payload)}`;
  const signature = createHmac('sha256', secret).update(unsigned).digest('base64url');
  let apiUrl;
  try {
    apiUrl = new URL(apiBaseUrl);
  } catch {
    throw new EsignAuthError(500, 'ESIGN_API_BASE_URL must be a valid URL');
  }
  if (
    !['http:', 'https:'].includes(apiUrl.protocol) ||
    (apiUrl.protocol === 'http:' && !['localhost', '127.0.0.1', '::1'].includes(apiUrl.hostname))
  ) {
    throw new EsignAuthError(500, 'ESIGN_API_BASE_URL must use HTTPS except for local development');
  }

  return {
    token: `${unsigned}.${signature}`,
    api_base_url: apiUrl.toString().replace(/\/+$/, ''),
    expires_at: new Date(payload.exp * 1000).toISOString()
  };
}

module.exports = {
  EsignAuthError,
  getSupabaseAdmin,
  authorizeDocumentSigning,
  authorizeContractSigning,
  issueEsignToken
};
