/**
 * @param {string | undefined | null} rawOrigins
 * @param {string} [fallback]
 * @returns {string[]}
 */
export function parseAllowedOrigins(rawOrigins, fallback = 'https://kdadks.com') {
  return (rawOrigins || fallback)
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
}

/**
 * @param {string | null} origin
 * @param {Set<string>} allowedOrigins
 * @returns {Record<string, string>}
 */
export function getCorsHeaders(origin, allowedOrigins) {
  if (!origin || !allowedOrigins.has(origin)) return {};
  return {
    'Access-Control-Allow-Origin': origin,
    Vary: 'Origin'
  };
}

/**
 * @param {Request} request
 * @param {Set<string>} allowedOrigins
 * @returns {Response | null}
 */
export function createCorsPreflightResponse(request, allowedOrigins) {
  if (request.method !== 'OPTIONS') return null;

  const origin = request.headers.get('origin');
  const corsHeaders = getCorsHeaders(origin, allowedOrigins);
  if (!corsHeaders['Access-Control-Allow-Origin']) {
    return new Response(null, { status: 403 });
  }

  return new Response(null, {
    status: 204,
    headers: {
      ...corsHeaders,
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Authorization, Content-Type, apikey'
    }
  });
}
