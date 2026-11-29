'use client';

import React, { useState, useCallback } from 'react';

export interface BillImageProps {
  /** Signed storage preview URL */
  src: string | null;
  /** Document MIME type (e.g. 'application/pdf', 'image/jpeg', 'image/png') */
  mimeType?: string;
  /** Original file name for alt text & fallbacks */
  fileName?: string;
  /** Optional container class name */
  className?: string;
}

/**
 * BillImage displays the uploaded bill document with zoom and rotate controls
 * or embeds a PDF document when applicable.
 *
 * Rules:
 * - Minimum 48px tap targets on all interactive controls.
 * - Interactive zoom in (+25%), zoom out (-25%), reset, and rotate (+90°).
 * - Full light theme design system adherence (ZERO hex codes).
 * - PDF embed fallback with direct open button.
 */
export function BillImage({
  src,
  mimeType = 'image/jpeg',
  fileName = 'Bill document',
  className = '',
}: BillImageProps) {
  const [zoom, setZoom] = useState<number>(1);
  const [rotation, setRotation] = useState<number>(0);
  const [hasError, setHasError] = useState<boolean>(false);

  const isPdf =
    mimeType.toLowerCase() === 'application/pdf' ||
    (fileName.toLowerCase().endsWith('.pdf') && !mimeType.startsWith('image/'));

  const handleZoomIn = useCallback(() => {
    setZoom((prev) => Math.min(prev + 0.25, 3));
  }, []);

  const handleZoomOut = useCallback(() => {
    setZoom((prev) => Math.max(prev - 0.25, 0.5));
  }, []);

  const handleReset = useCallback(() => {
    setZoom(1);
    setRotation(0);
  }, []);

  const handleRotate = useCallback(() => {
    setRotation((prev) => (prev + 90) % 360);
  }, []);

  // When no valid URL is provided or an error occurred
  if (!src || hasError) {
    return (
      <div
        className={`flex flex-col items-center justify-center p-8 rounded-xl border border-line bg-surface text-center min-h-[360px] md:min-h-[500px] ${className}`.trim()}
      >
        <div className="w-12 h-12 rounded-full bg-background border border-line flex items-center justify-center mb-3">
          <svg
            className="w-6 h-6 text-muted"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            aria-hidden="true"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={1.5}
              d="M9 13h6m-3-3v6m-9 1V7a2 2 0 012-2h6l2 2h6a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z"
            />
          </svg>
        </div>
        <p className="text-sm font-semibold text-ink">Bill preview unavailable</p>
        <p className="text-xs text-muted max-w-xs mt-1">
          {hasError
            ? 'Could not display preview. Try opening the document directly.'
            : 'Preview URL expired or unavailable.'}
        </p>
        {src && (
          <a
            href={src}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-4 min-h-[48px] px-4 py-2.5 rounded-lg border border-line bg-background text-sm font-semibold text-ink hover:bg-surface transition-colors inline-flex items-center justify-center"
          >
            Open bill in new tab
          </a>
        )}
      </div>
    );
  }

  return (
    <div
      className={`flex flex-col rounded-xl border border-line bg-surface overflow-hidden ${className}`.trim()}
    >
      {/* Control Toolbar */}
      <div className="flex items-center justify-between px-3 py-2 border-b border-line bg-background/80 backdrop-blur-sm gap-1 flex-wrap">
        <div className="flex items-center gap-1">
          <span className="text-xs font-semibold text-muted px-2 py-1 truncate max-w-[150px] sm:max-w-[200px]" title={fileName}>
            {fileName}
          </span>
        </div>

        <div className="flex items-center gap-1" role="toolbar" aria-label="Image controls">
          {!isPdf && (
            <>
              {/* Zoom Out */}
              <button
                type="button"
                onClick={handleZoomOut}
                disabled={zoom <= 0.5}
                aria-label="Zoom out"
                title="Zoom out"
                className="min-h-[48px] min-w-[48px] p-2.5 rounded-lg text-ink hover:bg-surface disabled:opacity-40 disabled:cursor-not-allowed transition-colors inline-flex items-center justify-center font-bold text-base"
              >
                −
              </button>

              {/* Reset Zoom */}
              <button
                type="button"
                onClick={handleReset}
                aria-label="Reset zoom and rotation"
                title="Reset zoom"
                className="min-h-[48px] px-3 py-2 rounded-lg text-xs font-mono font-semibold text-muted hover:text-ink hover:bg-surface transition-colors inline-flex items-center justify-center"
              >
                {Math.round(zoom * 100)}%
              </button>

              {/* Zoom In */}
              <button
                type="button"
                onClick={handleZoomIn}
                disabled={zoom >= 3}
                aria-label="Zoom in"
                title="Zoom in"
                className="min-h-[48px] min-w-[48px] p-2.5 rounded-lg text-ink hover:bg-surface disabled:opacity-40 disabled:cursor-not-allowed transition-colors inline-flex items-center justify-center font-bold text-base"
              >
                +
              </button>

              {/* Rotate Clockwise */}
              <button
                type="button"
                onClick={handleRotate}
                aria-label="Rotate 90 degrees clockwise"
                title="Rotate 90°"
                className="min-h-[48px] min-w-[48px] p-2.5 rounded-lg text-ink hover:bg-surface transition-colors inline-flex items-center justify-center"
              >
                <svg
                  className="w-4 h-4 text-ink"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  aria-hidden="true"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
                  />
                </svg>
              </button>
            </>
          )}

          {/* Open in new tab */}
          <a
            href={src}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Open document full size in new tab"
            title="Open in new tab"
            className="min-h-[48px] min-w-[48px] p-2.5 rounded-lg text-ink hover:bg-surface transition-colors inline-flex items-center justify-center"
          >
            <svg
              className="w-4 h-4 text-ink"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              aria-hidden="true"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14"
              />
            </svg>
          </a>
        </div>
      </div>

      {/* Viewer Canvas */}
      <div className="relative flex-1 min-h-[380px] sm:min-h-[460px] md:min-h-[600px] overflow-auto flex items-center justify-center p-4 bg-background">
        {isPdf ? (
          <div className="w-full h-full min-h-[460px] md:min-h-[600px] flex flex-col items-center">
            <iframe
              src={`${src}#toolbar=0`}
              title={fileName}
              className="w-full h-full min-h-[460px] md:min-h-[600px] rounded border border-line"
              onError={() => setHasError(true)}
            />
          </div>
        ) : (
          <div
            className="transition-transform duration-200 ease-out flex items-center justify-center"
            style={{
              transform: `scale(${zoom}) rotate(${rotation}deg)`,
              transformOrigin: 'center center',
            }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={src}
              alt={`Scan of bill ${fileName}`}
              onError={() => setHasError(true)}
              className="max-w-full max-h-[70vh] object-contain rounded shadow-sm border border-line select-none"
              draggable={false}
            />
          </div>
        )}
      </div>
    </div>
  );
}

export default BillImage;
