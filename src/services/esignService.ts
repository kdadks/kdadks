import { supabase } from '../config/supabase';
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

async function getApiCredentials(
  tenantId: string,
  documentType: 'CONTRACT' | 'QUOTE' = 'CONTRACT'
): Promise<EsignTokenResponse> {
  const { data: { session }, error } = await supabase.auth.getSession();
  if (error || !session?.access_token) {
    throw new Error('Sign in again before using eSign');
  }
  const response = await fetch('/.netlify/functions/esign-token', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${session.access_token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ tenant_id: tenantId, document_type: documentType })
  });
  const result = await response.json().catch(() => ({}));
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
  const response = await fetch(`${credentials.api_base_url}/api/v1/esign${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${credentials.token}`,
      ...(options.headers ?? {})
    }
  });
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    const requestError = new Error(error.message || `eSign request failed (${response.status})`);
    Object.assign(requestError, { status: response.status, code: error.error });
    throw requestError;
  }
  return response.json() as Promise<T>;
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
    const form = new FormData();
    form.append('document_type', input.documentType);
    form.append('source_type', input.documentType);
    form.append('source_id', input.sourceId);
    form.append('source_version', String(input.sourceVersion ?? 1));
    form.append('external_reference', input.sourceId);
    form.append('title', input.title);
    form.append('signers', JSON.stringify(input.signers));
    form.append('idempotency_key', input.idempotencyKey);
    form.append('file', input.pdf, input.fileName);
    return apiRequest(
      input.tenantId,
      '/signing-requests',
      { method: 'POST', body: form },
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

  async download(tenantId: string, documentId: string): Promise<Blob> {
    const credentials = await getApiCredentials(tenantId);
    const response = await fetch(
      `${credentials.api_base_url}/api/v1/esign/documents/${documentId}/download`,
      { headers: { Authorization: `Bearer ${credentials.token}` } }
    );
    if (!response.ok) {
      const error = await response.json().catch(() => ({}));
      const requestError = new Error(error.message || `Signed PDF download failed (${response.status})`);
      Object.assign(requestError, { status: response.status, code: error.error });
      throw requestError;
    }
    return response.blob();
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
    const response = await fetch('/.netlify/functions/esign-invite', {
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
    });
    if (!response.ok) {
      const result = await response.json().catch(() => ({}));
      throw new Error(result.message || 'The signing link could not be emailed');
    }
  }
};
