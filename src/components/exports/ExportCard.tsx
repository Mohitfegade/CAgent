'use client';

import React, { useState } from 'react';
import type { ExportKind, ExportItem, ExportGenerationResult } from '@/lib/exports/types';
import { approveAndGenerateExportAction } from '@/lib/exports/actions';

interface ExportCardProps {
  clientId: string;
  periodFp: string;
  kind: ExportKind;
  exportItem?: ExportItem | null;
  onExportGenerated?: (result: ExportGenerationResult) => void;
  disabled?: boolean;
}

interface ExportConfig {
  title: string;
  formatBadge: string;
  description: string;
  filenamePrefix: string;
  mimeType: string;
  isGstr1?: boolean;
}

const EXPORT_CONFIGS: Record<ExportKind, ExportConfig> = {
  ims_action_sheet: {
    title: 'IMS Action Triage Sheet',
    formatBadge: 'CSV',
    description:
      'Official-ready inward invoice classifications (Accept / Reject / Pending) with Section 16/37/38 statutory citations.',
    filenamePrefix: 'ims_action_sheet',
    mimeType: 'text/csv;charset=utf-8',
  },
  recon_summary: {
    title: 'Reconciliation Audit Summary',
    formatBadge: 'Printable HTML',
    description:
      'Executive reconciliation sign-off document with totals, rupees at risk, and cryptographic hash.',
    filenamePrefix: 'recon_summary',
    mimeType: 'text/html;charset=utf-8',
  },
  gstr1_json: {
    title: 'Draft GSTR-1 Outward Return',
    formatBadge: 'JSON',
    description:
      'Preview B2B & CDNR outward supplies JSON for the official GSTN offline tool.',
    filenamePrefix: 'gstr1',
    mimeType: 'application/json;charset=utf-8',
    isGstr1: true,
  },
};

