import { ticketingUrl } from './sites';
import { collection, deleteDoc, doc, getDoc, onSnapshot, query, serverTimestamp, setDoc, updateDoc, where } from 'firebase/firestore';
import { db } from '../firebase';

// --- Ticketing settings (settings/ticketing) --------------------------------
// { defaultAssigneeUid, defaultAssigneeEmail, defaultAssigneeName, currency }

const SETTINGS_REF = () => doc(db, 'settings', 'ticketing');

export function subscribeTicketSettings(onData) {
  return onSnapshot(
    SETTINGS_REF(),
    (snap) => onData(snap.exists() ? snap.data() : {}),
    () => onData({}),
  );
}

export async function getTicketSettings() {
  try {
    const snap = await getDoc(SETTINGS_REF());
    return snap.exists() ? snap.data() : {};
  } catch {
    return {};
  }
}

export async function saveTicketSettings(values, changedBy) {
  await setDoc(SETTINGS_REF(), { ...values, updatedAt: serverTimestamp(), updatedBy: changedBy }, { merge: true });
}

// Who a new ticket goes to: the company's own default technician if one is
// set, otherwise the global default (e.g. Alex).
export function resolveAutoAssignee(client, settings) {
  if (client?.defaultAssigneeEmail) {
    return { email: client.defaultAssigneeEmail, name: client.defaultAssigneeName || client.defaultAssigneeEmail };
  }
  if (settings?.defaultAssigneeEmail) {
    return { email: settings.defaultAssigneeEmail, name: settings.defaultAssigneeName || settings.defaultAssigneeEmail };
  }
  return { email: '', name: '' };
}

// --- Company registration links (registrationLinks/{token}) -----------------
// The doc id IS the secret: rules allow a public `get` by id but never `list`,
// so only someone who was given the link can see which company it joins.

function randomToken(bytes = 18) {
  const arr = new Uint8Array(bytes);
  crypto.getRandomValues(arr);
  return Array.from(arr, (b) => b.toString(36).padStart(2, '0')).join('').slice(0, bytes * 2);
}

export function registrationUrl(token) {
  return ticketingUrl(`/register/${token}`);
}

export function subscribeRegistrationLinks(clientId, onData) {
  const q = query(collection(db, 'registrationLinks'), where('clientId', '==', clientId));
  return onSnapshot(
    q,
    (snap) => onData(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
    () => onData([]),
  );
}

export async function createRegistrationLink(client, createdBy) {
  const token = randomToken();
  await setDoc(doc(db, 'registrationLinks', token), {
    clientId: client.id,
    clientName: client.name,
    active: true,
    createdBy,
    createdAt: serverTimestamp(),
  });
  return token;
}

export async function setRegistrationLinkActive(token, active) {
  await updateDoc(doc(db, 'registrationLinks', token), { active });
}

export async function deleteRegistrationLink(token) {
  await deleteDoc(doc(db, 'registrationLinks', token));
}

export async function getRegistrationLink(token) {
  if (!token || !/^[a-z0-9]{16,64}$/.test(token)) return null;
  try {
    const snap = await getDoc(doc(db, 'registrationLinks', token));
    return snap.exists() ? { id: snap.id, ...snap.data() } : null;
  } catch {
    return null;
  }
}
