#!/usr/bin/env node

/**
 * gen-synthetic.mjs
 *
 * Generates:
 * 1. 500-row official portal shape GSTR-2B JSON (`supabase/fixtures/synthetic/gstr2b_portal_042026.json`)
 * 2. Perturbed inward purchase register (`supabase/fixtures/synthetic/purchase_register_042026.json`)
 *    with realistic real-world defects:
 *    - Format variations (e.g. 25-26/089 vs 2526/089)
 *    - O/0 typographical swaps
 *    - +-Rs 0.50 - 2.50 rounding errors
 *    - Inward invoices missing in GSTR-2B (supplier did not file)
 *    - GSTR-2B records missing in books (goods in transit / not recorded)
 *    - Duplicates in purchase register
 *    - Credit notes with sign inversion
 * 3. Ground truth defects manifest (`supabase/fixtures/synthetic/defects_manifest.json`)
 *    for multi-pass reconciliation precision, recall, and F1 evaluation.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const outDir = path.resolve(rootDir, 'supabase', 'fixtures', 'synthetic');

const GSTIN_CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';

/**
 * Computes official GSTN Luhn mod-36 checksum.
 */
export function calculateGstinChecksum(first14) {
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const char = first14[i];
    const val = GSTIN_CHARS.indexOf(char);
    if (val === -1) throw new Error(`Invalid char ${char}`);
    const factor = i % 2 === 0 ? 1 : 2;
    const product = val * factor;
    const quotient = Math.floor(product / 36);
    const remainder = product % 36;
    sum += quotient + remainder;
  }
  const checkDigit = (36 - (sum % 36)) % 36;
  return GSTIN_CHARS[checkDigit];
}

export function generateFakeGstin(stateCode, panLetters, panDigits, panLastChar) {
  const pan = `${panLetters}${String(panDigits).padStart(4, '0')}${panLastChar}`;
  const first14 = `${stateCode}${pan}1Z`;
  const checksum = calculateGstinChecksum(first14);
  return `${first14}${checksum}`;
}

// Fixed fake vendor registry with 100% valid checksums
const VENDORS = [
  { gstin: generateFakeGstin('27', 'AAPFU', 9391, 'F'), name: 'National Paper Mills Ltd', state: '27' },
  { gstin: generateFakeGstin('27', 'AAGCB', 2221, 'C'), name: 'Apex Stationery & Supplies', state: '27' },
  { gstin: generateFakeGstin('27', 'BBMPK', 1234, 'A'), name: 'Bharat Packaging Solutions', state: '27' },
  { gstin: generateFakeGstin('27', 'CCDPK', 5678, 'B'), name: 'Chitale Dairy & Agro', state: '27' },
  { gstin: generateFakeGstin('24', 'DDEPK', 9012, 'C'), name: 'Gujarat Print & Pack Hub', state: '24' },
  { gstin: generateFakeGstin('29', 'EEFPK', 3456, 'D'), name: 'Bangalore Tech Consumables', state: '29' },
  { gstin: generateFakeGstin('07', 'FFGPK', 7890, 'E'), name: 'Delhi Wholesale Depot', state: '07' },
  { gstin: generateFakeGstin('33', 'GGHPK', 2345, 'F'), name: 'Chennai Industrial Inks', state: '33' },
  { gstin: generateFakeGstin('27', 'HHIPK', 6789, 'G'), name: 'Mumbai Express Cartons', state: '27' },
  { gstin: generateFakeGstin('27', 'IIJPK', 1122, 'H'), name: 'Kalyan Logistics & Trade', state: '27' },
  { gstin: generateFakeGstin('27', 'JJKPK', 3344, 'I'), name: 'Saraswati Offset Printers', state: '27' },
  { gstin: generateFakeGstin('27', 'KKLPK', 5566, 'J'), name: 'Modern Book Bindery', state: '27' },
];

const RECIPIENT_GSTIN = '27AAPFU0939F1ZV'; // Alpha Client Ltd
const RETURN_PERIOD_FP = '042026';
const GENERATED_ON = '14-05-2026';

