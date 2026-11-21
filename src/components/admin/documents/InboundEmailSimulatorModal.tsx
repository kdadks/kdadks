import React, { useState, useRef } from 'react';
import {
  X,
  Mail,
  Paperclip,
  Send,
  Loader2,
  Copy,
  Info,
  Server,
  Building2
} from 'lucide-react';
import { AdminDocumentService } from '../../../services/adminDocumentService';
import type { AdminDocument } from '../../../types/adminDocument';
import type { CompanySettings } from '../../../types/invoice';
import { useToast } from '../../ui/ToastProvider';

interface InboundEmailSimulatorModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (docs: AdminDocument[]) => void;
  companies?: CompanySettings[];
  selectedCompany?: CompanySettings | null;
}

export const InboundEmailSimulatorModal: React.FC<InboundEmailSimulatorModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  companies = []
}) => {
  const { showToast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [fromEmail, setFromEmail] = useState('vendor.billing@acmecorp.com');
  const [subject, setSubject] = useState('Vendor Invoice #INV-2026-9042 for Kdadks Services');
  const [bodyText, setBodyText] = useState(
    'Hello KDADKS Finance Team,\n\nPlease find attached our monthly service invoice #INV-2026-9042. Kindly process the payment per our terms.\n\nBest regards,\nAcme Corp Accounts Payable'
  );
  const [files, setFiles] = useState<File[]>([]);
  const [entityMode, setEntityMode] = useState<string>('auto'); // 'auto', 'unassigned', or companyId
  const [isSending, setIsSending] = useState(false);
  const [activeTab, setActiveTab] = useState<'simulate' | 'instructions'>('simulate');
  const [copied, setCopied] = useState(false);

  if (!isOpen) return null;

  const isCompanyIrish = (c: CompanySettings): boolean => {
    const countryObj = Array.isArray(c.country) ? c.country[0] : c.country;
    const code = (countryObj?.code || c.country_id || '').toUpperCase();
    return code === 'IE' || code === 'IRL' || Boolean(c.cro_number) || Boolean(c.vat_number);
  };

  const handleCopyEmail = () => {
    navigator.clipboard.writeText('contact@kdadks.com');
    setCopied(true);
    showToast({
      title: 'Copied to Clipboard',
      message: 'Email address contact@kdadks.com copied.',
      type: 'info'
    });
    setTimeout(() => setCopied(false), 2000);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      setFiles(Array.from(e.target.files));
    }
  };

  const handleSendSimulatedEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fromEmail.trim()) {
      showToast({
        title: 'Sender Email Required',
        message: 'Please enter sender email address.',
        type: 'warning'
      });
      return;
    }
    if (files.length === 0) {
      showToast({
        title: 'Attachments Required',
        message: 'Please attach at least one invoice or document to simulate email ingestion.',
        type: 'warning'
      });
      return;
    }

    setIsSending(true);

    try {
      // Convert files to base64 attachment objects
      const attachmentsPayload = await Promise.all(
        files.map(async file => {
          const buffer = await file.arrayBuffer();
          const bytes = new Uint8Array(buffer);
          let binary = '';
          for (let i = 0; i < bytes.length; i++) {
            binary += String.fromCharCode(bytes[i]);
          }
          const base64 = btoa(binary);

          return {
            filename: file.name,
            content: base64,
            contentType: file.type || 'application/octet-stream',
            size: file.size
          };
        })
      );

      // Ingest through service
      let targetCompanyId: string | null = null;
      let emailSubject = subject.trim();

      if (entityMode === 'auto') {
        targetCompanyId = null; // triggers auto-detection in service
      } else if (entityMode === 'unassigned') {
        targetCompanyId = null;
        // Strip any country hint so it is guaranteed to land in pending_review
        emailSubject = emailSubject.replace(/\[irl\]|\[ind\]/gi, '');
      } else {
        targetCompanyId = entityMode;
      }

      const ingestedDocs = await AdminDocumentService.ingestEmailDocuments({
        from: fromEmail.trim(),
        to: 'contact@kdadks.com',
        subject: emailSubject,
        textBody: bodyText.trim(),
        date: new Date().toISOString(),
        company_settings_id: targetCompanyId,
        attachments: attachmentsPayload
      });

      showToast({
        title: 'Email Attachments Ingested',
        message: `Successfully ingested ${ingestedDocs.length} document(s): ${ingestedDocs.map(d => d.document_number).join(', ')}`,
        type: 'success'
      });

      onSuccess(ingestedDocs);
      onClose();
    } catch (err: unknown) {
      showToast({
        title: 'Email Ingestion Failed',
        message: err instanceof Error ? err.message : 'Failed to process email simulation.',
        type: 'error'
      });
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-xl shadow-2xl max-w-xl w-full max-h-[90vh] flex flex-col overflow-hidden animate-in fade-in-50 zoom-in-95">
        {/* Header */}
        <div className="px-6 py-4 border-b border-gray-200 flex items-center justify-between bg-purple-50">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-purple-100 text-purple-700 flex items-center justify-center">
              <Mail className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-gray-900 flex items-center gap-2">
                Email Ingestion
                <span className="text-[11px] font-medium bg-purple-200 text-purple-800 px-2 py-0.5 rounded-full">
                  contact@kdadks.com
                </span>
              </h2>
              <p className="text-xs text-gray-500">Inbound email attachment processing & storage</p>
            </div>
          </div>
          <button
            onClick={onClose}
            disabled={isSending}
            className="p-1.5 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab switch: Simulate vs Instructions */}
        <div className="px-6 pt-3 border-b border-gray-200 flex gap-4 bg-white text-xs font-semibold">
          <button
            type="button"
            onClick={() => setActiveTab('simulate')}
            className={`pb-2.5 border-b-2 transition-colors flex items-center gap-1.5 ${
              activeTab === 'simulate'
                ? 'border-purple-600 text-purple-700'
                : 'border-transparent text-gray-500 hover:text-gray-700'
            }`}
          >
            <Send className="w-3.5 h-3.5" />
            Simulate Inbound Email
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('instructions')}
            className={`pb-2.5 border-b-2 transition-colors flex items-center gap-1.5 ${
              activeTab === 'instructions'
                ? 'border-purple-600 text-purple-700'
                : 'border-transparent text-gray-500 hover:text-gray-700'
            }`}
          >
            <Info className="w-3.5 h-3.5" />
            Email Setup & Webhook Guide
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto flex-1">
          {activeTab === 'instructions' ? (
            <div className="space-y-4 text-xs text-gray-600">
              <div className="p-4 bg-purple-50 border border-purple-200 rounded-xl space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-purple-900">Designated Inbound Address:</span>
                  <button
                    type="button"
                    onClick={handleCopyEmail}
                    className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-purple-300 rounded text-purple-700 hover:bg-purple-100 font-medium transition-colors"
                  >
                    <Copy className="w-3 h-3" />
                    {copied ? 'Copied!' : 'Copy Address'}
                  </button>
                </div>
                <p className="text-sm font-mono font-bold text-purple-950">contact@kdadks.com</p>
                <p className="text-[11px] text-purple-700">
                  Vendors, partners, and clients can forward invoices, tax receipts, and signed agreements directly to this address.
                </p>
              </div>

              <div className="space-y-2">
                <h4 className="font-semibold text-gray-900 flex items-center gap-1.5">
                  <Server className="w-4 h-4 text-purple-600" />
                  How Inbound Ingestion Works:
                </h4>
                <ol className="list-decimal pl-5 space-y-1.5 text-gray-600 leading-relaxed">
                  <li>
                    <strong>Email Delivery:</strong> An email with attachments arrives at the Microsoft 365 mailbox <code className="bg-gray-100 px-1 py-0.5 rounded font-mono">contact@kdadks.com</code>. Delivery alone does not invoke the Netlify function.
                  </li>
                  <li>
                    <strong>Forwarding (required):</strong> Create a Microsoft Power Automate flow triggered by <em>When a new email arrives (V3)</em>, retrieve each attachment's content, then POST JSON to:
                    <div className="mt-1 p-2 bg-gray-100 rounded font-mono text-[11px] text-gray-800 break-all">
                      POST https://kdadks.com/.netlify/functions/inbound-email
                    </div>
                  </li>
                  <li>
                    <strong>Secure request:</strong> Set <code className="bg-gray-100 px-1 py-0.5 rounded font-mono">INBOUND_EMAIL_WEBHOOK_SECRET</code> in Netlify and send it as <code className="bg-gray-100 px-1 py-0.5 rounded font-mono">Authorization: Bearer &lt;secret&gt;</code>. The function also needs <code className="bg-gray-100 px-1 py-0.5 rounded font-mono">SUPABASE_SECRET_KEY</code> (or <code className="bg-gray-100 px-1 py-0.5 rounded font-mono">SUPABASE_SERVICE_ROLE_KEY</code>).
                  </li>
                  <li>
                    <strong>Attachment payload:</strong> Send each attachment's base64 <code className="bg-gray-100 px-1 py-0.5 rounded font-mono">contentBytes</code> as <code className="bg-gray-100 px-1 py-0.5 rounded font-mono">content</code>:
                    <pre className="mt-1 p-2 bg-gray-100 rounded text-[10px] text-gray-800 whitespace-pre-wrap break-all">{`{
  "from": "vendor@example.com",
  "to": "contact@kdadks.com",
  "subject": "Invoice",
  "date": "2026-11-21T12:00:00Z",
  "attachments": [{
    "filename": "invoice.pdf",
    "contentType": "application/pdf",
    "content": "<base64 contentBytes>"
  }]
}`}</pre>
                  </li>
                  <li>
                    <strong>Storage and visibility:</strong> Attachments are saved to Supabase Storage (<code className="bg-gray-100 px-1 py-0.5 rounded font-mono">admin-documents</code>) and recorded in <code className="bg-gray-100 px-1 py-0.5 rounded font-mono">documents</code>. They then appear in the Admin Document Library with an <span className="bg-purple-100 text-purple-800 px-1 rounded font-semibold">Email</span> badge.
                  </li>
                </ol>
              </div>

              {/* Dual Entity Resolution Guide */}
              <div className="p-4 bg-blue-50 border border-blue-200 rounded-xl space-y-2">
                <h4 className="font-semibold text-blue-950 flex items-center gap-1.5">
                  <Building2 className="w-4 h-4 text-blue-600" />
                  Dual-Entity Resolution for contact@kdadks.com:
                </h4>
                <p className="text-gray-700 leading-relaxed">
                  Because <strong>contact@kdadks.com</strong> serves both KDADKS India and KDADKS Ireland, incoming attachments are classified automatically:
                </p>
                <ul className="list-disc pl-5 space-y-1 text-gray-700">
                  <li>
                    <strong>India Entity (IND/DOC/XXXX):</strong> Identified if email contains India tax hints (GSTIN, PAN, INR, ₹, Bengaluru) or explicit subject tags <code className="bg-white px-1 rounded font-mono">[IND]</code>.
                  </li>
                  <li>
                    <strong>Ireland Entity (IRL/DOC/XXXX):</strong> Identified if email contains Ireland tax hints (CRO, VAT, Revenue.ie, EUR, €, Dublin) or explicit subject tags <code className="bg-white px-1 rounded font-mono">[IRL]</code>.
                  </li>
                  <li>
                    <strong>Ambiguous / Pending Review:</strong> If an email lacks clear entity cues, it is labeled <span className="bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded font-bold">⚠️ Needs Entity</span> so the admin can associate it with 1 click in the Document Library.
                  </li>
                </ul>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSendSimulatedEmail} className="space-y-4">
              <div className="p-3 bg-purple-50/70 border border-purple-200 rounded-lg text-xs text-purple-900 flex items-start gap-2">
                <Info className="w-4 h-4 text-purple-600 shrink-0 mt-0.5" />
                <p>
                  Use this simulator to test uploading documents as if they were sent by a vendor or partner to <strong>contact@kdadks.com</strong>.
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 uppercase tracking-wider mb-1">
                  From (Sender Email) <span className="text-red-500">*</span>
                </label>
                <input
                  type="email"
                  value={fromEmail}
                  onChange={e => setFromEmail(e.target.value)}
                  placeholder="vendor@company.com"
                  className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-500 focus:border-purple-500"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 uppercase tracking-wider mb-1">
                  To (Recipient)
                </label>
                <input
                  type="text"
                  value="contact@kdadks.com"
                  disabled
                  className="w-full px-3 py-2 text-sm bg-gray-100 border border-gray-300 rounded-lg text-gray-600 font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 uppercase tracking-wider mb-1 flex items-center gap-1">
                  <Building2 className="w-3.5 h-3.5 text-purple-600" />
                  Target Entity Resolution Mode
                </label>
                <select
                  value={entityMode}
                  onChange={e => setEntityMode(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-500 focus:border-purple-500 font-medium"
                >
                  <option value="auto">✨ Auto-detect from Subject / Content (Recommended)</option>
                  {companies.map(c => {
                    const isIrish = isCompanyIrish(c);
                    return (
                      <option key={c.id} value={c.id}>
                        {isIrish ? '🇮🇪' : '🇮🇳'} Force {c.company_name} ({isIrish ? 'IRL/DOC/XXXX' : 'IND/DOC/XXXX'})
                      </option>
                    );
                  })}
                  <option value="unassigned">⚠️ Leave Unassigned / Pending Review (Test Review Flow)</option>
                </select>
                <p className="text-[11px] text-gray-500 mt-1">
                  Since <strong>contact@kdadks.com</strong> is shared across India and Ireland entities, auto-detect parses tax/currency keywords or routes to pending review.
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 uppercase tracking-wider mb-1">
                  Subject Line <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={subject}
                  onChange={e => setSubject(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-500 focus:border-purple-500"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 uppercase tracking-wider mb-1">
                  Email Message Body
                </label>
                <textarea
                  value={bodyText}
                  onChange={e => setBodyText(e.target.value)}
                  rows={2}
                  className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-500 focus:border-purple-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 uppercase tracking-wider mb-1">
                  Attach Documents / Invoices <span className="text-red-500">*</span>
                </label>
                <div
                  onClick={() => !isSending && fileInputRef.current?.click()}
                  className="border-2 border-dashed border-purple-300 hover:border-purple-500 hover:bg-purple-50/30 rounded-xl p-4 text-center cursor-pointer transition-all"
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx,.csv,.txt"
                    onChange={handleFileChange}
                    className="hidden"
                    disabled={isSending}
                  />
                  <Paperclip className="w-6 h-6 text-purple-600 mx-auto mb-1" />
                  {files.length > 0 ? (
                    <div>
                      <p className="text-xs font-semibold text-purple-900">
                        {files.length} attachment{files.length > 1 ? 's' : ''} ready
                      </p>
                      <p className="text-[11px] text-gray-500 truncate max-w-sm mx-auto">
                        {files.map(f => f.name).join(', ')}
                      </p>
                    </div>
                  ) : (
                    <p className="text-xs font-medium text-gray-700">
                      <span className="text-purple-600 font-semibold">Choose files</span> to attach as email payload
                    </p>
                  )}
                </div>
              </div>

              <div className="pt-3 border-t border-gray-200 flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={isSending}
                  className="px-4 py-2 text-xs font-semibold text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-lg transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSending || files.length === 0}
                  className="px-5 py-2 text-xs font-semibold text-white bg-purple-600 hover:bg-purple-700 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg shadow-sm transition-colors flex items-center gap-1.5"
                >
                  {isSending ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      Ingesting Attachments...
                    </>
                  ) : (
                    <>
                      <Send className="w-3.5 h-3.5" />
                      Ingest Email Attachments
                    </>
                  )}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
