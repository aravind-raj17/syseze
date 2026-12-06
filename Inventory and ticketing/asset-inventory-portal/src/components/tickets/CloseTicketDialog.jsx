import { useState } from 'react';
import Modal from '../ui/Modal';
import { RESOLUTIONS, resolutionOf } from '../../ticketConstants';

// The single way a technician finishes a ticket: choose how it ended and
// write a short note for the requester. Replaces separate Resolve / Close.
export default function CloseTicketDialog({ open, ticket, onClose, onConfirm }) {
  const [resolution, setResolution] = useState(ticket?.approvalStatus === 'rejected' ? 'rejected' : 'completed');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const res = resolutionOf(resolution);
  const requester = ticket?.requesterName || ticket?.requester || 'the requester';

  const submit = async (e) => {
    e?.preventDefault();
    if (!resolution) return setError('Choose how this ticket ended.');
    if (note.trim().length < 3) return setError(`Add a short comment for ${requester}.`);
    setBusy(true);
    setError('');
    try {
      await onConfirm({ resolution, note });
      setNote('');
    } catch {
      setError('Could not close the ticket. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      size="sm"
      title="Close ticket"
      subtitle={ticket?.title}
      onClose={busy ? undefined : onClose}
      footer={
        <>
          <button type="button" className="btn btn-secondary" disabled={busy} onClick={onClose}>Cancel</button>
          <button type="button" className="btn btn-primary" disabled={busy} onClick={submit}>{busy ? 'Closing…' : 'Close ticket'}</button>
        </>
      }
    >
      <form onSubmit={submit} className="flex flex-col gap-4">
        <label className="flex flex-col gap-1.5">
          <span className="field-label">Resolution</span>
          <select className="input" value={resolution} onChange={(e) => { setResolution(e.target.value); setError(''); }} autoFocus>
            {RESOLUTIONS.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}
          </select>
          {res && <span className="text-xs text-slate-500 dark:text-slate-400">{res.hint}</span>}
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="field-label">Comment</span>
          <textarea
            rows={4}
            className="input"
            value={note}
            onChange={(e) => { setNote(e.target.value); setError(''); }}
            placeholder={res?.feedback ? 'What was done, e.g. Replaced the keyboard and tested it with the user.' : 'Why it is being closed, e.g. Same issue as ticket TKT-0042.'}
          />
        </label>
        <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:bg-slate-800/60 dark:text-slate-300">
          {requester} will be emailed this comment now.
          {res?.feedback ? ' A short feedback request follows one day later.' : ' No feedback request is sent for this resolution.'}
        </p>
        {error && <p className="text-sm text-red-600 dark:text-red-400" role="alert">{error}</p>}
      </form>
    </Modal>
  );
}
