import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../../auth/AuthContext';
import { useUsers } from '../../hooks/useUsers';
import { cancelApproval, createApproval, getApprovalLink, resendApproval } from '../../lib/approvals';
import { approvalCost, isOpenStatus, ticketRef, typeLabel } from '../../ticketConstants';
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

function mailtoFor(a, url) {
  const cost = approvalCost(a);
  const subject = `Approval needed: ${a.requestType ? `${a.requestType} — ` : ''}${a.item}${cost ? ` (${cost})` : ''} [${a.ticketRef}]`;
  const body = `Hi ${a.approverName},\n\nPlease review and approve or reject the following request:\n\n` +
    `${a.requestType ? `Type: ${a.requestType}\n` : ''}What: ${a.item}\n${cost ? `Cost: ${cost}\n` : ''}Ticket: ${a.ticketRef} — ${a.ticketTitle}\n` +
    `${a.notes ? `Notes: ${a.notes}\n` : ''}\nApprove or reject here (no login needed):\n${url}\n\nThank you,\n${a.requestedByName}`;
  return `mailto:${a.approverEmail}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

const norm = (e) => (e || '').trim().toLowerCase();

// People who can approve: active users of this ticket's company (sponsors
// first), plus the company's default approver. Never the person who raised
// the ticket, and never the technician asking.
function useSponsorCandidates(ticket, client) {
  const { me } = useAuth();
  const { users } = useUsers();
  return useMemo(() => {
    const blocked = new Set([norm(ticket.requester), norm(me?.email)]);
    const list = users
      .filter((u) => ['client', 'manager'].includes(u.role) && u.clientId === ticket.clientId && u.active !== false && u.email)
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
  const sponsors = candidates.filter((c) => c.sponsor);
  const [email, setEmail] = useState(sponsors.length === 1 ? sponsors[0].email : '');
  const chosen = candidates.find((c) => c.email === email);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const send = async () => {
    if (!chosen) return setError('Select the business sponsor.');
    const name = chosen.name;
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
      {candidates.length > 0 ? (
        <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">
          Business sponsor
          <select className="input" value={email} onChange={(e) => { setEmail(e.target.value); setError(''); }}>
            <option value="">Select the business sponsor…</option>
            {sponsors.length > 0 && (
              <optgroup label="Business sponsors">
                {sponsors.map((c) => <option key={c.email} value={c.email}>{c.name}</option>)}
              </optgroup>
            )}
            {candidates.some((c) => !c.sponsor) && (
              <optgroup label={sponsors.length ? 'Other people at this company' : 'People at this company'}>
                {candidates.filter((c) => !c.sponsor).map((c) => <option key={c.email} value={c.email}>{c.name}</option>)}
              </optgroup>
            )}
          </select>
        </label>
      ) : (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:bg-amber-500/10 dark:text-amber-200">Nobody from this company can approve yet. In <strong>Users &amp; access</strong>, tick <strong>Business sponsor</strong> on the right person, then come back.</p>
      )}
      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-300">{error}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="btn btn-primary" disabled={saving || candidates.length === 0} onClick={send}>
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
  const [url, setUrl] = useState('');
  const [linkError, setLinkError] = useState('');
  useEffect(() => {
    setUrl('');
    setLinkError('');
    if (!fallback?.id) return;
    getApprovalLink(fallback.id).then(setUrl).catch((err) => setLinkError(err.message));
  }, [fallback?.id]);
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
            <input readOnly className="input font-mono text-xs" value={url || (linkError ? '' : 'Getting the link…')} onFocus={(e) => e.target.select()} />
            <button type="button" className="btn btn-secondary" disabled={!url} onClick={() => copy(url)}><Icon name="copy" className="h-4 w-4" /></button>
          </div>
          {linkError && <p className="text-xs text-red-600">Could not get the link: {linkError}</p>}
          {url && <a className="btn btn-primary self-start" href={mailtoFor(fallback, url)}><Icon name="mail" className="h-4 w-4" /> Open in my email app</a>}
          <p className="text-xs text-slate-400">Taking the link is noted on the ticket.</p>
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

  // A link with a fresh secret key, from the server (noted on the ticket).
  const withLink = async (a, then) => {
    try {
      then(await getApprovalLink(a.id));
    } catch (err) {
      toast(`Could not get the link (${err.message}).`, 'error');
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
  const ticketOpen = isOpenStatus(ticket.status);
  const showSender = ticketOpen && !hasPending && (asking || (!hasApproved && approvals.length === 0));

  return (
    <div className={`card flex flex-col gap-3 p-5 ${approvals.length === 0 ? 'ring-2 ring-fuchsia-200 dark:ring-fuchsia-500/30' : ''}`}>
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
          <Icon name="approval" className="h-4 w-4 text-fuchsia-500" /> Business sponsor approval
        </p>
        {ticketOpen && !hasPending && !showSender && (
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
              <button type="button" className="btn btn-ghost btn-sm" title="A new link is created and noted on the ticket" onClick={() => withLink(a, (url) => copy(url))}><Icon name="copy" className="h-3.5 w-3.5" /> Copy link</button>
              <button type="button" className="btn btn-ghost btn-sm" title="A new link is created and noted on the ticket" onClick={() => withLink(a, (url) => { window.location.href = mailtoFor(a, url); })}><Icon name="send" className="h-3.5 w-3.5" /> Email app</button>
              <button type="button" className="btn btn-ghost btn-sm text-red-600" onClick={() => cancelApproval(a, me.email)}>Cancel</button>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
