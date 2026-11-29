import type { ExportKind, ExportRecord } from '@/lib/domain/exports';

export type { ExportKind, ExportRecord };

export interface ActionResponse<T = unknown> {
  success: boolean;
  data?: T;
  error?: string;
}

export type ReadinessCheckStatus = 'pass' | 'warning';

export interface ReadinessCheck {
  id: 'recon_run' | 'decisions' | 'cases';
  title: string;
  status: ReadinessCheckStatus;
  message: string;
  actionLabel: string;
  actionUrl: string;
}

export interface ReturnPeriodReadiness {
  periodFp: string;
  hasReconRun: boolean;
  reconRunId?: string;
  reconRunDate?: string;
  totalReconItems: number;
  decidedItemsCount: number;
  undecidedItemsCount: number;
  decisionsSummary: {
    accepted: number;
    rejected: number;
    pending: number;
    none: number;
  };
  openCasesCount: number;
  urgentCasesCount: number;
  casesItcAtRisk: number;
  isReady: boolean;
  checks: {
    reconRun: ReadinessCheck;
    decisions: ReadinessCheck;
    cases: ReadinessCheck;
  };
}

export interface ExportItem extends ExportRecord {
  approverName?: string | null;
  downloadUrl?: string | null;
}

export interface ExportGenerationResult {
  exportRecord: ExportItem;
  content: string;
  filename: string;
  mimeType: string;
  payloadHash: string;
}
