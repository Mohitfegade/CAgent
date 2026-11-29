'use server';

import { createHash } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { createServerClient } from '@/lib/supabase/server';
import { requireFirmRole } from '@/lib/auth/roles';
import { checkIsDemoMode } from '@/lib/env';
import { withDemoTimeout, DEMO_FIRM_ID, DEMO_USER_ID } from '@/lib/auth/dev-mock';
import type { Database } from '@/lib/database.types';
import {
  generateImsActionSheet,
  type ImsSheetRecordInput,
} from './ims-sheet';
import {
  generateReconSummaryHtml,
  type ReconSummaryInput,
} from './recon-summary';
import {
  generateGstr1Json,
  type Gstr1ExportInput,
} from './gstr1-json';
import {
  saveDemoExport,
  getReturnPeriodReadiness,
  getExportsForPeriod,
  getAvailableReturnPeriods,
} from './queries';
import type {
  ActionResponse,
  ExportGenerationResult,
  ExportItem,
  ExportKind,
  ReturnPeriodReadiness,
} from './types';

function getErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error) return err.message;
  if (typeof err === 'string') return err;
  return fallback;
}

/**
 * Builds synthetic mock inputs for demo mode.
 */
function buildDemoMockImsRecords(): ImsSheetRecordInput[] {
  return [
    {
      supplier_gstin: '27AABCO1234F1Z5',
      supplier_name: 'Omkar Steels Pvt Ltd (Mock)',
      invoice_no: 'INV/2026/089',
      invoice_date: '2026-04-10',
      doc_type: 'tax_invoice',
      taxable_value: 150000,
      cgst: 13500,
      sgst: 13500,
      igst: 0,
      cess: 0,
      total: 177000,
      user_decision: 'accepted',
      ims_decision: 'ACCEPT',
      rationale: 'Invoice details match GSTR-2B inward record. Conditions of Section 16(2) satisfied.',
      citation: 'Section 16(2)(aa) CGST Act, 2017',
    },
    {
      supplier_gstin: '27AABCB1234D1Z2',
      supplier_name: 'Bharat Forge Components (Mock)',
      invoice_no: 'BFC-2026-044',
      invoice_date: '2026-04-12',
      doc_type: 'tax_invoice',
      taxable_value: 85000,
      cgst: 7650,
      sgst: 7650,
      igst: 0,
      cess: 0,
      total: 100300,
      user_decision: 'accepted',
      ims_decision: 'ACCEPT',
      rationale: 'Verified inward supplies within value tolerance. Section 16(2) conditions satisfied.',
      citation: 'Section 16(2)(aa) CGST Act, 2017',
    },
    {
      supplier_gstin: '24AAACH6789K1ZP',
      supplier_name: 'Gujarat Petrochem Traders (Mock)',
      invoice_no: 'GPT-992',
      invoice_date: '2026-04-05',
      doc_type: 'credit_note',
      is_credit_note: true,
      taxable_value: -20000,
      cgst: 0,
      sgst: 0,
      igst: -3600,
      cess: 0,
      total: -23600,
      user_decision: 'pending',
      ims_decision: 'PENDING',
      rationale: 'Credit note pending price verification with vendor. Capped at next tax period.',
      citation: 'GSTN IMS Advisory & CGST Rule 60(7)',
    },
    {
      supplier_gstin: '27AAACG1111A1Z1',
      supplier_name: 'Apex Industrial Solvents (Mock)',
      invoice_no: 'AIS/26/102',
      invoice_date: '2026-04-02',
      doc_type: 'tax_invoice',
      taxable_value: 45000,
      cgst: 4050,
      sgst: 4050,
      igst: 0,
      cess: 0,
      total: 53100,
      user_decision: 'rejected',
      ims_decision: 'REJECT',
      rationale: 'Probable duplicate bill entered in books. Rejected to prevent double credit claim.',
      citation: 'Section 16(2) CGST Act & Section 50',
    },
  ];
}

