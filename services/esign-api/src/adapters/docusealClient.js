import { Buffer } from 'node:buffer';

const MAX_SIGNED_PDF_BYTES = 25 * 1024 * 1024;
const REQUEST_TIMEOUT_MS = 30_000;

export class DocusealApiError extends Error {
  constructor(message, { statusCode = null, mayHaveCreated = false, detail = null } = {}) {
    super(message);
    this.name = 'DocusealApiError';
    this.statusCode = statusCode;
    this.mayHaveCreated = mayHaveCreated;
    this.detail = detail;
  }
}

export class DocusealClient {
  constructor({ baseUrl, apiKey, fetchImpl = fetch }) {
    if (!baseUrl || !apiKey) {
      throw new Error('DocuSeal API base URL and API key are required');
    }

    const parsedBaseUrl = new URL(baseUrl);
    if (
      (parsedBaseUrl.protocol !== 'https:' &&
        !(parsedBaseUrl.protocol === 'http:' &&
          ['localhost', '127.0.0.1', '::1'].includes(parsedBaseUrl.hostname))) ||
      parsedBaseUrl.username ||
      parsedBaseUrl.password ||
      parsedBaseUrl.search ||
      parsedBaseUrl.hash
    ) {
      throw new Error('DocuSeal API base URL must be an HTTPS URL without credentials or query parameters');
    }

    this.baseUrl = parsedBaseUrl.toString().replace(/\/+$/, '');
    this.apiKey = apiKey;
    this.fetchImpl = fetchImpl;
    this.apiHostname = parsedBaseUrl.hostname.toLowerCase();
    this.allowedFileDomain = this.apiHostname === 'api.docuseal.com'
      ? 'docuseal.com'
      : this.apiHostname === 'api.docuseal.eu'
        ? 'docuseal.eu'
        : this.apiHostname;
  }

  isAllowedDocumentUrl(value) {
    let url;
    try {
      url = new URL(value);
    } catch {
      return false;
    }
    const hostname = url.hostname.toLowerCase();
    const hostAllowed =
      hostname === this.allowedFileDomain ||
      hostname.endsWith(`.${this.allowedFileDomain}`);
    const localHttpAllowed =
      url.protocol === 'http:' &&
      ['localhost', '127.0.0.1', '::1'].includes(hostname) &&
      hostname === this.apiHostname;
    return (
      (url.protocol === 'https:' || localHttpAllowed) &&
      !url.username &&
      !url.password &&
      (hostAllowed || hostname === this.apiHostname)
    );
  }

  getSigningUrl(submitter) {
    if (typeof submitter?.embed_src === 'string') {
      return this.isAllowedDocumentUrl(submitter.embed_src) ? submitter.embed_src : null;
    }
    if (typeof submitter?.slug !== 'string' || !/^[A-Za-z0-9_-]{1,256}$/.test(submitter.slug)) {
      return null;
    }

    const signingOrigin = this.apiHostname === 'api.docuseal.com'
      ? 'https://docuseal.com'
      : this.apiHostname === 'api.docuseal.eu'
        ? 'https://docuseal.eu'
        : new URL(this.baseUrl).origin;
    const signingUrl = new URL(`/s/${encodeURIComponent(submitter.slug)}`, signingOrigin).toString();
    return this.isAllowedDocumentUrl(signingUrl) ? signingUrl : null;
  }

