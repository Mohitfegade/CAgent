import React from 'react';
import type { CaseEventTraceItem, CaseState, DraftActionStatus } from '@/lib/cases/types';

export interface AgentTraceProps {
  events: CaseEventTraceItem[];
  currentState: CaseState;
  nextActionAt?: string | null;
  latestDraftStatus?: DraftActionStatus | null;
}

function formatActionTitle(action: string): string {
  switch (action) {
    case 'case_opened_from_run':
      return 'Case Opened from Reconciliation';
    case 'draft_generated':
      return 'Deterministic Draft Generated';
    case 'draft_approved':
      return 'Draft Approved by Accountant';
    case 'draft_marked_sent':
      return 'Reminder Marked as Sent';
    case 'note_added':
      return 'Staff Note Added';
    case 'case_closed':
      return 'Case Resolved';
    case 'case_abandoned':
      return 'Case Abandoned';
    default:
      return action.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
  }
}

function formatDateTime(isoString: string): string {
  try {
    const d = new Date(isoString);
    return d.toLocaleString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return isoString;
  }
}

export function AgentTrace({
  events,
  currentState,
  nextActionAt,
  latestDraftStatus,
}: AgentTraceProps) {
  return (
    <div className="rounded-xl border border-line bg-surface p-4 sm:p-5 shadow-xs space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
        <div className="flex items-center gap-2">
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-surface-subtle text-xs font-semibold text-ink border border-line">
            ⚡
          </span>
          <h3 className="text-sm font-semibold text-ink">Agent Execution & Audit Trace</h3>
        </div>
        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-surface-subtle text-muted border border-line">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
          Append-only ledger
        </span>
      </div>

      {/* Current Pause / Waiting Banner */}
      <div className="rounded-lg border border-line bg-surface-subtle p-3 text-xs">
        {currentState === 'open' && latestDraftStatus === 'draft_requires_approval' && (
          <div className="flex items-start gap-2 text-ink">
            <span className="font-semibold text-amber-700">PAUSED:</span>
            <span>
              Awaiting human review and cryptographic approval of the reminder draft before it can be shared.
            </span>
          </div>
        )}

        {currentState === 'open' && (!latestDraftStatus || latestDraftStatus === 'approved') && (
          <div className="flex items-start gap-2 text-ink">
            <span className="font-semibold text-sky-700">STATUS:</span>
            <span>
              Case open. Draft approved or awaiting staff action.
            </span>
          </div>
        )}

        {currentState === 'awaiting_supplier' && (
          <div className="flex items-start gap-2 text-ink">
            <span className="font-semibold text-sky-700">PAUSED:</span>
            <span>
              Awaiting supplier response. Follow-up action scheduled for{' '}
              <strong>{nextActionAt ? formatDateTime(nextActionAt) : '3 days'}</strong>.
            </span>
          </div>
        )}

        {currentState === 'resolved' && (
          <div className="flex items-start gap-2 text-ink">
            <span className="font-semibold text-emerald-700">COMPLETED:</span>
            <span>Case marked as resolved. All discrepancies reconciled.</span>
          </div>
        )}

        {currentState === 'abandoned' && (
          <div className="flex items-start gap-2 text-ink">
            <span className="font-semibold text-slate-700">TERMINATED:</span>
            <span>Case marked as abandoned. No further automated follow-ups scheduled.</span>
          </div>
        )}
      </div>

      {/* Events Timeline */}
      <div className="relative pl-6 space-y-6 before:absolute before:left-2 before:top-2 before:bottom-2 before:w-0.5 before:bg-line">
        {events.length === 0 ? (
          <p className="text-xs text-muted py-2">No trace events recorded yet.</p>
        ) : (
          events.map((ev) => {
            const isCode = ev.actorKind === 'code';
            const title = formatActionTitle(ev.action);
            const time = formatDateTime(ev.createdAt);
            const detail = ev.detail || {};

            return (
              <div key={ev.id} className="relative group">
                {/* Node icon dot */}
                <div
                  className={`absolute -left-6 top-0 flex h-4 w-4 items-center justify-center rounded-full border border-line ${
                    isCode ? 'bg-indigo-50 text-indigo-700' : 'bg-emerald-50 text-emerald-700'
                  }`}
                  aria-hidden="true"
                >
                  <span className="text-[9px] font-bold">{isCode ? 'C' : 'H'}</span>
                </div>

                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold text-ink">{title}</span>
                    <span
                      className={`inline-flex items-center px-1.5 py-0.2 rounded text-[10px] font-medium border ${
                        isCode
                          ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                          : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      }`}
                    >
                      {isCode ? 'Deterministic Code' : 'Human Action'}
                    </span>
                    <span className="text-[11px] text-muted ml-auto">{time}</span>
                  </div>

                  {/* Detail payload render */}
                  {Object.keys(detail).length > 0 && (
                    <div className="rounded bg-surface-subtle border border-line p-2 text-xs text-ink space-y-1">
                      {typeof detail.note === 'string' && (
                        <p className="italic text-ink">&ldquo;{detail.note}&rdquo;</p>
                      )}
                      {typeof detail.language === 'string' && (
                        <p className="text-muted">
                          Language: <span className="font-mono uppercase">{detail.language}</span>
                        </p>
                      )}
                      {typeof detail.payload_hash === 'string' && (
                        <p className="text-muted text-[11px] font-mono break-all">
                          SHA-256: {detail.payload_hash.slice(0, 16)}...
                        </p>
                      )}
                      {typeof detail.items_grouped === 'number' && (
                        <p className="text-muted">
                          Items grouped: <span className="font-semibold">{detail.items_grouped}</span>
                        </p>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
