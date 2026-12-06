import { useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { decideApproval, getApprovalPublic } from '../lib/approvals';
import AuthLayout, { authInput } from '../auth/AuthLayout';
import Icon from '../components/ui/Icon';
import { approvalCost } from '../ticketConstants';

// Public page linked from the approval email's Approve / Reject buttons.
// The unguessable token in the URL is the only credential (no login); the
// Firestore rules let it record exactly one decision before it expires.
// The button pressed in the email arrives as ?d=approve|reject and is
// pre-selected, so the sponsor only has to confirm. (A confirm tap is
// needed because email security scanners open every link in a message —
// approving on page load would approve requests nobody looked at.)
export default function ApprovePage() {
  const { token } = useParams();
  const [params] = useSearchParams();
  const [approval, setApproval] = useState(undefined);
  const [mode, setMode] = useState(params.get('d') === 'reject' ? 'rejected' : 'approved');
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
  const cost = approval ? approvalCost(approval) : '';

  const confirm = async () => {
    if (mode === 'rejected' && !comment.trim()) {
      setError('Please add a short reason so the technician knows what to do next.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await decideApproval(token, mode, comment, name);
      setDone(mode);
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
            {done ? (done === 'approved' ? 'Approved — thank you' : 'Rejected — thank you') : `This request was already ${approval.status}`}
          </h2>
          <p className="text-sm text-slate-400">
            {done ? 'Your decision has been recorded. The technician and the person who asked have been notified. You can close this page.' : 'No further action is needed.'}
          </p>
        </div>
      )}

      {approval && !done && approval.status === 'pending' && (
        <div className="flex flex-col gap-5">
          <div>
            <p className="text-xs font-semibold tracking-[0.14em] text-pink-300 uppercase">{approval.requestType || 'Approval needed'}</p>
            <h2 className="mt-1 text-xl font-semibold text-white">{approval.item}</h2>
            <p className="mt-1 text-sm text-slate-400">
              For {approval.requesterName || 'a colleague'}{approval.clientName ? ` at ${approval.clientName}` : ''} · sent by {approval.requestedByName}
            </p>
          </div>

          <div className="rounded-xl border border-white/10 bg-white/5 p-4">
            <p className="text-xs text-slate-400">Cost</p>
            <p className={`font-semibold text-white ${cost ? 'text-3xl' : 'text-base'}`}>{cost || 'No cost involved'}</p>
            {approval.notes && <p className="mt-3 border-t border-white/10 pt-3 text-sm whitespace-pre-wrap text-slate-200">{approval.notes}</p>}
            <dl className="mt-3 grid grid-cols-1 gap-2 border-t border-white/10 pt-3 text-sm">
              <div className="flex justify-between gap-3"><dt className="text-slate-400">Ticket</dt><dd className="text-right text-slate-200">{approval.ticketRef} — {approval.ticketTitle}</dd></div>
            </dl>
            {approval.ticketDescription && (
              <details className="mt-2 text-sm text-slate-300">
                <summary className="cursor-pointer text-slate-400">Original request</summary>
                <p className="mt-2 whitespace-pre-wrap">{approval.ticketDescription}</p>
              </details>
            )}
          </div>

          {expired ? (
            <p className="rounded-lg bg-amber-500/10 px-3 py-2 text-sm text-amber-200">This approval link has expired. Please ask the technician to send a new request.</p>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-2 rounded-xl bg-white/5 p-1">
                {[['approved', 'Approve'], ['rejected', 'Reject']].map(([k, label]) => (
                  <button key={k} type="button" onClick={() => { setMode(k); setError(''); }}
                    className={`rounded-lg px-3 py-2 text-sm font-semibold transition ${mode === k ? (k === 'approved' ? 'bg-emerald-500 text-slate-950' : 'bg-red-500 text-white') : 'text-slate-300 hover:bg-white/5'}`}>
                    {label}
                  </button>
                ))}
              </div>
              {mode === 'rejected' && (
                <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-300">
                  Reason
                  <textarea rows={3} className={authInput} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="e.g. Please get a second quote" autoFocus />
                </label>
              )}
              <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-300">
                Your name
                <input className={authInput} value={name} onChange={(e) => setName(e.target.value)} />
              </label>
              {error && <p className="rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-300">{error}</p>}
              <button type="button" disabled={busy} onClick={confirm}
                className={mode === 'approved' ? 'w-full rounded-lg bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 shadow-lg shadow-emerald-900/30 transition hover:bg-emerald-400 disabled:opacity-60' : 'w-full rounded-lg bg-red-500 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-red-600 disabled:opacity-60'}>
                {busy ? 'Saving…' : mode === 'approved' ? 'Confirm approval' : 'Confirm rejection'}
              </button>
              <p className="text-center text-xs text-slate-500">No login needed. This link is personal to you.</p>
            </>
          )}
        </div>
      )}
    </AuthLayout>
  );
}
