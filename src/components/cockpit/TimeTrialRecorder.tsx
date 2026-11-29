'use client';

import React, { useState, useTransition } from 'react';
import { recordTimeTrialAction } from '@/lib/cockpit/trials-actions';
import {
  calculateTrialSavings,
  type TimeTrialActionResult,
} from '@/lib/cockpit/trials';

export interface ClientOption {
  id: string;
  name: string;
  gstin?: string;
}

export interface TimeTrialRecorderProps {
  clients?: ClientOption[];
  onTrialRecorded?: () => void;
}

export function TimeTrialRecorder({ clients = [], onTrialRecorded }: TimeTrialRecorderProps) {
  const [isPending, startTransition] = useTransition();
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});

  // Controlled values for live calculation
  const [batchLabel, setBatchLabel] = useState('');
  const [billsCount, setBillsCount] = useState('');
  const [manualMinutes, setManualMinutes] = useState('');
  const [platformMinutes, setPlatformMinutes] = useState('');
  const [clientId, setClientId] = useState('');
  const [notes, setNotes] = useState('');

  // Live savings computation
  const numManual = parseFloat(manualMinutes);
  const numPlatform = parseFloat(platformMinutes);
  const hasLiveInputs = !isNaN(numManual) && !isNaN(numPlatform) && numManual >= 0 && numPlatform >= 0;
  const liveSavingsPercent = hasLiveInputs ? calculateTrialSavings(numManual, numPlatform) : null;
  const liveMinutesSaved = hasLiveInputs ? Math.round((numManual - numPlatform) * 10) / 10 : null;

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);
    setFieldErrors({});

    const formData = new FormData();
    formData.append('batchLabel', batchLabel.trim());
    formData.append('billsCount', billsCount);
    formData.append('manualMinutes', manualMinutes);
    formData.append('platformMinutes', platformMinutes);
    if (clientId) {
      formData.append('clientId', clientId);
    }
    if (notes.trim()) {
      formData.append('notes', notes.trim());
    }

    startTransition(async () => {
      try {
        const result: TimeTrialActionResult = await recordTimeTrialAction(formData);

        if (!result.success) {
          setErrorMessage(result.error || 'Failed to record time trial.');
          if (result.fieldErrors) {
            setFieldErrors(result.fieldErrors);
          }
          return;
        }

        // Reset form on success
        setBatchLabel('');
        setBillsCount('');
        setManualMinutes('');
        setPlatformMinutes('');
        setClientId('');
        setNotes('');
        setSuccessMessage('Time trial recorded successfully! Practice benchmark updated.');

        if (onTrialRecorded) {
          onTrialRecorded();
        }
      } catch (err) {
        setErrorMessage(
          err instanceof Error ? err.message : 'An unexpected error occurred while saving the trial.'
        );
      }
    });
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-5" noValidate>
      {/* Alert Banners */}
      {errorMessage && (
        <div
          role="alert"
          className="rounded-lg border border-line bg-surface p-4 text-sm text-ink space-y-1"
        >
          <div className="font-semibold text-ink">Action could not be completed</div>
          <p className="text-muted">{errorMessage}</p>
        </div>
      )}

      {successMessage && (
        <div
          role="status"
          className="rounded-lg border border-line bg-surface p-4 text-sm text-ink space-y-1"
        >
          <div className="font-semibold text-ink">Batch Recorded</div>
          <p className="text-muted">{successMessage}</p>
        </div>
      )}

      {/* Batch Label */}
      <div className="space-y-1.5">
        <label htmlFor="batchLabel" className="block text-sm font-medium text-ink">
          Batch Label <span className="text-muted text-xs font-normal">(Required)</span>
        </label>
        <input
          type="text"
          id="batchLabel"
          name="batchLabel"
          value={batchLabel}
          onChange={(e) => setBatchLabel(e.target.value)}
          placeholder="e.g. April Purchase Bills Batch 1"
          required
          aria-required="true"
          aria-invalid={Boolean(fieldErrors.batchLabel)}
          aria-describedby={fieldErrors.batchLabel ? 'batchLabel-error' : undefined}
          className="block w-full min-h-[48px] rounded-lg border border-line bg-background px-4 py-3 text-sm text-ink placeholder:text-muted focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent"
        />
        {fieldErrors.batchLabel && (
          <p id="batchLabel-error" className="text-xs text-ink font-medium">
            {fieldErrors.batchLabel[0]}
          </p>
        )}
      </div>

      {/* Bills Count & Client */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <label htmlFor="billsCount" className="block text-sm font-medium text-ink">
            Bills Count <span className="text-muted text-xs font-normal">(Required)</span>
          </label>
          <input
            type="number"
            id="billsCount"
            name="billsCount"
            value={billsCount}
            onChange={(e) => setBillsCount(e.target.value)}
            placeholder="e.g. 50"
            min="1"
            step="1"
            required
            aria-required="true"
            aria-invalid={Boolean(fieldErrors.billsCount)}
            aria-describedby={fieldErrors.billsCount ? 'billsCount-error' : undefined}
            className="block w-full min-h-[48px] rounded-lg border border-line bg-background px-4 py-3 text-sm text-ink placeholder:text-muted focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent"
          />
          {fieldErrors.billsCount && (
            <p id="billsCount-error" className="text-xs text-ink font-medium">
              {fieldErrors.billsCount[0]}
            </p>
          )}
        </div>

        <div className="space-y-1.5">
          <label htmlFor="clientId" className="block text-sm font-medium text-ink">
            Client <span className="text-muted text-xs font-normal">(Optional)</span>
          </label>
          <select
            id="clientId"
            name="clientId"
            value={clientId}
            onChange={(e) => setClientId(e.target.value)}
            className="block w-full min-h-[48px] rounded-lg border border-line bg-background px-3 py-3 text-sm text-ink focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent"
          >
            <option value="">General practice (no specific client)</option>
            {clients.map((client) => (
              <option key={client.id} value={client.id}>
                {client.name} {client.gstin ? `(${client.gstin})` : ''}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Minutes: Manual vs Platform */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <label htmlFor="manualMinutes" className="block text-sm font-medium text-ink">
            Manual Review Time <span className="text-muted text-xs font-normal">(Minutes)</span>
          </label>
          <input
            type="number"
            id="manualMinutes"
            name="manualMinutes"
            value={manualMinutes}
            onChange={(e) => setManualMinutes(e.target.value)}
            placeholder="e.g. 60"
            min="0"
            step="any"
            required
            aria-required="true"
            aria-invalid={Boolean(fieldErrors.manualMinutes)}
            aria-describedby={fieldErrors.manualMinutes ? 'manualMinutes-error' : undefined}
            className="block w-full min-h-[48px] rounded-lg border border-line bg-background px-4 py-3 text-sm text-ink placeholder:text-muted focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent"
          />
          {fieldErrors.manualMinutes && (
            <p id="manualMinutes-error" className="text-xs text-ink font-medium">
              {fieldErrors.manualMinutes[0]}
            </p>
          )}
        </div>

        <div className="space-y-1.5">
          <label htmlFor="platformMinutes" className="block text-sm font-medium text-ink">
            Platform Review Time <span className="text-muted text-xs font-normal">(Minutes)</span>
          </label>
          <input
            type="number"
            id="platformMinutes"
            name="platformMinutes"
            value={platformMinutes}
            onChange={(e) => setPlatformMinutes(e.target.value)}
            placeholder="e.g. 15"
            min="0"
            step="any"
            required
            aria-required="true"
            aria-invalid={Boolean(fieldErrors.platformMinutes)}
            aria-describedby={fieldErrors.platformMinutes ? 'platformMinutes-error' : undefined}
            className="block w-full min-h-[48px] rounded-lg border border-line bg-background px-4 py-3 text-sm text-ink placeholder:text-muted focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent"
          />
          {fieldErrors.platformMinutes && (
            <p id="platformMinutes-error" className="text-xs text-ink font-medium">
              {fieldErrors.platformMinutes[0]}
            </p>
          )}
        </div>
      </div>

      {/* Live Benchmark Calculation Card */}
      {hasLiveInputs && (
        <div
          aria-live="polite"
          className="rounded-lg border border-line bg-background p-4 space-y-1 text-sm"
        >
          <span className="text-xs font-semibold uppercase tracking-wider text-muted">
            Batch Calculation Preview
          </span>
          {liveSavingsPercent !== null && liveSavingsPercent > 0 ? (
            <p className="font-medium text-ink">
              Estimated reduction: <span className="font-bold">{liveSavingsPercent}%</span> ({liveMinutesSaved} minutes saved for this batch)
            </p>
          ) : (
            <p className="text-muted">
              {numPlatform > numManual
                ? 'Platform time is higher than manual time for this entry.'
                : 'Enter manual and platform minutes to preview batch efficiency.'}
            </p>
          )}
        </div>
      )}

      {/* Optional Notes */}
      <div className="space-y-1.5">
        <label htmlFor="notes" className="block text-sm font-medium text-ink">
          Notes <span className="text-muted text-xs font-normal">(Optional context)</span>
        </label>
        <textarea
          id="notes"
          name="notes"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="e.g. Mixed handwritten bills with GSTR-2B reconciliation"
          rows={2}
          maxLength={1000}
          className="block w-full rounded-lg border border-line bg-background px-4 py-3 text-sm text-ink placeholder:text-muted focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent resize-y"
        />
      </div>

      {/* Submit Button */}
      <button
        type="submit"
        disabled={isPending}
        className="w-full inline-flex items-center justify-center min-h-[48px] px-6 py-3 rounded-lg bg-accent text-on-accent text-sm font-semibold hover:bg-accent-hover transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 disabled:opacity-50 disabled:pointer-events-none"
      >
        {isPending ? 'Recording Trial...' : 'Record Time Trial'}
      </button>
    </form>
  );
}
