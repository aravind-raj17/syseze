import { collection, onSnapshot, orderBy, limit as qLimit, query, where } from 'firebase/firestore';
import { db } from '../firebase';
import { callApi } from './api';

// Password vault. The browser only ever reads entry *names* (vaultEntries)
// and access requests (vaultRequests). Passwords are encrypted on the server
// and come back only through vault_reveal, which checks access and logs
// every view. All writes go through the API.

export const VAULT_CATEGORIES = ['Email / Microsoft 365', 'Wi-Fi', 'Router / Firewall', 'Server', 'Computer (local admin)', 'Printer', 'CCTV / NVR', 'Software / Licence', 'Website / Domain', 'Other'];

/** Technicians keep an approved company for this long (mirrors the API). */
export const TECH_ACCESS_HOURS = 24;
/** A manager's single view stays on screen this long (mirrors the API). */
export const MANAGER_VIEW_MINUTES = 10;

const rows = (snap) => snap.docs.map((d) => ({ id: d.id, ...d.data() }));
const ms = (t) => (t?.toMillis ? t.toMillis() : t ? new Date(t).getTime() : 0);

export function subscribeVaultEntries(clientId, onData, onError) {
  return onSnapshot(query(collection(db, 'vaultEntries'), where('clientId', '==', clientId)), (s) => onData(rows(s)), onError);
}

export function subscribeAllVaultEntries(onData, onError) {
  return onSnapshot(collection(db, 'vaultEntries'), (s) => onData(rows(s)), onError);
}

/** Staff: every request. Manager: pass their uid to get only their own. */
export function subscribeVaultRequests(onData, { requesterUid } = {}, onError) {
  const q = requesterUid ? query(collection(db, 'vaultRequests'), where('requesterUid', '==', requesterUid)) : collection(db, 'vaultRequests');
  return onSnapshot(q, (s) => onData(rows(s).sort((a, b) => ms(b.createdAt) - ms(a.createdAt))), onError);
}

export function subscribeVaultAudit(onData, onError, max = 100) {
  return onSnapshot(query(collection(db, 'vaultAudit'), orderBy('at', 'desc'), qLimit(max)), (s) => onData(rows(s)), onError);
}

/**
 * Where a request stands right now:
 *   pending | active (approved, still usable) | used | expired | rejected
 */
export function requestState(r, now = Date.now()) {
  if (r.status === 'pending' || r.status === 'rejected' || r.status === 'used') return r.status;
  if (r.status === 'approved') return ms(r.expiresAt) > now ? 'active' : 'expired';
  return r.status || 'pending';
}

export const REQUEST_STATE_LABEL = {
  pending: 'Waiting for approval',
  active: 'Approved',
  used: 'Viewed',
  expired: 'Expired',
  rejected: 'Not approved',
};

export const expiresAtMs = (r) => ms(r.expiresAt);
export const toMs = ms;

export const saveVaultEntry = (values) => callApi('vault_save', values);
export const deleteVaultEntry = (id) => callApi('vault_delete', { id });
export const requestCompanyAccess = (clientId, reason) => callApi('vault_request', { clientId, reason });
export const requestEntryAccess = (entryId, reason) => callApi('vault_request', { entryId, reason });
export const decideVaultRequest = (id, decision, note = '') => callApi('vault_decide', { id, decision, note });
export const revealVaultSecret = (entryId) => callApi('vault_reveal', { entryId });
