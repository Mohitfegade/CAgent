'use client';

import React, { useState, useMemo, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import type { EnrichedDocumentListItem, BillDetailData } from '@/lib/uploads/queries';
import type { ValidationFlag } from '@/lib/extraction/types';
import { getStatusBadgeStyle } from '@/lib/uploads/status-labels';
import {
  EditableField,
  LineItemsEditor,
  type ReviewLineItem,
  type LineItemsSummary,
  GstinRepairHint,
  FlagPanel,
  ApproveBar,
} from '@/components/review';
import { SupplierHistoryPanel } from '@/components/review/SupplierHistoryPanel';
import type { SupplierHistorySummary } from '@/lib/review/supplier-queries';
import { saveEdits, approve, reject } from '@/lib/review/actions';
import { revalidateInvoiceEdits } from '@/lib/review/revalidate';
import { BillImage, ConfidenceMark } from '@/components/extraction';

export interface ReviewWorkspaceProps {
  clientId: string;
  clientGstin?: string | null;
  clientDisplayName: string;
  document: EnrichedDocumentListItem;
  previewUrl: string | null;
  invoice: NonNullable<BillDetailData['invoice']>;
  initialSupplier: BillDetailData['supplier'];
  initialLineItems: BillDetailData['lineItems'];
  fields: BillDetailData['fields'];
  initialConfidence: number | null;
  initialVersion: number;
  initialSupplierHistory: SupplierHistorySummary | null;
  nextDocId: string | null;
}

export function ReviewWorkspace({
  clientId,
  clientGstin,
  document: docItem,
  previewUrl,
  invoice,
  initialSupplier,
  initialLineItems,
  fields,
  initialConfidence,
  initialVersion,
  initialSupplierHistory,
  nextDocId,
}: ReviewWorkspaceProps) {
  const router = useRouter();

  // Version and status state
  const [version, setVersion] = useState<number>(initialVersion);
  const [status, setStatus] = useState<string>(invoice.status || docItem.status);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState<boolean>(false);

  // Form field states
  const [supplierName, setSupplierName] = useState<string>(initialSupplier?.name ?? '');
  const [supplierGstin, setSupplierGstin] = useState<string>(initialSupplier?.gstin ?? '');
  const [invoiceNo, setInvoiceNo] = useState<string>(invoice.invoiceNo ?? '');
  const [invoiceDate, setInvoiceDate] = useState<string>(invoice.invoiceDate ?? '');
  const [placeOfSupply, setPlaceOfSupply] = useState<string>(invoice.placeOfSupply ?? '');
  const [taxableValue, setTaxableValue] = useState<number>(invoice.taxableValue ?? 0);
  const [cgst, setCgst] = useState<number>(invoice.cgst ?? 0);
  const [sgst, setSgst] = useState<number>(invoice.sgst ?? 0);
  const [igst, setIgst] = useState<number>(invoice.igst ?? 0);
  const [cess, setCess] = useState<number>(invoice.cess ?? 0);
  const [roundOff, setRoundOff] = useState<number>(invoice.roundOff ?? 0);
  const [total, setTotal] = useState<number>(invoice.total ?? 0);

  // Line items state
  const [lineItems, setLineItems] = useState<ReviewLineItem[]>(() =>
    initialLineItems.map((item, idx) => ({
      id: item.id,
      lineNo: item.lineNo ?? idx + 1,
      description: item.description ?? `Item ${idx + 1}`,
      hsn: item.hsn ?? null,
      qty: item.qty ?? 1,
      unit: item.unit ?? 'NOS',
      unitPrice: item.unitPrice ?? 0,
      taxableValue: item.taxableValue ?? 0,
      taxRate: item.taxRate ?? 0,
      cgst: item.cgst ?? 0,
      sgst: item.sgst ?? 0,
      igst: item.igst ?? 0,
      cess: item.cess ?? 0,
      total: item.total ?? 0,
    }))
  );

  // Server revalidation and live statutory flags state
  const [serverFlags, setServerFlags] = useState<ValidationFlag[]>(invoice.flags ?? []);
  const [overallConfidence, setOverallConfidence] = useState<number | null>(initialConfidence);

  // Operation loading states
  const [isSaving, setIsSaving] = useState(false);
  const [isApproving, setIsApproving] = useState(false);
  const [isRejecting, setIsRejecting] = useState(false);
  const [feedbackMessage, setFeedbackMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Map initial AI values and confidences for visual indications
  const fieldConfidences = useMemo(() => {
    const map: Record<string, number> = {};
    for (const f of fields) {
      map[f.fieldPath] = f.confidence;
    }
    return map;
  }, [fields]);

  const aiInitialValues = useMemo(() => {
    const map: Record<string, string | null> = {};
    for (const f of fields) {
      map[f.fieldPath] = f.aiInitialValue ?? null;
    }
    return map;
  }, [fields]);

  // Determine inter-state status based on recipient state code vs place of supply
  const isInterState = useMemo(() => {
    if (!placeOfSupply) return false;
    const clientStateCode = clientGstin ? clientGstin.slice(0, 2) : '';
    return clientStateCode ? placeOfSupply !== clientStateCode : false;
  }, [placeOfSupply, clientGstin]);

  // Client-side live revalidation on input changes
  const liveRevalidation = useMemo(() => {
    return revalidateInvoiceEdits({
      invoice: {
        invoice_no: invoiceNo,
        invoice_date: invoiceDate,
        place_of_supply: placeOfSupply,
        supplier_gstin: supplierGstin,
        buyer_gstin: clientGstin,
        taxable_value: Number(taxableValue) || 0,
        cgst: Number(cgst) || 0,
        sgst: Number(sgst) || 0,
        igst: Number(igst) || 0,
        cess: Number(cess) || 0,
        round_off: Number(roundOff) || 0,
        total: Number(total) || 0,
      },
      line_items: lineItems.map((l) => ({
        line_no: l.lineNo,
        description: l.description,
        hsn_code: l.hsn,
        quantity: l.qty,
        unit_price: l.unitPrice,
        taxable_value: l.taxableValue,
        gst_rate: l.taxRate,
        cgst_amount: l.cgst,
        sgst_amount: l.sgst,
        igst_amount: l.igst,
        cess_amount: l.cess,
        total_amount: l.total,
      })),
      clientContext: {
        gstin: clientGstin || undefined,
      },
    });
  }, [
    invoiceNo,
    invoiceDate,
    placeOfSupply,
    supplierGstin,
    clientGstin,
    taxableValue,
    cgst,
    sgst,
    igst,
    cess,
    roundOff,
    total,
    lineItems,
  ]);

  // Active flags combine live revalidation with server flags
  const activeFlags = hasUnsavedChanges ? liveRevalidation.flags : serverFlags;
  const currentConfidence: number | null = hasUnsavedChanges
    ? liveRevalidation.confidence
    : overallConfidence;

  // Helper to look up active flag message for an editable field
  const getFieldFlagMessage = (fieldName: string): string | undefined => {
    const match = activeFlags.find((f) => {
      if (f.field === fieldName) return true;
      if (fieldName === 'supplier_gstin' && (f.field === 'supplier_gstin' || f.code.includes('gstin'))) return true;
      if (fieldName === 'place_of_supply' && (f.field === 'place_of_supply' || f.code.includes('place_of_supply'))) return true;
      if (fieldName === 'total' && (f.field === 'total' || f.code.includes('arithmetic_mismatch'))) return true;
      return false;
    });
    return match?.message;
  };

  // Build edit patch payload
  const buildPatch = useCallback(() => {
    const supplierChanged =
      supplierName.trim() !== (initialSupplier?.name ?? '').trim() ||
      supplierGstin.trim().toUpperCase() !== (initialSupplier?.gstin ?? '').trim().toUpperCase();

    return {
      supplier_name: supplierName || null,
      supplier_gstin: supplierGstin || null,
      ...(!supplierChanged && initialSupplier?.id ? { supplier_id: initialSupplier.id } : {}),
      invoice_no: invoiceNo,
      invoice_date: invoiceDate,
      place_of_supply: placeOfSupply,
      taxable_value: Number(taxableValue) || 0,
      cgst: Number(cgst) || 0,
      sgst: Number(sgst) || 0,
      igst: Number(igst) || 0,
      cess: Number(cess) || 0,
      round_off: Number(roundOff) || 0,
      total: Number(total) || 0,
      line_items: lineItems.map((l) => ({
        id: l.id,
        line_no: l.lineNo,
        description: l.description,
        hsn_code: l.hsn,
        quantity: l.qty,
        unit: l.unit && l.unit.trim() ? l.unit.trim() : 'NOS',
        unit_price: l.unitPrice,
        taxable_value: l.taxableValue,
        gst_rate: l.taxRate,
        cgst_amount: l.cgst,
        sgst_amount: l.sgst,
        igst_amount: l.igst,
        cess_amount: l.cess,
        total_amount: l.total,
      })),
    };
  }, [
    supplierName,
    supplierGstin,
    initialSupplier,
    invoiceNo,
    invoiceDate,
    placeOfSupply,
    taxableValue,
    cgst,
    sgst,
    igst,
    cess,
    roundOff,
    total,
    lineItems,
  ]);

  // Action: Save Draft
  const handleSaveDraft = useCallback(async () => {
    setIsSaving(true);
    setFeedbackMessage(null);
    try {
      const res = await saveEdits(invoice.id, buildPatch(), version);
      if (!res.success) {
        if (res.conflict) {
          setFeedbackMessage({
            type: 'error',
            text: 'Conflict: This invoice was modified in another session. Please reload to see the latest version.',
          });
        } else {
          setFeedbackMessage({
            type: 'error',
            text: res.error || 'Failed to save invoice draft.',
          });
        }
        return;
      }

      const nextVer = res.version ?? version + 1;
      setVersion(nextVer);
      if (res.flags) setServerFlags(res.flags);
      if (typeof res.confidence === 'number') setOverallConfidence(res.confidence);
      setHasUnsavedChanges(false);
      setFeedbackMessage({
        type: 'success',
        text: `Draft saved successfully (v${nextVer}).`,
      });
    } catch (err) {
      console.error('Error saving draft:', err);
      setFeedbackMessage({
        type: 'error',
        text: 'An unexpected error occurred while saving the draft.',
      });
    } finally {
      setIsSaving(false);
    }
  }, [invoice.id, buildPatch, version]);

  // Action: Approve Bill
  const handleApprove = useCallback(async () => {
    setIsApproving(true);
    setFeedbackMessage(null);
    try {
      let currentVer = version;

      // If unsaved edits exist, save them first
      if (hasUnsavedChanges) {
        const saveRes = await saveEdits(invoice.id, buildPatch(), currentVer);
        if (!saveRes.success) {
          if (saveRes.conflict) {
            setFeedbackMessage({
              type: 'error',
              text: 'Conflict: This invoice was modified in another session. Please reload.',
            });
          } else {
            setFeedbackMessage({
              type: 'error',
              text: saveRes.error || 'Failed to save changes before approval.',
            });
          }
          return;
        }
        currentVer = saveRes.version ?? currentVer + 1;
        setVersion(currentVer);
      }

      // Call approve RPC
      const approveRes = await approve(invoice.id, currentVer);
      if (!approveRes.success) {
        if (approveRes.conflict) {
          setFeedbackMessage({
            type: 'error',
            text: 'Conflict: Concurrency version mismatch. Please reload.',
          });
        } else {
          setFeedbackMessage({
            type: 'error',
            text: approveRes.error || 'Failed to approve invoice.',
          });
        }
        return;
      }

      const newVer = approveRes.version ?? currentVer + 1;
      setVersion(newVer);
      setStatus('approved');
      setHasUnsavedChanges(false);
      setFeedbackMessage({
        type: 'success',
        text: `Bill approved successfully (v${newVer})!`,
      });

      // Auto-advance to next exception after short delay if available
      if (nextDocId) {
        setTimeout(() => {
          router.push(`/app/clients/${clientId}/bills/${nextDocId}`);
        }, 800);
      }
    } catch (err) {
      console.error('Error approving bill:', err);
      setFeedbackMessage({
        type: 'error',
        text: 'An unexpected error occurred while approving the bill.',
      });
    } finally {
      setIsApproving(false);
    }
  }, [hasUnsavedChanges, invoice.id, buildPatch, version, nextDocId, router, clientId]);

  // Action: Reject Bill
  const handleReject = useCallback(
    async (reason: string) => {
      setIsRejecting(true);
      setFeedbackMessage(null);
      try {
        const rejectRes = await reject(invoice.id, reason, version);
        if (!rejectRes.success) {
          if (rejectRes.conflict) {
            setFeedbackMessage({
              type: 'error',
              text: 'Conflict: This invoice was modified in another session. Please reload to see the latest version.',
            });
          } else {
            setFeedbackMessage({
              type: 'error',
              text: rejectRes.error || 'Failed to reject bill.',
            });
          }
          return;
        }

        const newVer = rejectRes.version ?? version + 1;
        setVersion(newVer);
        setStatus('rejected');
        setFeedbackMessage({
          type: 'success',
          text: 'Bill marked as rejected with accountant note.',
        });

        if (nextDocId) {
          setTimeout(() => {
            router.push(`/app/clients/${clientId}/bills/${nextDocId}`);
          }, 800);
        } else {
          setTimeout(() => {
            router.push(`/app/clients/${clientId}/bills?view=exceptions`);
          }, 800);
        }
      } catch (err) {
        console.error('Error rejecting bill:', err);
        setFeedbackMessage({
          type: 'error',
          text: 'An unexpected error occurred while rejecting the bill.',
        });
      } finally {
        setIsRejecting(false);
      }
    },
    [invoice.id, version, nextDocId, router, clientId]
  );

  // Action: Navigate to Next Exception
  const handleNextException = useCallback(() => {
    if (nextDocId) {
      router.push(`/app/clients/${clientId}/bills/${nextDocId}`);
    } else {
      router.push(`/app/clients/${clientId}/bills?view=exceptions`);
    }
  }, [nextDocId, router, clientId]);

  // Action: Accept OCR GSTIN Repair
  const handleAcceptGstinRepair = useCallback(
    (repairedGstin: string) => {
      setSupplierGstin(repairedGstin);
      setHasUnsavedChanges(true);
      setFeedbackMessage({
        type: 'success',
        text: `Applied repaired GSTIN: ${repairedGstin}`,
      });
    },
    []
  );

  // Focus a specific field when clicked in the FlagPanel
  const handleFieldFocus = (fieldName: string) => {
    const el = window.document.querySelector(`[name="${fieldName}"]`) as HTMLInputElement | null;
    if (el) {
      el.focus();
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  // Sync line item changes
  const handleLineItemsChange = (newItems: ReviewLineItem[], summary: LineItemsSummary) => {
    setLineItems(newItems);
    setHasUnsavedChanges(true);
    // Auto-update header tax allocations from line items summary
    setTaxableValue(summary.totalTaxable);
    setCgst(summary.totalCgst);
    setSgst(summary.totalSgst);
    setIgst(summary.totalIgst);
    setCess(summary.totalCess);
    setTotal(summary.grandTotal);
  };

  const badgeStyle = getStatusBadgeStyle(
    (status as 'uploaded' | 'queued' | 'processing' | 'needs_review' | 'done' | 'failed') ?? 'needs_review',
    'accountant'
  );

  const criticalFlags = activeFlags.filter((f) => f.severity === 'critical');
  const canApprove = criticalFlags.length === 0 && status !== 'approved';

  return (
    <div className="space-y-6 pb-24">
      {/* Toast Feedback Banner */}
      {feedbackMessage && (
        <div
          role="alert"
          aria-live="polite"
          className={`p-4 rounded-xl border-2 flex items-center justify-between gap-4 transition-all ${
            feedbackMessage.type === 'success'
              ? 'border-solid border-line bg-surface text-ink'
              : 'border-dashed border-line bg-surface text-ink'
          }`}
        >
          <p className="text-sm font-semibold">{feedbackMessage.text}</p>
          <button
            type="button"
            onClick={() => setFeedbackMessage(null)}
            className="text-xs font-bold uppercase tracking-wider text-muted hover:text-ink px-2 py-1 rounded cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Main Two-Column Workspace */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
        {/* Left Column (7 cols): BillImage with interactive zoom, rotate, and full-screen view */}
        <div className="md:col-span-6 lg:col-span-7 md:sticky md:top-6">
          <BillImage
            src={previewUrl}
            mimeType={docItem.mimeType}
            fileName={docItem.originalName}
          />
        </div>

        {/* Right Column (5 cols): Editable statutory review workspace */}
        <div className="md:col-span-6 lg:col-span-5 space-y-6">
          {/* Header with version badge, status badge, and ConfidenceMark */}
          <section
            aria-label="Bill header status"
            className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-5 rounded-2xl border border-line bg-surface"
          >
            <div className="space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-background border border-line text-ink">
                  v{version}
                </span>
                <span
                  style={{ borderStyle: badgeStyle.borderStyle }}
                  className="inline-flex items-center px-3 py-0.5 rounded text-xs font-bold border-2 border-line bg-background text-ink"
                  title={badgeStyle.description}
                >
                  {badgeStyle.text}
                </span>
                {hasUnsavedChanges && (
                  <span className="text-xs font-semibold text-muted bg-background px-2 py-0.5 rounded border border-dashed border-line">
                    Unsaved edits
                  </span>
                )}
              </div>
              <h2 className="text-lg font-bold tracking-tight text-ink truncate max-w-xs">
                {supplierName || docItem.originalName}
              </h2>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <ConfidenceMark confidence={currentConfidence} size="md" />
            </div>
          </section>

          {/* Supplier History Panel */}
          <section aria-label="Supplier history verification">
            <SupplierHistoryPanel
              history={initialSupplierHistory}
              summary={initialSupplierHistory}
            />
          </section>

          {/* GSTIN Look-alike Repair Hint (if detected) */}
          {liveRevalidation.gstinRepair && (
            <section aria-label="GSTIN OCR repair">
              <GstinRepairHint
                currentGstin={supplierGstin}
                suggestedGstin={liveRevalidation.gstinRepair.suggested}
                onAccept={handleAcceptGstinRepair}
              />
            </section>
          )}

          {/* Editable Header Fields */}
          <section
            aria-label="Editable invoice fields"
            className="p-5 rounded-2xl border border-line bg-surface space-y-4"
          >
            <div className="border-b border-line pb-3">
              <h3 className="text-base font-bold text-ink">Invoice Details</h3>
              <p className="text-xs text-muted">
                Edit and verify extracted header metadata. Press Tab to move between fields.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <EditableField
                label="Supplier Legal / Trade Name"
                name="supplier_name"
                value={supplierName}
                onChange={(val) => {
                  setSupplierName(val);
                  setHasUnsavedChanges(true);
                }}
                confidence={fieldConfidences['supplier_name']}
                aiInitialValue={aiInitialValues['supplier_name']}
                flagMessage={getFieldFlagMessage('supplier_name')}
              />

              <EditableField
                label="Supplier GSTIN"
                name="supplier_gstin"
                value={supplierGstin}
                onChange={(val) => {
                  setSupplierGstin(val.toUpperCase());
                  setHasUnsavedChanges(true);
                }}
                confidence={fieldConfidences['supplier_gstin']}
                aiInitialValue={aiInitialValues['supplier_gstin']}
                flagMessage={getFieldFlagMessage('supplier_gstin')}
                placeholder="27AAAAA0000A1Z5"
              />

              <EditableField
                label="Invoice Number"
                name="invoice_no"
                value={invoiceNo}
                onChange={(val) => {
                  setInvoiceNo(val);
                  setHasUnsavedChanges(true);
                }}
                confidence={fieldConfidences['invoice_no']}
                aiInitialValue={aiInitialValues['invoice_no']}
                flagMessage={getFieldFlagMessage('invoice_no')}
              />

              <EditableField
                label="Invoice Date"
                name="invoice_date"
                type="date"
                value={invoiceDate}
                onChange={(val) => {
                  setInvoiceDate(val);
                  setHasUnsavedChanges(true);
                }}
                confidence={fieldConfidences['invoice_date']}
                aiInitialValue={aiInitialValues['invoice_date']}
                flagMessage={getFieldFlagMessage('invoice_date')}
              />

              <EditableField
                label="Place of Supply (State Code)"
                name="place_of_supply"
                value={placeOfSupply}
                onChange={(val) => {
                  setPlaceOfSupply(val);
                  setHasUnsavedChanges(true);
                }}
                confidence={fieldConfidences['place_of_supply']}
                aiInitialValue={aiInitialValues['place_of_supply']}
                flagMessage={getFieldFlagMessage('place_of_supply')}
                placeholder="27"
              />

              <EditableField
                label="Taxable Value (₹)"
                name="taxable_value"
                type="number"
                prefix="₹"
                step="0.01"
                value={taxableValue}
                onChange={(val) => {
                  setTaxableValue(Number(val) || 0);
                  setHasUnsavedChanges(true);
                }}
                confidence={fieldConfidences['taxable_value']}
                aiInitialValue={aiInitialValues['taxable_value']}
                flagMessage={getFieldFlagMessage('taxable_value')}
              />

              <EditableField
                label="CGST (₹)"
                name="cgst"
                type="number"
                prefix="₹"
                step="0.01"
                value={cgst}
                disabled={isInterState}
                onChange={(val) => {
                  setCgst(Number(val) || 0);
                  setHasUnsavedChanges(true);
                }}
                confidence={fieldConfidences['cgst']}
                aiInitialValue={aiInitialValues['cgst']}
                flagMessage={getFieldFlagMessage('cgst')}
              />

              <EditableField
                label="SGST (₹)"
                name="sgst"
                type="number"
                prefix="₹"
                step="0.01"
                value={sgst}
                disabled={isInterState}
                onChange={(val) => {
                  setSgst(Number(val) || 0);
                  setHasUnsavedChanges(true);
                }}
                confidence={fieldConfidences['sgst']}
                aiInitialValue={aiInitialValues['sgst']}
                flagMessage={getFieldFlagMessage('sgst')}
              />

              <EditableField
                label="IGST (₹)"
                name="igst"
                type="number"
                prefix="₹"
                step="0.01"
                value={igst}
                disabled={!isInterState}
                onChange={(val) => {
                  setIgst(Number(val) || 0);
                  setHasUnsavedChanges(true);
                }}
                confidence={fieldConfidences['igst']}
                aiInitialValue={aiInitialValues['igst']}
                flagMessage={getFieldFlagMessage('igst')}
              />

              <EditableField
                label="Cess (₹)"
                name="cess"
                type="number"
                prefix="₹"
                step="0.01"
                value={cess}
                onChange={(val) => {
                  setCess(Number(val) || 0);
                  setHasUnsavedChanges(true);
                }}
                confidence={fieldConfidences['cess']}
                aiInitialValue={aiInitialValues['cess']}
                flagMessage={getFieldFlagMessage('cess')}
              />

              <EditableField
                label="Round Off (₹)"
                name="round_off"
                type="number"
                prefix="₹"
                step="0.01"
                value={roundOff}
                onChange={(val) => {
                  setRoundOff(Number(val) || 0);
                  setHasUnsavedChanges(true);
                }}
                confidence={fieldConfidences['round_off']}
                aiInitialValue={aiInitialValues['round_off']}
                flagMessage={getFieldFlagMessage('round_off')}
              />

              <EditableField
                label="Grand Total (₹)"
                name="total"
                type="number"
                prefix="₹"
                step="0.01"
                value={total}
                onChange={(val) => {
                  setTotal(Number(val) || 0);
                  setHasUnsavedChanges(true);
                }}
                confidence={fieldConfidences['total']}
                aiInitialValue={aiInitialValues['total']}
                flagMessage={getFieldFlagMessage('total')}
              />
            </div>
          </section>

          {/* Line Items Editor */}
          <section aria-label="Itemized line items">
            <LineItemsEditor
              items={lineItems}
              onChange={handleLineItemsChange}
              isInterState={isInterState}
            />
          </section>

          {/* Validation & Statutory Flags Panel */}
          <section aria-label="Validation flags">
            <FlagPanel
              flags={activeFlags}
              onFieldClick={handleFieldFocus}
              role="accountant"
            />
          </section>
        </div>
      </div>

      {/* Pinned Bottom Approve Bar */}
      <ApproveBar
        version={version}
        onApprove={handleApprove}
        onReject={handleReject}
        onSaveDraft={handleSaveDraft}
        onNextException={handleNextException}
        hasNextException={Boolean(nextDocId)}
        isSaving={isSaving}
        isApproving={isApproving}
        isRejecting={isRejecting}
        canApprove={canApprove}
        criticalFlagsCount={criticalFlags.length}
      />
    </div>
  );
}

export default ReviewWorkspace;
