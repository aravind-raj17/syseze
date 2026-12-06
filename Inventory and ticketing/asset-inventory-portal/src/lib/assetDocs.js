import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { db, auth } from '../firebase';
import { ApiError, callApi } from './api';

// Documents attached to assets (onboarding forms, signed sheets, photos).
// Files live on our server and only come back through the API, which checks
// who is asking; Firestore keeps the list (assetDocuments).

const API_BASE = import.meta.env.VITE_API_BASE || '/api/index.php';
export const MAX_DOC_MB = 20;
export const DOC_ACCEPT = '.pdf,.jpg,.jpeg,.png,.webp,.gif,.heic,.doc,.docx,.xls,.xlsx,.csv,.txt';
const PREVIEW = { pdf: 'pdf', jpg: 'image', jpeg: 'image', png: 'image', webp: 'image', gif: 'image', txt: 'text', csv: 'text' };
export const previewKind = (d) => PREVIEW[d.ext] || null;

export function subscribeCompanyDocs(clientId, onData) {
  return onSnapshot(
    query(collection(db, 'assetDocuments'), where('clientId', '==', clientId)),
    (s) => onData(s.docs.map((d) => ({ id: d.id, ...d.data() }))),
    () => onData([]),
  );
}

async function authHeader() {
  const user = auth.currentUser;
  if (!user) throw new ApiError('Not signed in.', 401);
  return { Authorization: `Bearer ${await user.getIdToken()}` };
}

export async function uploadAssetDoc(assetId, file, note = '') {
  if (file.size > MAX_DOC_MB * 1024 * 1024) throw new ApiError(`“${file.name}” is larger than ${MAX_DOC_MB} MB.`, 400);
  const form = new FormData();
  form.append('assetId', assetId);
  form.append('note', note);
  form.append('file', file);
  let res;
  try {
    res = await fetch(`${API_BASE}?action=asset_doc_upload`, { method: 'POST', headers: await authHeader(), body: form, credentials: 'omit' });
  } catch {
    throw new ApiError('Could not reach the server.', 0);
  }
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.ok) throw new ApiError(data?.error || `Upload failed (${res.status}).`, res.status);
  return data;
}

/** The file as a Blob with the right type (for preview or download). */
export async function fetchAssetDoc(doc) {
  let res;
  try {
    res = await fetch(`${API_BASE}?action=asset_doc_download`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(await authHeader()) },
      body: JSON.stringify({ id: doc.id }),
      credentials: 'omit',
    });
  } catch {
    throw new ApiError('Could not reach the server.', 0);
  }
  if (!res.ok) {
    const data = await res.json().catch(() => null);
    throw new ApiError(data?.error || `Download failed (${res.status}).`, res.status);
  }
  const blob = await res.blob();
  return new Blob([blob], { type: doc.contentType || blob.type });
}

export async function downloadAssetDoc(doc) {
  const blob = await fetchAssetDoc(doc);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = doc.name || 'document';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export const deleteAssetDoc = (id) => callApi('asset_doc_delete', { id });

export function formatSize(bytes = 0) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
