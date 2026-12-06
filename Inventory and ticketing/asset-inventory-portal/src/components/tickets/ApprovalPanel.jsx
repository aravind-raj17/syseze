import { useState } from 'react';
import { useAuth } from '../../auth/AuthContext';
import { approvalUrl, cancelApproval, createApproval, resendApproval } from '../../lib/approvals';
import { CURRENCIES, ticketRef } from '../../ticketConstants';
import Modal from '../ui/Modal';
import Icon from '../ui/Icon';
import { useToast } from '../ui/Toast';
import { fullDate, timeAgo } from './Conversation';

export const APPROVAL_STYLES = {
  pending: 'bg-amber-50 text-amber-800 ring-amber-600/20 dark:bg-amber-500/10 dark:text-amber-300',
  approved: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20 dark:bg-emerald-500/10 dark:text-emerald-300',
  rejected: 'bg-red-50 text-red-700 ring-red-600/20 dark:bg-red-500/10 dark:text-red-300',
  cancelled: 'bg-slate-100 text-slate-500 ring-slate-500/20 dark:bg-slate-800 dark:text-slate-400',
};

export function money(amount, currency) {
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency: currency || 'MYR' }).format(amount || 0);
  } catch {
    return `${currency} ${Number(amount || 0).toFixed(2)}`;
  }
}

