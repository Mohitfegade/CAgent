'use client';

import React, { useState } from 'react';
import {
  parseCsvText,
  autoDetectColumnMapping,
  parseAndValidateSalesCsv,
  type SalesTargetField,
  type SalesParseResult,
  type SalesImportSummary,
} from '@/lib/sales/import-csv';
import { importSalesCsvAction } from '@/lib/sales/actions';
import { CsvUploadStep } from './CsvUploadStep';
import { ColumnMappingStep } from './ColumnMappingStep';
import { ValidationPreviewStep } from './ValidationPreviewStep';
import { ImportConfirmationStep } from './ImportConfirmationStep';

interface SalesImportWizardProps {
  clientId: string;
  clientGstin: string;
  onSuccess?: () => void;
  onCancel?: () => void;
}

type WizardStep = 1 | 2 | 3 | 4;

export function SalesImportWizard({
  clientId,
  clientGstin,
  onSuccess,
  onCancel,
}: SalesImportWizardProps) {
  const [currentStep, setCurrentStep] = useState<WizardStep>(1);
  const [csvText, setCsvText] = useState('');
  const [headers, setHeaders] = useState<string[]>([]);
  const [sampleRows, setSampleRows] = useState<string[][]>([]);
  const [mapping, setMapping] = useState<Record<SalesTargetField, string | null>>({
    invoice_no: null,
    invoice_date: null,
    buyer_gstin: null,
    buyer_name: null,
    place_of_supply: null,
    taxable_value: null,
    tax_rate: null,
    hsn: null,
    qty: null,
    unit: null,
    doc_type: null,
  });

  const [parseResult, setParseResult] = useState<SalesParseResult | null>(null);
  const [isImporting, setIsImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [insertedCount, setInsertedCount] = useState(0);
  const [lastSummary, setLastSummary] = useState<SalesImportSummary | null>(null);

  // Step 1 -> Step 2
  const handleUploadNext = () => {
    const { headers: parsedHeaders, rows: parsedRows } = parseCsvText(csvText);
    if (parsedHeaders.length === 0) {
      return;
    }
    setHeaders(parsedHeaders);
    setSampleRows(parsedRows.slice(0, 5));

    // Auto-detect mappings
    const detected = autoDetectColumnMapping(parsedHeaders);
    setMapping(detected);

    setCurrentStep(2);
  };

  // Step 2 -> Step 3
  const handleMappingNext = () => {
    // Build userMapping record for fields that are mapped
    const userMapping: Record<string, string> = {};
    for (const [k, v] of Object.entries(mapping)) {
      if (v) {
        userMapping[k] = v;
      }
    }

    const result = parseAndValidateSalesCsv(csvText, {
      clientGstin,
      columnMapping: userMapping,
    });

    setParseResult(result);
    setImportError(null);
    setCurrentStep(3);
  };

  // Step 3 -> Step 4 (Execute Server Action)
  const handleExecuteImport = async () => {
    setIsImporting(true);
    setImportError(null);

    try {
      const userMapping: Record<string, string> = {};
      for (const [k, v] of Object.entries(mapping)) {
        if (v) {
          userMapping[k] = v;
        }
      }

      const res = await importSalesCsvAction(clientId, csvText, userMapping);

      if (!res.success) {
        setImportError(res.error || 'Failed to import CSV invoices');
        setIsImporting(false);
        return;
      }

      setInsertedCount(res.data?.insertedCount ?? 0);
      setLastSummary(res.data?.summary ?? parseResult?.summary ?? null);
      setCurrentStep(4);
      if (onSuccess) {
        onSuccess();
      }
    } catch (err: unknown) {
      setImportError(err instanceof Error ? err.message : 'Import failed');
    } finally {
      setIsImporting(false);
    }
  };

  const handleReset = () => {
    setCurrentStep(1);
    setCsvText('');
    setHeaders([]);
    setSampleRows([]);
    setParseResult(null);
    setImportError(null);
  };

  const stepsList = [
    { num: 1, label: 'Upload CSV' },
    { num: 2, label: 'Map Columns' },
    { num: 3, label: 'Validate & Preview' },
    { num: 4, label: 'Import Summary' },
  ];

  return (
    <div className="border border-line rounded-lg p-5 sm:p-6 bg-surface space-y-6">
      {/* Header & Cancel */}
      <div className="flex items-center justify-between border-b border-line pb-4">
        <div>
          <h2 className="text-lg font-bold text-ink">Sales CSV Import Wizard</h2>
          <p className="text-xs text-muted mt-0.5">
            Automated tax calculation, Luhn Mod-36 checksum verification, and statutory rate enforcement.
          </p>
        </div>
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="text-xs text-muted hover:text-ink min-h-[44px] px-3 py-1"
          >
            Close Wizard
          </button>
        )}
      </div>

      {/* Stepper Navigation */}
      <nav aria-label="Import Progress" className="border-b border-line pb-4">
        <ol className="flex items-center justify-between gap-2 overflow-x-auto">
          {stepsList.map((step) => {
            const isActive = currentStep === step.num;
            const isCompleted = currentStep > step.num;

            return (
              <li
                key={step.num}
                className="flex items-center gap-2 whitespace-nowrap min-h-[44px]"
              >
                <span
                  className={`inline-flex items-center justify-center w-7 h-7 rounded-full text-xs font-bold border transition-colors ${
                    isActive
                      ? 'bg-accent text-on-accent border-accent'
                      : isCompleted
                        ? 'bg-surface text-ink border-ink font-semibold'
                        : 'bg-background text-muted border-line'
                  }`}
                >
                  {isCompleted ? '✓' : step.num}
                </span>
                <span
                  className={`text-xs font-medium ${
                    isActive ? 'text-ink font-semibold' : isCompleted ? 'text-ink' : 'text-muted'
                  }`}
                >
                  {step.label}
                </span>
              </li>
            );
          })}
        </ol>
      </nav>

      {/* Step Contents */}
      {currentStep === 1 && (
        <CsvUploadStep
          csvText={csvText}
          onCsvChange={setCsvText}
          onNext={handleUploadNext}
        />
      )}

      {currentStep === 2 && (
        <ColumnMappingStep
          headers={headers}
          sampleRows={sampleRows}
          mapping={mapping}
          onMappingChange={setMapping}
          onBack={() => setCurrentStep(1)}
          onNext={handleMappingNext}
        />
      )}

      {currentStep === 3 && parseResult && (
        <ValidationPreviewStep
          parseResult={parseResult}
          isImporting={isImporting}
          importError={importError}
          onBack={() => setCurrentStep(2)}
          onImport={handleExecuteImport}
        />
      )}

      {currentStep === 4 && lastSummary && (
        <ImportConfirmationStep
          insertedCount={insertedCount}
          summary={lastSummary}
          onReset={handleReset}
          onViewRegister={() => {
            if (onCancel) {
              onCancel();
            }
          }}
        />
      )}
    </div>
  );
}
