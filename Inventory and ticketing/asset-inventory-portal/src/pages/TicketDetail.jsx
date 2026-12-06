import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useTicket } from '../hooks/useTicket';
import { useTicketComments } from '../hooks/useTicketComments';
import { useClients } from '../hooks/useClients';
import { useClientAssets } from '../hooks/useClientAssets';
import { useUsers } from '../hooks/useUsers';
import { useTicketApprovals } from '../hooks/useApprovals';
import { useAuth } from '../auth/AuthContext';
import { addComment, assignTicket, closeTicket, setTicketType, deleteComment, updateComment, updateTicketFields, updateTicketStatus } from '../lib/tickets';
import { syncTicketWithApproval } from '../lib/approvals';
import { PERMISSIONS } from '../roleConstants';
import {
  APPROVAL_HINT_CATEGORIES,
  IMPACT_LEVELS,
  REQUEST_SOURCES,
  OPEN_STATUSES,
  TICKET_CATEGORIES,
  URGENCY_LEVELS,
  computePriority,
  isOpenStatus,
  isOverdue,
  needsTriage,
  TICKET_TYPE_INFO,
  typeInfo,
  typeLabel,
  resolutionOf,
  statusLabel,
  ticketRef,
} from '../ticketConstants';
import TicketStatusBadge from '../components/TicketStatusBadge';
import TicketPriorityBadge from '../components/TicketPriorityBadge';
import StatusStepper from '../components/tickets/StatusStepper';
import Conversation, { fullDate } from '../components/tickets/Conversation';
import ReplyBox from '../components/tickets/ReplyBox';
import ApprovalPanel from '../components/tickets/ApprovalPanel';
import CloseTicketDialog from '../components/tickets/CloseTicketDialog';
import TriagePanel, { TypeChip } from '../components/tickets/TriagePanel';
import StarRating from '../components/ui/StarRating';
import Avatar from '../components/ui/Avatar';
import Icon from '../components/ui/Icon';
import { useToast } from '../components/ui/Toast';
import { FullPageLoader } from '../auth/ProtectedRoute';

const STAFF = ['admin', 'agent', 'helpdesk', 'standard'];

