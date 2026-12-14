import { supabase, supabasePublishableKey } from '../config/supabase';
import type { EsignDocumentStatus, EsignSignerInput, EsignSignerStatus } from '../types/esign';

interface EsignTokenResponse {
  token: string;
  api_base_url: string;
}

interface EsignRequestOptions {
  method?: string;
  headers?: Record<string, string>;
  body?: FormData | string;
}

const ESIGN_REQUEST_TIMEOUT_MS = 45_000;

function isTimeoutError(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'TimeoutError';
}

async function fetchWithStage(
  stage: string,
  input: RequestInfo | URL,
  init?: RequestInit
): Promise<Response> {
  try {
    return await fetch(input, {
      ...init,
      signal: AbortSignal.timeout(ESIGN_REQUEST_TIMEOUT_MS)
    });
  } catch (error) {
    if (isTimeoutError(error)) {
      throw new Error(`${stage}: request timed out after ${ESIGN_REQUEST_TIMEOUT_MS / 1000} seconds`);
    }
    const reason = error instanceof Error ? error.message : 'Network request failed';
    throw new Error(`${stage}: ${reason}`);
  }
}

async function readJsonResponse<T>(response: Response): Promise<T> {
  const contentType = response.headers.get('content-type') ?? '';
  if (!/\bjson\b/i.test(contentType)) {
    throw new Error(
      `The eSign API returned a non-JSON response (HTTP ${response.status}). ` +
      'Check that ESIGN_API_BASE_URL points to the deployed Supabase eSign Edge Function.'
    );
  }
  try {
    return await response.json() as T;
  } catch (error) {
    if (isTimeoutError(error)) {
      throw new Error(`The eSign API response timed out after ${ESIGN_REQUEST_TIMEOUT_MS / 1000} seconds`);
    }
    throw new Error('The eSign API returned malformed JSON. Check the API or proxy logs.');
  }
}

async function getApiCredentials(
  tenantId: string,
  documentType: 'CONTRACT' | 'QUOTE' = 'CONTRACT'
): Promise<EsignTokenResponse> {
  const { data: { session }, error } = await supabase.auth.getSession();
  if (error || !session?.access_token) {
    throw new Error('Sign in again before using eSign');
  }
  const response = await fetchWithStage(
    'eSign authorization request failed',
    '/.netlify/functions/esign-token',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${session.access_token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ tenant_id: tenantId, document_type: documentType })
    }
  );
  const result = await response.json().catch((error: unknown) => {
    if (isTimeoutError(error)) {
      throw new Error(`The eSign authorization response timed out after ${ESIGN_REQUEST_TIMEOUT_MS / 1000} seconds`);
    }
    return {};
  });
  if (!response.ok) {
    throw new Error(result.message || 'You are not authorized to send this contract for signature');
  }
  if (typeof result.token !== 'string' || typeof result.api_base_url !== 'string') {
    throw new Error('The eSign authorization service returned an invalid response');
  }
  return result as EsignTokenResponse;
}

async function apiRequest<T>(
  tenantId: string,
  path: string,
  options: EsignRequestOptions = {},
  documentType: 'CONTRACT' | 'QUOTE' = 'CONTRACT'
): Promise<T> {
  const credentials = await getApiCredentials(tenantId, documentType);
  const method = options.method ?? 'GET';
  const response = await fetchWithStage(
    `eSign API ${method} ${path} failed`,
    `${credentials.api_base_url}/api/v1/esign${path}`,
    {
      ...options,
      headers: {
        apikey: supabasePublishableKey,
        Authorization: `Bearer ${credentials.token}`,
        ...(options.headers ?? {})
      }
    }
  );
  const result = await readJsonResponse<Record<string, unknown>>(response);
  if (!response.ok) {
    const message = typeof result.message === 'string'
      ? result.message
      : `eSign request failed (${response.status})`;
    const requestError = new Error(message);
    Object.assign(requestError, {
      status: response.status,
      code: typeof result.error === 'string' ? result.error : undefined
    });
    throw requestError;
  }
  return result as T;
}

