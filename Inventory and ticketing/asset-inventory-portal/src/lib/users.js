import { initializeApp, deleteApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  EmailAuthProvider,
  getAuth,
  reauthenticateWithCredential,
  sendPasswordResetEmail,
  signOut as secondarySignOut,
  updatePassword,
  updateProfile,
} from 'firebase/auth';
import { addDoc, collection, doc, getDoc, onSnapshot, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { auth, db, firebaseConfig } from '../firebase';
import { callApi, requestPasswordReset } from './api';

export function subscribeUserDoc(uid, onData, onError) {
  return onSnapshot(
    doc(db, 'users', uid),
    (snap) => onData(snap.exists() ? { id: snap.id, ...snap.data() } : null),
    (err) => onError?.(err),
  );
}

export function subscribeUsers(onData, onError) {
  return onSnapshot(
    collection(db, 'users'),
    (snap) => {
      const users = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      users.sort((a, b) => (a.name || a.email || '').localeCompare(b.name || b.email || ''));
      onData(users);
    },
    (err) => onError?.(err),
  );
}

// Self-registration (client users via a company link) creates the Auth
// account and then the users/{uid} doc. onAuthStateChanged fires in between,
// so AuthContext waits on this promise instead of racing it and creating a
// 'pending' doc first.
let registrationInFlight = null;

export function registrationPending() {
  return registrationInFlight;
}

export async function registerClientUser({ name, email, password, phone, token, clientId }) {
  const run = (async () => {
    const cred = await createUserWithEmailAndPassword(auth, email, password);
    await updateProfile(cred.user, { displayName: name }).catch(() => {});
    await setDoc(doc(db, 'users', cred.user.uid), {
      name,
      email: cred.user.email,
      phone: phone || '',
      role: 'client',
      clientId,
      registrationToken: token,
      active: true,
      mustChangePassword: false,
      createdAt: serverTimestamp(),
      createdBy: 'self-registration',
    });
    return cred.user.uid;
  })();
  registrationInFlight = run.catch(() => null);
  try {
    return await run;
  } finally {
    registrationInFlight = null;
  }
}

// An account that exists in Firebase Auth but has no users/{uid} doc (e.g.
// created by hand in the Firebase console) gets a 'pending' doc with no
// access. An admin then gives it a role in User Management. The rules only
// allow a self-created doc to be 'pending' or a validated 'client'; nobody
// can grant themselves staff/admin any more.
export async function ensureUserDoc(firebaseUser) {
  const inflight = registrationPending();
  if (inflight) await inflight;

  const ref = doc(db, 'users', firebaseUser.uid);
  const snap = await getDoc(ref);
  if (snap.exists()) return { id: snap.id, ...snap.data() };

  const data = {
    name: firebaseUser.displayName || firebaseUser.email,
    email: firebaseUser.email,
    role: 'pending',
    active: true,
    createdAt: serverTimestamp(),
    createdBy: 'self-bootstrap',
  };
  await setDoc(ref, data);
  return { id: firebaseUser.uid, ...data };
}

// Creating a user with the client Auth SDK signs that new user in on
// whatever app instance made the call. To avoid signing the acting admin
// out, the Auth account is created on a throwaway secondary app; the role
// doc is then written by the *admin's* own session (the rules only let an
// admin create a staff role doc).
export async function createUserWithRole(values, createdByEmail) {
  const secondaryApp = initializeApp(firebaseConfig, `user-creation-${Date.now()}`);
  const secondaryAuth = getAuth(secondaryApp);
  let uid;
  try {
    const credential = await createUserWithEmailAndPassword(secondaryAuth, values.email.trim(), values.password);
    uid = credential.user.uid;
  } finally {
    await secondarySignOut(secondaryAuth).catch(() => {});
    await deleteApp(secondaryApp).catch(() => {});
  }

  await setDoc(doc(db, 'users', uid), {
    name: values.name.trim(),
    email: values.email.trim().toLowerCase(),
    role: values.role,
    clientId: values.role === 'client' || values.role === 'manager' ? values.clientId : '',
    isSponsor: (values.role === 'client' || values.role === 'manager') && !!values.isSponsor,
    active: true,
    // Admin-chosen passwords are known to the admin — make the user pick
    // their own on first sign-in.
    mustChangePassword: true,
    createdAt: serverTimestamp(),
    createdBy: createdByEmail,
  });
  await logAudit('user.created', createdByEmail, { uid, email: values.email, role: values.role });
  return uid;
}

export async function updateUserAccess(uid, { role, clientId, name, isSponsor }, changedBy) {
  const patch = { role, clientId: role === 'client' || role === 'manager' ? clientId || '' : '', isSponsor: (role === 'client' || role === 'manager') && !!isSponsor };
  if (name !== undefined) patch.name = name;
  await updateDoc(doc(db, 'users', uid), patch);
  await logAudit('user.role_changed', changedBy, { uid, role, clientId: patch.clientId });
}

// Deactivation flips active:false (rules then deny every read/write for that
// user, and AuthContext signs them out live). When the API is available it
// also disables the Firebase Auth login itself and revokes refresh tokens.
export async function setUserActive(uid, active, changedBy) {
  await updateDoc(doc(db, 'users', uid), { active });
  await logAudit(active ? 'user.reactivated' : 'user.deactivated', changedBy, { uid });
  try {
    await callApi('set_disabled', { uid, disabled: !active });
    return { authUpdated: true };
  } catch {
    return { authUpdated: false };
  }
}

export async function sendPasswordReset(email) {
  await requestPasswordReset(email, () => sendPasswordResetEmail(auth, email));
}

// Server-side temporary password (Alex/IT can share it with the user over
// phone/chat). Returns the one-time password; the user is forced to change
// it at next sign-in.
export async function setTemporaryPassword(uid) {
  const res = await callApi('set_password', { uid });
  return res.password;
}

export async function changeOwnPassword(currentPassword, newPassword) {
  const user = auth.currentUser;
  if (currentPassword) {
    const cred = EmailAuthProvider.credential(user.email, currentPassword);
    await reauthenticateWithCredential(user, cred);
  }
  await updatePassword(user, newPassword);
  await updateDoc(doc(db, 'users', user.uid), { mustChangePassword: false, passwordChangedAt: serverTimestamp() });
}

export async function updateOwnProfile(uid, { name, phone }) {
  await updateDoc(doc(db, 'users', uid), { name, phone: phone || '' });
}

// Append-only security audit trail (rules forbid update/delete).
export async function logAudit(action, actorEmail, details = {}) {
  try {
    await addDoc(collection(db, 'auditLog'), {
      action,
      actorEmail,
      details,
      at: serverTimestamp(),
    });
  } catch (err) {
    console.warn('audit log write failed', err.message);
  }
}

// Self-registered accounts wait as 'pending' until an admin or technician
// approves them (server side, so technicians can do it too).
export async function approveAccount(uid, clientId) {
  await callApi('approve_account', { uid, clientId });
}

export async function declineAccount(uid) {
  await callApi('decline_account', { uid });
}

// Admin only: permanently delete a deactivated account so the email can be
// used to register again.
export async function deleteAccount(uid) {
  await callApi('delete_account', { uid });
}
