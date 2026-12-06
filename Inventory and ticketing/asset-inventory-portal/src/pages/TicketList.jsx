import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useTickets } from '../hooks/useTickets';
import { useClients } from '../hooks/useClients';
import { useStaffUsers } from '../hooks/useUsers';
import { useAuth } from '../auth/AuthContext';
import { bulkUpdateTickets } from '../lib/tickets';
import { FILTER_STATUSES, WORKING_STATUSES, PRIORITY_LEVELS, isOpenStatus, isOverdue, needsTriage, statusLabel, ticketRef, typeLabel } from '../ticketConstants';
import TicketStatusBadge from '../components/TicketStatusBadge';
import TicketPriorityBadge from '../components/TicketPriorityBadge';
import NewTicketDialog from '../components/NewTicketDialog';
import Avatar from '../components/ui/Avatar';
import Icon from '../components/ui/Icon';
import EmptyState from '../components/ui/EmptyState';
import { useToast } from '../components/ui/Toast';
import { timeAgo } from '../components/tickets/Conversation';

const SAVED_FILTERS_KEY = 'asset-portal-ticket-filters';

function loadSavedFilters() {
  try {
    return JSON.parse(localStorage.getItem(SAVED_FILTERS_KEY) || '[]');
  } catch {
    return [];
  }
}

const VIEWS = [
  { key: 'triage', label: 'Needs triage', test: (t) => isOpenStatus(t.status) && needsTriage(t) },
  { key: 'mine', label: 'My open', test: (t, me) => isOpenStatus(t.status) && (t.assignedTo || '').toLowerCase() === me },
  { key: 'unassigned', label: 'Unassigned', test: (t) => isOpenStatus(t.status) && !t.assignedTo },
  { key: 'open', label: 'All open', test: (t) => isOpenStatus(t.status) },
  { key: 'approval', label: 'Awaiting approval', test: (t) => t.status === 'Awaiting Approval' },
  { key: 'done', label: 'Closed', test: (t) => !isOpenStatus(t.status) },
  { key: 'all', label: 'Everything', test: () => true },
];

