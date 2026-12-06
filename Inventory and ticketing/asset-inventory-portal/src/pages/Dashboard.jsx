import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { useClients } from '../hooks/useClients';
import { useAllAssets } from '../hooks/useAllAssets';
import { SHOW_INVENTORY, SHOW_TICKETS } from '../lib/sites';
import { useTickets } from '../hooks/useTickets';
import { useAllApprovals } from '../hooks/useApprovals';
import { countByCategory, countByStatus, countByClient } from '../lib/assetStats';
import { PERMISSIONS } from '../roleConstants';
import { isOpenStatus, isOverdue, ticketRef } from '../ticketConstants';
import { CATEGORY_ICONS } from '../components/icons';
import StatTile from '../components/StatTile';
import DonutChart from '../components/DonutChart';
import HorizontalBarChart from '../components/HorizontalBarChart';
import TicketStatusBadge from '../components/TicketStatusBadge';
import TicketPriorityBadge from '../components/TicketPriorityBadge';
import Icon from '../components/ui/Icon';
import { timeAgo } from '../components/tickets/Conversation';
import InventoryDashboard from '../components/InventoryDashboard';

const CATEGORY_TILE_COLORS = {
  Laptop: 'blue', Desktop: 'aqua', Monitor: 'magenta', Mouse: 'orange', Keyboard: 'yellow', Headset: 'red',
  Mobile: 'green', 'Network Gear': 'blue', Server: 'violet', Printer: 'aqua', CCTV: 'magenta',
};

const STATUS_COLORS = { Active: '#22c55e', Available: '#14b8a6', 'In Repair': '#f59e0b', Retired: '#94a3b8', Spare: '#3b82f6' };

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}

function Kpi({ label, value, icon, tone, onClick, sub }) {
  const tones = {
    indigo: 'from-indigo-500/15 to-indigo-500/0 text-indigo-600 dark:text-indigo-300',
    amber: 'from-amber-500/15 to-amber-500/0 text-amber-600 dark:text-amber-300',
    fuchsia: 'from-fuchsia-500/15 to-fuchsia-500/0 text-fuchsia-600 dark:text-fuchsia-300',
    red: 'from-red-500/15 to-red-500/0 text-red-600 dark:text-red-300',
    emerald: 'from-emerald-500/15 to-emerald-500/0 text-emerald-600 dark:text-emerald-300',
  };
  return (
    <button type="button" onClick={onClick} className="card group relative overflow-hidden p-5 text-left transition hover:-translate-y-0.5 hover:shadow-lg">
      <div className={`pointer-events-none absolute inset-0 bg-linear-to-br ${tones[tone]}`} />
      <div className="relative flex items-start justify-between">
        <span className="text-sm font-medium text-slate-600 dark:text-slate-300">{label}</span>
        <Icon name={icon} className={`h-5 w-5 ${tones[tone].split(' ').slice(2).join(' ')}`} />
      </div>
      <p className="relative mt-3 text-3xl font-semibold tracking-tight text-slate-900 dark:text-white">{value}</p>
      {sub && <p className="relative mt-1 text-xs text-slate-500 dark:text-slate-400">{sub}</p>}
    </button>
  );
}

// The Asset Inventory site (and company managers anywhere) get the
// inventory dashboard; the Service Desk keeps its own.
export default function Dashboard() {
  const { isManager } = useAuth();
  if (isManager || !SHOW_TICKETS) return <InventoryDashboard />;
  return <ServiceDeskDashboard />;
}

