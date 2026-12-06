import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useUsers } from '../hooks/useUsers';
import { useClients } from '../hooks/useClients';
import { approveAccount, createUserWithRole, declineAccount, deleteAccount, sendPasswordReset, setTemporaryPassword, setUserActive, updateUserAccess } from '../lib/users';
import { useAuth } from '../auth/AuthContext';
import { PERMISSIONS, roleDef, normalizeRole, roleHasCompany } from '../roleConstants';
import UserFormDialog, { RolePicker } from '../components/UserFormDialog';
import ConfirmDialog from '../components/ConfirmDialog';
import Modal from '../components/ui/Modal';
import Avatar from '../components/ui/Avatar';
import Icon from '../components/ui/Icon';
import EmptyState from '../components/ui/EmptyState';
import { useToast } from '../components/ui/Toast';
import { timeAgo } from '../components/tickets/Conversation';

const ROLE_CHIP = {
  admin: 'bg-violet-50 text-violet-700 ring-violet-600/20 dark:bg-violet-500/10 dark:text-violet-300',
  agent: 'bg-sky-50 text-sky-700 ring-sky-600/20 dark:bg-sky-500/10 dark:text-sky-300',
  helpdesk: 'bg-teal-50 text-teal-700 ring-teal-600/20 dark:bg-teal-500/10 dark:text-teal-300',
  client: 'bg-slate-100 text-slate-600 ring-slate-500/20 dark:bg-slate-700/50 dark:text-slate-300',
  manager: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20 dark:bg-emerald-500/10 dark:text-emerald-300',
  pending: 'bg-amber-50 text-amber-800 ring-amber-600/20 dark:bg-amber-500/10 dark:text-amber-300',
};