export function generateSyntheticDataset() {
  const gstr2bB2bSuppliers = new Map();
  const gstr2bCdnrSuppliers = new Map();

  const manifest = {
    generated_at: new Date().toISOString(),
    return_period: RETURN_PERIOD_FP,
    recipient_gstin: RECIPIENT_GSTIN,
    total_gstr2b_invoices: 450,
    total_gstr2b_credit_notes: 50,
    total_gstr2b_records: 500,
    categories: {
      exact_match: 350,
      format_variant: 40,
      char_swap_o0: 25,
      rounding_diff: 20,
      missing_in_2b: 25,
      missing_in_books: 25,
      duplicate_in_books: 15,
      credit_notes: 50,
    },
    items: [],
  };

  const purchaseRegister = [];

  let invoiceSeq = 1000;
  let creditNoteSeq = 500;

  // Helper to add record to GSTR-2B maps
  function addGstr2bInv(vendor, invObj) {
    if (!gstr2bB2bSuppliers.has(vendor.gstin)) {
      gstr2bB2bSuppliers.set(vendor.gstin, {
        ctin: vendor.gstin,
        trdnm: vendor.name,
        supfildt: '11-05-2026',
        inv: [],
      });
    }
    gstr2bB2bSuppliers.get(vendor.gstin).inv.push(invObj);
  }

  function addGstr2bNote(vendor, ntObj) {
    if (!gstr2bCdnrSuppliers.has(vendor.gstin)) {
      gstr2bCdnrSuppliers.set(vendor.gstin, {
        ctin: vendor.gstin,
        trdnm: vendor.name,
        supfildt: '11-05-2026',
        nt: [],
      });
    }
    gstr2bCdnrSuppliers.get(vendor.gstin).nt.push(ntObj);
  }

  // 1. Generate 350 Exact Match Pairs
  for (let i = 0; i < 350; i++) {
    invoiceSeq++;
    const vendor = VENDORS[i % VENDORS.length];
    const docNo = `INV-2026-${invoiceSeq}`;
    const day = ((i % 28) + 1).toString().padStart(2, '0');
    const docDate = `${day}-04-2026`;
    const taxable = 1000 + (i % 20) * 500;
    const isInterState = vendor.state !== '27';
    const rate = 18;
    const igst = isInterState ? Math.round(taxable * 0.18 * 100) / 100 : 0;
    const cgst = !isInterState ? Math.round(taxable * 0.09 * 100) / 100 : 0;
    const sgst = !isInterState ? Math.round(taxable * 0.09 * 100) / 100 : 0;
    const totalTax = igst + cgst + sgst;
    const totalVal = taxable + totalTax;

    addGstr2bInv(vendor, {
      inum: docNo,
      idt: docDate,
      val: totalVal,
      pos: vendor.state,
      rchrg: 'N',
      inv_typ: 'R',
      itcavl: 'Y',
      items: [{ num: 1, txval: taxable, rt: rate, camt: cgst, samt: sgst, iamt: igst, csamt: 0 }],
    });

    purchaseRegister.push({
      supplier_gstin: vendor.gstin,
      supplier_name: vendor.name,
      invoice_no: docNo,
      invoice_date: `2026-04-${day}`,
      taxable_value: taxable,
      cgst,
      sgst,
      igst,
      cess: 0,
      total: totalVal,
      defect_type: 'none',
      expected_pass: 'P1_EXACT',
    });

    manifest.items.push({
      invoice_no: docNo,
      supplier_gstin: vendor.gstin,
      defect_type: 'none',
      expected_pass: 'P1_EXACT',
      taxable,
      tax: totalTax,
    });
  }

  // 2. Generate 40 Format Variants (e.g. 25-26/089 in 2B vs 2526/089 in Books)
  for (let i = 0; i < 40; i++) {
    invoiceSeq++;
    const vendor = VENDORS[(i + 2) % VENDORS.length];
    const numPart = String(i + 1).padStart(3, '0');
    const gstr2bDocNo = `25-26/${numPart}`;
    const booksDocNo = `2526/${numPart}`;
    const day = ((i % 25) + 1).toString().padStart(2, '0');
    const docDate = `${day}-04-2026`;
    const taxable = 2500 + i * 150;
    const isInterState = vendor.state !== '27';
    const igst = isInterState ? Math.round(taxable * 0.18 * 100) / 100 : 0;
    const cgst = !isInterState ? Math.round(taxable * 0.09 * 100) / 100 : 0;
    const sgst = !isInterState ? Math.round(taxable * 0.09 * 100) / 100 : 0;
    const totalVal = taxable + igst + cgst + sgst;

    addGstr2bInv(vendor, {
      inum: gstr2bDocNo,
      idt: docDate,
      val: totalVal,
      pos: vendor.state,
      rchrg: 'N',
      inv_typ: 'R',
      items: [{ num: 1, txval: taxable, rt: 18, camt: cgst, samt: sgst, iamt: igst, csamt: 0 }],
    });

    purchaseRegister.push({
      supplier_gstin: vendor.gstin,
      supplier_name: vendor.name,
      invoice_no: booksDocNo,
      invoice_date: `2026-04-${day}`,
      taxable_value: taxable,
      cgst,
      sgst,
      igst,
      cess: 0,
      total: totalVal,
      defect_type: 'format_variant',
      expected_pass: 'P1_NORMALIZED',
    });

    manifest.items.push({
      gstr2b_no: gstr2bDocNo,
      books_no: booksDocNo,
      supplier_gstin: vendor.gstin,
      defect_type: 'format_variant',
      expected_pass: 'P1_NORMALIZED',
    });
  }

  // 3. Generate 25 O/0 Character Swaps (e.g. INVO88 in Books vs INV088 in 2B)
  for (let i = 0; i < 25; i++) {
    invoiceSeq++;
    const vendor = VENDORS[(i + 4) % VENDORS.length];
    const gstr2bDocNo = `INV0${800 + i}`;
    const booksDocNo = `INVO${800 + i}`; // Letter 'O' instead of digit '0'
    const day = ((i % 20) + 1).toString().padStart(2, '0');
    const docDate = `${day}-04-2026`;
    const taxable = 4000 + i * 200;
    const isInterState = vendor.state !== '27';
    const igst = isInterState ? Math.round(taxable * 0.18 * 100) / 100 : 0;
    const cgst = !isInterState ? Math.round(taxable * 0.09 * 100) / 100 : 0;
    const sgst = !isInterState ? Math.round(taxable * 0.09 * 100) / 100 : 0;
    const totalVal = taxable + igst + cgst + sgst;

    addGstr2bInv(vendor, {
      inum: gstr2bDocNo,
      idt: docDate,
      val: totalVal,
      pos: vendor.state,
      rchrg: 'N',
      items: [{ num: 1, txval: taxable, rt: 18, camt: cgst, samt: sgst, iamt: igst, csamt: 0 }],
    });

    purchaseRegister.push({
      supplier_gstin: vendor.gstin,
      supplier_name: vendor.name,
      invoice_no: booksDocNo,
      invoice_date: `2026-04-${day}`,
      taxable_value: taxable,
      cgst,
      sgst,
      igst,
      cess: 0,
      total: totalVal,
      defect_type: 'char_swap_o0',
      expected_pass: 'P4_FUZZY',
    });

    manifest.items.push({
      gstr2b_no: gstr2bDocNo,
      books_no: booksDocNo,
      supplier_gstin: vendor.gstin,
      defect_type: 'char_swap_o0',
      expected_pass: 'P4_FUZZY',
    });
  }

  // 4. Generate 20 Rounding Differences (+-0.50 to 2.50)
  for (let i = 0; i < 20; i++) {
    invoiceSeq++;
    const vendor = VENDORS[(i + 1) % VENDORS.length];
    const docNo = `INV-RND-${100 + i}`;
    const day = ((i % 15) + 1).toString().padStart(2, '0');
    const docDate = `${day}-04-2026`;
    const baseTaxable = 3000 + i * 100;
    const diff = i % 2 === 0 ? 0.75 : 1.5; // Within or slightly exceeding tolerance
    const gstr2bTaxable = baseTaxable;
    const booksTaxable = baseTaxable + diff;

    const isInterState = vendor.state !== '27';
    const igst = isInterState ? Math.round(gstr2bTaxable * 0.18 * 100) / 100 : 0;
    const cgst = !isInterState ? Math.round(gstr2bTaxable * 0.09 * 100) / 100 : 0;
    const sgst = !isInterState ? Math.round(gstr2bTaxable * 0.09 * 100) / 100 : 0;

    addGstr2bInv(vendor, {
      inum: docNo,
      idt: docDate,
      val: gstr2bTaxable + igst + cgst + sgst,
      pos: vendor.state,
      rchrg: 'N',
      items: [{ num: 1, txval: gstr2bTaxable, rt: 18, camt: cgst, samt: sgst, iamt: igst, csamt: 0 }],
    });

    purchaseRegister.push({
      supplier_gstin: vendor.gstin,
      supplier_name: vendor.name,
      invoice_no: docNo,
      invoice_date: `2026-04-${day}`,
      taxable_value: booksTaxable,
      cgst,
      sgst,
      igst,
      cess: 0,
      total: booksTaxable + igst + cgst + sgst,
      defect_type: 'rounding_diff',
      diff_amount: diff,
      expected_pass: diff <= 1.0 ? 'P2_TOLERANCE' : 'MISMATCH_DIFF',
    });

    manifest.items.push({
      invoice_no: docNo,
      supplier_gstin: vendor.gstin,
      defect_type: 'rounding_diff',
      diff_amount: diff,
      expected_pass: diff <= 1.0 ? 'P2_TOLERANCE' : 'MISMATCH_DIFF',
    });
  }

  // 5. Generate 25 GSTR-2B Only Records (Missing in Books - e.g. supplier billed but goods not received)
  for (let i = 0; i < 25; i++) {
    invoiceSeq++;
    const vendor = VENDORS[(i + 3) % VENDORS.length];
    const docNo = `INV-2B-ONLY-${200 + i}`;
    const day = ((i % 18) + 1).toString().padStart(2, '0');
    const docDate = `${day}-04-2026`;
    const taxable = 5000 + i * 250;
    const isInterState = vendor.state !== '27';
    const igst = isInterState ? Math.round(taxable * 0.18 * 100) / 100 : 0;
    const cgst = !isInterState ? Math.round(taxable * 0.09 * 100) / 100 : 0;
    const sgst = !isInterState ? Math.round(taxable * 0.09 * 100) / 100 : 0;

    addGstr2bInv(vendor, {
      inum: docNo,
      idt: docDate,
      val: taxable + igst + cgst + sgst,
      pos: vendor.state,
      rchrg: 'N',
      items: [{ num: 1, txval: taxable, rt: 18, camt: cgst, samt: sgst, iamt: igst, csamt: 0 }],
    });

    manifest.items.push({
      invoice_no: docNo,
      supplier_gstin: vendor.gstin,
      defect_type: 'missing_in_books',
      expected_pass: 'MISSING_IN_BOOKS',
      expected_suggestion: 'pending',
    });
  }

  // 6. Generate 25 Books Only Records (Missing in 2B - supplier failed to file -> ITC at risk!)
  for (let i = 0; i < 25; i++) {
    const vendor = VENDORS[(i + 5) % VENDORS.length];
    const docNo = `INV-BOOKS-ONLY-${300 + i}`;
    const day = ((i % 20) + 1).toString().padStart(2, '0');
    const taxable = 6000 + i * 300;
    const isInterState = vendor.state !== '27';
    const igst = isInterState ? Math.round(taxable * 0.18 * 100) / 100 : 0;
    const cgst = !isInterState ? Math.round(taxable * 0.09 * 100) / 100 : 0;
    const sgst = !isInterState ? Math.round(taxable * 0.09 * 100) / 100 : 0;
    const totalTax = igst + cgst + sgst;

    purchaseRegister.push({
      supplier_gstin: vendor.gstin,
      supplier_name: vendor.name,
      invoice_no: docNo,
      invoice_date: `2026-04-${day}`,
      taxable_value: taxable,
      cgst,
      sgst,
      igst,
      cess: 0,
      total: taxable + totalTax,
      defect_type: 'missing_in_2b',
      expected_pass: 'MISSING_IN_2B',
      itc_at_risk: totalTax,
    });

    manifest.items.push({
      invoice_no: docNo,
      supplier_gstin: vendor.gstin,
      defect_type: 'missing_in_2b',
      expected_pass: 'MISSING_IN_2B',
      itc_at_risk: totalTax,
    });
  }

  // 7. Generate 15 Duplicate Records in Books (probable duplicate bill entry)
  for (let i = 0; i < 15; i++) {
    const original = purchaseRegister[i * 10];
    purchaseRegister.push({
      ...original,
      defect_type: 'duplicate_in_books',
      expected_pass: 'PROBABLE_DUPLICATE',
    });

    manifest.items.push({
      invoice_no: original.invoice_no,
      supplier_gstin: original.supplier_gstin,
      defect_type: 'duplicate_in_books',
      expected_pass: 'PROBABLE_DUPLICATE',
      expected_suggestion: 'reject',
    });
  }

  // 8. Generate 50 Credit Notes in GSTR-2B (CDNR) & Books
  for (let i = 0; i < 50; i++) {
    creditNoteSeq++;
    const vendor = VENDORS[i % VENDORS.length];
    const docNo = `CN-2026-${creditNoteSeq}`;
    const day = ((i % 24) + 1).toString().padStart(2, '0');
    const docDate = `${day}-04-2026`;
    const taxable = 500 + (i % 10) * 100;
    const isInterState = vendor.state !== '27';
    const igst = isInterState ? Math.round(taxable * 0.18 * 100) / 100 : 0;
    const cgst = !isInterState ? Math.round(taxable * 0.09 * 100) / 100 : 0;
    const sgst = !isInterState ? Math.round(taxable * 0.09 * 100) / 100 : 0;

    addGstr2bNote(vendor, {
      nt_num: docNo,
      nt_dt: docDate,
      val: taxable + igst + cgst + sgst,
      ntty: 'C', // Credit note
      pos: vendor.state,
      rchrg: 'N',
      itcavl: 'Y',
      items: [{ num: 1, txval: taxable, rt: 18, camt: cgst, samt: sgst, iamt: igst, csamt: 0 }],
    });

    purchaseRegister.push({
      supplier_gstin: vendor.gstin,
      supplier_name: vendor.name,
      invoice_no: docNo,
      invoice_date: `2026-04-${day}`,
      doc_type: 'CRN',
      is_credit_note: true,
      taxable_value: -taxable,
      cgst: -cgst,
      sgst: -sgst,
      igst: -igst,
      cess: 0,
      total: -(taxable + igst + cgst + sgst),
      defect_type: 'credit_note',
      expected_pass: 'P1_EXACT',
    });

    manifest.items.push({
      invoice_no: docNo,
      supplier_gstin: vendor.gstin,
      defect_type: 'credit_note',
      expected_pass: 'P1_EXACT',
    });
  }

  // Construct complete portal JSON shape
  const portalJson = {
    data: {
      gstin: RECIPIENT_GSTIN,
      fp: RETURN_PERIOD_FP,
      gen_dt: GENERATED_ON,
      docdata: {
        b2b: Array.from(gstr2bB2bSuppliers.values()),
        cdnr: Array.from(gstr2bCdnrSuppliers.values()),
      },
    },
  };

  return {
    portalJson,
    purchaseRegister,
    manifest,
  };
}

async function main() {
  console.log('[gen-synthetic] Generating synthetic GSTR-2B and purchase register fixtures...');
  fs.mkdirSync(outDir, { recursive: true });

  const { portalJson, purchaseRegister, manifest } = generateSyntheticDataset();

  const gstr2bFile = path.join(outDir, 'gstr2b_portal_042026.json');
  const registerFile = path.join(outDir, 'purchase_register_042026.json');
  const manifestFile = path.join(outDir, 'defects_manifest.json');

  fs.writeFileSync(gstr2bFile, JSON.stringify(portalJson, null, 2), 'utf8');
  fs.writeFileSync(registerFile, JSON.stringify(purchaseRegister, null, 2), 'utf8');
  fs.writeFileSync(manifestFile, JSON.stringify(manifest, null, 2), 'utf8');

  console.log(`[gen-synthetic] Created 500-record portal JSON at: ${gstr2bFile}`);
  console.log(`[gen-synthetic] Created ${purchaseRegister.length}-record purchase register at: ${registerFile}`);
  console.log(`[gen-synthetic] Created ground-truth defects manifest at: ${manifestFile}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error('[gen-synthetic] Fatal error:', err);
    process.exit(1);
  });
}
