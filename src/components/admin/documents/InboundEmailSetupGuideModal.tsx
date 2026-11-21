import React, { useState } from 'react';
import { X, Mail, Copy, Info, Server, Building2 } from 'lucide-react';
import { useToast } from '../../ui/ToastProvider';

interface InboundEmailSetupGuideModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const InboundEmailSetupGuideModal: React.FC<InboundEmailSetupGuideModalProps> = ({
  isOpen,
  onClose
}) => {
  const { showToast } = useToast();
  const [copied, setCopied] = useState(false);

  if (!isOpen) return null;

  const handleCopyEmail = async () => {
    try {
      await navigator.clipboard.writeText('contact@kdadks.com');
      setCopied(true);
      showToast({
        title: 'Copied to Clipboard',
        message: 'Email address contact@kdadks.com copied.',
        type: 'info'
      });
      setTimeout(() => setCopied(false), 2000);
    } catch (error) {
      console.error('Failed to copy inbound email address:', error);
      showToast({
        title: 'Copy Failed',
        message: 'Could not copy the email address. Please copy it manually.',
        type: 'error'
      });
    }
  };

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-xl shadow-2xl max-w-xl w-full max-h-[90vh] flex flex-col overflow-hidden animate-in fade-in-50 zoom-in-95">
        <div className="px-6 py-4 border-b border-gray-200 flex items-center justify-between bg-purple-50">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-purple-100 text-purple-700 flex items-center justify-center">
              <Mail className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-gray-900 flex items-center gap-2">
                Email Ingestion Setup
                <span className="text-[11px] font-medium bg-purple-200 text-purple-800 px-2 py-0.5 rounded-full">
                  contact@kdadks.com
                </span>
              </h2>
              <p className="text-xs text-gray-500">Microsoft 365 email forwarding to the document library</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-colors"
            aria-label="Close email setup guide"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto flex-1 space-y-4 text-xs text-gray-600">
          <div className="p-4 bg-purple-50 border border-purple-200 rounded-xl space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-purple-900">Inbound email address:</span>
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
              Email delivery alone does not invoke the Netlify function. Microsoft Power Automate must forward the message.
            </p>
          </div>

          <div className="space-y-2">
            <h4 className="font-semibold text-gray-900 flex items-center gap-1.5">
              <Server className="w-4 h-4 text-purple-600" />
              Power Automate Flow
            </h4>
            <ol className="list-decimal pl-5 space-y-1.5 leading-relaxed">
              <li>Use the Outlook trigger <strong>When a new email arrives (V3)</strong> and set <strong>Include Attachments</strong> to Yes.</li>
              <li>
                Add the premium <strong>HTTP</strong> action with method <code className="bg-gray-100 px-1 rounded font-mono">POST</code> and URL:
                <code className="block p-2 bg-gray-100 rounded font-mono text-[11px] break-all">
                  https://kdadks.com/.netlify/functions/inbound-email
                </code>
              </li>
              <li>Add headers: <code className="bg-gray-100 px-1 rounded font-mono">Content-Type: application/json</code> and <code className="bg-gray-100 px-1 rounded font-mono">Authorization: Bearer &lt;secret&gt;</code>.</li>
              <li>Set the HTTP request body to the expression <code className="bg-gray-100 px-1 rounded font-mono">triggerBody()</code> (not quoted).</li>
              <li>Save and turn on the flow. Check its run history if the HTTP action fails.</li>
            </ol>
          </div>

          <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-[11px] text-amber-900 flex items-start gap-2">
            <Info className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <p>
              Netlify must have <code className="font-mono">INBOUND_EMAIL_WEBHOOK_SECRET</code> and a Supabase server-side key configured. Use the same webhook secret in the Power Automate Authorization header; never expose it in frontend code.
            </p>
          </div>

          <div className="p-4 bg-blue-50 border border-blue-200 rounded-xl space-y-2">
            <h4 className="font-semibold text-blue-950 flex items-center gap-1.5">
              <Building2 className="w-4 h-4 text-blue-600" />
              Entity resolution
            </h4>
            <p className="text-gray-700 leading-relaxed">
              Incoming documents are classified as India or Ireland using email subject and body cues. Ambiguous messages are marked for entity review in the Document Library.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
