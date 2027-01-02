# Functional Test Guide

## Inbound email attachment ingestion

Run this workflow with an isolated Supabase test project and a test mailbox.
Apply `database/migrations/005_allow_email_xml_mime_types.sql` to that project
before sending the test message.

1. Send inbound emails with `.xml.gz` attachments using `application/gzip` and
   `application/x-gzip`, then `.xml` attachments using `application/xml` and
   `text/xml`. Confirm each upload succeeds, each original filename and MIME
   type are retained, and each file is stored in `kdadks-admin-documents`.
2. Confirm an attachment with another disallowed MIME type is still rejected,
   verifying the migration did not broaden the bucket allowlist beyond the four
   specified MIME types.
3. Remove the test document row and its stored object after verification.

## DocuSeal eSign API

Run manual checks in an isolated development environment using a dedicated
Supabase test project, a private test bucket, a non-production PostgreSQL
database, and a DocuSeal sandbox API key. Never use live customer documents or
production credentials.

1. Run `npm test` from `services/esign-api`; the suite uses mocked DocuSeal
   responses and does not require the sandbox.
2. Configure an untracked Edge Function secrets file with the test
   transaction-pooler URL, `esign_app` role, JWT secrets, private Storage
   credentials, and `DOCUSEAL_API_KEY`. Set `DOCUSEAL_API_BASE_URL` to the
   sandbox API host supplied for the account (cloud default:
   `https://api.docuseal.com`).
3. Deploy or serve the Edge Functions against the isolated project. Before
   runtime initialization, send an `OPTIONS` preflight from an allowed origin
   with `Authorization`, `Content-Type`, and `apikey` requested; confirm it
   returns 204 with the matching CORS headers. Confirm an unconfigured origin
   returns 403. Then confirm `GET /health` reports `{"status":"ok"}` and the
   bucket is private. Send a valid JSON body to the protected upload-url route
   without a bearer token and confirm it returns 401. Send JSON to the webhook
   without its secret and confirm it returns 401; these verify Edge event-body
   parsing without creating signing records.
4. Issue short-lived test JWTs from a trusted test backend. Confirm missing,
   expired, wrong-issuer, wrong-audience, malformed-tenant, and cross-tenant
   document requests are rejected.
5. Request a one-time signed upload URL as tenant A, upload a tagged test PDF
   directly to private Storage, then create the signing request. Confirm the
   original is validated, hashed, and stored under the tenant/document path.
6. Add signers whose roles match the PDF's DocuSeal tags (for example
   `{{Signature;role=Signer1;type=signature}}`). Confirm invalid signer data,
   duplicate roles/orders, and changes to a non-draft document are rejected.
7. Send the document. Confirm the API calls `POST /submissions/pdf` with the
   PDF, external signer IDs and `send_email: false`, returns links only for
   currently eligible signers to the trusted backend, and excludes links from
   audit events.
8. Confirm the backend can deliver each returned signer link. Complete signers
   in sequence (and test parallel mode separately); poll status, deliver newly
   eligible signer links, and verify signer/document states follow DocuSeal's
   reported status.
9. After DocuSeal reports completion, confirm the final PDF is retrieved,
   checked as a PDF, SHA-256 indexed, and stored in private storage. Confirm
   download is unavailable before completion and returns a short-lived signed
   URL only for the locally stored PDF afterward.
10. Use a distinct tenant B JWT to confirm document metadata, status, audit,
    and download for tenant A's UUID do not disclose the document.
11. Simulate DocuSeal validation rejection, a network timeout/5xx during
    submission creation, malformed provider responses, signed-PDF retrieval
    failure, and storage/database failures. Confirm ambiguous create attempts
    become `UNKNOWN`, reconciliation binds only one exact provider match, and
    requests are not automatically resubmitted.
12. Exercise declined, expired, and cancelled submissions. Confirm they cannot
    be downloaded as completed documents.
13. Configure a webhook secret and send duplicate webhook callbacks. Confirm
    callbacks only trigger an authoritative DocuSeal refresh, duplicate events
    are no-ops, and completion writes one outbox event. Exercise outbox retries
    and confirm exhausted events stop retrying at the configured attempt cap.
