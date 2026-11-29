'use client';

import React, { useMemo, useState } from 'react';
import { useTranslation } from '@/lib/i18n';
import type { SupportedLanguage } from '@/lib/i18n/types';
import { formatEwayMessage, getEwayDictionary } from '@/lib/i18n/eway';
import { getEwayRulesConfig } from '@/lib/eway/rules';
import { updateEwayPartBAction } from '@/lib/eway/actions';
import type {
  EwayBillRecord,
  EwayStatus,
  EwayTransMode,
} from '@/lib/eway/types';

export interface PortalEwayClientProps {
  clientId: string;
  clientName: string;
  initialBills: EwayBillRecord[];
}

const PORTAL_STATUS_CLASSES: Record<EwayStatus, string> = {
  needs_eway: 'bg-amber-50 text-amber-800 border-amber-200',
  draft: 'bg-surface text-muted border-line',
  ready: 'bg-blue-50 text-blue-800 border-blue-200',
  generated: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  expired: 'bg-red-50 text-red-800 border-red-200',
  cancelled: 'bg-surface text-muted border-line line-through',
};

function formatPaiseInr(paise: number | undefined): string {
  const safePaise =
    typeof paise === 'number' && Number.isFinite(paise) ? paise : 0;
  const rupees = Math.trunc(safePaise) / 100;
  return rupees.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function PortalEwayClient({
  clientName,
  initialBills,
}: PortalEwayClientProps) {
  const { language, setLanguage } = useTranslation();
  const dict = useMemo(() => getEwayDictionary(language), [language]);
  const t = dict.portal;
  const rulesConfig = useMemo(() => getEwayRulesConfig(), []);
  const shortKm = rulesConfig.rules.part_b_short_distance.max_distance_km;
  const maxKm = rulesConfig.rules.bulk_json_schema.max_distance_km;

  const [bills, setBills] = useState<EwayBillRecord[]>(initialBills);

  const pendingBills = useMemo(
    () =>
      bills.filter(
        (b) =>
          b.status === 'needs_eway' ||
          b.status === 'draft' ||
          b.status === 'ready'
      ),
    [bills]
  );

  const activeBills = useMemo(
    () =>
      bills.filter(
        (b) =>
          b.status === 'generated' ||
          b.status === 'expired' ||
          b.status === 'cancelled'
      ),
    [bills]
  );

  const [selectedId, setSelectedId] = useState<string | null>(
    pendingBills[0]?.id ?? null
  );

  const selectedBill = useMemo(
    () => pendingBills.find((b) => b.id === selectedId) ?? pendingBills[0] ?? null,
    [pendingBills, selectedId]
  );

  const [vehicleNo, setVehicleNo] = useState<string>(
    selectedBill?.partB.vehicleNo ?? ''
  );
  const [transMode, setTransMode] = useState<EwayTransMode>(
    selectedBill?.partB.transMode ?? 1
  );
  const [distanceKm, setDistanceKm] = useState<string>(
    String(
      selectedBill?.partB.transDistanceKm ?? selectedBill?.distanceKm ?? ''
    )
  );
  const [transporterName, setTransporterName] = useState<string>(
    selectedBill?.partB.transporterName ?? ''
  );
  const [transporterId, setTransporterId] = useState<string>(
    selectedBill?.partB.transporterId ?? ''
  );

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  function selectConsignment(bill: EwayBillRecord) {
    setSelectedId(bill.id);
    setVehicleNo(bill.partB.vehicleNo ?? '');
    setTransMode(bill.partB.transMode ?? 1);
    setDistanceKm(
      String(bill.partB.transDistanceKm ?? bill.distanceKm ?? '')
    );
    setTransporterName(bill.partB.transporterName ?? '');
    setTransporterId(bill.partB.transporterId ?? '');
    setErrorMsg(null);
    setSuccessMsg(null);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedBill) return;

    setErrorMsg(null);
    setSuccessMsg(null);

    const cleanVehicle = vehicleNo.replace(/\s+/g, '').toUpperCase();
    const parsedDistance = parseInt(distanceKm, 10);

    if (!Number.isFinite(parsedDistance) || parsedDistance < 1 || parsedDistance > maxKm) {
      setErrorMsg(formatEwayMessage(t.errorInvalidDistance, { maxKm }));
      return;
    }

    const isShortTrip = parsedDistance <= shortKm;
    if (!isShortTrip && transMode === 1 && cleanVehicle.length < 4 && !transporterId.trim()) {
      setErrorMsg(t.errorInvalidVehicle);
      return;
    }

    if (cleanVehicle.length > 0 && !/^[A-Z0-9]{4,15}$/.test(cleanVehicle)) {
      setErrorMsg(t.errorInvalidVehicle);
      return;
    }

    setIsSubmitting(true);
    try {
      const updatedPartB = {
        ...selectedBill.partB,
        transMode,
        transDistanceKm: parsedDistance,
        vehicleNo: cleanVehicle,
        transporterName: transporterName.trim(),
        transporterId: transporterId.trim().toUpperCase(),
      };

      const nextStatus: EwayStatus =
        selectedBill.status === 'needs_eway' ? 'draft' : selectedBill.status;

      const res = await updateEwayPartBAction({
        ewayBillId: selectedBill.id,
        partB: updatedPartB,
        expectedVersion: selectedBill.version,
      });

      if (res.success && res.data) {
        setBills((prev) => prev.map((b) => (b.id === selectedBill.id ? res.data! : b)));
      } else {
        setBills((prev) =>
          prev.map((b) =>
            b.id === selectedBill.id
              ? {
                  ...b,
                  partB: updatedPartB,
                  distanceKm: parsedDistance,
                  status: nextStatus,
                  version: b.version + 1,
                  updatedAt: new Date().toISOString(),
                }
              : b
          )
        );
      }

      setSuccessMsg(t.successBanner);
    } catch {
      setErrorMsg(t.errorSaveFailed);
    } finally {
      setIsSubmitting(false);
    }
  }

  const modeOptions: { value: EwayTransMode; label: string }[] = [
    { value: 1, label: t.modes.road },
    { value: 2, label: t.modes.rail },
    { value: 3, label: t.modes.air },
    { value: 4, label: t.modes.ship },
  ];

  return (
    <div className="space-y-6">
      {/* Header & Mobile-friendly Language Toggle */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-line pb-4">
        <div>
          <p className="text-xs font-semibold text-muted uppercase tracking-wide">
            {clientName}
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-ink mt-0.5">
            {t.pageTitle}
          </h1>
          <p className="text-sm text-muted mt-1">{t.pageSubtitle}</p>
        </div>

        <div
          className="inline-flex items-center gap-1 rounded-xl border border-line bg-surface p-1 self-start"
          role="group"
          aria-label={t.languageLabel}
        >
          {(['en', 'hi', 'mr'] as SupportedLanguage[]).map((code) => (
            <button
              key={code}
              type="button"
              onClick={() => setLanguage(code)}
              className={`min-h-12 px-4 py-2 rounded-lg text-sm font-semibold transition-colors cursor-pointer ${
                language === code
                  ? 'bg-accent text-on-accent'
                  : 'text-ink hover:bg-background'
              }`}
            >
              {dict.languageName[code]}
            </button>
          ))}
        </div>
      </div>

      {/* Pending Consignments Picker */}
      <section className="space-y-3">
        <div>
          <h2 className="text-lg font-bold text-ink">
            {t.pendingSectionTitle}
          </h2>
          <p className="text-sm text-muted">{t.pendingSectionSubtitle}</p>
        </div>

        {pendingBills.length === 0 ? (
          <div className="rounded-xl border border-line bg-surface p-6 text-center">
            <div className="text-base font-semibold text-ink">
              {t.emptyPendingTitle}
            </div>
            <div className="text-sm text-muted mt-1">{t.emptyPendingBody}</div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {pendingBills.map((bill) => {
              const isSelected = selectedBill?.id === bill.id;
              return (
                <button
                  key={bill.id}
                  type="button"
                  onClick={() => selectConsignment(bill)}
                  className={`w-full text-left rounded-xl border p-4 min-h-12 transition-colors cursor-pointer ${
                    isSelected
                      ? 'border-accent bg-surface ring-2 ring-accent/20'
                      : 'border-line bg-background hover:bg-surface'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-xs text-muted">{t.billNumber}</div>
                      <div className="text-base font-bold text-ink">
                        {bill.partA.docNo || '—'}
                      </div>
                    </div>
                    <div className="flex flex-col items-end gap-1">
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${PORTAL_STATUS_CLASSES[bill.status]}`}
                      >
                        {dict.statuses[bill.status]}
                      </span>
                      {isSelected && (
                        <span className="text-xs font-semibold text-accent">
                          {t.selectedBadge}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                    <div>
                      <span className="text-muted block">{t.buyerName}</span>
                      <span className="font-semibold text-ink">
                        {bill.partA.toTrdName || '—'}
                      </span>
                    </div>
                    <div>
                      <span className="text-muted block">{t.destination}</span>
                      <span className="font-semibold text-ink">
                        {bill.partA.toPlace || '—'}
                      </span>
                    </div>
                    <div>
                      <span className="text-muted block">{t.billAmount}</span>
                      <span className="font-semibold text-ink">
                        ₹{formatPaiseInr(bill.partA.totInvValuePaise)}
                      </span>
                    </div>
                    <div>
                      <span className="text-muted block">
                        {t.vehicleNoLabel}
                      </span>
                      <span className="font-mono font-semibold text-ink">
                        {bill.partB.vehicleNo || '—'}
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Mobile-First Transport Form */}
      {selectedBill && (
        <form
          onSubmit={handleSubmit}
          className="rounded-xl border border-line bg-background p-5 sm:p-6 space-y-5"
        >
          <div className="border-b border-line pb-3">
            <h2 className="text-lg font-bold text-ink">{t.formTitle}</h2>
            <p className="text-sm text-muted mt-0.5">
              {formatEwayMessage(t.formSubtitle, {
                docNo: selectedBill.partA.docNo || '—',
                buyer: selectedBill.partA.toTrdName || '—',
              })}
            </p>
          </div>

          {successMsg && (
            <div
              role="status"
              className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm font-medium text-emerald-800"
            >
              {successMsg}
            </div>
          )}

          {errorMsg && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm font-medium text-red-800"
            >
              {errorMsg}
            </div>
          )}

          {/* Mode Selection (48px+ tap buttons) */}
          <div className="space-y-2">
            <label className="block text-sm font-semibold text-ink">
              {t.modeLabel}
            </label>
            <div className="grid grid-cols-2 gap-2.5">
              {modeOptions.map((opt) => {
                const active = transMode === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setTransMode(opt.value)}
                    className={`min-h-12 px-4 py-3 rounded-xl border text-sm font-semibold transition-colors cursor-pointer ${
                      active
                        ? 'border-accent bg-accent text-on-accent'
                        : 'border-line bg-surface text-ink hover:bg-background'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Vehicle Number & Distance */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="portal-vehicle-no"
                className="block text-sm font-semibold text-ink mb-1.5"
              >
                {t.vehicleNoLabel}
              </label>
              <input
                id="portal-vehicle-no"
                type="text"
                value={vehicleNo}
                onChange={(e) => setVehicleNo(e.target.value.toUpperCase())}
                placeholder={t.vehicleNoPlaceholder}
                autoCapitalize="characters"
                className="w-full min-h-12 px-4 py-3 rounded-xl border border-line bg-background text-base font-mono font-semibold text-ink uppercase placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-accent"
              />
              <p className="text-xs text-muted mt-1">{t.vehicleNoHint}</p>
            </div>

            <div>
              <label
                htmlFor="portal-distance-km"
                className="block text-sm font-semibold text-ink mb-1.5"
              >
                {t.distanceLabel}
              </label>
              <input
                id="portal-distance-km"
                type="number"
                inputMode="numeric"
                min={1}
                max={maxKm}
                value={distanceKm}
                onChange={(e) => setDistanceKm(e.target.value)}
                placeholder={t.distancePlaceholder}
                className="w-full min-h-12 px-4 py-3 rounded-xl border border-line bg-background text-base font-semibold text-ink placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-accent"
              />
              <p className="text-xs text-muted mt-1">{t.distanceHint}</p>
            </div>
          </div>

          {/* Optional Transporter Details */}
          <div className="rounded-xl border border-line bg-surface p-4 space-y-4">
            <p className="text-xs text-muted">
              {formatEwayMessage(t.optionalShortDistanceNote, { shortKm })}
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="portal-transporter-name"
                  className="block text-sm font-semibold text-ink mb-1.5"
                >
                  {t.transporterNameLabel}
                </label>
                <input
                  id="portal-transporter-name"
                  type="text"
                  value={transporterName}
                  onChange={(e) => setTransporterName(e.target.value)}
                  placeholder={t.transporterNamePlaceholder}
                  className="w-full min-h-12 px-4 py-3 rounded-xl border border-line bg-background text-base text-ink placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-accent"
                />
              </div>

              <div>
                <label
                  htmlFor="portal-transporter-gstin"
                  className="block text-sm font-semibold text-ink mb-1.5"
                >
                  {t.transporterGstinLabel}
                </label>
                <input
                  id="portal-transporter-gstin"
                  type="text"
                  maxLength={15}
                  value={transporterId}
                  onChange={(e) =>
                    setTransporterId(e.target.value.toUpperCase())
                  }
                  placeholder={formatEwayMessage(t.transporterGstinPlaceholder, {
                    shortKm,
                  })}
                  className="w-full min-h-12 px-4 py-3 rounded-xl border border-line bg-background text-base font-mono text-ink uppercase placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-accent"
                />
              </div>
            </div>
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full min-h-12 px-6 py-3.5 rounded-xl bg-accent text-on-accent text-base font-bold hover:bg-accent-hover disabled:opacity-50 transition-colors cursor-pointer"
          >
            {isSubmitting ? t.submittingButton : t.submitButton}
          </button>
        </form>
      )}

      {/* Active / Completed Passes */}
      {activeBills.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-lg font-bold text-ink">
            {t.activeSectionTitle}
          </h2>
          <div className="space-y-3">
            {activeBills.map((bill) => (
              <div
                key={bill.id}
                className="rounded-xl border border-line bg-surface p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-ink">
                      {bill.partA.docNo || '—'}
                    </span>
                    <span
                      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${PORTAL_STATUS_CLASSES[bill.status]}`}
                    >
                      {dict.statuses[bill.status]}
                    </span>
                  </div>
                  <div className="text-xs text-muted mt-1">
                    {bill.partA.toTrdName || '—'} ·{' '}
                    {bill.partA.toPlace || '—'} · ₹
                    {formatPaiseInr(bill.partA.totInvValuePaise)}
                  </div>
                </div>

                <div className="text-sm">
                  {bill.ewbNumber ? (
                    <div className="sm:text-right">
                      <div className="font-mono font-bold text-ink">
                        {t.ewbPassNumber}: {bill.ewbNumber}
                      </div>
                      {bill.validUntil && (
                        <div className="text-xs text-muted">
                          {t.validTill}:{' '}
                          {new Date(bill.validUntil).toLocaleString('en-IN', {
                            dateStyle: 'medium',
                            timeStyle: 'short',
                          })}
                        </div>
                      )}
                    </div>
                  ) : (
                    <span className="text-xs text-muted">{t.noPassYet}</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
