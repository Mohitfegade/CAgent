import type { Gstr2bImportListItem } from '@/lib/gstr2b/queries';

interface Gstr2bHistoryListProps {
  imports: Gstr2bImportListItem[];
}

export function Gstr2bHistoryList({ imports }: Gstr2bHistoryListProps) {
  if (imports.length === 0) {
    return (
      <div className="rounded-xl border border-line bg-surface p-8 text-center space-y-2">
        <p className="text-base font-semibold text-ink">
          No GSTR-2B imports recorded yet.
        </p>
        <p className="text-xs text-muted max-w-md mx-auto">
          Upload a GSTR-2B JSON file from the GST portal to import counterpart inward invoices and credit notes.
        </p>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-line bg-surface p-6 sm:p-7 space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-base font-bold text-ink">
          GSTR-2B Import History ({imports.length})
        </h3>
      </div>

      <div className="overflow-x-auto rounded-lg border border-line bg-background">
        <table className="w-full text-left text-sm text-ink">
          <thead className="bg-surface border-b border-line text-xs uppercase font-semibold text-muted">
            <tr>
              <th className="p-3.5">Return Period</th>
              <th className="p-3.5">Records</th>
              <th className="p-3.5">Type</th>
              <th className="p-3.5">Import Date</th>
              <th className="p-3.5">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line text-xs font-mono">
            {imports.map((item) => (
              <tr key={item.id} className="hover:bg-surface transition-colors">
                <td className="p-3.5 font-bold font-mono text-ink">
                  {item.return_period_fp}
                </td>
                <td className="p-3.5 font-semibold">
                  {item.record_count} records
                </td>
                <td className="p-3.5">
                  {item.is_recompute ? (
                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium border border-dashed border-ink bg-surface text-ink">
                      Recomputed file
                    </span>
                  ) : (
                    <span className="text-muted">Original Import</span>
                  )}
                </td>
                <td className="p-3.5 text-muted">
                  {new Date(item.created_at).toLocaleDateString('en-IN', {
                    day: '2-digit',
                    month: 'short',
                    year: 'numeric',
                  })}
                </td>
                <td className="p-3.5 capitalize font-medium text-ink">
                  {item.status}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
