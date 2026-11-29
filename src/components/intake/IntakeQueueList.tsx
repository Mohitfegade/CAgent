'use client';

import { useState, useTransition } from 'react';
import type { IntakeQueueItem } from '@/app/(app)/app/intake/queries';
import { markLooksCompleteAction, requestResendAction } from '@/app/(app)/app/intake/actions';
import { VoiceNotePlayer } from '@/components/voice/VoiceNotePlayer';

interface IntakeQueueListProps {
  items: IntakeQueueItem[];
}

export function IntakeQueueList({ items }: IntakeQueueListProps) {
  const [activeItems, setActiveItems] = useState<IntakeQueueItem[]>(items);
  const [resendingId, setResendingId] = useState<string | null>(null);
  const [resendNote, setResendNote] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const handleLooksComplete = (id: string) => {
    setActionError(null);
    startTransition(async () => {
      const res = await markLooksCompleteAction(id);
      if (res.success) {
        setActiveItems((prev) =>
          prev.map((item) => (item.id === id ? { ...item, status: 'queued' } : item))
        );
      } else {
        setActionError(res.error || 'Failed to update document');
      }
    });
  };

  const handleRequestResend = (id: string) => {
    if (!resendNote.trim()) {
      setActionError('Please specify what is unclear or needs to be retaken.');
      return;
    }

    setActionError(null);
    startTransition(async () => {
      const res = await requestResendAction(id, resendNote);
      if (res.success) {
        setActiveItems((prev) =>
          prev.map((item) =>
            item.id === id ? { ...item, status: 'needs_review', owner_note: resendNote } : item
          )
        );
        setResendingId(null);
        setResendNote('');
      } else {
        setActionError(res.error || 'Failed to request resend');
      }
    });
  };

  const formatBytes = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  const getSourceBadge = (source: string) => {
    switch (source) {
      case 'cafe':
        return { label: 'Cyber Cafe Scan', badgeClass: 'bg-surface text-ink border-line' };
      case 'camera':
        return { label: 'Mobile Camera', badgeClass: 'bg-surface text-ink border-line' };
      case 'voice_note':
        return { label: 'Voice Note Attached', badgeClass: 'bg-surface text-ink border-line' };
      case 'upload':
      default:
        return { label: 'Portal Upload', badgeClass: 'bg-surface text-muted border-line' };
    }
  };

  return (
    <div className="space-y-6">
      {actionError && (
        <div
          role="alert"
          className="rounded-lg border border-line bg-surface p-4 text-sm text-ink"
        >
          {actionError}
        </div>
      )}

      {/* Summary Header Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-line bg-surface p-4">
          <p className="text-xs uppercase tracking-wider text-muted font-medium">Pending Triage</p>
          <p className="text-2xl font-bold text-ink mt-1">
            {activeItems.filter((i) => i.status === 'uploaded').length}
          </p>
        </div>
        <div className="rounded-xl border border-line bg-surface p-4">
          <p className="text-xs uppercase tracking-wider text-muted font-medium">Cafe & Camera Scans</p>
          <p className="text-2xl font-bold text-ink mt-1">
            {activeItems.filter((i) => i.source === 'cafe' || i.source === 'camera').length}
          </p>
        </div>
        <div className="rounded-xl border border-line bg-surface p-4">
          <p className="text-xs uppercase tracking-wider text-muted font-medium">With Voice Notes</p>
          <p className="text-2xl font-bold text-ink mt-1">
            {activeItems.filter((i) => Boolean(i.voice_note)).length}
          </p>
        </div>
      </div>

      {/* Empty State */}
      {activeItems.length === 0 ? (
        <div className="rounded-xl border border-line bg-surface p-12 text-center">
          <p className="text-base font-medium text-ink">Intake queue is clear</p>
          <p className="text-sm text-muted mt-1">
            All submitted paper bills, camera snapshots, and voice notes have been processed.
          </p>
        </div>
      ) : (
        /* Queue Items */
        <div className="space-y-4">
          {activeItems.map((item) => {
            const sourceBadge = getSourceBadge(item.source);

            return (
              <div
                key={item.id}
                className="rounded-xl border border-line bg-surface p-5 space-y-4"
              >
                {/* Header Row */}
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-ink text-base">
                        {item.client_name}
                      </span>
                      {item.client_gstin && (
                        <span className="text-xs font-mono text-muted">
                          {item.client_gstin}
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 mt-1">
                      <span className="text-xs text-muted">{item.original_name}</span>
                      <span className="text-xs text-muted">({formatBytes(item.size_bytes)})</span>
                      <span className="text-xs text-muted">
                        Uploaded {new Date(item.created_at).toLocaleDateString('en-IN', {
                          day: '2-digit',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <span
                      className={`inline-flex items-center rounded-md border px-2.5 py-0.5 text-xs font-medium ${sourceBadge.badgeClass}`}
                    >
                      {sourceBadge.label}
                    </span>
                    <span
                      className={`inline-flex items-center rounded-md border border-line px-2.5 py-0.5 text-xs font-medium ${
                        item.status === 'queued'
                          ? 'bg-surface text-ink'
                          : item.status === 'needs_review'
                          ? 'bg-surface text-ink font-semibold'
                          : 'bg-surface text-muted'
                      }`}
                    >
                      {item.status === 'queued'
                        ? 'Queued for OCR'
                        : item.status === 'needs_review'
                        ? 'Resend Requested'
                        : 'Awaiting Intake'}
                    </span>
                  </div>
                </div>

                {/* Owner Note if present */}
                {item.owner_note && (
                  <div className="rounded-lg border border-line bg-surface p-3 text-sm">
                    <p className="text-xs font-semibold text-muted uppercase tracking-wider mb-1">
                      Note to/from Client:
                    </p>
                    <p className="text-ink">{item.owner_note}</p>
                  </div>
                )}

                {/* Voice Note Player if attached */}
                {item.voice_note && (
                  <div className="pt-2">
                    <VoiceNotePlayer
                      audioUrl={`/api/voice/play?path=${encodeURIComponent(item.voice_note.storage_path)}`}
                      title="Attached Human Voice Note"
                      recordedAt={new Date(item.created_at).toLocaleDateString('en-IN')}
                      uploadedBy={item.client_name}
                      duration={item.voice_note.duration_seconds ?? undefined}
                      status={item.voice_note.transcript_status}
                      transcript={item.voice_note.transcript ?? undefined}
                      language={item.voice_note.language}
                    />
                  </div>
                )}

                {/* Action Controls */}
                <div className="border-t border-line pt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="text-xs text-muted">
                    Intake Associate Verification: Verify physical receipt legibility and confirm orientation.
                  </div>

                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      disabled={isPending || item.status === 'needs_review'}
                      onClick={() => setResendingId(resendingId === item.id ? null : item.id)}
                      className="min-h-[48px] px-4 py-2 text-sm font-medium rounded-lg border border-line bg-surface text-ink hover:bg-surface disabled:opacity-50"
                      aria-label={`Ask ${item.client_name} to resend document`}
                    >
                      Ask owner to resend
                    </button>

                    <button
                      type="button"
                      disabled={isPending || item.status === 'queued'}
                      onClick={() => handleLooksComplete(item.id)}
                      className="min-h-[48px] px-5 py-2 text-sm font-medium rounded-lg bg-ink text-surface hover:opacity-90 disabled:opacity-50"
                      aria-label={`Mark document ${item.original_name} as complete`}
                    >
                      {item.status === 'queued' ? 'Queued' : 'Looks complete'}
                    </button>
                  </div>
                </div>

                {/* Inline Resend Form */}
                {resendingId === item.id && (
                  <div className="rounded-lg border border-line bg-surface p-4 space-y-3">
                    <label
                      htmlFor={`resend-note-${item.id}`}
                      className="block text-xs font-semibold text-ink"
                    >
                      Reason for resend request (visible to shop owner in portal):
                    </label>
                    <textarea
                      id={`resend-note-${item.id}`}
                      rows={2}
                      value={resendNote}
                      onChange={(e) => setResendNote(e.target.value)}
                      placeholder="e.g. Photo is blurry / bottom total torn off / please take clear top-down photo"
                      className="w-full rounded-lg border border-line bg-surface p-2.5 text-sm text-ink placeholder:text-muted focus:outline-none"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setResendingId(null);
                          setResendNote('');
                        }}
                        className="min-h-[48px] px-4 py-2 text-xs font-medium rounded-lg border border-line bg-surface text-ink"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => handleRequestResend(item.id)}
                        className="min-h-[48px] px-4 py-2 text-xs font-medium rounded-lg bg-ink text-surface hover:opacity-90 disabled:opacity-50"
                      >
                        Send Request to Owner
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
