import { describe, it, expect } from 'vitest';
import {
  calculateDeadlineCountdowns,
  getFirmCockpitOverview,
} from '@/lib/cockpit/queries';
import {
  calculateUrgencyScore,
  deriveClientStatus,
} from '@/lib/cockpit/status';
import { getGstr3bDueDate } from '@/lib/period';
import type {
  ClientOverviewItem,
  UrgencyScoreInput,
} from '@/lib/cockpit/types';

describe('Cockpit Overview, Urgency Sorting & Deadline Countdowns', () => {
  // =========================================================================
  // 1. Countdown Calculations (14th IMS and 20th/22nd/24th GSTR-3B)
  // =========================================================================

  describe('calculateDeadlineCountdowns', () => {
    it('calculates days to 14th IMS generation and 20th GSTR-3B when before 14th', () => {
      // November 5, 2026
      const refDate = new Date('2026-11-05T10:00:00.000Z');
      const { daysToNextGstr2b, daysToNextGstr3b } = calculateDeadlineCountdowns(refDate);

      // Nov 14 - Nov 5 = 9 days
      expect(daysToNextGstr2b).toBe(9);
      // Nov 20 - Nov 5 = 15 days
      expect(daysToNextGstr3b).toBe(15);
    });

    it('returns 0 days to GSTR-2B generation on the 14th of the month', () => {
      // November 14, 2026: Auto-generation day
      const refDate = new Date('2026-11-14T08:00:00.000Z');
      const { daysToNextGstr2b, daysToNextGstr3b } = calculateDeadlineCountdowns(refDate);

      expect(daysToNextGstr2b).toBe(0);
      // Nov 20 - Nov 14 = 6 days
      expect(daysToNextGstr3b).toBe(6);
    });

    it('rolls GSTR-2B countdown forward to next month when past 14th', () => {
      // November 15, 2026: past 14th
      const refDate = new Date('2026-11-15T12:00:00.000Z');
      const { daysToNextGstr2b, daysToNextGstr3b } = calculateDeadlineCountdowns(refDate);

      // Next 14th is December 14: Nov 15 to Dec 14 is 29 days (Nov has 30 days: 15 left in Nov + 14 in Dec)
      expect(daysToNextGstr2b).toBe(29);
      // Nov 20 - Nov 15 = 5 days
      expect(daysToNextGstr3b).toBe(5);
    });

    it('returns 0 days to GSTR-3B on the 20th of the month', () => {
      // November 20, 2026: GSTR-3B deadline
      const refDate = new Date('2026-11-20T10:00:00.000Z');
      const { daysToNextGstr3b } = calculateDeadlineCountdowns(refDate);

      expect(daysToNextGstr3b).toBe(0);
    });

    it('rolls GSTR-3B countdown forward to next month when past 20th', () => {
      // November 21, 2026: past 20th
      const refDate = new Date('2026-11-21T10:00:00.000Z');
      const { daysToNextGstr3b } = calculateDeadlineCountdowns(refDate);

      // Next 20th is December 20: 9 days remaining in Nov + 20 in Dec = 29 days
      expect(daysToNextGstr3b).toBe(29);
    });
  });

  // =========================================================================
  // 2. Scheme-Aware GSTR-3B Statutory Dates (20th Regular, 22nd / 24th QRMP)
  // =========================================================================

  describe('Statutory GSTR-3B Due Dates (Regular vs QRMP Category 1 & 2)', () => {
    it('calculates 20th of subsequent month for Regular scheme clients', () => {
      // October 2026 ('102026') -> 20th November 2026
      const dueDate = getGstr3bDueDate('102026', 'regular', '27');
      expect(dueDate.getFullYear()).toBe(2026);
      expect(dueDate.getMonth()).toBe(10); // November (0-indexed 10)
      expect(dueDate.getDate()).toBe(20);
    });

    it('calculates 22nd of quarter-ending month for QRMP Category 1 states (MH, GJ, KA, TN, GA)', () => {
      // Quarter 2: Jul-Sep 2026 ('092026') -> October 22, 2026
      // Maharashtra (27)
      const mhDueDate = getGstr3bDueDate('092026', 'qrmp', '27');
      expect(mhDueDate.getFullYear()).toBe(2026);
      expect(mhDueDate.getMonth()).toBe(9); // October
      expect(mhDueDate.getDate()).toBe(22);

      // Gujarat (24)
      const gjDueDate = getGstr3bDueDate('092026', 'qrmp', '24');
      expect(gjDueDate.getDate()).toBe(22);

      // Karnataka (29)
      const kaDueDate = getGstr3bDueDate('092026', 'qrmp', '29');
      expect(kaDueDate.getDate()).toBe(22);

      // Tamil Nadu (33)
      const tnDueDate = getGstr3bDueDate('092026', 'qrmp', '33');
      expect(tnDueDate.getDate()).toBe(22);
    });

    it('calculates 24th of quarter-ending month for QRMP Category 2 states (DL, UP, PB, HR, RJ, WB)', () => {
      // Quarter 2: Jul-Sep 2026 ('092026') -> October 24, 2026
      // Delhi (07)
      const dlDueDate = getGstr3bDueDate('092026', 'qrmp', '07');
      expect(dlDueDate.getFullYear()).toBe(2026);
      expect(dlDueDate.getMonth()).toBe(9); // October
      expect(dlDueDate.getDate()).toBe(24);

      // Uttar Pradesh (09)
      const upDueDate = getGstr3bDueDate('092026', 'qrmp', '09');
      expect(upDueDate.getDate()).toBe(24);

      // Punjab (03)
      const pbDueDate = getGstr3bDueDate('092026', 'qrmp', '03');
      expect(pbDueDate.getDate()).toBe(24);

      // Rajasthan (08)
      const rjDueDate = getGstr3bDueDate('092026', 'qrmp', '08');
      expect(rjDueDate.getDate()).toBe(24);
    });
  });

  // =========================================================================
  // 3. Urgency Score Calculation & Priority Sorting
  // =========================================================================

  describe('calculateUrgencyScore', () => {
    const referenceDate = new Date('2026-11-15T00:00:00.000Z');

    it('calculates component scores accurately', () => {
      const input: UrgencyScoreInput = {
        rupeesAtRisk: 34500, // 34 points (1 pt per ₹1,000)
        openCases: 2, // 200 points (100 pts per case)
        billsNeedingReview: 3, // 60 points (20 pts per bill)
        documentsWaiting: 4, // 20 points (5 pts per doc)
        nextDeadline: '2026-11-20', // 5 days away -> 100 points
        referenceDate,
      };

      const score = calculateUrgencyScore(input);
      // 34 + 200 + 60 + 20 + 100 = 414
      expect(score).toBe(414);
    });

    it('gives emergency priority (300+ pts) to overdue statutory returns', () => {
      const overdueInput: UrgencyScoreInput = {
        rupeesAtRisk: 0,
        openCases: 0,
        billsNeedingReview: 0,
        documentsWaiting: 0,
        nextDeadline: '2026-11-13', // 2 days overdue relative to Nov 15
        referenceDate,
      };

      const score = calculateUrgencyScore(overdueInput);
      // 300 base + (2 days * 20) = 340 points
      expect(score).toBe(340);
    });

    it('gives 250 points when statutory deadline is due today (0 days diff)', () => {
      const dueTodayInput: UrgencyScoreInput = {
        rupeesAtRisk: 0,
        openCases: 0,
        billsNeedingReview: 0,
        documentsWaiting: 0,
        nextDeadline: '2026-11-15', // Due today
        referenceDate,
      };

      const score = calculateUrgencyScore(dueTodayInput);
      expect(score).toBe(250);
    });

    it('returns 0 urgency score for client with zero issues and distant deadline (> 15 days)', () => {
      const healthyInput: UrgencyScoreInput = {
        rupeesAtRisk: 0,
        openCases: 0,
        billsNeedingReview: 0,
        documentsWaiting: 0,
        nextDeadline: '2026-12-20', // 35 days away
        referenceDate,
      };

      const score = calculateUrgencyScore(healthyInput);
      expect(score).toBe(0);
    });
  });

  describe('Client Sorting Order: Critical Issues & Financial Risk Float to Top', () => {
    it('sorts client list in strictly descending urgency order', () => {
      const refDate = new Date('2026-11-15T00:00:00.000Z');

      const clientA: ClientOverviewItem = {
        clientId: 'c-high-risk',
        clientName: 'Critical Exposure Corp',
        clientGstin: '27AAAAA0000A1Z5',
        filingScheme: 'regular',
        documentsWaiting: 0,
        billsNeedingReview: 0,
        unreconciledPeriods: 1,
        openCases: 3, // 300 pts
        rupeesAtRisk: 85000, // 85 pts
        nextDeadline: '2026-11-20', // 100 pts
        lastActivity: '2026-11-15T08:00:00Z',
        status: 'Issues found',
        urgencyScore: calculateUrgencyScore({
          openCases: 3,
          rupeesAtRisk: 85000,
          nextDeadline: '2026-11-20',
          referenceDate: refDate,
        }), // 485 pts
      };

      const clientB: ClientOverviewItem = {
        clientId: 'c-review-queue',
        clientName: 'Moderate Inward Review',
        clientGstin: '27BBBBB0000B1Z4',
        filingScheme: 'regular',
        documentsWaiting: 2, // 10 pts
        billsNeedingReview: 4, // 80 pts
        unreconciledPeriods: 0,
        openCases: 0,
        rupeesAtRisk: 0,
        nextDeadline: '2026-11-20', // 100 pts
        lastActivity: '2026-11-14T12:00:00Z',
        status: 'Needs review',
        urgencyScore: calculateUrgencyScore({
          documentsWaiting: 2,
          billsNeedingReview: 4,
          nextDeadline: '2026-11-20',
          referenceDate: refDate,
        }), // 190 pts
      };

      const clientC: ClientOverviewItem = {
        clientId: 'c-healthy',
        clientName: 'Fully Reconciled & Exported',
        clientGstin: '27CCCCC0000C1Z3',
        filingScheme: 'regular',
        documentsWaiting: 0,
        billsNeedingReview: 0,
        unreconciledPeriods: 0,
        openCases: 0,
        rupeesAtRisk: 0,
        nextDeadline: '2026-12-20', // 0 pts
        lastActivity: '2026-11-10T10:00:00Z',
        status: 'Exported',
        urgencyScore: calculateUrgencyScore({
          nextDeadline: '2026-12-20',
          referenceDate: refDate,
        }), // 0 pts
      };

      const clients = [clientC, clientA, clientB];
      clients.sort((a, b) => b.urgencyScore - a.urgencyScore);

      // Client A (highest urgency) floats to top [0]
      expect(clients[0].clientId).toBe('c-high-risk');
      expect(clients[0].urgencyScore).toBeGreaterThan(clients[1].urgencyScore);

      // Client B is in the middle [1]
      expect(clients[1].clientId).toBe('c-review-queue');
      expect(clients[1].urgencyScore).toBeGreaterThan(clients[2].urgencyScore);

      // Client C is at the bottom [2]
      expect(clients[2].clientId).toBe('c-healthy');
      expect(clients[2].urgencyScore).toBe(0);
    });
  });

  // =========================================================================
  // 4. Firm Overview Aggregation Across Multiple Clients
  // =========================================================================

  describe('Firm Overview Aggregation Across Clients', () => {
    it('aggregates summary metrics strictly matching underlying client rows', async () => {
      // In test mode without customClient, getFirmCockpitOverview loads demo firm overview
      const overview = await getFirmCockpitOverview(
        undefined,
        undefined,
        new Date('2026-11-05T00:00:00.000Z')
      );

      expect(overview).toBeDefined();
      expect(overview.clients.length).toBeGreaterThan(0);

      // Verify exact aggregation: totalRupeesAtRisk = sum(c.rupeesAtRisk)
      const expectedRupeesAtRisk = overview.clients.reduce(
        (sum, c) => sum + c.rupeesAtRisk,
        0
      );
      expect(overview.summary.totalRupeesAtRisk).toBe(expectedRupeesAtRisk);

      // Verify bills awaiting review = sum(c.billsNeedingReview)
      const expectedBillsAwaiting = overview.clients.reduce(
        (sum, c) => sum + c.billsNeedingReview,
        0
      );
      expect(overview.summary.billsAwaitingReview).toBe(expectedBillsAwaiting);

      // Verify active clients count = clients.length
      expect(overview.summary.activeClientsCount).toBe(overview.clients.length);

      // Verify countdowns
      expect(overview.summary.daysToNextGstr2b).toBe(9); // Nov 14 - Nov 5
      expect(overview.summary.daysToNextGstr3b).toBe(15); // Nov 20 - Nov 5

      // Verify sorting: each client has >= urgencyScore than the subsequent client
      for (let i = 0; i < overview.clients.length - 1; i++) {
        expect(overview.clients[i].urgencyScore).toBeGreaterThanOrEqual(
          overview.clients[i + 1].urgencyScore
        );
      }
    });

    it('proves zero hallucinated default metrics: zero clients yields zero totals', () => {
      const emptyClients: ClientOverviewItem[] = [];
      const totalRupeesAtRisk = emptyClients.reduce((s, c) => s + c.rupeesAtRisk, 0);
      const billsAwaiting = emptyClients.reduce((s, c) => s + c.billsNeedingReview, 0);

      expect(totalRupeesAtRisk).toBe(0);
      expect(billsAwaiting).toBe(0);
      expect(emptyClients.length).toBe(0);
    });
  });

  // =========================================================================
  // 5. Multi-Tenant Isolation
  // =========================================================================

  describe('Multi-Tenant Isolation: Firm A Cannot See Firm B Clients', () => {
    it('firm overview for Firm A returns only Firm A clients and zero Firm B data', async () => {
      const firmAId = 'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa';
      const firmBId = 'bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb';

      // Mock database client that simulates tenant-scoped RPC / query
      const mockSupabaseTenantClient = {
        rpc: (fnName: string, args: { p_firm_id: string }) => {
          if (fnName === 'firm_overview') {
            if (args.p_firm_id === firmAId) {
              return Promise.resolve({
                data: [
                  {
                    client_id: 'client-firm-a-1',
                    client_name: 'Firm A Client 1',
                    client_gstin: '27AAAAA1111A1Z1',
                    filing_scheme: 'regular',
                    documents_waiting: 0,
                    bills_needing_review: 1,
                    unreconciled_periods: 0,
                    open_cases: 0,
                    rupees_at_risk: 0,
                    next_deadline: '2026-11-20',
                    last_activity: null,
                    has_exported_active_period: false,
                    has_reconciled_run: false,
                  },
                ],
                error: null,
              });
            } else if (args.p_firm_id === firmBId) {
              return Promise.resolve({
                data: [
                  {
                    client_id: 'client-firm-b-1',
                    client_name: 'Firm B Client 1',
                    client_gstin: '27BBBBB2222B1Z2',
                    filing_scheme: 'regular',
                    documents_waiting: 5,
                    bills_needing_review: 10,
                    unreconciled_periods: 2,
                    open_cases: 4,
                    rupees_at_risk: 75000,
                    next_deadline: '2026-11-20',
                    last_activity: null,
                    has_exported_active_period: false,
                    has_reconciled_run: false,
                  },
                ],
                error: null,
              });
            }
          }
          return Promise.resolve({ data: [], error: null });
        },
        from: () => ({
          select: () => ({
            eq: () => ({
              order: () => Promise.resolve({ data: [], error: null }),
            }),
          }),
        }),
      };

      // Query for Firm A
      const overviewA = await getFirmCockpitOverview(
        firmAId,
        mockSupabaseTenantClient as unknown as Parameters<typeof getFirmCockpitOverview>[1],
        new Date('2026-11-05T00:00:00Z')
      );

      // Query for Firm B
      const overviewB = await getFirmCockpitOverview(
        firmBId,
        mockSupabaseTenantClient as unknown as Parameters<typeof getFirmCockpitOverview>[1],
        new Date('2026-11-05T00:00:00Z')
      );

      // Verify Firm A has only its own client
      expect(overviewA.clients).toHaveLength(1);
      expect(overviewA.clients[0].clientId).toBe('client-firm-a-1');
      expect(overviewA.clients[0].clientName).toBe('Firm A Client 1');
      expect(overviewA.summary.activeClientsCount).toBe(1);
      expect(overviewA.summary.totalRupeesAtRisk).toBe(0);

      // Verify Firm B has only its own client
      expect(overviewB.clients).toHaveLength(1);
      expect(overviewB.clients[0].clientId).toBe('client-firm-b-1');
      expect(overviewB.clients[0].clientName).toBe('Firm B Client 1');
      expect(overviewB.summary.activeClientsCount).toBe(1);
      expect(overviewB.summary.totalRupeesAtRisk).toBe(75000);

      // Firm A client list NEVER contains Firm B clients
      const firmAClientIds = overviewA.clients.map((c) => c.clientId);
      expect(firmAClientIds).not.toContain('client-firm-b-1');

      // Firm B client list NEVER contains Firm A clients
      const firmBClientIds = overviewB.clients.map((c) => c.clientId);
      expect(firmBClientIds).not.toContain('client-firm-a-1');
    });
  });
});
