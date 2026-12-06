import { ticketingUrl } from './sites';
import { collection, doc, getDoc, onSnapshot, query, serverTimestamp, setDoc, Timestamp, updateDoc, where } from 'firebase/firestore';
import { db } from '../firebase';
import { callApi } from './api';
import { addComment, updateTicketFields } from './tickets';
import { ticketRef } from '../ticketConstants';

// Approval requests (e.g. "replace laptop battery — MYR 280").
//
// approvals/{token}: the document id is a 32-char random secret and doubles
// as the approver's one-time capability. The approver needs no account: the
// public /approve/:token page can `get` that single doc and record a decision
// (rules allow only pending → approved/rejected, before expiry, touching only
// the decision fields). Staff see every approval; nobody can `list` them
// without being signed-in staff.

const APPROVAL_TTL_DAYS = 14;

function randomToken() {
  const arr = new Uint8Array(24);
  crypto.getRandomValues(arr);
  return Array.from(arr, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function approvalUrl(token) {
  return ticketingUrl(`/approve/${token}`);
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
  if (!/^[a-f0-9]{48}$/.test(token || '')) return null;
  const snap = await getDoc(doc(db, 'approvals', token));
  return snap.exists() ? { id: snap.id, ...snap.data() } : null;
}

export async function decideApproval(token, decision, comment, decidedByName) {
  await updateDoc(doc(db, 'approvals', token), {
    status: decision,
    decidedAt: serverTimestamp(),
    decisionComment: (comment || '').slice(0, 1000),
    decidedByName: (decidedByName || '').slice(0, 120),
  });
  // Lets the server email the technician; it re-reads the doc itself, so
  // this call can't be abused to send arbitrary mail.
  callApi('notify', { event: 'approval_decided', approvalId: token }, { auth: false }).catch(() => {});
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
