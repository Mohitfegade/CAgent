import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  openCasesFromRun,
  generateDraft,
  approveDraft,
  markSent,
  closeCase,
  abandonCase,
  addCaseNote,
} from '../actions';
import { createServerClient } from '@/lib/supabase/server';
import { requireFirmRole } from '@/lib/auth/roles';

vi.mock('@/lib/supabase/server', () => ({
  createServerClient: vi.fn(),
}));

vi.mock('@/lib/auth/roles', () => ({
  requireFirmRole: vi.fn(),
}));

vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
}));

interface MockSupabaseClient {
  rpc: ReturnType<typeof vi.fn>;
  from: ReturnType<typeof vi.fn>;
}

describe('cases/actions', () => {
  let mockSupabase: MockSupabaseClient;

  beforeEach(() => {
    vi.clearAllMocks();

    mockSupabase = {
      rpc: vi.fn(),
      from: vi.fn(),
    };

    vi.mocked(createServerClient).mockResolvedValue(mockSupabase as unknown as Awaited<ReturnType<typeof createServerClient>>);
    vi.mocked(requireFirmRole).mockResolvedValue(undefined as unknown as Awaited<ReturnType<typeof requireFirmRole>>);
  });

  describe('openCasesFromRun', () => {
    it('calls open_cases_from_run RPC and returns opened cases count', async () => {
      mockSupabase.rpc.mockResolvedValue({
        data: { opened_cases_count: 3 },
        error: null,
      });

      const res = await openCasesFromRun('run-123');

      expect(mockSupabase.rpc).toHaveBeenCalledWith('open_cases_from_run', {
        p_run_id: 'run-123',
      });
      expect(res.success).toBe(true);
      expect(res.data?.openedCasesCount).toBe(3);
    });

    it('returns error when RPC fails', async () => {
      mockSupabase.rpc.mockResolvedValue({
        data: null,
        error: { message: 'Database failure' },
      });

      const res = await openCasesFromRun('run-123');

      expect(res.success).toBe(false);
      expect(res.error).toBe('Database failure');
    });
  });

  describe('generateDraft', () => {
    it('generates, verifies, and persists deterministic draft', async () => {
      const mockCase = {
        id: 'case-1',
        firm_id: 'f-1',
        client_id: 'c-1',
        supplier_id: 's-1',
        period_fp: '102026',
        total_itc_at_risk: 18000,
        clients: { name: 'Acme Traders', gstin: '27AAPFU0939F1ZV' },
        suppliers: { name: 'Best Steel', gstin: '27AABCO1234F1Z5' },
      };

      const mockItems = [
        {
          id: 'ci-1',
          invoice_id: 'inv-1',
          result_id: 'res-1',
          invoices: {
            invoice_no: 'INV-001',
            invoice_date: '2026-10-10',
            taxable_value: 100000,
            cgst: 9000,
            sgst: 9000,
            igst: 0,
          },
          reconciliation_results: {
            match_pass: 'missing_in_2b',
            itc_at_risk: 18000,
          },
        },
      ];

      const fromCasesMock = {
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        is: vi.fn().mockReturnThis(),
        single: vi.fn().mockResolvedValue({ data: mockCase, error: null }),
      };

      const fromItemsMock = {
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockResolvedValue({ data: mockItems, error: null }),
      };

      const fromDraftsMock = {
        insert: vi.fn().mockReturnThis(),
        select: vi.fn().mockReturnThis(),
        single: vi.fn().mockResolvedValue({
          data: {
            id: 'd-1',
            case_id: 'case-1',
            language: 'en',
            body: 'Dear Best Steel...',
            payload_hash: 'hash-abc',
            status: 'draft_requires_approval',
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          },
          error: null,
        }),
      };

      const fromEventsMock = {
        insert: vi.fn().mockResolvedValue({ error: null }),
      };

      mockSupabase.from.mockImplementation((table: string) => {
        if (table === 'cases') return fromCasesMock;
        if (table === 'case_items') return fromItemsMock;
        if (table === 'draft_actions') return fromDraftsMock;
        if (table === 'case_events') return fromEventsMock;
        return {};
      });

      const res = await generateDraft('case-1', 'en');

      expect(res.success).toBe(true);
      expect(res.data?.id).toBe('d-1');
      expect(fromDraftsMock.insert).toHaveBeenCalled();
      expect(fromEventsMock.insert).toHaveBeenCalled();
    });
  });

  describe('approveDraft', () => {
    it('calls approve_draft RPC with expected hash', async () => {
      mockSupabase.rpc.mockResolvedValue({
        data: { status: 'approved' },
        error: null,
      });

      const res = await approveDraft('d-1', 'correct-hash');

      expect(mockSupabase.rpc).toHaveBeenCalledWith('approve_draft', {
        p_draft_id: 'd-1',
        p_expected_hash: 'correct-hash',
      });
      expect(res.success).toBe(true);
      expect(res.data?.status).toBe('approved');
    });
  });

  describe('markSent', () => {
    it('calls mark_sent RPC and transitions case', async () => {
      mockSupabase.rpc.mockResolvedValue({
        data: { status: 'sent_marked', next_action_at: '2026-11-15T12:00:00Z' },
        error: null,
      });

      const res = await markSent('d-1');

      expect(mockSupabase.rpc).toHaveBeenCalledWith('mark_sent', {
        p_draft_id: 'd-1',
      });
      expect(res.success).toBe(true);
      expect(res.data?.status).toBe('sent_marked');
    });
  });

  describe('closeCase', () => {
    it('calls close_case RPC with optional note', async () => {
      mockSupabase.rpc.mockResolvedValue({
        data: { status: 'resolved' },
        error: null,
      });

      const res = await closeCase('case-1', 'Reconciled in October return');

      expect(mockSupabase.rpc).toHaveBeenCalledWith('close_case', {
        p_case_id: 'case-1',
        p_note: 'Reconciled in October return',
      });
      expect(res.success).toBe(true);
    });
  });

  describe('abandonCase', () => {
    it('updates case state to abandoned and logs event', async () => {
      const fromCasesMock = {
        update: vi.fn().mockReturnThis(),
        eq: vi.fn().mockResolvedValue({ error: null }),
      };

      const fromEventsMock = {
        insert: vi.fn().mockResolvedValue({ error: null }),
      };

      mockSupabase.from.mockImplementation((table: string) => {
        if (table === 'cases') return fromCasesMock;
        if (table === 'case_events') return fromEventsMock;
        return {};
      });

      const res = await abandonCase('case-1', 'Supplier uncontactable');

      expect(res.success).toBe(true);
      expect(fromCasesMock.update).toHaveBeenCalledWith(
        expect.objectContaining({ state: 'abandoned' })
      );
    });
  });

  describe('addCaseNote', () => {
    it('rejects empty notes', async () => {
      const res = await addCaseNote('case-1', '   ');
      expect(res.success).toBe(false);
      expect(res.error).toContain('cannot be empty');
    });

    it('inserts human note into case_events', async () => {
      const fromEventsMock = {
        insert: vi.fn().mockResolvedValue({ error: null }),
      };

      mockSupabase.from.mockImplementation((table: string) => {
        if (table === 'case_events') return fromEventsMock;
        return {};
      });

      const res = await addCaseNote('case-1', 'Spoke on phone, promises GSTR-1 amendment');

      expect(res.success).toBe(true);
      expect(fromEventsMock.insert).toHaveBeenCalledWith({
        case_id: 'case-1',
        actor_kind: 'human',
        action: 'note_added',
        detail: { note: 'Spoke on phone, promises GSTR-1 amendment' },
      });
    });
  });
});