function mailtoFor(a) {
  const subject = `Approval needed: ${a.item} (${a.ticketRef})`;
  const body = `Hi ${a.approverName},\n\nPlease review and approve or reject the following request:\n\n` +
    `Item: ${a.item}\nCost: ${money(a.amount, a.currency)}\nTicket: ${a.ticketRef} — ${a.ticketTitle}\n` +
    `${a.notes ? `Notes: ${a.notes}\n` : ''}\nApprove or reject here (no login needed):\n${approvalUrl(a.id)}\n\nThank you,\n${a.requestedByName}`;
  return `mailto:${a.approverEmail}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

export default function ApprovalPanel({ ticket, approvals, client, settings, highlight }) {
  const { me } = useAuth();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [fallback, setFallback] = useState(null); // approval needing manual send
  const [form, setForm] = useState(null);

  const startRequest = () => {
    setForm({
      item: '',
      amount: '',
      currency: settings?.currency || 'MYR',
      notes: '',
      approverName: client?.approverName || client?.contactPerson || '',
      approverEmail: client?.approverEmail || client?.contactEmail || '',
    });
    setError('');
    setOpen(true);
  };

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async () => {
    if (!form.item.trim()) return setError('Describe what needs approval.');
    if (!(Number(form.amount) >= 0) || form.amount === '') return setError('Enter the estimated cost (0 if none).');
    if (!form.approverName.trim() || !/^\S+@\S+\.\S+$/.test(form.approverEmail.trim())) return setError('Enter the approver’s name and a valid email.');
    setSaving(true);
    setError('');
    try {
      const res = await createApproval({ ticket, clientName: client?.name, ...form }, me);
      setOpen(false);
      if (res.emailed) {
        toast(`Approval request emailed to ${form.approverEmail}.`);
      } else {
        setFallback({ id: res.token, ...form, amount: Number(form.amount), ticketRef: ticketRef(ticket), ticketTitle: ticket.title, requestedByName: me.name, reason: res.emailError });
      }
    } catch (err) {
      console.error(err);
      setError('Could not create the approval request. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const copy = async (text) => {
    try {
      await navigator.clipboard.writeText(text);
      toast('Link copied to clipboard.');
    } catch {
      window.prompt('Copy this link:', text);
    }
  };

  const resend = async (a) => {
    try {
      await resendApproval(a.id);
      toast(`Approval email re-sent to ${a.approverEmail}.`);
    } catch (err) {
      toast(`Email could not be sent (${err.message}). Use “Copy link” or “Open in email app” instead.`, 'error');
    }
  };

  const hasPending = approvals.some((a) => a.status === 'pending');

  return (
    <div className={`card flex flex-col gap-3 p-5 ${highlight && approvals.length === 0 ? 'ring-2 ring-fuchsia-200 dark:ring-fuchsia-500/30' : ''}`}>
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
          <Icon name="approval" className="h-4 w-4 text-fuchsia-500" /> Approvals
        </p>
        {!hasPending && (
          <button type="button" className="btn btn-secondary btn-sm" onClick={startRequest}>
            <Icon name="plus" className="h-3.5 w-3.5" /> Request
          </button>
        )}
      </div>

      {approvals.length === 0 && (
        <p className="text-sm text-slate-500 dark:text-slate-400">
          {highlight
            ? 'Hardware change? Send the cost to the client’s approver before ordering.'
            : 'Need sign-off on a cost or change? Send an approval request by email.'}
        </p>
      )}

      {approvals.map((a) => (
        <div key={a.id} className="rounded-xl border border-slate-200 p-3 dark:border-slate-700">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-slate-900 dark:text-white">{a.item}</p>
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">{money(a.amount, a.currency)}</p>
            </div>
            <span className={`chip ring-1 ring-inset capitalize ${APPROVAL_STYLES[a.status]}`}>{a.status}</span>
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            To {a.approverName} &lt;{a.approverEmail}&gt; · {timeAgo(a.createdAt)}
            {a.emailedAt ? ' · emailed' : ''}
          </p>
          {a.status !== 'pending' && a.decidedAt && (
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
              {a.status === 'cancelled' ? '' : `Decided by ${a.decidedByName || a.approverName} on `}{fullDate(a.decidedAt)}
              {a.decisionComment && <span className="mt-1 block italic">&ldquo;{a.decisionComment}&rdquo;</span>}
            </p>
          )}
          {a.status === 'pending' && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => resend(a)}><Icon name="mail" className="h-3.5 w-3.5" /> Resend</button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => copy(approvalUrl(a.id))}><Icon name="copy" className="h-3.5 w-3.5" /> Copy link</button>
              <a className="btn btn-ghost btn-sm" href={mailtoFor(a)}><Icon name="send" className="h-3.5 w-3.5" /> Email app</a>
              <button type="button" className="btn btn-ghost btn-sm text-red-600" onClick={() => cancelApproval(a, me.email)}>Cancel</button>
            </div>
          )}
        </div>
      ))}

      <Modal
        open={open}
        title="Request approval"
        subtitle="The approver gets an email with Approve / Reject buttons — no login needed."
        onClose={() => setOpen(false)}
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setOpen(false)}>Cancel</button>
            <button type="button" className="btn btn-primary" disabled={saving} onClick={submit}>
              <Icon name="send" className="h-4 w-4" /> {saving ? 'Sending…' : 'Send for approval'}
            </button>
          </>
        }
      >
        {form && (
          <div className="flex flex-col gap-4">
            <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">
              What needs approval?
              <input className="input" value={form.item} onChange={set('item')} placeholder="e.g. Replacement battery for Dell Latitude 5420" />
            </label>
            <div className="grid grid-cols-[1fr_120px] gap-3">
              <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">
                Estimated cost
                <input type="number" min="0" step="0.01" className="input" value={form.amount} onChange={set('amount')} placeholder="280.00" />
              </label>
              <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">
                Currency
                <select className="input" value={form.currency} onChange={set('currency')}>
                  {CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </label>
            </div>
            <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">
              Notes for the approver <span className="font-normal text-slate-400">(optional)</span>
              <textarea rows={3} className="input" value={form.notes} onChange={set('notes')} placeholder="Why it is needed, supplier, delivery time, warranty…" />
            </label>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">
                Approver name
                <input className="input" value={form.approverName} onChange={set('approverName')} />
              </label>
              <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">
                Approver email
                <input type="email" className="input" value={form.approverEmail} onChange={set('approverEmail')} />
              </label>
            </div>
            {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-300">{error}</p>}
          </div>
        )}
      </Modal>

      <Modal
        open={!!fallback}
        title="Approval created — send it manually"
        subtitle="The automatic email could not be sent, but the approval link works."
        onClose={() => setFallback(null)}
        footer={<button type="button" className="btn btn-primary" onClick={() => setFallback(null)}>Done</button>}
      >
        {fallback && (
          <div className="flex flex-col gap-3 text-sm">
            <p className="text-slate-600 dark:text-slate-300">Send this link to <strong>{fallback.approverEmail}</strong>. They can approve or reject without logging in.</p>
            <div className="flex gap-2">
              <input readOnly className="input font-mono text-xs" value={approvalUrl(fallback.id)} onFocus={(e) => e.target.select()} />
              <button type="button" className="btn btn-secondary" onClick={() => copy(approvalUrl(fallback.id))}><Icon name="copy" className="h-4 w-4" /></button>
            </div>
            <a className="btn btn-primary self-start" href={mailtoFor(fallback)}><Icon name="mail" className="h-4 w-4" /> Open in my email app</a>
            {fallback.reason && <p className="text-xs text-slate-400">Server message: {fallback.reason}</p>}
          </div>
        )}
      </Modal>
    </div>
  );
}
