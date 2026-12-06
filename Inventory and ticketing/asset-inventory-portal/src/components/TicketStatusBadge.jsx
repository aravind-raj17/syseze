import { resolutionOf, statusLabel } from '../ticketConstants';

const STYLES = {
  New: ['bg-sky-50 text-sky-700 ring-sky-600/20 dark:bg-sky-500/10 dark:text-sky-300 dark:ring-sky-400/20', 'bg-sky-500'],
  Processing: ['bg-indigo-50 text-indigo-700 ring-indigo-600/20 dark:bg-indigo-500/10 dark:text-indigo-300 dark:ring-indigo-400/20', 'bg-indigo-500'],
  'Awaiting Approval': ['bg-fuchsia-50 text-fuchsia-700 ring-fuchsia-600/20 dark:bg-fuchsia-500/10 dark:text-fuchsia-300 dark:ring-fuchsia-400/20', 'bg-fuchsia-500'],
  Pending: ['bg-amber-50 text-amber-800 ring-amber-600/20 dark:bg-amber-500/10 dark:text-amber-300 dark:ring-amber-400/20', 'bg-amber-500'],
  Solved: ['bg-emerald-50 text-emerald-700 ring-emerald-600/20 dark:bg-emerald-500/10 dark:text-emerald-300 dark:ring-emerald-400/20', 'bg-emerald-500'],
  Closed: ['bg-slate-100 text-slate-600 ring-slate-500/20 dark:bg-slate-700/50 dark:text-slate-300 dark:ring-slate-400/20', 'bg-slate-400'],
};
const TONE_DOT = { good: 'bg-emerald-500', bad: 'bg-red-500', neutral: 'bg-slate-400' };

// Closed tickets show how they were closed: "Closed · Duplicate".
export default function TicketStatusBadge({ status, resolution, client = false }) {
  const [cls, dot] = STYLES[status] || STYLES.New;
  const res = status === 'Closed' ? resolutionOf(resolution) : null;
  return (
    <span className={`chip ring-1 ring-inset ${cls}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${res ? TONE_DOT[res.tone] : dot}`} />
      {statusLabel(status, { client })}{res ? ` · ${res.label}` : ''}
    </span>
  );
}
