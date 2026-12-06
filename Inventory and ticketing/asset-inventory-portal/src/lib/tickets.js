import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db } from '../firebase';
import { computePriority, resolutionLabel, statusLabel, typeLabel } from '../ticketConstants';
import { notify } from './api';
import { getTicketSettings, resolveAutoAssignee } from './settings';

// --- Tickets -------------------------------------------------------------

// Staff see every ticket; client users can only query their own (the rules
// reject any client query that isn't constrained to requesterUid == uid).
export function subscribeTickets(onData, { clientUid } = {}, onError) {
  const q = clientUid
    ? query(collection(db, 'tickets'), where('requesterUid', '==', clientUid))
    : query(collection(db, 'tickets'), orderBy('createdAt', 'desc'));
  return onSnapshot(
    q,
    (snap) => {
      const rows = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      if (clientUid) rows.sort((a, b) => (b.createdAt?.toMillis?.() ?? Date.now()) - (a.createdAt?.toMillis?.() ?? Date.now()));
      onData(rows);
    },
    (err) => onError?.(err),
  );
}

export function subscribeTicket(ticketId, onData, onError) {
  return onSnapshot(
    doc(db, 'tickets', ticketId),
    (snap) => onData(snap.exists() ? { id: snap.id, ...snap.data() } : null),
    (err) => onError?.(err),
  );
}

