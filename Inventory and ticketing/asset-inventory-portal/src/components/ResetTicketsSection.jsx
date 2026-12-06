import { useState } from 'react';
import { callApi } from '../lib/api';
import Icon from './ui/Icon';
import { useToast } from './ui/Toast';

// One-time go-live clean-up (admins): delete every ticket and start the
// ticket numbers again at 001 for every company. Removed after use.
export default function ResetTicketsSection() {
  const toast = useToast();
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);

  const run = async () => {
    setBusy(true);
    try {
      const r = await callApi('reset_tickets', { confirm: typed });
      setDone(r.deleted);
      setTyped('');
      toast('All tickets deleted. Numbering starts again at 001.');
    } catch (e) {
      toast(e.message || 'The reset failed.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card flex flex-col gap-4 border-red-200 p-6 dark:border-red-500/30">
      <div>
        <h2 className="flex items-center gap-2 font-semibold text-red-700 dark:text-red-300"><Icon name="alert" className="h-4 w-4" /> Start tickets from 001</h2>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Deletes <strong>every ticket</strong> with its replies, history and approvals, and starts the numbers again at 001 for every company (ARP-001, CMART-001…). Companies, users, assets and the password vault are not touched. This cannot be undone.
        </p>
      </div>
      {done ? (
        <p className="rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-200">
          Done: {done.tickets} ticket(s), {done.ticketComments} replies/history entries and {done.approvals} approval(s) deleted. The next ticket for each company will be 001.
        </p>
      ) : (
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">
            Type RESET to confirm
            <input className="input w-48" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="RESET" autoComplete="off" />
          </label>
          <button type="button" className="btn bg-red-600 text-white hover:bg-red-700 disabled:opacity-50" disabled={busy || typed !== 'RESET'} onClick={run}>
            {busy ? 'Deleting…' : 'Delete all tickets'}
          </button>
        </div>
      )}
    </section>
  );
}
