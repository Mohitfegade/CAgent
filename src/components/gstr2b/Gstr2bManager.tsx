'use client';

import { Gstr2bUploadCard } from './Gstr2bUploadCard';
import { Gstr2bHistoryList } from './Gstr2bHistoryList';
import type { Gstr2bImportListItem } from '@/lib/gstr2b/queries';

interface Gstr2bManagerProps {
  clientId: string;
  clientGstin: string;
  imports: Gstr2bImportListItem[];
  defaultReturnPeriod?: string;
}

export function Gstr2bManager({
  clientId,
  clientGstin,
  imports,
  defaultReturnPeriod,
}: Gstr2bManagerProps) {
  return (
    <div className="space-y-8">
      <Gstr2bUploadCard
        clientId={clientId}
        clientGstin={clientGstin}
        defaultReturnPeriod={defaultReturnPeriod}
      />
      <Gstr2bHistoryList imports={imports} />
    </div>
  );
}