// `actor` = the signed-in user doc ({ id, email, name, role }).
// `requester` (optional, staff only) = the client user the ticket is raised
// on behalf of, so it shows up in *their* portal too.
export async function createTicket(values, actor, { requester, client } = {}) {
  const priority = computePriority(values.urgency, values.impact);
  const observers = (values.observers || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

  // Auto-assign: explicit choice → company default technician → global default.
  let assignedTo = (values.assignedTo || '').trim();
  let assignedToName = values.assignedToName || assignedTo;
  if (!assignedTo) {
    let clientDoc = client;
    if (!clientDoc && values.clientId) {
      try {
        const snap = await getDoc(doc(db, 'clients', values.clientId));
        clientDoc = snap.exists() ? snap.data() : null;
      } catch {
        clientDoc = null;
      }
    }
    const auto = resolveAutoAssignee(clientDoc, await getTicketSettings());
    assignedTo = auto.email;
    assignedToName = auto.name;
  }

  const req = requester || actor;
  const ref_ = await addDoc(collection(db, 'tickets'), {
    title: values.title.trim(),
    clientId: values.clientId,
    assetId: values.assetId || null,
    type: values.type || null,
    category: values.category,
    description: values.description.trim(),
    // A technician who logs a ticket and picks its type has triaged it.
    status: values.type ? 'Processing' : 'New',
    ...(values.type ? { triagedAt: serverTimestamp(), triagedBy: actor.email, triagedByName: actor.name || actor.email } : {}),
    urgency: values.urgency,
    impact: values.impact,
    priority,
    location: (values.location || '').trim(),
    source: values.source || 'Portal',
    requester: req.email,
    requesterName: req.name || req.email,
    requesterUid: req.id || req.uid || null,
    observers,
    assignedTo,
    assignedToName,
    dueDate: values.dueDate || null,
    ...(values.onboarding ? { onboarding: values.onboarding } : {}),
    createdBy: actor.email,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    solvedAt: null,
    closedAt: null,
    rating: null,
    feedback: '',
    approvalStatus: null,
  });
  notify('ticket_created', { ticketId: ref_.id });
  return ref_.id;
}

// Applies the same patch (status, assignee, etc.) to several tickets at
// once — the ticket list's bulk-action toolbar.
export async function bulkUpdateTickets(tickets, patch, changedBy) {
  for (const ticket of tickets) {
    if ('status' in patch) {
      await updateTicketStatus(ticket, patch.status, changedBy);
    } else if ('assignedTo' in patch) {
      await assignTicket(ticket, { email: patch.assignedTo, name: patch.assignedToName }, changedBy);
    } else {
      await updateTicketFields(ticket.id, patch, changedBy);
    }
  }
}

const FIELD_LABELS = {
  category: 'Category',
  urgency: 'Urgency',
  impact: 'Impact',
  priority: 'Priority',
  location: 'Location',
  dueDate: 'Due date',
  source: 'Source',
  observers: 'Watchers',
  type: 'Type',
  title: 'Title',
};

function describeChanges(changes) {
  return Object.entries(changes)
    .filter(([k]) => FIELD_LABELS[k])
    .map(([k, v]) => `${FIELD_LABELS[k]} → ${Array.isArray(v) ? v.join(', ') || '—' : v || '—'}`)
    .join('; ');
}

// `changes` should already include a recomputed `priority` if urgency or
// impact changed — the caller has the full current ticket state.
export async function updateTicketFields(ticketId, changes, changedBy, { silent = false } = {}) {
  await updateDoc(doc(db, 'tickets', ticketId), { ...changes, updatedAt: serverTimestamp() });
  if (silent) return;
  const summary = describeChanges(changes);
  await addComment(ticketId, {
    type: 'system',
    content: summary ? `${summary} (by ${changedBy})` : `Ticket updated by ${changedBy}.`,
    authorEmail: changedBy,
    visibility: 'internal',
  }, { touch: false });
}

export async function assignTicket(ticket, assignee, changedBy) {
  const email = (assignee?.email || '').trim();
  await updateDoc(doc(db, 'tickets', ticket.id), {
    assignedTo: email,
    assignedToName: assignee?.name || email,
    updatedAt: serverTimestamp(),
  });
  await addComment(ticket.id, {
    type: 'system',
    content: email ? `Assigned to ${assignee?.name || email} by ${changedBy}.` : `Unassigned by ${changedBy}.`,
    authorEmail: changedBy,
    visibility: 'internal',
    requesterUid: ticket.requesterUid,
  }, { touch: false });
  if (email && email !== ticket.assignedTo) notify('ticket_assigned', { ticketId: ticket.id });
}

export async function updateTicketStatus(ticket, newStatus, changedBy, { note } = {}) {
  const ticketId = typeof ticket === 'string' ? ticket : ticket.id;
  const patch = { status: newStatus, updatedAt: serverTimestamp() };
  if (newStatus === 'Solved') patch.solvedAt = serverTimestamp();
  if (newStatus === 'Closed') {
    patch.closedAt = serverTimestamp();
    if (!ticket?.solvedAt) patch.solvedAt = serverTimestamp();
  }
  if (newStatus !== 'Solved' && newStatus !== 'Closed') {
    patch.solvedAt = null;
    patch.closedAt = null;
    if (ticket?.resolution) {
      patch.resolution = null;
      patch.resolutionNote = null;
    }
  }
  await updateDoc(doc(db, 'tickets', ticketId), patch);
  await addComment(ticketId, {
    type: 'system',
    content: `Status changed to ${statusLabel(newStatus)} by ${changedBy}.${note ? ` ${note}` : ''}`,
    authorEmail: changedBy,
    visibility: 'public',
    requesterUid: ticket?.requesterUid,
  }, { touch: false });
  if (newStatus === 'Solved' || newStatus === 'Closed') {
    notify('ticket_closed', { ticketId });
  } else if (newStatus === 'Processing' && ticket?.status && ticket.status !== 'New' && ticket.status !== 'Awaiting Approval' && ticket.status !== 'Pending') {
    notify('ticket_reopened', { ticketId });
  }
}

// Triage: the technician decides what kind of ticket this is. Moving out of
// triage also starts work (New -> Processing). Changing the type later is
// allowed and recorded the same way.
export async function setTicketType(ticket, type, actor) {
  const patch = { type, updatedAt: serverTimestamp() };
  const first = !ticket.triagedAt;
  if (first) {
    patch.triagedAt = serverTimestamp();
    patch.triagedBy = actor.email;
    patch.triagedByName = actor.name || actor.email;
  }
  if (ticket.status === 'New') patch.status = 'Processing';
  if (!ticket.assignedTo) {
    patch.assignedTo = actor.email;
    patch.assignedToName = actor.name || actor.email;
  }
  await updateDoc(doc(db, 'tickets', ticket.id), patch);
  await addComment(ticket.id, {
    type: 'system',
    content: first
      ? `Triaged as ${typeLabel(type)} by ${actor.name || actor.email}.`
      : `Type changed from ${typeLabel(ticket.type)} to ${typeLabel(type)} by ${actor.name || actor.email}.`,
    authorEmail: actor.email,
    visibility: 'internal',
    requesterUid: ticket.requesterUid || null,
  }, { touch: false });
  if (!ticket.assignedTo) notify('ticket_assigned', { ticketId: ticket.id });
}

// Wrong type chosen? Put the ticket back in triage so it can be classified
// again (any pending approval is cancelled by the caller first).
export async function sendBackToTriage(ticket, actor) {
  await updateDoc(doc(db, 'tickets', ticket.id), {
    type: null,
    triagedAt: null,
    triagedBy: null,
    triagedByName: null,
    status: 'New',
    approvalStatus: null,
    updatedAt: serverTimestamp(),
  });
  await addComment(ticket.id, {
    type: 'system',
    content: `Sent back to triage by ${actor.name || actor.email}${ticket.type ? ` (was ${typeLabel(ticket.type)})` : ''}.`,
    authorEmail: actor.email,
    visibility: 'internal',
    requesterUid: ticket.requesterUid || null,
  }, { touch: false });
}

// The technician's single way to finish a ticket: pick a resolution and
// explain it. The note is posted to the conversation (emailed with the
// closure notice, not as a separate reply) and the ticket goes to Closed.
export async function closeTicket(ticket, { resolution, note, type }, actor) {
  const label = resolutionLabel(resolution);
  const now = serverTimestamp();
  await updateDoc(doc(db, 'tickets', ticket.id), {
    ...(!ticket.triagedAt && type ? { type, triagedAt: now, triagedBy: actor.email, triagedByName: actor.name || actor.email } : {}),
    status: 'Closed',
    resolution,
    resolutionNote: note.trim().slice(0, 5000),
    closedAt: now,
    solvedAt: ticket.solvedAt || now,
    closedBy: actor.email,
    closedByName: actor.name || actor.email,
    updatedAt: now,
  });
  await addComment(ticket.id, {
    type: 'followup',
    content: `${label}: ${note.trim().slice(0, 5000)}`,
    authorEmail: actor.email,
    authorName: actor.name || actor.email,
    visibility: 'public',
    requesterUid: ticket.requesterUid || null,
  }, { silent: true });
  await addComment(ticket.id, {
    type: 'system',
    content: `Closed as ${label} by ${actor.name || actor.email}.`,
    authorEmail: actor.email,
    visibility: 'public',
    requesterUid: ticket.requesterUid || null,
  }, { touch: false });
  notify('ticket_closed', { ticketId: ticket.id });
}

// Client "Not fixed? Reopen" — rules allow only Solved/Closed → Processing.
export async function reopenTicket(ticket, actor, reason) {
  await updateTicketStatus(ticket, 'Processing', actor.email, { note: 'Reopened by requester.' });
  if (reason?.trim()) {
    await addComment(ticket.id, {
      type: 'followup',
      content: reason.trim(),
      authorEmail: actor.email,
      authorName: actor.name,
      visibility: 'public',
      requesterUid: ticket.requesterUid,
    });
  }
}

export async function submitRating(ticket, rating, feedback) {
  await updateDoc(doc(db, 'tickets', ticket.id), {
    rating,
    feedback: (feedback || '').trim().slice(0, 2000),
    feedbackAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  notify('ticket_rated', { ticketId: ticket.id });
}

// --- Comments / timeline ---------------------------------------------------

// Client users may only see public entries on their own tickets, and the
// query must say so explicitly for the rules to allow it.
export function subscribeTicketComments(ticketId, onData, { clientUid } = {}) {
  const base = [where('ticketId', '==', ticketId)];
  if (clientUid) base.push(where('requesterUid', '==', clientUid), where('visibility', '==', 'public'));
  const q = query(collection(db, 'ticketComments'), ...base);
  return onSnapshot(
    q,
    (snap) => {
      const comments = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      comments.sort((a, b) => (a.createdAt?.toMillis?.() ?? Date.now()) - (b.createdAt?.toMillis?.() ?? Date.now()));
      onData(comments);
    },
    () => onData([]),
  );
}

// `visibility`: 'public' (requester can see it) or 'internal' (staff only).
export async function addComment(ticketId, { type = 'followup', content, authorEmail, authorName, visibility = 'public', requesterUid }, { touch = true, silent = false } = {}) {
  let reqUid = requesterUid;
  if (reqUid === undefined) {
    try {
      const snap = await getDoc(doc(db, 'tickets', ticketId));
      reqUid = snap.exists() ? snap.data().requesterUid || null : null;
    } catch {
      reqUid = null;
    }
  }
  const ref_ = await addDoc(collection(db, 'ticketComments'), {
    ticketId,
    type,
    content,
    authorEmail,
    authorName: authorName || authorEmail,
    visibility,
    requesterUid: reqUid || null,
    createdAt: serverTimestamp(),
  });
  if (touch) {
    await updateDoc(doc(db, 'tickets', ticketId), { updatedAt: serverTimestamp() }).catch(() => {});
  }
  if (type === 'followup' && !silent) notify('comment_added', { ticketId, commentId: ref_.id });
  return ref_.id;
}

// Author (or admin, per firestore.rules) only — 'system' audit entries are
// blocked from edit/delete at the rules level regardless of who asks.
export async function updateComment(commentId, content) {
  await updateDoc(doc(db, 'ticketComments', commentId), { content, editedAt: serverTimestamp() });
}

export async function deleteComment(commentId) {
  await deleteDoc(doc(db, 'ticketComments', commentId));
}
