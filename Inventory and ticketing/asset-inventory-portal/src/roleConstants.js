// Role-based access control. Every role maps to a fixed permission set; the
// same matrix is enforced server-side in firestore.rules (isStaff/canInventory
// etc.) and in the PHP API, so hiding a link in the UI is never the only gate.
//
// 'standard' is the legacy name for an IT technician (pre-RBAC accounts) and
// is treated exactly like 'agent' everywhere.

export const PERMISSIONS = {
  TICKETS_MANAGE: 'tickets.manage', // see/work every ticket, assign, close, approvals
  INVENTORY: 'inventory', // clients/assets/employees
  DAILY_TASKS: 'dailyTasks',
  REPORTS: 'reports',
  USERS_MANAGE: 'users.manage', // create staff, change roles, deactivate
  USERS_RESET: 'users.reset', // reset passwords for client users
  CLIENTS_MANAGE: 'clients.manage', // add/edit companies, registration links
  SETTINGS: 'settings',
  VAULT: 'vault', // password vault: add/edit entries, request access, approve requests
  SIGNIN_LOGS: 'signinLogs', // sign-in history (admins only)
};

const P = PERMISSIONS;

export const ROLE_DEFS = {
  admin: {
    label: 'Administrator',
    short: 'Admin',
    description: 'Full access: users, companies, settings, reports, tickets and inventory.',
    staff: true,
    perms: Object.values(P),
  },
  agent: {
    label: 'IT Technician',
    short: 'Technician',
    description: 'Works tickets and approvals, manages inventory, resets client passwords.',
    staff: true,
    perms: [P.TICKETS_MANAGE, P.INVENTORY, P.DAILY_TASKS, P.USERS_RESET, P.VAULT],
  },
  helpdesk: {
    label: 'Helpdesk (tickets only)',
    short: 'Helpdesk',
    description: 'Tickets and approvals only, plus client password resets. No inventory.',
    staff: true,
    perms: [P.TICKETS_MANAGE, P.DAILY_TASKS, P.USERS_RESET],
  },
  manager: {
    label: 'Company manager',
    short: 'Manager',
    description: 'Everything a client user can do (raise tickets, be a business sponsor), plus a read-only view of their company\'s assets, employees and documents, and can ask to view a password.',
    staff: false,
    perms: [],
  },
  client: {
    label: 'Client user',
    short: 'Client',
    description: 'Raises and follows up on their own tickets for their company.',
    staff: false,
    perms: [],
  },
  pending: {
    label: 'Pending approval',
    short: 'Pending',
    description: 'Signed up but not yet given access by an administrator.',
    staff: false,
    perms: [],
  },
};

export const ASSIGNABLE_ROLES = ['admin', 'agent', 'helpdesk', 'client', 'manager'];

/** Roles that belong to one company (need a company chosen). */
export function roleHasCompany(role) {
  return role === 'client' || role === 'manager';
}

/** Who may use the Asset Inventory site at all. */
export const INVENTORY_SITE_ROLES = ['admin', 'agent', 'manager'];
export const STAFF_ROLES = ['admin', 'agent', 'helpdesk', 'standard'];

export function normalizeRole(role) {
  if (role === 'standard') return 'agent';
  return ROLE_DEFS[role] ? role : 'pending';
}

export function roleDef(role) {
  return ROLE_DEFS[normalizeRole(role)];
}

export function hasPermission(role, perm) {
  return roleDef(role).perms.includes(perm);
}

export function isStaffRole(role) {
  return roleDef(role).staff;
}

export const EMPTY_USER_FORM = {
  name: '',
  email: '',
  password: '',
  role: 'agent',
  clientId: '',
  isSponsor: false,
};

// Shared password policy for registration, admin-created users and password
// changes. Firebase's own minimum is 6; 10 + letter + digit is a sensible
// floor for a business portal without being user-hostile.
export function validatePassword(pw) {
  if (!pw || pw.length < 10) return 'Use at least 10 characters.';
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return 'Include at least one letter and one number.';
  return '';
}

export function passwordStrength(pw = '') {
  let score = 0;
  if (pw.length >= 10) score++;
  if (pw.length >= 14) score++;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) score++;
  if (/\d/.test(pw)) score++;
  if (/[^A-Za-z0-9]/.test(pw)) score++;
  return Math.min(score, 4); // 0..4
}
