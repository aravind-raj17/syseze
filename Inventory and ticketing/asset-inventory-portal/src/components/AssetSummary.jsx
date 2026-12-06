import { useMemo } from 'react';
import { assetSummary } from '../lib/assetStats';

// Clickable headline counts above a company's asset table.
export default function AssetSummary({ assets, onPick, active }) {
  const s = useMemo(() => assetSummary(assets), [assets]);
  const items = [
    ['All', 'In use & stock', s.total, 'text-slate-900 dark:text-white'],
    ['Active', 'Active', s.active, 'text-emerald-600 dark:text-emerald-300'],
    ['Spare', 'Spare', assets.filter((a) => a.status === 'Spare').length, 'text-sky-600 dark:text-sky-300'],
    ['Available', 'Available', assets.filter((a) => a.status === 'Available').length, 'text-teal-600 dark:text-teal-300'],
    ['In Repair', 'In repair', s.repair, 'text-amber-600 dark:text-amber-300'],
    ['Retired', 'Retired', s.retired, 'text-slate-400'],
  ];
  return (
    <div className="flex flex-col gap-2">
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
        {items.map(([key, label, value, tone]) => (
          <button
            key={key}
            type="button"
            onClick={() => onPick(key)}
            className={`card px-4 py-3 text-left transition hover:-translate-y-0.5 ${active === key ? 'ring-2 ring-brand-500' : ''}`}
          >
            <p className="text-xs font-medium text-slate-500">{label}</p>
            <p className={`mt-1 text-2xl font-semibold tracking-tight ${tone}`}>{value}</p>
          </button>
        ))}
      </div>
      {(s.warrantySoon > 0 || s.warrantyExpired > 0) && (
        <p className="text-xs text-slate-500">
          Warranty: {s.warrantySoon > 0 && <span className="font-medium text-amber-600 dark:text-amber-300">{s.warrantySoon} ending within 90 days</span>}
          {s.warrantySoon > 0 && s.warrantyExpired > 0 && ' · '}
          {s.warrantyExpired > 0 && <span className="font-medium text-red-600 dark:text-red-300">{s.warrantyExpired} expired</span>}
        </p>
      )}
    </div>
  );
}
