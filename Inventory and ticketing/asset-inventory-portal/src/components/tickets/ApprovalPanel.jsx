import { useMemo, useState } from 'react';
import { useAuth } from '../../auth/AuthContext';
import { useUsers } from '../../hooks/useUsers';
import { approvalUrl, cancelApproval, createApproval, resendApproval } from '../../lib/approvals';
import { approvalCost, ticketRef, typeLabel } from '../../ticketConstants';
import Avatar from '../ui/Avatar';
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
  const cost = approvalCost(a);
  const subject = `Approval needed: ${a.requestType ? `${a.requestType} — ` : ''}${a.item}${cost ? ` (${cost})` : ''} [${a.ticketRef}]`;
  const body = `Hi ${a.approverName},\n\nPlease review and approve or reject the following request:\n\n` +
    `${a.requestType ? `Type: ${a.requestType}\n` : ''}What: ${a.item}\n${cost ? `Cost: ${cost}\n` : ''}Ticket: ${a.ticketRef} — ${a.ticketTitle}\n` +
    `${a.notes ? `Notes: ${a.notes}\n` : ''}\nApprove or reject here (no login needed):\n${approvalUrl(a.id)}\n\nThank you,\n${a.requestedByName}`;
  return `mailto:${a.approverEmail}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

const norm = (e) => (e || '').trim().toLowerCase();

// Type-ahead over the company's registered people; business sponsors first.
function SponsorPicker({ candidates, name, email, onPick, onName, onEmail }) {
  const [open, setOpen] = useState(false);
  const q = name.trim().toLowerCase();
  const matches = candidates
    .filter((c) => !q || c.name.toLowerCase().includes(q) || c.email.includes(q))
    .slice(0, 8);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">
        <label htmlFor="sponsor-name">Business sponsor (approver)</label>
        <input
          id="sponsor-name"
          className="input"
          autoComplete="off"
          value={name}
          placeholder="Start typing a name…"
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          onChange={(e) => { onName(e.target.value); setOpen(true); }}
        />
        {open && matches.length > 0 && (
          <ul className="mt-1 max-h-56 w-full overflow-auto rounded-xl border border-slate-200 bg-white p-1 shadow-lg dark:border-slate-700 dark:bg-slate-900">
            {matches.map((c) => (
              <li key={c.email}>
                <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => { onPick(c); setOpen(false); }}
                  className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-slate-50 dark:hover:bg-slate-800">
                  <Avatar name={c.name} size="sm" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium text-slate-900 dark:text-white">{c.name}</span>
                    <span className="block truncate text-xs font-normal text-slate-500">{c.email}</span>
                  </span>
                  {c.sponsor && <span className="chip bg-amber-50 text-[10px] text-amber-700 ring-1 ring-inset ring-amber-600/20 dark:bg-amber-500/10 dark:text-amber-300">Sponsor</span>}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {email && candidates.some((c) => c.email === email) ? (
        <p className="-mt-1 text-xs text-slate-500">{email}</p>
      ) : (
        <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">
          Sponsor email
          <input type="email" className="input" value={email} onChange={(e) => onEmail(e.target.value)} placeholder="Not registered? Type their email" />
        </label>
      )}
    </div>
  );
}

// People who can approve: active users of this ticket's company (sponsors
// first), plus the company's default approver. Never the person who raised
// the ticket, and never the technician asking.
function useSponsorCandidates(ticket, client) {
  const { me } = useAuth();
  const { users } = useUsers();
  return useMemo(() => {
    const blocked = new Set([norm(ticket.requester), norm(me?.email)]);
    const list = users
      .filter((u) => u.role === 'client' && u.clientId === ticket.clientId && u.active !== false && u.email)
      .map((u) => ({ name: u.name || u.email, email: norm(u.email), sponsor: !!u.isSponsor }));
    if (client?.approverEmail && !list.some((c) => c.email === norm(client.approverEmail))) {
      list.push({ name: client.approverName || client.approverEmail, email: norm(client.approverEmail), sponsor: true });
    }
    return list
      .filter((c) => !blocked.has(c.email))
      .sort((a, b) => Number(b.sponsor) - Number(a.sponsor) || a.name.localeCompare(b.name));
  }, [users, ticket.clientId, ticket.requester, client, me?.email]);
}

// Inline "send to the business sponsor": the technician only picks who
// approves. The sponsor's email shows the ticket itself (title + what the
// user wrote), so there is nothing else to fill in.
export function ApprovalSender({ ticket, client, typeKey, beforeSend, sendLabel = 'Send for approval', onFallback, children }) {
  const { me } = useAuth();
  const toast = useToast();
  const candidates = useSponsorCandidates(ticket, client);
  const only = candidates.filter((c) => c.sponsor);
  const [name, setName] = useState(only.length === 1 ? only[0].name : '');
  const [email, setEmail] = useState(only.length === 1 ? only[0].email : '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const send = async () => {
    if (!name.trim() || !/^\S+@\S+\.\S+$/.test(email.trim())) return setError('Choose the business sponsor (name and a valid email).');
    if (norm(email) === norm(ticket.requester)) return setError('The approver must be someone other than the person who raised this request.');
    if (norm(email) === norm(me.email)) return setError('You cannot approve your own request. Choose the business sponsor.');
    setSaving(true);
    setError('');
    try {
      await beforeSend?.();
      const form = { requestType: typeLabel(typeKey || ticket.type), item: ticket.title, costText: '', notes: '', approverName: name, approverEmail: email };
      const res = await createApproval({ ticket, clientName: client?.name, ...form }, me);
      if (res.emailed) toast(`Sent to ${name} for approval.`);
      else onFallback?.({ id: res.token, ...form, ticketRef: ticketRef(ticket), ticketTitle: ticket.title, requestedByName: me.name, reason: res.emailError });
    } catch (err) {
      console.error(err);
      setError('Could not send for approval. Please try again.');
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <SponsorPicker
        candidates={candidates}
        name={name}
        email={email}
        onPick={(c) => { setName(c.name); setEmail(c.email); setError(''); }}
        onName={(v) => { setName(v); setEmail(''); }}
        onEmail={setEmail}
      />
      {candidates.length === 0 && (
        <p className="text-xs text-slate-500">No registered people for this company yet — type the sponsor’s name and email. Tick <strong>Business sponsor</strong> on people in Users &amp; access so they are suggested here.</p>
      )}
      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-300">{error}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="btn btn-primary" disabled={saving} onClick={send}>
          <Icon name="send" className="h-4 w-4" /> {saving ? 'Sending…' : sendLabel}
        </button>
        {children}
      </div>
    </div>
  );
}

// Shown only if the automatic email could not be sent.
export function ApprovalFallbackModal({ fallback, onClose }) {
  const toast = useToast();
  const copy = async (text) => {
    try { await navigator.clipboard.writeText(text); toast('Link copied to clipboard.'); } catch { window.prompt('Copy this link:', text); }
  };
  return (
    <Modal
      open={!!fallback}
      title="Approval created — send it manually"
      subtitle="The automatic email could not be sent, but the approval link works."
      onClose={onClose}
      footer={<button type="button" className="btn btn-primary" onClick={onClose}>Done</button>}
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
  );
}

export default function ApprovalPanel({ ticket, approvals, client, onFallback }) {
  const { me } = useAuth();
  const toast = useToast();
  const [asking, setAsking] = useState(false);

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
  const hasApproved = approvals.some((a) => a.status === 'approved');
  const showSender = !hasPending && (asking || (!hasApproved && approvals.length === 0));

  return (
    <div className={`card flex flex-col gap-3 p-5 ${approvals.length === 0 ? 'ring-2 ring-fuchsia-200 dark:ring-fuchsia-500/30' : ''}`}>
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
          <Icon name="approval" className="h-4 w-4 text-fuchsia-500" /> Business sponsor approval
        </p>
        {!hasPending && !showSender && (
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setAsking(true)}>
            <Icon name="plus" className="h-3.5 w-3.5" /> Ask again
          </button>
        )}
      </div>

      {showSender && (
        <>
          <p className="text-sm text-slate-500 dark:text-slate-400">This request needs the business sponsor’s approval. They will see the request exactly as the user wrote it.</p>
          <ApprovalSender ticket={ticket} client={client} onFallback={onFallback}>
            {asking && <button type="button" className="btn btn-ghost" onClick={() => setAsking(false)}>Cancel</button>}
          </ApprovalSender>
        </>
      )}

      {approvals.map((a) => (
        <div key={a.id} className="rounded-xl border border-slate-200 p-3 dark:border-slate-700">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              {a.requestType && <p className="text-[11px] font-medium tracking-wide text-slate-500 uppercase">{a.requestType}</p>}
              <p className="truncate text-sm font-medium text-slate-900 dark:text-white">{a.item}</p>
              {approvalCost(a) && <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">{approvalCost(a)}</p>}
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
    </div>
  );
}
