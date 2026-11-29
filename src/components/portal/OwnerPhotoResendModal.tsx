'use client';

import React, { useState, useRef, useEffect, useId } from 'react';
import { prepareUploads, confirmUpload } from '@/lib/uploads/actions';
import { completeOwnerPhotoResend } from '@/lib/review/actions';
import type { OwnerResendInput, OwnerResendResult } from '@/lib/review/types';
import { computeSha256 } from '@/lib/uploads/hash';
import { downscaleImageIfNeeded } from '@/lib/uploads/client/downscale';
import { MAX_FILE_SIZE_BYTES } from '@/lib/uploads/limits';

export interface OwnerPhotoResendModalProps {
  /** Whether the modal dialog is open */
  isOpen: boolean;
  /** Callback to close the dialog */
  onClose: () => void;
  /** UUID of the original document requiring replacement */
  documentId: string;
  /** Client ID (business ID) */
  clientId: string;
  /** Original file name for display context */
  originalFileName: string;
  /** Reason or note specified by the accountant */
  accountantNote?: string | null;
  /** GST filing period (MMYYYY) */
  periodFp?: string | null;
  /** Optional server action override to persist owner note and link replacement document */
  onCompleteResend?: (input: OwnerResendInput) => Promise<OwnerResendResult>;
  /** Callback fired after successful upload */
  onSuccess?: () => void;
}

/**
 * OwnerPhotoResendModal provides an accessible modal dialog for client owners
 * to upload a clearer replacement photo or PDF when requested by their accountant.
 *
 * Rules:
 * - Shows the accountant's note / request reason (e.g. "Torn scan, amounts illegible").
 * - File input accepting image or PDF, max 10MB.
 * - Submits replacement file and optional owner note ("Attached scanned PDF with clean numbers").
 * - Strictly design tokens (ZERO hex codes).
 * - Minimum 48px tap targets on all buttons and inputs.
 */
export function OwnerPhotoResendModal(props: OwnerPhotoResendModalProps) {
  if (!props.isOpen) {
    return null;
  }

  return <OwnerPhotoResendModalContent {...props} />;
}

