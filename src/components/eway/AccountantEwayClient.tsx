'use client';

import React, { useMemo, useState } from 'react';
import {
  getEwayRulesConfig,
  resolveEwayThresholdPaise,
} from '@/lib/eway/rules';
import {
  updateEwayPartBAction,
  markEwayGeneratedAction,
  recordEwayExtensionAction,
  cancelEwayBillAction,
} from '@/lib/eway/actions';
import type {
  EwayBillRecord,
  EwayBulkBillJson,
  EwayBulkJsonPayload,
  EwayStatus,
  EwayTransMode,
  EwayValidationFlag,
  EwayVehicleType,
} from '@/lib/eway/types';
import {
  formatEwayMessage,
  getEwayDictionary,
  type EwayTranslations,
} from '@/lib/i18n/eway';
import type { SupportedLanguage } from '@/lib/i18n/types';

export type EwayQueueTab =
  | 'needs_eway'
  | 'draft_ready'
  | 'generated'
  | 'expired_cancelled';

export interface AccountantEwayClientProps {
  clientId: string;
  clientName: string;
  clientGstin: string;
  clientPhone?: string | null;
  initialBills: EwayBillRecord[];
  initialLang?: SupportedLanguage;
}

const STATUS_BADGE_CLASSES: Record<EwayStatus, string> = {
  needs_eway: 'bg-amber-50 text-amber-800 border-amber-200',
  draft: 'bg-surface text-muted border-line',
  ready: 'bg-blue-50 text-blue-800 border-blue-200',
  generated: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  expired: 'bg-red-50 text-red-800 border-red-200',
  cancelled: 'bg-surface text-muted border-line line-through',
};

function formatPaiseInr(paise: number | undefined): string {
  const safePaise = typeof paise === 'number' && Number.isFinite(paise) ? paise : 0;
  const rupees = Math.trunc(safePaise) / 100;
  return rupees.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function paiseToRupeesNumber(paise: number | undefined): number {
  const safePaise = typeof paise === 'number' && Number.isFinite(paise) ? paise : 0;
  return Number((Math.trunc(safePaise) / 100).toFixed(2));
}

function toNicDocDate(isoDate: string | undefined): string {
  if (!isoDate) return '01/01/2026';
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate);
  if (match) {
    return `${match[3]}/${match[2]}/${match[1]}`;
  }
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(isoDate)) {
    return isoDate;
  }
  return '01/01/2026';
}

function getModeLabel(
  mode: EwayTransMode | undefined,
  t: EwayTranslations['accountant']['modes']
): string {
  switch (mode) {
    case 2:
      return t.rail;
    case 3:
      return t.air;
    case 4:
      return t.ship;
    case 6:
      return t.metro;
    case 1:
    default:
      return t.road;
  }
}

/**
 * Deterministic client-side validation using src/lib/rules/eway.json via rules.ts.
 */
export function validateEwayRecord(
  bill: EwayBillRecord,
  t: EwayTranslations['accountant']['validation']
): EwayValidationFlag[] {
  const cfg = getEwayRulesConfig();
  const flags: EwayValidationFlag[] = [];
  const a = bill.partA;
  const b = bill.partB;

  if (!a.userGstin || a.userGstin.trim().length !== 15) {
    flags.push({
      code: 'MISSING_USER_GSTIN',
      severity: 'blocking',
      field: 'userGstin',
      message: t.missingUserGstin,
    });
  }

  if (!a.toGstin || a.toGstin.trim().length < 3) {
    flags.push({
      code: 'MISSING_TO_GSTIN',
      severity: 'blocking',
      field: 'toGstin',
      message: t.missingToGstin,
    });
  }

  if (!a.fromPincode || a.fromPincode < 100000 || a.fromPincode > 999999) {
    flags.push({
      code: 'INVALID_FROM_PINCODE',
      severity: 'blocking',
      field: 'fromPincode',
      message: t.invalidFromPincode,
    });
  }

  if (!a.toPincode || a.toPincode < 100000 || a.toPincode > 999999) {
    flags.push({
      code: 'INVALID_TO_PINCODE',
      severity: 'blocking',
      field: 'toPincode',
      message: t.invalidToPincode,
    });
  }

  if (!a.docNo || a.docNo.trim().length === 0) {
    flags.push({
      code: 'MISSING_DOC_NO',
      severity: 'blocking',
      field: 'docNo',
      message: t.missingDocNo,
    });
  }

  if (a.docDate) {
    const docMs = Date.parse(a.docDate);
    if (!Number.isNaN(docMs)) {
      const ageDays = Math.floor((Date.now() - docMs) / (1000 * 60 * 60 * 24));
      if (ageDays > cfg.rules.max_document_age.max_days) {
        flags.push({
          code: 'DOC_TOO_OLD',
          severity: 'blocking',
          field: 'docDate',
          message: formatEwayMessage(t.docTooOld, {
            maxDays: cfg.rules.max_document_age.max_days,
          }),
        });
      }
    }
  }

  if (!a.itemList || a.itemList.length === 0) {
    flags.push({
      code: 'MISSING_ITEMS',
      severity: 'blocking',
      field: 'itemList',
      message: t.missingItems,
    });
  }

  const distanceKm = b.transDistanceKm ?? bill.distanceKm ?? 0;
  const maxKm = cfg.rules.bulk_json_schema.max_distance_km;
  if (distanceKm <= 0 || distanceKm > maxKm) {
    flags.push({
      code: 'DISTANCE_OUT_OF_RANGE',
      severity: 'blocking',
      field: 'transDistanceKm',
      message: formatEwayMessage(t.distanceOutOfRange, { maxKm }),
    });
  }

  const fromState = a.fromStateCode ?? 0;
  const toState = a.toStateCode ?? 0;
  const isSameState = fromState > 0 && fromState === toState;
  const shortKm = cfg.rules.part_b_short_distance.max_distance_km;
  const isShortIntraState =
    cfg.rules.part_b_short_distance.requires_same_state
      ? isSameState && distanceKm > 0 && distanceKm <= shortKm
      : distanceKm > 0 && distanceKm <= shortKm;

  const hasVehicleOrTransporter =
    Boolean(b.vehicleNo && b.vehicleNo.trim().length >= 4) ||
    Boolean(b.transporterId && b.transporterId.trim().length === 15);

  if (!hasVehicleOrTransporter) {
    if (isShortIntraState) {
      flags.push({
        code: 'SHORT_DISTANCE_PART_B_OPTIONAL',
        severity: 'warning',
        field: 'vehicleNo',
        message: formatEwayMessage(t.shortDistancePartBOptional, { shortKm }),
      });
    } else {
      flags.push({
        code: 'MISSING_VEHICLE_OR_TRANSPORTER',
        severity: 'blocking',
        field: 'vehicleNo',
        message: formatEwayMessage(t.missingVehicleOrTransporter, { shortKm }),
      });
    }
  }

  if (fromState > 0 && toState > 0 && typeof a.totInvValuePaise === 'number') {
    const { thresholdPaise } = resolveEwayThresholdPaise({
      fromStateCode: fromState,
      toStateCode: toState,
      config: cfg,
    });
    if (a.totInvValuePaise < thresholdPaise) {
      flags.push({
        code: 'BELOW_THRESHOLD',
        severity: 'warning',
        field: 'totInvValuePaise',
        message: formatEwayMessage(t.belowThresholdWarning, {
          threshold: `₹${formatPaiseInr(thresholdPaise)}`,
        }),
      });
    }
  }

  if (bill.status === 'generated' && bill.validUntil) {
    const validMs = Date.parse(bill.validUntil);
    const hoursLeft = (validMs - Date.now()) / (1000 * 60 * 60);
    if (
      !Number.isNaN(hoursLeft) &&
      hoursLeft <= cfg.rules.extension_window.before_expiry_hours &&
      hoursLeft > -cfg.rules.extension_window.after_expiry_hours
    ) {
      flags.push({
        code: 'NEAR_EXPIRY',
        severity: 'warning',
        field: 'validUntil',
        message: t.nearExpiryWarning,
      });
    }
  }

  return flags;
}