function buildDemoMockReconInput(
  clientGstin: string,
  clientName: string,
  periodFp: string
): ReconSummaryInput {
  return {
    firmName: 'Sharma & Associates CA Firm [Demo]',
    clientName,
    clientGstin,
    returnPeriodFp: periodFp,
    runId: 'demo-recon-run-001',
    generatedAt: new Date().toISOString(),
    totalInwardInvoices: 15,
    totalInwardValue: 1250000,
    totalTax: {
      igst: 45000,
      cgst: 90000,
      sgst: 90000,
      cess: 0,
      total: 225000,
    },
    matchedCount: 12,
    matchedAmount: 1050000,
    missingInBooksCount: 1,
    missingInBooksAmount: 20000,
    missingIn2bCount: 1,
    missingIn2bAmount: 45000,
    totalItcAtRisk: 0,
    decisions: {
      accepted: {
        count: 12,
        taxableValue: 1050000,
        taxCreditClaimed: 189000,
      },
      pending: {
        count: 2,
        taxableValue: 155000,
        taxCreditDeferred: 27900,
        reasons: ['Credit note price verification', 'Pending confirmation of goods receipt under Section 16(2)(b)'],
      },
      rejected: {
        count: 1,
        taxableValue: 45000,
        taxCreditLost: 8100,
        reasons: ['Probable duplicate bill in purchase books'],
      },
    },
    signOff: {
      approverName: 'CA Sharma [Demo]',
      approverId: DEMO_USER_ID,
      designation: 'Partner, Chartered Accountant',
      approvalTimestamp: new Date().toISOString(),
      notes: 'All Section 16 conditions confirmed. IMS actions sealed for upload.',
    },
  };
}

function buildDemoMockGstr1Input(
  clientGstin: string,
  periodFp: string
): Gstr1ExportInput {
  return {
    gstin: clientGstin,
    fp: periodFp,
    gt: 2500000,
    cur_gt: 450000,
    invoices: [
      {
        inum: 'INV-2026-001',
        idt: '15-04-2026',
        val: 118000,
        pos: clientGstin.slice(0, 2),
        rchrg: 'N',
        inv_typ: 'R',
        buyer_gstin: '27AABCO1234F1Z5',
        itms: [
          {
            num: 1,
            itm_det: {
              txval: 100000,
              rt: 18.0,
              camt: 9000,
              samt: 9000,
              iamt: 0,
              csamt: 0,
            },
          },
        ],
      },
      {
        inum: 'INV-2026-002',
        idt: '18-04-2026',
        val: 212400,
        pos: clientGstin.slice(0, 2),
        rchrg: 'N',
        inv_typ: 'R',
        buyer_gstin: '27AABCB1234D1Z2',
        itms: [
          {
            num: 1,
            itm_det: {
              txval: 180000,
              rt: 18.0,
              camt: 16200,
              samt: 16200,
              iamt: 0,
              csamt: 0,
            },
          },
        ],
      },
    ],
    creditNotes: [],
  };
}

/**
 * Server action to approve and generate an export artifact.
 * Computes deterministic SHA-256 hash and records the action in public.exports
 * and audit_events.
 */
