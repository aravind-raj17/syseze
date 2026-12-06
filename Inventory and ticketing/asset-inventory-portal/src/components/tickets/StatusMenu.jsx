import { useEffect, useRef, useState } from 'react';
import Icon from '../ui/Icon';
import { isOpenStatus, resolutionOf, statusLabel } from '../../ticketConstants';

const BTN = {
  New: 'bg-sky-600 hover:bg-sky-700 text-white',
  Processing: 'bg-indigo-600 hover:bg-indigo-700 text-white',
  'Awaiting Approval': 'bg-fuchsia-600 hover:bg-fuchsia-700 text-white',
  Pending: 'bg-amber-500 hover:bg-amber-600 text-white',
  Solved: 'bg-emerald-600 hover:bg-emerald-700 text-white',
  Closed: 'bg-slate-600 hover:bg-slate-700 text-white',
};

// Jira-style status button: shows where the ticket is and, when clicked,
// only the moves that make sense from here. Finishing a ticket ("Resolve"
// or "Cancel request") always goes through the Close dialog.
export default function StatusMenu({ ticket, busy, onStatus, onClose, onRetriage }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const off = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    const esc = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', off);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', off); document.removeEventListener('keydown', esc); };
  }, [open]);

  const isOpen = isOpenStatus(ticket.status);
  const res = ticket.status === 'Closed' ? resolutionOf(ticket.resolution) : null;
  const items = isOpen
    ? [
        ticket.status !== 'Processing' && { key: 'Processing', label: 'In progress', hint: 'Work on it now' },
        ticket.status !== 'Pending' && { key: 'Pending', label: 'Waiting on user', hint: 'Paused until the requester replies' },
        onRetriage && { key: '__triage', label: 'Back to triage', hint: 'Wrong type? Classify it again' },
        { divider: true },
        { key: '__resolve', label: 'Resolve…', hint: 'Done, fixed or fulfilled', tone: 'good' },
        { key: '__cancel', label: 'Cancel request…', hint: 'Cancelled, rejected, duplicate…', tone: 'bad' },
      ].filter(Boolean)
    : [{ key: 'Processing', label: 'Reopen', hint: 'Back to In progress' }];

  const pick = (k) => {
    setOpen(false);
    if (k === '__resolve') onClose('completed');
    else if (k === '__cancel') onClose('cancelled');
    else if (k === '__triage') onRetriage();
    else onStatus(k);
  };

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        disabled={busy}
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-semibold shadow-sm transition disabled:opacity-60 ${BTN[ticket.status] || BTN.New}`}
      >
        {statusLabel(ticket.status)}{res ? ` · ${res.label}` : ''}
        <Icon name="chevronDown" className="h-4 w-4" />
      </button>
      {open && (
        <div role="menu" className="animate-fade-up absolute right-0 z-30 mt-2 w-64 overflow-hidden rounded-xl bg-white py-1 shadow-xl ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-700">
          {items.map((it, i) => it.divider ? (
            <div key={`d${i}`} className="my-1 border-t border-slate-100 dark:border-slate-800" />
          ) : (
            <button key={it.key} type="button" role="menuitem" onClick={() => pick(it.key)}
              className="flex w-full flex-col items-start px-4 py-2 text-left hover:bg-slate-50 dark:hover:bg-slate-800">
              <span className={`text-sm font-medium ${it.tone === 'good' ? 'text-emerald-700 dark:text-emerald-300' : it.tone === 'bad' ? 'text-red-600 dark:text-red-400' : 'text-slate-900 dark:text-white'}`}>{it.label}</span>
              <span className="text-xs text-slate-500 dark:text-slate-400">{it.hint}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
