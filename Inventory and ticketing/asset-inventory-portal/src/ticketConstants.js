// Ticket type is decided by the technician during triage, never by the
// requester. Client tickets arrive with type null ("needs triage").
// Only Standard requests and Standard access service requests need a
// business sponsor's approval; the other types never show approvals.
export const TICKET_TYPE_INFO = [
  { key: 'Incident', label: 'Incident', icon: 'alert', hint: 'Something is broken or not working as it should.', tone: 'red' },
  { key: 'Problem', label: 'Problem', icon: 'search', hint: 'The root cause behind repeated or widespread incidents.', tone: 'amber' },
  { key: 'Standard', label: 'Standard request', icon: 'shield', hint: 'A request that needs the business sponsor’s approval first.', tone: 'fuchsia', needsApproval: true },
  { key: 'Standard Access', label: 'Standard access service request', icon: 'key', hint: 'Access to a system, application, shared folder or mailbox — needs the business sponsor’s approval.', tone: 'fuchsia', needsApproval: true },
  { key: 'Pre-approved', label: 'Pre-approved request', icon: 'check', hint: 'Routine request that is already allowed — no approval needed.', tone: 'emerald' },
];
export const TICKET_TYPES = TICKET_TYPE_INFO.map((t) => t.key);
export const typeInfo = (key) => TICKET_TYPE_INFO.find((t) => t.key === key) || null;
// 'Request' is the pre-triage legacy value.
export const typeLabel = (key) => typeInfo(key)?.label || (key === 'Request' ? 'Request (legacy)' : key || 'Needs triage');
// A ticket is triaged once a technician has classified it (triagedAt).
// Tickets from before triage existed carry an automatic type ('Incident' /
// 'Request') that nobody chose, so they still need triage.
export const needsTriage = (ticket) => !ticket.type || !ticket.triagedAt;

// Stored values stay backwards compatible with existing tickets and the PHP
// monthly report; STATUS_LABELS gives them friendlier names in the UI.
export const TICKET_STATUSES = ['New', 'Processing', 'Awaiting Approval', 'Pending', 'Solved', 'Closed'];

export const STATUS_LABELS = {
  New: 'Triage',
  Processing: 'In progress',
  'Awaiting Approval': 'Awaiting approval',
  Pending: 'Waiting on user',
  Solved: 'Closed', // legacy two-step value; shown as Closed
  Closed: 'Closed',
};

// Requesters see plainer wording than technicians for a couple of states.
const CLIENT_STATUS_LABELS = { New: 'Received' };
export const statusLabel = (s, { client = false } = {}) => (client && CLIENT_STATUS_LABELS[s]) || STATUS_LABELS[s] || s;

export const OPEN_STATUSES = ['New', 'Processing', 'Awaiting Approval', 'Pending'];
export const DONE_STATUSES = ['Solved', 'Closed'];
// What technicians filter by and move tickets between (closing is done via
// the Resolve / Cancel dialog, never by picking a status).
export const FILTER_STATUSES = ['New', 'Processing', 'Awaiting Approval', 'Pending', 'Closed'];
export const WORKING_STATUSES = ['Processing', 'Pending'];
export const isOpenStatus = (s) => !DONE_STATUSES.includes(s);

// How a ticket was closed. A technician picks one in the "Close ticket"
// dialog (status becomes Closed; there is no separate Resolved step).
// Only `feedback` resolutions get the 1-day-later "rate our support" email.
export const RESOLUTIONS = [
  { key: 'completed', label: 'Completed', hint: 'The request was done or the issue is fixed.', feedback: true, tone: 'good' },
  { key: 'workaround', label: 'Workaround provided', hint: 'Not fully fixed, but the user can carry on working.', feedback: true, tone: 'good' },
  { key: 'cancelled', label: 'Cancelled', hint: 'The requester no longer needs this.', tone: 'neutral' },
  { key: 'rejected', label: 'Rejected', hint: 'The approver or business said no.', tone: 'bad' },
  { key: 'declined', label: 'Declined', hint: 'Out of scope or against policy; we will not do this.', tone: 'bad' },
  { key: 'duplicate', label: 'Duplicate', hint: 'Already being handled in another ticket.', tone: 'neutral' },
  { key: 'cannot_reproduce', label: 'Cannot reproduce', hint: 'We could not find a problem.', tone: 'neutral' },
  { key: 'no_response', label: 'No response from user', hint: 'We asked for information and heard nothing back.', tone: 'neutral' },
];
export const resolutionOf = (key) => RESOLUTIONS.find((r) => r.key === key) || null;
export const resolutionLabel = (key) => resolutionOf(key)?.label || '';
// Legacy tickets (closed before resolutions existed) count as completed.
export const wantsFeedback = (ticket) => !ticket.resolution || !!resolutionOf(ticket.resolution)?.feedback;

