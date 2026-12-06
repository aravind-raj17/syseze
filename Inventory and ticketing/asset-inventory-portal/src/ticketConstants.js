export const TICKET_TYPES = ['Incident', 'Request'];

// Stored values stay backwards compatible with existing tickets and the PHP
// monthly report; STATUS_LABELS gives them friendlier names in the UI.
export const TICKET_STATUSES = ['New', 'Processing', 'Awaiting Approval', 'Pending', 'Solved', 'Closed'];

export const STATUS_LABELS = {
  New: 'New',
  Processing: 'In progress',
  'Awaiting Approval': 'Awaiting approval',
  Pending: 'Waiting on user',
  Solved: 'Resolved',
  Closed: 'Closed',
};

export const statusLabel = (s) => STATUS_LABELS[s] || s;

export const OPEN_STATUSES = ['New', 'Processing', 'Awaiting Approval', 'Pending'];
export const DONE_STATUSES = ['Solved', 'Closed'];
export const isOpenStatus = (s) => !DONE_STATUSES.includes(s);

export const TICKET_CATEGORIES = [
  'Hardware',
  'Software',
  'Network',
  'Account & Access',
  'Email',
  'Printer',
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
  Other: { emoji: '💬', hint: 'Anything else' },
};

// Hardware purchases/replacements usually need the client's sign-off on cost.
export const APPROVAL_HINT_CATEGORIES = ['Hardware'];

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
export function ticketRef(ticketOrId) {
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
  type: TICKET_TYPES[0],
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
