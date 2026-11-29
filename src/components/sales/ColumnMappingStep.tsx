'use client';

import React, { useState } from 'react';
import type { SalesTargetField } from '@/lib/sales/import-csv';

interface ColumnMappingStepProps {
  headers: string[];
  sampleRows: string[][];
  mapping: Record<SalesTargetField, string | null>;
  onMappingChange: (mapping: Record<SalesTargetField, string | null>) => void;
  onBack: () => void;
  onNext: () => void;
}

interface TargetFieldDef {
  key: SalesTargetField;
  label: string;
  required: boolean;
  description: string;
}

const TARGET_FIELDS: TargetFieldDef[] = [
  {
    key: 'invoice_no',
    label: 'Invoice Number',
    required: true,
    description: 'Unique bill or invoice identifier (e.g. INV/2026/001)',
  },
  {
    key: 'invoice_date',
    label: 'Invoice Date',
    required: true,
    description: 'Date of supply (DD/MM/YYYY or YYYY-MM-DD)',
  },
  {
    key: 'place_of_supply',
    label: 'Place of Supply',
    required: true,
    description: '2-digit state code or state name (e.g. 27 or Maharashtra)',
  },
  {
    key: 'taxable_value',
    label: 'Taxable Value',
    required: true,
    description: 'Total assessable amount before GST',
  },
  {
    key: 'tax_rate',
    label: 'GST Rate (%)',
    required: true,
    description: 'Statutory GST percentage (e.g. 0, 5, 12, 18, 28)',
  },
  {
    key: 'buyer_gstin',
    label: 'Buyer GSTIN',
    required: false,
    description: '15-character statutory GSTIN (blank for B2C consumer)',
  },
  {
    key: 'buyer_name',
    label: 'Buyer Name',
    required: false,
    description: 'Customer or party trade name',
  },
  {
    key: 'doc_type',
    label: 'Document Type',
    required: false,
    description: 'tax_invoice, credit_note, or debit_note (default tax_invoice)',
  },
  {
    key: 'hsn',
    label: 'HSN / SAC Code',
    required: false,
    description: '2 to 8 digit tariff code for GSTR-1 Table 12',
  },
  {
    key: 'qty',
    label: 'Quantity',
    required: false,
    description: 'Item count or physical quantity',
  },
  {
    key: 'unit',
    label: 'Unit of Measure',
    required: false,
    description: 'UQC code e.g. NOS, KGS, BOX',
  },
];

export function ColumnMappingStep({
  headers,
  sampleRows,
  mapping,
  onMappingChange,
  onBack,
  onNext,
}: ColumnMappingStepProps) {
  const [validationError, setValidationError] = useState<string | null>(null);

  const handleFieldChange = (field: SalesTargetField, selectedHeader: string) => {
    setValidationError(null);
    onMappingChange({
      ...mapping,
      [field]: selectedHeader === '' ? null : selectedHeader,
    });
  };

  const getSampleValuesForHeader = (headerName: string | null): string => {
    if (!headerName) return '—';
    const colIndex = headers.indexOf(headerName);
    if (colIndex === -1) return '—';

    const values = sampleRows
      .slice(0, 2)
      .map((row) => (row[colIndex] ? row[colIndex].trim() : ''))
      .filter(Boolean);

    return values.length > 0 ? values.join(', ') : 'Empty';
  };

  const handleProceed = () => {
    // Validate required fields are mapped
    const missing = TARGET_FIELDS.filter((f) => f.required && !mapping[f.key]);
    if (missing.length > 0) {
      setValidationError(
        `Please map all required columns: ${missing.map((m) => m.label).join(', ')}`
      );
      return;
    }
    setValidationError(null);
    onNext();
  };

  return (
    <div className="space-y-6">
      <div className="border-b border-line pb-4">
        <h3 className="text-base font-semibold text-ink">Step 2: Verify Column Mapping</h3>
        <p className="text-xs text-muted mt-0.5">
          We auto-detected columns based on standard headers. Review and override any mappings below.
        </p>
      </div>

      {validationError && (
        <div
          role="alert"
          className="p-3 text-xs rounded-lg border border-line bg-surface text-ink"
        >
          {validationError}
        </div>
      )}

      {/* Mapping Grid */}
      <div className="border border-line rounded-lg overflow-hidden bg-surface divide-y divide-line">
        {TARGET_FIELDS.map((fieldDef) => {
          const currentMappedHeader = mapping[fieldDef.key] ?? '';
          const sampleText = getSampleValuesForHeader(currentMappedHeader);

          return (
            <div
              key={fieldDef.key}
              className="p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3 hover:bg-background/40 transition-colors"
            >
              <div className="md:w-5/12 space-y-0.5">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-ink">{fieldDef.label}</span>
                  {fieldDef.required ? (
                    <span className="inline-flex items-center px-1.5 py-0.2 rounded text-[10px] font-semibold bg-surface border border-line text-ink">
                      Required
                    </span>
                  ) : (
                    <span className="text-[10px] text-muted">Optional</span>
                  )}
                </div>
                <p className="text-[11px] text-muted">{fieldDef.description}</p>
              </div>

              <div className="md:w-7/12 flex flex-col sm:flex-row sm:items-center gap-3">
                <div className="flex-1">
                  <label htmlFor={`map-${fieldDef.key}`} className="sr-only">
                    Map {fieldDef.label}
                  </label>
                  <select
                    id={`map-${fieldDef.key}`}
                    value={currentMappedHeader}
                    onChange={(e) => handleFieldChange(fieldDef.key, e.target.value)}
                    className="w-full text-xs font-medium py-2 px-3 rounded border border-line bg-background text-ink focus:outline-none focus:ring-2 focus:ring-accent min-h-[44px]"
                  >
                    <option value="">— Select CSV Column —</option>
                    {headers.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:w-44 text-[11px] text-muted truncate">
                  <span className="font-semibold text-ink">Sample:</span> {sampleText}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Navigation Buttons */}
      <div className="flex items-center justify-between pt-2">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center justify-center min-h-[48px] px-5 py-2.5 text-xs font-semibold rounded-lg border border-line bg-surface text-ink hover:bg-background transition-colors focus-visible:ring-2 focus-visible:ring-accent"
        >
          ← Back to Upload
        </button>
        <button
          type="button"
          onClick={handleProceed}
          className="inline-flex items-center justify-center min-h-[48px] px-6 py-2.5 text-xs font-semibold rounded-lg bg-accent text-on-accent hover:bg-accent-hover transition-colors focus-visible:ring-2 focus-visible:ring-accent"
        >
          Validate & Preview →
        </button>
      </div>
    </div>
  );
}