export function ExportCard({
  clientId,
  periodFp,
  kind,
  exportItem,
  onExportGenerated,
  disabled = false,
}: ExportCardProps) {
  const config = EXPORT_CONFIGS[kind];
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  // Local storage of generated content to support instant download in the session
  const [generatedResult, setGeneratedResult] = useState<ExportGenerationResult | null>(null);

  const activeItem = generatedResult?.exportRecord || exportItem;
  const isApproved = Boolean(activeItem?.approved_at && activeItem?.payload_hash);

  const handleApproveAndGenerate = async () => {
    setIsGenerating(true);
    setError(null);

    try {
      const res = await approveAndGenerateExportAction(clientId, periodFp, kind);
      if (res.success && res.data) {
        setGeneratedResult(res.data);
        if (onExportGenerated) {
          onExportGenerated(res.data);
        }
      } else {
        setError(res.error || 'Failed to generate export artifact.');
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'An unexpected error occurred.';
      setError(msg);
    } finally {
      setIsGenerating(false);
    }
  };

  const handleCopyHash = async (hash: string) => {
    try {
      await navigator.clipboard.writeText(hash);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback
    }
  };

  const handleDownload = () => {
    // If we have local generated content, download directly
    if (generatedResult?.content) {
      const blob = new Blob([generatedResult.content], { type: generatedResult.mimeType });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = generatedResult.filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      return;
    }

    // Otherwise re-generate or trigger generate
    handleApproveAndGenerate();
  };

  const fullHash = activeItem?.payload_hash || '';
  const shortHash =
    fullHash.length >= 16
      ? `${fullHash.slice(0, 8)}...${fullHash.slice(-8)}`
      : fullHash;

  return (
    <div className="flex flex-col justify-between rounded-xl border border-line bg-surface p-6 shadow-sm space-y-6">
      {/* Header & Badges */}
      <div className="space-y-4">
        <div className="flex items-start justify-between gap-3">
          <span className="inline-flex items-center px-3 py-1 rounded-md text-xs font-bold uppercase tracking-wider border border-line bg-surface text-ink">
            {config.formatBadge}
          </span>

          {isApproved ? (
            <span
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-line bg-surface text-xs font-semibold text-ink"
              role="status"
            >
              <svg
                aria-hidden="true"
                className="w-3.5 h-3.5 text-ink"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2.5}
              >
                <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
              </svg>
              <span>Approved & Sealed</span>
            </span>
          ) : (
            <span
              className="inline-flex items-center px-3 py-1 rounded-full border border-line bg-surface text-xs font-medium text-muted"
              role="status"
            >
              Pending Approval
            </span>
          )}
        </div>

        <div>
          <h4 className="text-lg font-bold text-ink">{config.title}</h4>
          <p className="mt-1 text-sm text-muted leading-relaxed">
            {config.description}
          </p>
        </div>

        {/* Loud warning badge for GSTR-1 */}
        {config.isGstr1 && (
          <div
            role="note"
            className="rounded-lg border border-line bg-surface p-3.5 flex items-start gap-3"
          >
            <svg
              aria-hidden="true"
              className="w-5 h-5 text-ink flex-shrink-0 mt-0.5"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2}
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
              />
            </svg>
            <div className="text-xs text-ink">
              <span className="font-bold block uppercase tracking-wide">
                Preview: test in the official offline tool before use
              </span>
              <span className="text-muted mt-0.5 block">
                Verify JSON integrity in the GSTN Offline Utility before filing on the GST portal.
              </span>
            </div>
          </div>
        )}

        {/* Approved Metadata & Hash */}
        {isApproved && (
          <div className="rounded-lg border border-line bg-surface/50 p-4 space-y-3">
            <div className="text-xs text-muted space-y-1">
              <div className="flex items-center justify-between">
                <span className="font-medium text-ink">Sign-Off Status:</span>
                <span className="text-ink font-semibold">CA Approved</span>
              </div>
              {activeItem?.approved_at && (
                <div className="flex items-center justify-between">
                  <span>Approved on:</span>
                  <span className="text-ink">
                    {new Date(activeItem.approved_at).toLocaleString('en-IN', {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    })}
                  </span>
                </div>
              )}
            </div>

            {/* Cryptographic SHA-256 Seal Badge */}
            <div className="pt-2 border-t border-line">
              <div className="flex items-center justify-between text-xs text-muted mb-1.5">
                <span className="font-semibold text-ink">Cryptographic SHA-256 Hash:</span>
                <span className="text-[11px] font-mono text-muted">Immutable Seal</span>
              </div>

              <div className="flex items-center gap-2">
                <code
                  title={fullHash}
                  className="flex-1 px-2.5 py-1.5 rounded-md border border-line bg-surface text-xs font-mono text-ink overflow-hidden text-ellipsis whitespace-nowrap"
                >
                  {shortHash}
                </code>

                <button
                  type="button"
                  onClick={() => handleCopyHash(fullHash)}
                  title="Copy full 64-char SHA-256 hash"
                  aria-label="Copy cryptographic hash"
                  className="inline-flex items-center justify-center min-h-[48px] min-w-[48px] px-3 py-1.5 rounded-md border border-line bg-surface text-xs font-semibold text-ink hover:bg-surface/80 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  {copied ? (
                    <span className="flex items-center gap-1 font-semibold text-ink">
                      <svg
                        aria-hidden="true"
                        className="w-3.5 h-3.5 text-ink"
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                        strokeWidth={2.5}
                      >
                        <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                      </svg>
                      Copied
                    </span>
                  ) : (
                    'Copy'
                  )}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Error notification */}
        {error && (
          <div
            role="alert"
            className="rounded-lg border border-line bg-surface p-3 text-xs text-ink"
          >
            <span className="font-bold">Error:</span> {error}
          </div>
        )}
      </div>

      {/* Action Buttons */}
      <div className="pt-4 border-t border-line space-y-2">
        {isApproved ? (
          <div className="space-y-2">
            <button
              type="button"
              onClick={handleDownload}
              className="inline-flex items-center justify-center w-full min-h-[48px] px-4 py-2.5 rounded-lg border border-line bg-accent text-on-accent text-sm font-semibold hover:bg-accent-hover transition-colors shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <svg
                aria-hidden="true"
                className="w-4 h-4 mr-2"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"
                />
              </svg>
              Download {config.formatBadge} File
            </button>

            <button
              type="button"
              disabled={isGenerating || disabled}
              onClick={handleApproveAndGenerate}
              className="inline-flex items-center justify-center w-full min-h-[48px] px-4 py-2 text-xs font-medium text-muted hover:text-ink transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              {isGenerating ? 'Re-Generating...' : 'Re-approve & regenerate'}
            </button>
          </div>
        ) : (
          <div>
            <button
              type="button"
              disabled={isGenerating || disabled}
              onClick={handleApproveAndGenerate}
              className="inline-flex items-center justify-center w-full min-h-[48px] px-4 py-2.5 rounded-lg border border-line bg-accent text-on-accent text-sm font-semibold hover:bg-accent-hover disabled:opacity-50 disabled:cursor-not-allowed transition-colors shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              {isGenerating ? (
                <span className="flex items-center gap-2">
                  <svg
                    className="animate-spin h-4 w-4 text-on-accent"
                    xmlns="http://www.w3.org/2000/svg"
                    fill="none"
                    viewBox="0 0 24 24"
                  >
                    <circle
                      className="opacity-25"
                      cx="12"
                      cy="12"
                      r="10"
                      stroke="currentColor"
                      strokeWidth="4"
                    />
                    <path
                      className="opacity-75"
                      fill="currentColor"
                      d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                    />
                  </svg>
                  Sealing & Generating...
                </span>
              ) : (
                `Approve & Generate ${config.formatBadge}`
              )}
            </button>

            <p className="mt-2 text-center text-xs text-muted">
              Firm staff sign-off required. Generates cryptographic SHA-256 seal.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
