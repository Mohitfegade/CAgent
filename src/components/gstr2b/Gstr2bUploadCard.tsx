'use client';

import { useState, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { importGstr2bFileDirect, type ImportGstr2bResult } from '@/lib/gstr2b/import';
import {
  inspectGstr2bCsv,
  type ColumnMapping,
  type CsvInspectionResult,
} from '@/lib/gstr2b/parse-csv';
import { parseGstr2bJson, type IgnoredGstr2bSection } from '@/lib/gstr2b/parse-json';

const MAX_IMPORT_BYTES = 5 * 1024 * 1024; // 5 MB

const CSV_MAPPING_FIELDS: Array<{
  key: keyof ColumnMapping;
  label: string;
  required?: boolean;
}> = [
  { key: 'supplier_gstin', label: 'Supplier GSTIN', required: true },
  { key: 'doc_no', label: 'Invoice / Note No', required: true },
  { key: 'doc_date', label: 'Document Date', required: true },
  { key: 'taxable_value', label: 'Taxable Value' },
  { key: 'supplier_name', label: 'Supplier Name' },
  { key: 'doc_type', label: 'Document Type (INV/CRN)' },
  { key: 'cgst', label: 'CGST Amount' },
  { key: 'sgst', label: 'SGST Amount' },
  { key: 'igst', label: 'IGST Amount' },
  { key: 'cess', label: 'Cess Amount' },
  { key: 'ims_action', label: 'IMS Action' },
  { key: 'recipient_gstin', label: 'Recipient GSTIN' },
];

function formatIgnoredSectionLabel(section: string): string {
  const lower = section.toLowerCase();
  if (lower.includes('unavl')) {
    return `Unavailable (${section.toUpperCase()})`;
  }
  return section.toUpperCase();
}

function IgnoredSectionsNotice({ sections }: { sections: IgnoredGstr2bSection[] }) {
  if (sections.length === 0) return null;

  return (
    <div
      role="status"
      className="p-4 rounded-lg border border-line bg-background space-y-2 text-xs text-ink"
    >
      <p className="font-semibold text-ink">
        Unsupported or unavailable sections skipped:
      </p>
      <ul className="space-y-1.5 list-disc pl-5">
        {sections.map((item) => (
          <li key={item.section} className="leading-relaxed">
            <span className="font-semibold font-mono">
              {formatIgnoredSectionLabel(item.section)}: {item.count} skipped
            </span>
            <span className="text-muted"> — {item.reason}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

interface Gstr2bUploadCardProps {
  clientId: string;
  clientGstin: string;
  defaultReturnPeriod?: string;
  onSuccess?: (res: ImportGstr2bResult) => void;
}

export function Gstr2bUploadCard({
  clientId,
  clientGstin,
  defaultReturnPeriod,
  onSuccess,
}: Gstr2bUploadCardProps) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [returnPeriod, setReturnPeriod] = useState(defaultReturnPeriod ?? '');

  const [csvInspection, setCsvInspection] = useState<CsvInspectionResult | null>(null);
  const [columnMapping, setColumnMapping] = useState<Partial<ColumnMapping>>({});
  const [jsonIgnoredPreview, setJsonIgnoredPreview] = useState<IgnoredGstr2bSection[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [mismatchWarning, setMismatchWarning] = useState<{
    clientGstin: string;
    fileGstin: string;
  } | null>(null);
  const [lastResult, setLastResult] = useState<ImportGstr2bResult | null>(null);

  const handleMappingChange = (field: keyof ColumnMapping, value: string) => {
    setErrorMessage(null);
    setMismatchWarning(null);
    setColumnMapping((prev) => ({
      ...prev,
      [field]: value,
    }));
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setErrorMessage(null);
    setMismatchWarning(null);
    setLastResult(null);
    setCsvInspection(null);
    setColumnMapping({});
    setJsonIgnoredPreview([]);

    const files = e.target.files;
    if (!files || files.length === 0) {
      setSelectedFile(null);
      return;
    }

    const file = files[0];
    const name = file.name.toLowerCase();

    if (
      !name.endsWith('.json') &&
      !name.endsWith('.csv') &&
      !name.endsWith('.tsv') &&
      !name.endsWith('.txt')
    ) {
      setErrorMessage('Please select a valid GSTR-2B JSON file or an IMS CSV spreadsheet.');
      setSelectedFile(null);
      return;
    }

    if (file.size > MAX_IMPORT_BYTES) {
      setErrorMessage('File exceeds the 5 MB upload limit for GSTR-2B imports.');
      setSelectedFile(null);
      return;
    }

    setSelectedFile(file);

    // Inspect CSV columns or JSON unsupported sections client-side
    if (name.endsWith('.csv') || name.endsWith('.tsv') || name.endsWith('.txt')) {
      try {
        const text = await file.text();
        const inspection = inspectGstr2bCsv(text);
        setCsvInspection(inspection);

        const headerSet = new Set(inspection.headers);
        const initialMapping: Partial<ColumnMapping> = {};
        for (const field of CSV_MAPPING_FIELDS) {
          const detected = inspection.detectedMapping[field.key];
          initialMapping[field.key] = detected && headerSet.has(detected) ? detected : '';
        }
        setColumnMapping(initialMapping);
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : 'Could not read CSV headers.');
      }
    } else if (name.endsWith('.json')) {
      try {
        const text = await file.text();
        const parsedJson = parseGstr2bJson(text);
        if (parsedJson.ignoredSections.length > 0) {
          setJsonIgnoredPreview(parsedJson.ignoredSections);
        }
      } catch {
        // Server action will emit canonical parse error if submitted
      }
    }
  };

  const handleUpload = async (forceMismatchConfirm = false) => {
    if (!selectedFile || isSubmitting) return;

    if (csvInspection) {
      if (
        !columnMapping.supplier_gstin ||
        !columnMapping.doc_no ||
        !columnMapping.doc_date
      ) {
        setErrorMessage(
          'Please map the required columns: Supplier GSTIN, Invoice / Note No, and Document Date.'
        );
        return;
      }
    }

    setIsSubmitting(true);
    setErrorMessage(null);
    if (!forceMismatchConfirm) {
      setMismatchWarning(null);
    }

    try {
      const formData = new FormData();
      formData.append('file', selectedFile);

      const res = await importGstr2bFileDirect(clientId, formData, {
        overrideReturnPeriod: returnPeriod || undefined,
        confirmRecipientMismatch: forceMismatchConfirm,
        columnMapping: csvInspection ? columnMapping : undefined,
      });

      if (!res.success) {
        if (res.requiresGstinConfirm && res.fileGstin && res.clientGstin) {
          setMismatchWarning({
            clientGstin: res.clientGstin,
            fileGstin: res.fileGstin,
          });
        } else {
          setErrorMessage(res.error || 'Failed to import GSTR-2B file.');
        }
      } else {
        setLastResult(res);
        setSelectedFile(null);
        setCsvInspection(null);
        setColumnMapping({});
        setJsonIgnoredPreview([]);
        if (fileInputRef.current) fileInputRef.current.value = '';
        router.refresh();
        onSuccess?.(res);
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unexpected import error.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="rounded-xl border border-line bg-surface p-6 sm:p-7 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-ink tracking-tight">
            Import GSTR-2B &amp; IMS Ledger
          </h2>
          <p className="text-xs text-muted mt-1">
            Upload official government GSTR-2B JSON or IMS CSV file. Invoices with no action are treated as accepted when GSTR-2B is generated on the 14th.
          </p>
        </div>

        {/* Period Picker */}
        <div className="flex items-center gap-2">
          <label
            htmlFor="period-input"
            className="text-xs font-semibold text-ink uppercase tracking-wider"
          >
            Period (MMYYYY):
          </label>
          <input
            id="period-input"
            type="text"
            maxLength={6}
            value={returnPeriod}
            onChange={(e) => setReturnPeriod(e.target.value.trim())}
            placeholder="042026"
            className="w-28 min-h-[48px] px-3 py-2 text-sm font-mono text-center bg-background border border-line rounded-lg text-ink focus:outline-none focus:ring-2 focus:ring-accent"
          />
        </div>
      </div>

      {/* Upload Zone */}
      <div className="border-2 border-dashed border-line rounded-xl p-6 text-center space-y-4 bg-background">
        <input
          ref={fileInputRef}
          type="file"
          accept=".json,.csv,.tsv,.txt"
          onChange={handleFileChange}
          className="hidden"
          id="gstr2b-file-picker"
        />

        <div className="space-y-2">
          <label
            htmlFor="gstr2b-file-picker"
            className="inline-flex items-center justify-center min-h-[48px] px-6 py-2.5 rounded-lg bg-surface border border-line text-sm font-semibold text-ink hover:bg-background cursor-pointer transition-colors focus-within:ring-2 focus-within:ring-accent"
          >
            {selectedFile ? 'Change Selected File' : 'Select GSTR-2B JSON or CSV File'}
          </label>
          <p className="text-xs text-muted">
            Supports official GST Portal GSTR-2B JSON and IMS Ledger CSV dumps for {clientGstin} (Max 5 MB).
          </p>
        </div>

        {selectedFile && (
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-surface border border-line text-xs font-mono text-ink">
            <span>{selectedFile.name}</span>
            <span className="text-muted">({(selectedFile.size / 1024).toFixed(1)} KB)</span>
          </div>
        )}
      </div>

      {/* JSON Ignored Sections Pre-Import Notice */}
      {jsonIgnoredPreview.length > 0 && (
        <IgnoredSectionsNotice sections={jsonIgnoredPreview} />
      )}

      {/* Interactive CSV Column Mapping */}
      {csvInspection && (
        <div className="p-4 sm:p-5 rounded-xl bg-background border border-line space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-bold text-ink uppercase tracking-wider">
                Confirm CSV Column Mapping
              </h3>
              <p className="text-xs text-muted mt-0.5">
                Verify or adjust how your spreadsheet columns map to GST Saathi fields before importing.
              </p>
            </div>
            <span className="text-xs font-mono text-muted">
              Auto-match: {(csvInspection.confidence * 100).toFixed(0)}%
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {CSV_MAPPING_FIELDS.map((field) => (
              <div key={field.key} className="space-y-1">
                <label
                  htmlFor={`csv-map-${field.key}`}
                  className="block text-xs font-medium text-ink"
                >
                  {field.label}{' '}
                  {field.required && <span className="text-muted">(Required)</span>}
                </label>
                <select
                  id={`csv-map-${field.key}`}
                  value={columnMapping[field.key] ?? ''}
                  onChange={(e) => handleMappingChange(field.key, e.target.value)}
                  className="w-full min-h-[48px] px-3 py-2 rounded-lg border border-line bg-surface text-xs font-mono text-ink focus:outline-none focus:ring-2 focus:ring-accent"
                >
                  <option value="">
                    {field.required ? '-- Select column --' : '-- Not mapped --'}
                  </option>
                  {csvInspection.headers.map((header) => (
                    <option key={header} value={header}>
                      {header}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>

          {csvInspection.sampleRows.length > 0 && (
            <div className="pt-2 border-t border-line space-y-2">
              <span className="text-xs font-semibold text-muted block">
                First Row Preview:
              </span>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs font-mono">
                <div className="p-2 rounded bg-surface border border-line truncate">
                  <span className="text-muted block">Supplier GSTIN</span>
                  <span className="text-ink font-semibold">
                    {columnMapping.supplier_gstin
                      ? csvInspection.sampleRows[0][columnMapping.supplier_gstin] || '—'
                      : '—'}
                  </span>
                </div>
                <div className="p-2 rounded bg-surface border border-line truncate">
                  <span className="text-muted block">Invoice No</span>
                  <span className="text-ink font-semibold">
                    {columnMapping.doc_no
                      ? csvInspection.sampleRows[0][columnMapping.doc_no] || '—'
                      : '—'}
                  </span>
                </div>
                <div className="p-2 rounded bg-surface border border-line truncate">
                  <span className="text-muted block">Date</span>
                  <span className="text-ink font-semibold">
                    {columnMapping.doc_date
                      ? csvInspection.sampleRows[0][columnMapping.doc_date] || '—'
                      : '—'}
                  </span>
                </div>
                <div className="p-2 rounded bg-surface border border-line truncate">
                  <span className="text-muted block">Recipient GSTIN</span>
                  <span className="text-ink font-semibold">
                    {columnMapping.recipient_gstin
                      ? csvInspection.sampleRows[0][columnMapping.recipient_gstin] || '—'
                      : 'Not mapped'}
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* GSTIN Mismatch Warning Dialog */}
      {mismatchWarning && (
        <div
          role="alert"
          className="p-4 rounded-xl border-2 border-solid border-ink bg-background space-y-3"
        >
          <div className="space-y-1">
            <h3 className="text-sm font-bold text-ink">
              Action required: Recipient GSTIN Mismatch
            </h3>
            <p className="text-xs text-ink leading-relaxed">
              The uploaded file lists recipient GSTIN{' '}
              <strong className="font-mono">{mismatchWarning.fileGstin}</strong>, which does not match client GSTIN{' '}
              <strong className="font-mono">{mismatchWarning.clientGstin}</strong>.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => handleUpload(true)}
              disabled={isSubmitting}
              className="min-h-[48px] px-5 rounded-lg bg-ink text-background text-xs font-semibold hover:opacity-90 transition-opacity"
            >
              {isSubmitting ? 'Importing...' : 'Confirm & Import Anyway'}
            </button>
            <button
              type="button"
              onClick={() => setMismatchWarning(null)}
              className="min-h-[48px] px-4 rounded-lg border border-line bg-surface text-xs font-semibold text-ink hover:bg-background"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Error Message */}
      {errorMessage && (
        <div
          role="alert"
          className="p-4 rounded-lg bg-background border border-ink text-xs font-medium text-ink"
        >
          {errorMessage}
        </div>
      )}

      {/* Action CTA */}
      {selectedFile && !mismatchWarning && (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => handleUpload(false)}
            disabled={isSubmitting}
            className="inline-flex items-center justify-center min-h-[48px] px-6 py-2.5 rounded-lg bg-accent text-on-accent hover:bg-accent-hover text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-50"
          >
            {isSubmitting ? 'Processing Import...' : 'Import GSTR-2B Records'}
          </button>
        </div>
      )}

      {/* Success Summary Card */}
      {lastResult && lastResult.summary && (
        <div className="p-5 rounded-xl border border-line bg-background space-y-4">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold text-ink">
                Import Completed Successfully
              </span>
              {lastResult.isRecompute && (
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border border-dashed border-ink bg-surface text-ink">
                  Recomputed file
                </span>
              )}
            </div>
            <span className="text-xs font-mono text-muted">
              Period {lastResult.returnPeriodFp}
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
            <div className="p-3 rounded-lg border border-line bg-surface">
              <span className="text-muted block">Total Records:</span>
              <span className="text-base font-bold text-ink block mt-0.5">
                {lastResult.summary.totalRecords}
              </span>
            </div>
            <div className="p-3 rounded-lg border border-line bg-surface">
              <span className="text-muted block">B2B Invoices:</span>
              <span className="text-base font-bold text-ink block mt-0.5">
                {lastResult.summary.b2bCount}
              </span>
            </div>
            <div className="p-3 rounded-lg border border-line bg-surface">
              <span className="text-muted block">Credit Notes:</span>
              <span className="text-base font-bold text-ink block mt-0.5">
                {lastResult.summary.cdnrCount}
              </span>
            </div>
            <div className="p-3 rounded-lg border border-line bg-surface">
              <span className="text-muted block">Net Taxable:</span>
              <span className="text-base font-bold text-ink block mt-0.5">
                ₹{lastResult.summary.totalTaxable.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </span>
            </div>
          </div>

          {lastResult.ignoredSections && lastResult.ignoredSections.length > 0 && (
            <IgnoredSectionsNotice sections={lastResult.ignoredSections} />
          )}

          {lastResult.storageWarning && (
            <div
              role="status"
              className="p-3.5 rounded-lg border border-dashed border-ink bg-surface text-xs text-ink"
            >
              <span className="font-semibold">Storage notice: </span>
              <span>{lastResult.storageWarning}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