function ServiceDeskDashboard() {
  const { me, can } = useAuth();
  const navigate = useNavigate();
  const inventory = can(PERMISSIONS.INVENTORY);
  const { clients } = useClients();
  const { assets, loading: assetsLoading } = useAllAssets(inventory && SHOW_INVENTORY);
  const { tickets } = useTickets();
  const { approvals } = useAllApprovals();
  const meEmail = me.email.toLowerCase();

  const k = useMemo(() => {
    const open = tickets.filter((t) => isOpenStatus(t.status));
    const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1).getTime();
    const ratedThisMonth = tickets.filter((t) => t.rating && (t.feedbackAt?.toMillis?.() ?? 0) >= monthStart);
    const avg = ratedThisMonth.length ? ratedThisMonth.reduce((a, t) => a + t.rating, 0) / ratedThisMonth.length : null;
    return {
      mine: open.filter((t) => (t.assignedTo || '').toLowerCase() === meEmail),
      unassigned: open.filter((t) => !t.assignedTo).length,
      open: open.length,
      overdue: open.filter(isOverdue).length,
      newToday: tickets.filter((t) => (t.createdAt?.toMillis?.() ?? Date.now()) >= new Date().setHours(0, 0, 0, 0)).length,
      resolvedMonth: tickets.filter((t) => ((t.solvedAt || t.closedAt)?.toMillis?.() ?? 0) >= monthStart).length,
      avg,
      ratedCount: ratedThisMonth.length,
    };
  }, [tickets, meEmail]);
  const pendingApprovals = approvals.filter((a) => a.status === 'pending').length;

  const categoryCounts = useMemo(() => countByCategory(assets), [assets]);
  const statusCounts = useMemo(() => countByStatus(assets), [assets]);
  const clientCounts = useMemo(() => countByClient(assets, clients), [assets, clients]);
  const categoryTileValue = (category) => categoryCounts.find((c) => c.label === category)?.value ?? 0;
  const clientName = (id) => clients.find((c) => c.id === id)?.name || '—';

  const queue = [...k.mine].sort((a, b) => {
    const rank = { 'Very High': 0, High: 1, Medium: 2, Low: 3 };
    return (rank[a.priority] ?? 9) - (rank[b.priority] ?? 9);
  }).slice(0, 6);

  return (
    <div className="page">
      {SHOW_TICKETS && (
        <>
          <section className="hero-surface relative overflow-hidden rounded-3xl px-6 py-7 text-white shadow-xl sm:px-8">
            <div className="relative z-10 flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
              <div>
                <p className="text-sm text-indigo-200">{greeting()},</p>
                <h1 className="text-3xl font-semibold tracking-tight">{me.name.split(' ')[0]}</h1>
                <p className="mt-1 text-indigo-100/90">
                  {k.mine.length === 0 ? 'Your queue is clear. 🎉' : `You have ${k.mine.length} open ticket${k.mine.length === 1 ? '' : 's'} assigned to you.`}
                  {k.newToday > 0 && ` ${k.newToday} new today.`}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => navigate('/tickets?view=mine')} className="rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-ink-900 shadow hover:bg-indigo-50">Open my queue</button>
                <button type="button" onClick={() => navigate('/tickets?view=unassigned')} className="rounded-xl border border-white/25 bg-white/10 px-4 py-2.5 text-sm font-semibold text-white backdrop-blur hover:bg-white/20">Unassigned ({k.unassigned})</button>
              </div>
            </div>
          </section>

          <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
            <Kpi label="Open tickets" value={k.open} icon="ticket" tone="indigo" onClick={() => navigate('/tickets?view=open')} sub={`${k.unassigned} unassigned`} />
            <Kpi label="Overdue" value={k.overdue} icon="clock" tone="red" onClick={() => navigate('/tickets?view=open')} />
            <Kpi label="Awaiting approval" value={pendingApprovals} icon="approval" tone="fuchsia" onClick={() => navigate('/approvals')} />
            <Kpi label="Closed this month" value={k.resolvedMonth} icon="check" tone="emerald" onClick={() => navigate('/tickets?view=done')} />
            <Kpi label="Satisfaction" value={k.avg ? `${k.avg.toFixed(1)} ★` : '—'} icon="star" tone="amber" sub={k.ratedCount ? `${k.ratedCount} rating${k.ratedCount === 1 ? '' : 's'} this month` : 'No ratings yet this month'} onClick={() => navigate('/tickets?view=done')} />
          </div>

          <section className="card overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 dark:border-slate-800">
              <div>
                <h2 className="font-semibold text-slate-900 dark:text-white">My queue</h2>
                <p className="text-xs text-slate-500">Highest priority first</p>
              </div>
              <button type="button" onClick={() => navigate('/tickets?view=mine')} className="btn btn-ghost btn-sm">View all <Icon name="arrowRight" className="h-3.5 w-3.5" /></button>
            </div>
            {queue.length === 0 ? (
              <p className="px-5 py-8 text-center text-sm text-slate-500">Nothing assigned to you. Check the unassigned tickets to help out.</p>
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {queue.map((t) => (
                  <li key={t.id}>
                    <button type="button" onClick={() => navigate(`/tickets/${t.id}`)} className="flex w-full flex-wrap items-center gap-3 px-5 py-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50">
                      <span className="font-mono text-[11px] text-slate-400">{ticketRef(t)}</span>
                      <span className="min-w-0 flex-1 truncate font-medium text-slate-900 dark:text-white">{t.title}</span>
                      <span className="hidden text-xs text-slate-500 sm:inline">{clientName(t.clientId)}</span>
                      <TicketPriorityBadge priority={t.priority} />
                      <TicketStatusBadge status={t.status} resolution={t.resolution} />
                      <span className="w-20 text-right text-xs text-slate-400">{timeAgo(t.updatedAt || t.createdAt)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
      {!SHOW_TICKETS && (
        <section className="hero-surface relative overflow-hidden rounded-3xl px-6 py-7 text-white shadow-xl sm:px-8">
          <div className="relative z-10">
            <p className="text-sm text-indigo-200">{greeting()},</p>
            <h1 className="text-3xl font-semibold tracking-tight">{me.name.split(' ')[0]}</h1>
            <p className="mt-1 text-indigo-100/90">Here is the state of every company’s devices and people.</p>
          </div>
        </section>
      )}

      {inventory && SHOW_INVENTORY && (
        <section className="flex flex-col gap-4">
          <div className="flex items-end justify-between">
            <div>
              <h2 className="text-lg font-semibold text-slate-900 dark:text-white">Inventory overview</h2>
              <p className="text-sm text-slate-500">{assets.length} assets across {clients.length} companies</p>
            </div>
            <button type="button" onClick={() => navigate('/clients')} className="btn btn-secondary btn-sm">Companies <Icon name="arrowRight" className="h-3.5 w-3.5" /></button>
          </div>
          {assetsLoading ? (
            <div className="card h-40 animate-pulse" />
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
                {Object.entries(CATEGORY_ICONS).map(([category, CatIcon]) => (
                  <StatTile key={category} label={category} value={categoryTileValue(category)} icon={CatIcon} color={CATEGORY_TILE_COLORS[category]} />
                ))}
              </div>
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <DonutChart title="Assets by status" totalLabel="Assets" segments={statusCounts.map((s) => ({ ...s, color: STATUS_COLORS[s.label] }))} />
                <HorizontalBarChart title="Assets by company" rows={clientCounts} />
              </div>
            </>
          )}
        </section>
      )}
    </div>
  );
}
