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

The API sets tenant context per PostgreSQL transaction and relies on forced RLS
for isolation. It accepts no tenant ID from request bodies or headers. Keep the
DocuSeal API key server-side. Signer `embed_src` URLs are bearer capabilities:
they are returned only to the trusted backend, excluded from audit events, and
must be delivered privately to the intended signer.

## Admin contract workflow

From Admin → Contracts, use the send-for-signature action on a contract. The
application creates a signing-only PDF copy with DocuSeal fields, uploads it
to the private eSign bucket, and links it to the existing contract UUID. The
ordinary PDF download remains unchanged.

The workflow is sequential: the contract owner (Party A) signs first. Only
after the owner signs does DocuSeal make the customer (Party B) eligible; open
the signing status and use **Email signing link** to send the customer's link.
After both signatures, status refresh stores the completed PDF in private
Supabase Storage, records its hash and workflow state in the isolated eSign
PostgreSQL database, and marks the existing contract signed/active. The
completed file can then be downloaded from the signing status panel.

## Signing API workflow

1. Upload one PDF (maximum 25 MB) to `POST /documents`. The service validates
   the PDF header, hashes the original, and stores it in the private bucket.
2. Add 1-20 signers using `POST /documents/:id/signers`. Each signer role
   defaults to `Signer1`, `Signer2`, etc.; an explicit role may be supplied.
3. Add DocuSeal text tags to the uploaded PDF. Tags must use the exact signer
   role, for example:

   ```text
   {{Signature;role=Signer1;type=signature}}
   {{Date;role=Signer1;type=date}}
   ```

4. Call `POST /documents/:id/send`. The service sends the PDF and signers to
   DocuSeal with provider email disabled, then returns `signing_url` values for
   signers DocuSeal has made eligible. The existing application backend remains
   responsible for invitation email. In sequential workflows this is normally
   the first signer; subsequent links appear in status after earlier signers
   complete. Parallel requests use DocuSeal's random order so all parties can
   sign.
5. Poll `GET /documents/:id/status`. The API refreshes signer/submission states
   from DocuSeal and, after DocuSeal reports completion, retrieves the final PDF
   and stores it privately. `GET /documents/:id/download` returns only that
   locally stored completed PDF.

If a create request times out or returns an ambiguous server error, the request
is marked `UNKNOWN` and must not be submitted again automatically. Reconcile
the submission in DocuSeal before taking further action. Status refresh is
polling-based; the API does not expose a DocuSeal webhook.

DocuSeal's completed status is not an independent legal or cryptographic
assessment by this service. Do not describe a signature as AES, QES, or valid
under both EU and Indian law based only on this workflow. Confirm applicable
identity, assurance, retention, and jurisdiction requirements with qualified
reviewers.

## Configure and run

1. Copy `.env.example` to `.env`; use unique random database and JWT secrets.
2. Configure a private Supabase Storage bucket and its server-side Secret key.
   The current environment variable is named `SUPABASE_SERVICE_ROLE_KEY`; do
   not put a publishable key there.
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
   used by the signing links.
   For local frontend testing, run `npm run dev:netlify` so the Netlify
   authorization and invitation functions are available; local Vite/Netlify
   origins on ports 3000, 5173, and 8888 are allowed by the Compose defaults.

The DocuSeal API configuration may be omitted to run the service without
signing; send operations then return `503 INTEGRATION_NOT_CONFIGURED`.

The Docker entrypoint applies numbered migrations automatically before the API
starts. For a separately managed PostgreSQL database, run `npm run migrate`
against that same eSign database. Migration `004_contract_reference.sql`
provides the contract UUID lookup used by the Admin UI. Migrations are
append-only; the previous CSC migration remains in history, but the runtime no
longer loads or calls CSC or DSS adapters.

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
