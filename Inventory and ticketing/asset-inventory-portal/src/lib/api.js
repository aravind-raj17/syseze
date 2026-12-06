import { auth } from '../firebase';

// Thin client for the PHP API that lives next to the built app on Hostinger
// (public/api → /api). It sends email and performs Firebase Admin operations
// (temporary passwords, disabling logins) that a browser must never be
// trusted with. Every call carries the user's Firebase ID token; the server
// verifies it and re-checks the caller's role from Firestore itself.
//
// Email/notification calls are best-effort: if the API isn't configured or
// is down, the ticket action itself has already succeeded in Firestore.

const API_BASE = import.meta.env.VITE_API_BASE || '/api/index.php';

export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

export async function callApi(action, body = {}, { auth: withAuth = true } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (withAuth) {
    const user = auth.currentUser;
    if (!user) throw new ApiError('Not signed in.', 401);
    headers.Authorization = `Bearer ${await user.getIdToken()}`;
  }

  let res;
  try {
    res = await fetch(`${API_BASE}?action=${encodeURIComponent(action)}`, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      credentials: 'omit',
    });
  } catch {
    throw new ApiError('Could not reach the server.', 0);
  }

  let data = null;
  try {
    data = await res.json();
  } catch {
    // Non-JSON (e.g. PHP not running, 404 page) — treat as unavailable.
  }
  if (!res.ok || !data || data.ok === false) {
    throw new ApiError(data?.error || `Server error (${res.status}).`, res.status);
  }
  return data;
}

// Branded password-reset email from our own mailbox. Falls back to
// Firebase's built-in email only if our server can't be reached.
export async function requestPasswordReset(email, fallback) {
  try {
    await callApi('password_reset', { email }, { auth: false });
  } catch (err) {
    if (err.status === 0 || err.status >= 500) return fallback?.();
    throw err;
  }
  return undefined;
}

// Fire-and-forget notification; never throws.
export function notify(event, payload = {}) {
  return callApi('notify', { event, ...payload }).catch((err) => {
    console.warn(`[notify:${event}] skipped:`, err.message);
    return null;
  });
}

export async function apiHealth() {
  try {
    const res = await fetch(`${API_BASE}?action=health`, { credentials: 'omit' });
    const data = await res.json();
    return data?.ok ? data : { ok: false };
  } catch {
    return { ok: false };
  }
}
