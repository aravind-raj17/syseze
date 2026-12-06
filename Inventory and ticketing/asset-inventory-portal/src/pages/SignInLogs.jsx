import { useEffect, useMemo, useState } from 'react';
import { collection, limit, onSnapshot, orderBy, query } from 'firebase/firestore';
import { db } from '../firebase';
import Icon from '../components/ui/Icon';
import EmptyState from '../components/ui/EmptyState';

// Admin-only sign-in history for both sites. The server records it (IP from
// the connection) and deletes entries older than 30 days every hour.

const ms = (t) => (t?.toMillis ? t.toMillis() : 0);
const fmt = (v) => new Date(v).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit' });
const PERIODS = [['1', 'Last 24 hours'], ['7', 'Last 7 days'], ['30', 'Last 30 days']];
const ROLE = { admin: 'Admin', agent: 'Technician', standard: 'Technician', helpdesk: 'Helpdesk', client: 'Client', manager: 'Manager', pending: 'Pending' };

/** "Chrome on Windows" from a user-agent string. */
export function deviceOf(ua = '') {
  const browser = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
  const os = /iPhone|iPad/.test(ua) ? 'iOS' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac OS X/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : '';
  return os ? `${browser} on ${os}` : browser;
}

export default function SignInLogs() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [outcome, setOutcome] = useState('all');
  const [site, setSite] = useState('all');
  const [days, setDays] = useState('7');

  useEffect(() => onSnapshot(
    query(collection(db, 'signInLogs'), orderBy('at', 'desc'), limit(3000)),
    (s) => { setRows(s.docs.map((d) => ({ id: d.id, ...d.data() }))); setLoading(false); },
    () => setLoading(false),
  ), []);

  const list = useMemo(() => {
    const since = Date.now() - Number(days) * 86400e3;
    const q = search.trim().toLowerCase();
    return rows.filter((r) => ms(r.at) >= since
      && (outcome === 'all' || r.outcome === outcome)
      && (site === 'all' || r.site === site)
      && (!q || [r.email, r.name, r.ip].join(' ').toLowerCase().includes(q)));
  }, [rows, search, outcome, site, days]);

  const stats = useMemo(() => ({
    ok: list.filter((r) => r.outcome === 'success').length,
    failed: list.filter((r) => r.outcome === 'failed').length,
    people: new Set(list.filter((r) => r.outcome === 'success').map((r) => r.email)).size,
    ips: new Set(list.map((r) => r.ip)).size,
  }), [list]);

  // A person who has signed in before, now from an IP they haven't used
  // (within the 30 days kept).
  const firstSeen = useMemo(() => {
    const seen = new Set();
    const people = new Set();
    const flagged = new Set();
    [...rows].reverse().forEach((r) => {
      if (r.outcome !== 'success') return;
      const k = `${r.email}|${r.ip}`;
      if (!seen.has(k) && people.has(r.email)) flagged.add(r.id);
      seen.add(k);
      people.add(r.email);
    });
    return flagged;
  }, [rows]);

  return (
    <div className="page">
      <div>
        <h1 className="page-title">Sign-in logs</h1>
        <p className="page-subtitle">Who signed in to the Service Desk and the Asset Inventory, from which IP address and device. Only administrators can see this. Entries are deleted automatically after 30 days.</p>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[['Successful sign-ins', stats.ok, 'check'], ['Failed attempts', stats.failed, 'alert'], ['People', stats.people, 'users'], ['IP addresses', stats.ips, 'link']].map(([label, value, icon]) => (
          <div key={label} className="card p-5">
            <div className="flex items-center justify-between text-sm text-slate-500"><span>{label}</span><Icon name={icon} className="h-4 w-4" /></div>
            <p className={`mt-2 text-3xl font-semibold tracking-tight ${label === 'Failed attempts' && value ? 'text-red-600 dark:text-red-400' : 'text-slate-900 dark:text-white'}`}>{value}</p>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap gap-3">
        <input type="search" className="input max-w-xs" placeholder="Search name, email or IP…" value={search} onChange={(e) => setSearch(e.target.value)} />
        <select className="input w-auto" value={days} onChange={(e) => setDays(e.target.value)}>{PERIODS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
        <select className="input w-auto" value={outcome} onChange={(e) => setOutcome(e.target.value)}>
          <option value="all">Successful and failed</option><option value="success">Successful only</option><option value="failed">Failed only</option>
        </select>
        <select className="input w-auto" value={site} onChange={(e) => setSite(e.target.value)}>
          <option value="all">Both sites</option><option>Service Desk</option><option>Asset Inventory</option>
        </select>
      </div>

      {loading ? <div className="card h-40 animate-pulse" /> : list.length === 0 ? <EmptyState icon="shield" title="No sign-ins in this period" /> : (
        <div className="card overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="table-head"><tr><th className="px-4 py-3">When</th><th className="px-4 py-3">Person</th><th className="px-4 py-3">Result</th><th className="px-4 py-3">Site</th><th className="px-4 py-3">IP address</th><th className="px-4 py-3">Device</th></tr></thead>
            <tbody>
              {list.slice(0, 1000).map((r) => (
                <tr key={r.id} className="table-row">
                  <td className="px-4 py-3 whitespace-nowrap text-slate-600 dark:text-slate-300">{fmt(ms(r.at))}</td>
                  <td className="px-4 py-3">
                    <p className="font-medium text-slate-900 dark:text-white">{r.name || r.email}</p>
                    <p className="text-xs text-slate-500">{r.email}{r.role ? ` · ${ROLE[r.role] || r.role}` : ''}</p>
                  </td>
                  <td className="px-4 py-3">
                    {r.outcome === 'failed'
                      ? <span className="chip bg-red-50 text-red-700 dark:bg-red-500/10 dark:text-red-300"><Icon name="x" className="h-3 w-3" />Failed</span>
                      : <span className="chip bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300"><Icon name="check" className="h-3 w-3" />Signed in</span>}
                  </td>
                  <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{r.site}</td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <a href={`https://ipinfo.io/${encodeURIComponent(r.ip)}`} target="_blank" rel="noopener noreferrer" className="font-mono text-xs text-brand-600 hover:underline dark:text-brand-300" title="Look up where this IP address is">{r.ip}</a>
                    {firstSeen.has(r.id) && <span className="ml-2 chip bg-amber-50 text-[10px] text-amber-700 dark:bg-amber-500/10 dark:text-amber-300" title="This person signed in from a different IP address before">new IP</span>}
                  </td>
                  <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{deviceOf(r.userAgent)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {list.length > 1000 && <p className="px-4 py-3 text-xs text-slate-500">Showing the latest 1,000. Narrow the filters to see older ones.</p>}
        </div>
      )}
    </div>
  );
}
