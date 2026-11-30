const {
  EsignAuthError,
  authorizeContractSigning,
  issueEsignToken
} = require('./lib/esign-auth');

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
    const tenantId = body.tenant_id;
    const user = await authorizeContractSigning(event, tenantId);
    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({ ...issueEsignToken(user.id, tenantId) })
    };
  } catch (error) {
    const statusCode = error instanceof EsignAuthError ? error.statusCode : 500;
    if (statusCode >= 500) console.error('Failed to issue eSign token:', error.message);
    return {
      statusCode,
      headers,
      body: JSON.stringify({
        error: statusCode === 500 ? 'ESIGN_TOKEN_ISSUE_FAILED' : 'ESIGN_TOKEN_REQUEST_REJECTED',
        message: statusCode === 500 ? 'The eSign token could not be issued' : error.message
      })
    };
  }
};
