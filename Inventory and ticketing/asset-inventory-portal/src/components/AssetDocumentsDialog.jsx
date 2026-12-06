import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../auth/AuthContext';
import { PERMISSIONS } from '../roleConstants';
import { DOC_ACCEPT, MAX_DOC_MB, deleteAssetDoc, downloadAssetDoc, fetchAssetDoc, formatSize, previewKind, uploadAssetDoc } from '../lib/assetDocs';
import Modal from './ui/Modal';
import Icon from './ui/Icon';
import ConfirmDialog from './ConfirmDialog';
import { useToast } from './ui/Toast';

const when = (t) => (t?.toDate ? t.toDate().toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '');

/**
 * Documents attached to one asset (onboarding form, signed hand-over sheet,
 * photos). Technicians/admins upload; everyone who can see the asset can
 * preview and download.
 */
export default function AssetDocumentsDialog({ asset, docs, onClose }) {
  const { me, isAdmin, can } = useAuth();
  const toast = useToast();
  const canUpload = can(PERMISSIONS.INVENTORY);
  const [note, setNote] = useState('');
  const [uploading, setUploading] = useState('');
  const [drag, setDrag] = useState(false);
  const [preview, setPreview] = useState(null); // { doc, url, text }
  const [busy, setBusy] = useState('');
  const [deleteTarget, setDeleteTarget] = useState(null);
  const input = useRef(null);

  useEffect(() => () => preview?.url && URL.revokeObjectURL(preview.url), [preview]);
  if (!asset) return null;
  const list = [...docs].sort((a, b) => (b.uploadedAt?.toMillis?.() ?? 0) - (a.uploadedAt?.toMillis?.() ?? 0));

  const upload = async (files) => {
    for (const file of files) {
      setUploading(file.name);
      try {
        await uploadAssetDoc(asset.id, file, note);
        toast(`Uploaded ${file.name}.`);
      } catch (err) {
        toast(err.message, 'error');
      }
    }
    setUploading('');
    setNote('');
    if (input.current) input.current.value = '';
  };

  const open = async (d) => {
    setBusy(d.id);
    try {
      const blob = await fetchAssetDoc(d);
      const kind = previewKind(d);
      if (kind === 'text') setPreview({ doc: d, text: await blob.text() });
      else setPreview({ doc: d, url: URL.createObjectURL(blob) });
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setBusy('');
    }
  };

  const download = async (d) => {
    setBusy(d.id);
    try {
      await downloadAssetDoc(d);
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setBusy('');
    }
  };

  const remove = async () => {
    try {
      await deleteAssetDoc(deleteTarget.id);
      toast('Document deleted.');
    } catch (err) {
      toast(err.message, 'error');
    }
    setDeleteTarget(null);
  };

  return (
    <>
      <Modal
        open
        size="lg"
        title={`Documents · ${asset.assetTag}`}
        subtitle={[asset.category, [asset.brand, asset.model].filter(Boolean).join(' '), asset.assignedTo && `Assigned to ${asset.assignedTo}`].filter(Boolean).join(' · ')}
        onClose={onClose}
        footer={<button type="button" className="btn btn-secondary" onClick={onClose}>Close</button>}
      >
        <div className="flex flex-col gap-4">
          {canUpload && (
            <div
              onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
              onDragLeave={() => setDrag(false)}
              onDrop={(e) => { e.preventDefault(); setDrag(false); upload([...e.dataTransfer.files]); }}
              className={`flex flex-col gap-3 rounded-2xl border-2 border-dashed p-4 transition ${drag ? 'border-brand-500 bg-brand-50/60 dark:bg-brand-500/10' : 'border-slate-300 dark:border-slate-700'}`}
            >
              <div className="flex flex-wrap items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-brand-600 dark:bg-brand-500/10 dark:text-brand-300"><Icon name="paperclip" className="h-5 w-5" /></span>
                <div className="min-w-0 flex-1 text-sm">
                  <p className="font-medium text-slate-900 dark:text-white">{uploading ? `Uploading ${uploading}…` : 'Drop files here or choose them'}</p>
                  <p className="text-xs text-slate-500">PDF, photos, Word, Excel. Up to {MAX_DOC_MB} MB each.</p>
                </div>
                <button type="button" className="btn btn-primary btn-sm" disabled={!!uploading} onClick={() => input.current?.click()}><Icon name="plus" className="h-3.5 w-3.5" /> Choose files</button>
                <input ref={input} type="file" multiple accept={DOC_ACCEPT} className="hidden" onChange={(e) => upload([...e.target.files])} />
              </div>
              <input className="input" placeholder="Description (optional), e.g. Signed onboarding form" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} />
            </div>
          )}

          {list.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-500">No documents for this asset yet.</p>
          ) : (
            <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
              {list.map((d) => {
                const canDelete = isAdmin || (canUpload && d.uploadedBy === me.email.toLowerCase());
                return (
                  <li key={d.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                    <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-300"><Icon name={previewKind(d) === 'image' ? 'image' : 'file'} className="h-4 w-4" /></span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-slate-900 dark:text-white">{d.name}</p>
                      <p className="truncate text-xs text-slate-500">{[d.note, formatSize(d.size), `${d.uploadedByName || d.uploadedBy}, ${when(d.uploadedAt)}`].filter(Boolean).join(' · ')}</p>
                    </div>
                    {previewKind(d) && <button type="button" className="btn btn-secondary btn-sm" disabled={busy === d.id} onClick={() => open(d)}><Icon name="eye" className="h-3.5 w-3.5" /> View</button>}
                    <button type="button" className="btn btn-ghost btn-sm" disabled={busy === d.id} onClick={() => download(d)}><Icon name="download" className="h-3.5 w-3.5" /> Download</button>
                    {canDelete && <button type="button" className="btn btn-ghost btn-sm text-red-600" title="Delete" onClick={() => setDeleteTarget(d)}><Icon name="trash" className="h-3.5 w-3.5" /></button>}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </Modal>

      {preview && (
        <div className="fixed inset-0 z-[60] flex flex-col bg-slate-950/90 p-4 backdrop-blur-sm" onMouseDown={() => setPreview(null)}>
          <div className="mx-auto flex w-full max-w-5xl items-center gap-3 pb-3 text-white" onMouseDown={(e) => e.stopPropagation()}>
            <p className="min-w-0 flex-1 truncate font-medium">{preview.doc.name}</p>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => download(preview.doc)}><Icon name="download" className="h-3.5 w-3.5" /> Download</button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setPreview(null)}><Icon name="x" className="h-3.5 w-3.5" /> Close</button>
          </div>
          <div className="mx-auto flex min-h-0 w-full max-w-5xl flex-1 items-center justify-center" onMouseDown={(e) => e.stopPropagation()}>
            {previewKind(preview.doc) === 'image' && <img src={preview.url} alt={preview.doc.name} className="max-h-full max-w-full rounded-lg object-contain shadow-2xl" />}
            {previewKind(preview.doc) === 'pdf' && <iframe src={preview.url} title={preview.doc.name} className="h-full w-full rounded-lg bg-white" />}
            {previewKind(preview.doc) === 'text' && <pre className="h-full w-full overflow-auto rounded-lg bg-white p-4 text-sm text-slate-800">{preview.text}</pre>}
          </div>
        </div>
      )}

      <ConfirmDialog
        open={!!deleteTarget}
        title="Delete this document?"
        body={deleteTarget ? `“${deleteTarget.name}” will be removed from ${asset.assetTag} permanently.` : ''}
        confirmLabel="Delete"
        onConfirm={remove}
        onCancel={() => setDeleteTarget(null)}
      />
    </>
  );
}
