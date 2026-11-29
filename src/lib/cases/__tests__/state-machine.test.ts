import { describe, it, expect } from 'vitest';
import {
  canTransitionCase,
  computeNextActionAt,
  getCaseStateBadgeClasses,
  getCaseStateLabel,
  isTerminalCaseState,
  transitionCaseState,
  type CaseState,
  type CaseTransitionEvent,
} from '../state-machine';

describe('cases/state-machine', () => {
  describe('computeNextActionAt', () => {
    it('adds 3 UTC days by default', () => {
      const base = new Date('2026-11-01T10:00:00.000Z');
      const next = computeNextActionAt(base);
      expect(next.toISOString()).toBe('2026-11-04T10:00:00.000Z');
    });

    it('adds custom days count', () => {
      const base = new Date('2026-11-01T00:00:00.000Z');
      const next = computeNextActionAt(base, 7);
      expect(next.toISOString()).toBe('2026-11-08T00:00:00.000Z');
    });
  });

  describe('isTerminalCaseState', () => {
    it('marks resolved and abandoned as terminal', () => {
      expect(isTerminalCaseState('resolved')).toBe(true);
      expect(isTerminalCaseState('abandoned')).toBe(true);
      expect(isTerminalCaseState('open')).toBe(false);
      expect(isTerminalCaseState('awaiting_supplier')).toBe(false);
    });
  });

  describe('canTransitionCase', () => {
    it('allows valid transitions from open', () => {
      expect(canTransitionCase('open', 'OPEN_FROM_RUN')).toBe(true);
      expect(canTransitionCase('open', 'MARK_SENT')).toBe(true);
      expect(canTransitionCase('open', 'CLOSE_RESOLVED')).toBe(true);
      expect(canTransitionCase('open', 'ABANDON')).toBe(true);
    });

    it('allows valid transitions from awaiting_supplier', () => {
      expect(canTransitionCase('awaiting_supplier', 'OPEN_FROM_RUN')).toBe(false);
      expect(canTransitionCase('awaiting_supplier', 'MARK_SENT')).toBe(true);
      expect(canTransitionCase('awaiting_supplier', 'CLOSE_RESOLVED')).toBe(true);
      expect(canTransitionCase('awaiting_supplier', 'ABANDON')).toBe(true);
    });

    it('rejects any transition from terminal states', () => {
      const terminalStates: CaseState[] = ['resolved', 'abandoned'];
      const events: CaseTransitionEvent[] = ['OPEN_FROM_RUN', 'MARK_SENT', 'CLOSE_RESOLVED', 'ABANDON'];

      for (const st of terminalStates) {
        for (const ev of events) {
          expect(canTransitionCase(st, ev)).toBe(false);
        }
      }
    });
  });

  describe('transitionCaseState', () => {
    const fixedNow = new Date('2026-11-12T12:00:00.000Z');

    it('handles open -> awaiting_supplier via MARK_SENT', () => {
      const res = transitionCaseState({
        currentState: 'open',
        event: 'MARK_SENT',
        now: fixedNow,
      });

      expect(res.nextState).toBe('awaiting_supplier');
      expect(res.nextActionAt?.toISOString()).toBe('2026-11-15T12:00:00.000Z');
      expect(res.closedAt).toBeNull();
    });

    it('handles awaiting_supplier -> awaiting_supplier via MARK_SENT (re-send / follow-up)', () => {
      const res = transitionCaseState({
        currentState: 'awaiting_supplier',
        event: 'MARK_SENT',
        now: fixedNow,
        followUpDays: 5,
      });

      expect(res.nextState).toBe('awaiting_supplier');
      expect(res.nextActionAt?.toISOString()).toBe('2026-11-17T12:00:00.000Z');
      expect(res.closedAt).toBeNull();
    });

    it('handles open -> resolved via CLOSE_RESOLVED', () => {
      const res = transitionCaseState({
        currentState: 'open',
        event: 'CLOSE_RESOLVED',
        now: fixedNow,
      });

      expect(res.nextState).toBe('resolved');
      expect(res.nextActionAt).toBeNull();
      expect(res.closedAt?.toISOString()).toBe('2026-11-12T12:00:00.000Z');
    });

    it('handles awaiting_supplier -> abandoned via ABANDON', () => {
      const res = transitionCaseState({
        currentState: 'awaiting_supplier',
        event: 'ABANDON',
        now: fixedNow,
      });

      expect(res.nextState).toBe('abandoned');
      expect(res.nextActionAt).toBeNull();
      expect(res.closedAt?.toISOString()).toBe('2026-11-12T12:00:00.000Z');
    });

    it('throws on illegal transition from resolved', () => {
      expect(() =>
        transitionCaseState({
          currentState: 'resolved',
          event: 'MARK_SENT',
          now: fixedNow,
        })
      ).toThrowError(/INVALID_CASE_TRANSITION/);
    });
  });

  describe('UI helpers', () => {
    it('returns human labels', () => {
      expect(getCaseStateLabel('open')).toBe('Open');
      expect(getCaseStateLabel('awaiting_supplier')).toBe('Awaiting Supplier');
      expect(getCaseStateLabel('resolved')).toBe('Resolved');
      expect(getCaseStateLabel('abandoned')).toBe('Abandoned');
    });

    it('returns token-safe badge styles', () => {
      const openBadge = getCaseStateBadgeClasses('open');
      expect(openBadge.bg).toContain('amber');
      const resolvedBadge = getCaseStateBadgeClasses('resolved');
      expect(resolvedBadge.bg).toContain('emerald');
    });
  });
});