function OwnerPhotoResendModalContent({
  onClose,
  documentId,
  clientId,
  originalFileName,
  accountantNote,
  periodFp,
  onCompleteResend,
  onSuccess,
}: OwnerPhotoResendModalProps) {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [ownerNote, setOwnerNote] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [uploadSuccess, setUploadSuccess] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const modalRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const descId = useId();

  // Trap Escape key to close modal
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting) {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isSubmitting, onClose]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setErrorMessage(null);
    const files = e.target.files;
    if (!files || files.length === 0) {
      setSelectedFile(null);
      return;
    }

    const file = files[0];

    // Max 10MB check
    if (file.size > MAX_FILE_SIZE_BYTES) {
      setErrorMessage(
        'This file is larger than 10 MB. Please send a smaller photo or document.'
      );
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    // Supported MIME check
    const validMimes = [
      'image/jpeg',
      'image/png',
      'image/webp',
      'application/pdf',
    ];
    if (!validMimes.includes(file.type)) {
      setErrorMessage(
        'We can only accept photo bills (JPEG, PNG, WebP) or PDF documents. Please pick a photo or PDF.'
      );
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    setSelectedFile(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) {
      setErrorMessage('Please select a photo or PDF to send.');
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      // 1. Downscale image if needed
      let uploadFile: File = selectedFile;
      if (selectedFile.type.startsWith('image/')) {
        try {
          const downscaled = await downscaleImageIfNeeded(selectedFile);
          uploadFile = downscaled.file;
        } catch {
          // If downscaling fails, fall back to original file
          uploadFile = selectedFile;
        }
      }

      // 2. Compute SHA-256 hash
      const buffer = await uploadFile.arrayBuffer();
      const sha256 = await computeSha256(buffer);

      // 3. Prepare upload via server action
      const prepareRes = await prepareUploads(clientId, [
        {
          originalName: uploadFile.name,
          sizeBytes: uploadFile.size,
          mimeType: uploadFile.type,
          sha256,
          periodFp: periodFp || null,
        },
      ]);

      if (!prepareRes.ok) {
        throw new Error(prepareRes.message || 'Failed to prepare upload.');
      }

      const { data: prepareData } = prepareRes;

      if (prepareData.rejected.length > 0) {
        throw new Error(prepareData.rejected[0].reason);
      }

      const preparedItem = prepareData.prepared[0];
      if (!preparedItem) {
        if (prepareData.duplicates.length > 0) {
          throw new Error('This bill was already uploaded previously.');
        }
        throw new Error('Unable to create upload link.');
      }

      // 4. PUT file to Supabase storage signed URL
      const putRes = await fetch(preparedItem.signedUploadUrl, {
        method: 'PUT',
        body: uploadFile,
        headers: {
          'Content-Type': uploadFile.type || 'application/octet-stream',
        },
      });

      if (!putRes.ok) {
        throw new Error('Failed to upload file bytes to storage.');
      }

      // 5. Confirm upload
      const confirmRes = await confirmUpload(preparedItem.documentId);
      if (!confirmRes.ok) {
        throw new Error(confirmRes.message || 'Failed to confirm upload.');
      }

      // 6. Link replacement document to original documentId and persist optional ownerNote
      const completeResend = onCompleteResend ?? completeOwnerPhotoResend;
      const cleanNote = ownerNote.trim();
      const resendRes = await completeResend({
        clientId,
        originalDocumentId: documentId,
        replacementDocumentId: preparedItem.documentId,
        ownerNote: cleanNote.length > 0 ? cleanNote : null,
      });

      if (!resendRes.success) {
        throw new Error(
          resendRes.error || 'Failed to save your message and replace the previous bill.'
        );
      }

      // 7. Success
      setUploadSuccess(true);
      setTimeout(() => {
        onSuccess?.();
        onClose();
      }, 1200);
    } catch (err) {
      console.error('Error submitting replacement photo:', err);
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Failed to send replacement photo. Please try again.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      role="presentation"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink/50 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSubmitting) {
          onClose();
        }
      }}
    >
      <div
        ref={modalRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descId}
        className="w-full max-w-lg rounded-2xl bg-background border border-line shadow-xl p-6 sm:p-8 space-y-6 text-ink"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-line pb-4">
          <div className="space-y-1">
            <h2 id={titleId} className="text-xl sm:text-2xl font-bold tracking-tight text-ink">
              Resend Clearer Photo
            </h2>
            <p id={descId} className="text-sm text-muted">
              Replacing: <span className="font-semibold text-ink">{originalFileName}</span>
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="Close dialog"
            className="inline-flex items-center justify-center min-h-[48px] min-w-[48px] rounded-lg border border-line bg-surface hover:bg-background text-muted hover:text-ink transition-colors cursor-pointer"
          >
            ✕
          </button>
        </div>

        {/* Accountant Note Box */}
        <div className="rounded-xl border-2 border-line bg-surface p-4 space-y-1.5">
          <p className="text-xs font-bold uppercase tracking-wider text-muted">
            Note from your accountant
          </p>
          <p className="text-sm font-medium text-ink leading-relaxed">
            {accountantNote?.trim() ||
              'The previous photo was unclear or difficult to read. Please upload a clear photo or scanned PDF.'}
          </p>
        </div>

        {uploadSuccess ? (
          <div className="rounded-xl border border-line bg-surface p-6 text-center space-y-2">
            <p className="text-lg font-bold text-ink">Photo sent successfully!</p>
            <p className="text-sm text-muted">
              Your accountant will review the new bill shortly.
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-5">
            {/* File Input */}
            <div className="space-y-2">
              <label htmlFor="replacement-file-input" className="block text-sm font-bold text-ink">
                Choose replacement bill (Photo or PDF, max 10MB) <span className="text-accent">*</span>
              </label>

              <input
                ref={fileInputRef}
                id="replacement-file-input"
                type="file"
                accept="image/jpeg,image/png,image/webp,application/pdf"
                capture="environment"
                onChange={handleFileChange}
                disabled={isSubmitting}
                required
                className="block w-full min-h-[48px] text-sm text-ink file:mr-4 file:py-3 file:px-4 file:rounded-lg file:border file:border-line file:bg-surface file:text-ink file:font-semibold hover:file:bg-background file:cursor-pointer cursor-pointer border border-line rounded-lg p-2 bg-background focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              />

              {selectedFile && (
                <p className="text-xs text-muted">
                  Selected: <span className="font-semibold text-ink">{selectedFile.name}</span> (
                  {(selectedFile.size / 1024).toFixed(1)} KB)
                </p>
              )}
            </div>

            {/* Optional Owner Note */}
            <div className="space-y-2">
              <label htmlFor="owner-note-input" className="block text-sm font-bold text-ink">
                Message for accountant (optional)
              </label>
              <textarea
                id="owner-note-input"
                value={ownerNote}
                onChange={(e) => setOwnerNote(e.target.value)}
                disabled={isSubmitting}
                placeholder="e.g. Attached scanned PDF with clean numbers"
                rows={3}
                className="w-full min-h-[48px] px-3.5 py-2.5 rounded-lg border border-line bg-background text-ink text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              />
            </div>

            {/* Error Message */}
            {errorMessage && (
              <div
                role="alert"
                className="rounded-lg border-2 border-line bg-surface p-3 text-sm text-ink font-semibold"
              >
                {errorMessage}
              </div>
            )}

            {/* Actions */}
            <div className="flex flex-col sm:flex-row items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={onClose}
                disabled={isSubmitting}
                className="w-full sm:w-auto inline-flex items-center justify-center min-h-[48px] px-5 py-2.5 rounded-lg border border-line bg-surface hover:bg-background text-sm font-semibold text-ink transition-colors cursor-pointer"
              >
                Cancel
              </button>

              <button
                type="submit"
                disabled={isSubmitting || !selectedFile}
                className="w-full sm:w-auto inline-flex items-center justify-center min-h-[48px] px-6 py-2.5 rounded-lg bg-accent text-on-accent hover:bg-accent-hover text-sm font-bold transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                {isSubmitting ? 'Sending photo...' : 'Send replacement photo'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

/**
 * Convenient button that manages modal visibility for resending a photo.
 */
export function OwnerResendButton({
  documentId,
  clientId,
  originalFileName,
  accountantNote,
  periodFp,
  className = '',
  onCompleteResend,
  onSuccess,
}: {
  documentId: string;
  clientId: string;
  originalFileName: string;
  accountantNote?: string | null;
  periodFp?: string | null;
  className?: string;
  onCompleteResend?: (input: OwnerResendInput) => Promise<OwnerResendResult>;
  onSuccess?: () => void;
}) {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className={`inline-flex items-center justify-center min-h-[48px] px-4 py-2.5 rounded-lg bg-accent text-on-accent font-semibold text-sm hover:bg-accent-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-accent transition-colors cursor-pointer ${className}`.trim()}
      >
        Resend clearer photo
      </button>

      {isOpen && (
        <OwnerPhotoResendModal
          isOpen={isOpen}
          onClose={() => setIsOpen(false)}
          documentId={documentId}
          clientId={clientId}
          originalFileName={originalFileName}
          accountantNote={accountantNote}
          periodFp={periodFp}
          onCompleteResend={onCompleteResend}
          onSuccess={() => {
            setIsOpen(false);
            onSuccess?.();
          }}
        />
      )}
    </>
  );
}

export default OwnerPhotoResendModal;
