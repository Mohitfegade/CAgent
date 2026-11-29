'use client';

import { useState } from 'react';
import { addRuleParamVersion, addRateRuleVersion } from '@/lib/rules/admin-actions';
import type { RawRuleParamRow, RawRateRuleRow } from '@/lib/rules/lookup';

interface RulesManagerProps {
  initialParams: RawRuleParamRow[];
  initialRates: RawRateRuleRow[];
}

export function RulesManager({ initialParams, initialRates }: RulesManagerProps) {
  const [activeTab, setActiveTab] = useState<'params' | 'rates'>('params');
  const [showAddModal, setShowAddModal] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // Form states for Param
  const [paramKey, setParamKey] = useState('');
  const [paramValue, setParamValue] = useState('');
  const [paramFrom, setParamFrom] = useState('');
  const [paramTo, setParamTo] = useState('');
  const [paramSource, setParamSource] = useState('');
  const [paramCitation, setParamCitation] = useState('');
  const [paramDesc, setParamDesc] = useState('');

  // Form states for Rate
  const [rateHsn, setRateHsn] = useState('');
  const [ratePattern, setRatePattern] = useState('');
  const [ratePercent, setRatePercent] = useState('18');
  const [rateFrom, setRateFrom] = useState('');
  const [rateTo, setRateTo] = useState('');
  const [rateKey, setRateKey] = useState('');
  const [rateSource, setRateSource] = useState('');
  const [rateCitation, setRateCitation] = useState('');
  const [rateDesc, setRateDesc] = useState('');

  const handleCreateParam = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setErrorMessage(null);
    setSuccessMessage(null);

    const res = await addRuleParamVersion({
      key: paramKey,
      value: paramValue,
      effective_from: paramFrom,
      effective_to: paramTo || null,
      source_ref: paramSource,
      citation: paramCitation,
      description: paramDesc,
    });

    setIsSubmitting(false);
    if (!res.success) {
      setErrorMessage(res.error || 'Failed to add rule parameter version.');
    } else {
      setSuccessMessage('New statutory rule parameter version successfully registered.');
      setShowAddModal(false);
      setParamKey('');
      setParamValue('');
      setParamFrom('');
      setParamTo('');
      setParamSource('');
      setParamCitation('');
      setParamDesc('');
    }
  };

  const handleCreateRate = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setErrorMessage(null);
    setSuccessMessage(null);

    const res = await addRateRuleVersion({
      hsn_prefix: rateHsn,
      description_pattern: ratePattern || null,
      rate: Number(ratePercent),
      effective_from: rateFrom,
      effective_to: rateTo || null,
      rule_key: rateKey || null,
      source_ref: rateSource,
      citation: rateCitation,
      description: rateDesc,
    });

    setIsSubmitting(false);
    if (!res.success) {
      setErrorMessage(res.error || 'Failed to add rate rule version.');
    } else {
      setSuccessMessage('New GST rate rule version successfully registered.');
      setShowAddModal(false);
      setRateHsn('');
      setRatePattern('');
      setRateFrom('');
      setRateTo('');
      setRateKey('');
      setRateSource('');
      setRateCitation('');
      setRateDesc('');
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-ink">
            Statutory Rules & Tariffs Registry
          </h1>
          <p className="text-sm text-muted mt-1">
            Data-driven statutory rules with immutable effective-date versioning. Changes never overwrite historical periods.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setErrorMessage(null);
            setShowAddModal(true);
          }}
          className="inline-flex items-center justify-center min-h-[48px] px-5 py-2.5 rounded-lg bg-accent text-on-accent hover:bg-accent-hover text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          Add Effective-Dated Version
        </button>
      </div>

      {successMessage && (
        <div className="p-4 rounded-lg bg-surface border border-line text-ink text-sm font-medium">
          {successMessage}
        </div>
      )}

      {/* Tabs */}
      <div className="flex border-b border-line gap-4">
        <button
          type="button"
          onClick={() => setActiveTab('params')}
          className={`min-h-[48px] px-4 py-2 text-sm font-semibold border-b-2 transition-colors ${
            activeTab === 'params'
              ? 'border-accent text-ink'
              : 'border-transparent text-muted hover:text-ink'
          }`}
        >
          Statutory Parameters ({initialParams.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('rates')}
          className={`min-h-[48px] px-4 py-2 text-sm font-semibold border-b-2 transition-colors ${
            activeTab === 'rates'
              ? 'border-accent text-ink'
              : 'border-transparent text-muted hover:text-ink'
          }`}
        >
          GST Tariff Rates ({initialRates.length})
        </button>
      </div>

      {/* Tab 1: Params */}
      {activeTab === 'params' && (
        <div className="space-y-4">
          <div className="overflow-x-auto rounded-lg border border-line bg-surface">
            <table className="w-full text-left text-sm text-ink">
              <thead className="bg-surface-subtle border-b border-line text-xs uppercase font-semibold text-muted">
                <tr>
                  <th className="p-4">Key</th>
                  <th className="p-4">Effective Value</th>
                  <th className="p-4">Validity Range</th>
                  <th className="p-4">Statutory Citation</th>
                  <th className="p-4">CA Verification Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {initialParams.map((p, idx) => (
                  <tr key={`${p.key}-${p.effective_from}-${idx}`} className="hover:bg-surface-subtle/50">
                    <td className="p-4 font-mono font-medium">{p.key}</td>
                    <td className="p-4 font-mono text-xs max-w-xs truncate">
                      {typeof p.value === 'object' ? JSON.stringify(p.value) : String(p.value)}
                    </td>
                    <td className="p-4 text-xs font-mono">
                      {p.effective_from} to {p.effective_to || 'Current'}
                    </td>
                    <td className="p-4 text-xs">
                      <span className="font-semibold block">{p.citation || p.source_ref}</span>
                      <span className="text-muted block mt-0.5">{p.description}</span>
                    </td>
                    <td className="p-4">
                      {p.verified_by_ca ? (
                        <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold border-2 border-solid border-ink bg-surface">
                          Verified by Empanelled CA
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium border border-dashed border-ink bg-surface-subtle text-muted">
                          Unverified — Pending CA Review
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 2: Rates */}
      {activeTab === 'rates' && (
        <div className="space-y-4">
          <div className="overflow-x-auto rounded-lg border border-line bg-surface">
            <table className="w-full text-left text-sm text-ink">
              <thead className="bg-surface-subtle border-b border-line text-xs uppercase font-semibold text-muted">
                <tr>
                  <th className="p-4">HSN</th>
                  <th className="p-4">Description Match Pattern</th>
                  <th className="p-4">Rate</th>
                  <th className="p-4">Validity Range</th>
                  <th className="p-4">Citation & Notes</th>
                  <th className="p-4">CA Verification Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {initialRates.map((r, idx) => (
                  <tr key={`${r.hsn_prefix}-${r.effective_from}-${idx}`} className="hover:bg-surface-subtle/50">
                    <td className="p-4 font-mono font-bold">{r.hsn_prefix}</td>
                    <td className="p-4 font-mono text-xs max-w-xs truncate">
                      {r.description_pattern || '— All in Chapter —'}
                    </td>
                    <td className="p-4 font-bold text-base">{r.rate}%</td>
                    <td className="p-4 text-xs font-mono">
                      {r.effective_from} to {r.effective_to || 'Current'}
                    </td>
                    <td className="p-4 text-xs">
                      <span className="font-semibold block">{r.citation || r.source_ref}</span>
                      <span className="text-muted block mt-0.5">{r.description || r.notes}</span>
                    </td>
                    <td className="p-4">
                      {r.verified_by_ca ? (
                        <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold border-2 border-solid border-ink bg-surface">
                          Verified by Empanelled CA
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium border border-dashed border-ink bg-surface-subtle text-muted">
                          Unverified — Pending CA Review
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add Version Modal */}
      {showAddModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-rule-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink/40 backdrop-blur-xs"
        >
          <div className="w-full max-w-xl bg-background rounded-xl border border-line shadow-xl p-6 sm:p-7 space-y-6 max-h-[90vh] overflow-y-auto">
            <div className="space-y-1">
              <h2 id="add-rule-title" className="text-xl font-bold text-ink">
                Add Effective-Dated Version
              </h2>
              <p className="text-xs text-muted">
                Statutory integrity rule: Never overwrites existing versions. Creates a new active interval.
              </p>
            </div>

            {errorMessage && (
              <div className="p-3 bg-surface border border-line text-ink text-sm rounded-lg">
                {errorMessage}
              </div>
            )}

            {activeTab === 'params' ? (
              <form onSubmit={handleCreateParam} className="space-y-4">
                <div>
                  <label htmlFor="param-key" className="block text-xs font-semibold text-ink uppercase mb-1">
                    Parameter Key (snake_case)
                  </label>
                  <input
                    id="param-key"
                    type="text"
                    required
                    value={paramKey}
                    onChange={(e) => setParamKey(e.target.value)}
                    placeholder="e.g. ims_deemed_acceptance_day"
                    className="w-full min-h-[48px] px-3.5 py-2.5 text-sm bg-surface border border-line rounded-lg text-ink focus:outline-none focus:ring-2 focus:ring-accent"
                  />
                </div>

                <div>
                  <label htmlFor="param-val" className="block text-xs font-semibold text-ink uppercase mb-1">
                    Value (JSON or Number)
                  </label>
                  <input
                    id="param-val"
                    type="text"
                    required
                    value={paramValue}
                    onChange={(e) => setParamValue(e.target.value)}
                    placeholder='e.g. 14 or {"without_agreement": 15}'
                    className="w-full min-h-[48px] px-3.5 py-2.5 text-sm font-mono bg-surface border border-line rounded-lg text-ink focus:outline-none focus:ring-2 focus:ring-accent"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="param-from" className="block text-xs font-semibold text-ink uppercase mb-1">
                      Effective From (YYYY-MM-DD)
                    </label>
                    <input
                      id="param-from"
                      type="date"
                      required
                      value={paramFrom}
                      onChange={(e) => setParamFrom(e.target.value)}
                      className="w-full min-h-[48px] px-3.5 py-2.5 text-sm bg-surface border border-line rounded-lg text-ink focus:outline-none focus:ring-2 focus:ring-accent"
                    />
                  </div>
                  <div>
                    <label htmlFor="param-to" className="block text-xs font-semibold text-ink uppercase mb-1">
                      Effective To (Optional)
                    </label>
                    <input
                      id="param-to"
                      type="date"
                      value={paramTo}
                      onChange={(e) => setParamTo(e.target.value)}
                      className="w-full min-h-[48px] px-3.5 py-2.5 text-sm bg-surface border border-line rounded-lg text-ink focus:outline-none focus:ring-2 focus:ring-accent"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="param-cite" className="block text-xs font-semibold text-ink uppercase mb-1">
                    Statutory Citation
                  </label>
                  <input
                    id="param-cite"
                    type="text"
                    required
                    value={paramCitation}
                    onChange={(e) => setParamCitation(e.target.value)}
                    placeholder="e.g. CGST Rule 60(7)"
                    className="w-full min-h-[48px] px-3.5 py-2.5 text-sm bg-surface border border-line rounded-lg text-ink focus:outline-none focus:ring-2 focus:ring-accent"
                  />
                </div>

                <div>
                  <label htmlFor="param-source" className="block text-xs font-semibold text-ink uppercase mb-1">
                    Source Reference (from RULES_TO_VERIFY.md)
                  </label>
                  <input
                    id="param-source"
                    type="text"
                    required
                    value={paramSource}
                    onChange={(e) => setParamSource(e.target.value)}
                    placeholder="e.g. RULE-10: GSTN IMS Advisory (Oct 2024)"
                    className="w-full min-h-[48px] px-3.5 py-2.5 text-sm bg-surface border border-line rounded-lg text-ink focus:outline-none focus:ring-2 focus:ring-accent"
                  />
                </div>

                <div>
                  <label htmlFor="param-desc" className="block text-xs font-semibold text-ink uppercase mb-1">
                    Description / Explanation
                  </label>
                  <textarea
                    id="param-desc"
                    required
                    rows={2}
                    value={paramDesc}
                    onChange={(e) => setParamDesc(e.target.value)}
                    placeholder="Plain-English explanation of rule trigger and purpose..."
                    className="w-full min-h-[72px] p-3 text-sm bg-surface border border-line rounded-lg text-ink focus:outline-none focus:ring-2 focus:ring-accent"
                  />
                </div>

                <div className="flex justify-end gap-3 pt-3">
                  <button
                    type="button"
                    onClick={() => setShowAddModal(false)}
                    disabled={isSubmitting}
                    className="min-h-[48px] px-5 rounded-lg border border-line text-sm font-semibold hover:bg-surface-subtle"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="min-h-[48px] px-5 rounded-lg bg-accent text-on-accent hover:bg-accent-hover text-sm font-semibold"
                  >
                    {isSubmitting ? 'Registering...' : 'Register Version'}
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={handleCreateRate} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="rate-hsn" className="block text-xs font-semibold text-ink uppercase mb-1">
                      HSN Prefix (2-8 digits)
                    </label>
                    <input
                      id="rate-hsn"
                      type="text"
                      required
                      value={rateHsn}
                      onChange={(e) => setRateHsn(e.target.value)}
                      placeholder="e.g. 4820"
                      className="w-full min-h-[48px] px-3.5 py-2.5 text-sm bg-surface border border-line rounded-lg text-ink focus:outline-none focus:ring-2 focus:ring-accent"
                    />
                  </div>
                  <div>
                    <label htmlFor="rate-percent" className="block text-xs font-semibold text-ink uppercase mb-1">
                      GST Rate %
                    </label>
                    <input
                      id="rate-percent"
                      type="number"
                      step="0.01"
                      required
                      value={ratePercent}
                      onChange={(e) => setRatePercent(e.target.value)}
                      placeholder="e.g. 0 or 18"
                      className="w-full min-h-[48px] px-3.5 py-2.5 text-sm bg-surface border border-line rounded-lg text-ink focus:outline-none focus:ring-2 focus:ring-accent"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="rate-pattern" className="block text-xs font-semibold text-ink uppercase mb-1">
                    Description Regex Pattern (Optional)
                  </label>
                  <input
                    id="rate-pattern"
                    type="text"
                    value={ratePattern}
                    onChange={(e) => setRatePattern(e.target.value)}
                    placeholder="e.g. (exercise\s*book|notebook)"
                    className="w-full min-h-[48px] px-3.5 py-2.5 text-sm font-mono bg-surface border border-line rounded-lg text-ink focus:outline-none focus:ring-2 focus:ring-accent"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="rate-from" className="block text-xs font-semibold text-ink uppercase mb-1">
                      Effective From (YYYY-MM-DD)
                    </label>
                    <input
                      id="rate-from"
                      type="date"
                      required
                      value={rateFrom}
                      onChange={(e) => setRateFrom(e.target.value)}
                      className="w-full min-h-[48px] px-3.5 py-2.5 text-sm bg-surface border border-line rounded-lg text-ink focus:outline-none focus:ring-2 focus:ring-accent"
                    />
                  </div>
                  <div>
                    <label htmlFor="rate-to" className="block text-xs font-semibold text-ink uppercase mb-1">
                      Effective To (Optional)
                    </label>
                    <input
                      id="rate-to"
                      type="date"
                      value={rateTo}
                      onChange={(e) => setRateTo(e.target.value)}
                      className="w-full min-h-[48px] px-3.5 py-2.5 text-sm bg-surface border border-line rounded-lg text-ink focus:outline-none focus:ring-2 focus:ring-accent"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="rate-cite" className="block text-xs font-semibold text-ink uppercase mb-1">
                    Statutory Citation
                  </label>
                  <input
                    id="rate-cite"
                    type="text"
                    required
                    value={rateCitation}
                    onChange={(e) => setRateCitation(e.target.value)}
                    placeholder="e.g. Notification 01/2017-CT (Rate) Schedule II"
                    className="w-full min-h-[48px] px-3.5 py-2.5 text-sm bg-surface border border-line rounded-lg text-ink focus:outline-none focus:ring-2 focus:ring-accent"
                  />
                </div>

                <div>
                  <label htmlFor="rate-source" className="block text-xs font-semibold text-ink uppercase mb-1">
                    Source Reference (from RULES_TO_VERIFY.md)
                  </label>
                  <input
                    id="rate-source"
                    type="text"
                    required
                    value={rateSource}
                    onChange={(e) => setRateSource(e.target.value)}
                    placeholder="e.g. RULE-04: Stationery & Paper products"
                    className="w-full min-h-[48px] px-3.5 py-2.5 text-sm bg-surface border border-line rounded-lg text-ink focus:outline-none focus:ring-2 focus:ring-accent"
                  />
                </div>

                <div>
                  <label htmlFor="rate-desc" className="block text-xs font-semibold text-ink uppercase mb-1">
                    Description / Explanation
                  </label>
                  <textarea
                    id="rate-desc"
                    required
                    rows={2}
                    value={rateDesc}
                    onChange={(e) => setRateDesc(e.target.value)}
                    placeholder="Plain-English explanation of rate classification..."
                    className="w-full min-h-[72px] p-3 text-sm bg-surface border border-line rounded-lg text-ink focus:outline-none focus:ring-2 focus:ring-accent"
                  />
                </div>

                <div className="flex justify-end gap-3 pt-3">
                  <button
                    type="button"
                    onClick={() => setShowAddModal(false)}
                    disabled={isSubmitting}
                    className="min-h-[48px] px-5 rounded-lg border border-line text-sm font-semibold hover:bg-surface-subtle"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="min-h-[48px] px-5 rounded-lg bg-accent text-on-accent hover:bg-accent-hover text-sm font-semibold"
                  >
                    {isSubmitting ? 'Registering...' : 'Register Version'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
