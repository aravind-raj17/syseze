import { collection, doc, onSnapshot, query, serverTimestamp, setDoc, Timestamp, updateDoc, where } from 'firebase/firestore';
import { db } from '../firebase';
import { callApi } from './api';
import { addComment, updateTicketFields } from './tickets';
import { ticketRef } from '../ticketConstants';

// Approval requests (e.g. "replace laptop battery — MYR 280").
//
// approvals/{id}: staff see and create them, and may only cancel. The
// approver's link (/approve/<id>.<key>) carries a secret key that the server
// emails; only its hash is stored, so staff can't use a link they never
// received. The approver needs no account: the /approve page reads and
// decides through the server API (approval_view / approval_decide).

const APPROVAL_TTL_DAYS = 14;

function randomToken() {
  const arr = new Uint8Array(24);
  crypto.getRandomValues(arr);
  return Array.from(arr, (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * A fresh approver link for a staff member to send by hand (when the email
 * failed). The server records on the ticket who took it.
 */
export async function getApprovalLink(approvalId) {
  const res = await callApi('approval_link', { approvalId });
  return res.url;
}

export function subscribeTicketApprovals(ticketId, onData) {
  const q = query(collection(db, 'approvals'), where('ticketId', '==', ticketId));
  return onSnapshot(
    q,
    (snap) => {
      const rows = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      rows.sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
      onData(rows);
    },
    () => onData([]),
  );
}

export function subscribeAllApprovals(onData) {
  return onSnapshot(
    collection(db, 'approvals'),
    (snap) => {
      const rows = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      rows.sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
      onData(rows);
    },
    () => onData([]),
  );
}

export async function createApproval({ ticket, clientName, requestType, item, costText, notes, approverName, approverEmail }, requester) {
  const token = randomToken();
  const expiresAt = Timestamp.fromMillis(Date.now() + APPROVAL_TTL_DAYS * 86400000);
  await setDoc(doc(db, 'approvals', token), {
    ticketId: ticket.id,
    ticketRef: ticketRef(ticket),
    ticketTitle: ticket.title,
    clientId: ticket.clientId,
    clientName: clientName || '',
    requesterName: ticket.requesterName || ticket.requester || '',
    requesterEmail: (ticket.requester || '').toLowerCase(),
    ticketCategory: ticket.category || '',
    ticketDescription: (ticket.description || '').slice(0, 2000),
    requestType: requestType || 'Other',
    item: item.trim(),
    costText: (costText || '').trim(),
    amount: 0,
    currency: '',
    notes: (notes || '').trim(),
    approverName: approverName.trim(),
    approverEmail: approverEmail.trim().toLowerCase(),
    requestedBy: requester.email,
    requestedByName: requester.name || requester.email,
    status: 'pending',
    createdAt: serverTimestamp(),
    expiresAt,
    decidedAt: null,
    decisionComment: '',
    emailedAt: null,
  });

  await updateTicketFields(ticket.id, {
    status: 'Awaiting Approval',
    approvalStatus: 'pending',
    approvalItem: item.trim(),
    approvalType: requestType || 'Other',
    approverName: approverName.trim(),
    approvalRequestedAt: serverTimestamp(),
    approvalDecidedAt: null,
    approvalDecidedBy: '',
  }, requester.email, {
    silent: true,
  });
  // What the requester sees in their conversation (no cost or emails).
  await addComment(ticket.id, {
    type: 'system',
    content: `Approval requested from ${approverName.trim()} for "${item.trim()}". We will go ahead as soon as it is approved.`,
    authorEmail: requester.email,
    authorName: 'SysEze Service Desk',
    visibility: 'public',
    requesterUid: ticket.requesterUid,
  }, { touch: false });
  await addComment(ticket.id, {
    type: 'system',
    content: `Approval requested from ${approverName} <${approverEmail}> — ${requestType}: "${item}"${costText ? ` (${costText.trim()})` : ''} by ${requester.email}.`,
    authorEmail: requester.email,
    visibility: 'internal',
    requesterUid: ticket.requesterUid,
  });

  // Email is best-effort; the caller shows a copy-link fallback on failure.
  let emailed = false;
  let emailError = '';
  try {
    await callApi('send_approval', { approvalId: token });
    emailed = true;
  } catch (err) {
    emailError = err.message;
  }
  return { token, emailed, emailError };
}

export async function resendApproval(token) {
  await callApi('send_approval', { approvalId: token });
}

export async function cancelApproval(approval, byEmail) {
  await updateDoc(doc(db, 'approvals', approval.id), { status: 'cancelled', decidedAt: serverTimestamp(), decisionComment: `Cancelled by ${byEmail}` });
  await updateTicketFields(approval.ticketId, { status: 'Processing', approvalStatus: null, approvalItem: '', approverName: '' }, byEmail, { silent: true });
  await addComment(approval.ticketId, {
    type: 'system',
    content: `Approval for "${approval.item}" cancelled by ${byEmail}.`,
    authorEmail: byEmail,
    visibility: 'internal',
  });
}

// --- Public approver page -------------------------------------------------

export async function getApprovalPublic(token) {
  if (!/^[a-f0-9]{48}\.[a-f0-9]{32}$/.test(token || '')) return null;
  try {
    const res = await callApi('approval_view', { token }, { auth: false });
    return res.approval;
  } catch (err) {
    if (err.status === 404) return null;
    throw err;
  }
}

export async function decideApproval(token, decision, comment, decidedByName) {
  await callApi('approval_decide', {
    token,
    decision,
    comment: (comment || '').slice(0, 1000),
    name: (decidedByName || '').slice(0, 120),
  }, { auth: false });
}

// When staff open a ticket whose approval has been decided, bring the
// ticket's own status/approvalStatus in line and log it in the history.
export async function syncTicketWithApproval(ticket, approvals, byEmail) {
  const latest = approvals.find((a) => a.status !== 'cancelled');
  if (!latest || latest.status === 'pending') return;
  if (ticket.approvalStatus === latest.status) return;
  const decider = latest.decidedByName || latest.approverName || '';
  const patch = { approvalStatus: latest.status, approvalDecidedBy: decider };
  const open = !['Solved', 'Closed'].includes(ticket.status);
  if (latest.status === 'rejected' && open) {
    // Backup for the server: a rejected request closes the ticket as Rejected.
    Object.assign(patch, {
      status: 'Closed',
      resolution: 'rejected',
      resolutionNote: `Rejected by ${decider} (business sponsor).${latest.decisionComment ? ` Reason: ${latest.decisionComment}` : ''}`,
      closedAt: serverTimestamp(),
      solvedAt: ticket.solvedAt || serverTimestamp(),
      closedBy: 'approval',
      closedByName: decider,
      closeNotifiedAt: serverTimestamp(),
    });
  } else if (ticket.status === 'Awaiting Approval') patch.status = 'Processing';
  await updateTicketFields(ticket.id, patch, byEmail, { silent: true });
  await addComment(ticket.id, {
    type: 'system',
    content: `Approval ${latest.status} by ${latest.decidedByName || latest.approverName}${latest.decisionComment ? ` — "${latest.decisionComment}"` : ''}.`,
    authorEmail: byEmail,
    visibility: 'internal',
    requesterUid: ticket.requesterUid,
  });
}
