import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { openInventory } from '../lib/sites';
import { useClients } from '../hooks/useClients';
import { useUsers } from '../hooks/useUsers';
import { useTickets } from '../hooks/useTickets';
import { createClient, updateClient, setClientActive } from '../lib/firestore';
import { EMPTY_CLIENT_FORM } from '../constants';
import { useAuth } from '../auth/AuthContext';
import { PERMISSIONS } from '../roleConstants';
import { isOpenStatus } from '../ticketConstants';
import ClientFormDialog from '../components/ClientFormDialog';
import RegistrationLinkDialog from '../components/RegistrationLinkDialog';
import ConfirmDialog from '../components/ConfirmDialog';
import Icon from '../components/ui/Icon';
import EmptyState from '../components/ui/EmptyState';
import { useToast } from '../components/ui/Toast';

export default function ClientList() {
  const navigate = useNavigate();
  const toast = useToast();
  const { can } = useAuth();
  const canManage = can(PERMISSIONS.CLIENTS_MANAGE);
  const { clients, loading } = useClients();
  const { users } = useUsers();
  const { tickets } = useTickets();
  const [formOpen, setFormOpen] = useState(false);
  const [editingClient, setEditingClient] = useState(null);
  const [toggleTarget, setToggleTarget] = useState(null);
  const [linkClient, setLinkClient] = useState(null);
  const [saving, setSaving] = useState(false);

  const stats = useMemo(() => {
    const s = {};
    clients.forEach((c) => { s[c.id] = { users: 0, open: 0 }; });
    users.forEach((u) => { if (['client', 'manager'].includes(u.role) && s[u.clientId] && u.active !== false) s[u.clientId].users++; });
    tickets.forEach((t) => { if (s[t.clientId] && isOpenStatus(t.status)) s[t.clientId].open++; });
    return s;
  }, [clients, users, tickets]);

  const openNew = () => { setEditingClient(null); setFormOpen(true); };
  const openEdit = (client) => { setEditingClient(client); setFormOpen(true); };

  const handleSave = async (values) => {
    setSaving(true);
    try {
      if (editingClient) await updateClient(editingClient.id, values);
      else await createClient(values);
      toast(editingClient ? 'Company updated.' : 'Company added. Create a registration link so its employees can sign up.');
      setFormOpen(false);
    } catch {
      toast('Could not save the company.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleConfirm = async () => {
    await setClientActive(toggleTarget.id, !toggleTarget.active);
    setToggleTarget(null);
  };

  return (
    <div className="page">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="page-title">Companies</h1>
          <p className="page-subtitle">{canManage ? 'The organisations you support — their people, devices and ticket routing.' : 'View-only — ask an admin to add or edit companies.'}</p>
        </div>
        {canManage && <button type="button" onClick={openNew} className="btn btn-primary"><Icon name="plus" className="h-4 w-4" /> Add company</button>}
      </div>

      {loading ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{[0, 1, 2].map((i) => <div key={i} className="card h-52 animate-pulse" />)}</div>
      ) : clients.length === 0 ? (
        <EmptyState icon="building" title="No companies yet" body="Add your first company to start tracking its assets and tickets." />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {clients.map((c) => (
            <div key={c.id} className={`card flex flex-col gap-4 p-5 ${c.active ? '' : 'opacity-70'}`}>
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-linear-to-br from-brand-500 to-accent-500 text-sm font-bold text-white shadow-sm">
                    {(c.code || c.name || '?').slice(0, 3).toUpperCase()}
                  </span>
                  <div className="min-w-0">
                    <button type="button" onClick={() => openInventory(navigate, `/clients/${c.id}`)} className="block truncate text-left font-semibold text-slate-900 hover:text-brand-600 dark:text-white">{c.name}</button>
                    <p className="truncate text-xs text-slate-500">{c.contactPerson || 'No contact'}{c.contactEmail ? ` · ${c.contactEmail}` : ''}</p>
                  </div>
                </div>
                <span className={`chip ${c.active ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300' : 'bg-slate-100 text-slate-500 dark:bg-slate-800'}`}>{c.active ? 'Active' : 'Inactive'}</span>
              </div>

              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-xl bg-slate-50 py-2 dark:bg-slate-800/60"><p className="text-lg font-semibold text-slate-900 dark:text-white">{stats[c.id]?.open ?? 0}</p><p className="text-[11px] text-slate-500">Open tickets</p></div>
                <div className="rounded-xl bg-slate-50 py-2 dark:bg-slate-800/60"><p className="text-lg font-semibold text-slate-900 dark:text-white">{stats[c.id]?.users ?? 0}</p><p className="text-[11px] text-slate-500">Portal users</p></div>
                <div className="rounded-xl bg-slate-50 px-1 py-2 dark:bg-slate-800/60"><p className="truncate text-sm font-semibold text-slate-900 dark:text-white">{c.defaultAssigneeName || 'Default'}</p><p className="text-[11px] text-slate-500">Technician</p></div>
              </div>

              <div className="mt-auto flex flex-wrap gap-1.5">
                <button type="button" onClick={() => openInventory(navigate, `/clients/${c.id}`)} className="btn btn-secondary btn-sm"><Icon name="box" className="h-3.5 w-3.5" /> Assets</button>
                <button type="button" onClick={() => openInventory(navigate, `/clients/${c.id}/employees`)} className="btn btn-secondary btn-sm"><Icon name="users" className="h-3.5 w-3.5" /> Employees</button>
                {canManage && (
                  <>
                    <button type="button" onClick={() => setLinkClient(c)} className="btn btn-secondary btn-sm"><Icon name="link" className="h-3.5 w-3.5" /> Invite link</button>
                    <button type="button" onClick={() => openEdit(c)} className="btn btn-ghost btn-sm"><Icon name="edit" className="h-3.5 w-3.5" /> Edit</button>
                    <button type="button" onClick={() => setToggleTarget(c)} className="btn btn-ghost btn-sm">{c.active ? 'Deactivate' : 'Reactivate'}</button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      <ClientFormDialog
        open={formOpen}
        title={editingClient ? 'Edit company' : 'Add company'}
        initialValues={editingClient ? { ...EMPTY_CLIENT_FORM, ...Object.fromEntries(Object.keys(EMPTY_CLIENT_FORM).map((k) => [k, editingClient[k] ?? ''])) } : EMPTY_CLIENT_FORM}
        saving={saving}
        onSave={handleSave}
        onClose={() => setFormOpen(false)}
      />

      <RegistrationLinkDialog client={linkClient} onClose={() => setLinkClient(null)} />

      <ConfirmDialog
        open={!!toggleTarget}
        title={toggleTarget ? (toggleTarget.active ? `Deactivate ${toggleTarget.name}?` : `Reactivate ${toggleTarget.name}?`) : ''}
        body={toggleTarget ? (toggleTarget.active ? 'Their data stays in the system, but the company is hidden from active lists.' : 'The company will reappear in active lists.') : ''}
        confirmLabel={toggleTarget?.active ? 'Deactivate' : 'Reactivate'}
        onConfirm={handleToggleConfirm}
        onCancel={() => setToggleTarget(null)}
      />
    </div>
  );
}
