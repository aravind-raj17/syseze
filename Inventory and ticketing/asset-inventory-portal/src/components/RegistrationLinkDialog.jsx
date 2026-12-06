import { useEffect, useState } from 'react';
import { useAuth } from '../auth/AuthContext';
import { createRegistrationLink, deleteRegistrationLink, registrationUrl, setRegistrationLinkActive, subscribeRegistrationLinks } from '../lib/settings';
import Modal from './ui/Modal';
import Icon from './ui/Icon';
import { useToast } from './ui/Toast';
import { timeAgo } from './tickets/Conversation';

// Admin-only: invite links that let a company's employees create their own
// accounts. Anyone with an active link can register as a client user of
// that company, so disable or replace a link if it is shared too widely.
export default function RegistrationLinkDialog({ client, onClose }) {
  const { me } = useAuth();
  const toast = useToast();
  const [links, setLinks] = useState([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!client) return undefined;
    return subscribeRegistrationLinks(client.id, setLinks);
  }, [client]);

  const create = async () => {
    setBusy(true);
    try {
      await createRegistrationLink(client, me.email);
      toast('New registration link created.');
    } catch {
      toast('Could not create a link.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const copy = async (token) => {
    try {
      await navigator.clipboard.writeText(registrationUrl(token));
      toast('Link copied — paste it into an email or chat to the employees.');
    } catch {
      window.prompt('Copy this link:', registrationUrl(token));
    }
  };

  const active = links.filter((l) => l.active);

  return (
    <Modal
      open={!!client}
      size="lg"
      title={client ? `Registration link — ${client.name}` : ''}
      subtitle="Share this link with the company’s employees. They create their own username and password; only they know it."
      onClose={onClose}
      footer={<button type="button" className="btn btn-secondary" onClick={onClose}>Close</button>}
    >
      <div className="flex flex-col gap-4">
        {active.length === 0 && (
          <div className="flex flex-col items-start gap-3 rounded-xl bg-brand-50 p-4 dark:bg-brand-500/10">
            <p className="text-sm text-slate-700 dark:text-slate-200">No active link yet for this company.</p>
            <button type="button" className="btn btn-primary" disabled={busy} onClick={create}><Icon name="link" className="h-4 w-4" /> Create registration link</button>
          </div>
        )}

        {links.map((l) => (
          <div key={l.id} className={`rounded-xl border p-4 ${l.active ? 'border-slate-200 dark:border-slate-700' : 'border-dashed border-slate-200 opacity-60 dark:border-slate-700'}`}>
            <div className="flex gap-2">
              <input readOnly className="input font-mono text-xs" value={registrationUrl(l.id)} onFocus={(e) => e.target.select()} />
              <button type="button" className="btn btn-secondary" disabled={!l.active} onClick={() => copy(l.id)} title="Copy"><Icon name="copy" className="h-4 w-4" /></button>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span className={`chip ${l.active ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300' : 'bg-slate-100 text-slate-500 dark:bg-slate-800'}`}>{l.active ? 'Active' : 'Disabled'}</span>
              <span>Created {timeAgo(l.createdAt)} by {l.createdBy}</span>
              <span className="ml-auto flex gap-1">
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setRegistrationLinkActive(l.id, !l.active)}>{l.active ? 'Disable' : 'Enable'}</button>
                {!l.active && <button type="button" className="btn btn-ghost btn-sm text-red-600" onClick={() => deleteRegistrationLink(l.id)}>Delete</button>}
              </span>
            </div>
          </div>
        ))}

        {active.length > 0 && (
          <button type="button" className="btn btn-ghost self-start" disabled={busy} onClick={async () => {
            for (const l of active) await setRegistrationLinkActive(l.id, false);
            await create();
          }}>
            <Icon name="refresh" className="h-4 w-4" /> Replace with a new link (disables the current one)
          </button>
        )}

        <p className="flex items-start gap-2 text-xs text-slate-500">
          <Icon name="shield" className="mt-0.5 h-4 w-4 shrink-0" />
          Anyone with an active link can register for this company. New users can only ever see their own tickets, and you can deactivate any account under Users &amp; access.
        </p>
      </div>
    </Modal>
  );
}
