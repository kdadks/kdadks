# KDADKS DocuSeal eSign API

The eSign API and scheduled workers run as Supabase Edge Functions. They store
PDFs in a private Supabase Storage bucket, keep tenant-scoped workflow and
audit data in PostgreSQL, and delegate signer sessions to DocuSeal. Netlify
continues to host the website and its trusted token, invitation, and CRM
callback functions. The browser uploads and downloads PDFs only through
short-lived Supabase Storage signed URLs; it never receives the server Storage
key.

## Trust and access

Internal API tokens are issued only by the trusted Netlify application backend and
contain:

- `iss` and `aud`: the configured `ESIGN_JWT_ISSUER` and `ESIGN_JWT_AUDIENCE`
- `sub`: the authenticated actor UUID
- `tenant_id`: the authorized tenant UUID
- `iat` and `exp`: issue and expiry times, with a lifetime of at most 15 minutes

The Edge Function connects as the dedicated `esign_app` role, which must be
`NOBYPASSRLS`, through Supavisor's transaction-mode pooler. Each database
transaction sets tenant context with transaction-local `set_config`.
Revoke `esign` from `PUBLIC`, `anon`, and `authenticated`; do not add `esign`
to the Supabase Data API exposed schemas. It accepts no tenant ID from request
headers for authenticated routes. Keep the DocuSeal API key server-side.
Signer `embed_src` URLs are bearer capabilities:
they are returned only to the trusted backend, excluded from audit events, and
must be delivered privately to the intended signer.

## Admin contract workflow

From Admin → Contracts, use the send-for-signature action on a contract. The
backend authorizes `contracts.approve`, freezes and hashes the signing PDF,
then creates its document, request, signer rows, and first audit event in one
transaction. The signing-only PDF is stored at
`<tenant_id>/<document_id>/original.pdf`; ordinary PDF downloads are unchanged.

The workflow is sequential: the contract owner (Party A) signs first. The
initial response contains only currently eligible signing links, so the owner
receives the first invitation. After the owner signs, refresh signing status
and use **Email signing link** to send the customer's newly available link.
After both signatures, status refresh stores the completed PDF in private
Supabase Storage, records its hash and workflow state in the isolated eSign
PostgreSQL database, and marks the existing contract signed/active. The
completed file can then be downloaded from the signing status panel.

## Document type registry and signing

`src/documentTypes.js` currently registers:

| Type | Roles (order) | Mode | Expiry | Retention | Permission |
|---|---|---|---|---|---|
| `CONTRACT` | `CompanySigner` (internal), `Customer` (external) | `SIGN` | 30 days | 2555 days | `contracts.approve` |
| `QUOTE` | `Customer` (external) | `SIGN` | 30 days | 2555 days | `quotes.approve` |

Contract owner identity is bound to the short-lived backend token and must sign
first. Contract requests require DocuSeal email 2FA; this is an added mailbox
challenge, not independent identity proof. Registry changes should be reviewed
for role tags, permissions, expiry, and retention together.
Admin → Quotes provides a signing action that generates a signing-only PDF,
links it to the quote UUID, and emails the eligible customer link. Completion
marks the quote accepted through the outbox handler.

The Admin obtains a signed Storage upload URL, uploads the PDF directly to the
private bucket, and sends document metadata and registered signers to
`POST /signing-requests`. The older `/documents`, `/signers`, and `/send`
endpoints remain for compatibility.

## Signing API workflow

1. For the Admin registry workflow, `POST /signing-requests/upload-url`
   authorizes a one-time PDF upload to the private bucket. The browser uploads
   the bytes directly to Storage, then `POST /signing-requests` validates and
   hashes them before inserting the document, request, signers, and first audit
   event atomically and contacting DocuSeal.
2. The compatibility flow accepts multipart uploads at `POST /documents`, but
   the Edge API caps request bodies at 2 MB. Use the signed Storage upload flow
   for PDFs larger than that (up to 25 MB).
3. Add 1-20 signers using `POST /documents/:id/signers`. Each signer role
   defaults to `Signer1`, `Signer2`, etc.; an explicit role may be supplied.
4. Add DocuSeal text tags to the uploaded PDF. Tags must use the exact signer
   role, for example:

   ```text
   {{Signature;role=Signer1;type=signature}}
   {{Date;role=Signer1;type=date}}
   ```

5. Call `POST /documents/:id/send`. The service sends the PDF and signers to
   DocuSeal with provider email disabled, then returns `signing_url` values for
   signers DocuSeal has made eligible. The existing application backend remains
   responsible for invitation email. In sequential workflows this is normally
   the first signer; subsequent links appear in status after earlier signers
   complete. Parallel requests use DocuSeal's random order so all parties can
   sign.
6. Poll `GET /documents/:id/status`. The API refreshes signer/submission states
   from DocuSeal and, after DocuSeal reports completion, retrieves the final PDF
   and stores it privately. `GET /documents/:id/download` returns a
   short-lived signed URL for that locally stored completed PDF.

If a create request times out or returns an ambiguous server error, the request
is marked `UNKNOWN` and is never automatically resubmitted. A reconciliation
worker searches DocuSeal submissions by the saved signer external IDs and binds
only one exact match; otherwise it leaves the request unresolved. It also polls
stale `SENT` and `IN_PROGRESS` submissions. Local idempotency keys protect
duplicate application requests and are sent in an `Idempotency-Key` header;
DocuSeal's public PDF-submission reference does not document provider-side
idempotency, so the header must not be treated as a provider guarantee.