export default function TicketDetail() {
  const { ticketId } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { me, isAdmin, can } = useAuth();
  const { ticket, loading } = useTicket(ticketId);
  const { comments } = useTicketComments(ticketId);
  const { clients } = useClients();
  const { users } = useUsers();
  const approvals = useTicketApprovals(ticketId);
  const { assets } = useClientAssets(can(PERMISSIONS.INVENTORY) ? ticket?.clientId : null);
  const [tab, setTab] = useState('conversation');
  const [showActivity, setShowActivity] = useState(true);
  const [busy, setBusy] = useState(false);
  const [closeOpen, setCloseOpen] = useState(false);
  const [approvalStart, setApprovalStart] = useState(0);
  const syncing = useRef(false);

  const staff = useMemo(() => users.filter((u) => STAFF.includes(u.role) && u.active !== false), [users]);

  // Bring the ticket in line once an approver has decided.
  useEffect(() => {
    if (!ticket || syncing.current || approvals.length === 0) return;
    syncing.current = true;
    syncTicketWithApproval(ticket, approvals, me.email).finally(() => { syncing.current = false; });
  }, [ticket, approvals, me.email]);

  if (loading) return <FullPageLoader label="Loading ticket…" />;
  if (!ticket) {
    return (
      <div className="page items-center py-20 text-center">
        <h1 className="text-xl font-semibold text-slate-900 dark:text-white">Ticket not found</h1>
        <button type="button" className="btn btn-primary" onClick={() => navigate('/tickets')}>Back to tickets</button>
      </div>
    );
  }

  const client = clients.find((c) => c.id === ticket.clientId);
  const asset = assets.find((a) => a.id === ticket.assetId);
  const requesterUser = users.find((u) => u.id === ticket.requesterUid);
  const overdue = isOverdue(ticket);
  const open = isOpenStatus(ticket.status);
  const mine = (ticket.assignedTo || '').toLowerCase() === me.email.toLowerCase();

  const run = async (fn, okMsg) => {
    setBusy(true);
    try {
      await fn();
      if (okMsg) toast(okMsg);
    } catch (err) {
      console.error(err);
      toast('That action failed. Please try again.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const setStatus = (status) => run(() => updateTicketStatus(ticket, status, me.email), `Status set to ${statusLabel(status)}.`);
  const doClose = async (values) => {
    await closeTicket(ticket, values, me);
    setCloseOpen(false);
    toast(`Ticket closed as ${resolutionOf(values.resolution)?.label}.`);
  };
  const pickType = (type) => run(async () => {
    await setTicketType(ticket, type, me);
    if (typeInfo(type)?.needsApproval && !approvals.some((a) => a.status === 'pending' || a.status === 'approved')) setApprovalStart((n) => n + 1);
  }, `${untriaged ? 'Triaged as' : 'Type changed to'} ${typeLabel(type)}.`);
  const untriaged = needsTriage(ticket);
  const onStatusPick = (value) => (value === '__close' ? setCloseOpen(true) : setStatus(value));
  // Working states a technician can move between; finishing always goes
  // through the Close dialog. "Awaiting approval" is set by the approval flow.
  const statusOptions = OPEN_STATUSES.filter((s) => (s !== 'Awaiting Approval' || ticket.status === s) && (open || s !== 'New'));
  const resolution = resolutionOf(ticket.resolution);
  const assignTo = (email) => {
    const person = staff.find((s) => s.email === email);
    return run(() => assignTicket(ticket, { email, name: person?.name || email }, me.email), email ? `Assigned to ${person?.name || email}.` : 'Unassigned.');
  };
  const patch = (changes) => run(() => updateTicketFields(ticket.id, changes, me.email));

  const followups = comments;
  const history = comments.filter((c) => c.type === 'system');

  return (
    <div className="page">
      <div className="flex flex-col gap-4">
        <button type="button" onClick={() => navigate(-1)} className="inline-flex items-center gap-1 self-start text-sm text-slate-500 hover:text-slate-800 dark:hover:text-slate-200">
          <Icon name="chevronLeft" className="h-4 w-4" /> Back
        </button>
        <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs text-slate-500 dark:bg-slate-800 dark:text-slate-400">{ticketRef(ticket)}</span>
              <TicketStatusBadge status={ticket.status} resolution={ticket.resolution} />
              <TicketPriorityBadge priority={ticket.priority} />
              <TypeChip type={untriaged ? '' : ticket.type} />
              {overdue && <span className="chip bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-300">Overdue</span>}
            </div>
            <h1 className="mt-2 text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">{ticket.title}</h1>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              {client?.name || 'Unknown company'} · {ticket.category} · opened {fullDate(ticket.createdAt)} via {ticket.source || 'Portal'}
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            {!mine && open && (
              <button type="button" disabled={busy} className="btn btn-secondary" onClick={() => assignTo(me.email)}>
                <Icon name="user" className="h-4 w-4" /> Assign to me
              </button>
            )}
            {ticket.status === 'New' && !untriaged && (
              <button type="button" disabled={busy} className="btn btn-primary" onClick={() => setStatus('Processing')}>
                <Icon name="arrowRight" className="h-4 w-4" /> Start work
              </button>
            )}
            {open && ticket.status !== 'Pending' && ticket.status !== 'New' && (
              <button type="button" disabled={busy} className="btn btn-secondary" onClick={() => setStatus('Pending')}>
                <Icon name="clock" className="h-4 w-4" /> Waiting on user
              </button>
            )}
            {(open || ticket.status === 'Solved') && (
              <button type="button" disabled={busy} className="btn btn-success" onClick={() => setCloseOpen(true)}>
                <Icon name="check" className="h-4 w-4" /> Close ticket
              </button>
            )}
            {!open && (
              <button type="button" disabled={busy} className="btn btn-secondary" onClick={() => setStatus('Processing')}>
                <Icon name="refresh" className="h-4 w-4" /> Reopen
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="card p-5"><StatusStepper ticket={ticket} /></div>

      {untriaged && open && <TriagePanel ticket={ticket} onPick={pickType} busy={busy} />}

      {ticket.status === 'Solved' && (
        <p className="flex items-start gap-2 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-200">
          <Icon name="info" className="mt-0.5 h-4 w-4 shrink-0" />
          This ticket was resolved under the old two-step process. Use Close ticket to finish it with a resolution.
        </p>
      )}
      {ticket.status === 'Closed' && resolution && (
        <div className={`flex items-start gap-3 rounded-xl px-4 py-3 text-sm ${resolution.tone === 'good' ? 'bg-emerald-50 text-emerald-900 dark:bg-emerald-500/10 dark:text-emerald-100' : resolution.tone === 'bad' ? 'bg-red-50 text-red-900 dark:bg-red-500/10 dark:text-red-100' : 'bg-slate-100 text-slate-800 dark:bg-slate-800/70 dark:text-slate-100'}`}>
          <Icon name={resolution.tone === 'good' ? 'check' : 'lock'} className="mt-0.5 h-4 w-4 shrink-0" />
          <div className="min-w-0">
            <p className="font-semibold">Closed as {resolution.label}{ticket.closedByName ? ` by ${ticket.closedByName}` : ''}{ticket.closedAt ? ` · ${fullDate(ticket.closedAt)}` : ''}</p>
            {ticket.resolutionNote && <p className="mt-1 whitespace-pre-wrap opacity-90">{ticket.resolutionNote}</p>}
            {resolution.feedback && !ticket.rating && (
              <p className="mt-1 text-xs opacity-75">{ticket.feedbackRequestedAt ? 'Feedback request sent to the requester.' : 'A feedback request will be emailed to the requester one day after closing.'}</p>
            )}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_340px]">
        <div className="flex min-w-0 flex-col gap-4">
          <div className="flex items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800">
            <div className="flex gap-1">
              {[['conversation', 'Conversation'], ['history', `History (${history.length})`]].map(([k, l]) => (
                <button key={k} type="button" onClick={() => setTab(k)} className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium transition ${tab === k ? 'border-brand-600 text-brand-700 dark:text-brand-300' : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'}`}>
                  {l}
                </button>
              ))}
            </div>
            {tab === 'conversation' && (
              <label className="flex items-center gap-2 pb-2 text-xs text-slate-500">
                <input type="checkbox" checked={showActivity} onChange={(e) => setShowActivity(e.target.checked)} className="accent-brand-600" />
                Show activity
              </label>
            )}
          </div>

          {tab === 'conversation' ? (
            <>
              <div className="card p-5 sm:p-6">
                <Conversation
                  ticket={ticket}
                  comments={followups}
                  meEmail={me.email}
                  staffView
                  isAdmin={isAdmin}
                  showSystem={showActivity}
                  onEdit={(id, text) => updateComment(id, text)}
                  onDelete={(id) => deleteComment(id)}
                />
              </div>
              <ReplyBox
                allowInternal
                placeholder={`Reply to ${ticket.requesterName || ticket.requester}… (they will be emailed)`}
                onSend={(text, visibility) =>
                  addComment(ticket.id, { type: 'followup', content: text, authorEmail: me.email, authorName: me.name, visibility, requesterUid: ticket.requesterUid || null })
                }
              />
            </>
          ) : (
            <div className="card divide-y divide-slate-100 dark:divide-slate-800">
              {history.length === 0 && <p className="p-4 text-sm text-slate-500">No changes recorded yet.</p>}
              {history.map((c) => (
                <div key={c.id} className="flex items-start gap-3 px-4 py-3 text-sm">
                  <Icon name="clock" className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                  <span className="flex-1 text-slate-700 dark:text-slate-300">{c.content}</span>
                  <span className="text-xs whitespace-nowrap text-slate-400">{fullDate(c.createdAt)}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <aside className="flex flex-col gap-4">
          <div className="card flex flex-col gap-4 p-5">
            <div className="flex items-center gap-3">
              <Avatar name={ticket.requesterName || ticket.requester} size="lg" />
              <div className="min-w-0">
                <p className="field-label">Requester</p>
                <p className="truncate font-semibold text-slate-900 dark:text-white">{ticket.requesterName || ticket.requester}</p>
                <a href={`mailto:${ticket.requester}`} className="block truncate text-xs text-brand-600 hover:underline dark:text-brand-400">{ticket.requester}</a>
                {requesterUser?.phone && <a href={`tel:${requesterUser.phone}`} className="block text-xs text-slate-500">{requesterUser.phone}</a>}
              </div>
            </div>
            <hr className="border-slate-100 dark:border-slate-800" />
            <SidebarField label="Assigned to">
              <select className="input" value={ticket.assignedTo || ''} disabled={busy} onChange={(e) => assignTo(e.target.value)}>
                <option value="">— Unassigned —</option>
                {staff.map((s) => <option key={s.id} value={s.email}>{s.name}</option>)}
                {ticket.assignedTo && !staff.some((s) => s.email === ticket.assignedTo) && <option value={ticket.assignedTo}>{ticket.assignedToName || ticket.assignedTo}</option>}
              </select>
            </SidebarField>
            <SidebarField label="Status">
              <select className="input" value={ticket.status} disabled={busy} onChange={(e) => onStatusPick(e.target.value)}>
                {!open && <option value={ticket.status} disabled>{statusLabel(ticket.status)}{resolution ? ` · ${resolution.label}` : ''}</option>}
                {statusOptions.map((s) => <option key={s} value={s}>{!open ? `Reopen as ${statusLabel(s).toLowerCase()}` : statusLabel(s)}</option>)}
                {(open || ticket.status === 'Solved') && <option value="__close">Close ticket…</option>}
              </select>
            </SidebarField>
          </div>

          <ApprovalPanel
            ticket={ticket}
            approvals={approvals}
            client={client}
            highlight={typeInfo(ticket.type)?.needsApproval || (untriaged && APPROVAL_HINT_CATEGORIES.includes(ticket.category))}
            startToken={approvalStart}
          />

          {ticket.rating ? (
            <div className="card flex flex-col gap-2 p-5">
              <p className="field-label">Customer rating</p>
              <StarRating value={ticket.rating} readOnly size="h-5 w-5" />
              {ticket.feedback && <p className="text-sm text-slate-600 italic dark:text-slate-300">&ldquo;{ticket.feedback}&rdquo;</p>}
            </div>
          ) : null}

          <div className="card flex flex-col gap-3 p-5">
            <p className="text-sm font-semibold text-slate-900 dark:text-white">Details</p>
            <div className="grid grid-cols-2 gap-3">
              <SidebarField label="Type">
                <select className="input" value={untriaged ? '' : ticket.type} disabled={busy} onChange={(e) => e.target.value && pickType(e.target.value)}>
                  {untriaged && <option value="" disabled>Needs triage</option>}
                  {TICKET_TYPE_INFO.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
                  {!untriaged && !typeInfo(ticket.type) && <option value={ticket.type}>{typeLabel(ticket.type)}</option>}
                </select>
              </SidebarField>
              <SidebarField label="Category">
                <select className="input" value={ticket.category} onChange={(e) => patch({ category: e.target.value })}>
                  {TICKET_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                  {!TICKET_CATEGORIES.includes(ticket.category) && <option value={ticket.category}>{ticket.category}</option>}
                </select>
              </SidebarField>
              <SidebarField label="Urgency">
                <select className="input" value={ticket.urgency} onChange={(e) => patch({ urgency: e.target.value, priority: computePriority(e.target.value, ticket.impact) })}>
                  {URGENCY_LEVELS.map((u) => <option key={u} value={u}>{u}</option>)}
                </select>
              </SidebarField>
              <SidebarField label="Impact">
                <select className="input" value={ticket.impact} onChange={(e) => patch({ impact: e.target.value, priority: computePriority(ticket.urgency, e.target.value) })}>
                  {IMPACT_LEVELS.map((i) => <option key={i} value={i}>{i}</option>)}
                </select>
              </SidebarField>
              <SidebarField label="Location">
                <input className="input" defaultValue={ticket.location} onBlur={(e) => e.target.value !== (ticket.location || '') && patch({ location: e.target.value })} />
              </SidebarField>
              <SidebarField label="Due date">
                <input type="date" className="input" defaultValue={ticket.dueDate || ''} onBlur={(e) => (e.target.value || null) !== (ticket.dueDate || null) && patch({ dueDate: e.target.value || null })} />
              </SidebarField>
              <SidebarField label="Source">
                <select className="input" value={ticket.source || 'Portal'} onChange={(e) => patch({ source: e.target.value })}>
                  {REQUEST_SOURCES.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </SidebarField>
              <SidebarField label="Asset">
                <p className="truncate pt-2 text-sm text-slate-700 dark:text-slate-200">{asset ? asset.assetTag : '—'}</p>
              </SidebarField>
            </div>
            <SidebarField label="Watchers">
              <input
                className="input"
                placeholder="Comma-separated emails"
                defaultValue={(ticket.observers || []).join(', ')}
                onBlur={(e) => {
                  const observers = e.target.value.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
                  if (observers.join(', ') !== (ticket.observers || []).join(', ')) patch({ observers });
                }}
              />
            </SidebarField>
          </div>
        </aside>
      </div>

      {closeOpen && <CloseTicketDialog open ticket={ticket} approvalMissing={typeInfo(ticket.type)?.needsApproval && !approvals.some((a) => a.status === 'approved')} onClose={() => setCloseOpen(false)} onConfirm={doClose} />}
    </div>
  );
}

function SidebarField({ label, children }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="field-label">{label}</span>
      {children}
    </div>
  );
}
