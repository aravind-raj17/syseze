import { useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { useClients } from '../hooks/useClients';
import { PERMISSIONS } from '../roleConstants';
import {
  MANAGER_VIEW_MINUTES,
  TECH_ACCESS_HOURS,
  VAULT_CATEGORIES,
  deleteVaultEntry,
  expiresAtMs,
  requestCompanyAccess,
  requestEntryAccess,
  requestState,
  revealVaultSecret,
  saveVaultEntry,
  subscribeVaultEntries,
  subscribeVaultRequests,
  toMs,
} from '../lib/vault';
import CompanyHeader from '../components/CompanyHeader';
import ConfirmDialog from '../components/ConfirmDialog';
import Modal from '../components/ui/Modal';
import Icon from '../components/ui/Icon';
import EmptyState from '../components/ui/EmptyState';
import { useToast } from '../components/ui/Toast';
import { generatePassword } from '../components/UserFormDialog';

const fmt = (msVal) => new Date(msVal).toLocaleString(undefined, { weekday: 'short', hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'short' });

function countdown(msLeft) {
  const t = Math.max(0, Math.floor(msLeft / 1000));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
}

function useNow(every = 1000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), every);
    return () => clearInterval(t);
  }, [every]);
  return now;
}

export default function ClientPasswords() {
  const { clientId } = useParams();
  const { me, isAdmin, isManager, can } = useAuth();
  const toast = useToast();
  const { clients } = useClients();
  const client = clients.find((c) => c.id === clientId);
  const isTech = can(PERMISSIONS.VAULT) && !isAdmin;
  const now = useNow(1000);

  const [entries, setEntries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [requests, setRequests] = useState([]);
  const [revealed, setRevealed] = useState({}); // entryId -> { password, notes, hideAt }
  const [busy, setBusy] = useState('');
  const [form, setForm] = useState(null); // entry being added/edited
  const [askFor, setAskFor] = useState(null); // { entry } or { company: true }
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [search, setSearch] = useState('');

  useEffect(() => {
    setLoading(true);
    return subscribeVaultEntries(clientId, (d) => {
      setEntries(d.sort((a, b) => (a.title || '').localeCompare(b.title || '')));
      setLoading(false);
    }, () => setLoading(false));
  }, [clientId]);

  useEffect(() => {
    if (isAdmin) return undefined;
    return subscribeVaultRequests((d) => setRequests(d), { requesterUid: me.id }, () => {});
  }, [isAdmin, me.id]);

  // Revealed values disappear on their own: managers after 10 minutes,
  // staff after 2 minutes on screen (they can reveal again).
  useEffect(() => {
    setRevealed((r) => {
      const keep = Object.fromEntries(Object.entries(r).filter(([, v]) => v.hideAt > now));
      return Object.keys(keep).length === Object.keys(r).length ? r : keep;
    });
  }, [now]);

  const mine = requests.filter((r) => r.requesterUid === me.id);
  const companyGrant = mine.find((r) => r.requesterRole === 'agent' && r.clientId === clientId && ['pending', 'active'].includes(requestState(r, now)));
  const grantState = companyGrant ? requestState(companyGrant, now) : 'none';
  const staffCanReveal = isAdmin || (isTech && grantState === 'active');
  const entryRequest = (id) => mine.find((r) => r.entryId === id);

  const list = useMemo(() => {
    const q = search.trim().toLowerCase();
    return q ? entries.filter((e) => [e.title, e.username, e.url, e.category].join(' ').toLowerCase().includes(q)) : entries;
  }, [entries, search]);

  const reveal = async (entry) => {
    setBusy(entry.id);
    try {
      const res = await revealVaultSecret(entry.id);
      const hideAt = res.hideAt ? new Date(res.hideAt).getTime() : Date.now() + 2 * 60 * 1000;
      setRevealed((r) => ({ ...r, [entry.id]: { password: res.password, notes: res.notes, hideAt } }));
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setBusy('');
    }
  };

  const hide = (id) => setRevealed((r) => {
    const n = { ...r };
    delete n[id];
    return n;
  });

  const copy = async (text) => {
    try {
      await navigator.clipboard.writeText(text);
      toast('Copied. Paste it where you need it.');
    } catch {
      toast('Could not copy. Select the text instead.', 'error');
    }
  };

  const doDelete = async () => {
    try {
      await deleteVaultEntry(deleteTarget.id);
      toast('Password deleted.');
    } catch (err) {
      toast(err.message, 'error');
    }
    setDeleteTarget(null);
  };

  return (
    <div className="page">
      <CompanyHeader client={client} clientId={clientId} active="passwords" />

      {/* Access banner */}
      <section className="card flex flex-col gap-3 p-5 sm:flex-row sm:items-center">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-brand-50 text-brand-600 dark:bg-brand-500/10 dark:text-brand-300">
          <Icon name="lock" className="h-5 w-5" />
        </span>
        <div className="flex-1 text-sm">
          {isAdmin && <><p className="font-semibold text-slate-900 dark:text-white">You can view every password</p><p className="text-slate-500">Administrators don’t need approval. Every view is logged.</p></>}
          {isTech && grantState === 'active' && <><p className="font-semibold text-emerald-700 dark:text-emerald-300">You have access to {client?.name || 'this company'}’s passwords</p><p className="text-slate-500">Until {fmt(expiresAtMs(companyGrant))}. Approved by {companyGrant.decidedByName || companyGrant.decidedBy}. Every view is logged.</p></>}
          {isTech && grantState === 'pending' && <><p className="font-semibold text-amber-700 dark:text-amber-300">Your request is waiting for approval</p><p className="text-slate-500">An administrator or another technician has to approve it. You’ll get an email.</p></>}
          {isTech && grantState === 'none' && <><p className="font-semibold text-slate-900 dark:text-white">Passwords are locked</p><p className="text-slate-500">Ask for access to see this company’s passwords for {TECH_ACCESS_HOURS} hours. An administrator or another technician approves it.</p></>}
          {isManager && <><p className="font-semibold text-slate-900 dark:text-white">Passwords are protected</p><p className="text-slate-500">To see a password, ask for it. Once SysEze approves, you can view it <strong>once</strong>, and it hides again after {MANAGER_VIEW_MINUTES} minutes.</p></>}
        </div>
        {isTech && grantState === 'none' && (
          <button type="button" className="btn btn-primary" onClick={() => setAskFor({ company: true })}><Icon name="key" className="h-4 w-4" /> Ask for access</button>
        )}
        {(isAdmin || isTech) && (
          <button type="button" className="btn btn-secondary" onClick={() => setForm({ clientId, category: VAULT_CATEGORIES[0] })}><Icon name="plus" className="h-4 w-4" /> Add password</button>
        )}
      </section>

      <div className="flex flex-wrap items-center gap-3">
        <input type="search" className="input max-w-sm" placeholder="Search name, username, website…" value={search} onChange={(e) => setSearch(e.target.value)} />
        <span className="text-sm text-slate-500">{entries.length} stored</span>
      </div>

      {loading ? (
        <div className="card h-40 animate-pulse" />
      ) : list.length === 0 ? (
        <EmptyState icon="lock" title={entries.length ? 'Nothing matches your search' : 'No passwords stored yet'} body={!entries.length && !isManager ? 'Add the Wi-Fi, router, Microsoft 365 admin and other passwords for this company. They are encrypted on the server.' : undefined} />
      ) : (
        <div className="card overflow-hidden">
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {list.map((e) => {
              const shown = revealed[e.id];
              const req = isManager ? entryRequest(e.id) : null;
              const rState = req ? requestState(req, now) : 'none';
              return (
                <li key={e.id} className="flex flex-col gap-3 px-5 py-4">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-300"><Icon name="key" className="h-4 w-4" /></span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium text-slate-900 dark:text-white">{e.title}</p>
                      <p className="truncate text-xs text-slate-500">
                        {[e.category, e.username && `User: ${e.username}`, e.url].filter(Boolean).join(' · ') || '—'}
                      </p>
                    </div>
                    {!isManager && <span className="hidden text-xs text-slate-400 md:inline">Changed {e.passwordChangedAt ? fmt(toMs(e.passwordChangedAt)) : '—'}</span>}

                    {/* Staff actions */}
                    {!isManager && !shown && staffCanReveal && (
                      <button type="button" className="btn btn-secondary btn-sm" disabled={busy === e.id} onClick={() => reveal(e)}><Icon name="eye" className="h-3.5 w-3.5" /> {busy === e.id ? 'Opening…' : 'Show'}</button>
                    )}
                    {!isManager && !staffCanReveal && <span className="chip bg-slate-100 text-slate-500 dark:bg-slate-800"><Icon name="lock" className="h-3 w-3" /> Locked</span>}
                    {!isManager && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setForm(e)}><Icon name="edit" className="h-3.5 w-3.5" /> Edit</button>}
                    {isAdmin && <button type="button" className="btn btn-ghost btn-sm text-red-600" onClick={() => setDeleteTarget(e)}><Icon name="trash" className="h-3.5 w-3.5" /></button>}

                    {/* Manager actions */}
                    {isManager && !shown && (rState === 'none' || rState === 'used' || rState === 'expired' || rState === 'rejected') && (
                      <div className="flex items-center gap-2">
                        {rState === 'used' && <span className="text-xs text-slate-400">Viewed</span>}
                        {rState === 'expired' && <span className="text-xs text-slate-400">Approval expired</span>}
                        {rState === 'rejected' && <span className="text-xs text-red-500">Not approved</span>}
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setAskFor({ entry: e })}><Icon name="key" className="h-3.5 w-3.5" /> {rState === 'none' ? 'Ask to view' : 'Ask again'}</button>
                      </div>
                    )}
                    {isManager && !shown && rState === 'pending' && <span className="chip bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300">Waiting for approval</span>}
                    {isManager && !shown && rState === 'active' && (
                      <button type="button" className="btn btn-primary btn-sm" disabled={busy === e.id} onClick={() => reveal(e)}><Icon name="eye" className="h-3.5 w-3.5" /> {busy === e.id ? 'Opening…' : 'View once'}</button>
                    )}
                  </div>

                  {shown && (
                    <div className="flex flex-col gap-2 rounded-xl border border-brand-200 bg-brand-50/60 p-3 dark:border-brand-500/30 dark:bg-brand-500/10">
                      <div className="flex flex-wrap items-center gap-2">
                        <code className="min-w-0 flex-1 rounded-lg bg-white px-3 py-2 font-mono text-sm break-all text-slate-900 select-all dark:bg-slate-950 dark:text-white">{shown.password}</code>
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => copy(shown.password)}><Icon name="copy" className="h-3.5 w-3.5" /> Copy</button>
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => hide(e.id)}><Icon name="eyeOff" className="h-3.5 w-3.5" /> Hide</button>
                      </div>
                      {shown.notes && <p className="text-sm whitespace-pre-wrap text-slate-700 dark:text-slate-200">{shown.notes}</p>}
                      <p className="text-xs text-slate-500">
                        Hides in {countdown(shown.hideAt - now)}{isManager ? '. You can’t open it again without a new request.' : '.'}
                      </p>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <EntryForm entry={form} client={client} onClose={() => setForm(null)} toast={toast} />
      <AskDialog target={askFor} client={client} onClose={() => setAskFor(null)} toast={toast} clientId={clientId} />
      <ConfirmDialog
        open={!!deleteTarget}
        title="Delete this password?"
        body={deleteTarget ? `“${deleteTarget.title}” will be removed permanently from the vault. This can’t be undone.` : ''}
        confirmLabel="Delete"
        onConfirm={doDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}

function EntryForm({ entry, client, onClose, toast }) {
  const editing = !!entry?.id;
  const [v, setV] = useState({});
  const [showPw, setShowPw] = useState(false);
  const [clearNotes, setClearNotes] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (entry) {
      setV({ title: entry.title || '', category: entry.category || VAULT_CATEGORIES[0], username: entry.username || '', url: entry.url || '', password: '', notes: '' });
      setShowPw(false);
      setClearNotes(false);
    }
  }, [entry]);

  if (!entry) return null;
  const set = (k) => (e) => setV((x) => ({ ...x, [k]: e.target.value }));

  const save = async () => {
    if (!v.title.trim()) return toast('Give it a name, for example “Office Wi-Fi”.', 'error');
    if (!editing && !v.password) return toast('Enter the password.', 'error');
    const body = { title: v.title, category: v.category, username: v.username, url: v.url, password: v.password };
    if (editing) body.id = entry.id;
    else body.clientId = entry.clientId;
    if (v.notes.trim() || !editing) body.notes = v.notes;
    else if (clearNotes) body.notes = '';
    setSaving(true);
    try {
      await saveVaultEntry(body);
      toast(editing ? 'Saved.' : 'Password stored securely.');
      onClose();
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open
      size="lg"
      title={editing ? `Edit “${entry.title}”` : 'Add password'}
      subtitle={client ? `${client.name}. Encrypted on the server; only admins and approved people can see it.` : undefined}
      onClose={onClose}
      footer={<><button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button><button type="button" className="btn btn-primary" disabled={saving} onClick={save}>{saving ? 'Saving…' : 'Save'}</button></>}
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Name *"><input className="input" value={v.title || ''} onChange={set('title')} placeholder="Office Wi-Fi" /></Field>
        <Field label="Type">
          <select className="input" value={v.category || ''} onChange={set('category')}>
            {VAULT_CATEGORIES.map((c) => <option key={c}>{c}</option>)}
          </select>
        </Field>
        <Field label="Username / login"><input className="input" value={v.username || ''} onChange={set('username')} autoComplete="off" /></Field>
        <Field label="Website or address"><input className="input" value={v.url || ''} onChange={set('url')} placeholder="https://192.168.1.1" /></Field>
        <div className="sm:col-span-2">
          <Field label={editing ? 'New password (leave empty to keep the current one)' : 'Password *'}>
            <div className="flex gap-2">
              <input className="input font-mono" type={showPw ? 'text' : 'password'} value={v.password || ''} onChange={set('password')} autoComplete="new-password" />
              <button type="button" className="btn btn-secondary" title={showPw ? 'Hide' : 'Show'} onClick={() => setShowPw((s) => !s)}><Icon name={showPw ? 'eyeOff' : 'eye'} className="h-4 w-4" /></button>
              <button type="button" className="btn btn-secondary" title="Generate a strong password" onClick={() => { setV((x) => ({ ...x, password: generatePassword() + '!' })); setShowPw(true); }}><Icon name="refresh" className="h-4 w-4" /></button>
            </div>
          </Field>
        </div>
        <div className="sm:col-span-2">
          <Field label={editing ? 'Notes (encrypted; leave empty to keep the current notes)' : 'Notes (encrypted)'}>
            <textarea className="input min-h-[90px]" value={v.notes || ''} onChange={set('notes')} placeholder="Recovery codes, PIN, where it is used…" />
          </Field>
          {editing && entry.hasNotes && !v.notes && (
            <label className="mt-2 flex items-center gap-2 text-xs text-slate-500"><input type="checkbox" className="accent-brand-600" checked={clearNotes} onChange={(e) => setClearNotes(e.target.checked)} /> Remove the current notes</label>
          )}
        </div>
      </div>
    </Modal>
  );
}

function AskDialog({ target, client, clientId, onClose, toast }) {
  const [reason, setReason] = useState('');
  const [sending, setSending] = useState(false);
  useEffect(() => setReason(''), [target]);
  if (!target) return null;
  const forEntry = !!target.entry;

  const send = async () => {
    if (!reason.trim()) return toast('Say why you need it.', 'error');
    setSending(true);
    try {
      if (forEntry) await requestEntryAccess(target.entry.id, reason);
      else await requestCompanyAccess(clientId, reason);
      toast('Request sent. You’ll get an email when it is decided.');
      onClose();
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setSending(false);
    }
  };

  return (
    <Modal
      open
      title={forEntry ? `Ask to view “${target.entry.title}”` : `Ask for ${client?.name || 'company'} passwords`}
      subtitle={forEntry ? `Once approved you can view it once; it hides after ${MANAGER_VIEW_MINUTES} minutes.` : `Once approved you can see this company’s passwords for ${TECH_ACCESS_HOURS} hours.`}
      onClose={onClose}
      footer={<><button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button><button type="button" className="btn btn-primary" disabled={sending} onClick={send}>{sending ? 'Sending…' : 'Send request'}</button></>}
    >
      <Field label="Why do you need it? *">
        <textarea className="input min-h-[100px]" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} placeholder={forEntry ? 'e.g. Setting up the new office printer' : 'e.g. Replacing the firewall, ticket CMART-004'} />
      </Field>
    </Modal>
  );
}

function Field({ label, children }) {
  return (
    <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">
      {label}
      {children}
    </label>
  );
}