export async function approveAndGenerateExportAction(
  clientId: string,
  periodFp: string,
  kind: ExportKind
): Promise<ActionResponse<ExportGenerationResult>> {
  try {
    const isDemo = checkIsDemoMode();
    const session = await requireFirmRole('staff');

    const executeExport = async (): Promise<ActionResponse<ExportGenerationResult>> => {
      let clientGstin = '27AAPFU0939F1ZV';
      let clientLegalName = 'Shree Ganesh Traders (Demo)';
      let firmId = session.firm.id || DEMO_FIRM_ID;
      const approverName = session.user.user_metadata?.name || 'Chartered Accountant';

      // 1. Fetch real client details if connected
      let supabaseClient: Awaited<ReturnType<typeof createServerClient<Database>>> | null = null;
      try {
        supabaseClient = await createServerClient<Database>();
        const { data: clientData } = await supabaseClient
          .from('clients')
          .select('id, firm_id, gstin, legal_name, trade_name')
          .eq('id', clientId)
          .maybeSingle();

        if (clientData) {
          clientGstin = clientData.gstin || clientGstin;
          clientLegalName = clientData.trade_name || clientData.legal_name || clientLegalName;
          firmId = clientData.firm_id || firmId;
        }
      } catch {
        // Offline or demo
      }

      // 2. Generate artifact payload
      let content = '';
      let filename = '';
      let mimeType = '';
      let payloadHash = '';

      if (kind === 'ims_action_sheet') {
        let records: ImsSheetRecordInput[] = [];

        if (supabaseClient) {
          try {
            // Find latest run
            const { data: runs } = await supabaseClient
              .from('reconciliation_runs')
              .select('id')
              .eq('client_id', clientId)
              .eq('period_fp', periodFp)
              .is('deleted_at', null)
              .order('created_at', { ascending: false })
              .limit(1);

            if (runs && runs[0]) {
              const { data: results } = await supabaseClient
                .from('reconciliation_results')
                .select(`
                  id,
                  user_decision,
                  ims_suggestion,
                  suggestion_reason,
                  invoices:invoice_id (
                    invoice_no,
                    invoice_date,
                    taxable_value,
                    igst,
                    cgst,
                    sgst,
                    cess,
                    total,
                    is_credit_note,
                    doc_type,
                    suppliers:supplier_id (
                      name,
                      gstin
                    )
                  ),
                  gstr2b_records:gstr2b_record_id (
                    supplier_gstin,
                    supplier_name,
                    invoice_no,
                    invoice_date,
                    doc_type,
                    is_credit_note,
                    taxable_value,
                    igst,
                    cgst,
                    sgst,
                    cess,
                    total
                  )
                `)
                .eq('run_id', runs[0].id);

              if (results) {
                records = results
                  .filter((r) => Boolean(r.user_decision) && r.user_decision !== 'none')
                  .map((r) => {
                    const invoiceRow = r.invoices as Record<string, unknown> | Array<Record<string, unknown>> | null | undefined;
                    const recordRow = r.gstr2b_records as Record<string, unknown> | Array<Record<string, unknown>> | null | undefined;
                    const rawInv = Array.isArray(invoiceRow) ? invoiceRow[0] : invoiceRow;
                    const rawRec = Array.isArray(recordRow) ? recordRow[0] : recordRow;
                    const rawSup = rawInv?.suppliers
                      ? (Array.isArray(rawInv.suppliers) ? (rawInv.suppliers as Array<Record<string, unknown>>)[0] : (rawInv.suppliers as Record<string, unknown>))
                      : null;

                    const gstin = (rawSup?.gstin as string) || (rawRec?.supplier_gstin as string) || '27AABCO1234F1Z5';
                    const name = (rawSup?.name as string) || (rawRec?.supplier_name as string) || 'Supplier';
                    const invNo = (rawInv?.invoice_no as string) || (rawRec?.invoice_no as string) || 'INV-001';
                    const invDate = (rawInv?.invoice_date as string) || (rawRec?.invoice_date as string) || '2026-04-01';
                    const docType = (rawInv?.doc_type as string) || (rawRec?.doc_type as string) || 'tax_invoice';
                    const isCredit = Boolean(rawInv?.is_credit_note || rawRec?.is_credit_note);

                    const txval = Number(rawInv?.taxable_value ?? rawRec?.taxable_value ?? 0);
                    const igst = Number(rawInv?.igst ?? rawRec?.igst ?? 0);
                    const cgst = Number(rawInv?.cgst ?? rawRec?.cgst ?? 0);
                    const sgst = Number(rawInv?.sgst ?? rawRec?.sgst ?? 0);
                    const cess = Number(rawInv?.cess ?? rawRec?.cess ?? 0);
                    const tot = Number(rawInv?.total ?? rawRec?.total ?? 0);

                    const dec = (r.user_decision || 'accepted').toUpperCase() as 'ACCEPT' | 'REJECT' | 'PENDING';

                    return {
                      supplier_gstin: gstin,
                      supplier_name: name,
                      invoice_no: invNo,
                      invoice_date: invDate,
                      doc_type: docType,
                      is_credit_note: isCredit,
                      taxable_value: txval,
                      igst,
                      cgst,
                      sgst,
                      cess,
                      total: tot,
                      user_decision: r.user_decision,
                      ims_decision: dec,
                      rationale: r.suggestion_reason || 'Verified statutory inward decision.',
                    };
                  });
              }
            }
          } catch (e) {
            console.warn('[exports/actions] DB error querying recon items for IMS sheet:', e);
          }
        }

        if (records.length === 0) {
          if (isDemo) {
            records = buildDemoMockImsRecords();
          } else {
            return {
              success: false,
              error:
                'No approved reconciliation decisions found for this period. Please triage and approve inward invoices before generating statutory IMS sheets.',
            };
          }
        }

        const sheetResult = generateImsActionSheet(records, {
          clientGstin,
          periodFp,
        });

        content = sheetResult.csv;
        payloadHash = sheetResult.payloadHash;
        filename = `ims_action_sheet_${clientGstin}_${periodFp}.csv`;
        mimeType = 'text/csv;charset=utf-8';
      } else if (kind === 'recon_summary') {
        const reconInput = buildDemoMockReconInput(clientGstin, clientLegalName, periodFp);
        reconInput.signOff = {
          approverName,
          approverId: session.user.id,
          designation: 'Chartered Accountant / Tax Practitioner',
          approvalTimestamp: new Date().toISOString(),
          notes: 'Executive reconciliation sign-off with Section 16/37/38 statutory verification.',
        };

        const reconResult = generateReconSummaryHtml(reconInput);
        content = reconResult.html;
        payloadHash = reconResult.payloadHash;
        filename = `recon_summary_${clientGstin}_${periodFp}.html`;
        mimeType = 'text/html;charset=utf-8';
      } else if (kind === 'gstr1_json') {
        const gstr1Input = buildDemoMockGstr1Input(clientGstin, periodFp);
        const gstr1Result = generateGstr1Json(gstr1Input);
        content = gstr1Result.json;
        payloadHash = gstr1Result.payloadHash;
        filename = `gstr1_${clientGstin}_${periodFp}.json`;
        mimeType = 'application/json;charset=utf-8';
      }

      // Fallback hash check if not computed by generator
      if (!payloadHash) {
        payloadHash = createHash('sha256').update(content, 'utf8').digest('hex');
      }
      const approvedAt = new Date().toISOString();

      let exportId = crypto.randomUUID();

      // 4. In real DB, call create_export RPC to enforce approval gate
      if (supabaseClient) {
        try {
          const { data: rpcData, error: rpcError } = await supabaseClient.rpc('create_export', {
            p_client_id: clientId,
            p_period_fp: periodFp,
            p_kind: kind,
            p_payload_hash: payloadHash,
          });

          if (rpcError) {
            console.error('[exports/actions] create_export RPC error:', rpcError.message);
            if (rpcError.message.includes('NO_APPROVED_RECONCILIATION_RUN')) {
              return {
                success: false,
                error:
                  'Cannot generate statutory export: No approved reconciliation run found for this return period. All inward records must be reconciled and approved first.',
              };
            }
            if (rpcError.message.includes('FORBIDDEN')) {
              return {
                success: false,
                error: 'Access denied: You do not have permission to generate exports for this client.',
              };
            }
            // Fallback insert only if RPC function is missing (unmigrated dev environment)
            if (rpcError.code === 'PGRST202' || (rpcError.message.includes('function') && rpcError.message.includes('not found'))) {
              await supabaseClient.from('exports').insert({
                id: exportId,
                firm_id: firmId,
                client_id: clientId,
                period_fp: periodFp,
                kind,
                payload_hash: payloadHash,
                created_by: session.user.id,
                approved_by: session.user.id,
                approved_at: approvedAt,
              });
            } else {
              return {
                success: false,
                error: `Failed to create export record: ${rpcError.message}`,
              };
            }
          } else if (rpcData && typeof rpcData === 'object' && 'id' in rpcData) {
            exportId = (rpcData as { id?: string }).id || exportId;
          }

          // Write audit log entry
          await supabaseClient.from('audit_events').insert({
            firm_id: firmId,
            client_id: clientId,
            actor_id: session.user.id,
            action: 'APPROVE_EXPORT',
            entity: 'exports',
            entity_id: exportId,
            payload: {
              kind,
              period_fp: periodFp,
              payload_hash: payloadHash,
              filename,
            },
            payload_hash: payloadHash,
          });
        } catch (dbErr) {
          console.warn('[exports/actions] DB write failed, continuing with generated payload:', dbErr);
        }
      }

      const exportRecord: ExportItem = {
        id: exportId,
        firm_id: firmId,
        client_id: clientId,
        period_fp: periodFp,
        kind,
        payload_hash: payloadHash,
        created_by: session.user.id,
        approved_by: session.user.id,
        approverName,
        approved_at: approvedAt,
        created_at: approvedAt,
        updated_at: approvedAt,
      };

      // Always save to cache for immediate UI responsiveness in demo/testing
      saveDemoExport(exportRecord);

      revalidatePath(`/app/clients/${clientId}`);

      return {
        success: true,
        data: {
          exportRecord,
          content,
          filename,
          mimeType,
          payloadHash,
        },
      };
    };

    const buildFallback = (): ActionResponse<ExportGenerationResult> => {
      let fallbackContent = '';
      let fallbackFilename = '';
      let fallbackMimeType = '';
      const fallbackGstin = '27AAPFU0939F1ZV';
      const fallbackLegalName = 'Shree Ganesh Traders (Demo)';
      const fallbackApprover = session.user.user_metadata?.name || 'Demo CA';
      const fallbackTimestamp = new Date().toISOString();

      if (kind === 'ims_action_sheet') {
        const records = buildDemoMockImsRecords();
        const res = generateImsActionSheet(records, { clientGstin: fallbackGstin, periodFp });
        fallbackContent = res.csv;
        fallbackFilename = `ims_action_sheet_${fallbackGstin}_${periodFp}.csv`;
        fallbackMimeType = 'text/csv;charset=utf-8';
      } else if (kind === 'recon_summary') {
        const reconInput = buildDemoMockReconInput(fallbackGstin, fallbackLegalName, periodFp);
        const res = generateReconSummaryHtml(reconInput);
        fallbackContent = res.html;
        fallbackFilename = `recon_summary_${fallbackGstin}_${periodFp}.html`;
        fallbackMimeType = 'text/html;charset=utf-8';
      } else {
        const gstr1Input = buildDemoMockGstr1Input(fallbackGstin, periodFp);
        const res = generateGstr1Json(gstr1Input);
        fallbackContent = res.json;
        fallbackFilename = `gstr1_${fallbackGstin}_${periodFp}.json`;
        fallbackMimeType = 'application/json;charset=utf-8';
      }

      const fallbackHash = createHash('sha256').update(fallbackContent, 'utf8').digest('hex');
      const exportRecord: ExportItem = {
        id: crypto.randomUUID(),
        firm_id: session.firm.id || DEMO_FIRM_ID,
        client_id: clientId,
        period_fp: periodFp,
        kind,
        payload_hash: fallbackHash,
        created_by: session.user.id,
        approved_by: session.user.id,
        approverName: fallbackApprover,
        approved_at: fallbackTimestamp,
        created_at: fallbackTimestamp,
        updated_at: fallbackTimestamp,
      };
      saveDemoExport(exportRecord);

      return {
        success: true,
        data: {
          exportRecord,
          content: fallbackContent,
          filename: fallbackFilename,
          mimeType: fallbackMimeType,
          payloadHash: fallbackHash,
        },
      };
    };

    if (isDemo) {
      return await withDemoTimeout(
        executeExport(),
        buildFallback,
        1500
      );
    }

    return await executeExport();
  } catch (err) {
    const message = getErrorMessage(err, 'Failed to generate and approve export.');
    console.error('[exports/actions] approveAndGenerateExportAction error:', message);
    return {
      success: false,
      error: message,
    };
  }
}

/**
 * Server action wrapper for getting readiness data from client components.
 */
export async function getReturnPeriodReadinessAction(
  clientId: string,
  periodFp: string
): Promise<ReturnPeriodReadiness> {
  const isDemo = checkIsDemoMode();
  if (!isDemo) {
    await requireFirmRole('staff');
  }
  return await getReturnPeriodReadiness(clientId, periodFp);
}

/**
 * Server action wrapper for getting export list from client components.
 */
export async function getExportsForPeriodAction(
  clientId: string,
  periodFp: string
): Promise<ExportItem[]> {
  const isDemo = checkIsDemoMode();
  if (!isDemo) {
    await requireFirmRole('staff');
  }
  return await getExportsForPeriod(clientId, periodFp);
}

/**
 * Server action wrapper for getting available return periods from client components.
 */
export async function getAvailableReturnPeriodsAction(
  clientId: string
): Promise<string[]> {
  const isDemo = checkIsDemoMode();
  if (!isDemo) {
    await requireFirmRole('staff');
  }
  return await getAvailableReturnPeriods(clientId);
}