export default function TicketList() {
  const navigate = useNavigate();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const { me } = useAuth();
  const { tickets, loading } = useTickets();
  const { clients } = useClients();
  const { staff } = useStaffUsers();
  const meEmail = me.email.toLowerCase();

  // Like a Jira queue: land on "Needs triage" while anything is waiting there.
  const triageCount = tickets.filter((t) => isOpenStatus(t.status) && needsTriage(t)).length;
  const view = params.get('view') || (triageCount > 0 ? 'triage' : 'mine');
  const setView = (v) => setParams((p) => { p.set('view', v); return p; }, { replace: true });

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [priorityFilter, setPriorityFilter] = useState('All');
  const [clientFilter, setClientFilter] = useState('All');
  const [assigneeFilter, setAssigneeFilter] = useState('All');
  const [formOpen, setFormOpen] = useState(false);
  const [selected, setSelected] = useState(new Set());
  const [savedFilters, setSavedFilters] = useState(loadSavedFilters);
  const [busy, setBusy] = useState(false);

  const clientName = (id) => clients.find((c) => c.id === id)?.name || '—';

  const counts = useMemo(() => Object.fromEntries(VIEWS.map((v) => [v.key, tickets.filter((t) => v.test(t, meEmail)).length])), [tickets, meEmail]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const viewDef = VIEWS.find((v) => v.key === view) || VIEWS[0];
    return tickets.filter((t) => {
      if (!viewDef.test(t, meEmail)) return false;
      if (q) {
        const hay = [t.title, ticketRef(t), t.requester, t.requesterName, clientName(t.clientId), t.assignedToName].join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (statusFilter !== 'All' && t.status !== statusFilter && !(statusFilter === 'Closed' && t.status === 'Solved')) return false;
      if (priorityFilter !== 'All' && t.priority !== priorityFilter) return false;
      if (clientFilter !== 'All' && t.clientId !== clientFilter) return false;
      if (assigneeFilter !== 'All' && (t.assignedTo || '') !== assigneeFilter) return false;
      return true;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tickets, clients, search, statusFilter, priorityFilter, clientFilter, assigneeFilter, view, meEmail]);

  useEffect(() => {
    setSelected((prev) => {
      const visible = new Set(filtered.map((t) => t.id));
      const next = new Set([...prev].filter((id) => visible.has(id)));
      return next.size === prev.size ? prev : next;
    });
  }, [filtered]);

  const toggleSelected = (id) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };
  const toggleSelectAll = () => setSelected((prev) => (prev.size === filtered.length ? new Set() : new Set(filtered.map((t) => t.id))));

  const selectedTickets = () => tickets.filter((t) => selected.has(t.id));

  const handleBulkStatus = async (status) => {
    if (!status || selected.size === 0) return;
    setBusy(true);
    try {
      await bulkUpdateTickets(selectedTickets(), { status }, me.email);
      toast(`${selected.size} ticket(s) set to ${statusLabel(status)}.`);
      setSelected(new Set());
    } catch {
      toast('Some tickets could not be updated.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleBulkAssign = async (email) => {
    if (selected.size === 0) return;
    const person = staff.find((s) => s.email === email);
    setBusy(true);
    try {
      await bulkUpdateTickets(selectedTickets(), { assignedTo: email, assignedToName: person?.name || email }, me.email);
      toast(`${selected.size} ticket(s) assigned to ${person?.name || 'nobody'}.`);
      setSelected(new Set());
    } catch {
      toast('Some tickets could not be reassigned.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const persist = (next) => {
    setSavedFilters(next);
    localStorage.setItem(SAVED_FILTERS_KEY, JSON.stringify(next));
  };
  const saveCurrentFilter = () => {
    const name = window.prompt('Name this filter preset:');
    if (!name?.trim()) return;
    persist([...savedFilters.filter((f) => f.name !== name.trim()), { name: name.trim(), view, search, statusFilter, priorityFilter, clientFilter, assigneeFilter }]);
  };
  const applyFilter = (preset) => {
    if (preset.view) setView(preset.view);
    setSearch(preset.search || '');
    setStatusFilter(preset.statusFilter || 'All');
    setPriorityFilter(preset.priorityFilter || 'All');
    setClientFilter(preset.clientFilter || 'All');
    setAssigneeFilter(preset.assigneeFilter || 'All');
  };
  const anyFilter = search || statusFilter !== 'All' || priorityFilter !== 'All' || clientFilter !== 'All' || assigneeFilter !== 'All';
  const clearFilters = () => {
    setSearch('');
    setStatusFilter('All');
    setPriorityFilter('All');
    setClientFilter('All');
    setAssigneeFilter('All');
  };

  return (
    <div className="page">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="page-title">Tickets</h1>
          <p className="page-subtitle">Every request from every company, in one queue.</p>
        </div>
        <button type="button" onClick={() => setFormOpen(true)} className="btn btn-primary">
          <Icon name="plus" className="h-4 w-4" /> New ticket
        </button>
      </div>

      <div className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1">
        {VIEWS.map((v) => (
          <button
            key={v.key}
            type="button"
            onClick={() => setView(v.key)}
            className={`flex items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-medium whitespace-nowrap transition ${
              view === v.key
                ? 'bg-ink-900 text-white shadow-sm dark:bg-white dark:text-ink-900'
                : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:text-slate-900 dark:bg-slate-900 dark:text-slate-300 dark:ring-slate-800'
            }`}
          >
            {v.label}
            <span className={`rounded-full px-1.5 text-xs ${view === v.key ? 'bg-white/20 dark:bg-ink-900/10' : 'bg-slate-100 dark:bg-slate-800'}`}>{counts[v.key]}</span>
          </button>
        ))}
      </div>

      <div className="card flex flex-col gap-3 p-3">
        <div className="flex flex-wrap gap-2">
          <div className="relative min-w-[220px] flex-1">
            <Icon name="search" className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input type="search" placeholder="Search title, TKT ref, requester, company…" value={search} onChange={(e) => setSearch(e.target.value)} className="input pl-9" />
          </div>
          <select className="input w-auto min-w-[140px]" value={clientFilter} onChange={(e) => setClientFilter(e.target.value)} aria-label="Company">
            <option value="All">All companies</option>
            {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <select className="input w-auto min-w-[140px]" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} aria-label="Status">
            <option value="All">Any status</option>
            {FILTER_STATUSES.map((s) => <option key={s} value={s}>{statusLabel(s)}</option>)}
          </select>
          <select className="input w-auto min-w-[130px]" value={priorityFilter} onChange={(e) => setPriorityFilter(e.target.value)} aria-label="Priority">
            <option value="All">Any priority</option>
            {PRIORITY_LEVELS.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
          <select className="input w-auto min-w-[150px]" value={assigneeFilter} onChange={(e) => setAssigneeFilter(e.target.value)} aria-label="Assignee">
            <option value="All">Any assignee</option>
            <option value="">Unassigned</option>
            {staff.map((s) => <option key={s.id} value={s.email}>{s.name}</option>)}
          </select>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button type="button" onClick={saveCurrentFilter} className="btn btn-ghost btn-sm"><Icon name="filter" className="h-3.5 w-3.5" /> Save filter</button>
          {anyFilter && <button type="button" onClick={clearFilters} className="btn btn-ghost btn-sm">Clear filters</button>}
          {savedFilters.map((f) => (
            <span key={f.name} className="flex items-center gap-1 rounded-full border border-slate-200 py-0.5 pr-1 pl-3 dark:border-slate-700">
              <button type="button" onClick={() => applyFilter(f)} className="font-medium text-slate-700 hover:text-brand-600 dark:text-slate-300">{f.name}</button>
              <button type="button" onClick={() => persist(savedFilters.filter((x) => x.name !== f.name))} aria-label={`Remove ${f.name}`} className="rounded-full px-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800">✕</button>
            </span>
          ))}
        </div>
      </div>

      {selected.size > 0 && (
        <div className="animate-fade-up sticky top-2 z-10 flex flex-wrap items-center gap-3 rounded-xl bg-ink-900 px-4 py-2.5 text-white shadow-lg">
          <span className="text-sm font-medium">{selected.size} selected</span>
          <select className="input w-auto min-w-[160px] py-1.5" defaultValue="" disabled={busy} onChange={(e) => { handleBulkStatus(e.target.value); e.target.value = ''; }}>
            <option value="" disabled>Move to…</option>
            {WORKING_STATUSES.map((s) => <option key={s} value={s}>{statusLabel(s)}</option>)}
          </select>
          <select className="input w-auto min-w-[160px] py-1.5" defaultValue="" disabled={busy} onChange={(e) => { if (e.target.value !== '') handleBulkAssign(e.target.value === '__none' ? '' : e.target.value); e.target.value = ''; }}>
            <option value="" disabled>Assign to…</option>
            {staff.map((s) => <option key={s.id} value={s.email}>{s.name}</option>)}
            <option value="__none">— Unassign —</option>
          </select>
          <button type="button" onClick={() => setSelected(new Set())} className="ml-auto text-sm font-medium text-indigo-200 hover:text-white">Clear selection</button>
        </div>
      )}

      {loading ? (
        <div className="card h-64 animate-pulse" />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={view === 'mine' ? 'sparkles' : 'search'}
          title={view === 'mine' && !anyFilter ? 'Nothing assigned to you right now' : 'No tickets match'}
          body={view === 'mine' && !anyFilter ? 'Nice work. Check the Unassigned or All open views for more.' : 'Try a different view or clear the filters.'}
        />
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[920px] text-left text-sm">
            <thead className="table-head">
              <tr>
                <th className="w-10 px-4 py-3">
                  <input type="checkbox" checked={filtered.length > 0 && selected.size === filtered.length} onChange={toggleSelectAll} aria-label="Select all tickets" className="accent-brand-600" />
                </th>
                <th className="px-4 py-3">Ticket</th>
                <th className="px-4 py-3">Company</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Priority</th>
                <th className="px-4 py-3">Assignee</th>
                <th className="px-4 py-3">Updated</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((t) => {
                const overdue = isOverdue(t);
                return (
                  <tr key={t.id} onClick={() => navigate(`/tickets/${t.id}`)} className="table-row cursor-pointer transition hover:bg-brand-50/40 dark:hover:bg-slate-800/50">
                    <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                      <input type="checkbox" checked={selected.has(t.id)} onChange={() => toggleSelected(t.id)} aria-label={`Select ${t.title}`} className="accent-brand-600" />
                    </td>
                    <td className="max-w-[380px] px-4 py-3">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[11px] text-slate-400">{ticketRef(t)}</span>
                        {overdue && <span className="chip bg-red-100 py-0 text-[10px] text-red-700 dark:bg-red-500/15 dark:text-red-300">Overdue</span>}
                        {t.rating ? <span className="text-[11px] text-amber-500">{'★'.repeat(t.rating)}</span> : null}
                      </div>
                      <p className="truncate font-medium text-slate-900 dark:text-white">{t.title}</p>
                      <p className="truncate text-xs text-slate-500 dark:text-slate-400">{t.requesterName || t.requester} · {t.category} · {needsTriage(t) && isOpenStatus(t.status) ? <span className="font-medium text-sky-600 dark:text-sky-400">Needs triage</span> : typeLabel(t.type)}</p>
                    </td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{clientName(t.clientId)}</td>
                    <td className="px-4 py-3"><TicketStatusBadge status={t.status} resolution={t.resolution} /></td>
                    <td className="px-4 py-3"><TicketPriorityBadge priority={t.priority} /></td>
                    <td className="px-4 py-3">
                      {t.assignedTo ? (
                        <span className="flex items-center gap-2">
                          <Avatar name={t.assignedToName || t.assignedTo} size="xs" />
                          <span className="truncate text-slate-700 dark:text-slate-200">{t.assignedToName || t.assignedTo}</span>
                        </span>
                      ) : (
                        <span className="chip bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300">Unassigned</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs whitespace-nowrap text-slate-500 dark:text-slate-400">
                      {timeAgo(t.updatedAt || t.createdAt)}
                      {t.dueDate && <span className={`block ${overdue ? 'font-medium text-red-600 dark:text-red-400' : ''}`}>Due {t.dueDate}</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <NewTicketDialog
        open={formOpen}
        onClose={() => setFormOpen(false)}
        onCreated={(ticketId) => {
          setFormOpen(false);
          navigate(`/tickets/${ticketId}`);
        }}
      />
    </div>
  );
}
