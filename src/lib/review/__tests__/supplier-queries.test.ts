import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  getSupplierHistory,
  type SupplierHistorySummary,
} from '../supplier-queries';
import { SupplierHistoryPanel } from '@/components/review/SupplierHistoryPanel';

describe('supplier-queries: getSupplierHistory', () => {
  const CLIENT_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('returns null when neither GSTIN nor supplier name is provided', async () => {
    const res1 = await getSupplierHistory(CLIENT_ID, null, null);
    expect(res1).toBeNull();

    const res2 = await getSupplierHistory(CLIENT_ID, '', '   ');
    expect(res2).toBeNull();

    const res3 = await getSupplierHistory(CLIENT_ID, undefined, undefined);
    expect(res3).toBeNull();
  });

  it('does not fabricate KNOWN_MOCK_SUPPLIERS or hash-invented history when no DB client is present', async () => {
    const res = await getSupplierHistory(CLIENT_ID, '27SUPPL1111S1Z8', null);
    expect(res).not.toBeNull();
    expect(res?.isKnownSupplier).toBe(false);
    expect(res?.supplierId).toBeNull();
    expect(res?.supplierName).toBe('27SUPPL1111S1Z8');
    expect(res?.billsCount).toBe(0);
    expect(res?.totalSpend).toBe(0);
    expect(res?.firstBillDate).toBeNull();
    expect(res?.lastBillDate).toBeNull();
    expect(res?.lastInvoiceNo).toBeNull();
    expect(res?.error).toBeUndefined();

    const resArbitrary = await getSupplierHistory(CLIENT_ID, '27ABCDE1234F1Z5', 'Test Supplier');
    expect(resArbitrary).toEqual({
      supplierId: null,
      supplierName: 'Test Supplier',
      gstin: '27ABCDE1234F1Z5',
      billsCount: 0,
      totalSpend: 0,
      firstBillDate: null,
      lastBillDate: null,
      lastInvoiceNo: null,
      isKnownSupplier: false,
    });
  });

  it('queries database via customClient when provided', async () => {
    const mockSupplier = {
      id: 'sup-123',
      name: 'Real DB Vendor',
      gstin: '27REALV1234R1Z1',
    };

    const mockInvoices = [
      {
        id: 'inv-1',
        invoice_no: 'INV-100',
        invoice_date: '2026-10-20',
        total: 15000,
        taxable_value: 12711.86,
      },
      {
        id: 'inv-2',
        invoice_no: 'INV-090',
        invoice_date: '2026-08-15',
        total: 10000,
        taxable_value: 8474.58,
      },
    ];

    const mockSupabase = {
      from: vi.fn((table: string) => {
        if (table === 'suppliers') {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            is: vi.fn().mockReturnThis(),
            limit: vi.fn().mockResolvedValue({
              data: [mockSupplier],
              error: null,
            }),
          };
        }
        if (table === 'invoices') {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            is: vi.fn().mockReturnThis(),
            order: vi.fn().mockResolvedValue({
              data: mockInvoices,
              error: null,
            }),
          };
        }
        return {};
      }),
    } as unknown as Parameters<typeof getSupplierHistory>[3];

    const res = await getSupplierHistory(
      CLIENT_ID,
      '27REALV1234R1Z1',
      'Real DB Vendor',
      mockSupabase
    );

    expect(res).not.toBeNull();
    expect(res?.supplierId).toBe('sup-123');
    expect(res?.supplierName).toBe('Real DB Vendor');
    expect(res?.gstin).toBe('27REALV1234R1Z1');
    expect(res?.billsCount).toBe(2);
    expect(res?.totalSpend).toBe(25000);
    expect(res?.lastInvoiceNo).toBe('INV-100');
    expect(res?.lastBillDate).toBe('2026-10-20');
    expect(res?.firstBillDate).toBe('2026-08-15');
    expect(res?.isKnownSupplier).toBe(true);
    expect(res?.error).toBeUndefined();
  });

  it('handles supplier found in DB but with 0 previous invoices', async () => {
    const mockSupplier = {
      id: 'sup-empty',
      name: 'Zero Bills Vendor',
      gstin: '27ZEROB1234Z1Z1',
    };

    const mockSupabase = {
      from: vi.fn((table: string) => {
        if (table === 'suppliers') {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            is: vi.fn().mockReturnThis(),
            limit: vi.fn().mockResolvedValue({
              data: [mockSupplier],
              error: null,
            }),
          };
        }
        if (table === 'invoices') {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            is: vi.fn().mockReturnThis(),
            order: vi.fn().mockResolvedValue({
              data: [],
              error: null,
            }),
          };
        }
        return {};
      }),
    } as unknown as Parameters<typeof getSupplierHistory>[3];

    const res = await getSupplierHistory(
      CLIENT_ID,
      '27ZEROB1234Z1Z1',
      'Zero Bills Vendor',
      mockSupabase
    );

    expect(res).not.toBeNull();
    expect(res?.billsCount).toBe(0);
    expect(res?.totalSpend).toBe(0);
    expect(res?.isKnownSupplier).toBe(false);
    expect(res?.error).toBeUndefined();
  });

  it('returns empty summary without error when supplier is not in DB', async () => {
    const mockSupabase = {
      from: vi.fn(() => ({
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        ilike: vi.fn().mockReturnThis(),
        is: vi.fn().mockReturnThis(),
        limit: vi.fn().mockResolvedValue({
          data: [],
          error: null,
        }),
      })),
    } as unknown as Parameters<typeof getSupplierHistory>[3];

    const res = await getSupplierHistory(
      CLIENT_ID,
      '27SUPPL1111S1Z8',
      'National Paper Mills Ltd',
      mockSupabase
    );

    expect(res).toEqual({
      supplierId: null,
      supplierName: 'National Paper Mills Ltd',
      gstin: '27SUPPL1111S1Z8',
      billsCount: 0,
      totalSpend: 0,
      firstBillDate: null,
      lastBillDate: null,
      lastInvoiceNo: null,
      isKnownSupplier: false,
    });
  });

  it('returns empty summary plus error flag on supplier lookup DB error (never falls back to mock)', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const failingSupabase = {
      from: vi.fn(() => ({
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        is: vi.fn().mockReturnThis(),
        limit: vi.fn().mockResolvedValue({
          data: null,
          error: { message: 'connection refused' },
        }),
      })),
    } as unknown as Parameters<typeof getSupplierHistory>[3];

    const res = await getSupplierHistory(
      CLIENT_ID,
      '27SUPPL1111S1Z8',
      'National Paper Mills Ltd',
      failingSupabase
    );

    expect(res).toEqual({
      supplierId: null,
      supplierName: 'National Paper Mills Ltd',
      gstin: '27SUPPL1111S1Z8',
      billsCount: 0,
      totalSpend: 0,
      firstBillDate: null,
      lastBillDate: null,
      lastInvoiceNo: null,
      isKnownSupplier: false,
      error: 'Could not load supplier history.',
    });
    expect(errSpy).toHaveBeenCalled();
  });

  it('returns empty summary plus error flag on invoice history DB error', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const failingInvoicesSupabase = {
      from: vi.fn((table: string) => {
        if (table === 'suppliers') {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            is: vi.fn().mockReturnThis(),
            limit: vi.fn().mockResolvedValue({
              data: [{ id: 'sup-1', name: 'Real Vendor', gstin: '27REALV1234R1Z1' }],
              error: null,
            }),
          };
        }
        return {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          is: vi.fn().mockReturnThis(),
          order: vi.fn().mockResolvedValue({
            data: null,
            error: { message: 'timeout' },
          }),
        };
      }),
    } as unknown as Parameters<typeof getSupplierHistory>[3];

    const res = await getSupplierHistory(
      CLIENT_ID,
      '27REALV1234R1Z1',
      'Real Vendor',
      failingInvoicesSupabase
    );

    expect(res?.isKnownSupplier).toBe(false);
    expect(res?.billsCount).toBe(0);
    expect(res?.totalSpend).toBe(0);
    expect(res?.error).toBe('Could not load supplier history.');
    expect(errSpy).toHaveBeenCalled();
  });
});

