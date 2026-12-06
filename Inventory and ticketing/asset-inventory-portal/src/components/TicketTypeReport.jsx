import { useMemo, useState } from 'react';
import { TICKET_TYPE_INFO, typeLabel } from '../ticketConstants';

const PERIODS = [
  ['month', 'This month'],
  ['last', 'Last month'],
  ['quarter', 'Last 90 days'],
  ['all', 'All time'],
];

function inPeriod(t, period) {
  if (period === 'all') return true;
  const ms = t.createdAt?.toMillis?.() ?? 0;
  const now = new Date();
  if (period === 'month') return ms >= new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  if (period === 'last') return ms >= new Date(now.getFullYear(), now.getMonth() - 1, 1).getTime() && ms < new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  return ms >= Date.now() - 90 * 86400e3;
}

// Tickets per technician, split by the type chosen at triage.
export default function TicketTypeReport({ tickets }) {
  const [period, setPeriod] = useState('month');
  const { columns, rows, totals } = useMemo(() => {
    const list = tickets.filter((t) => inPeriod(t, period));
    const keys = TICKET_TYPE_INFO.map((t) => t.key);
    const extra = [...new Set(list.map((t) => t.type || '').filter((k) => k && !keys.includes(k)))];
    const cols = [...keys, ...extra, ''];
    const byTech = new Map();
    const tot = Object.fromEntries(cols.map((c) => [c, 0]));
    for (const t of list) {
      const who = t.assignedToName || t.assignedTo || 'Unassigned';
      if (!byTech.has(who)) byTech.set(who, Object.fromEntries(cols.map((c) => [c, 0])));
      byTech.get(who)[t.type || ''] += 1;
      tot[t.type || ''] += 1;
    }
    const r = [...byTech.entries()]
      .map(([name, counts]) => ({ name, counts, total: Object.values(counts).reduce((a, b) => a + b, 0) }))
      .sort((a, b) => b.total - a.total);
    return { columns: cols, rows: r, totals: { counts: tot, total: list.length } };
  }, [tickets, period]);

  const cell = (n) => (n ? n : <span className="text-slate-300 dark:text-slate-600">0</span>);

  return (
    <div className="card overflow-x-auto p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Tickets by type, per technician</h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">Type is set by the technician at triage. Counted by the date the ticket was raised.</p>
        </div>
        <select className="input w-auto" value={period} onChange={(e) => setPeriod(e.target.value)}>
          {PERIODS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
      </div>
      <table className="w-full text-left text-sm">
        <thead className="border-b border-slate-200 text-xs tracking-wide text-slate-500 uppercase dark:border-slate-800 dark:text-slate-400">
          <tr>
            <th className="py-2 pr-4">Technician</th>
            {columns.map((c) => <th key={c || 'none'} className="py-2 pr-4 text-right">{typeLabel(c)}</th>)}
            <th className="py-2 text-right">Total</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.name} className="border-b border-slate-100 dark:border-slate-800">
              <td className="py-2 pr-4 font-medium text-slate-900 dark:text-white">{r.name}</td>
              {columns.map((c) => <td key={c || 'none'} className="py-2 pr-4 text-right text-slate-600 tabular-nums dark:text-slate-300">{cell(r.counts[c])}</td>)}
              <td className="py-2 text-right font-semibold text-slate-900 tabular-nums dark:text-white">{r.total}</td>
            </tr>
          ))}
          {rows.length === 0 ? (
            <tr><td colSpan={columns.length + 2} className="py-3 text-slate-500 dark:text-slate-400">No tickets in this period.</td></tr>
          ) : (
            <tr className="font-semibold">
              <td className="py-2 pr-4 text-slate-900 dark:text-white">All technicians</td>
              {columns.map((c) => <td key={c || 'none'} className="py-2 pr-4 text-right text-slate-900 tabular-nums dark:text-white">{totals.counts[c]}</td>)}
              <td className="py-2 text-right text-slate-900 tabular-nums dark:text-white">{totals.total}</td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
