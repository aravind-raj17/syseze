import Icon from '../ui/Icon';
import { resolutionLabel } from '../../ticketConstants';

// Visual progress for a ticket. "Awaiting approval" only appears as a step
// when the ticket actually went through an approval.
export default function StatusStepper({ ticket }) {
  const withApproval = ticket.status === 'Awaiting Approval' || !!ticket.approvalStatus;
  const steps = [
    { key: 'New', label: 'Submitted' },
    { key: 'Processing', label: 'In progress' },
    ...(withApproval ? [{ key: 'Awaiting Approval', label: 'Approval' }] : []),
    { key: 'Closed', label: ticket.status === 'Closed' && ticket.resolution ? resolutionLabel(ticket.resolution) : 'Closed' },
  ];
  const orderOf = (s) => {
    if (s === 'Pending') return steps.findIndex((x) => x.key === 'Processing');
    if (s === 'Solved') return steps.length - 1;
    const i = steps.findIndex((x) => x.key === s);
    return i === -1 ? 0 : i;
  };
  let current = orderOf(ticket.status);
  // After an approval decision the ticket goes back to "Processing", but the
  // approval step itself is done.
  if (withApproval && ticket.status === 'Processing' && ticket.approvalStatus && ticket.approvalStatus !== 'pending') {
    current = steps.findIndex((x) => x.key === 'Awaiting Approval');
  }

  return (
    <ol className="flex w-full items-center">
      {steps.map((s, i) => {
        const done = i < current || (i === current && s.key === 'Closed');
        const active = i === current && !done;
        return (
          <li key={s.key} className={`flex items-center ${i < steps.length - 1 ? 'flex-1' : ''}`}>
            <div className="flex flex-col items-center gap-1.5">
              <span
                className={`flex h-8 w-8 items-center justify-center rounded-full border-2 text-xs font-semibold transition ${
                  done
                    ? 'border-emerald-500 bg-emerald-500 text-white'
                    : active
                      ? 'border-brand-500 bg-brand-50 text-brand-700 ring-4 ring-brand-100 dark:bg-brand-500/15 dark:text-brand-300 dark:ring-brand-500/20'
                      : 'border-slate-200 bg-white text-slate-400 dark:border-slate-700 dark:bg-slate-900'
                }`}
              >
                {done ? <Icon name="check" className="h-4 w-4" strokeWidth={2.5} /> : i + 1}
              </span>
              <span className={`text-[11px] font-medium whitespace-nowrap sm:text-xs ${active ? 'text-brand-700 dark:text-brand-300' : done ? 'text-slate-700 dark:text-slate-200' : 'text-slate-400'}`}>
                {s.label}
              </span>
            </div>
            {i < steps.length - 1 && (
              <span className={`mx-1 mb-5 h-0.5 flex-1 rounded-full sm:mx-2 ${i < current ? 'bg-emerald-500' : 'bg-slate-200 dark:bg-slate-700'}`} />
            )}
          </li>
        );
      })}
    </ol>
  );
}
