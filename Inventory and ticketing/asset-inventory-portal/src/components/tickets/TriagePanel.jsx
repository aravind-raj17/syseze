import { useState } from 'react';
import Icon from '../ui/Icon';
import { TICKET_TYPE_INFO, typeInfo } from '../../ticketConstants';
import { ApprovalSender } from './ApprovalPanel';

const TONES = {
  red: 'text-red-600 bg-red-50 dark:bg-red-500/10 dark:text-red-300',
  amber: 'text-amber-700 bg-amber-50 dark:bg-amber-500/10 dark:text-amber-300',
  fuchsia: 'text-fuchsia-700 bg-fuchsia-50 dark:bg-fuchsia-500/10 dark:text-fuchsia-300',
  emerald: 'text-emerald-700 bg-emerald-50 dark:bg-emerald-500/10 dark:text-emerald-300',
};

// Shown on a ticket nobody has classified yet. The technician decides what
// kind of ticket it is; that also starts work on it.
// Standard requests: picking the type opens the sponsor picker right here;
// sending triages the ticket and emails the sponsor in one step.
export default function TriagePanel({ ticket, client, onPick, onTriage, onFallback, busy }) {
  const [picked, setPicked] = useState('');
  const pickedInfo = typeInfo(picked);
  return (
    <div className="card flex flex-col gap-4 p-5 ring-2 ring-sky-200 dark:ring-sky-500/30">
      <div className="flex items-start gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-600 dark:bg-sky-500/10 dark:text-sky-300">
          <Icon name="filter" className="h-5 w-5" />
        </span>
        <div>
          <p className="font-semibold text-slate-900 dark:text-white">Triage this ticket</p>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Read the request from {ticket.requesterName || ticket.requester}, then choose what kind of ticket it is.
            {!ticket.assignedTo && ' It will be assigned to you.'}
          </p>
        </div>
      </div>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {TICKET_TYPE_INFO.map((t) => (
          <button
            key={t.key}
            type="button"
            disabled={busy}
            onClick={() => { setPicked(t.key); if (!t.needsApproval) onPick(t.key); }}
            className={`flex items-start gap-3 rounded-xl border p-3 text-left transition hover:border-brand-400 hover:bg-brand-50/40 disabled:opacity-60 dark:hover:bg-brand-500/5 ${picked === t.key ? 'border-brand-500' : 'border-slate-200 dark:border-slate-700'}`}
          >
            <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${TONES[t.tone]}`}>
              <Icon name={t.icon} className="h-4 w-4" />
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-semibold text-slate-900 dark:text-white">{t.label}</span>
              <span className="block text-xs text-slate-500 dark:text-slate-400">{t.hint}</span>
              {t.needsApproval && <span className="mt-1 inline-block text-[11px] font-medium text-fuchsia-700 dark:text-fuchsia-300">Goes to the business sponsor</span>}
            </span>
          </button>
        ))}
      </div>
      {pickedInfo?.needsApproval && (
        <div className="flex flex-col gap-3 rounded-xl border border-fuchsia-200 bg-fuchsia-50/40 p-4 dark:border-fuchsia-500/30 dark:bg-fuchsia-500/5">
          <p className="text-sm text-slate-700 dark:text-slate-200">
            <strong>{pickedInfo.label}</strong> — who should approve it? They will get an email showing this request as {ticket.requesterName || 'the user'} wrote it, with Approve / Reject buttons.
          </p>
          <ApprovalSender key={picked} ticket={ticket} client={client} typeKey={picked} beforeSend={() => onTriage(picked)} sendLabel="Send for approval" onFallback={onFallback}>
            <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => onPick(picked)}>Triage only, send later</button>
          </ApprovalSender>
        </div>
      )}
    </div>
  );
}

export function TypeChip({ type }) {
  const t = TICKET_TYPE_INFO.find((x) => x.key === type);
  if (!type) return <span className="chip bg-sky-50 text-sky-700 dark:bg-sky-500/10 dark:text-sky-300">Needs triage</span>;
  return <span className={`chip ${t ? TONES[t.tone] : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'}`}>{t ? t.label : type}</span>;
}
