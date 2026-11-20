import React, { useState, useEffect, useMemo } from 'react';
import {
  Folder,
  FileText,
  Image as ImageIcon,
  Upload,
  Download,
  Trash2,
  Search,
  RefreshCw,
  Mail,
  Eye,
  CheckSquare,
  Square,
  Archive,
  Layers,
  Loader2,
  Plus,
  Building2,
  AlertTriangle,
  Check
} from 'lucide-react';
import { AdminDocumentService } from '../../../services/adminDocumentService';
import type {
  AdminDocument,
  DocumentCategory,
  DocumentSource,
  BulkDownloadProgress
} from '../../../types/adminDocument';
import type { CompanySettings } from '../../../types/invoice';
import { DocumentUploadModal } from './DocumentUploadModal';
import { InboundEmailSimulatorModal } from './InboundEmailSimulatorModal';
import { useCompanyContext } from '../../../contexts/CompanyContext';
import { useToast } from '../../ui/ToastProvider';
import { useConfirmDialog } from '../../../hooks/useConfirmDialog';
import ConfirmDialog from '../../ui/ConfirmDialog';

export const DocumentLibrary: React.FC = () => {
  const { showToast } = useToast();
  const { confirm, dialogProps } = useConfirmDialog();
  const { selectedCompany, companies } = useCompanyContext();

  // Data & State
  const [documents, setDocuments] = useState<AdminDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Filters & Search
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<DocumentCategory | 'all'>('all');
  const [selectedSource, setSelectedSource] = useState<DocumentSource | 'all'>('all');
  const [selectedEntityFilter, setSelectedEntityFilter] = useState<'all' | 'IND' | 'IRL' | 'pending_review'>('all');
  const [dateFilter, setDateFilter] = useState<'all' | 'today' | 'week' | 'month'>('all');
  const [sortBy, setSortBy] = useState<'date_desc' | 'date_asc' | 'name' | 'size'>('date_desc');
  const [viewMode, setViewMode] = useState<'table' | 'grid'>('table');

  // Modals & Selection
  const [isUploadModalOpen, setIsUploadModalOpen] = useState(false);
  const [isEmailModalOpen, setIsEmailModalOpen] = useState(false);
  const [previewDoc, setPreviewDoc] = useState<AdminDocument | null>(null);
  const [selectedDocIds, setSelectedDocIds] = useState<string[]>([]);

  // Entity Assignment Modal
  const [assignModalDocIds, setAssignModalDocIds] = useState<string[]>([]);
  const [assignTargetCompanyId, setAssignTargetCompanyId] = useState<string>('');
  const [isAssigningEntity, setIsAssigningEntity] = useState(false);

  // Bulk Download Progress
  const [bulkProgress, setBulkProgress] = useState<BulkDownloadProgress | null>(null);

  // Fetch documents
  const loadDocuments = async () => {
    try {
      setLoading(true);
      const data = await AdminDocumentService.getDocuments({
        company_settings_id: selectedCompany?.id || null
      });
      setDocuments(data);
    } catch (err: unknown) {
      showToast({
        title: 'Error Loading Documents',
        message: err instanceof Error ? err.message : 'Failed to fetch documents.',
        type: 'error'
      });
    } finally {
      setLoading(false);
      setIsRefreshing(false);
    }
  };

  useEffect(() => {
    loadDocuments();
  }, [selectedCompany?.id]);

  const handleRefresh = () => {
    setIsRefreshing(true);
    loadDocuments();
  };

  // Helper formatting functions
  const formatFileSize = (bytes: number): string => {
    if (!bytes || bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
  };

  const formatUploadDate = (isoString: string): string => {
    if (!isoString) return '—';
    const d = new Date(isoString);
    return d.toLocaleString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  };

  const getCategoryLabel = (category: DocumentCategory): { label: string; color: string } => {
    switch (category) {
      case 'income_invoice':
        return { label: 'Income Invoice', color: 'bg-green-100 text-green-800 border-green-200' };
      case 'expense_invoice':
      case 'vendor_bill':
        return { label: 'Expense / Bill', color: 'bg-amber-100 text-amber-800 border-amber-200' };
      case 'customer_invoice':
        return { label: 'Customer Invoice', color: 'bg-blue-100 text-blue-800 border-blue-200' };
      case 'contract_agreement':
        return { label: 'Contract', color: 'bg-indigo-100 text-indigo-800 border-indigo-200' };
      case 'receipt':
        return { label: 'Receipt', color: 'bg-emerald-100 text-emerald-800 border-emerald-200' };
      case 'bank_proof':
        return { label: 'Bank Proof', color: 'bg-cyan-100 text-cyan-800 border-cyan-200' };
      case 'tax_compliance':
        return { label: 'Tax & Compliance', color: 'bg-rose-100 text-rose-800 border-rose-200' };
      case 'email_attachment':
        return { label: 'Email Ingestion', color: 'bg-purple-100 text-purple-800 border-purple-200' };
      default:
        return { label: 'General', color: 'bg-gray-100 text-gray-800 border-gray-200' };
    }
  };

  const getSourceBadge = (source: DocumentSource, email?: string | null) => {
    switch (source) {
      case 'email':
        return (
          <span
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-purple-100 text-purple-800 border border-purple-200"
            title={`Sent to contact@kdadks.com by ${email || 'external sender'}`}
          >
            <Mail className="w-3 h-3 text-purple-600" />
            Email (contact@kdadks.com)
          </span>
        );
      case 'contextual':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-blue-100 text-blue-800 border border-blue-200">
            <Layers className="w-3 h-3 text-blue-600" />
            Attached to Record
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-gray-100 text-gray-700 border border-gray-200">
            <Upload className="w-3 h-3 text-gray-500" />
            Direct UI Upload
          </span>
        );
    }
  };

  const isImageFile = (doc: AdminDocument) => {
    if (doc.mime_type?.startsWith('image/')) return true;
    return /\.(jpg|jpeg|png|webp|gif|svg)($|\?)/i.test(doc.file_name || doc.file_url);
  };

  const isPdfFile = (doc: AdminDocument) => {
    if (doc.mime_type?.includes('pdf')) return true;
    return /\.pdf($|\?)/i.test(doc.file_name || doc.file_url);
  };

  const isCompanyIrish = (c: CompanySettings): boolean => {
    const countryObj = Array.isArray(c.country) ? c.country[0] : c.country;
    const code = (countryObj?.code || c.country_id || '').toUpperCase();
    return code === 'IE' || code === 'IRL' || Boolean(c.cro_number) || Boolean(c.vat_number);
  };

  const getEntityBadge = (doc: AdminDocument) => {
    if (doc.entity_association_status === 'pending_review' || doc.entity_association_status === 'unassigned') {
      return (
        <button
          type="button"
          onClick={e => {
            e.stopPropagation();
            setAssignModalDocIds([doc.id]);
          }}
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-900 border border-amber-300 hover:bg-amber-200 transition-colors shadow-xs"
          title="Entity needs review / unassigned. Click to associate."
        >
          <AlertTriangle className="w-3 h-3 text-amber-600 animate-pulse" />
          <span>⚠️ Needs Entity</span>
        </button>
      );
    }

    if (doc.entity_code === 'IRL') {
      return (
        <span
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-900 border border-emerald-300"
          title="Ireland Entity (KDADKS Limited)"
        >
          <span>🇮🇪</span> IRL
        </span>
      );
    }

    return (
      <span
        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-blue-900 border border-blue-300"
        title="India Entity (KDADKS Private Limited)"
      >
        <span>🇮🇳</span> IND
      </span>
    );
  };

  // Filtered & Sorted documents
  const filteredDocuments = useMemo(() => {
    return documents
      .filter(doc => {
        // Search filter
        if (searchTerm.trim()) {
          const q = searchTerm.toLowerCase().trim();
          const matches =
            (doc.document_number && doc.document_number.toLowerCase().includes(q)) ||
            doc.title.toLowerCase().includes(q) ||
            doc.file_name.toLowerCase().includes(q) ||
            (doc.description && doc.description.toLowerCase().includes(q)) ||
            (doc.source_email && doc.source_email.toLowerCase().includes(q)) ||
            (doc.source_email_subject && doc.source_email_subject.toLowerCase().includes(q)) ||
            (doc.tags && doc.tags.some(t => t.toLowerCase().includes(q)));
          if (!matches) return false;
        }

        // Category filter
        if (selectedCategory !== 'all' && doc.category !== selectedCategory) {
          return false;
        }

        // Source filter
        if (selectedSource !== 'all' && doc.source !== selectedSource) {
          return false;
        }

        // Entity filter
        if (selectedEntityFilter !== 'all') {
          if (selectedEntityFilter === 'pending_review') {
            if (doc.entity_association_status !== 'pending_review' && doc.entity_association_status !== 'unassigned') {
              return false;
            }
          } else if (doc.entity_code !== selectedEntityFilter) {
            return false;
          }
        }

        // Date filter
        if (dateFilter !== 'all') {
          const docDate = new Date(doc.uploaded_at).getTime();
          const now = Date.now();
          if (dateFilter === 'today') {
            const oneDay = 24 * 60 * 60 * 1000;
            if (now - docDate > oneDay) return false;
          } else if (dateFilter === 'week') {
            const oneWeek = 7 * 24 * 60 * 60 * 1000;
            if (now - docDate > oneWeek) return false;
          } else if (dateFilter === 'month') {
            const oneMonth = 30 * 24 * 60 * 60 * 1000;
            if (now - docDate > oneMonth) return false;
          }
        }

        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'date_desc') {
          return new Date(b.uploaded_at).getTime() - new Date(a.uploaded_at).getTime();
        }
        if (sortBy === 'date_asc') {
          return new Date(a.uploaded_at).getTime() - new Date(b.uploaded_at).getTime();
        }
        if (sortBy === 'name') {
          return a.title.localeCompare(b.title);
        }
        if (sortBy === 'size') {
          return b.file_size - a.file_size;
        }
        return 0;
      });
  }, [documents, searchTerm, selectedCategory, selectedSource, selectedEntityFilter, dateFilter, sortBy]);

  // Stats computation
  const stats = useMemo(() => {
    const totalDocs = documents.length;
    const totalSize = documents.reduce((acc, d) => acc + (d.file_size || 0), 0);
    const thisMonth = documents.filter(d => {
      const dDate = new Date(d.uploaded_at);
      const now = new Date();
      return dDate.getMonth() === now.getMonth() && dDate.getFullYear() === now.getFullYear();
    }).length;
    const emailIngested = documents.filter(d => d.source === 'email').length;
    const indiaDocs = documents.filter(d => d.entity_code === 'IND' && d.entity_association_status === 'associated').length;
    const irelandDocs = documents.filter(d => d.entity_code === 'IRL' && d.entity_association_status === 'associated').length;
    const needsReview = documents.filter(d => d.entity_association_status === 'pending_review' || d.entity_association_status === 'unassigned').length;

    return { totalDocs, totalSize, thisMonth, emailIngested, indiaDocs, irelandDocs, needsReview };
  }, [documents]);

  // Handle entity association (single or bulk)
  const handleAssignEntity = async () => {
    if (assignModalDocIds.length === 0 || !assignTargetCompanyId) {
      showToast({
        title: 'Selection Required',
        message: 'Please choose an entity to assign to the selected document(s).',
        type: 'warning'
      });
      return;
    }

    setIsAssigningEntity(true);
    try {
      const updatedList: AdminDocument[] = [];
      for (const id of assignModalDocIds) {
        const updated = await AdminDocumentService.associateDocumentWithEntity(id, assignTargetCompanyId);
        if (updated) {
          updatedList.push(updated);
        }
      }

      if (updatedList.length > 0) {
        // Update documents state
        setDocuments(prev =>
          prev.map(d => {
            const found = updatedList.find(u => u.id === d.id);
            return found || d;
          })
        );

        showToast({
          title: 'Entity Associated',
          message: `Assigned ${updatedList.length} document(s) with identifiers: ${updatedList.map(d => d.document_number).join(', ')}`,
          type: 'success'
        });
      }

      setAssignModalDocIds([]);
      setAssignTargetCompanyId('');
      setSelectedDocIds([]);
    } catch (err: unknown) {
      showToast({
        title: 'Assignment Failed',
        message: err instanceof Error ? err.message : 'Could not associate documents with entity.',
        type: 'error'
      });
    } finally {
      setIsAssigningEntity(false);
    }
  };

  // Selection handlers
  const handleSelectAll = () => {
    if (selectedDocIds.length === filteredDocuments.length) {
      setSelectedDocIds([]);
    } else {
      setSelectedDocIds(filteredDocuments.map(d => d.id));
    }
  };

  const handleToggleSelect = (id: string) => {
    if (selectedDocIds.includes(id)) {
      setSelectedDocIds(selectedDocIds.filter(x => x !== id));
    } else {
      setSelectedDocIds([...selectedDocIds, id]);
    }
  };

  // Single download
  const handleDownloadSingle = async (doc: AdminDocument) => {
    try {
      await AdminDocumentService.downloadDocument(doc);
      showToast({
        title: 'Download Started',
        message: `Downloading ${doc.file_name}`,
        type: 'info'
      });
    } catch (err: unknown) {
      showToast({
        title: 'Download Failed',
        message: err instanceof Error ? err.message : 'Could not download document.',
        type: 'error'
      });
    }
  };

  // Bulk download as ZIP
  const handleBulkDownloadZip = async () => {
    const selectedDocs = documents.filter(d => selectedDocIds.includes(d.id));
    if (selectedDocs.length === 0) return;

    try {
      await AdminDocumentService.downloadBulkDocumentsAsZip(selectedDocs, progress => {
        setBulkProgress(progress);
      });

      showToast({
        title: 'ZIP Download Ready',
        message: `Packaged ${selectedDocs.length} documents into ZIP archive.`,
        type: 'success'
      });
    } catch (err: unknown) {
      showToast({
        title: 'Bulk Download Failed',
        message: err instanceof Error ? err.message : 'Failed to create ZIP package.',
        type: 'error'
      });
    } finally {
      setBulkProgress(null);
    }
  };

  // Bulk download individually
  const handleBulkDownloadIndividually = async () => {
    const selectedDocs = documents.filter(d => selectedDocIds.includes(d.id));
    if (selectedDocs.length === 0) return;

    try {
      showToast({
        title: 'Downloading Files',
        message: `Starting sequential download for ${selectedDocs.length} documents...`,
        type: 'info'
      });
      await AdminDocumentService.downloadBulkDocumentsIndividually(selectedDocs);
    } catch (err: unknown) {
      showToast({
        title: 'Download Error',
        message: err instanceof Error ? err.message : 'Error downloading files.',
        type: 'error'
      });
    }
  };

  // Single delete
  const handleDeleteSingle = async (doc: AdminDocument) => {
    const confirmed = await confirm({
      title: 'Delete Document',
      message: `Are you sure you want to delete "${doc.title}"? This will remove the file from Supabase storage permanently.`,
      confirmText: 'Delete Permanently',
      type: 'danger'
    });

    if (!confirmed) return;

    try {
      const success = await AdminDocumentService.deleteDocument(doc.id);
      if (success) {
        setDocuments(documents.filter(d => d.id !== doc.id));
        setSelectedDocIds(selectedDocIds.filter(id => id !== doc.id));
        showToast({
          title: 'Document Deleted',
          message: `Deleted ${doc.title} successfully.`,
          type: 'success'
        });
      } else {
        throw new Error('Failed to delete document');
      }
    } catch (err: unknown) {
      showToast({
        title: 'Delete Failed',
        message: err instanceof Error ? err.message : 'Could not delete document.',
        type: 'error'
      });
    }
  };

  // Bulk delete
  const handleBulkDelete = async () => {
    const count = selectedDocIds.length;
    if (count === 0) return;

    const confirmed = await confirm({
      title: 'Delete Selected Documents',
      message: `Are you sure you want to delete ${count} selected document(s)? This action cannot be undone.`,
      confirmText: `Delete ${count} Documents`,
      type: 'danger'
    });

    if (!confirmed) return;

    try {
      const success = await AdminDocumentService.bulkDeleteDocuments(selectedDocIds);
      if (success) {
        setDocuments(documents.filter(d => !selectedDocIds.includes(d.id)));
        setSelectedDocIds([]);
        showToast({
          title: 'Bulk Deletion Complete',
          message: `Successfully deleted ${count} documents.`,
          type: 'success'
        });
      } else {
        throw new Error('Bulk delete encountered an issue.');
      }
    } catch (err: unknown) {
      showToast({
        title: 'Bulk Delete Failed',
        message: err instanceof Error ? err.message : 'Could not delete selected documents.',
        type: 'error'
      });
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Main Actions */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white p-6 rounded-xl border border-gray-200 shadow-sm">
        <div>
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-orange-100 text-orange-600 flex items-center justify-center font-bold">
              <Folder className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-gray-900">Document Library</h1>
              <p className="text-xs text-gray-500">
                Centralized storage for invoices, bills, contracts, and inbound emails (contact@kdadks.com)
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={handleRefresh}
            disabled={isRefreshing}
            className="p-2 text-gray-600 hover:text-gray-900 hover:bg-gray-100 border border-gray-200 rounded-lg transition-colors flex items-center gap-1.5 text-xs font-semibold"
            title="Refresh documents"
          >
            <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin text-orange-600' : ''}`} />
            Refresh
          </button>

          <button
            onClick={() => setIsEmailModalOpen(true)}
            className="px-3.5 py-2 bg-purple-50 text-purple-700 hover:bg-purple-100 border border-purple-200 rounded-lg text-xs font-semibold flex items-center gap-2 transition-colors shadow-sm"
          >
            <Mail className="w-4 h-4 text-purple-600" />
            Email Ingestion (contact@kdadks.com)
          </button>

          <button
            onClick={() => setIsUploadModalOpen(true)}
            className="px-4 py-2 bg-orange-600 hover:bg-orange-700 text-white rounded-lg text-xs font-semibold flex items-center gap-2 transition-colors shadow-sm"
          >
            <Plus className="w-4 h-4" />
            Upload Document
          </button>
        </div>
      </div>

      {/* Metric Cards */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-sm">
          <span className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Total Documents</span>
          <p className="text-2xl font-bold text-gray-900 mt-1">{stats.totalDocs}</p>
          <span className="text-[11px] text-gray-500 mt-1 block">{formatFileSize(stats.totalSize)} in storage</span>
        </div>

        <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-sm">
          <span className="text-xs font-semibold text-blue-700 uppercase tracking-wider flex items-center gap-1">
            <span>🇮🇳</span> KDADKS India
          </span>
          <p className="text-2xl font-bold text-blue-700 mt-1">{stats.indiaDocs}</p>
          <span className="text-[11px] text-blue-600/80 font-mono mt-1 block">IND/DOC/XXXX</span>
        </div>

        <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-sm">
          <span className="text-xs font-semibold text-emerald-700 uppercase tracking-wider flex items-center gap-1">
            <span>🇮🇪</span> KDADKS Ireland
          </span>
          <p className="text-2xl font-bold text-emerald-700 mt-1">{stats.irelandDocs}</p>
          <span className="text-[11px] text-emerald-600/80 font-mono mt-1 block">IRL/DOC/XXXX</span>
        </div>

        <div
          onClick={() => setSelectedEntityFilter(selectedEntityFilter === 'pending_review' ? 'all' : 'pending_review')}
          className={`p-4 rounded-xl border shadow-sm cursor-pointer transition-all ${
            stats.needsReview > 0
              ? 'bg-amber-50/70 border-amber-300 hover:bg-amber-100/70 ring-1 ring-amber-300'
              : 'bg-white border-gray-200'
          }`}
          title="Click to toggle filter for unassigned documents"
        >
          <span className="text-xs font-semibold text-amber-800 uppercase tracking-wider flex items-center gap-1">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
            Needs Entity
          </span>
          <p className="text-2xl font-bold text-amber-900 mt-1">{stats.needsReview}</p>
          <span className="text-[11px] text-amber-700 mt-1 block">
            {stats.needsReview > 0 ? '⚠️ Click to resolve' : 'All assigned'}
          </span>
        </div>

        <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-sm">
          <span className="text-xs font-semibold text-purple-700 uppercase tracking-wider flex items-center gap-1">
            <Mail className="w-3.5 h-3.5" />
            Email Ingested
          </span>
          <p className="text-2xl font-bold text-purple-700 mt-1">{stats.emailIngested}</p>
          <span className="text-[11px] text-purple-600/80 mt-1 block">contact@kdadks.com</span>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-sm space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {/* Search box */}
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              placeholder="Search by ID (IND/DOC/...), title, filename, or email..."
              className="w-full pl-9 pr-4 py-2 text-xs border border-gray-300 rounded-lg focus:ring-2 focus:ring-orange-500 focus:border-orange-500"
            />
          </div>

          {/* Quick Filter Controls */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Entity Dropdown Filter */}
            <select
              value={selectedEntityFilter}
              onChange={e => setSelectedEntityFilter(e.target.value as 'all' | 'IND' | 'IRL' | 'pending_review')}
              className={`px-3 py-2 text-xs border rounded-lg focus:ring-2 focus:ring-orange-500 bg-white font-medium ${
                selectedEntityFilter === 'pending_review'
                  ? 'border-amber-400 text-amber-900 bg-amber-50 font-bold'
                  : 'border-gray-300 text-gray-700'
              }`}
            >
              <option value="all">All Entities (IND & IRL)</option>
              <option value="IND">🇮🇳 India Entity (IND/DOC/XXXX)</option>
              <option value="IRL">🇮🇪 Ireland Entity (IRL/DOC/XXXX)</option>
              <option value="pending_review">⚠️ Needs Entity Review ({stats.needsReview})</option>
            </select>

            {/* Category Dropdown */}
            <select
              value={selectedCategory}
              onChange={e => setSelectedCategory(e.target.value as DocumentCategory | 'all')}
              className="px-3 py-2 text-xs border border-gray-300 rounded-lg focus:ring-2 focus:ring-orange-500 bg-white font-medium text-gray-700"
            >
              <option value="all">All Categories</option>
              <option value="income_invoice">Income Invoices</option>
              <option value="expense_invoice">Expense Bills</option>
              <option value="customer_invoice">Customer Invoices</option>
              <option value="vendor_bill">Vendor Bills</option>
              <option value="contract_agreement">Contracts</option>
              <option value="receipt">Receipts</option>
              <option value="bank_proof">Bank Proofs</option>
              <option value="tax_compliance">Tax & Compliance</option>
              <option value="email_attachment">Email Attachments</option>
              <option value="general">General</option>
              <option value="other">Other</option>
            </select>

            {/* Source Dropdown */}
            <select
              value={selectedSource}
              onChange={e => setSelectedSource(e.target.value as DocumentSource | 'all')}
              className="px-3 py-2 text-xs border border-gray-300 rounded-lg focus:ring-2 focus:ring-orange-500 bg-white font-medium text-gray-700"
            >
              <option value="all">All Sources (3 Ways)</option>
              <option value="ui">1. Direct UI Upload</option>
              <option value="contextual">2. Record Attachment (Income/Expense)</option>
              <option value="email">3. Inbound Email (contact@kdadks.com)</option>
            </select>

            {/* Date Range Dropdown */}
            <select
              value={dateFilter}
              onChange={e => setDateFilter(e.target.value as 'all' | 'today' | 'week' | 'month')}
              className="px-3 py-2 text-xs border border-gray-300 rounded-lg focus:ring-2 focus:ring-orange-500 bg-white font-medium text-gray-700"
            >
              <option value="all">Upload Date: All Time</option>
              <option value="today">Uploaded Today</option>
              <option value="week">Past 7 Days</option>
              <option value="month">Past 30 Days</option>
            </select>

            {/* Sort Dropdown */}
            <select
              value={sortBy}
              onChange={e => setSortBy(e.target.value as 'date_desc' | 'date_asc' | 'name' | 'size')}
              className="px-3 py-2 text-xs border border-gray-300 rounded-lg focus:ring-2 focus:ring-orange-500 bg-white font-medium text-gray-700"
            >
              <option value="date_desc">Newest Upload First</option>
              <option value="date_asc">Oldest Upload First</option>
              <option value="name">Sort by Name</option>
              <option value="size">Largest File Size</option>
            </select>

            {/* View Mode Toggle */}
            <div className="flex border border-gray-300 rounded-lg overflow-hidden">
              <button
                type="button"
                onClick={() => setViewMode('table')}
                className={`px-2.5 py-1.5 text-xs font-semibold ${
                  viewMode === 'table' ? 'bg-orange-600 text-white' : 'bg-white text-gray-700 hover:bg-gray-100'
                }`}
              >
                Table
              </button>
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                className={`px-2.5 py-1.5 text-xs font-semibold ${
                  viewMode === 'grid' ? 'bg-orange-600 text-white' : 'bg-white text-gray-700 hover:bg-gray-100'
                }`}
              >
                Grid
              </button>
            </div>
          </div>
        </div>

        {/* Floating Bulk Action Bar (When 1+ items selected) */}
        {selectedDocIds.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 p-3 bg-orange-50 border border-orange-200 rounded-lg animate-in fade-in-50">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-orange-900 bg-orange-200 px-2.5 py-1 rounded-full">
                {selectedDocIds.length} document{selectedDocIds.length > 1 ? 's' : ''} selected
              </span>
              <button
                type="button"
                onClick={() => setSelectedDocIds([])}
                className="text-xs text-orange-700 hover:underline"
              >
                Deselect all
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setAssignModalDocIds([...selectedDocIds])}
                className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 shadow-sm transition-colors"
                title="Assign selected documents to India (IND) or Ireland (IRL)"
              >
                <Building2 className="w-3.5 h-3.5" />
                Assign Entity ({selectedDocIds.length})
              </button>

              <button
                type="button"
                onClick={handleBulkDownloadZip}
                disabled={Boolean(bulkProgress)}
                className="px-3 py-1.5 bg-orange-600 hover:bg-orange-700 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 shadow-sm transition-colors"
              >
                <Archive className="w-3.5 h-3.5" />
                {bulkProgress ? 'Packaging ZIP...' : `Download Bulk (ZIP)`}
              </button>

              <button
                type="button"
                onClick={handleBulkDownloadIndividually}
                className="px-3 py-1.5 bg-white border border-gray-300 hover:bg-gray-50 text-gray-700 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                Download Individually
              </button>

              <button
                type="button"
                onClick={handleBulkDelete}
                className="px-3 py-1.5 bg-red-600 hover:bg-red-700 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 shadow-sm transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete Selected
              </button>
            </div>
          </div>
        )}

        {/* Bulk Download Progress Banner */}
        {bulkProgress && (
          <div className="p-3 bg-blue-50 border border-blue-200 rounded-lg flex items-center gap-3">
            <Loader2 className="w-5 h-5 text-blue-600 animate-spin shrink-0" />
            <div className="flex-1">
              <p className="text-xs font-medium text-blue-900">
                Packaging {bulkProgress.completed} of {bulkProgress.total} documents into ZIP...
              </p>
              <p className="text-[11px] text-blue-700 truncate">{bulkProgress.currentFileName}</p>
            </div>
          </div>
        )}
      </div>

      {/* Document List / View */}
      {loading ? (
        <div className="bg-white p-12 rounded-xl border border-gray-200 text-center">
          <Loader2 className="w-8 h-8 text-orange-600 animate-spin mx-auto mb-2" />
          <p className="text-xs text-gray-500 font-medium">Loading documents from Supabase...</p>
        </div>
      ) : filteredDocuments.length === 0 ? (
        <div className="bg-white p-12 rounded-xl border border-gray-200 text-center space-y-3">
          <div className="w-12 h-12 rounded-full bg-orange-50 text-orange-600 flex items-center justify-center mx-auto">
            <Folder className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-gray-900">No documents found</h3>
            <p className="text-xs text-gray-500 max-w-sm mx-auto mt-1">
              Upload documents directly via the UI, attach them to Income or Expense records, or send them via email to{' '}
              <strong className="text-gray-700 font-mono">contact@kdadks.com</strong>.
            </p>
          </div>
          <div className="flex items-center justify-center gap-2 pt-2">
            <button
              onClick={() => setIsUploadModalOpen(true)}
              className="px-4 py-2 bg-orange-600 text-white rounded-lg text-xs font-semibold hover:bg-orange-700 transition-colors"
            >
              Upload Document
            </button>
            <button
              onClick={() => setIsEmailModalOpen(true)}
              className="px-4 py-2 bg-purple-50 text-purple-700 border border-purple-200 rounded-lg text-xs font-semibold hover:bg-purple-100 transition-colors"
            >
              Test Email Ingestion
            </button>
          </div>
        </div>
      ) : viewMode === 'table' ? (
        /* TABLE VIEW */
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-gray-50 border-b border-gray-200 text-gray-600 font-semibold uppercase tracking-wider text-[11px]">
                  <th className="p-3 w-10 text-center">
                    <button
                      type="button"
                      onClick={handleSelectAll}
                      className="text-gray-500 hover:text-gray-900"
                    >
                      {selectedDocIds.length > 0 && selectedDocIds.length === filteredDocuments.length ? (
                        <CheckSquare className="w-4 h-4 text-orange-600" />
                      ) : (
                        <Square className="w-4 h-4" />
                      )}
                    </button>
                  </th>
                  <th className="p-3">Doc # & Entity</th>
                  <th className="p-3">Document Title & Filename</th>
                  <th className="p-3">Category</th>
                  <th className="p-3">Source & Details</th>
                  <th className="p-3">Date of Upload</th>
                  <th className="p-3">File Size</th>
                  <th className="p-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {filteredDocuments.map(doc => {
                  const isSelected = selectedDocIds.includes(doc.id);
                  const cat = getCategoryLabel(doc.category);

                  return (
                    <tr
                      key={doc.id}
                      className={`hover:bg-gray-50/80 transition-colors ${
                        isSelected ? 'bg-orange-50/40' : ''
                      }`}
                    >
                      {/* Checkbox */}
                      <td className="p-3 text-center">
                        <button
                          type="button"
                          onClick={() => handleToggleSelect(doc.id)}
                          className="text-gray-400 hover:text-gray-700"
                        >
                          {isSelected ? (
                            <CheckSquare className="w-4 h-4 text-orange-600" />
                          ) : (
                            <Square className="w-4 h-4" />
                          )}
                        </button>
                      </td>

                      {/* Unique Identifier & Entity Badge */}
                      <td className="p-3">
                        <div className="flex flex-col gap-1 items-start">
                          <span className="font-mono text-[11px] font-bold text-gray-900 bg-gray-100 border border-gray-300 px-2 py-0.5 rounded shadow-xs">
                            {doc.document_number || '—'}
                          </span>
                          {getEntityBadge(doc)}
                        </div>
                      </td>

                      {/* Title & Name */}
                      <td className="p-3">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-lg bg-orange-100 text-orange-600 flex items-center justify-center shrink-0">
                            {isImageFile(doc) ? (
                              <ImageIcon className="w-4 h-4" />
                            ) : (
                              <FileText className="w-4 h-4" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className="font-semibold text-gray-900 truncate max-w-xs md:max-w-md">
                              {doc.title}
                            </p>
                            <p className="text-[11px] text-gray-500 font-mono truncate max-w-xs">
                              {doc.file_name}
                            </p>
                            {doc.tags && doc.tags.length > 0 && (
                              <div className="flex flex-wrap gap-1 mt-1">
                                {doc.tags.map(t => (
                                  <span
                                    key={t}
                                    className="px-1.5 py-0.2 bg-gray-100 text-gray-600 rounded text-[10px]"
                                  >
                                    #{t}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>

                      {/* Category */}
                      <td className="p-3">
                        <span
                          className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-semibold border ${cat.color}`}
                        >
                          {cat.label}
                        </span>
                      </td>

                      {/* Source & Details */}
                      <td className="p-3">
                        <div className="space-y-1">
                          {getSourceBadge(doc.source, doc.source_email)}
                          {doc.source === 'email' && doc.source_email && (
                            <p className="text-[10px] text-gray-500 truncate max-w-[200px]" title={doc.source_email_subject || ''}>
                              From: {doc.source_email}
                            </p>
                          )}
                        </div>
                      </td>

                      {/* Date of Upload */}
                      <td className="p-3">
                        <span className="font-medium text-gray-800">
                          {formatUploadDate(doc.uploaded_at)}
                        </span>
                      </td>

                      {/* File Size */}
                      <td className="p-3 text-gray-600 font-mono text-[11px]">
                        {formatFileSize(doc.file_size)}
                      </td>

                      {/* Actions */}
                      <td className="p-3 text-right">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => setPreviewDoc(doc)}
                            title="Preview Document"
                            className="p-1.5 text-gray-500 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setAssignModalDocIds([doc.id])}
                            title="Assign or Change Entity"
                            className="p-1.5 text-gray-500 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                          >
                            <Building2 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDownloadSingle(doc)}
                            title="Download Document"
                            className="p-1.5 text-gray-500 hover:text-green-600 hover:bg-green-50 rounded-lg transition-colors"
                          >
                            <Download className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteSingle(doc)}
                            title="Delete Document"
                            className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* GRID VIEW */
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
          {filteredDocuments.map(doc => {
            const isSelected = selectedDocIds.includes(doc.id);
            const cat = getCategoryLabel(doc.category);

            return (
              <div
                key={doc.id}
                className={`bg-white rounded-xl border p-4 shadow-sm hover:shadow-md transition-all flex flex-col justify-between ${
                  isSelected ? 'border-orange-500 ring-2 ring-orange-200' : 'border-gray-200'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <button
                      type="button"
                      onClick={() => handleToggleSelect(doc.id)}
                      className="text-gray-400 hover:text-gray-700 mt-0.5"
                    >
                      {isSelected ? (
                        <CheckSquare className="w-4 h-4 text-orange-600" />
                      ) : (
                        <Square className="w-4 h-4" />
                      )}
                    </button>
                    <span
                      className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-semibold border ${cat.color}`}
                    >
                      {cat.label}
                    </span>
                  </div>

                  {/* Identifier & Entity Badge in Grid */}
                  <div className="flex items-center justify-between gap-1 mb-2.5">
                    <span className="font-mono text-[10px] font-bold text-gray-900 bg-gray-100 border border-gray-300 px-1.5 py-0.5 rounded">
                      {doc.document_number || '—'}
                    </span>
                    {getEntityBadge(doc)}
                  </div>

                  <div className="flex items-center gap-3 mb-2">
                    <div className="w-10 h-10 rounded-lg bg-orange-100 text-orange-600 flex items-center justify-center shrink-0">
                      {isImageFile(doc) ? (
                        <ImageIcon className="w-5 h-5" />
                      ) : (
                        <FileText className="w-5 h-5" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <h4 className="text-xs font-bold text-gray-900 truncate" title={doc.title}>
                        {doc.title}
                      </h4>
                      <p className="text-[11px] text-gray-500 font-mono truncate" title={doc.file_name}>
                        {doc.file_name}
                      </p>
                    </div>
                  </div>

                  <div className="space-y-1.5 my-3 text-[11px] text-gray-500 border-t border-b border-gray-100 py-2">
                    <div className="flex items-center justify-between">
                      <span>Uploaded:</span>
                      <span className="font-medium text-gray-700">
                        {new Date(doc.uploaded_at).toLocaleDateString('en-GB')}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span>File Size:</span>
                      <span className="font-mono text-gray-700">{formatFileSize(doc.file_size)}</span>
                    </div>
                    <div className="pt-1">
                      {getSourceBadge(doc.source, doc.source_email)}
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-1 border-t border-gray-100">
                  <button
                    type="button"
                    onClick={() => setPreviewDoc(doc)}
                    className="text-xs text-blue-600 hover:text-blue-800 font-medium flex items-center gap-1"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    Preview
                  </button>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setAssignModalDocIds([doc.id])}
                      className="p-1.5 text-gray-600 hover:text-blue-600 hover:bg-blue-50 rounded"
                      title="Assign / Change Entity"
                    >
                      <Building2 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDownloadSingle(doc)}
                      className="p-1.5 text-gray-600 hover:text-green-600 hover:bg-green-50 rounded"
                      title="Download"
                    >
                      <Download className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteSingle(doc)}
                      className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded"
                      title="Delete"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Preview Modal */}
      {previewDoc && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-[100] p-4 animate-in fade-in-50">
          <div className="bg-white rounded-xl max-w-4xl w-full max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
            <div className="p-4 border-b border-gray-200 flex items-center justify-between bg-gray-50">
              <div className="min-w-0 pr-4">
                <div className="flex items-center gap-2 mb-1">
                  <span className="font-mono text-xs font-bold text-gray-900 bg-gray-100 border border-gray-300 px-2 py-0.5 rounded shadow-xs">
                    {previewDoc.document_number || '—'}
                  </span>
                  {getEntityBadge(previewDoc)}
                </div>
                <h3 className="text-sm font-bold text-gray-900 truncate">{previewDoc.title}</h3>
                <p className="text-xs text-gray-500 font-mono truncate">{previewDoc.file_name} • {formatFileSize(previewDoc.file_size)} • Uploaded: {formatUploadDate(previewDoc.uploaded_at)}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setAssignModalDocIds([previewDoc.id])}
                  className="px-3 py-1.5 text-xs bg-blue-50 text-blue-700 hover:bg-blue-100 border border-blue-200 rounded-lg flex items-center gap-1.5 font-semibold"
                >
                  <Building2 className="w-3.5 h-3.5" />
                  Assign Entity
                </button>
                <button
                  type="button"
                  onClick={() => handleDownloadSingle(previewDoc)}
                  className="px-3 py-1.5 text-xs bg-orange-600 text-white rounded-lg hover:bg-orange-700 flex items-center gap-1.5 font-semibold"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewDoc(null)}
                  className="p-1.5 text-gray-500 hover:bg-gray-200 rounded-lg text-sm"
                >
                  ✕
                </button>
              </div>
            </div>

            <div className="p-4 flex-1 overflow-auto flex items-center justify-center bg-gray-100 min-h-[400px]">
              {isImageFile(previewDoc) ? (
                <img
                  src={previewDoc.file_url}
                  alt={previewDoc.title}
                  className="max-h-[70vh] max-w-full object-contain rounded shadow"
                />
              ) : isPdfFile(previewDoc) ? (
                <iframe
                  src={previewDoc.file_url}
                  title={previewDoc.title}
                  className="w-full h-[70vh] rounded border border-gray-300"
                />
              ) : (
                <div className="text-center p-8 bg-white rounded-lg shadow-sm border border-gray-200">
                  <FileText className="w-12 h-12 text-gray-400 mx-auto mb-2" />
                  <p className="text-sm text-gray-700 font-medium">Document preview not supported directly</p>
                  <p className="text-xs text-gray-500 mt-1">Please download the file to inspect its contents</p>
                  <button
                    type="button"
                    onClick={() => handleDownloadSingle(previewDoc)}
                    className="mt-3 px-3 py-1.5 bg-orange-600 text-white rounded-lg text-xs hover:bg-orange-700 inline-flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download File
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Assign Entity Modal */}
      {assignModalDocIds.length > 0 && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-[110] p-4 animate-in fade-in-50">
          <div className="bg-white rounded-xl shadow-2xl max-w-md w-full overflow-hidden">
            <div className="px-6 py-4 border-b border-gray-200 flex items-center justify-between bg-gray-50">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-blue-100 text-blue-600 flex items-center justify-center">
                  <Building2 className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-gray-900">Associate Document Entity</h3>
                  <p className="text-[11px] text-gray-500">
                    Assigning {assignModalDocIds.length} document{assignModalDocIds.length > 1 ? 's' : ''}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setAssignModalDocIds([]);
                  setAssignTargetCompanyId('');
                }}
                disabled={isAssigningEntity}
                className="text-gray-400 hover:text-gray-600 p-1 rounded-lg"
              >
                ✕
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div className="p-3 bg-blue-50/70 border border-blue-200 rounded-lg text-xs text-blue-900 leading-relaxed">
                <p>
                  Documents sent to <strong>contact@kdadks.com</strong> or imported without entity tags can be explicitly assigned to either KDADKS India or KDADKS Ireland.
                </p>
                <p className="mt-1 text-[11px] text-blue-800">
                  Assigning will generate the standardized unique identifier:
                  <br />• India: <code className="bg-white px-1.5 py-0.5 rounded font-mono font-bold">IND/DOC/XXXX</code>
                  <br />• Ireland: <code className="bg-white px-1.5 py-0.5 rounded font-mono font-bold">IRL/DOC/XXXX</code>
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 uppercase tracking-wider mb-2">
                  Select Target Entity <span className="text-red-500">*</span>
                </label>
                <div className="space-y-2">
                  {companies.map(c => {
                    const isIrish = isCompanyIrish(c);
                    const isSelected = assignTargetCompanyId === c.id;
                    return (
                      <div
                        key={c.id}
                        onClick={() => setAssignTargetCompanyId(c.id)}
                        className={`p-3 rounded-lg border-2 cursor-pointer transition-all flex items-center justify-between ${
                          isSelected
                            ? 'border-blue-600 bg-blue-50/50 text-blue-950 ring-2 ring-blue-100'
                            : 'border-gray-200 hover:border-gray-300 hover:bg-gray-50'
                        }`}
                      >
                        <div className="flex items-center gap-2.5">
                          <span className="text-xl">{isIrish ? '🇮🇪' : '🇮🇳'}</span>
                          <div>
                            <p className="text-xs font-bold text-gray-900">{c.company_name}</p>
                            <p className="text-[11px] text-gray-500 font-mono">
                              Prefix: {isIrish ? 'IRL/DOC/XXXX' : 'IND/DOC/XXXX'} • {c.country?.code || (isIrish ? 'IE' : 'IN')}
                            </p>
                          </div>
                        </div>
                        {isSelected && <Check className="w-4 h-4 text-blue-600 shrink-0" />}
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="pt-3 border-t border-gray-200 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setAssignModalDocIds([]);
                    setAssignTargetCompanyId('');
                  }}
                  disabled={isAssigningEntity}
                  className="px-4 py-2 text-xs font-semibold text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleAssignEntity}
                  disabled={isAssigningEntity || !assignTargetCompanyId}
                  className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg shadow-sm flex items-center gap-1.5"
                >
                  {isAssigningEntity ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      Assigning Identifier...
                    </>
                  ) : (
                    'Confirm Association'
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Direct Upload Modal */}
      <DocumentUploadModal
        isOpen={isUploadModalOpen}
        onClose={() => setIsUploadModalOpen(false)}
        onSuccess={newDocs => {
          setDocuments([...newDocs, ...documents]);
        }}
        companies={companies}
        selectedCompany={selectedCompany}
      />

      {/* Inbound Email Simulator Modal */}
      <InboundEmailSimulatorModal
        isOpen={isEmailModalOpen}
        onClose={() => setIsEmailModalOpen(false)}
        onSuccess={ingestedDocs => {
          setDocuments([...ingestedDocs, ...documents]);
        }}
        companies={companies}
        selectedCompany={selectedCompany}
      />

      {/* Confirm Dialog */}
      <ConfirmDialog {...dialogProps} />
    </div>
  );
};
