import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { useTicket } from '../../hooks/useTicket';
import { useTicketComments } from '../../hooks/useTicketComments';
import { addComment, deleteComment, reopenTicket, updateComment } from '../../lib/tickets';
import { isOpenStatus, resolutionOf, statusLabel, ticketRef, wantsFeedback } from '../../ticketConstants';
import TicketStatusBadge from '../../components/TicketStatusBadge';
import StatusStepper from '../../components/tickets/StatusStepper';
import RequesterApprovalCard from '../../components/tickets/RequesterApprovalCard';
import Conversation, { fullDate } from '../../components/tickets/Conversation';
import ReplyBox from '../../components/tickets/ReplyBox';
import RatingCard from '../../components/tickets/RatingCard';
import Modal from '../../components/ui/Modal';
import Icon from '../../components/ui/Icon';
import Avatar from '../../components/ui/Avatar';
import { FullPageLoader } from '../../auth/ProtectedRoute';

export default function PortalTicket() {
  const { ticketId } = useParams();
  const navigate = useNavigate();
  const { me } = useAuth();
  const { ticket, loading } = useTicket(ticketId);
  const { comments } = useTicketComments(ticketId);
  const [reopenOpen, setReopenOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  if (loading) return <FullPageLoader label="Loading request…" />;
  if (!ticket) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <h1 className="text-xl font-semibold text-slate-900 dark:text-white">Request not found</h1>
        <p className="mt-2 text-slate-500">It may have been removed, or it belongs to another account.</p>
        <button type="button" className="btn btn-primary mt-6" onClick={() => navigate('/portal')}>Back to my requests</button>
      </div>
    );
  }

  const open = isOpenStatus(ticket.status);

  const doReopen = async () => {
    setBusy(true);
    try {
      await reopenTicket(ticket, me, reason);
      setReopenOpen(false);
      setReason('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto flex max-w-[1100px] flex-col gap-6 px-4 py-6 sm:px-6">
      <div>
        <button type="button" onClick={() => navigate('/portal')} className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800 dark:hover:text-slate-200">
          <Icon name="chevronLeft" className="h-4 w-4" /> My requests
        </button>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="page-title">{ticket.title}</h1>
          <TicketStatusBadge status={ticket.status} resolution={ticket.resolution} client />
        </div>
        <p className="page-subtitle">{ticketRef(ticket)} · {ticket.category} · opened {fullDate(ticket.createdAt)}</p>
      </div>

      <div className="card p-5 sm:p-6"><StatusStepper ticket={ticket} /></div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_300px]">
        <div className="flex flex-col gap-5">
          {!open && resolutionOf(ticket.resolution) && (
            <div className="card flex flex-col gap-1 p-5">
              <p className="font-semibold text-slate-900 dark:text-white">Closed as {resolutionOf(ticket.resolution).label}</p>
              {ticket.resolutionNote && <p className="text-sm whitespace-pre-wrap text-slate-600 dark:text-slate-300">{ticket.resolutionNote}</p>}
              {ticket.closedByName && <p className="text-xs text-slate-500">— {ticket.closedByName}</p>}
            </div>
          )}
          {!open && wantsFeedback(ticket) && <RatingCard ticket={ticket} onReopen={() => setReopenOpen(true)} />}
          {open && <RequesterApprovalCard ticket={ticket} />}

          <div className="card p-5 sm:p-6">
            <Conversation
              ticket={ticket}
              comments={comments}
              meEmail={me.email}
              onEdit={(id, text) => updateComment(id, text)}
              onDelete={(id) => deleteComment(id)}
            />
          </div>

          {open ? (
            <ReplyBox
              placeholder="Add more details or reply to your technician…"
              onSend={(text) => addComment(ticket.id, { type: 'followup', content: text, authorEmail: me.email, authorName: me.name, visibility: 'public', requesterUid: ticket.requesterUid })}
            />
          ) : (
            <p className="text-center text-sm text-slate-500 dark:text-slate-400">
              This request is {statusLabel(ticket.status, { client: true }).toLowerCase()}. Still having trouble?{' '}
              <button type="button" onClick={() => setReopenOpen(true)} className="font-medium text-brand-600 hover:underline">Reopen it</button>
            </p>
          )}
        </div>

        <aside className="flex flex-col gap-4">
          <div className="card flex flex-col gap-4 p-5">
            <p className="field-label">Your technician</p>
            {ticket.assignedTo ? (
              <div className="flex items-center gap-3">
                <Avatar name={ticket.assignedToName || ticket.assignedTo} />
                <div className="min-w-0">
                  <p className="truncate font-medium text-slate-900 dark:text-white">{ticket.assignedToName || ticket.assignedTo}</p>
                  <p className="text-xs text-slate-500">IT Support</p>
                </div>
              </div>
            ) : (
              <p className="text-sm text-slate-500">Being assigned…</p>
            )}
            <hr className="border-slate-100 dark:border-slate-800" />
            <dl className="grid grid-cols-2 gap-3 text-sm">
              <div><dt className="field-label">Urgency</dt><dd className="mt-1 text-slate-800 dark:text-slate-200">{ticket.urgency}</dd></div>
              <div><dt className="field-label">Priority</dt><dd className="mt-1 text-slate-800 dark:text-slate-200">{ticket.priority}</dd></div>
              {ticket.location && <div className="col-span-2"><dt className="field-label">Location</dt><dd className="mt-1 text-slate-800 dark:text-slate-200">{ticket.location}</dd></div>}
            </dl>
          </div>
        </aside>
      </div>

      <Modal
        open={reopenOpen}
        title="Reopen this request"
        subtitle="Tell your technician what is still not working."
        onClose={() => setReopenOpen(false)}
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setReopenOpen(false)}>Cancel</button>
            <button type="button" className="btn btn-primary" disabled={busy} onClick={doReopen}>{busy ? 'Reopening…' : 'Reopen request'}</button>
          </>
        }
      >
        <textarea rows={4} className="input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. The battery is still draining quickly after the fix." />
      </Modal>
    </div>
  );
}
