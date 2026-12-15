import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, Download, RefreshCw, Send, X } from 'lucide-react';
import { contractService } from '../../services/contractService';
import { generateContractPDF } from '../../utils/contractPDFGenerator';
import { esignService } from '../../services/esignService';
import type { CompanySettings } from '../../types/invoice';
import type { ContractWithDetails } from '../../types/contract';
import type { EsignDocumentStatus, EsignSignerStatus } from '../../types/esign';

interface SendContractForSignatureModalProps {
  contract: ContractWithDetails;
  company: CompanySettings;
  onClose: () => void;
  onSuccess: (message: string) => void;
}

interface SignerForm {
  email: string;
}

function isHttpStatus(error: unknown, status: number): boolean {
  return error instanceof Error &&
    'status' in error &&
    (error as Error & { status?: number }).status === status;
}

function getDefaultSigners(companyEmail?: string): SignerForm[] {
  return [
    { email: companyEmail?.trim() ?? '' },
    { email: '' }
  ];
}

const SendContractForSignatureModal: React.FC<SendContractForSignatureModalProps> = ({
  contract,
  company,
  onClose,
  onSuccess
}) => {
  const [signers, setSigners] = useState<SignerForm[]>(() => getDefaultSigners(company.email));
  const [documentStatus, setDocumentStatus] = useState<EsignDocumentStatus | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [statusLookupFailed, setStatusLookupFailed] = useState(false);
  const [sending, setSending] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [emailingSignerId, setEmailingSignerId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState('');
  const [emailFailures, setEmailFailures] = useState<string[]>([]);
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const completionSyncStarted = useRef(false);
  const onSuccessRef = useRef(onSuccess);
  onSuccessRef.current = onSuccess;

  const refreshStatus = async (showErrors = true) => {
    setLoadingStatus(true);
    try {
      const status = await esignService.getStatusByContract(company.id, contract.id);
      setDocumentStatus(status);
      setStatusLookupFailed(false);
      setErrorMessage('');
    } catch (error) {
      if (isHttpStatus(error, 404)) {
        setDocumentStatus(null);
        setStatusLookupFailed(false);
        setErrorMessage('');
      } else {
        setStatusLookupFailed(true);
        if (showErrors) {
          setErrorMessage(error instanceof Error ? error.message : 'Could not load signing status');
        }
      }
    } finally {
      setLoadingStatus(false);
    }
  };

  useEffect(() => {
    void refreshStatus();
  }, [company.id, contract.id]);

  useEffect(() => {
    setSigners(getDefaultSigners(company.email));
  }, [company.id, company.email]);

  useEffect(() => {
    if (documentStatus?.status !== 'COMPLETED' || completionSyncStarted.current) return;
    completionSyncStarted.current = true;
    const syncContractSignatures = async () => {
      try {
        if (!contract.signed_by_party_a) {
          await contractService.signContract(contract.id, 'party_a');
        }
        if (!contract.signed_by_party_b) {
          await contractService.signContract(contract.id, 'party_b');
        }
        onSuccessRef.current('Both parties signed. The signed PDF is stored privately and the contract is marked active.');
      } catch (error) {
        completionSyncStarted.current = false;
        setErrorMessage(
          `The signed PDF is stored, but the contract record could not be updated: ${
            error instanceof Error ? error.message : 'Unknown error'
          }`
        );
      }
    };
    void syncContractSignatures();
  }, [documentStatus?.status, contract.id, contract.signed_by_party_a, contract.signed_by_party_b]);

  const handleSend = async () => {
    const contractTitle = contract.contract_title.trim();
    const partyAName = (company.company_name || contract.party_a_name).trim();
    const partyBName = contract.party_b_name.trim();
    const preparedSigners = signers.map((signer, index) => ({
      name: index === 0 ? partyAName : partyBName,
      email: signer.email.trim(),
      role: index === 0 ? 'CompanySigner' : 'Customer',
      signing_order: index + 1
    }));
    const needsSignerSetup = !documentStatus?.signers.length;
    if (needsSignerSetup && preparedSigners.some((signer) =>
      !signer.name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(signer.email)
    )) {
      setErrorMessage('Enter a valid name and email address for every signer (check Company Settings email for Party A).');
      return;
    }
    if (documentStatus?.status === 'UNKNOWN') {
      setErrorMessage('DocuSeal may already have created this submission. Reconcile it before retrying.');
      return;
    }
    if (documentStatus && documentStatus.status !== 'DRAFT') {
      setErrorMessage('This contract already has an active or completed signing request.');
      return;
    }

    setSending(true);
    setErrorMessage('');
    setEmailFailures([]);
    try {
      if (!documentStatus?.id) {
        await esignService.authorizeDocument(company.id, 'CONTRACT');
      }
      let documentId = documentStatus?.id;
      const failedInvites: string[] = [];
      let invitedCount = 0;
      if (!documentId) {
        const pdf = await generateContractPDF(contract, company, {
          docusealSigners: preparedSigners.map(({ name, role }) => ({ name, role }))
        });
        const filename = `${contract.contract_number}_${contract.party_b_name.replace(/\s+/g, '_')}.pdf`;
        const request = await esignService.createSigningRequest({
          tenantId: company.id,
          documentType: 'CONTRACT',
          title: contractTitle,
          sourceId: contract.id,
          pdf: pdf.output('blob'),
          fileName: filename,
          idempotencyKey,
          signers: preparedSigners
        });
        documentId = request.document_id;
        const eligibleSigners = request.signers.filter((item) => item.signing_url);
        invitedCount = eligibleSigners.length;
        for (const signer of eligibleSigners) {
          try {
            await esignService.emailInvite(company.id, documentId, signer, contractTitle);
          } catch {
            failedInvites.push(signer.email);
          }
        }
        setEmailFailures(failedInvites);
      } else {
        if (needsSignerSetup) {
          await esignService.addSigners(company.id, documentId, preparedSigners, 'SEQUENTIAL');
        }
        const response = await esignService.send(company.id, documentId);
        const eligibleSigners = response.signers.filter((item) => item.signing_url);
        invitedCount = eligibleSigners.length;
        for (const signer of eligibleSigners) {
          try {
            await esignService.emailInvite(company.id, documentId, signer, contractTitle);
          } catch {
            failedInvites.push(signer.email);
          }
        }
        setEmailFailures(failedInvites);
      }
      if (!documentId) {
        throw new Error('The signing request was created without a document reference');
      }
      const status = await esignService.getStatusByContract(company.id, contract.id);
      setDocumentStatus(status);
      onSuccessRef.current(
        failedInvites.length
          ? 'Signing request created; at least one invitation email failed.'
          : invitedCount === 0
            ? 'Signing request created. Click "Email signing link" below if a signer link is available.'
            : 'Signing request created and Party A invitation email sent.'
      );
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Could not send this contract for signature');
      await refreshStatus(false);
    } finally {
      setSending(false);
    }
  };

  const handleEmailInvite = async (signer: EsignSignerStatus) => {
    if (!documentStatus) return;
    setEmailingSignerId(signer.id);
    setErrorMessage('');
    try {
      await esignService.emailInvite(company.id, documentStatus.id, signer, contract.contract_title.trim());
      onSuccessRef.current(`Signing invitation sent to ${signer.email}.`);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'The invitation email could not be sent');
    } finally {
      setEmailingSignerId(null);
    }
  };

  const handleDownload = async () => {
    if (!documentStatus) return;
    setDownloading(true);
    setErrorMessage('');
    try {
      const url = await esignService.download(company.id, documentStatus.id);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `${contract.contract_number}_signed.pdf`;
      anchor.target = '_blank';
      anchor.rel = 'noopener noreferrer';
      anchor.click();
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Could not download the signed PDF');
    } finally {
      setDownloading(false);
    }
  };

  const requestStatus = documentStatus?.signing_request?.status ?? documentStatus?.status;
  const canSend = !loadingStatus &&
    !statusLookupFailed &&
    (!documentStatus || documentStatus.status === 'DRAFT') &&
    documentStatus?.status !== 'UNKNOWN';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-lg bg-white shadow-xl">
        <div className="flex items-center justify-between border-b px-6 py-4">
          <div>
            <h2 className="text-lg font-semibold text-gray-900">Send contract for signature</h2>
            <p className="mt-1 text-sm text-gray-500">{contract.contract_number} · {contract.contract_title}</p>
          </div>
          <button onClick={onClose} className="rounded p-2 text-gray-500 hover:bg-gray-100" aria-label="Close">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-5 px-6 py-5">
          {errorMessage && (
            <div className="flex gap-2 rounded-md bg-red-50 p-3 text-sm text-red-700" role="alert">
              <AlertCircle className="h-5 w-5 shrink-0" />
              <span>{errorMessage}</span>
              {statusLookupFailed && (
                <button
                  type="button"
                  onClick={() => void refreshStatus()}
                  disabled={loadingStatus}
                  className="ml-auto shrink-0 font-medium underline disabled:opacity-50"
                >
                  Retry check
                </button>
              )}
            </div>
          )}

          {loadingStatus ? (
            <p className="text-sm text-gray-500">Checking signing status…</p>
          ) : documentStatus ? (
            <section className="space-y-3 rounded-md border p-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-gray-900">Status: {requestStatus}</p>
                  <p className="text-xs text-gray-500">Document status: {documentStatus.status}</p>
                </div>
                <button
                  type="button"
                  onClick={() => void refreshStatus()}
                  disabled={loadingStatus}
                  className="inline-flex items-center gap-2 rounded border px-3 py-2 text-sm hover:bg-gray-50 disabled:opacity-50"
                >
                  <RefreshCw className="h-4 w-4" />
                  Refresh
                </button>
              </div>
              {documentStatus.signers.map((signer) => (
                <div key={signer.id} className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
                  <div>
                    <p className="text-sm font-medium">{signer.name}</p>
                    <p className="text-xs text-gray-500">{signer.email} · {signer.signing_status}</p>
                  </div>
                  {signer.signing_url && (
                    <button
                      type="button"
                      onClick={() => void handleEmailInvite(signer)}
                      disabled={emailingSignerId === signer.id}
                      className="rounded border border-blue-600 px-3 py-2 text-sm text-blue-700 hover:bg-blue-50 disabled:opacity-50"
                    >
                      {emailingSignerId === signer.id ? 'Sending…' : 'Email signing link'}
                    </button>
                  )}
                </div>
              ))}
              {documentStatus.status === 'COMPLETED' && (
                <button
                  type="button"
                  onClick={() => void handleDownload()}
                  disabled={downloading}
                  className="inline-flex items-center gap-2 rounded bg-green-700 px-4 py-2 text-sm font-medium text-white hover:bg-green-800 disabled:opacity-50"
                >
                  <Download className="h-4 w-4" />
                  {downloading ? 'Preparing PDF…' : 'Download signed PDF'}
                </button>
              )}
              {documentStatus.status === 'UNKNOWN' && (
                <p className="text-sm text-amber-800">
                  The provider outcome is uncertain. Do not retry until the submission is reconciled in DocuSeal.
                </p>
              )}
              {documentStatus.status === 'DRAFT' && documentStatus.signers.length > 0 && (
                <button
                  type="button"
                  onClick={() => void handleSend()}
                  disabled={sending}
                  className="inline-flex items-center gap-2 rounded bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-50"
                >
                  <Send className="h-4 w-4" />
                  {sending ? 'Sending…' : 'Retry sending'}
                </button>
              )}
              {emailFailures.length > 0 && (
                <p className="text-sm text-amber-800">
                  Invitation delivery failed for: {emailFailures.join(', ')}. Use “Email signing link” to retry.
                </p>
              )}
            </section>
          ) : null}

          {!loadingStatus && canSend && !documentStatus?.signers.length && (
            <section className="space-y-4">
              <p className="text-sm text-gray-600">
                Signing is sequential: the contract owner (Party A) signs first, then the customer (Party B) receives their invitation.
                The generated signing copy includes a field for each signer.
              </p>
              {signers.map((signer, index) => {
                const signerName = index === 0
                  ? (company.company_name || contract.party_a_name)
                  : contract.party_b_name;
                const signerRole = index === 0
                  ? 'Company signer (from Company Settings) · Party A · signs first'
                  : 'Customer · Party B · signs second (invited after Party A signs)';
                return (
                  <label key={index} className="block rounded-md border p-3 text-sm">
                    <span className="mb-1 block font-medium text-gray-800">{signerName}</span>
                    <span className="mb-2 block text-xs text-gray-500">{signerRole}</span>
                    <span className="mb-1 block text-gray-700">Email</span>
                    <input
                      value={signer.email}
                      onChange={(event) => setSigners((current) => current.map((item, signerIndex) =>
                        signerIndex === index ? { email: event.target.value } : item
                      ))}
                      className="w-full rounded border px-3 py-2"
                      type="email"
                      maxLength={320}
                      placeholder={index === 0 ? 'Company Settings email (e.g. contact@kdadks.com)' : 'Customer email'}
                    />
                  </label>
                );
              })}
              <button
                type="button"
                onClick={() => void handleSend()}
                disabled={sending || !canSend}
                className="inline-flex items-center gap-2 rounded bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-50"
              >
                <Send className="h-4 w-4" />
                {sending ? 'Preparing and sending…' : documentStatus ? 'Retry sending' : 'Generate PDF and send'}
              </button>
            </section>
          )}

          {!loadingStatus && !documentStatus && (
            <p className="text-xs text-gray-500">
              Your normal downloaded contract PDF is unchanged. This creates a separate copy with signing fields.
            </p>
          )}
        </div>
      </div>
    </div>
  );
};

export default SendContractForSignatureModal;
