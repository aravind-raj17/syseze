import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { useClients } from '../hooks/useClients';
import {
  REQUEST_STATE_LABEL,
  decideVaultRequest,
  expiresAtMs,
  requestState,
  subscribeAllVaultEntries,
  subscribeVaultAudit,
  subscribeVaultRequests,
  toMs,
} from '../lib/vault';
import Icon from '../components/ui/Icon';
import Avatar from '../components/ui/Avatar';
import EmptyState from '../components/ui/EmptyState';
import { useToast } from '../components/ui/Toast';
import { timeAgo } from '../components/tickets/Conversation';

const fmt = (v) => new Date(v).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

const STATE_CHIP = {
  pending: 'bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300',
  active: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300',
  used: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
  expired: 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400',
  rejected: 'bg-red-50 text-red-700 dark:bg-red-500/10 dark:text-red-300',
};

const AUDIT_LABEL = {
  viewed: 'viewed',
  created: 'added',
  updated: 'edited',
  password_changed: 'changed the password of',
  deleted: 'deleted',
  requested: 'asked for access',
  approved: 'approved a request',
  rejected: 'rejected a request',
};

export default function Vault() {
  const { me, isAdmin } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const toast = useToast();
  const { clients } = useClients();
  const [entries, setEntries] = useState([]);
  const [requests, setRequests] = useState([]);
  const [audit, setAudit] = useState([]);
  const [busy, setBusy] = useState('');
  const tab = location.pathname.endsWith('/requests') ? 'requests' : location.pathname.endsWith('/activity') ? 'activity' : 'companies';

  useEffect(() => subscribeAllVaultEntries(setEntries, () => {}), []);
  useEffect(() => subscribeVaultRequests(setRequests, {}, () => {}), []);
  useEffect(() => (isAdmin ? subscribeVaultAudit(setAudit, () => {}) : undefined), [isAdmin]);

  const now = Date.now();
  const pending = requests.filter((r) => r.status === 'pending');
  const others = requests.filter((r) => r.status !== 'pending').slice(0, 50);
  const myAccess = (clientId) => requests.find((r) => r.requesterUid === me.id && r.requesterRole === 'agent' && r.clientId === clientId && ['pending', 'active'].includes(requestState(r, now)));
  const countFor = useMemo(() => {
    const m = {};
    entries.forEach((e) => { m[e.clientId] = (m[e.clientId] || 0) + 1; });
    return m;
  }, [entries]);
  const clientName = (id) => clients.find((c) => c.id === id)?.name || '—';
  const activeClients = clients.filter((c) => c.active !== false);

  const decide = async (r, decision) => {
    setBusy(r.id + decision);
    try {
      await decideVaultRequest(r.id, decision);
      toast(decision === 'approve' ? `Approved. ${r.requesterName} has been emailed.` : 'Request rejected.');
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setBusy('');
    }
  };

  const TabLink = ({ to, label, badge, id }) => (
    <button type="button" onClick={() => navigate(to)} className={`flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-medium transition ${tab === id ? 'bg-brand-600 text-white shadow' : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'}`}>
      {label}
      {badge > 0 && <span className={`rounded-full px-1.5 text-[11px] font-semibold ${tab === id ? 'bg-white/25' : 'bg-amber-500 text-white'}`}>{badge}</span>}
    </button>
  );

  return (
    <div className="page">
      <section className="hero-surface relative overflow-hidden rounded-3xl px-6 py-7 text-white shadow-xl sm:px-8">
        <div className="relative z-10 flex flex-col gap-4 md:flex-row md:items-center">
          <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-white/15 ring-1 ring-white/20"><Icon name="lock" className="h-7 w-7" /></span>
          <div className="flex-1">
            <h1 className="text-2xl font-semibold tracking-tight">Password vault</h1>
            <p className="mt-1 max-w-2xl text-sm text-white/75">
              Every company’s passwords, encrypted on the server. Admins can view any time. Technicians ask for a company and get 24 hours once someone else approves. Company managers can view a single password once, for 10 minutes. Every view is logged.
            </p>
          </div>
          <div className="flex gap-6 text-center">
            <div><p className="text-3xl font-semibold">{entries.length}</p><p className="text-xs text-white/70">passwords</p></div>
            <div><p className="text-3xl font-semibold">{pending.length}</p><p className="text-xs text-white/70">waiting</p></div>
          </div>
        </div>
      </section>

      <div className="flex flex-wrap gap-2">
        <TabLink id="companies" to="/vault" label="Companies" />
        <TabLink id="requests" to="/vault/requests" label="Access requests" badge={pending.length} />
        {isAdmin && <TabLink id="activity" to="/vault/activity" label="Activity log" />}
      </div>

      {tab === 'companies' && (
        activeClients.length === 0 ? <EmptyState icon="building" title="No companies yet" /> : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {activeClients.map((c) => {
              const g = !isAdmin && myAccess(c.id);
              const st = g ? requestState(g, now) : null;
              return (
                <button key={c.id} type="button" onClick={() => navigate(`/clients/${c.id}/passwords`)} className="card group flex items-center gap-4 p-5 text-left transition hover:-translate-y-0.5 hover:shadow-lg">
                  <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-50 font-semibold text-brand-700 dark:bg-brand-500/10 dark:text-brand-300">{(c.code || c.name).slice(0, 2).toUpperCase()}</span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold text-slate-900 dark:text-white">{c.name}</p>
                    <p className="text-xs text-slate-500">{countFor[c.id] || 0} password{countFor[c.id] === 1 ? '' : 's'}</p>
                  </div>
                  {isAdmin ? <Icon name="chevronRight" className="h-4 w-4 text-slate-400" />
                    : st === 'active' ? <span className="chip bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">Until {fmt(expiresAtMs(g))}</span>
                      : st === 'pending' ? <span className="chip bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300">Requested</span>
                        : <Icon name="lock" className="h-4 w-4 text-slate-400" />}
                </button>
              );
            })}
          </div>
        )
      )}

      {tab === 'requests' && (
        <div className="flex flex-col gap-6">
          <section className="card overflow-hidden">
            <div className="border-b border-slate-100 px-5 py-4 dark:border-slate-800">
              <h2 className="font-semibold text-slate-900 dark:text-white">Waiting for approval</h2>
              <p className="text-xs text-slate-500">Approve only if you know why the person needs it. You can’t approve your own request.</p>
            </div>
            {pending.length === 0 ? <p className="px-5 py-8 text-center text-sm text-slate-500">Nothing waiting.</p> : (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {pending.map((r) => {
                  const own = r.requesterUid === me.id;
                  return (
                    <li key={r.id} className="flex flex-col gap-3 px-5 py-4 md:flex-row md:items-center">
                      <Avatar name={r.requesterName} size="sm" />
                      <div className="min-w-0 flex-1 text-sm">
                        <p className="text-slate-900 dark:text-white">
                          <span className="font-semibold">{r.requesterName}</span>
                          <span className="text-slate-500"> ({r.requesterRole === 'manager' ? 'company manager' : 'technician'}) wants </span>
                          <span className="font-semibold">{r.entryTitle ? `“${r.entryTitle}”` : 'all passwords for 24 hours'}</span>
                          <span className="text-slate-500"> at </span>
                          <span className="font-semibold">{r.clientName || clientName(r.clientId)}</span>
                        </p>
                        <p className="mt-0.5 text-slate-600 dark:text-slate-300">“{r.reason}”</p>
                        <p className="mt-0.5 text-xs text-slate-400">{timeAgo(r.createdAt)} · {r.requesterEmail}</p>
                      </div>
                      {own ? <span className="text-xs text-slate-400">Your request: someone else approves it</span> : (
                        <div className="flex gap-2">
                          <button type="button" className="btn btn-secondary btn-sm" disabled={!!busy} onClick={() => decide(r, 'reject')}>Reject</button>
                          <button type="button" className="btn btn-success btn-sm" disabled={!!busy} onClick={() => decide(r, 'approve')}><Icon name="check" className="h-3.5 w-3.5" /> Approve</button>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section className="card overflow-hidden">
            <div className="border-b border-slate-100 px-5 py-4 dark:border-slate-800">
              <h2 className="font-semibold text-slate-900 dark:text-white">Recent decisions</h2>
            </div>
            {others.length === 0 ? <p className="px-5 py-8 text-center text-sm text-slate-500">No requests yet.</p> : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="table-head"><tr><th className="px-4 py-3">Who</th><th className="px-4 py-3">What</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Decided by</th><th className="px-4 py-3">When</th></tr></thead>
                  <tbody>
                    {others.map((r) => {
                      const st = requestState(r, now);
                      return (
                        <tr key={r.id} className="table-row">
                          <td className="px-4 py-3"><p className="font-medium text-slate-900 dark:text-white">{r.requesterName}</p><p className="text-xs text-slate-500">{r.requesterRole === 'manager' ? 'Company manager' : 'Technician'}</p></td>
                          <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{r.clientName}{r.entryTitle ? ` · ${r.entryTitle}` : ' · all passwords'}</td>
                          <td className="px-4 py-3"><span className={`chip ${STATE_CHIP[st]}`}>{REQUEST_STATE_LABEL[st]}{st === 'active' ? ` until ${fmt(expiresAtMs(r))}` : ''}</span></td>
                          <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{r.decidedByName || r.decidedBy || '—'}</td>
                          <td className="px-4 py-3 text-xs text-slate-500">{r.decidedAt ? fmt(toMs(r.decidedAt)) : '—'}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {tab === 'activity' && isAdmin && (
        <section className="card overflow-hidden">
          <div className="border-b border-slate-100 px-5 py-4 dark:border-slate-800">
            <h2 className="font-semibold text-slate-900 dark:text-white">Activity log</h2>
            <p className="text-xs text-slate-500">The last 100 vault actions. Only administrators can see this.</p>
          </div>
          {audit.length === 0 ? <p className="px-5 py-8 text-center text-sm text-slate-500">Nothing yet.</p> : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {audit.map((a) => (
                <li key={a.id} className="flex flex-wrap items-center gap-2 px-5 py-3 text-sm">
                  <span className={`h-2 w-2 rounded-full ${a.action === 'viewed' ? 'bg-brand-500' : a.action === 'deleted' ? 'bg-red-500' : 'bg-slate-300'}`} />
                  <span className="font-medium text-slate-900 dark:text-white">{a.actorEmail}</span>
                  <span className="text-slate-500">{AUDIT_LABEL[a.action] || a.action}</span>
                  {a.entryTitle && <span className="font-medium text-slate-700 dark:text-slate-200">“{a.entryTitle}”</span>}
                  {a.clientId && <span className="text-slate-500">· {clientName(a.clientId)}</span>}
                  <span className="ml-auto text-xs text-slate-400">{a.at ? fmt(toMs(a.at)) : ''}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