  async #request(path, { method = 'GET', body, idempotencyKey } = {}) {
    const isCreateRequest = method === 'POST';
    let response;
    try {
      response = await this.fetchImpl(`${this.baseUrl}/${path}`, {
        method,
        headers: {
          'X-Auth-Token': this.apiKey,
          accept: 'application/json',
          ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
          ...(body ? { 'content-type': 'application/json' } : {})
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
      });
    } catch {
      throw new DocusealApiError('DocuSeal request failed', {
        mayHaveCreated: isCreateRequest
      });
    }

    if (!response.ok) {
      let detail = null;
      try {
        const raw = await response.text();
        if (raw) {
          try {
            const parsed = JSON.parse(raw);
            detail = String(parsed.error ?? parsed.message ?? raw).slice(0, 300);
          } catch {
            detail = raw.slice(0, 300);
          }
        }
      } catch {
        detail = null;
      }
      console.error('DocuSeal API error response:', {
        path,
        method,
        statusCode: response.status,
        detail
      });
      throw new DocusealApiError('DocuSeal rejected the request', {
        statusCode: response.status,
        detail,
        mayHaveCreated: isCreateRequest &&
          (response.status >= 500 || response.status === 408)
      });
    }

    try {
      return await response.json();
    } catch {
      throw new DocusealApiError('DocuSeal returned invalid JSON', {
        statusCode: response.status,
        mayHaveCreated: isCreateRequest
      });
    }
  }

  async createSubmission({
    name,
    fileName,
    pdf,
    signingOrder,
    submitters,
    idempotencyKey,
    expiresAt
  }) {
    const response = await this.#request('submissions/pdf', {
      method: 'POST',
      body: {
        name,
        ...(expiresAt ? { expire_at: expiresAt } : {}),
        order: signingOrder === 'PARALLEL' ? 'random' : 'preserved',
        send_email: false,
        documents: [{ name: fileName, file: pdf.toString('base64') }],
        submitters: submitters.map((submitter) => ({
          name: submitter.name,
          email: submitter.email,
          role: submitter.role,
          order: submitter.signingOrder - 1,
          external_id: submitter.id,
          ...(submitter.requireEmail2fa ? { require_email_2fa: true } : {}),
          send_email: false
        }))
      },
      idempotencyKey
    });

    if (
      !response ||
      (typeof response.id !== 'string' && !Number.isInteger(response.id)) ||
      !Array.isArray(response.submitters)
    ) {
      throw new DocusealApiError('DocuSeal returned an incomplete submission response', {
        mayHaveCreated: true
      });
    }
    return response;
  }

  async getSubmission(submissionId) {
    return this.#request(`submissions/${encodeURIComponent(submissionId)}`);
  }

  async listSubmissions({ query, after, limit = 100 } = {}) {
    const params = new URLSearchParams({ limit: String(limit) });
    if (query) params.set('q', query);
    if (after) params.set('after', String(after));
    return this.#request(`submissions?${params.toString()}`);
  }

  async getSubmissionDocuments(submissionId) {
    return this.#request(`submissions/${encodeURIComponent(submissionId)}/documents?merge=true`);
  }

  async downloadDocument(documentUrl) {
    if (!this.isAllowedDocumentUrl(documentUrl)) {
      throw new DocusealApiError('DocuSeal returned a document URL outside the configured provider');
    }

    let response;
    try {
      response = await this.fetchImpl(documentUrl, {
        method: 'GET',
        redirect: 'error',
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
      });
    } catch {
      throw new DocusealApiError('The completed DocuSeal PDF could not be retrieved');
    }
    if (!response.ok) {
      throw new DocusealApiError('The completed DocuSeal PDF could not be retrieved', {
        statusCode: response.status
      });
    }

    const contentLength = Number(response.headers.get('content-length'));
    if (Number.isFinite(contentLength) && contentLength > MAX_SIGNED_PDF_BYTES) {
      throw new DocusealApiError('The completed DocuSeal PDF exceeds the 25 MB limit');
    }
    if (!response.body) {
      throw new DocusealApiError('DocuSeal returned an empty completed PDF');
    }

    const reader = response.body.getReader();
    const chunks = [];
    let totalBytes = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        totalBytes += value.byteLength;
        if (totalBytes > MAX_SIGNED_PDF_BYTES) {
          await reader.cancel();
          throw new DocusealApiError('The completed DocuSeal PDF exceeds the 25 MB limit');
        }
        chunks.push(Buffer.from(value));
      }
    } catch (error) {
      if (error instanceof DocusealApiError) throw error;
      throw new DocusealApiError('The completed DocuSeal PDF could not be retrieved');
    }
    return Buffer.concat(chunks, totalBytes);
  }
}
