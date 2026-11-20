import React, { useState, useEffect, useMemo } from 'react';
import {
  X,
  Search,
  Folder,
  FileText,
  Image as ImageIcon,
  CheckSquare,
  Square,
  Loader2,
  Paperclip
} from 'lucide-react';
import { AdminDocumentService } from '../../../services/adminDocumentService';
import type {
  AdminDocument,
  DocumentCategory,
  DocumentEntityCode
} from '../../../types/adminDocument';
import { useToast } from '../../ui/ToastProvider';

interface SelectFromLibraryModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelect: (selectedDocs: AdminDocument[]) => void;
  alreadySelectedUrls?: string[];
  preferredCategory?: DocumentCategory;
  preferredEntityCode?: DocumentEntityCode;
  companySettingsId?: string | null;
  maxSelectable?: number;
}

export const SelectFromLibraryModal: React.FC<SelectFromLibraryModalProps> = ({
  isOpen,
  onClose,
  onSelect,
  alreadySelectedUrls = [],
  preferredCategory,
  preferredEntityCode,
  companySettingsId,
  maxSelectable = 10
}) => {
  const { showToast } = useToast();
  const [documents, setDocuments] = useState<AdminDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<DocumentCategory | 'all'>(preferredCategory || 'all');
  const [selectedEntityCode, setSelectedEntityCode] = useState<DocumentEntityCode | 'all'>(preferredEntityCode || 'all');
  const [chosenDocIds, setChosenDocIds] = useState<string[]>([]);

  useEffect(() => {
    if (isOpen) {
      loadDocuments();
    }
  }, [isOpen, companySettingsId]);

  const loadDocuments = async () => {
    try {
      setLoading(true);
      const data = await AdminDocumentService.getDocuments({
        company_settings_id: companySettingsId || null
      });
      setDocuments(data);
    } catch (err: unknown) {
      showToast({
        title: 'Error Loading Documents',
        message: err instanceof Error ? err.message : 'Could not fetch documents from library.',
        type: 'error'
      });
    } finally {
      setLoading(false);
    }
  };

  const formatFileSize = (bytes: number): string => {
    if (!bytes || bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
  };

  const isImageFile = (doc: AdminDocument) => {
    if (doc.mime_type?.startsWith('image/')) return true;
    return /\.(jpg|jpeg|png|webp|gif|svg)($|\?)/i.test(doc.file_name || doc.file_url);
  };

  // Filtered documents
  const filteredDocs = useMemo(() => {
    return documents.filter(doc => {
      // Exclude documents that are already attached
      if (alreadySelectedUrls.includes(doc.file_url)) {
        return false;
      }

      if (search.trim()) {
        const q = search.toLowerCase().trim();
        const matches =
          (doc.document_number && doc.document_number.toLowerCase().includes(q)) ||
          doc.title.toLowerCase().includes(q) ||
          doc.file_name.toLowerCase().includes(q) ||
          (doc.tags && doc.tags.some(t => t.toLowerCase().includes(q)));
        if (!matches) return false;
      }

      if (selectedCategory !== 'all' && doc.category !== selectedCategory) {
        return false;
      }

      if (selectedEntityCode !== 'all' && doc.entity_code !== selectedEntityCode) {
        return false;
      }

      return true;
    });
  }, [documents, search, selectedCategory, selectedEntityCode, alreadySelectedUrls]);

  if (!isOpen) return null;

  const toggleSelect = (id: string) => {
    if (chosenDocIds.includes(id)) {
      setChosenDocIds(chosenDocIds.filter(x => x !== id));
    } else {
      if (chosenDocIds.length >= maxSelectable) {
        showToast({
          title: 'Selection Limit',
          message: `You can select at most ${maxSelectable} documents at a time.`,
          type: 'warning'
        });
        return;
      }
      setChosenDocIds([...chosenDocIds, id]);
    }
  };

  const handleConfirmSelection = () => {
    const selected = documents.filter(d => chosenDocIds.includes(d.id));
    onSelect(selected);
    setChosenDocIds([]);
    onClose();
  };

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-[110] p-4">
      <div className="bg-white rounded-xl shadow-2xl max-w-3xl w-full max-h-[85vh] flex flex-col overflow-hidden animate-in fade-in-50 zoom-in-95">
        {/* Header */}
        <div className="px-6 py-4 border-b border-gray-200 flex items-center justify-between bg-gray-50">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-orange-100 text-orange-600 flex items-center justify-center font-bold">
              <Folder className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-gray-900">Select from Document Library</h2>
              <p className="text-xs text-gray-500">Pick existing invoices, bills, or receipts to attach</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Filters & Search */}
        <div className="p-4 border-b border-gray-200 bg-white space-y-3">
          <div className="flex flex-col sm:flex-row items-center gap-2.5">
            <div className="relative flex-1 w-full">
              <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Search by ID (e.g. IND/DOC/0001), title, or tag..."
                className="w-full pl-9 pr-3 py-1.5 text-xs border border-gray-300 rounded-lg focus:ring-2 focus:ring-orange-500"
              />
            </div>

            {/* Entity Filter */}
            <select
              value={selectedEntityCode}
              onChange={e => setSelectedEntityCode(e.target.value as DocumentEntityCode | 'all')}
              className="px-2.5 py-1.5 text-xs border border-gray-300 rounded-lg focus:ring-2 focus:ring-orange-500 bg-white text-gray-700"
            >
              <option value="all">All Entities</option>
              <option value="IND">🇮🇳 India (IND)</option>
              <option value="IRL">🇮🇪 Ireland (IRL)</option>
            </select>

            {/* Category Filter */}
            <select
              value={selectedCategory}
              onChange={e => setSelectedCategory(e.target.value as DocumentCategory | 'all')}
              className="px-2.5 py-1.5 text-xs border border-gray-300 rounded-lg focus:ring-2 focus:ring-orange-500 bg-white text-gray-700"
            >
              <option value="all">All Categories</option>
              <option value="income_invoice">Income Invoices</option>
              <option value="expense_invoice">Expense Bills</option>
              <option value="customer_invoice">Customer Invoices</option>
              <option value="receipt">Receipts</option>
              <option value="bank_proof">Bank Proofs</option>
              <option value="email_attachment">Email Attachments</option>
              <option value="general">General</option>
            </select>
          </div>
        </div>

        {/* Document List */}
        <div className="flex-1 overflow-y-auto p-4 space-y-2">
          {loading ? (
            <div className="text-center py-12">
              <Loader2 className="w-6 h-6 text-orange-600 animate-spin mx-auto mb-2" />
              <p className="text-xs text-gray-500">Loading documents from library...</p>
            </div>
          ) : filteredDocs.length === 0 ? (
            <div className="text-center py-12 text-gray-500 text-xs">
              <Folder className="w-8 h-8 text-gray-300 mx-auto mb-2" />
              <p className="font-semibold text-gray-700">No documents found matching filters</p>
              <p className="text-[11px] text-gray-400 mt-0.5">Try adjusting search query or filter by entity</p>
            </div>
          ) : (
            filteredDocs.map(doc => {
              const isSelected = chosenDocIds.includes(doc.id);
              return (
                <div
                  key={doc.id}
                  onClick={() => toggleSelect(doc.id)}
                  className={`flex items-center justify-between p-3 rounded-xl border cursor-pointer transition-all ${
                    isSelected
                      ? 'border-orange-500 bg-orange-50/50 shadow-sm'
                      : 'border-gray-200 hover:border-gray-300 hover:bg-gray-50/60'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <button
                      type="button"
                      className="text-gray-400 hover:text-gray-600 shrink-0"
                    >
                      {isSelected ? (
                        <CheckSquare className="w-4 h-4 text-orange-600" />
                      ) : (
                        <Square className="w-4 h-4" />
                      )}
                    </button>

                    <div className="w-8 h-8 rounded-lg bg-orange-100 text-orange-600 flex items-center justify-center shrink-0">
                      {isImageFile(doc) ? (
                        <ImageIcon className="w-4 h-4" />
                      ) : (
                        <FileText className="w-4 h-4" />
                      )}
                    </div>

                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[11px] font-bold text-gray-900 bg-gray-100 px-1.5 py-0.5 rounded">
                          {doc.document_number || 'DOC/----'}
                        </span>
                        <span className="text-xs font-semibold text-gray-900 truncate max-w-xs sm:max-w-md">
                          {doc.title}
                        </span>
                      </div>
                      <p className="text-[11px] text-gray-500 font-mono truncate mt-0.5">
                        {doc.file_name} • {formatFileSize(doc.file_size)} • Uploaded: {new Date(doc.uploaded_at).toLocaleDateString('en-GB')}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 ml-3">
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                        doc.entity_code === 'IRL'
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-orange-50 text-orange-700 border-orange-200'
                      }`}
                    >
                      {doc.entity_code === 'IRL' ? '🇮🇪 IRL' : '🇮🇳 IND'}
                    </span>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-6 py-3 border-t border-gray-200 bg-gray-50 flex items-center justify-between">
          <span className="text-xs text-gray-600 font-medium">
            {chosenDocIds.length} document{chosenDocIds.length === 1 ? '' : 's'} selected
          </span>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-1.5 text-xs font-semibold text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleConfirmSelection}
              disabled={chosenDocIds.length === 0}
              className="px-4 py-1.5 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-700 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg shadow-sm transition-colors flex items-center gap-1.5"
            >
              <Paperclip className="w-3.5 h-3.5" />
              Attach Selected ({chosenDocIds.length})
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
