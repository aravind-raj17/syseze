import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { collection, limit, onSnapshot, orderBy, query } from 'firebase/firestore';
import { db } from '../firebase';
import { useAuth } from '../auth/AuthContext';
import { useClients } from '../hooks/useClients';
import { useAllAssets } from '../hooks/useAllAssets';
import { useAllEmployees } from '../hooks/useAllEmployees';
import { useClientAssets } from '../hooks/useClientAssets';
import { useClientEmployees } from '../hooks/useClientEmployees';
import { PERMISSIONS } from '../roleConstants';
import { CATEGORIES, STATUSES } from '../constants';
import { assetSummary, warrantyState } from '../lib/assetStats';
import { exportAssetsCSV, exportAssetsPDF, exportAssetsXLSX } from '../lib/assetExport';
import { subscribeVaultRequests } from '../lib/vault';
import { CATEGORY_ICONS } from './icons';
import DonutChart from './DonutChart';
import ExportMenu from './ExportMenu';
import Icon from './ui/Icon';
import { timeAgo } from './tickets/Conversation';

// Asset states carry the reserved status colours (same as the badges);
// each one is always shown with its name, never colour alone.
export const STATUS_COLORS = { Active: '#16a34a', Available: '#0d9488', Spare: '#2563eb', 'In Repair': '#d97706', Retired: '#94a3b8' };
const STATUS_ORDER = ['Active', 'Available', 'Spare', 'In Repair', 'Retired'].filter((s) => STATUSES.includes(s));

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}

function Kpi({ label, value, sub, icon, onClick }) {
  return (
    <button type="button" onClick={onClick} disabled={!onClick} className="card group relative overflow-hidden p-5 text-left transition enabled:hover:-translate-y-0.5 enabled:hover:shadow-lg">
      <div className="flex items-start justify-between">
        <span className="text-sm font-medium text-slate-600 dark:text-slate-300">{label}</span>
        <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-brand-50 text-brand-600 dark:bg-brand-500/10 dark:text-brand-300"><Icon name={icon} className="h-4 w-4" /></span>
      </div>
      <p className="mt-3 text-3xl font-semibold tracking-tight text-slate-900 dark:text-white">{value}</p>
      {sub && <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{sub}</p>}
    </button>
  );
}

/** One horizontal bar split by asset status, with a hover title per segment. */
function StatusBar({ assets }) {
  const total = assets.length;
  if (!total) return <div className="h-2.5 rounded-full bg-slate-100 dark:bg-slate-800" />;
  return (
    <div className="flex h-2.5 gap-[2px] overflow-hidden rounded-full">
      {STATUS_ORDER.map((s) => {
        const n = assets.filter((a) => a.status === s).length;
        return n ? <span key={s} title={`${s}: ${n}`} style={{ width: `${(n / total) * 100}%`, background: STATUS_COLORS[s] }} /> : null;
      })}
    </div>
  );
}

function StatusLegend() {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
      {STATUS_ORDER.map((s) => <span key={s} className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ background: STATUS_COLORS[s] }} />{s}</span>)}
    </div>
  );
}

/** Magnitude per category: one hue, length encodes the count. */
function CategoryBars({ assets }) {
  const rows = CATEGORIES.map((c) => ({ c, n: assets.filter((a) => a.category === c && a.status !== 'Retired').length })).filter((r) => r.n > 0).sort((a, b) => b.n - a.n);
  const max = Math.max(1, ...rows.map((r) => r.n));
  return (
    <div className="card flex flex-col gap-3 p-5">
      <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Devices by type</h3>
      {rows.length === 0 && <p className="text-sm text-slate-500">No devices yet.</p>}
      {rows.map(({ c, n }) => {
        const CatIcon = CATEGORY_ICONS[c];
        return (
          <div key={c} className="group flex items-center gap-3" title={`${c}: ${n}`}>
            <span className="flex w-32 shrink-0 items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
              {CatIcon && <CatIcon className="h-4 w-4 text-slate-400" />}
              <span className="truncate">{c}</span>
            </span>
            <div className="h-3 flex-1 rounded-full bg-slate-100 dark:bg-slate-800">
              <div className="h-3 rounded-full bg-brand-500 transition group-hover:bg-brand-600" style={{ width: `${(n / max) * 100}%` }} />
            </div>
            <span className="w-8 text-right text-sm font-medium text-slate-900 dark:text-white">{n}</span>
          </div>
        );
      })}
    </div>
  );
}