/**
 * Builds NIC Bulk JSON payload reading schema version from src/lib/rules/eway.json.
 */
export function buildBulkEwayJson(bills: EwayBillRecord[]): EwayBulkJsonPayload {
  const cfg = getEwayRulesConfig();
  const billLists: EwayBulkBillJson[] = bills.map((bill) => {
    const a = bill.partA;
    const b = bill.partB;
    const distance = b.transDistanceKm ?? bill.distanceKm ?? 1;

    return {
      userGstin: (a.userGstin || '').padEnd(15, '0').slice(0, 15),
      supplyType: a.supplyType ?? 'O',
      subSupplyType: a.subSupplyType ?? 1,
      subSupplyDesc: a.subSupplyDesc ?? '',
      docType: a.docType ?? 'INV',
      docNo: (a.docNo || 'INV-001').slice(0, 16),
      docDate: toNicDocDate(a.docDate),
      transType: a.transType ?? 1,
      fromGstin: a.fromGstin || a.userGstin || 'URP',
      fromTrdName: a.fromTrdName ?? '',
      fromAddr1: a.fromAddr1 ?? '',
      fromAddr2: a.fromAddr2 ?? '',
      fromPlace: a.fromPlace ?? '',
      fromPincode: a.fromPincode ?? 400001,
      fromStateCode: a.fromStateCode ?? 27,
      actualFromStateCode: a.actualFromStateCode ?? a.fromStateCode ?? 27,
      toGstin: a.toGstin || 'URP',
      toTrdName: a.toTrdName ?? '',
      toAddr1: a.toAddr1 ?? '',
      toAddr2: a.toAddr2 ?? '',
      toPlace: a.toPlace ?? '',
      toPincode: a.toPincode ?? 400001,
      toStateCode: a.toStateCode ?? 27,
      actualToStateCode: a.actualToStateCode ?? a.toStateCode ?? 27,
      totalValue: paiseToRupeesNumber(a.totalValuePaise),
      cgstValue: paiseToRupeesNumber(a.cgstValuePaise),
      sgstValue: paiseToRupeesNumber(a.sgstValuePaise),
      igstValue: paiseToRupeesNumber(a.igstValuePaise),
      cessValue: paiseToRupeesNumber(a.cessValuePaise),
      TotNonAdvolVal: paiseToRupeesNumber(a.totNonAdvolValPaise),
      OthValue: paiseToRupeesNumber(a.othValuePaise),
      totInvValue: paiseToRupeesNumber(a.totInvValuePaise),
      transMode: b.transMode ?? 1,
      transDistance: Math.max(0, Math.min(cfg.rules.bulk_json_schema.max_distance_km, distance)),
      transporterName: b.transporterName ?? '',
      transporterId: b.transporterId ?? '',
      transDocNo: b.transDocNo ?? '',
      transDocDate: b.transDocDate ? toNicDocDate(b.transDocDate) : '',
      vehicleNo: (b.vehicleNo ?? '').toUpperCase(),
      vehicleType: b.vehicleType ?? 'R',
      mainHsnCode: a.mainHsnCode ?? a.itemList?.[0]?.hsnCode ?? '9999',
      itemList: (a.itemList && a.itemList.length > 0
        ? a.itemList
        : [
            {
              itemNo: 1,
              productName: 'Goods',
              productDesc: 'Goods',
              hsnCode: a.mainHsnCode ?? '9999',
              quantity: 1,
              qtyUnit: 'NOS',
              taxableAmountPaise: a.totalValuePaise ?? 0,
              cgstRate: 0,
              sgstRate: 0,
              igstRate: 0,
              cessRate: 0,
              cessNonAdvolPaise: 0,
            },
          ]
      ).map((item, idx) => ({
        itemNo: item.itemNo ?? idx + 1,
        productName: item.productName ?? 'Goods',
        productDesc: item.productDesc ?? 'Goods',
        hsnCode: item.hsnCode,
        quantity: item.quantity ?? 1,
        qtyUnit: item.qtyUnit ?? 'NOS',
        taxableAmount: paiseToRupeesNumber(item.taxableAmountPaise),
        sgstRate: item.sgstRate ?? 0,
        cgstRate: item.cgstRate ?? 0,
        igstRate: item.igstRate ?? 0,
        cessRate: item.cessRate ?? 0,
        cessNonAdvol: paiseToRupeesNumber(item.cessNonAdvolPaise),
      })),
    };
  });

  return {
    version: cfg.rules.bulk_json_schema.version,
    billLists,
  };
}

