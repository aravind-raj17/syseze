import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAllApprovals } from '../hooks/useApprovals';
import { APPROVAL_STYLES } from '../components/tickets/ApprovalPanel';
import { approvalCost } from '../ticketConstants';
import { fullDate, timeAgo } from '../components/tickets/Conversation';
import EmptyState from '../components/ui/EmptyState';
import Icon from '../components/ui/Icon';

const TABS = ['pending', 'approved', 'rejected', 'all'];

export default function Approvals() {
  const { approvals, loading } = useAllApprovals();
  const [tab, setTab] = useState('pending');
  const navigate = useNavigate();

  const rows = useMemo(() => (tab === 'all' ? approvals : approvals.filter((a) => a.status === tab)), [approvals, tab]);
  const count = (s) => (s === 'all' ? approvals.length : approvals.filter((a) => a.status === s).length);

  return (
    <div className="page">
      <div>
        <h1 className="page-title">Approvals</h1>
        <p className="page-subtitle">Purchases, software, access and onboarding sent to business sponsors for sign-off.</p>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {[
          ['Waiting', count('pending'), 'text-amber-600', 'clock'],
          ['Approved', count('approved'), 'text-emerald-600', 'check'],
          ['Rejected', count('rejected'), 'text-red-600', 'x'],
          ['All requests', count('all'), 'text-brand-600', 'chart'],
        ].map(([label, value, color, icon]) => (
          <div key={label} className="card flex items-center gap-3 p-4">
            <span className={`flex h-10 w-10 items-center justify-center rounded-xl bg-slate-50 dark:bg-slate-800 ${color}`}><Icon name={icon} className="h-5 w-5" /></span>
            <div className="min-w-0">
              <p className="truncate text-lg font-semibold text-slate-900 dark:text-white">{value}</p>
              <p className="text-xs text-slate-500">{label}</p>
            </div>
          </div>
        ))}
      </div>

      <div className="flex gap-1">
        {TABS.map((t) => (
          <button key={t} type="button" onClick={() => setTab(t)} className={`rounded-xl px-3.5 py-2 text-sm font-medium capitalize transition ${tab === t ? 'bg-ink-900 text-white dark:bg-white dark:text-ink-900' : 'bg-white text-slate-600 ring-1 ring-slate-200 dark:bg-slate-900 dark:text-slate-300 dark:ring-slate-800'}`}>
            {t} <span className="opacity-60">({count(t)})</span>
          </button>
        ))}
      </div>

      {loading ? (
        <div className="card h-48 animate-pulse" />
      ) : rows.length === 0 ? (
        <EmptyState icon="approval" title="Nothing here" body="Approval requests are created from a ticket’s Approvals panel." />
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[820px] text-left text-sm">
            <thead className="table-head">
              <tr>
                <th className="px-4 py-3">Request</th>
                <th className="px-4 py-3">Company</th>
                <th className="px-4 py-3">Cost</th>
                <th className="px-4 py-3">Approver</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Requested</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((a) => (
                <tr key={a.id} onClick={() => navigate(`/tickets/${a.ticketId}`)} className="table-row cursor-pointer hover:bg-brand-50/40 dark:hover:bg-slate-800/50">
                  <td className="px-4 py-3">
                    {a.requestType && <p className="text-[11px] font-medium tracking-wide text-slate-500 uppercase">{a.requestType}</p>}
                    <p className="font-medium text-slate-900 dark:text-white">{a.item}</p>
                    <p className="text-xs text-slate-500">{a.ticketRef} · {a.ticketTitle}</p>
                  </td>
                  <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{a.clientName}</td>
                  <td className="px-4 py-3 font-semibold text-slate-800 dark:text-slate-100">{approvalCost(a) || <span className="font-normal text-slate-400">No cost</span>}</td>
                  <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{a.approverName}<span className="block text-xs text-slate-400">{a.approverEmail}</span></td>
                  <td className="px-4 py-3">
                    <span className={`chip ring-1 ring-inset capitalize ${APPROVAL_STYLES[a.status]}`}>{a.status}</span>
                    {a.decidedAt && a.status !== 'pending' && <span className="mt-1 block text-xs text-slate-400">{fullDate(a.decidedAt)}</span>}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-500">{a.requestedByName}<span className="block">{timeAgo(a.createdAt)}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
