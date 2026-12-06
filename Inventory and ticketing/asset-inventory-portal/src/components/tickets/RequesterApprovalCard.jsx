import Icon from '../ui/Icon';
import { fullDate, timeAgo } from './Conversation';

const STYLES = {
  pending: {
    wrap: 'border-fuchsia-200 bg-fuchsia-50/70 dark:border-fuchsia-500/30 dark:bg-fuchsia-500/10',
    icon: 'bg-fuchsia-100 text-fuchsia-600 dark:bg-fuchsia-500/20 dark:text-fuchsia-300',
    chip: 'bg-fuchsia-100 text-fuchsia-700 dark:bg-fuchsia-500/20 dark:text-fuchsia-200',
    label: 'Pending approval',
  },
  approved: {
    wrap: 'border-emerald-200 bg-emerald-50/70 dark:border-emerald-500/30 dark:bg-emerald-500/10',
    icon: 'bg-emerald-100 text-emerald-600 dark:bg-emerald-500/20 dark:text-emerald-300',
    chip: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-200',
    label: 'Approved · in progress',
  },
  rejected: {
    wrap: 'border-red-200 bg-red-50/70 dark:border-red-500/30 dark:bg-red-500/10',
    icon: 'bg-red-100 text-red-600 dark:bg-red-500/20 dark:text-red-300',
    chip: 'bg-red-100 text-red-700 dark:bg-red-500/20 dark:text-red-200',
    label: 'Not approved',
  },
};

// Shown to the person who raised the ticket whenever the technician has
// asked for approval (e.g. a purchase): who it is with, and the outcome.
export default function RequesterApprovalCard({ ticket }) {
  const st = STYLES[ticket.approvalStatus];
  if (!st) return null;
  const item = ticket.approvalItem ? `“${ticket.approvalItem}”` : 'this request';
  const approver = ticket.approverName || 'your approver';
  const by = ticket.approvalDecidedBy || approver;

  return (
    <div className={`flex gap-4 rounded-2xl border p-5 ${st.wrap}`}>
      <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${st.icon}`}>
        <Icon name={ticket.approvalStatus === 'approved' ? 'check' : ticket.approvalStatus === 'rejected' ? 'x' : 'approval'} className="h-5 w-5" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <p className="font-semibold text-slate-900 dark:text-white">Approval</p>
          <span className={`chip ${st.chip}`}>{st.label}</span>
        </div>
        {ticket.approvalType && <p className="mt-0.5 text-xs font-medium text-slate-500 dark:text-slate-400">{ticket.approvalType}</p>}
        <p className="mt-1 text-sm text-slate-700 dark:text-slate-300">
          {ticket.approvalStatus === 'pending' && <>We have asked <strong>{approver}</strong> to approve {item}. Your technician will go ahead as soon as it is approved.</>}
          {ticket.approvalStatus === 'approved' && <><strong>{by}</strong> approved {item}. Your technician is now working on it.</>}
          {ticket.approvalStatus === 'rejected' && <><strong>{by}</strong> did not approve {item}. Your technician will contact you about the next steps.</>}
        </p>
        <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
          {ticket.approvalStatus === 'pending'
            ? ticket.approvalRequestedAt && <span title={fullDate(ticket.approvalRequestedAt)}>Requested {timeAgo(ticket.approvalRequestedAt)}</span>
            : ticket.approvalDecidedAt && <span title={fullDate(ticket.approvalDecidedAt)}>Decided {timeAgo(ticket.approvalDecidedAt)}</span>}
        </p>
      </div>
    </div>
  );
}
