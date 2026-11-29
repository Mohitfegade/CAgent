import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  ComplianceCalendar,
  computeClientComplianceSchedule,
  filterComplianceSchedule,
  calculateDaysRemaining,
  formatStatutoryDate,
  getDayWithSuffix,
  type CalendarClientInput,
} from '../ComplianceCalendar';
import {
  getGstr1DueDate,
  getGstr2bGenerationDate,
  getGstr3bDueDate,
} from '@/lib/period';

describe('ComplianceCalendar & Statutory Schedule Engine', () => {
  // Test fixture data
  const regularClientMH: CalendarClientInput = {
    id: 'client-reg-mh',
    name: 'Sharma General Store',
    gstin: '27AAPFU0939F1ZV',
    stateCode: '27',
    stateName: 'Maharashtra',
    scheme: 'regular',
  };

  const qrmpClientCat1GJ: CalendarClientInput = {
    id: 'client-qrmp-gj',
    name: 'Patel Electronics',
    gstin: '24AABCP1234F1Z5',
    stateCode: '24',
    stateName: 'Gujarat',
    scheme: 'qrmp',
  };

  const qrmpClientCat2DL: CalendarClientInput = {
    id: 'client-qrmp-dl',
    name: 'Delhi Retailers Hub',
    gstin: '07AAAAA0000A1Z5',
    stateCode: '07',
    stateName: 'Delhi',
    scheme: 'qrmp',
  };

  const qrmpClientCat2UP: CalendarClientInput = {
    id: 'client-qrmp-up',
    name: 'Lucknow Handlooms',
    gstin: '09AAACH5678B1Z2',
    stateCode: '09',
    stateName: 'Uttar Pradesh',
    scheme: 'qrmp',
  };

  const testClients: CalendarClientInput[] = [
    regularClientMH,
    qrmpClientCat1GJ,
    qrmpClientCat2DL,
    qrmpClientCat2UP,
  ];

  /* -------------------------------------------------------------------------- */
  /* 1. Verification of Statutory Dates against period.ts (11, 13, 14, 20, 22, 24)*/
  /* -------------------------------------------------------------------------- */
  describe('Statutory Dates Computation against period.ts', () => {
    it('verifies 11th for regular scheme GSTR-1', () => {
      // Period April 2026 ('042026') -> GSTR-1 regular is May 11, 2026
      const schedule = computeClientComplianceSchedule([regularClientMH], '042026', new Date(2026, 4, 1));
      const gstr1 = schedule.find((item) => item.event === 'GSTR-1');

      expect(gstr1).toBeDefined();
      expect(gstr1!.statutoryDay).toBe(11);
      expect(gstr1!.statutoryDate.getDate()).toBe(11);
      expect(gstr1!.statutoryDate.getMonth()).toBe(4); // May (0-indexed)
      expect(gstr1!.statutoryDate.getFullYear()).toBe(2026);

      // Parity check against period.ts
      const periodDueDate = getGstr1DueDate('042026', 'regular');
      expect(gstr1!.statutoryDate.getTime()).toBe(periodDueDate.getTime());
    });

    it('verifies 13th for QRMP scheme GSTR-1 / IFF', () => {
      // Period Q1 (June 2026: '062026') -> GSTR-1 QRMP IFF is July 13, 2026
      const schedule = computeClientComplianceSchedule([qrmpClientCat1GJ], '062026', new Date(2026, 6, 1));
      const gstr1 = schedule.find((item) => item.event === 'GSTR-1');

      expect(gstr1).toBeDefined();
      expect(gstr1!.statutoryDay).toBe(13);
      expect(gstr1!.statutoryDate.getDate()).toBe(13);
      expect(gstr1!.statutoryDate.getMonth()).toBe(6); // July
      expect(gstr1!.statutoryDate.getFullYear()).toBe(2026);

      // Parity check against period.ts
      const periodDueDate = getGstr1DueDate('062026', 'qrmp');
      expect(gstr1!.statutoryDate.getTime()).toBe(periodDueDate.getTime());
    });

    it('verifies 14th for GSTR-2B Auto-generation (IMS Cutoff)', () => {
      // Period April 2026 ('042026') -> GSTR-2B generated May 14, 2026
      const schedule = computeClientComplianceSchedule([regularClientMH], '042026', new Date(2026, 4, 1));
      const gstr2b = schedule.find((item) => item.event === 'GSTR-2B Generation');

      expect(gstr2b).toBeDefined();
      expect(gstr2b!.statutoryDay).toBe(14);
      expect(gstr2b!.statutoryDate.getDate()).toBe(14);
      expect(gstr2b!.statutoryDate.getMonth()).toBe(4); // May
      expect(gstr2b!.statutoryDate.getFullYear()).toBe(2026);

      // Parity check against period.ts
      const periodGenDate = getGstr2bGenerationDate('042026');
      expect(gstr2b!.statutoryDate.getTime()).toBe(periodGenDate.getTime());
    });

    it('verifies 20th for regular scheme GSTR-3B', () => {
      // Period April 2026 ('042026') -> GSTR-3B regular is May 20, 2026
      const schedule = computeClientComplianceSchedule([regularClientMH], '042026', new Date(2026, 4, 1));
      const gstr3b = schedule.find((item) => item.event === 'GSTR-3B');

      expect(gstr3b).toBeDefined();
      expect(gstr3b!.statutoryDay).toBe(20);
      expect(gstr3b!.statutoryDate.getDate()).toBe(20);
      expect(gstr3b!.statutoryDate.getMonth()).toBe(4); // May
      expect(gstr3b!.statutoryDate.getFullYear()).toBe(2026);

      // Parity check against period.ts
      const periodDueDate = getGstr3bDueDate('042026', 'regular');
      expect(gstr3b!.statutoryDate.getTime()).toBe(periodDueDate.getTime());
    });

    it('verifies 22nd for QRMP Category 1 state GSTR-3B', () => {
      // Gujarat ('24') in Q1 ('062026') -> July 22, 2026
      const schedule = computeClientComplianceSchedule([qrmpClientCat1GJ], '062026', new Date(2026, 6, 1));
      const gstr3b = schedule.find((item) => item.event === 'GSTR-3B');

      expect(gstr3b).toBeDefined();
      expect(gstr3b!.statutoryDay).toBe(22);
      expect(gstr3b!.statutoryDate.getDate()).toBe(22);
      expect(gstr3b!.statutoryDate.getMonth()).toBe(6); // July
      expect(gstr3b!.statutoryDate.getFullYear()).toBe(2026);

      // Parity check against period.ts
      const periodDueDate = getGstr3bDueDate('062026', 'qrmp', '24');
      expect(gstr3b!.statutoryDate.getTime()).toBe(periodDueDate.getTime());
    });

    it('verifies 24th for QRMP Category 2 state GSTR-3B', () => {
      // Delhi ('07') in Q1 ('062026') -> July 24, 2026
      const schedule = computeClientComplianceSchedule([qrmpClientCat2DL], '062026', new Date(2026, 6, 1));
      const gstr3b = schedule.find((item) => item.event === 'GSTR-3B');

      expect(gstr3b).toBeDefined();
      expect(gstr3b!.statutoryDay).toBe(24);
      expect(gstr3b!.statutoryDate.getDate()).toBe(24);
      expect(gstr3b!.statutoryDate.getMonth()).toBe(6); // July
      expect(gstr3b!.statutoryDate.getFullYear()).toBe(2026);

      // Parity check against period.ts
      const periodDueDate = getGstr3bDueDate('062026', 'qrmp', '07');
      expect(gstr3b!.statutoryDate.getTime()).toBe(periodDueDate.getTime());
    });
  });

  /* -------------------------------------------------------------------------- */
  /* 2. Category 1 vs Category 2 QRMP State Handling                            */
  /* -------------------------------------------------------------------------- */
  describe('Category 1 vs Category 2 QRMP State Handling', () => {
    it('correctly discriminates Category 1 (22nd) and Category 2 (24th) states', () => {
      const qrmpClients: CalendarClientInput[] = [
        { id: 'c-mh', name: 'MH Trader', gstin: '27AABCM1111A1Z1', stateCode: '27', scheme: 'qrmp' },
        { id: 'c-ka', name: 'KA Trader', gstin: '29AABCK2222B1Z2', stateCode: '29', scheme: 'qrmp' },
        { id: 'c-tn', name: 'TN Trader', gstin: '33AABCT3333C1Z3', stateCode: '33', scheme: 'qrmp' },
        { id: 'c-dl', name: 'DL Trader', gstin: '07AABCD4444D1Z4', stateCode: '07', scheme: 'qrmp' },
        { id: 'c-up', name: 'UP Trader', gstin: '09AABCU5555E1Z5', stateCode: '09', scheme: 'qrmp' },
        { id: 'c-wb', name: 'WB Trader', gstin: '19AABCW6666F1Z6', stateCode: '19', scheme: 'qrmp' },
        { id: 'c-pb', name: 'PB Trader', gstin: '03AABCP7777G1Z7', stateCode: '03', scheme: 'qrmp' },
      ];

      const schedule = computeClientComplianceSchedule(qrmpClients, '062026');
      const gstr3bItems = schedule.filter((it) => it.event === 'GSTR-3B');

      // Category 1: MH (27), KA (29), TN (33) -> 22nd
      const cat1Items = gstr3bItems.filter((it) => ['27', '29', '33'].includes(it.stateCode));
      expect(cat1Items).toHaveLength(3);
      for (const item of cat1Items) {
        expect(item.statutoryDay).toBe(22);
      }

      // Category 2: DL (07), UP (09), WB (19), PB (03) -> 24th
      const cat2Items = gstr3bItems.filter((it) => ['07', '09', '19', '03'].includes(it.stateCode));
      expect(cat2Items).toHaveLength(4);
      for (const item of cat2Items) {
        expect(item.statutoryDay).toBe(24);
      }
    });
  });

  /* -------------------------------------------------------------------------- */
  /* 3. Mandatory Statutory Notices Presence                                    */
  /* -------------------------------------------------------------------------- */
  describe('Mandatory Statutory Notices', () => {
    it('prominently renders Notice 1: portal verification notice', () => {
      const html = renderToStaticMarkup(
        <ComplianceCalendar clients={testClients} period="062026" />
      );
      expect(html).toContain('Statutory compliance schedule: verify dates on the GST portal.');
    });

    it('prominently renders Notice 2: mandatory 14th IMS cutoff notice', () => {
      const html = renderToStaticMarkup(
        <ComplianceCalendar clients={testClients} period="062026" />
      );
      expect(html).toContain(
        'Invoices with no action are treated as accepted when GSTR-2B is generated on the 14th.'
      );
    });

    it('prominently renders Notice 3: "Interest under Section 50" notice and strictly NO "18%" or "24%" interest rates', () => {
      const html = renderToStaticMarkup(
        <ComplianceCalendar clients={testClients} period="062026" />
      );

      // Mandatory statutory reference
      expect(html).toContain('Interest under Section 50 applies to delayed statutory payments.');
      expect(html).toContain('Interest under Section 50');

      // STRICTLY ZERO fixed percentages like 18% or 24% for interest
      expect(html).not.toMatch(/18\s*%/);
      expect(html).not.toMatch(/24\s*%/);
      expect(html).not.toMatch(/18\s*percent/i);
      expect(html).not.toMatch(/24\s*percent/i);
    });
  });

  /* -------------------------------------------------------------------------- */
  /* 4. Filter Behavior                                                         */
  /* -------------------------------------------------------------------------- */
  describe('Filter Behavior', () => {
    const allSchedule = computeClientComplianceSchedule(testClients, '062026');

    it('filters strictly by event type', () => {
      const gstr1Only = filterComplianceSchedule(allSchedule, { eventType: 'GSTR-1' });
      expect(gstr1Only.length).toBeGreaterThan(0);
      expect(gstr1Only.every((i) => i.event === 'GSTR-1')).toBe(true);

      const gstr2bOnly = filterComplianceSchedule(allSchedule, { eventType: 'GSTR-2B Generation' });
      expect(gstr2bOnly.length).toBeGreaterThan(0);
      expect(gstr2bOnly.every((i) => i.event === 'GSTR-2B Generation')).toBe(true);

      const gstr3bOnly = filterComplianceSchedule(allSchedule, { eventType: 'GSTR-3B' });
      expect(gstr3bOnly.length).toBeGreaterThan(0);
      expect(gstr3bOnly.every((i) => i.event === 'GSTR-3B')).toBe(true);

      const allEvents = filterComplianceSchedule(allSchedule, { eventType: 'all' });
      expect(allEvents.length).toBe(allSchedule.length);
    });

    it('filters strictly by scheme', () => {
      const regularOnly = filterComplianceSchedule(allSchedule, { scheme: 'regular' });
      expect(regularOnly.length).toBeGreaterThan(0);
      expect(regularOnly.every((i) => i.scheme === 'regular')).toBe(true);

      const qrmpOnly = filterComplianceSchedule(allSchedule, { scheme: 'qrmp' });
      expect(qrmpOnly.length).toBeGreaterThan(0);
      expect(qrmpOnly.every((i) => i.scheme === 'qrmp')).toBe(true);

      const allSchemes = filterComplianceSchedule(allSchedule, { scheme: 'all' });
      expect(allSchemes.length).toBe(allSchedule.length);
    });

    it('filters by search term matching client name or GSTIN', () => {
      const searchSharma = filterComplianceSchedule(allSchedule, { search: 'Sharma' });
      expect(searchSharma.length).toBe(3); // 3 events for Sharma
      expect(searchSharma.every((i) => i.clientName.includes('Sharma'))).toBe(true);

      const searchGstin = filterComplianceSchedule(allSchedule, { search: '07AAAAA0000A1Z5' });
      expect(searchGstin.length).toBe(3);
      expect(searchGstin.every((i) => i.gstin === '07AAAAA0000A1Z5')).toBe(true);
    });

    it('renders filtered view when initialEventType is specified', () => {
      const html = renderToStaticMarkup(
        <ComplianceCalendar
          clients={testClients}
          period="062026"
          initialEventType="GSTR-1"
        />
      );

      // Should render GSTR-1 rows
      expect(html).toContain('GSTR-1');
      // Should not render GSTR-2B Generation in table rows
      expect(html).not.toContain('GSTR-2B Auto-generation (IMS Cutoff)');
    });

    it('renders filtered view when initialScheme is specified', () => {
      const html = renderToStaticMarkup(
        <ComplianceCalendar
          clients={testClients}
          period="062026"
          initialScheme="regular"
        />
      );

      // Should render Sharma General Store (regular)
      expect(html).toContain('Sharma General Store');
      // Should not render Patel Electronics (QRMP) in the table
      expect(html).not.toContain('Patel Electronics');
    });
  });

  /* -------------------------------------------------------------------------- */
  /* 5. Schedule View Properties & Direct Client Links                         */
  /* -------------------------------------------------------------------------- */
  describe('Client Schedule View & Navigation', () => {
    it('renders all required schedule columns: Client Name, GSTIN, State, Scheme, Event, Date, Days Remaining', () => {
      // Pass referenceDate before May 11, 2026 to verify positive days remaining display
      const refDate = new Date(2026, 4, 1); // May 1, 2026
      const html = renderToStaticMarkup(
        <ComplianceCalendar
          clients={[regularClientMH]}
          period="042026"
          referenceDate={refDate}
        />
      );

      expect(html).toContain('Sharma General Store');
      expect(html).toContain('27AAPFU0939F1ZV');
      expect(html).toContain('Maharashtra');
      expect(html).toContain('Regular');
      expect(html).toContain('GSTR-1');
      expect(html).toContain('11th');
      expect(html).toContain('days remaining');
    });

    it('renders "Due today" badge when statutory date matches reference date', () => {
      const todayRef = new Date(2026, 4, 11); // May 11, 2026 (same day as GSTR-1)
      const html = renderToStaticMarkup(
        <ComplianceCalendar
          clients={[regularClientMH]}
          period="042026"
          referenceDate={todayRef}
          initialEventType="GSTR-1"
        />
      );

      expect(html).toContain('Due today');
    });

    it('renders "Action overdue" badge when statutory date is in the past', () => {
      const pastRef = new Date(2026, 4, 15); // May 15, 2026 (after May 11 GSTR-1)
      const html = renderToStaticMarkup(
        <ComplianceCalendar
          clients={[regularClientMH]}
          period="042026"
          referenceDate={pastRef}
          initialEventType="GSTR-1"
        />
      );

      expect(html).toContain('Action overdue');
    });

    it('provides direct links to client workspace (/app/clients/[id]) and reconciliation', () => {
      const html = renderToStaticMarkup(
        <ComplianceCalendar clients={[regularClientMH]} period="042026" />
      );

      expect(html).toContain('/app/clients/client-reg-mh');
      expect(html).toContain('/app/clients/client-reg-mh/reconciliation');
    });

    it('maintains minimum 48px touch targets for buttons and filters', () => {
      const html = renderToStaticMarkup(
        <ComplianceCalendar clients={[regularClientMH]} period="042026" />
      );

      // Must contain min-h-[48px] on interactive buttons/links
      expect(html).toContain('min-h-[48px]');
    });
  });

  /* -------------------------------------------------------------------------- */
  /* 6. Days Remaining Calculation & Suffix Formatting                         */
  /* -------------------------------------------------------------------------- */
  describe('Days Remaining Calculation & Formatting Helpers', () => {
    it('calculates days remaining deterministically', () => {
      const refDate = new Date(2026, 4, 10); // May 10, 2026
      const targetDate = new Date(2026, 4, 11); // May 11, 2026
      expect(calculateDaysRemaining(targetDate, refDate)).toBe(1);

      // Same day -> 0 (Due today)
      expect(calculateDaysRemaining(refDate, refDate)).toBe(0);

      // Target before ref -> negative (Overdue)
      const pastDate = new Date(2026, 4, 8);
      expect(calculateDaysRemaining(pastDate, refDate)).toBe(-2);
    });

    it('formats date and day suffixes correctly', () => {
      expect(getDayWithSuffix(11)).toBe('11th');
      expect(getDayWithSuffix(13)).toBe('13th');
      expect(getDayWithSuffix(14)).toBe('14th');
      expect(getDayWithSuffix(20)).toBe('20th');
      expect(getDayWithSuffix(22)).toBe('22nd');
      expect(getDayWithSuffix(24)).toBe('24th');

      const d = new Date(2026, 4, 11); // May 11, 2026
      expect(formatStatutoryDate(d)).toBe('11 May 2026');
    });
  });
});