The webhook endpoint is `POST /api/v1/esign/webhooks/docuseal`. It requires
`X-Esign-Webhook-Secret`, deduplicates events, resolves a known provider
reference, and re-fetches the DocuSeal submission before applying status. The
public API documentation available for this implementation does not specify
webhook event names or a signature format; events are only reconciliation
triggers, not trusted status. If the DocuSeal webhook configuration cannot set
the secret header, configure a trusted reverse proxy to inject it and restrict
access to the provider callback.

The reconciliation worker runs every minute. The completion outbox worker
delivers signed-document events to the Netlify `esign-outbox` function with
HMAC verification and retry/backoff. Contract completion marks both signing
parties and activates the contract; quote completion marks the quote accepted.

DocuSeal's completed status is not an independent legal or cryptographic
assessment by this service. Do not describe a signature as AES, QES, or valid
under both EU and Indian law based only on this workflow. Confirm applicable
identity, assurance, retention, and jurisdiction requirements with qualified
reviewers.

## Configure and run

1. Apply the eSign migrations to the Supabase database using an administrator.
   The runtime database connection is separate: configure
   `ESIGN_DATABASE_URL` with the transaction-mode Supavisor URL and the
   `esign_app` login, which must be `NOBYPASSRLS`. Keep the `esign` schema out
   of the Data API exposed schemas.
2. Copy `.env.example` to an untracked local secrets file. Set
   `ESIGN_STORAGE_SECRET_KEY` to a server-only Supabase secret/service-role
   key. On the first function invocation, the configured bucket is created as
   private, PDF-only, with a 25 MB file limit; public buckets are rejected.
3. Configure `DOCUSEAL_API_KEY` and, if needed, `DOCUSEAL_API_BASE_URL`
   (default `https://api.docuseal.com`). The key is sent in the
   `X-Auth-Token` header.
4. Set the Edge Function secrets from the local file with
   `supabase secrets set --env-file <untracked-secrets-file>`, then deploy:
   `supabase functions deploy esign-api` and
   `supabase functions deploy esign-worker`. The function config disables the
   gateway JWT check because the API validates its short-lived custom JWT and
   the webhook validates its own secret header.
5. In Netlify, set `ESIGN_API_BASE_URL` to
   `https://<project-ref>.supabase.co/functions/v1/esign-api`. Also set the
   same `ESIGN_JWT_SECRET`, `ESIGN_JWT_ISSUER`, and `ESIGN_JWT_AUDIENCE` used
   by the Edge Function, plus the existing Supabase auth/service credentials,
   `RESEND_API_KEY`, `SENDER_EMAIL`, and `ESIGN_SIGNING_DOMAINS`. Do not prefix
   secrets with `VITE_`.
6. Store `ESIGN_WORKER_SECRET`, the worker URL, and the Supabase publishable
   key in Vault as `esign_worker_secret`, `esign_worker_url`, and
   `esign_publishable_key`. After deploying the functions, run
   `scripts/schedule-worker.sql` once in the Supabase SQL Editor as an
   administrator to schedule reconciliation/outbox delivery every minute.
7. Set `ESIGN_OUTBOX_URL` to the existing Netlify
   `/.netlify/functions/esign-outbox` endpoint and configure the same
   `ESIGN_OUTBOX_SECRET` in Supabase and Netlify. Configure DocuSeal's webhook
   URL as
   `https://<project-ref>.supabase.co/functions/v1/esign-api/webhook` and set
   `X-Esign-Webhook-Secret`. The handler also accepts
   `/api/v1/esign/webhooks/docuseal`. If DocuSeal cannot send the secret
   header, leave callbacks disabled and rely on scheduled reconciliation.
8. Use the existing Netlify authorization and invitation functions for local
   Admin testing (`npm run dev:netlify`). The Edge API permits only origins
   listed in `ESIGN_ALLOWED_ORIGINS`.

The Edge Function uses the transaction-mode pooler, with prepared statements
disabled by the Deno PostgreSQL driver. Large PDFs never pass through the Edge
Function request body: Storage signed uploads/downloads keep the function
payload small and avoid body-size limits. Supabase Edge Functions have a 2s
CPU budget and 256 MB memory, so provider/file operations remain network-bound
and PDF processing is size-limited.
For Edge Function requests, JSON and webhook raw bodies are decoded from the
serverless event buffer instead of Node stream parsers; local Express requests
continue to use the standard Express parsers.

The previous CSC migration remains in history, but runtime code no longer
loads or calls CSC or DSS adapters. Run the Node unit tests from this directory
with `npm test`; run a local Edge Runtime using
`supabase functions serve esign-api --env-file <untracked-secrets-file>`.

## API

Except for `GET /health`, paths are prefixed with `/api/v1/esign`.

| Method | Path | Behavior |
| --- | --- | --- |
| `GET` | `/health` | Database readiness |
| `POST` | `/signing-requests/upload-url` | Authorize and create one-time signed PDF upload |
| `POST` | `/signing-requests` | Create the atomic DocuSeal signing request from stored PDF |
| `POST` | `/documents` | Multipart PDF upload and SHA-256 |
| `GET` | `/documents/:id` | Tenant-scoped document metadata |
| `POST` | `/documents/:id/signers` | Save role-matched signers and signing order |
| `POST` | `/documents/:id/send` | Create DocuSeal submission; return private signer links |
| `GET` | `/documents/:id/status` | Refresh DocuSeal status and signer links for pending signers |
| `GET` | `/documents/by-reference/:reference/status` | Find a tenant-owned contract signing request by contract UUID |
| `GET` | `/documents/:id/audit` | Local append-only, hash-linked audit events |
| `GET` | `/documents/:id/download` | Short-lived signed URL for completed private PDF |

## Tests

Run `npm test`. Tests use fake DocuSeal responses and verify request payloads,
email suppression, status/auth behavior, and ambiguous-create handling. They do
not replace testing with a DocuSeal sandbox account.
