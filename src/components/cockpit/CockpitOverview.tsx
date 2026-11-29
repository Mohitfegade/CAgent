import React from 'react';
import { DeadlineCountdownStrip } from './DeadlineCountdownStrip';
import { CapacityBanner } from './CapacityBanner';
import { ClientUrgencyList } from './ClientUrgencyList';
import type { FirmCockpitOverview, TimeTrialItem } from '@/lib/cockpit/types';

export interface CockpitOverviewProps {
  overview: FirmCockpitOverview;
  trials: TimeTrialItem[];
  className?: string;
}

export function CockpitOverview({
  overview,
  trials,
  className = '',
}: CockpitOverviewProps) {
  // Normalize notes (null -> undefined) for CapacityBanner compatibility
  const bannerTrials = trials.map((t) => ({
    ...t,
    notes: t.notes ?? undefined,
  }));

  return (
    <div className={`space-y-8 ${className}`}>
      {/* 1. Statutory Deadline Countdown Strip & Exposure Summary */}
      <DeadlineCountdownStrip summary={overview.summary} />

      {/* 2. Empirical Capacity Benchmark Banner (hidden automatically when zero trials) */}
      <CapacityBanner trials={bannerTrials} />

      {/* 3. Client Compliance & Urgency List */}
      <ClientUrgencyList clients={overview.clients} />
    </div>
  );
}