describe('SupplierHistoryPanel Component', () => {
  it('renders known supplier details and confirmation pill correctly', () => {
    const summary: SupplierHistorySummary = {
      supplierId: 'sup-1',
      supplierName: 'National Paper Mills Ltd',
      gstin: '27SUPPL1111S1Z8',
      billsCount: 6,
      totalSpend: 84960,
      firstBillDate: '2026-04-12',
      lastBillDate: '2026-10-05',
      lastInvoiceNo: 'NPM/26-27/0412',
      isKnownSupplier: true,
    };

    const element = SupplierHistoryPanel({ history: summary });

    // Stringify the React element structure to verify text nodes
    const rendered = JSON.stringify(element);

    expect(rendered).toContain('✓ Supplier GSTIN seen before (6 bills on record)');
    expect(rendered).toContain('Last invoice #NPM/26-27/0412 on 2026-10-05, total recorded spend ₹84960.');
    expect(rendered).toContain("Verified vendor in client's purchase history — helps confirm OCR character accuracy.");
  });

  it('renders new supplier pill and cautionary note when isKnownSupplier is false', () => {
    const summary: SupplierHistorySummary = {
      supplierId: null,
      supplierName: 'New Unseen Vendor',
      gstin: '27NEWVD9999N1Z5',
      billsCount: 0,
      totalSpend: 0,
      firstBillDate: null,
      lastBillDate: null,
      lastInvoiceNo: null,
      isKnownSupplier: false,
    };

    const element = SupplierHistoryPanel({ history: summary });
    const rendered = JSON.stringify(element);

    expect(rendered).toContain('New supplier — first time seen for this client');
    expect(rendered).toContain('Please double check legal trade name and state code from the invoice image.');
  });

  it('renders accessible error state when history.error is present', () => {
    const summary: SupplierHistorySummary = {
      supplierId: null,
      supplierName: 'Vendor',
      gstin: '27REALV1234R1Z1',
      billsCount: 0,
      totalSpend: 0,
      firstBillDate: null,
      lastBillDate: null,
      lastInvoiceNo: null,
      isKnownSupplier: false,
      error: 'Could not load supplier history.',
    };

    const element = SupplierHistoryPanel({ history: summary });
    const rendered = JSON.stringify(element);

    expect(rendered).toContain('History unavailable');
    expect(rendered).toContain('Supplier history unavailable: could not load records from database.');
    expect(rendered).not.toContain('New supplier — first time seen for this client');
  });

  it('renders loading skeleton when isLoading is true', () => {
    const element = SupplierHistoryPanel({ isLoading: true });
    const rendered = JSON.stringify(element);

    expect(rendered).toContain('Loading supplier history');
    expect(rendered).toContain('animate-pulse');
  });

  it('handles null history gracefully as a new supplier', () => {
    const element = SupplierHistoryPanel({ history: null });
    const rendered = JSON.stringify(element);

    expect(rendered).toContain('New supplier — first time seen for this client');
    expect(rendered).toContain('Please double check legal trade name and state code from the invoice image.');
  });
});