export const esignService = {
  async authorizeDocument(
    tenantId: string,
    documentType: 'CONTRACT' | 'QUOTE'
  ): Promise<void> {
    await getApiCredentials(tenantId, documentType);
  },

  async uploadContract(
    tenantId: string,
    contractId: string,
    title: string,
    pdf: Blob,
    fileName: string
  ): Promise<{ id: string }> {
    const form = new FormData();
    form.append('title', title);
    form.append('external_reference', contractId);
    form.append('file', pdf, fileName);
    return apiRequest(tenantId, '/documents', { method: 'POST', body: form });
  },

  async getAuthenticatedActor(): Promise<{ id: string; email: string }> {
    const { data: { session }, error } = await supabase.auth.getSession();
    const user = session?.user;
    const email = user?.email?.trim().toLowerCase();
    if (error || !user?.id || !user.email_confirmed_at || !email) {
      throw new Error('Your signed-in account needs a verified email to sign this contract');
    }
    return { id: user.id, email };
  },

  async createSigningRequest(input: {
    tenantId: string;
    documentType: 'CONTRACT' | 'QUOTE';
    title: string;
    sourceId: string;
    sourceVersion?: number;
    pdf: Blob;
    fileName: string;
    idempotencyKey: string;
    signers: Array<EsignSignerInput & { user_id?: string }>;
  }): Promise<{ document_id: string; request_id: string; status: string; signers: EsignSignerStatus[] }> {
    const upload = await apiRequest<{
      document_id: string;
      storage_key: string;
      upload_token: string;
      bucket: string;
    }>(
      input.tenantId,
      '/signing-requests/upload-url',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ document_type: input.documentType })
      },
      input.documentType
    );
    const uploadResult = await supabase.storage
      .from(upload.bucket)
      .uploadToSignedUrl(upload.storage_key, upload.upload_token, input.pdf, {
        contentType: 'application/pdf'
      })
      .catch((error: unknown) => {
        const reason = error instanceof Error ? error.message : 'Network request failed';
        throw new Error(`Private Storage upload failed: ${reason}`);
      });
    if (uploadResult.error) {
      throw new Error(`The signing PDF could not be uploaded: ${uploadResult.error.message}`);
    }

    return apiRequest(
      input.tenantId,
      '/signing-requests',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          document_id: upload.document_id,
          document_type: input.documentType,
          source_type: input.documentType,
          source_id: input.sourceId,
          source_version: input.sourceVersion ?? 1,
          external_reference: input.sourceId,
          title: input.title,
          signers: input.signers,
          idempotency_key: input.idempotencyKey
        })
      },
      input.documentType
    );
  },

  async addSigners(
    tenantId: string,
    documentId: string,
    signers: EsignSignerInput[],
    signingOrder: 'SEQUENTIAL' | 'PARALLEL'
  ): Promise<void> {
    await apiRequest(tenantId, `/documents/${documentId}/signers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ signers, signing_order: signingOrder })
    });
  },

  async send(tenantId: string, documentId: string): Promise<{ signers: EsignSignerStatus[] }> {
    return apiRequest(tenantId, `/documents/${documentId}/send`, { method: 'POST' });
  },

  async getStatusByContract(
    tenantId: string,
    contractId: string,
    documentType: 'CONTRACT' | 'QUOTE' = 'CONTRACT'
  ): Promise<EsignDocumentStatus> {
    return apiRequest(
      tenantId,
      `/documents/by-reference/${contractId}/status`,
      {},
      documentType
    );
  },

  async download(tenantId: string, documentId: string): Promise<string> {
    const result = await apiRequest<{ download_url: string }>(
      tenantId,
      `/documents/${documentId}/download`
    );
    return result.download_url;
  },

  async emailInvite(
    tenantId: string,
    documentId: string,
    signer: EsignSignerStatus,
    contractTitle: string,
    documentType: 'CONTRACT' | 'QUOTE' = 'CONTRACT'
  ): Promise<void> {
    const { data: { session }, error } = await supabase.auth.getSession();
    if (error || !session?.access_token) {
      throw new Error('Sign in again before sending a signing invitation');
    }
    const response = await fetchWithStage(
      'Signing invitation request failed',
      '/.netlify/functions/esign-invite',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${session.access_token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          tenant_id: tenantId,
          document_type: documentType,
          document_id: documentId,
          signer_id: signer.id,
          signer_email: signer.email,
          signer_name: signer.name,
          contract_title: contractTitle,
          signing_url: signer.signing_url
        })
      }
    );
    if (!response.ok) {
      const result = await response.json().catch(() => ({}));
      throw new Error(result.message || 'The signing link could not be emailed');
    }
  }
};