export const TICKET_CATEGORIES = [
  'Hardware',
  'Software',
  'Network',
  'Account & Access',
  'Email',
  'Printer',
  'New Staff Onboarding',
  'Other',
];

// Shown as tiles on the client "Report an issue" form.
export const CATEGORY_META = {
  Hardware: { emoji: '💻', hint: 'Laptop, battery, screen, keyboard, charger' },
  Software: { emoji: '🧩', hint: 'Apps, installs, updates, licences' },
  Network: { emoji: '📶', hint: 'Wi-Fi, internet, VPN, slow connection' },
  'Account & Access': { emoji: '🔑', hint: 'Login, password, permissions' },
  Email: { emoji: '✉️', hint: 'Outlook, mailbox, calendar, spam' },
  Printer: { emoji: '🖨️', hint: 'Printing, scanning, toner' },
  'New Staff Onboarding': { emoji: '🧑‍💼', hint: 'Set up laptop, email and access for a new joiner' },
  Other: { emoji: '💬', hint: 'Anything else' },
};

// Hardware purchases/replacements usually need the client's sign-off on cost.
export const APPROVAL_HINT_CATEGORIES = ['Hardware', 'Software', 'New Staff Onboarding'];

// What an approval request is for. Shown to the business sponsor.
export const APPROVAL_TYPES = [
  'Hardware replacement / repair',
  'New device purchase',
  'Software installation',
  'Software licence / subscription',
  'Access / permissions',
  'New staff onboarding',
  'Other',
];

/** Best default approval type for a ticket category. */
export function defaultApprovalType(category) {
  return {
    Hardware: 'Hardware replacement / repair',
    Software: 'Software installation',
    'Account & Access': 'Access / permissions',
    'New Staff Onboarding': 'New staff onboarding',
  }[category] || 'Other';
}

/** Cost text for an approval: free text (new) or amount + currency (older requests). */
export function approvalCost(a) {
  if (a?.costText) return a.costText;
  if (a?.amount > 0) {
    try {
      return new Intl.NumberFormat(undefined, { style: 'currency', currency: a.currency || 'MYR' }).format(a.amount);
    } catch {
      return `${a.currency || ''} ${Number(a.amount).toFixed(2)}`;
    }
  }
  return '';
}

export const REQUEST_SOURCES = ['Portal', 'Email', 'Phone', 'Walk-in'];

export const URGENCY_LEVELS = ['Low', 'Medium', 'High'];
export const IMPACT_LEVELS = ['Low', 'Medium', 'High'];
export const PRIORITY_LEVELS = ['Low', 'Medium', 'High', 'Very High'];

// Priority is derived from urgency x impact, the same idea GLPI's ticketing
// engine uses — rows are impact, columns are urgency.
const PRIORITY_MATRIX = {
  Low: { Low: 'Low', Medium: 'Low', High: 'Medium' },
  Medium: { Low: 'Low', Medium: 'Medium', High: 'High' },
  High: { Low: 'Medium', Medium: 'High', High: 'Very High' },
};

export function computePriority(urgency, impact) {
  return PRIORITY_MATRIX[impact]?.[urgency] || 'Medium';
}

// Human-friendly reference derived from the Firestore id — no counter doc
// (and no extra write permissions) needed.
// Company ticket number (ARP-001, CMART-012…), given by the server right
// after the ticket is created. Falls back to the old id-based reference
// for the moment before it arrives.
export function ticketRef(ticketOrId) {
  if (ticketOrId && typeof ticketOrId === 'object' && ticketOrId.ref) return ticketOrId.ref;
  const id = typeof ticketOrId === 'string' ? ticketOrId : ticketOrId?.id;
  return id ? `TKT-${id.slice(0, 6).toUpperCase()}` : '';
}

export function isOverdue(ticket) {
  if (!ticket.dueDate || DONE_STATUSES.includes(ticket.status)) return false;
  return ticket.dueDate < new Date().toISOString().slice(0, 10);
}

export const EMPTY_TICKET_FORM = {
  title: '',
  clientId: '',
  assetId: '',
  type: '',
  category: TICKET_CATEGORIES[0],
  description: '',
  urgency: 'Medium',
  impact: 'Medium',
  location: '',
  dueDate: '',
  source: REQUEST_SOURCES[0],
  assignedTo: '',
  observers: '',
};

export const CURRENCIES = ['MYR', 'SGD', 'USD', 'INR', 'EUR', 'GBP'];
