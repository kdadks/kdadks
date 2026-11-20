import React, { useState, useRef } from 'react';
import {
  Upload,
  FileText,
  Image as ImageIcon,
  Trash2,
  Download,
  Eye,
  Loader2,
  Paperclip,
  Folder
} from 'lucide-react';
import { AdminDocumentService } from '../../../services/adminDocumentService';
import type { AdminDocument, DocumentCategory, DocumentEntityType } from '../../../types/adminDocument';
import { useToast } from '../../ui/ToastProvider';
import { SelectFromLibraryModal } from './SelectFromLibraryModal';

export interface DocumentAttachmentZoneProps {
  label?: string;
  category: DocumentCategory;
  entityType?: DocumentEntityType;
  entityId?: string;
  companySettingsId?: string | null;
  existingAttachments?: string[];
  existingDocuments?: AdminDocument[];
  onChange?: (urls: string[], docs: AdminDocument[]) => void;
  isReadOnly?: boolean;
  maxFiles?: number;
  helperText?: string;
}

export const DocumentAttachmentZone: React.FC<DocumentAttachmentZoneProps> = ({
  label = 'Attachments & Invoices',
  category,
  entityType = 'general',
  entityId,
  companySettingsId,
  existingAttachments = [],
  existingDocuments = [],
  onChange,
  isReadOnly = false,
  maxFiles = 10,
  helperText = 'Attach invoice or bill copies (PDF, PNG, JPG, Word up to 25MB each).'
}) => {
  const { showToast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<string>('');
  const [documents, setDocuments] = useState<AdminDocument[]>(existingDocuments);
  const [urls, setUrls] = useState<string[]>(existingAttachments);
  const [previewDoc, setPreviewDoc] = useState<AdminDocument | { url: string; name: string } | null>(null);
  const [isLibraryPickerOpen, setIsLibraryPickerOpen] = useState(false);

  const formatFileSize = (bytes: number): string => {
    if (!bytes || bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
  };

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    if (urls.length + files.length > maxFiles) {
      showToast({
        title: 'File Limit Reached',
        message: `You can attach at most ${maxFiles} documents.`,
        type: 'warning'
      });
      return;
    }

    setIsUploading(true);
    const newDocs: AdminDocument[] = [...documents];
    const newUrls: string[] = [...urls];

    try {
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        setUploadProgress(`Uploading ${i + 1}/${files.length}: ${file.name}`);

        const doc = await AdminDocumentService.uploadDocument({
          file,
          title: file.name,
          category,
          entity_type: entityType,
          entity_id: entityId,
          source: 'contextual',
          company_settings_id: companySettingsId,
          tags: ['contextual-attachment', entityType]
        });

        newDocs.push(doc);
        newUrls.push(doc.file_url);
      }

      setDocuments(newDocs);
      setUrls(newUrls);
      if (onChange) {
        onChange(newUrls, newDocs);
      }

      showToast({
        title: 'Upload Successful',
        message: `${files.length} document(s) uploaded to Supabase storage.`,
        type: 'success'
      });
    } catch (err: unknown) {
      showToast({
        title: 'Upload Failed',
        message: err instanceof Error ? err.message : 'Failed to upload document.',
        type: 'error'
      });
    } finally {
      setIsUploading(false);
      setUploadProgress('');
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleRemove = (index: number) => {
    const updatedDocs = documents.filter((_, i) => i !== index);
    const updatedUrls = urls.filter((_, i) => i !== index);
    setDocuments(updatedDocs);
    setUrls(updatedUrls);
    if (onChange) {
      onChange(updatedUrls, updatedDocs);
    }
  };

  const handleSelectFromLibrary = (selectedDocs: AdminDocument[]) => {
    const newDocs = [...documents];
    const newUrls = [...urls];

    selectedDocs.forEach(doc => {
      if (!newUrls.includes(doc.file_url)) {
        newDocs.push(doc);
        newUrls.push(doc.file_url);
      }
    });

    setDocuments(newDocs);
    setUrls(newUrls);
    if (onChange) {
      onChange(newUrls, newDocs);
    }

    showToast({
      title: 'Documents Attached',
      message: `Attached ${selectedDocs.length} document(s) from Document Library.`,
      type: 'success'
    });
  };

  const handleDownload = (url: string, name: string) => {
    AdminDocumentService.downloadDocument({
      file_url: url,
      file_name: name
    } as AdminDocument);
  };

  const isImage = (url: string, mime?: string) => {
    if (mime?.startsWith('image/')) return true;
    return /\.(jpg|jpeg|png|webp|gif|svg)($|\?)/i.test(url);
  };

  const isPdf = (url: string, mime?: string) => {
    if (mime?.includes('pdf')) return true;
    return /\.pdf($|\?)/i.test(url);
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <label className="block text-sm font-medium text-gray-700 flex items-center gap-1.5">
          <Paperclip className="w-4 h-4 text-gray-500" />
          {label}
        </label>
        <span className="text-xs text-gray-500">
          {urls.length} of {maxFiles} attached
        </span>
      </div>

      {/* Dual Options: Upload New vs Select from Library */}
      {!isReadOnly && urls.length < maxFiles && (
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => !isUploading && fileInputRef.current?.click()}
              disabled={isUploading}
              className="flex-1 py-2 px-3 border border-orange-300 bg-orange-50 hover:bg-orange-100/80 text-orange-700 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors shadow-sm"
            >
              <Upload className="w-3.5 h-3.5" />
              Upload New Document
            </button>
            <button
              type="button"
              onClick={() => setIsLibraryPickerOpen(true)}
              disabled={isUploading}
              className="flex-1 py-2 px-3 border border-gray-300 bg-white hover:bg-gray-50 text-gray-700 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors shadow-sm"
            >
              <Folder className="w-3.5 h-3.5 text-gray-500" />
              Select from Library
            </button>
          </div>

          <div
            onClick={() => !isUploading && fileInputRef.current?.click()}
            className={`border-2 border-dashed rounded-lg p-3 text-center cursor-pointer transition-colors ${
              isUploading
                ? 'bg-gray-50 border-gray-300 cursor-not-allowed'
                : 'border-gray-200 hover:border-orange-500 hover:bg-orange-50/20'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx,.csv,.txt"
              onChange={handleFileSelect}
              className="hidden"
              disabled={isUploading}
            />
            <div className="flex flex-col items-center justify-center gap-1">
              {isUploading ? (
                <>
                  <Loader2 className="w-5 h-5 text-orange-600 animate-spin" />
                  <span className="text-xs font-medium text-gray-700">{uploadProgress}</span>
                </>
              ) : (
                <>
                  <p className="text-xs font-medium text-gray-700">
                    <span className="text-orange-600 font-semibold">Click to upload</span> or drag and drop invoice copy
                  </p>
                  <p className="text-[11px] text-gray-500">{helperText}</p>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* List of Attached Documents */}
      {urls.length > 0 && (
        <div className="space-y-2">
          {urls.map((url, idx) => {
            const matchedDoc = documents[idx];
            const fileName = matchedDoc?.file_name || url.split('/').pop()?.split('?')[0] || `Document_${idx + 1}`;
            const fileSize = matchedDoc?.file_size;
            const uploadDate = matchedDoc?.uploaded_at
              ? new Date(matchedDoc.uploaded_at).toLocaleDateString('en-GB', {
                  day: '2-digit',
                  month: 'short',
                  year: 'numeric'
                })
              : 'Tracked on upload';

            return (
              <div
                key={url + idx}
                className="flex items-center justify-between p-2.5 bg-gray-50 border border-gray-200 rounded-lg hover:bg-gray-100/70 transition-colors"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-lg bg-orange-100 text-orange-600 flex items-center justify-center shrink-0">
                    {isImage(url, matchedDoc?.mime_type) ? (
                      <ImageIcon className="w-4 h-4" />
                    ) : (
                      <FileText className="w-4 h-4" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {matchedDoc?.document_number && (
                        <span className="font-mono text-[10px] font-bold text-orange-800 bg-orange-100 px-1.5 py-0.2 rounded border border-orange-200">
                          {matchedDoc.document_number}
                        </span>
                      )}
                      <p className="text-xs font-medium text-gray-900 truncate max-w-xs md:max-w-md" title={fileName}>
                        {fileName}
                      </p>
                    </div>
                    <p className="text-[11px] text-gray-500 flex items-center gap-2 mt-0.5">
                      {fileSize ? <span>{formatFileSize(fileSize)}</span> : null}
                      <span>•</span>
                      <span>Uploaded: {uploadDate}</span>
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => setPreviewDoc(matchedDoc || { url, name: fileName })}
                    title="Preview Document"
                    className="p-1.5 text-gray-500 hover:text-blue-600 hover:bg-blue-50 rounded transition-colors"
                  >
                    <Eye className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownload(url, fileName)}
                    title="Download Document"
                    className="p-1.5 text-gray-500 hover:text-green-600 hover:bg-green-50 rounded transition-colors"
                  >
                    <Download className="w-4 h-4" />
                  </button>
                  {!isReadOnly && (
                    <button
                      type="button"
                      onClick={() => handleRemove(idx)}
                      title="Remove Attachment"
                      className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Preview Modal */}
      {previewDoc && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-[100] p-4">
          <div className="bg-white rounded-xl max-w-4xl w-full max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
            <div className="p-4 border-b border-gray-200 flex items-center justify-between bg-gray-50">
              <h3 className="text-sm font-semibold text-gray-900 truncate">
                Preview: {'file_name' in previewDoc ? previewDoc.file_name : previewDoc.name}
              </h3>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    handleDownload(
                      'file_url' in previewDoc ? previewDoc.file_url : previewDoc.url,
                      'file_name' in previewDoc ? previewDoc.file_name : previewDoc.name
                    )
                  }
                  className="px-2.5 py-1 text-xs bg-orange-600 text-white rounded hover:bg-orange-700 flex items-center gap-1"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewDoc(null)}
                  className="p-1 text-gray-500 hover:bg-gray-200 rounded"
                >
                  ✕
                </button>
              </div>
            </div>
            <div className="p-4 flex-1 overflow-auto flex items-center justify-center bg-gray-100">
              {isImage('file_url' in previewDoc ? previewDoc.file_url : previewDoc.url) ? (
                <img
                  src={'file_url' in previewDoc ? previewDoc.file_url : previewDoc.url}
                  alt="Attachment Preview"
                  className="max-h-[70vh] max-w-full object-contain rounded shadow"
                />
              ) : isPdf('file_url' in previewDoc ? previewDoc.file_url : previewDoc.url) ? (
                <iframe
                  src={'file_url' in previewDoc ? previewDoc.file_url : previewDoc.url}
                  title="PDF Preview"
                  className="w-full h-[70vh] rounded border border-gray-300"
                />
              ) : (
                <div className="text-center p-8 bg-white rounded-lg shadow-sm border border-gray-200">
                  <FileText className="w-12 h-12 text-gray-400 mx-auto mb-2" />
                  <p className="text-sm text-gray-700 font-medium">Preview not available for this file type</p>
                  <button
                    type="button"
                    onClick={() =>
                      handleDownload(
                        'file_url' in previewDoc ? previewDoc.file_url : previewDoc.url,
                        'file_name' in previewDoc ? previewDoc.file_name : previewDoc.name
                      )
                    }
                    className="mt-3 px-3 py-1.5 bg-orange-600 text-white rounded text-xs hover:bg-orange-700 inline-flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download to view
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
      {/* Select from Document Library Modal */}
      <SelectFromLibraryModal
        isOpen={isLibraryPickerOpen}
        onClose={() => setIsLibraryPickerOpen(false)}
        onSelect={handleSelectFromLibrary}
        alreadySelectedUrls={urls}
        preferredCategory={category}
        companySettingsId={companySettingsId}
        maxSelectable={maxFiles - urls.length}
      />
    </div>
  );
};
