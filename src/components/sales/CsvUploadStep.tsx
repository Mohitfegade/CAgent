'use client';

import React, { useState } from 'react';

interface CsvUploadStepProps {
  csvText: string;
  onCsvChange: (text: string) => void;
  onNext: () => void;
}

const SAMPLE_CSV = `invoice_no,invoice_date,buyer_gstin,buyer_name,place_of_supply,taxable_value,tax_rate,hsn,doc_type
INV/2026/101,15/04/2026,27AAPFU0939F1ZV,Shree Ganesh Retailers,27,25000,18,4820,tax_invoice
INV/2026/102,16/04/2026,24AAACB2212M1Z8,Gujarat Paper Mart,24,18000,18,4820,tax_invoice
INV/2026/103,18/04/2026,,Walk-in Customer (B2C),27,3500,12,9609,tax_invoice
INV/2026/104,20/04/2026,29AAAAA0000A1ZY,Karnataka Book Store,29,12000,0,4901,tax_invoice
CN/2026/051,22/04/2026,27AAPFU0939F1ZV,Shree Ganesh Retailers,27,4000,18,4820,credit_note`;

export function CsvUploadStep({ csvText, onCsvChange, onNext }: CsvUploadStepProps) {
  const [dragActive, setDragActive] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleFileUpload = (file: File) => {
    if (!file.name.endsWith('.csv') && !file.name.endsWith('.txt')) {
      setError('Please upload a .csv or .txt file.');
      return;
    }
    setError(null);
    const reader = new FileReader();
    reader.onload = (e) => {
      const text = e.target?.result;
      if (typeof text === 'string') {
        onCsvChange(text);
      }
    };
    reader.onerror = () => {
      setError('Failed to read the file. Please try pasting the CSV text instead.');
    };
    reader.readAsText(file);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleFileUpload(e.dataTransfer.files[0]);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      handleFileUpload(e.target.files[0]);
    }
  };

  const handleLoadSample = () => {
    setError(null);
    onCsvChange(SAMPLE_CSV);
  };

  const handleProceed = () => {
    if (!csvText || !csvText.trim()) {
      setError('Please select a CSV file or paste CSV text before proceeding.');
      return;
    }
    setError(null);
    onNext();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-line pb-4">
        <div>
          <h3 className="text-base font-semibold text-ink">Step 1: Upload Sales CSV</h3>
          <p className="text-xs text-muted mt-0.5">
            Upload your sales register exported from Tally, Busy, Excel, or custom billing software.
          </p>
        </div>
        <button
          type="button"
          onClick={handleLoadSample}
          className="inline-flex items-center justify-center min-h-[48px] px-4 py-2 text-xs font-semibold rounded-lg border border-line bg-surface text-ink hover:bg-background transition-colors focus-visible:ring-2 focus-visible:ring-accent"
        >
          Load Sample Data
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="p-3 text-xs rounded-lg border border-line bg-surface text-ink"
        >
          {error}
        </div>
      )}

      {/* File Dropzone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={handleDrop}
        className={`border-2 border-dashed rounded-lg p-8 text-center transition-colors ${
          dragActive ? 'border-accent bg-surface' : 'border-line bg-surface/50 hover:bg-surface'
        }`}
      >
        <div className="max-w-md mx-auto space-y-3">
          <div className="text-sm font-semibold text-ink">
            Drag and drop your sales CSV here
          </div>
          <p className="text-xs text-muted">
            Supports standard CSV files (.csv or .txt). Comma-separated with column headers.
          </p>
          <div>
            <label className="inline-flex items-center justify-center min-h-[48px] px-5 py-2.5 text-xs font-semibold rounded-lg border border-line bg-surface text-ink hover:bg-background cursor-pointer transition-colors focus-within:ring-2 focus-within:ring-accent">
              <span>Choose File</span>
              <input
                type="file"
                accept=".csv,text/csv,text/plain"
                onChange={handleFileChange}
                className="sr-only"
              />
            </label>
          </div>
        </div>
      </div>

      {/* Text Area for Direct Paste */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <label htmlFor="csv-paste-textarea" className="text-xs font-semibold text-ink">
            Or paste CSV content directly:
          </label>
          {csvText && (
            <button
              type="button"
              onClick={() => onCsvChange('')}
              className="text-xs text-muted hover:text-ink underline"
            >
              Clear
            </button>
          )}
        </div>
        <textarea
          id="csv-paste-textarea"
          value={csvText}
          onChange={(e) => {
            setError(null);
            onCsvChange(e.target.value);
          }}
          rows={7}
          placeholder="invoice_no,invoice_date,buyer_gstin,buyer_name,place_of_supply,taxable_value,tax_rate&#10;INV-001,15/04/2026,27AAPFU0939F1ZV,Acme Corp,27,10000,18"
          className="w-full font-mono text-xs p-3 rounded-lg border border-line bg-surface text-ink focus:outline-none focus:ring-2 focus:ring-accent"
        />
      </div>

      {/* Next Button */}
      <div className="flex justify-end pt-2">
        <button
          type="button"
          onClick={handleProceed}
          className="inline-flex items-center justify-center min-h-[48px] px-6 py-2.5 text-xs font-semibold rounded-lg bg-accent text-on-accent hover:bg-accent-hover transition-colors focus-visible:ring-2 focus-visible:ring-accent"
        >
          Continue to Column Mapping →
        </button>
      </div>
    </div>
  );
}
