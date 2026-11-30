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

async function getApiCredentials(tenantId: string): Promise<EsignTokenResponse> {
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
    body: JSON.stringify({ tenant_id: tenantId })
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
  options: EsignRequestOptions = {}
): Promise<T> {
  const credentials = await getApiCredentials(tenantId);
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
    contractId: string
  ): Promise<EsignDocumentStatus> {
    return apiRequest(tenantId, `/documents/by-reference/${contractId}/status`);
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
    contractTitle: string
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
