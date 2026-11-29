/**
 * GST Saathi — Supplier Case State Machine
 *
 * Implements deterministic transition rules for supplier dispute cases.
 *
 * States:
 *   - 'open': Case newly created from reconciliation exceptions, awaiting staff review/drafting.
 *   - 'awaiting_supplier': Reminder draft sent/marked sent by staff; awaiting supplier response.
 *   - 'resolved': Discrepancy reconciled, accepted, or settled. (Terminal)
 *   - 'abandoned': Discrepancy uncollectible or written off. (Terminal)
 *
 * Transitions:
 *   - open + OPEN_FROM_RUN -> open (idempotent re-run)
 *   - open + MARK_SENT -> awaiting_supplier (+3 days next_action_at)
 *   - awaiting_supplier + MARK_SENT -> awaiting_supplier (+3 days follow-up)
 *   - open | awaiting_supplier + CLOSE_RESOLVED -> resolved (closed_at set, next_action_at cleared)
 *   - open | awaiting_supplier + ABANDON -> abandoned (closed_at set, next_action_at cleared)
 */

export type CaseState = 'open' | 'awaiting_supplier' | 'resolved' | 'abandoned';

export type CaseTransitionEvent =
  | 'OPEN_FROM_RUN'
  | 'MARK_SENT'
  | 'CLOSE_RESOLVED'
  | 'ABANDON';

export interface TransitionInput {
  currentState: CaseState;
  event: CaseTransitionEvent;
  now?: Date;
  followUpDays?: number;
}

export interface TransitionResult {
  nextState: CaseState;
  nextActionAt: Date | null;
  closedAt: Date | null;
}

/**
 * Computes next action timestamp by adding a deterministic number of days (default 3).
 */
export function computeNextActionAt(baseDate: Date = new Date(), days: number = 3): Date {
  const result = new Date(baseDate.getTime());
  result.setUTCDate(result.getUTCDate() + days);
  return result;
}

/**
 * Returns true if the case is in a terminal state (resolved or abandoned).
 */
export function isTerminalCaseState(state: CaseState): boolean {
  return state === 'resolved' || state === 'abandoned';
}

/**
 * Validates whether a state transition is permitted.
 */
export function canTransitionCase(from: CaseState, event: CaseTransitionEvent): boolean {
  if (isTerminalCaseState(from)) {
    return false;
  }

  switch (event) {
    case 'OPEN_FROM_RUN':
      return from === 'open';
    case 'MARK_SENT':
      return from === 'open' || from === 'awaiting_supplier';
    case 'CLOSE_RESOLVED':
    case 'ABANDON':
      return from === 'open' || from === 'awaiting_supplier';
    default:
      return false;
  }
}

/**
 * Deterministically computes the next state and timestamps for a given transition event.
 * Throws an Error if transition is invalid.
 */
export function transitionCaseState(input: TransitionInput): TransitionResult {
  const { currentState, event, now = new Date(), followUpDays = 3 } = input;

  if (!canTransitionCase(currentState, event)) {
    throw new Error(
      `INVALID_CASE_TRANSITION: Cannot transition case from state '${currentState}' with event '${event}'.`
    );
  }

  switch (event) {
    case 'OPEN_FROM_RUN':
      return {
        nextState: 'open',
        nextActionAt: null,
        closedAt: null,
      };

    case 'MARK_SENT':
      return {
        nextState: 'awaiting_supplier',
        nextActionAt: computeNextActionAt(now, followUpDays),
        closedAt: null,
      };

    case 'CLOSE_RESOLVED':
      return {
        nextState: 'resolved',
        nextActionAt: null,
        closedAt: now,
      };

    case 'ABANDON':
      return {
        nextState: 'abandoned',
        nextActionAt: null,
        closedAt: now,
      };
  }
}

/**
 * Human-readable label for case states.
 */
export function getCaseStateLabel(state: CaseState): string {
  switch (state) {
    case 'open':
      return 'Open';
    case 'awaiting_supplier':
      return 'Awaiting Supplier';
    case 'resolved':
      return 'Resolved';
    case 'abandoned':
      return 'Abandoned';
  }
}

/**
 * Token-safe UI badge classes for case states (Light theme only).
 */
export function getCaseStateBadgeClasses(state: CaseState): {
  bg: string;
  text: string;
  border: string;
} {
  switch (state) {
    case 'open':
      return {
        bg: 'bg-amber-50',
        text: 'text-amber-800',
        border: 'border-amber-200',
      };
    case 'awaiting_supplier':
      return {
        bg: 'bg-sky-50',
        text: 'text-sky-800',
        border: 'border-sky-200',
      };
    case 'resolved':
      return {
        bg: 'bg-emerald-50',
        text: 'text-emerald-800',
        border: 'border-emerald-200',
      };
    case 'abandoned':
      return {
        bg: 'bg-slate-100',
        text: 'text-slate-700',
        border: 'border-slate-300',
      };
  }
}
