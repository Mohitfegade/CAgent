import { describe, it, expect, vi, beforeEach } from 'vitest';
import { importSalesCsvAction, previewSalesCsvAction } from '../actions';
import { clearDemoSalesInvoices, listSalesInvoices } from '../queries';

// Mock connection() and requireFirmRole
vi.mock('next/server', () => ({
  connection: vi.fn(async () => {}),
}));

vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
}));

vi.mock('@/lib/env', () => ({
  checkIsDemoMode: vi.fn(() => true),
  env: {
    NEXT_PUBLIC_DEMO_MODE: 'true',
    NODE_ENV: 'test',
  },
}));

vi.mock('@/lib/auth/roles', () => ({
  requireFirmRole: vi.fn(async () => ({
    user: { id: '00000000-0000-4000-8000-000000000001', email: 'accountant@sharma.in' },
    firm: { id: '11111111-1111-4111-8111-111111111111', role: 'staff' },
  })),
}));

vi.mock('@/lib/clients/queries', () => ({
  getClientById: vi.fn(async (id: string) => ({
    id,
    names: { legal_name: 'Shree Ganesh Traders (Demo)', trade_name: 'Shree Ganesh Traders' },
    gstin: '27AAPFU0939F1ZV', // Maharashtra
    state_name: 'Maharashtra',
    scheme: 'regular',
    status_label: 'Ready for review',
    owner_access_state: 'active',
  })),
}));

describe('Sales Server Actions', () => {
  const clientId = 'c1000000-0000-4000-8000-000000000001';

  beforeEach(() => {
    clearDemoSalesInvoices(clientId);
  });

  describe('previewSalesCsvAction', () => {
    it('previews and validates sales CSV content cleanly', async () => {
      const csv = `invoice_no,invoice_date,place_of_supply,taxable_value,tax_rate
INV-001,15/04/2026,27,10000,18
INV-002,16/04/2026,24,20000,18`;

      const res = await previewSalesCsvAction(clientId, csv);
      expect(res.success).toBe(true);
      expect(res.data?.validRows).toHaveLength(2);
      expect(res.data?.invalidRows).toHaveLength(0);
      expect(res.summary?.totalTaxable).toBe(30000);
      expect(res.summary?.intraStateCount).toBe(1);
      expect(res.summary?.interStateCount).toBe(1);
    });

    it('returns error when validation fails', async () => {
      const csv = `invoice_no,invoice_date,place_of_supply,taxable_value,tax_rate
INV-001,15/04/2026,27,10000,17`; // 17% invalid

      const res = await previewSalesCsvAction(clientId, csv);
      expect(res.success).toBe(true);
      expect(res.data?.invalidRows).toHaveLength(1);
      expect(res.rowErrors).toHaveLength(1);
      expect(res.rowErrors?.[0].message).toContain('Tax rate 17% is not a recognized statutory GST rate');
    });
  });

  describe('importSalesCsvAction', () => {
    it('imports valid sales CSV records and persists in demo mode', async () => {
      const csv = `invoice_no,invoice_date,buyer_gstin,buyer_name,place_of_supply,taxable_value,tax_rate
INV-ACT-1,15/04/2026,27AAPFU0939F1ZV,Shree Ganesh Retailers,27,25000,18
INV-ACT-2,16/04/2026,07AAAAA0000A1Z4,Delhi Paper Mart,07,15000,18`;

      const res = await importSalesCsvAction(clientId, csv);
      expect(res.success).toBe(true);
      expect(res.data?.insertedCount).toBe(2);
      expect(res.summary?.totalTaxable).toBe(40000);

      // Verify listSalesInvoices reflects the imported items
      const list = await listSalesInvoices(clientId);
      expect(list.some((i) => i.invoiceNo === 'INV-ACT-1')).toBe(true);
      expect(list.some((i) => i.invoiceNo === 'INV-ACT-2')).toBe(true);
    });

    it('rejects import if any row has validation errors', async () => {
      const csv = `invoice_no,invoice_date,place_of_supply,taxable_value,tax_rate
INV-VALID,15/04/2026,27,10000,18
INV-INVALID,15/04/2026,27,10000,13`; // 13% invalid

      const res = await importSalesCsvAction(clientId, csv);
      expect(res.success).toBe(false);
      expect(res.error).toContain('Validation failed for 1 row(s)');
      expect(res.rowErrors).toBeDefined();
    });
  });
});
