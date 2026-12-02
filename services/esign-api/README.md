# KDADKS DocuSeal eSign API

This independently deployable Node.js service stores originals and completed
PDFs in a private Supabase Storage bucket, keeps tenant-scoped workflow and
audit data in PostgreSQL, and delegates signer sessions to DocuSeal's
submissions API. It does not use CSC or DSS. The Admin frontend calls this API
with a short-lived tenant-scoped JWT issued by a Netlify Function; it never
calls DocuSeal or Supabase Storage directly. Signing links are verified and
emailed by a trusted Netlify Function.

## Trust and access

Internal API tokens are issued only by the trusted application backend and
contain:

- `iss` and `aud`: the configured `ESIGN_JWT_ISSUER` and `ESIGN_JWT_AUDIENCE`
- `sub`: the authenticated actor UUID
- `tenant_id`: the authorized tenant UUID
- `iat` and `exp`: issue and expiry times, with a lifetime of at most 15 minutes

The API connects as the dedicated `esign_app` role, which must be
`NOBYPASSRLS`, through a transaction-mode pooler in hosted deployments. Each
database transaction sets tenant context with transaction-local `set_config`.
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

The Admin uses `POST /signing-requests` with the PDF, document type, source
reference, and registered signers. This is the preferred atomic workflow. The
older `/documents`, `/signers`, and `/send` endpoints remain for compatibility.

## Signing API workflow

1. For the Admin registry workflow, `POST /signing-requests` authorizes,
   freezes, hashes, and stores the PDF, then inserts the document, request,
   signers, and first audit event atomically before contacting DocuSeal.
2. The compatibility flow can upload one PDF (maximum 25 MB) to `POST /documents`.
   The service validates the PDF header, hashes the original, and stores it in
   the private bucket.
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
   and stores it privately. `GET /documents/:id/download` returns only that
   locally stored completed PDF.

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

1. Copy `.env.example` to `.env`; use unique random database and JWT secrets.
2. The API creates the configured storage bucket on startup if it does not
   exist, with private access, PDF-only uploads, and a 25 MB file limit. It
   fails startup if an existing bucket is public. Supply its server-side
   Supabase Secret key; never put a publishable key in
   `SUPABASE_SERVICE_ROLE_KEY`.
3. Set `DOCUSEAL_API_KEY` from your DocuSeal account. The default cloud API URL
   is `https://api.docuseal.com`; set `DOCUSEAL_API_BASE_URL` when using a
   different DocuSeal API host. The API key is sent in the `X-Auth-Token`
   header.
4. Run `docker compose up --build` from this directory when using its local
   `.env`. To use the repository-root `.env` instead, run
   `docker compose --env-file ..\..\.env up --build` from this directory.
   Compose passes only the eSign settings listed above into the API container.
5. Compose binds its API port to loopback by default for local development.
   For a hosted Admin UI, expose only the authenticated API through an HTTPS
   reverse proxy and configure its exact origin in `ESIGN_ALLOWED_ORIGINS`;
   keep PostgreSQL, DocuSeal credentials, and Supabase service credentials
   private.
6. Configure the Netlify site with `ESIGN_API_BASE_URL`, the same
   `ESIGN_JWT_SECRET`, `ESIGN_JWT_ISSUER`, and `ESIGN_JWT_AUDIENCE`, Supabase
   server credentials, `RESEND_API_KEY`, and `SENDER_EMAIL`. Do not prefix
   secrets with `VITE_`. Set `ESIGN_SIGNING_DOMAINS` to the DocuSeal hostnames
   used by the signing links. Set `ESIGN_OUTBOX_URL` in the API to this
   Netlify function URL and configure the same `ESIGN_OUTBOX_SECRET` in the
   API and Netlify. Set `ESIGN_WEBHOOK_SECRET` in the API if callbacks are
   routed through a trusted proxy.
   For local frontend testing, run `npm run dev:netlify` so the Netlify
   authorization and invitation functions are available; local Vite/Netlify
   origins on ports 3000, 5173, and 8888 are allowed by the Compose defaults.

The DocuSeal API configuration may be omitted to run the service without
signing; send operations then return `503 INTEGRATION_NOT_CONFIGURED`.

The Docker entrypoint creates the `esign_app` role as `NOBYPASSRLS` and applies
numbered migrations before the API starts. For hosted Supabase PostgreSQL,
create/alter the dedicated `esign_app NOBYPASSRLS` role using an administrator,
connect through the transaction-mode pooler, and keep `esign` out of the Data
API exposed schemas. Run `npm run migrate` as the dedicated database role.
Migration `004_contract_reference.sql` provides the contract UUID lookup used
by the Admin UI. Migrations are append-only; the previous CSC migration remains
in history, but the runtime no longer loads or calls CSC or DSS adapters.

## API

Except for `GET /health`, paths are prefixed with `/api/v1/esign`.

| Method | Path | Behavior |
| --- | --- | --- |
| `GET` | `/health` | Database readiness |
| `POST` | `/documents` | Multipart PDF upload and SHA-256 |
| `GET` | `/documents/:id` | Tenant-scoped document metadata |
| `POST` | `/documents/:id/signers` | Save role-matched signers and signing order |
| `POST` | `/documents/:id/send` | Create DocuSeal submission; return private signer links |
| `GET` | `/documents/:id/status` | Refresh DocuSeal status and signer links for pending signers |
| `GET` | `/documents/by-reference/:reference/status` | Find a tenant-owned contract signing request by contract UUID |
| `GET` | `/documents/:id/audit` | Local append-only, hash-linked audit events |
| `GET` | `/documents/:id/download` | Completed PDF from private storage only |

## Tests

Run `npm test`. Tests use fake DocuSeal responses and verify request payloads,
email suppression, status/auth behavior, and ambiguous-create handling. They do
not replace testing with a DocuSeal sandbox account.