14. Verify the document registry authorizes `CONTRACT` with owner-first
    sequential signers and `QUOTE` with one external customer signer. Complete
    both flows in the sandbox; confirm the outbox activates the contract and
    accepts the quote.
15. Configure the Vault secrets and `pg_cron` job, invoke the scheduled worker,
    and confirm stale requests and pending outbox events are processed.
16. Delete all `TEST_AGENT_` test objects and rows from the isolated test
    environment and remove test submissions from the DocuSeal sandbox.

Do not treat sandbox completion as legal validation or proof of an AES/QES
signature. Confirm applicable identity assurance, jurisdiction, and evidence
requirements with qualified reviewers.

## Admin contract signing flow

Run this workflow only with a test contract, test signer mailboxes, a
non-production Supabase project/private bucket, an isolated eSign PostgreSQL
database, and a DocuSeal test account.

1. Select the matching company entity in Admin → Contracts and use the
   send-for-signature action. Confirm the normal PDF download still works
   unchanged.
   If a request fails, verify the modal identifies the failed authorization,
   Edge API method/path, or private Storage stage. Check status before retrying;
   never retry a request marked `UNKNOWN`. If an authorization or status
   request is stalled, confirm the modal exits its loading state with a timeout
   error and allows the user to retry the status check.
2. Confirm Party A defaults to the selected company entity's name and email from Company Settings (`company_name` / `email`), enter the customer (Party B) email address, and confirm the generated signing copy has a `CompanySigner` field for Party A and a `Customer` field for Party B with sequential order fixed.
3. Confirm only Party A receives the first invitation. Sign as Party A, return
   to the contract status panel, and refresh. Confirm Party B becomes eligible
   only after Party A's signature, then email Party B's signing link.
4. Sign as Party B and refresh status. Confirm the eSign service stores the
   completed PDF in the private Supabase eSign bucket and records completion
   and hashes in the isolated eSign PostgreSQL database. Confirm the existing
   contract is marked signed/active and the signed PDF downloads from Admin.
5. Confirm cross-tenant access is rejected, the customer does not receive a
   link before Party A signs, and incomplete/declined/expired documents cannot
   be downloaded as completed PDFs.
6. Remove all test contracts, uploaded objects, eSign rows, and DocuSeal test
   submissions after verification. Never test using live customer contracts
   or production signer addresses.

## HR Employee Documents (`/admin/hr/employees/documents`)

Run this workflow using a test employee or `TEST_AGENT_` prefixed document and clean up any test records afterward.

1. Open `/admin/hr/employees/documents` and click the **Preview** (eye) icon on an admin-generated document. Confirm the modal previews the exact generated PDF in an iframe (not raw `document_data` JSON), and that clicking **Download** inside the preview modal downloads the PDF.
2. Click the **Preview** (eye) icon on an employee-uploaded document. Confirm it previews the uploaded PDF or image.
3. Click **Edit** on an admin-generated document, modify a subset of fields (leaving other fields untouched), and click **Save & Regenerate PDF**.
4. Confirm the newly generated PDF (for both regular employee and intern documents) includes both the updated fields and all untouched fields from `document_data`, and retains the official Indian IT document formatting (Ref. No., Date, confidentiality marking, structured tables, `en-IN` currency formatting, and `Page X of Y` footer).
5. Click the **Download** button in the `/admin/hr/employees/documents` table row (and in the Preview modal) and confirm it downloads the latest regenerated PDF rather than a stale/cached version.

## Admin Manual Income (`/admin/income/create`)

Run this workflow using a `TEST_AGENT_` prefixed title and delete the test entry immediately afterward.

1. Open `/admin/income/create` (or click **Add Income** on `/admin/income`), fill in a `TEST_AGENT_` prefixed title, amount, tax amount, category, and date, and submit.
2. Confirm the `manual_transactions` insert succeeds without a `428C9` generated-column error on `net_amount`, and the new row displays the computed `net_amount` (`amount - tax_amount`) in the table.
3. Edit the test entry and save; confirm the update succeeds and recalculates `net_amount`.
4. Delete the `TEST_AGENT_` entry via the table delete action so no test data remains.
