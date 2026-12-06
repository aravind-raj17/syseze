import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { decideApproval, getApprovalPublic } from '../lib/approvals';
import AuthLayout, { authButton, authInput } from '../auth/AuthLayout';
import Icon from '../components/ui/Icon';
import { money } from '../components/tickets/ApprovalPanel';

// Public page linked from the approval email. The unguessable token in the
// URL is the only credential; the Firestore rules let it record exactly one
// decision on that one request, before it expires.
export default function ApprovePage() {
  const { token } = useParams();
  const [approval, setApproval] = useState(undefined);
  const [name, setName] = useState('');
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');

  useEffect(() => {
    getApprovalPublic(token)
      .then((a) => {
        setApproval(a);
        if (a) setName(a.approverName || '');
      })
      .catch(() => setApproval(null));
  }, [token]);

  const expired = approval?.expiresAt?.toMillis && approval.expiresAt.toMillis() < Date.now();

  const decide = async (decision) => {
    if (decision === 'rejected' && !comment.trim()) {
      setError('Please add a short reason so the technician knows what to do next.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await decideApproval(token, decision, comment, name);
      setDone(decision);
    } catch {
      setError('This request could not be updated. It may already have been decided, cancelled or expired.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthLayout eyebrow="Approval request">
      {approval === undefined && <p className="text-sm text-slate-400">Loading request…</p>}

      {approval === null && (
        <div className="flex flex-col gap-3">
          <h2 className="text-2xl font-semibold text-white">Link not valid</h2>
          <p className="text-sm text-slate-400">This approval link is incomplete or no longer exists. Please check the email, or contact the IT technician who sent it.</p>
        </div>
      )}

      {approval && (done || approval.status !== 'pending') && (
        <div className="flex flex-col items-start gap-4">
          <span className={`flex h-12 w-12 items-center justify-center rounded-full ${(done || approval.status) === 'approved' ? 'bg-emerald-500/20 text-emerald-300' : 'bg-red-500/20 text-red-300'}`}>
            <Icon name={(done || approval.status) === 'approved' ? 'check' : 'x'} className="h-6 w-6" strokeWidth={2.5} />
          </span>
          <h2 className="text-2xl font-semibold text-white">
            {done ? `Thank you — ${done}` : `This request was already ${approval.status}`}
          </h2>
          <p className="text-sm text-slate-400">
            {done ? 'Your decision has been recorded and the IT technician has been notified. You can close this page.' : 'No further action is needed.'}
          </p>
        </div>
      )}

      {approval && !done && approval.status === 'pending' && (
        <div className="flex flex-col gap-5">
          <div>
            <p className="text-xs font-semibold tracking-[0.14em] text-pink-300 uppercase">Approval needed</p>
            <h2 className="mt-1 text-xl font-semibold text-white">{approval.item}</h2>
            <p className="mt-1 text-sm text-slate-400">Requested by {approval.requestedByName} for {approval.clientName || 'your company'}</p>
          </div>

          <div className="rounded-xl border border-white/10 bg-white/5 p-4">
            <p className="text-xs text-slate-400">Estimated cost</p>
            <p className="text-3xl font-semibold text-white">{money(approval.amount, approval.currency)}</p>
            <dl className="mt-3 grid grid-cols-1 gap-2 text-sm">
              <div className="flex justify-between gap-3"><dt className="text-slate-400">Ticket</dt><dd className="text-right text-slate-200">{approval.ticketRef} — {approval.ticketTitle}</dd></div>
              {approval.requesterName && <div className="flex justify-between gap-3"><dt className="text-slate-400">For</dt><dd className="text-slate-200">{approval.requesterName}</dd></div>}
            </dl>
            {approval.notes && <p className="mt-3 border-t border-white/10 pt-3 text-sm whitespace-pre-wrap text-slate-300">{approval.notes}</p>}
          </div>

          {expired ? (
            <p className="rounded-lg bg-amber-500/10 px-3 py-2 text-sm text-amber-200">This approval link has expired. Please ask the technician to send a new request.</p>
          ) : (
            <>
              <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-300">
                Your name
                <input className={authInput} value={name} onChange={(e) => setName(e.target.value)} />
              </label>
              <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-300">
                Comment <span className="font-normal text-slate-500">(required if rejecting)</span>
                <textarea rows={3} className={authInput} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Optional note for the technician" />
              </label>
              {error && <p className="rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-300">{error}</p>}
              <div className="grid grid-cols-2 gap-3">
                <button type="button" disabled={busy} onClick={() => decide('rejected')} className="rounded-lg border border-red-400/40 bg-red-500/10 px-4 py-2.5 text-sm font-semibold text-red-200 transition hover:bg-red-500/20 disabled:opacity-60">
                  Reject
                </button>
                <button type="button" disabled={busy} onClick={() => decide('approved')} className={authButton}>
                  {busy ? 'Saving…' : 'Approve'}
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </AuthLayout>
  );
}
