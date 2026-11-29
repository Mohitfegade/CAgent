/**
 * GST Saathi — Cockpit Domain Types
 *
 * Types for practitioner cockpit overview, client status state machine,
 * statutory deadline countdowns, time trials, and capacity savings.
 */

export type ClientCockpitStatus =
  | 'No activity yet'
  | 'Documents waiting'
  | 'Needs review'
  | 'Issues found'
  | 'Ready for review'
  | 'Exported';

export interface ClientOverviewItem {
  clientId: string;
  clientName: string;
  clientGstin: string;
  filingScheme: 'regular' | 'qrmp';
  documentsWaiting: number;
  billsNeedingReview: number;
  unreconciledPeriods: number;
  openCases: number;
  rupeesAtRisk: number;
  nextDeadline: string;
  lastActivity: string | null;
  status: ClientCockpitStatus;
  urgencyScore: number;
}

export interface CockpitSummaryMetrics {
  totalRupeesAtRisk: number;
  casesDueToday: number;
  billsAwaitingReview: number;
  activeClientsCount: number;
  daysToNextGstr2b: number;
  daysToNextGstr3b: number;
}

export interface TimeTrialItem {
  id: string;
  firmId: string;
  clientId?: string | null;
  periodFp?: string | null;
  billsCount: number;
  manualMinutes: number;
  platformMinutes: number;
  createdAt: string;
  notes?: string | null;
  // Direct DB column aliases (snake_case)
  bills_count?: number;
  manual_minutes?: number;
  platform_minutes?: number;
}

export interface CapacityMetrics {
  hasTrials: boolean;
  trialsCount: number;
  totalBills: number;
  totalManualMinutes: number;
  totalPlatformMinutes: number;
  savedMinutes: number;
  averageReductionPercent: number;
  label: string;
}

export interface StatusDerivationInput {
  hasExportedActivePeriod?: boolean;
  openCases?: number;
  unmatchedInvoices?: number;
  rupeesAtRisk?: number;
  billsNeedingReview?: number;
  documentsWaiting?: number;
  hasReconciledRun?: boolean;
  totalDocuments?: number;
  totalBills?: number;
  totalRuns?: number;
  totalCases?: number;
}

export interface UrgencyScoreInput {
  rupeesAtRisk?: number;
  openCases?: number;
  billsNeedingReview?: number;
  documentsWaiting?: number;
  nextDeadline?: string | Date;
  referenceDate?: string | Date;
  status?: ClientCockpitStatus;
}

export interface FirmCockpitOverview {
  summary: CockpitSummaryMetrics;
  clients: ClientOverviewItem[];
  capacitySavings: CapacityMetrics | null;
}
