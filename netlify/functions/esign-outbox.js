const { createHmac, timingSafeEqual } = require('node:crypto');
const { getSupabaseAdmin } = require('./lib/esign-auth');

function isValidSignature(body, supplied, secret) {
  if (!secret || typeof supplied !== 'string' || !/^[0-9a-f]{64}$/i.test(supplied)) return false;
  const expected = createHmac('sha256', secret).update(body).digest();
  const actual = Buffer.from(supplied, 'hex');
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

exports.handler = async (event) => {
  const headers = {
    'Cache-Control': 'no-store',
    'Content-Type': 'application/json'
  };
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, headers, body: JSON.stringify({ error: 'METHOD_NOT_ALLOWED' }) };
  }

  const body = event.body || '';
  if (!isValidSignature(body, event.headers?.['x-esign-outbox-signature'], process.env.ESIGN_OUTBOX_SECRET)) {
    return { statusCode: 401, headers, body: JSON.stringify({ error: 'INVALID_SIGNATURE' }) };
  }

  try {
    const message = JSON.parse(body);
    if (
      typeof message.id !== 'string' ||
      typeof message.tenant_id !== 'string' ||
      message.event_type !== 'document.completed'
    ) {
      return { statusCode: 400, headers, body: JSON.stringify({ error: 'INVALID_OUTBOX_EVENT' }) };
    }

    const { sourceType, sourceId } = message.payload || {};
    if (!sourceId) {
      return { statusCode: 200, headers, body: JSON.stringify({ ignored: true }) };
    }
    const supabase = getSupabaseAdmin();
    if (sourceType === 'CONTRACT') {
      const current = await supabase
        .from('contracts')
        .select('status, company_settings_id')
        .eq('id', sourceId)
        .eq('company_settings_id', message.tenant_id)
        .maybeSingle();
      if (current.error) throw current.error;
      if (!current.data) throw new Error('The linked contract was not found');
      if (!['terminated', 'expired'].includes(current.data.status)) {
        const updated = await supabase
          .from('contracts')
          .update({
            signed_by_party_a: true,
            signed_by_party_b: true,
            signed_date: new Date().toISOString().slice(0, 10),
            status: 'active'
          })
          .eq('id', sourceId)
          .eq('company_settings_id', message.tenant_id);
        if (updated.error) throw updated.error;
      }
    } else if (sourceType === 'QUOTE') {
      const current = await supabase
        .from('quotes')
        .select('status, company_settings_id')
        .eq('id', sourceId)
        .eq('company_settings_id', message.tenant_id)
        .maybeSingle();
      if (current.error) throw current.error;
      if (!current.data) throw new Error('The linked quote was not found');
      if (['draft', 'sent'].includes(current.data.status)) {
        const updated = await supabase
          .from('quotes')
          .update({ status: 'accepted', updated_at: new Date().toISOString() })
          .eq('id', sourceId)
          .eq('company_settings_id', message.tenant_id);
        if (updated.error) throw updated.error;
      }
    }

    return { statusCode: 200, headers, body: JSON.stringify({ delivered: true }) };
  } catch (error) {
    console.error('Could not apply eSign completion event:', error.message);
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({ error: 'OUTBOX_DELIVERY_FAILED' })
    };
  }
};