export default function UserManagement() {
  const { me, can, currentUser } = useAuth();
  const toast = useToast();
  const { users, loading } = useUsers();
  const { clients } = useClients();
  const canManage = can(PERMISSIONS.USERS_MANAGE);

  const [params] = useSearchParams();
  const [tab, setTab] = useState(params.get('tab') === 'pending' ? 'pending' : canManage ? 'staff' : 'client');
  const [companyFor, setCompanyFor] = useState({}); // pending uid -> chosen clientId
  const [decideBusy, setDecideBusy] = useState('');
  const [declineTarget, setDeclineTarget] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [search, setSearch] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [toggleTarget, setToggleTarget] = useState(null);
  const [editTarget, setEditTarget] = useState(null);
  const [resetTarget, setResetTarget] = useState(null);
  const [tempPw, setTempPw] = useState('');
  const [resetBusy, setResetBusy] = useState(false);

  const clientName = (id) => clients.find((c) => c.id === id)?.name || '—';

  const groups = useMemo(() => {
    const g = { staff: [], client: [], pending: [], inactive: [] };
    users.forEach((u) => {
      const r = normalizeRole(u.role);
      if (u.active === false) g.inactive.push(u);
      else if (r === 'pending') g.pending.push(u);
      else if (roleHasCompany(r)) g.client.push(u);
      else g.staff.push(u);
    });
    return g;
  }, [users]);

  const tabs = canManage
    ? [['staff', 'Staff'], ['client', 'Client users'], ['pending', 'Waiting for approval'], ['inactive', 'Deactivated']]
    : [['pending', 'Waiting for approval'], ['client', 'Client users']];

  const rows = (groups[tab] || []).filter((u) => {
    const q = search.trim().toLowerCase();
    return !q || [u.name, u.email, clientName(u.clientId)].join(' ').toLowerCase().includes(q);
  });

  // Technicians/helpdesk may reset client passwords only; admins anyone but
  // themselves (use My account for that).
  const canResetFor = (u) => u.id !== currentUser.uid && (canManage || normalizeRole(u.role) === 'client' || (normalizeRole(u.role) === 'manager' && can(PERMISSIONS.INVENTORY)));

  const activeClients = clients.filter((c) => c.active !== false);
  const chosenCompany = (u) => companyFor[u.id] ?? (activeClients.some((c) => c.id === u.suggestedClientId) ? u.suggestedClientId : '');

  const approve = async (u) => {
    const clientId = chosenCompany(u);
    if (!clientId) return toast(`Choose the company for ${u.name || u.email} first.`, 'error');
    setDecideBusy(u.id);
    try {
      await approveAccount(u.id, clientId);
      toast(`Approved ${u.email}. They have been emailed that they can sign in.`);
    } catch (err) {
      toast(err.message || 'Could not approve the account.', 'error');
    } finally {
      setDecideBusy('');
    }
  };

  const decline = async () => {
    const u = declineTarget;
    setDeclineTarget(null);
    setDecideBusy(u.id);
    try {
      await declineAccount(u.id);
      toast(`Declined ${u.email}. They cannot sign in.`);
    } catch (err) {
      toast(err.message || 'Could not decline the account.', 'error');
    } finally {
      setDecideBusy('');
    }
  };

  const doDelete = async () => {
    const u = deleteTarget;
    setDeleteTarget(null);
    setDecideBusy(u.id);
    try {
      await deleteAccount(u.id);
      toast(`Deleted ${u.email}. This email can now register again.`);
    } catch (err) {
      toast(err.message || 'Could not delete the account.', 'error');
    } finally {
      setDecideBusy('');
    }
  };

  const handleCreate = async (values) => {
    setSaving(true);
    try {
      await createUserWithRole(values, me.email);
      toast(`Created ${values.email}. Share the temporary password with them privately.`);
      setFormOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const handleToggleConfirm = async () => {
    const t = toggleTarget;
    setToggleTarget(null);
    const activating = t.active === false;
    const res = await setUserActive(t.id, activating, me.email);
    toast(`${activating ? 'Reactivated' : 'Deactivated'} ${t.email}.${res.authUpdated ? '' : ' (Login lock applied in the portal; server-side lock unavailable.)'}`);
  };

  const handleSaveAccess = async () => {
    if (roleHasCompany(editTarget.role) && !editTarget.clientId) return toast('Choose the company for this user.', 'error');
    await updateUserAccess(editTarget.id, { role: editTarget.role, clientId: editTarget.clientId, name: editTarget.name, isSponsor: editTarget.isSponsor }, me.email);
    toast(`Updated access for ${editTarget.email}.`);
    setEditTarget(null);
  };

  const emailReset = async () => {
    setResetBusy(true);
    try {
      await sendPasswordReset(resetTarget.email);
      toast(`Password reset link emailed to ${resetTarget.email}.`);
      setResetTarget(null);
    } catch {
      toast('Could not send the reset email.', 'error');
    } finally {
      setResetBusy(false);
    }
  };

  const tempReset = async () => {
    setResetBusy(true);
    try {
      const pw = await setTemporaryPassword(resetTarget.id);
      setTempPw(pw);
    } catch (err) {
      toast(`Temporary password unavailable: ${err.message} Use “Email reset link” instead.`, 'error');
    } finally {
      setResetBusy(false);
    }
  };

  return (
    <div className="page">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="page-title">Users &amp; access</h1>
          <p className="page-subtitle">{canManage ? 'Create staff logins, approve sign-ups and control what everyone can do.' : 'Approve new accounts, and help client users who are locked out by resetting their password.'}</p>
        </div>
        {canManage && (
          <button type="button" onClick={() => setFormOpen(true)} className="btn btn-primary"><Icon name="plus" className="h-4 w-4" /> Create user</button>
        )}
      </div>

      {groups.pending.length > 0 && tab !== 'pending' && (
        <button type="button" onClick={() => setTab('pending')} className="flex items-center gap-3 rounded-xl bg-amber-50 px-4 py-3 text-left text-sm text-amber-900 ring-1 ring-amber-200 dark:bg-amber-500/10 dark:text-amber-200 dark:ring-amber-500/20">
          <Icon name="alert" className="h-5 w-5" />
          {groups.pending.length} new account{groups.pending.length === 1 ? ' is' : 's are'} waiting for approval. Review {groups.pending.length === 1 ? 'it' : 'them'}.
        </button>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex gap-1">
          {tabs.map(([k, l]) => (
            <button key={k} type="button" onClick={() => setTab(k)} className={`rounded-xl px-3.5 py-2 text-sm font-medium transition ${tab === k ? 'bg-ink-900 text-white dark:bg-white dark:text-ink-900' : 'bg-white text-slate-600 ring-1 ring-slate-200 dark:bg-slate-900 dark:text-slate-300 dark:ring-slate-800'}`}>
              {l} <span className="opacity-60">({groups[k].length})</span>
            </button>
          ))}
        </div>
        <div className="relative ml-auto w-full sm:w-72">
          <Icon name="search" className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input type="search" className="input pl-9" placeholder="Search name, email, company…" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
      </div>

      {loading ? (
        <div className="card h-48 animate-pulse" />
      ) : rows.length === 0 ? (
        <EmptyState icon="users" title="No users here" body={tab === 'client' ? 'Share a company registration link (Companies page) so employees can sign up themselves.' : undefined} />
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="table-head">
              <tr>
                <th className="px-4 py-3">User</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Company</th>
                <th className="px-4 py-3">{tab === 'pending' ? 'Registered' : 'Last sign-in'}</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody>
              {rows.map((u) => {
                const r = normalizeRole(u.role);
                const isSelf = u.id === currentUser.uid;
                return (
                  <tr key={u.id} className="table-row">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <Avatar name={u.name || u.email} size="sm" />
                        <div className="min-w-0">
                          <p className="truncate font-medium text-slate-900 dark:text-white">{u.name}{isSelf && <span className="ml-1 text-xs text-slate-400">(you)</span>}</p>
                          <p className="truncate text-xs text-slate-500">{u.email}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <span className={`chip ring-1 ring-inset ${ROLE_CHIP[r]}`}>{roleDef(r).short}</span>
                      {u.mustChangePassword && <span className="ml-1 chip bg-slate-100 text-[10px] text-slate-500 dark:bg-slate-800">temp password</span>}
                      {roleHasCompany(r) && u.isSponsor && <span className="ml-1 chip bg-amber-50 text-[10px] text-amber-700 ring-1 ring-inset ring-amber-600/20 dark:bg-amber-500/10 dark:text-amber-300">Sponsor</span>}
                    </td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                      {roleHasCompany(r) ? clientName(u.clientId) : r === 'pending' && u.active !== false ? (
                        <div className="flex flex-col gap-1">
                          <select className="input py-1.5 text-sm" value={chosenCompany(u)} onChange={(e) => setCompanyFor((m) => ({ ...m, [u.id]: e.target.value }))} aria-label={`Company for ${u.email}`}>
                            <option value="">Choose company…</option>
                            {activeClients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                          </select>
                          {u.requestedCompany && <span className="text-xs text-slate-500" title="What they typed when signing up">They typed: “{u.requestedCompany}”</span>}
                        </div>
                      ) : '—'}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500">{tab === 'pending' ? (u.createdAt ? timeAgo(u.createdAt) : '—') : u.lastLoginAt ? timeAgo(u.lastLoginAt) : 'Never'}</td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-1.5">
                        {r === 'pending' && u.active !== false && !isSelf && (
                          <>
                            <button type="button" disabled={decideBusy === u.id} onClick={() => approve(u)} className="btn btn-success btn-sm"><Icon name="check" className="h-3.5 w-3.5" /> Approve</button>
                            <button type="button" disabled={decideBusy === u.id} onClick={() => setDeclineTarget(u)} className="btn btn-ghost btn-sm text-red-600">Decline</button>
                          </>
                        )}
                        {r !== 'pending' && canResetFor(u) && u.active !== false && (
                          <button type="button" onClick={() => { setTempPw(''); setResetTarget(u); }} className="btn btn-secondary btn-sm"><Icon name="key" className="h-3.5 w-3.5" /> Reset password</button>
                        )}
                        {canManage && !isSelf && (r !== 'pending' || u.active === false) && (
                          <>
                            <button type="button" onClick={() => setEditTarget({ ...u, role: r === 'pending' ? 'client' : r, clientId: u.clientId || '' })} className="btn btn-secondary btn-sm">
                              {r === 'pending' ? 'Approve' : 'Edit access'}
                            </button>
                            <button type="button" onClick={() => setToggleTarget(u)} className={`btn btn-sm ${u.active === false ? 'btn-secondary' : 'btn-ghost text-red-600'}`}>
                              {u.active === false ? 'Reactivate' : 'Deactivate'}
                            </button>
                            {u.active === false && (
                              <button type="button" disabled={decideBusy === u.id} onClick={() => setDeleteTarget(u)} className="btn btn-ghost btn-sm text-red-600">
                                <Icon name="trash" className="h-3.5 w-3.5" /> Delete
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <UserFormDialog open={formOpen} saving={saving} clients={clients.filter((c) => c.active !== false)} onSave={handleCreate} onClose={() => setFormOpen(false)} />

      <Modal
        open={!!editTarget}
        size="lg"
        title={editTarget ? `Access for ${editTarget.name || editTarget.email}` : ''}
        subtitle="Changes apply immediately."
        onClose={() => setEditTarget(null)}
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setEditTarget(null)}>Cancel</button>
            <button type="button" className="btn btn-primary" onClick={handleSaveAccess}>Save access</button>
          </>
        }
      >
        {editTarget && (
          <div className="flex flex-col gap-4">
            <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">
              Display name
              <input className="input" value={editTarget.name || ''} onChange={(e) => setEditTarget((t) => ({ ...t, name: e.target.value }))} />
            </label>
            <RolePicker value={editTarget.role} onChange={(role) => setEditTarget((t) => ({ ...t, role }))} />
            {roleHasCompany(editTarget.role) && (
              <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">
                Company
                <select className="input" value={editTarget.clientId} onChange={(e) => setEditTarget((t) => ({ ...t, clientId: e.target.value }))}>
                  <option value="">Select company…</option>
                  {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </label>
            )}
            {roleHasCompany(editTarget.role) && (
            <label className="flex items-start gap-3 rounded-xl border border-slate-200 p-3 text-sm dark:border-slate-700">
              <input type="checkbox" className="mt-0.5 h-4 w-4 accent-brand-600" checked={!!editTarget.isSponsor} onChange={(e) => setEditTarget((t) => ({ ...t, isSponsor: e.target.checked }))} />
              <span>
                <span className="block font-medium text-slate-900 dark:text-white">Business sponsor</span>
                <span className="block text-xs text-slate-500">Can approve requests for their company (purchases, software, onboarding). Suggested first when a technician asks for approval.</span>
              </span>
            </label>
            )}
          </div>
        )}
      </Modal>

      <Modal
        open={!!resetTarget}
        title={resetTarget ? `Reset password — ${resetTarget.name || resetTarget.email}` : ''}
        onClose={() => { setResetTarget(null); setTempPw(''); }}
        footer={<button type="button" className="btn btn-secondary" onClick={() => { setResetTarget(null); setTempPw(''); }}>{tempPw ? 'Done' : 'Cancel'}</button>}
      >
        {resetTarget && !tempPw && (
          <div className="flex flex-col gap-3">
            <button type="button" disabled={resetBusy} onClick={emailReset} className="card flex items-start gap-3 p-4 text-left transition hover:shadow-md">
              <Icon name="mail" className="mt-0.5 h-5 w-5 text-brand-600" />
              <span>
                <span className="block font-semibold text-slate-900 dark:text-white">Email a reset link</span>
                <span className="block text-sm text-slate-500">Recommended. They receive a secure link at {resetTarget.email} and choose a new password themselves.</span>
              </span>
            </button>
            <button type="button" disabled={resetBusy} onClick={tempReset} className="card flex items-start gap-3 p-4 text-left transition hover:shadow-md">
              <Icon name="key" className="mt-0.5 h-5 w-5 text-fuchsia-600" />
              <span>
                <span className="block font-semibold text-slate-900 dark:text-white">{resetBusy ? 'Working…' : 'Set a temporary password'}</span>
                <span className="block text-sm text-slate-500">For when they can’t get to their email. You share it by phone/chat; they must change it at their next sign-in.</span>
              </span>
            </button>
          </div>
        )}
        {tempPw && (
          <div className="flex flex-col gap-3">
            <p className="text-sm text-slate-600 dark:text-slate-300">Temporary password for <strong>{resetTarget?.email}</strong>. It is shown only once:</p>
            <div className="flex gap-2">
              <input readOnly className="input font-mono text-base tracking-wider" value={tempPw} onFocus={(e) => e.target.select()} />
              <button type="button" className="btn btn-secondary" onClick={() => navigator.clipboard.writeText(tempPw).then(() => toast('Copied.'))}><Icon name="copy" className="h-4 w-4" /></button>
            </div>
            <p className="text-xs text-slate-500">Share it privately. Their old sessions have been signed out, and they will be asked to choose a new password straight away.</p>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={!!deleteTarget}
        title={deleteTarget ? `Delete ${deleteTarget.name || deleteTarget.email} permanently?` : ''}
        body={deleteTarget ? `The login and profile for ${deleteTarget.email} are removed for good, and the same email can register again. Tickets they raised stay, with their name. This cannot be undone.` : ''}
        confirmLabel="Delete permanently"
        onConfirm={doDelete}
        onCancel={() => setDeleteTarget(null)}
      />

      <ConfirmDialog
        open={!!declineTarget}
        title={declineTarget ? `Decline ${declineTarget.name || declineTarget.email}?` : ''}
        body="Their account will be blocked and they will not be able to sign in. An admin can reactivate it later from Deactivated."
        confirmLabel="Decline"
        onConfirm={decline}
        onCancel={() => setDeclineTarget(null)}
      />

      <ConfirmDialog
        open={!!toggleTarget}
        title={toggleTarget ? `${toggleTarget.active !== false ? 'Deactivate' : 'Reactivate'} ${toggleTarget.name || toggleTarget.email}?` : ''}
        body={toggleTarget?.active !== false ? 'They will be signed out immediately and cannot sign in until reactivated.' : 'They will be able to sign in again.'}
        confirmLabel={toggleTarget?.active !== false ? 'Deactivate' : 'Reactivate'}
        onConfirm={handleToggleConfirm}
        onCancel={() => setToggleTarget(null)}
      />
    </div>
  );
}
