import React, { useState, useRef, useEffect } from 'react';
import { X, Upload, Loader2, Tag, Building2, Sparkles } from 'lucide-react';
import { AdminDocumentService } from '../../../services/adminDocumentService';
import type { AdminDocument, DocumentCategory, DocumentEntityType } from '../../../types/adminDocument';
import type { CompanySettings } from '../../../types/invoice';
import { useToast } from '../../ui/ToastProvider';

interface DocumentUploadModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (uploadedDocs: AdminDocument[]) => void;
  companies?: CompanySettings[];
  selectedCompany?: CompanySettings | null;
  defaultCategory?: DocumentCategory;
  defaultEntityType?: DocumentEntityType;
  defaultEntityId?: string;
}

export const DocumentUploadModal: React.FC<DocumentUploadModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  companies = [],
  selectedCompany,
  defaultCategory = 'general',
  defaultEntityType = 'general',
  defaultEntityId = '',
}) => {
  const { showToast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [files, setFiles] = useState<File[]>([]);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<DocumentCategory>(defaultCategory);
  const [description, setDescription] = useState('');
  const [tagInput, setTagInput] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [companyId, setCompanyId] = useState<string>(selectedCompany?.id || '');
  const [predictedDocNum, setPredictedDocNum] = useState<string>('IND/DOC/XXXX');
  const [isUploading, setIsUploading] = useState(false);
  const [uploadStatus, setUploadStatus] = useState<string>('');

  const isCompanyIrish = (c: CompanySettings): boolean => {
    const countryObj = Array.isArray(c.country) ? c.country[0] : c.country;
    const code = (countryObj?.code || c.country_id || '').toUpperCase();
    return code === 'IE' || code === 'IRL' || Boolean(c.cro_number) || Boolean(c.vat_number);
  };

  useEffect(() => {
    if (isOpen) {
      let isMounted = true;
      AdminDocumentService.generateDocumentNumber(companyId || null)
        .then(num => {
          if (isMounted) setPredictedDocNum(num);
        })
        .catch(() => {
          if (isMounted) setPredictedDocNum('IND/DOC/XXXX');
        });

      return () => {
        isMounted = false;
      };
    }
  }, [isOpen, companyId]);

  if (!isOpen) return null;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const selected = Array.from(e.target.files);
      setFiles(selected);
      if (selected.length === 1 && !title) {
        setTitle(selected[0].name.replace(/\.[^/.]+$/, ''));
      }
    }
  };

  const handleAddTag = (e: React.KeyboardEvent) => {
    if ((e.key === 'Enter' || e.key === ',') && tagInput.trim()) {
      e.preventDefault();
      const newTag = tagInput.trim().replace(/^#/, '');
      if (!tags.includes(newTag)) {
        setTags([...tags, newTag]);
      }
      setTagInput('');
    }
  };

  const removeTag = (t: string) => {
    setTags(tags.filter(x => x !== t));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (files.length === 0) {
      showToast({
        title: 'No Files Selected',
        message: 'Please select at least one document to upload.',
        type: 'warning'
      });
      return;
    }

    setIsUploading(true);
    const uploadedResults: AdminDocument[] = [];

    try {
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        setUploadStatus(`Uploading ${i + 1}/${files.length}: ${file.name}...`);

        const docTitle = files.length === 1 && title.trim() ? title.trim() : file.name;

        const doc = await AdminDocumentService.uploadDocument({
          file,
          title: docTitle,
          category,
          description: description.trim() || undefined,
          tags: tags.length ? tags : undefined,
          entity_type: defaultEntityType,
          entity_id: defaultEntityId || undefined,
          company_settings_id: companyId || null,
          source: 'ui'
        });

        uploadedResults.push(doc);
      }

      showToast({
        title: 'Upload Complete',
        message: `Successfully uploaded ${uploadedResults.length} document(s): ${uploadedResults.map(d => d.document_number).join(', ')}`,
        type: 'success'
      });

      onSuccess(uploadedResults);
      onClose();
    } catch (err: unknown) {
      showToast({
        title: 'Upload Failed',
        message: err instanceof Error ? err.message : 'Failed to upload documents.',
        type: 'error'
      });
    } finally {
      setIsUploading(false);
      setUploadStatus('');
    }
  };

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-xl shadow-2xl max-w-lg w-full max-h-[90vh] flex flex-col overflow-hidden animate-in fade-in-50 zoom-in-95">
        {/* Header */}
        <div className="px-6 py-4 border-b border-gray-200 flex items-center justify-between bg-gray-50">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-orange-100 text-orange-600 flex items-center justify-center font-bold">
              <Upload className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-gray-900">Upload to Document Library</h2>
              <p className="text-xs text-gray-500">Stored securely in Supabase storage</p>
            </div>
          </div>
          <button
            onClick={onClose}
            disabled={isUploading}
            className="p-1.5 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4 overflow-y-auto flex-1">
          {/* File Picker / Drop Zone */}
          <div>
            <label className="block text-xs font-semibold text-gray-700 uppercase tracking-wider mb-1.5">
              Select Document(s) <span className="text-red-500">*</span>
            </label>
            <div
              onClick={() => !isUploading && fileInputRef.current?.click()}
              className="border-2 border-dashed border-gray-300 hover:border-orange-500 hover:bg-orange-50/20 rounded-xl p-5 text-center cursor-pointer transition-all"
            >
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx,.csv,.txt"
                onChange={handleFileChange}
                className="hidden"
                disabled={isUploading}
              />
              <Upload className="w-8 h-8 text-orange-500 mx-auto mb-2" />
              {files.length > 0 ? (
                <div>
                  <p className="text-sm font-semibold text-gray-900">
                    {files.length} file{files.length > 1 ? 's' : ''} selected
                  </p>
                  <p className="text-xs text-gray-500 truncate max-w-sm mx-auto mt-0.5">
                    {files.map(f => f.name).join(', ')}
                  </p>
                </div>
              ) : (
                <div>
                  <p className="text-xs font-medium text-gray-800">
                    <span className="text-orange-600 font-semibold">Click to choose files</span> or drag and drop
                  </p>
                  <p className="text-[11px] text-gray-500 mt-1">
                    PDF, JPG, PNG, DOCX, XLSX up to 25MB each
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Title (Single file) */}
          {files.length <= 1 && (
            <div>
              <label className="block text-xs font-semibold text-gray-700 uppercase tracking-wider mb-1">
                Document Title
              </label>
              <input
                type="text"
                value={title}
                onChange={e => setTitle(e.target.value)}
                placeholder="e.g. Q4 Cloud Services Invoice #1024"
                className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-orange-500 focus:border-orange-500"
              />
            </div>
          )}

          {/* Category & Company Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-gray-700 uppercase tracking-wider mb-1">
                Category <span className="text-red-500">*</span>
              </label>
              <select
                value={category}
                onChange={e => setCategory(e.target.value as DocumentCategory)}
                className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-orange-500 focus:border-orange-500"
                required
              >
                <option value="general">General Document</option>
                <option value="income_invoice">Income Invoice / Voucher</option>
                <option value="expense_invoice">Expense Bill / Invoice</option>
                <option value="customer_invoice">Customer Tax Invoice</option>
                <option value="vendor_bill">Vendor Bill</option>
                <option value="contract_agreement">Contract / Agreement</option>
                <option value="receipt">Receipt / Payment Proof</option>
                <option value="bank_proof">Bank Proof / Statement</option>
                <option value="tax_compliance">Tax & Compliance (GST / VAT)</option>
                <option value="identity_proof">Identity & KYC Proof</option>
                <option value="email_attachment">Email Attachment</option>
                <option value="other">Other Document</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 uppercase tracking-wider mb-1 flex items-center gap-1">
                <Building2 className="w-3.5 h-3.5 text-gray-400" />
                Target Entity <span className="text-red-500">*</span>
              </label>
              <select
                value={companyId}
                onChange={e => setCompanyId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-orange-500 focus:border-orange-500 font-medium"
              >
                {companies.map(c => {
                  const isIrish = isCompanyIrish(c);
                  return (
                    <option key={c.id} value={c.id}>
                      {isIrish ? '🇮🇪' : '🇮🇳'} {c.company_name} ({isIrish ? 'IRL/DOC/XXXX' : 'IND/DOC/XXXX'})
                    </option>
                  );
                })}
                <option value="">⚠️ Leave Unassigned (Resolve Later)</option>
              </select>
            </div>
          </div>

          {/* Identifier Preview Banner */}
          <div className="p-3 bg-orange-50 border border-orange-200 rounded-lg flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="text-base">{predictedDocNum.startsWith('IRL') ? '🇮🇪' : predictedDocNum.startsWith('IND') ? '🇮🇳' : '📄'}</span>
              <div>
                <span className="text-[11px] font-semibold text-gray-600 uppercase tracking-wider">
                  Assigned Document Identifier:
                </span>
                <p className="text-sm font-mono font-bold text-orange-950">{predictedDocNum}</p>
              </div>
            </div>
            <span className="text-[10px] bg-orange-200/80 text-orange-900 px-2 py-0.5 rounded font-semibold flex items-center gap-1">
              <Sparkles className="w-3 h-3 text-orange-600" />
              Unique Auto-Sequence
            </span>
          </div>

          {/* Tags */}
          <div>
            <label className="block text-xs font-semibold text-gray-700 uppercase tracking-wider mb-1 flex items-center gap-1">
              <Tag className="w-3.5 h-3.5 text-gray-400" />
              Tags (Press Enter or comma)
            </label>
            <div className="flex flex-wrap gap-1.5 p-2 border border-gray-300 rounded-lg focus-within:ring-2 focus-within:ring-orange-500 focus-within:border-orange-500 bg-white">
              {tags.map(t => (
                <span
                  key={t}
                  className="inline-flex items-center gap-1 px-2 py-0.5 bg-orange-100 text-orange-800 text-xs rounded-md"
                >
                  #{t}
                  <button
                    type="button"
                    onClick={() => removeTag(t)}
                    className="hover:text-red-600 font-bold"
                  >
                    ×
                  </button>
                </span>
              ))}
              <input
                type="text"
                value={tagInput}
                onChange={e => setTagInput(e.target.value)}
                onKeyDown={handleAddTag}
                placeholder={tags.length === 0 ? 'Type tag and press Enter...' : ''}
                className="outline-none text-xs flex-1 min-w-[120px] py-0.5"
              />
            </div>
          </div>

          {/* Description */}
          <div>
            <label className="block text-xs font-semibold text-gray-700 uppercase tracking-wider mb-1">
              Description / Notes
            </label>
            <textarea
              value={description}
              onChange={e => setDescription(e.target.value)}
              rows={2}
              placeholder="Optional notes or details about these documents..."
              className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-orange-500 focus:border-orange-500"
            />
          </div>

          {/* Upload Status */}
          {isUploading && (
            <div className="p-3 bg-orange-50 border border-orange-200 rounded-lg flex items-center gap-2.5">
              <Loader2 className="w-4 h-4 text-orange-600 animate-spin shrink-0" />
              <span className="text-xs text-orange-800 font-medium">{uploadStatus}</span>
            </div>
          )}

          {/* Action Buttons */}
          <div className="pt-3 border-t border-gray-200 flex justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              disabled={isUploading}
              className="px-4 py-2 text-xs font-semibold text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-lg transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isUploading || files.length === 0}
              className="px-5 py-2 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-700 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg shadow-sm transition-colors flex items-center gap-1.5"
            >
              {isUploading ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Uploading...
                </>
              ) : (
                <>
                  <Upload className="w-3.5 h-3.5" />
                  Upload {files.length > 0 ? `(${files.length})` : ''}
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