function computeEstimatedValidUntil(
  generatedAtIso: string,
  distanceKm: number,
  vehicleType: EwayVehicleType
): string {
  const cfg = getEwayRulesConfig();
  const { regular_km_per_day, odc_km_per_day, first_day_minimum_days } =
    cfg.rules.validity_km_per_day;
  const kmPerDay = vehicleType === 'O' ? odc_km_per_day : regular_km_per_day;
  const days = Math.max(
    first_day_minimum_days,
    Math.ceil(Math.max(1, distanceKm) / kmPerDay)
  );
  const base = new Date(generatedAtIso);
  base.setUTCDate(base.getUTCDate() + days);
  // 23:59 IST = 18:29 UTC
  base.setUTCHours(18, 29, 0, 0);
  return base.toISOString();
}

export function AccountantEwayClient({
  clientId,
  clientName,
  clientGstin,
  clientPhone,
  initialBills,
  initialLang = 'en',
}: AccountantEwayClientProps) {
  const [lang, setLang] = useState<SupportedLanguage>(initialLang);
  const dict = useMemo(() => getEwayDictionary(lang), [lang]);
  const t = dict.accountant;
  const rulesConfig = useMemo(() => getEwayRulesConfig(), []);

  const [bills, setBills] = useState<EwayBillRecord[]>(initialBills);
  const [activeTab, setActiveTab] = useState<EwayQueueTab>('needs_eway');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [activeBillId, setActiveBillId] = useState<string | null>(null);

  // Drawer Part B edit state
  const [editTransMode, setEditTransMode] = useState<EwayTransMode>(1);
  const [editDistanceKm, setEditDistanceKm] = useState<string>('');
  const [editVehicleNo, setEditVehicleNo] = useState<string>('');
  const [editVehicleType, setEditVehicleType] = useState<EwayVehicleType>('R');
  const [editTransporterName, setEditTransporterName] = useState<string>('');
  const [editTransporterId, setEditTransporterId] = useState<string>('');
  const [editTransDocNo, setEditTransDocNo] = useState<string>('');
  const [editTransDocDate, setEditTransDocDate] = useState<string>('');
  const [isSaving, setIsSaving] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  // Modals
  const [markGenBillId, setMarkGenBillId] = useState<string | null>(null);
  const [ewbInput, setEwbInput] = useState('');
  const [generatedAtInput, setGeneratedAtInput] = useState(() =>
    new Date().toISOString().slice(0, 16)
  );
  const [ewbError, setEwbError] = useState<string | null>(null);

  const [extendBillId, setExtendBillId] = useState<string | null>(null);
  const [extendDistanceInput, setExtendDistanceInput] = useState('');
  const [extendVehicleInput, setExtendVehicleInput] = useState('');
  const [extendReasonInput, setExtendReasonInput] = useState('Natural Calamity / Traffic');

  const [cancelBillId, setCancelBillId] = useState<string | null>(null);
  const [cancelReasonInput, setCancelReasonInput] = useState('Order Cancelled');

  const validationByBillId = useMemo(() => {
    const map = new Map<string, EwayValidationFlag[]>();
    for (const bill of bills) {
      map.set(bill.id, validateEwayRecord(bill, t.validation));
    }
    return map;
  }, [bills, t.validation]);

  const counts = useMemo(() => {
    let needs_eway = 0;
    let draft_ready = 0;
    let generated = 0;
    let expired_cancelled = 0;
    for (const b of bills) {
      if (b.status === 'needs_eway') needs_eway += 1;
      else if (b.status === 'draft' || b.status === 'ready') draft_ready += 1;
      else if (b.status === 'generated') generated += 1;
      else expired_cancelled += 1;
    }
    return { needs_eway, draft_ready, generated, expired_cancelled };
  }, [bills]);

  const filteredBills = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return bills.filter((b) => {
      const inTab =
        (activeTab === 'needs_eway' && b.status === 'needs_eway') ||
        (activeTab === 'draft_ready' && (b.status === 'draft' || b.status === 'ready')) ||
        (activeTab === 'generated' && b.status === 'generated') ||
        (activeTab === 'expired_cancelled' &&
          (b.status === 'expired' || b.status === 'cancelled'));
      if (!inTab) return false;
      if (!q) return true;
      const haystack = [
        b.partA.docNo,
        b.partA.toTrdName,
        b.partA.toPlace,
        b.partB.vehicleNo,
        b.ewbNumber,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [bills, activeTab, searchQuery]);

  const activeBill = useMemo(
    () => bills.find((b) => b.id === activeBillId) ?? null,
    [bills, activeBillId]
  );

  function openDrawer(bill: EwayBillRecord) {
    setActiveBillId(bill.id);
    setEditTransMode(bill.partB.transMode ?? 1);
    setEditDistanceKm(
      String(bill.partB.transDistanceKm ?? bill.distanceKm ?? '')
    );
    setEditVehicleNo(bill.partB.vehicleNo ?? '');
    setEditVehicleType(bill.partB.vehicleType ?? 'R');
    setEditTransporterName(bill.partB.transporterName ?? '');
    setEditTransporterId(bill.partB.transporterId ?? '');
    setEditTransDocNo(bill.partB.transDocNo ?? '');
    setEditTransDocDate(bill.partB.transDocDate ?? '');
    setFeedbackMsg(null);
  }

  function toggleSelect(id: string) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }

  function toggleSelectAllVisible() {
    const visibleIds = filteredBills.map((b) => b.id);
    const allSelected =
      visibleIds.length > 0 && visibleIds.every((id) => selectedIds.includes(id));
    if (allSelected) {
      setSelectedIds((prev) => prev.filter((id) => !visibleIds.includes(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...visibleIds])));
    }
  }

  function handleExportBulkJson() {
    const selectedBills = bills.filter((b) => selectedIds.includes(b.id));
    const exportable = selectedBills.filter((b) => {
      const flags = validationByBillId.get(b.id) ?? [];
      return !flags.some((f) => f.severity === 'blocking');
    });

    if (exportable.length === 0) {
      setFeedbackMsg(t.toolbar.noExportableSelected);
      return;
    }

    const payload = buildBulkEwayJson(exportable);
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    const dateStamp = new Date().toISOString().slice(0, 10);
    anchor.href = url;
    anchor.download = `eway-bulk-${clientGstin || clientId}-${dateStamp}.json`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  }

  async function handleSavePartB(markReady: boolean) {
    if (!activeBill) return;
    setIsSaving(true);
    setFeedbackMsg(null);
    const parsedDistance = parseInt(editDistanceKm, 10);
    const cleanDistance = Number.isFinite(parsedDistance) ? parsedDistance : 0;

    const updatedPartB = {
      ...activeBill.partB,
      transMode: editTransMode,
      transDistanceKm: cleanDistance,
      vehicleNo: editVehicleNo.trim().toUpperCase(),
      vehicleType: editVehicleType,
      transporterName: editTransporterName.trim(),
      transporterId: editTransporterId.trim().toUpperCase(),
      transDocNo: editTransDocNo.trim(),
      transDocDate: editTransDocDate.trim(),
    };

    const nextStatus: EwayStatus = markReady
      ? 'ready'
      : activeBill.status === 'needs_eway'
        ? 'draft'
        : activeBill.status;

    try {
      const res = await updateEwayPartBAction({
        ewayBillId: activeBill.id,
        partB: updatedPartB,
        expectedVersion: activeBill.version,
      });

      if (res.success && res.data) {
        setBills((prev) => prev.map((b) => (b.id === activeBill.id ? res.data! : b)));
      } else {
        setBills((prev) =>
          prev.map((b) =>
            b.id === activeBill.id
              ? {
                  ...b,
                  partB: updatedPartB,
                  distanceKm: cleanDistance,
                  status: nextStatus,
                  version: b.version + 1,
                  updatedAt: new Date().toISOString(),
                }
              : b
          )
        );
      }
      setFeedbackMsg(t.drawer.savedNotice);
    } finally {
      setIsSaving(false);
    }
  }

  async function handleConfirmMarkGenerated() {
    if (!markGenBillId) return;
    const cleanEwb = ewbInput.replace(/\s+/g, '');
    if (!/^\d{12}$/.test(cleanEwb)) {
      setEwbError(t.markGeneratedDialog.invalidEwbError);
      return;
    }

    const target = bills.find((b) => b.id === markGenBillId);
    if (!target) return;

    const generatedIso = generatedAtInput
      ? new Date(generatedAtInput).toISOString()
      : new Date().toISOString();
    const validUntil = computeEstimatedValidUntil(
      generatedIso,
      target.partB.transDistanceKm ?? target.distanceKm ?? 1,
      target.partB.vehicleType ?? 'R'
    );

    const res = await markEwayGeneratedAction({
      ewayBillId: target.id,
      ewbNumber: cleanEwb,
      generatedAtIso: generatedIso,
      expectedVersion: target.version,
    });

    if (res.success && res.data) {
      setBills((prev) => prev.map((b) => (b.id === target.id ? res.data! : b)));
    } else {
      setBills((prev) =>
        prev.map((b) =>
          b.id === target.id
            ? {
                ...b,
                status: 'generated',
                ewbNumber: cleanEwb,
                generatedAt: generatedIso,
                validUntil,
                version: b.version + 1,
                updatedAt: new Date().toISOString(),
              }
            : b
        )
      );
    }
    setMarkGenBillId(null);
    setEwbInput('');
    setEwbError(null);
  }

  async function handleConfirmExtend() {
    if (!extendBillId) return;
    const target = bills.find((b) => b.id === extendBillId);
    if (!target) return;

    const remainingKm = parseInt(extendDistanceInput, 10) || 1;
    const newValidUntil = computeEstimatedValidUntil(
      new Date().toISOString(),
      remainingKm,
      target.partB.vehicleType ?? 'R'
    );

    const res = await recordEwayExtensionAction({
      ewayBillId: target.id,
      newValidUntilIso: newValidUntil,
      distanceKm: remainingKm,
      reason: extendReasonInput.trim() || 'In-transit extension',
      expectedVersion: target.version,
    });

    if (res.success && res.data) {
      setBills((prev) => prev.map((b) => (b.id === target.id ? res.data! : b)));
    } else {
      setBills((prev) =>
        prev.map((b) =>
          b.id === target.id
            ? {
                ...b,
                status: 'generated',
                distanceKm: remainingKm,
                partB: {
                  ...b.partB,
                  transDistanceKm: remainingKm,
                  vehicleNo:
                    extendVehicleInput.trim().toUpperCase() || b.partB.vehicleNo,
                },
                validUntil: newValidUntil,
                extensionCount: b.extensionCount + 1,
                version: b.version + 1,
                updatedAt: new Date().toISOString(),
              }
            : b
        )
      );
    }
    setExtendBillId(null);
  }

  async function handleConfirmCancel() {
    if (!cancelBillId) return;
    const target = bills.find((b) => b.id === cancelBillId);
    if (!target) return;

    const res = await cancelEwayBillAction({
      ewayBillId: target.id,
      reason: cancelReasonInput.trim() || 'Cancelled by accountant',
      expectedVersion: target.version,
    });

    if (res.success && res.data) {
      setBills((prev) => prev.map((b) => (b.id === target.id ? res.data! : b)));
    } else {
      setBills((prev) =>
        prev.map((b) =>
          b.id === target.id
            ? {
                ...b,
                status: 'cancelled',
                version: b.version + 1,
                updatedAt: new Date().toISOString(),
              }
            : b
        )
      );
    }
    setCancelBillId(null);
  }

  function getWhatsappUrl(bill: EwayBillRecord): string {
    const text = formatEwayMessage(t.whatsappTemplate, {
      party: bill.partA.toTrdName || clientName,
      docNo: bill.partA.docNo || '-',
      amount: formatPaiseInr(bill.partA.totInvValuePaise),
    });
    const cleanPhone = (clientPhone || '').replace(/\D/g, '');
    const prefix = cleanPhone.length === 10 ? `91${cleanPhone}` : cleanPhone;
    return `https://wa.me/${prefix}?text=${encodeURIComponent(text)}`;
  }

  async function copyWhatsappReminder(bill: EwayBillRecord) {
    const text = formatEwayMessage(t.whatsappTemplate, {
      party: bill.partA.toTrdName || clientName,
      docNo: bill.partA.docNo || '-',
      amount: formatPaiseInr(bill.partA.totInvValuePaise),
    });
    try {
      await navigator.clipboard.writeText(text);
      setFeedbackMsg(t.drawer.whatsappCopied);
    } catch {
      setFeedbackMsg(text);
    }
  }

  const tabs: { id: EwayQueueTab; label: string; count: number }[] = [
    { id: 'needs_eway', label: t.tabs.needsEway, count: counts.needs_eway },
    { id: 'draft_ready', label: t.tabs.draftReady, count: counts.draft_ready },
    { id: 'generated', label: t.tabs.generated, count: counts.generated },
    {
      id: 'expired_cancelled',
      label: t.tabs.expiredCancelled,
      count: counts.expired_cancelled,
    },
  ];

  const activeFlags = activeBill
    ? validationByBillId.get(activeBill.id) ?? []
    : [];
  const activeBlockingCount = activeFlags.filter(
    (f) => f.severity === 'blocking'
  ).length;
  const activeWarningCount = activeFlags.filter(
    (f) => f.severity === 'warning'
  ).length;

  return (
    <div className="space-y-6">
      {/* Header + Language Toggle */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-line pb-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-ink">
            {t.pageTitle}
          </h2>
          <p className="text-sm text-muted mt-1">{t.pageSubtitle}</p>
        </div>

        <div
          className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface p-1 self-start"
          role="group"
          aria-label="Language"
        >
          {(['en', 'hi', 'mr'] as const).map((code) => (
            <button
              key={code}
              type="button"
              onClick={() => setLang(code)}
              className={`min-h-12 px-3 py-2 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                lang === code
                  ? 'bg-accent text-on-accent'
                  : 'text-ink hover:bg-background'
              }`}
            >
              {dict.languageName[code]}
            </button>
          ))}
        </div>
      </div>

      {/* Summary Metric Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="p-4 rounded-lg border border-line bg-surface">
          <div className="text-xs text-muted">{t.metrics.needsAction}</div>
          <div className="text-2xl font-bold text-ink mt-1">
            {counts.needs_eway}
          </div>
        </div>
        <div className="p-4 rounded-lg border border-line bg-surface">
          <div className="text-xs text-muted">{t.metrics.readyToExport}</div>
          <div className="text-2xl font-bold text-ink mt-1">
            {counts.draft_ready}
          </div>
        </div>
        <div className="p-4 rounded-lg border border-line bg-surface">
          <div className="text-xs text-muted">{t.metrics.activeOnRoad}</div>
          <div className="text-2xl font-bold text-ink mt-1">
            {counts.generated}
          </div>
        </div>
        <div className="p-4 rounded-lg border border-line bg-surface">
          <div className="text-xs text-muted">{t.metrics.expiringSoon}</div>
          <div className="text-2xl font-bold text-ink mt-1">
            {counts.expired_cancelled}
          </div>
        </div>
      </div>

      {/* Queue Tabs */}
      <div
        role="tablist"
        aria-label="E-Way Bill Queues"
        className="flex items-center gap-2 border-b border-line overflow-x-auto pb-px"
      >
        {tabs.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-2 px-4 py-3 text-sm font-semibold whitespace-nowrap border-b-2 min-h-12 transition-colors cursor-pointer ${
                isActive
                  ? 'border-accent text-ink'
                  : 'border-transparent text-muted hover:text-ink hover:border-line'
              }`}
            >
              <span>{tab.label}</span>
              <span className="inline-flex items-center justify-center rounded-full bg-surface border border-line px-2 py-0.5 text-xs font-medium text-ink">
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Toolbar: Search + Bulk Select + Export Bulk JSON */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-3 flex-1">
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t.toolbar.searchPlaceholder}
            aria-label={t.toolbar.searchPlaceholder}
            className="w-full max-w-md min-h-12 px-4 py-2 rounded-lg border border-line bg-background text-sm text-ink placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-accent"
          />
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {selectedIds.length > 0 && (
            <span className="text-xs font-medium text-muted">
              {formatEwayMessage(t.toolbar.selectedCount, {
                count: selectedIds.length,
              })}
            </span>
          )}
          <button
            type="button"
            onClick={handleExportBulkJson}
            disabled={selectedIds.length === 0}
            title={t.toolbar.exportHint}
            className="min-h-12 px-5 py-2.5 rounded-lg bg-accent text-on-accent text-sm font-semibold hover:bg-accent-hover disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
          >
            {t.toolbar.exportBulkJson}
          </button>
        </div>
      </div>

      {feedbackMsg && (
        <div
          role="status"
          className="rounded-lg border border-line bg-surface px-4 py-3 text-sm text-ink"
        >
          {feedbackMsg}
        </div>
      )}

      {/* Main Table */}
      <div className="rounded-xl border border-line bg-background overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-line bg-surface text-xs font-semibold text-muted">
                <th className="p-3 w-12">
                  <input
                    type="checkbox"
                    aria-label={t.toolbar.selectAll}
                    checked={
                      filteredBills.length > 0 &&
                      filteredBills.every((b) => selectedIds.includes(b.id))
                    }
                    onChange={toggleSelectAllVisible}
                    className="h-5 w-5 rounded border-line accent-accent cursor-pointer"
                  />
                </th>
                <th className="p-3">{t.table.invoice}</th>
                <th className="p-3">{t.table.consignee}</th>
                <th className="p-3">{t.table.value}</th>
                <th className="p-3">{t.table.distanceMode}</th>
                <th className="p-3">{t.table.vehicle}</th>
                <th className="p-3">{t.table.status}</th>
                <th className="p-3">{t.table.validity}</th>
                <th className="p-3 text-right">{t.table.actions}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line text-sm">
              {filteredBills.length === 0 ? (
                <tr>
                  <td colSpan={9} className="p-8 text-center">
                    <div className="font-semibold text-ink">
                      {t.table.emptyTitle}
                    </div>
                    <div className="text-xs text-muted mt-1">
                      {t.table.emptyBody}
                    </div>
                  </td>
                </tr>
              ) : (
                filteredBills.map((bill) => {
                  const flags = validationByBillId.get(bill.id) ?? [];
                  const blockingCount = flags.filter(
                    (f) => f.severity === 'blocking'
                  ).length;
                  const warningCount = flags.filter(
                    (f) => f.severity === 'warning'
                  ).length;

                  return (
                    <tr
                      key={bill.id}
                      className="hover:bg-surface/60 transition-colors"
                    >
                      <td className="p-3">
                        <input
                          type="checkbox"
                          aria-label={`Select ${bill.partA.docNo || bill.id}`}
                          checked={selectedIds.includes(bill.id)}
                          onChange={() => toggleSelect(bill.id)}
                          className="h-5 w-5 rounded border-line accent-accent cursor-pointer"
                        />
                      </td>
                      <td className="p-3">
                        <div className="font-semibold text-ink">
                          {bill.partA.docNo || '—'}
                        </div>
                        <div className="text-xs text-muted">
                          {bill.partA.docDate || '—'}
                        </div>
                      </td>
                      <td className="p-3">
                        <div className="font-medium text-ink">
                          {bill.partA.toTrdName || '—'}
                        </div>
                        <div className="text-xs text-muted">
                          {bill.partA.toPlace || ''} {bill.partA.toPincode || ''}
                        </div>
                      </td>
                      <td className="p-3 font-medium text-ink whitespace-nowrap">
                        ₹{formatPaiseInr(bill.partA.totInvValuePaise)}
                      </td>
                      <td className="p-3 text-xs text-ink whitespace-nowrap">
                        {bill.partB.transDistanceKm ?? bill.distanceKm ?? '—'}{' '}
                        {t.table.kmUnit} ·{' '}
                        {getModeLabel(bill.partB.transMode, t.modes)}
                      </td>
                      <td className="p-3">
                        <div className="font-mono text-xs font-semibold text-ink">
                          {bill.partB.vehicleNo || t.table.noVehicle}
                        </div>
                        {bill.partB.transporterName && (
                          <div className="text-xs text-muted">
                            {bill.partB.transporterName}
                          </div>
                        )}
                      </td>
                      <td className="p-3">
                        <div className="flex flex-col gap-1 items-start">
                          <span
                            className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${STATUS_BADGE_CLASSES[bill.status]}`}
                          >
                            {dict.statuses[bill.status]}
                          </span>
                          {blockingCount > 0 && (
                            <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-red-50 text-red-800 border border-red-200">
                              {formatEwayMessage(t.drawer.blockingCount, {
                                count: blockingCount,
                              })}
                            </span>
                          )}
                          {blockingCount === 0 && warningCount > 0 && (
                            <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-amber-50 text-amber-800 border border-amber-200">
                              {formatEwayMessage(t.drawer.warningCount, {
                                count: warningCount,
                              })}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="p-3 text-xs">
                        {bill.ewbNumber ? (
                          <div>
                            <div className="font-mono font-semibold text-ink">
                              {t.table.ewbNoLabel}: {bill.ewbNumber}
                            </div>
                            {bill.validUntil && (
                              <div className="text-muted">
                                {t.table.validUntilLabel}:{' '}
                                {new Date(bill.validUntil).toLocaleString('en-IN', {
                                  dateStyle: 'medium',
                                  timeStyle: 'short',
                                })}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="text-muted">—</span>
                        )}
                      </td>
                      <td className="p-3 text-right">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => openDrawer(bill)}
                            className="min-h-12 px-3 py-2 rounded-lg border border-line bg-surface text-xs font-semibold text-ink hover:bg-background transition-colors cursor-pointer"
                          >
                            Part A/B
                          </button>
                          {(bill.status === 'ready' ||
                            bill.status === 'draft' ||
                            bill.status === 'needs_eway') && (
                            <button
                              type="button"
                              onClick={() => {
                                setMarkGenBillId(bill.id);
                                setEwbInput('');
                                setEwbError(null);
                              }}
                              className="min-h-12 px-3 py-2 rounded-lg bg-accent text-on-accent text-xs font-semibold hover:bg-accent-hover transition-colors cursor-pointer"
                            >
                              {t.drawer.markGenerated}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Part A / Part B Review Drawer */}
      {activeBill && (
        <div
          className="fixed inset-0 z-40 flex justify-end bg-ink/30"
          role="dialog"
          aria-modal="true"
          aria-label={t.drawer.title}
        >
          <div className="w-full max-w-xl bg-background border-l border-line h-full overflow-y-auto p-6 space-y-6">
            <div className="flex items-center justify-between border-b border-line pb-4">
              <div>
                <h3 className="text-lg font-bold text-ink">{t.drawer.title}</h3>
                <p className="text-xs text-muted">
                  {activeBill.partA.docNo || activeBill.id} ·{' '}
                  {dict.statuses[activeBill.status]}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveBillId(null)}
                className="min-h-12 px-4 py-2 rounded-lg border border-line bg-surface text-sm font-medium text-ink hover:bg-background cursor-pointer"
              >
                {t.drawer.close}
              </button>
            </div>

            {/* Validation Flags */}
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-bold text-ink">
                  {t.drawer.validationTitle}
                </h4>
                <div className="flex items-center gap-2 text-xs">
                  {activeBlockingCount > 0 && (
                    <span className="px-2 py-0.5 rounded bg-red-50 text-red-800 border border-red-200 font-semibold">
                      {formatEwayMessage(t.drawer.blockingCount, {
                        count: activeBlockingCount,
                      })}
                    </span>
                  )}
                  {activeWarningCount > 0 && (
                    <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 font-semibold">
                      {formatEwayMessage(t.drawer.warningCount, {
                        count: activeWarningCount,
                      })}
                    </span>
                  )}
                </div>
              </div>

              {activeBlockingCount === 0 && activeWarningCount === 0 ? (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs font-medium text-emerald-800">
                  {t.drawer.allChecksPassed}
                </div>
              ) : (
                <div className="space-y-2">
                  {activeFlags.map((flag) => (
                    <div
                      key={flag.code}
                      className={`rounded-lg border p-3 text-xs flex items-start gap-2 ${
                        flag.severity === 'blocking'
                          ? 'bg-red-50 text-red-800 border-red-200'
                          : 'bg-amber-50 text-amber-800 border-amber-200'
                      }`}
                    >
                      <span className="font-bold uppercase shrink-0">
                        {flag.severity === 'blocking'
                          ? t.drawer.blockingLabel
                          : t.drawer.warningLabel}
                        :
                      </span>
                      <span>{flag.message}</span>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Part A Summary */}
            <section className="rounded-lg border border-line bg-surface p-4 space-y-3">
              <h4 className="text-sm font-bold text-ink">
                {t.drawer.partATitle}
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <div className="text-muted">{t.drawer.fromParty}</div>
                  <div className="font-semibold text-ink">
                    {activeBill.partA.fromTrdName || clientName}
                  </div>
                  <div className="text-muted">
                    {activeBill.partA.fromGstin || clientGstin} ·{' '}
                    {activeBill.partA.fromPlace}{' '}
                    {activeBill.partA.fromPincode}
                  </div>
                </div>
                <div>
                  <div className="text-muted">{t.drawer.toParty}</div>
                  <div className="font-semibold text-ink">
                    {activeBill.partA.toTrdName || '—'}
                  </div>
                  <div className="text-muted">
                    {activeBill.partA.toGstin || '—'} ·{' '}
                    {activeBill.partA.toPlace} {activeBill.partA.toPincode}
                  </div>
                </div>
                <div>
                  <div className="text-muted">{t.drawer.docDetails}</div>
                  <div className="font-semibold text-ink">
                    {activeBill.partA.docType || 'INV'} #{activeBill.partA.docNo}{' '}
                    ({activeBill.partA.docDate})
                  </div>
                </div>
                <div>
                  <div className="text-muted">{t.drawer.invoiceValue}</div>
                  <div className="font-semibold text-ink">
                    ₹{formatPaiseInr(activeBill.partA.totInvValuePaise)} (
                    {t.drawer.mainHsn}: {activeBill.partA.mainHsnCode || '—'})
                  </div>
                </div>
              </div>
            </section>

            {/* Part B Editable Form */}
            <section className="rounded-lg border border-line bg-background p-4 space-y-4">
              <h4 className="text-sm font-bold text-ink">
                {t.drawer.partBTitle}
              </h4>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-ink mb-1">
                    {t.drawer.transMode}
                  </label>
                  <select
                    value={editTransMode}
                    onChange={(e) =>
                      setEditTransMode(Number(e.target.value) as EwayTransMode)
                    }
                    className="w-full min-h-12 px-3 rounded-lg border border-line bg-background text-sm text-ink"
                  >
                    <option value={1}>{t.modes.road}</option>
                    <option value={2}>{t.modes.rail}</option>
                    <option value={3}>{t.modes.air}</option>
                    <option value={4}>{t.modes.ship}</option>
                    <option value={6}>{t.modes.metro}</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-ink mb-1">
                    {t.drawer.distanceKm}
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={rulesConfig.rules.bulk_json_schema.max_distance_km}
                    value={editDistanceKm}
                    onChange={(e) => setEditDistanceKm(e.target.value)}
                    className="w-full min-h-12 px-3 rounded-lg border border-line bg-background text-sm text-ink"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-ink mb-1">
                    {t.drawer.vehicleNo}
                  </label>
                  <input
                    type="text"
                    value={editVehicleNo}
                    onChange={(e) =>
                      setEditVehicleNo(e.target.value.toUpperCase())
                    }
                    placeholder="MH12AB1234"
                    className="w-full min-h-12 px-3 rounded-lg border border-line bg-background text-sm font-mono text-ink uppercase"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-ink mb-1">
                    {t.drawer.vehicleType}
                  </label>
                  <select
                    value={editVehicleType}
                    onChange={(e) =>
                      setEditVehicleType(e.target.value as EwayVehicleType)
                    }
                    className="w-full min-h-12 px-3 rounded-lg border border-line bg-background text-sm text-ink"
                  >
                    <option value="R">{t.drawer.vehicleRegular}</option>
                    <option value="O">{t.drawer.vehicleOdc}</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-ink mb-1">
                    {t.drawer.transporterName}
                  </label>
                  <input
                    type="text"
                    value={editTransporterName}
                    onChange={(e) => setEditTransporterName(e.target.value)}
                    className="w-full min-h-12 px-3 rounded-lg border border-line bg-background text-sm text-ink"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-ink mb-1">
                    {t.drawer.transporterId}
                  </label>
                  <input
                    type="text"
                    value={editTransporterId}
                    onChange={(e) =>
                      setEditTransporterId(e.target.value.toUpperCase())
                    }
                    maxLength={15}
                    className="w-full min-h-12 px-3 rounded-lg border border-line bg-background text-sm font-mono text-ink uppercase"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-ink mb-1">
                    {t.drawer.transDocNo}
                  </label>
                  <input
                    type="text"
                    value={editTransDocNo}
                    onChange={(e) => setEditTransDocNo(e.target.value)}
                    className="w-full min-h-12 px-3 rounded-lg border border-line bg-background text-sm text-ink"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-ink mb-1">
                    {t.drawer.transDocDate}
                  </label>
                  <input
                    type="date"
                    value={editTransDocDate}
                    onChange={(e) => setEditTransDocDate(e.target.value)}
                    className="w-full min-h-12 px-3 rounded-lg border border-line bg-background text-sm text-ink"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => handleSavePartB(false)}
                  className="min-h-12 px-4 py-2 rounded-lg border border-line bg-surface text-sm font-semibold text-ink hover:bg-background cursor-pointer"
                >
                  {isSaving ? t.drawer.saving : t.drawer.saveChanges}
                </button>
                <button
                  type="button"
                  disabled={isSaving || activeBlockingCount > 0}
                  onClick={() => handleSavePartB(true)}
                  className="min-h-12 px-4 py-2 rounded-lg bg-accent text-on-accent text-sm font-semibold hover:bg-accent-hover disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                >
                  {t.drawer.markReady}
                </button>
              </div>
            </section>

            {/* Lifecycle & Reminder Actions */}
            <section className="flex flex-wrap items-center gap-3 border-t border-line pt-4">
              {activeBill.status !== 'generated' &&
                activeBill.status !== 'cancelled' && (
                  <button
                    type="button"
                    onClick={() => {
                      setMarkGenBillId(activeBill.id);
                      setEwbInput('');
                      setEwbError(null);
                    }}
                    className="min-h-12 px-4 py-2 rounded-lg bg-accent text-on-accent text-sm font-semibold hover:bg-accent-hover cursor-pointer"
                  >
                    {t.drawer.markGenerated}
                  </button>
                )}

              {(activeBill.status === 'generated' ||
                activeBill.status === 'expired') && (
                <button
                  type="button"
                  onClick={() => {
                    setExtendBillId(activeBill.id);
                    setExtendDistanceInput(
                      String(
                        activeBill.partB.transDistanceKm ??
                          activeBill.distanceKm ??
                          50
                      )
                    );
                    setExtendVehicleInput(activeBill.partB.vehicleNo ?? '');
                  }}
                  className="min-h-12 px-4 py-2 rounded-lg border border-line bg-surface text-sm font-semibold text-ink hover:bg-background cursor-pointer"
                >
                  {t.drawer.extendValidity}
                </button>
              )}

              {activeBill.status !== 'cancelled' && (
                <button
                  type="button"
                  onClick={() => setCancelBillId(activeBill.id)}
                  className="min-h-12 px-4 py-2 rounded-lg border border-red-200 bg-red-50 text-sm font-semibold text-red-800 hover:bg-red-100 cursor-pointer"
                >
                  {t.drawer.cancelEwb}
                </button>
              )}

              <button
                type="button"
                onClick={() => copyWhatsappReminder(activeBill)}
                className="min-h-12 px-4 py-2 rounded-lg border border-emerald-200 bg-emerald-50 text-sm font-semibold text-emerald-800 hover:bg-emerald-100 cursor-pointer"
              >
                {t.drawer.whatsappReminder}
              </button>

              <a
                href={getWhatsappUrl(activeBill)}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-12 px-4 py-2 rounded-lg border border-line bg-surface text-sm font-semibold text-ink inline-flex items-center hover:bg-background"
              >
                {t.drawer.whatsappOpen}
              </a>
            </section>
          </div>
        </div>
      )}

      {/* Mark as Generated Modal */}
      {markGenBillId && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4"
          role="dialog"
          aria-modal="true"
          aria-label={t.markGeneratedDialog.title}
        >
          <div className="w-full max-w-md rounded-xl border border-line bg-background p-6 space-y-4">
            <h3 className="text-lg font-bold text-ink">
              {t.markGeneratedDialog.title}
            </h3>
            <p className="text-sm text-muted">
              {t.markGeneratedDialog.subtitle}
            </p>

            <div>
              <label className="block text-xs font-semibold text-ink mb-1">
                {t.markGeneratedDialog.ewbNumberLabel}
              </label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={12}
                value={ewbInput}
                onChange={(e) => {
                  setEwbInput(e.target.value.replace(/\D/g, ''));
                  setEwbError(null);
                }}
                placeholder={t.markGeneratedDialog.ewbNumberPlaceholder}
                className="w-full min-h-12 px-3 rounded-lg border border-line bg-background text-base font-mono text-ink"
              />
              <p className="text-xs text-muted mt-1">
                {t.markGeneratedDialog.ewbNumberHint}
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink mb-1">
                {t.markGeneratedDialog.generatedAtLabel}
              </label>
              <input
                type="datetime-local"
                value={generatedAtInput}
                onChange={(e) => setGeneratedAtInput(e.target.value)}
                className="w-full min-h-12 px-3 rounded-lg border border-line bg-background text-sm text-ink"
              />
            </div>

            {ewbError && (
              <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800">
                {ewbError}
              </div>
            )}

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setMarkGenBillId(null)}
                className="min-h-12 px-4 py-2 rounded-lg border border-line bg-surface text-sm font-medium text-ink cursor-pointer"
              >
                {t.markGeneratedDialog.cancel}
              </button>
              <button
                type="button"
                onClick={handleConfirmMarkGenerated}
                className="min-h-12 px-5 py-2 rounded-lg bg-accent text-on-accent text-sm font-semibold hover:bg-accent-hover cursor-pointer"
              >
                {t.markGeneratedDialog.confirm}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Extend Validity Modal */}
      {extendBillId && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4"
          role="dialog"
          aria-modal="true"
          aria-label={t.extendDialog.title}
        >
          <div className="w-full max-w-md rounded-xl border border-line bg-background p-6 space-y-4">
            <h3 className="text-lg font-bold text-ink">
              {t.extendDialog.title}
            </h3>
            <p className="text-sm text-muted">{t.extendDialog.subtitle}</p>
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
              {formatEwayMessage(t.extendDialog.windowNote, {
                before: rulesConfig.rules.extension_window.before_expiry_hours,
                after: rulesConfig.rules.extension_window.after_expiry_hours,
              })}
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink mb-1">
                {t.extendDialog.newDistanceLabel}
              </label>
              <input
                type="number"
                min={1}
                max={rulesConfig.rules.bulk_json_schema.max_distance_km}
                value={extendDistanceInput}
                onChange={(e) => setExtendDistanceInput(e.target.value)}
                className="w-full min-h-12 px-3 rounded-lg border border-line bg-background text-sm text-ink"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink mb-1">
                {t.extendDialog.newVehicleLabel}
              </label>
              <input
                type="text"
                value={extendVehicleInput}
                onChange={(e) =>
                  setExtendVehicleInput(e.target.value.toUpperCase())
                }
                className="w-full min-h-12 px-3 rounded-lg border border-line bg-background text-sm font-mono text-ink uppercase"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink mb-1">
                {t.extendDialog.reasonLabel}
              </label>
              <input
                type="text"
                value={extendReasonInput}
                onChange={(e) => setExtendReasonInput(e.target.value)}
                className="w-full min-h-12 px-3 rounded-lg border border-line bg-background text-sm text-ink"
              />
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setExtendBillId(null)}
                className="min-h-12 px-4 py-2 rounded-lg border border-line bg-surface text-sm font-medium text-ink cursor-pointer"
              >
                {t.extendDialog.cancel}
              </button>
              <button
                type="button"
                onClick={handleConfirmExtend}
                className="min-h-12 px-5 py-2 rounded-lg bg-accent text-on-accent text-sm font-semibold hover:bg-accent-hover cursor-pointer"
              >
                {t.extendDialog.confirm}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Cancel EWB Modal */}
      {cancelBillId && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4"
          role="dialog"
          aria-modal="true"
          aria-label={t.cancelDialog.title}
        >
          <div className="w-full max-w-md rounded-xl border border-line bg-background p-6 space-y-4">
            <h3 className="text-lg font-bold text-ink">
              {t.cancelDialog.title}
            </h3>
            <p className="text-sm text-muted">{t.cancelDialog.subtitle}</p>

            <div>
              <label className="block text-xs font-semibold text-ink mb-1">
                {t.cancelDialog.reasonLabel}
              </label>
              <input
                type="text"
                value={cancelReasonInput}
                onChange={(e) => setCancelReasonInput(e.target.value)}
                className="w-full min-h-12 px-3 rounded-lg border border-line bg-background text-sm text-ink"
              />
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setCancelBillId(null)}
                className="min-h-12 px-4 py-2 rounded-lg border border-line bg-surface text-sm font-medium text-ink cursor-pointer"
              >
                {t.cancelDialog.cancel}
              </button>
              <button
                type="button"
                onClick={handleConfirmCancel}
                className="min-h-12 px-5 py-2 rounded-lg border border-red-200 bg-red-50 text-sm font-semibold text-red-800 hover:bg-red-100 cursor-pointer"
              >
                {t.cancelDialog.confirm}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