function WarrantyWatch({ assets, clientName }) {
  const list = assets
    .filter((a) => ['soon', 'expired'].includes(warrantyState(a)))
    .sort((a, b) => (a.warrantyExpiry || '').localeCompare(b.warrantyExpiry || ''))
    .slice(0, 6);
  return (
    <div className="card flex flex-col p-5">
      <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Warranty watch</h3>
      <p className="mb-3 text-xs text-slate-500">Expired or ending within 90 days</p>
      {list.length === 0 ? <p className="py-4 text-sm text-slate-500">Nothing to worry about.</p> : (
        <ul className="flex flex-col divide-y divide-slate-100 dark:divide-slate-800">
          {list.map((a) => {
            const expired = warrantyState(a) === 'expired';
            return (
              <li key={a.id} className="flex items-center gap-3 py-2 text-sm">
                <span className={`chip ${expired ? 'bg-red-50 text-red-700 dark:bg-red-500/10 dark:text-red-300' : 'bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300'}`}>
                  <Icon name={expired ? 'alert' : 'clock'} className="h-3 w-3" />{expired ? 'Expired' : 'Ending'}
                </span>
                <span className="min-w-0 flex-1 truncate"><span className="font-mono text-xs text-slate-500">{a.assetTag}</span> <span className="text-slate-800 dark:text-slate-200">{[a.brand, a.model].filter(Boolean).join(' ') || a.category}</span></span>
                {clientName && <span className="hidden truncate text-xs text-slate-500 sm:inline">{clientName(a.clientId)}</span>}
                <span className="text-xs text-slate-500">{a.warrantyExpiry}</span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function RecentActivity({ clientName }) {
  const [rows, setRows] = useState([]);
  useEffect(() => onSnapshot(query(collection(db, 'activityLog'), orderBy('timestamp', 'desc'), limit(8)), (s) => setRows(s.docs.map((d) => ({ id: d.id, ...d.data() }))), () => {}), []);
  return (
    <div className="card flex flex-col p-5">
      <h3 className="mb-3 text-sm font-semibold text-slate-900 dark:text-white">Recent changes</h3>
      {rows.length === 0 ? <p className="py-4 text-sm text-slate-500">No changes yet.</p> : (
        <ul className="flex flex-col gap-3">
          {rows.map((r) => (
            <li key={r.id} className="flex gap-3 text-sm">
              <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-brand-500" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-slate-800 dark:text-slate-200">
                  <span className="font-medium">{(r.changedBy || '').split('@')[0]}</span>{' '}
                  {String(r.action || 'updated').toLowerCase()} {r.assetId ? 'an asset' : 'an employee'}
                  <span className="text-slate-500"> · {clientName(r.clientId)}</span>
                </p>
                <p className="text-xs text-slate-400">{r.timestamp ? timeAgo(r.timestamp) : 'just now'}</p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function InventoryDashboard() {
  const { me, isManager, clientId, can, isAdmin } = useAuth();
  const navigate = useNavigate();
  const { clients } = useClients();
  const all = useAllAssets(!isManager);
  const allEmp = useAllEmployees(!isManager);
  const own = useClientAssets(isManager ? clientId : '');
  const ownEmp = useClientEmployees(isManager ? clientId : '');
  const assets = isManager ? own.assets : all.assets;
  const employees = isManager ? ownEmp.employees : allEmp.employees;
  const loading = isManager ? own.loading : all.loading;
  const company = isManager ? clients[0] : null;
  const vaultOn = can(PERMISSIONS.VAULT);
  const [vaultPending, setVaultPending] = useState(0);

  useEffect(() => {
    if (!vaultOn) return undefined;
    return subscribeVaultRequests((r) => setVaultPending(r.filter((x) => x.status === 'pending' && x.requesterUid !== me.id).length), {}, () => {});
  }, [vaultOn, me.id]);

  const s = useMemo(() => assetSummary(assets), [assets]);
  const activeEmployees = employees.filter((e) => (e.status || 'Active') !== 'Delete').length;
  const clientName = (id) => clients.find((c) => c.id === id)?.name || '—';
  const statusSegments = STATUS_ORDER.map((st) => ({ label: st, value: assets.filter((a) => a.status === st).length, color: STATUS_COLORS[st] }));
  const companies = useMemo(() => clients
    .filter((c) => c.active !== false)
    .map((c) => {
      const list = assets.filter((a) => a.clientId === c.id);
      return { c, list, live: list.filter((a) => a.status !== 'Retired').length, emp: employees.filter((e) => e.clientId === c.id && (e.status || 'Active') !== 'Delete').length, warn: list.filter((a) => ['soon', 'expired'].includes(warrantyState(a))).length };
    })
    .sort((a, b) => b.live - a.live), [clients, assets, employees]);

  const assetsPath = isManager ? `/clients/${clientId}` : '/clients';
  const pct = s.total ? Math.round((s.assigned / s.total) * 100) : 0;
  const reportBase = company ? `${company.code || company.name}-assets` : 'assets';

  return (
    <div className="page">
      <section className="hero-surface relative rounded-3xl px-6 py-7 text-white shadow-xl sm:px-8">
        <div className="relative z-10 flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="text-sm text-white/70">{greeting()},</p>
            <h1 className="text-3xl font-semibold tracking-tight">{me.name.split(' ')[0]}</h1>
            <p className="mt-1 max-w-xl text-white/80">
              {isManager
                ? `${company?.name || 'Your company'}: ${s.total} devices and ${activeEmployees} people, looked after by SysEze.`
                : `${s.total} devices and ${activeEmployees} people across ${companies.length} companies.`}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => navigate(assetsPath)} className="rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-slate-900 shadow hover:bg-brand-50">{isManager ? 'View all assets' : 'Companies & assets'}</button>
            {isManager && (
              <ExportMenu
                label="Download asset report ▾"
                disabled={!assets.length}
                buttonClassName="rounded-xl border border-white/25 bg-white/10 px-4 py-2.5 text-sm font-semibold text-white backdrop-blur hover:bg-white/20 disabled:opacity-50"
                options={[
                  { label: 'Excel (.xlsx)', onSelect: () => exportAssetsXLSX(assets, reportBase) },
                  { label: 'PDF', onSelect: () => exportAssetsPDF(assets, reportBase, company?.name) },
                  { label: 'CSV', onSelect: () => exportAssetsCSV(assets, reportBase) },
                ]}
              />
            )}
            {vaultOn && (
              <button type="button" onClick={() => navigate(vaultPending ? '/vault/requests' : '/vault')} className="rounded-xl border border-white/25 bg-white/10 px-4 py-2.5 text-sm font-semibold text-white backdrop-blur hover:bg-white/20">
                <Icon name="lock" className="mr-1 inline h-4 w-4" />Password vault{vaultPending ? ` · ${vaultPending} waiting` : ''}
              </button>
            )}
            {isManager && (
              <button type="button" onClick={() => navigate(`/clients/${clientId}/passwords`)} className="rounded-xl border border-white/25 bg-white/10 px-4 py-2.5 text-sm font-semibold text-white backdrop-blur hover:bg-white/20">
                <Icon name="lock" className="mr-1 inline h-4 w-4" />Passwords
              </button>
            )}
          </div>
        </div>
      </section>

      {loading ? <div className="card h-40 animate-pulse" /> : (
        <>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
            <Kpi label="Devices in use & stock" value={s.total} icon="box" sub={s.retired ? `${s.retired} retired` : 'None retired'} onClick={() => navigate(assetsPath)} />
            <Kpi label="Assigned to people" value={`${pct}%`} icon="user" sub={`${s.assigned} of ${s.total}`} />
            <Kpi label="Spare & available" value={s.spare} icon="check" sub="Ready to hand out" />
            <Kpi label="In repair" value={s.repair} icon="settings" sub={s.repair ? 'Being fixed' : 'Nothing in repair'} />
            <Kpi label="Warranty alerts" value={s.warrantySoon + s.warrantyExpired} icon="clock" sub={`${s.warrantySoon} ending soon · ${s.warrantyExpired} expired`} />
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <DonutChart title="Devices by status" totalLabel="Devices" segments={statusSegments} />
            <CategoryBars assets={assets} />
          </div>

          {!isManager && (
            <section className="flex flex-col gap-3">
              <div className="flex items-end justify-between">
                <div>
                  <h2 className="text-lg font-semibold text-slate-900 dark:text-white">Companies</h2>
                  <StatusLegend />
                </div>
                <button type="button" onClick={() => navigate('/clients')} className="btn btn-secondary btn-sm">All companies <Icon name="arrowRight" className="h-3.5 w-3.5" /></button>
              </div>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                {companies.map(({ c, list, live, emp, warn }) => (
                  <button key={c.id} type="button" onClick={() => navigate(`/clients/${c.id}`)} className="card flex flex-col gap-3 p-5 text-left transition hover:-translate-y-0.5 hover:shadow-lg">
                    <div className="flex items-center gap-3">
                      <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-sm font-semibold text-brand-700 dark:bg-brand-500/10 dark:text-brand-300">{(c.code || c.name).slice(0, 2).toUpperCase()}</span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-semibold text-slate-900 dark:text-white">{c.name}</p>
                        <p className="text-xs text-slate-500">{live} devices · {emp} people</p>
                      </div>
                      {warn > 0 && <span className="chip bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300" title="Warranty expired or ending within 90 days"><Icon name="clock" className="h-3 w-3" />{warn}</span>}
                    </div>
                    <StatusBar assets={list} />
                  </button>
                ))}
              </div>
            </section>
          )}

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <WarrantyWatch assets={assets} clientName={isManager ? null : clientName} />
            {!isManager && (isAdmin || can(PERMISSIONS.INVENTORY)) ? <RecentActivity clientName={clientName} /> : (
              <div className="card flex flex-col gap-3 p-5">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Quick links</h3>
                {[['box', 'Assets', `/clients/${clientId}`], ['users', 'Employees', `/clients/${clientId}/employees`], ['lock', 'Passwords', `/clients/${clientId}/passwords`]].map(([icon, label, to]) => (
                  <button key={to} type="button" onClick={() => navigate(to)} className="flex items-center gap-3 rounded-xl border border-slate-200 p-3 text-left text-sm font-medium text-slate-800 hover:border-brand-300 hover:bg-brand-50/50 dark:border-slate-800 dark:text-slate-200 dark:hover:bg-slate-800">
                    <Icon name={icon} className="h-4 w-4 text-brand-600" />{label}<Icon name="chevronRight" className="ml-auto h-4 w-4 text-slate-400" />
                  </button>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
