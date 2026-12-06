import { useMemo, useState } from 'react';
import { buildMonthlyTicketReport, exportMonthlyCSV, exportMonthlyPDF, exportMonthlyXLSX } from '../lib/ticketReport';
import ExportMenu from './ExportMenu';
import Icon from './ui/Icon';

function lastMonths(n = 12) {
  const out = [];
  const d = new Date();
  for (let i = 0; i < n; i++) {
    const x = new Date(d.getFullYear(), d.getMonth() - i, 1);
    out.push({ year: x.getFullYear(), month: x.getMonth(), label: x.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }), key: `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}` });
  }
  return out;
}

export default function MonthlyTicketReport({ tickets, clients }) {
  const months = useMemo(() => lastMonths(12), []);
  const [key, setKey] = useState(months[0].key);
  const sel = months.find((m) => m.key === key) || months[0];
  const report = useMemo(() => buildMonthlyTicketReport(tickets, clients, sel.year, sel.month), [tickets, clients, sel.year, sel.month]);
  const t = report.totals;
  const closeRate = t.submitted ? Math.round((t.closed / t.submitted) * 100) : null;

  return (
    <section className="card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4 dark:border-slate-800">
        <div>
          <h2 className="font-semibold text-slate-900 dark:text-white">Monthly ticket report</h2>
          <p className="text-xs text-slate-500">Per company: submitted, closed, pending and satisfaction. Also emailed to you on the 1st of every month.</p>
        </div>
        <div className="flex items-center gap-2">
          <select className="input w-auto" value={key} onChange={(e) => setKey(e.target.value)} aria-label="Month">
            {months.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
          </select>
          <ExportMenu
            options={[
              { label: 'Excel (.xlsx)', onSelect: () => exportMonthlyXLSX(report, clients, sel.key) },
              { label: 'PDF', onSelect: () => exportMonthlyPDF(report, clients, sel.key, sel.label) },
              { label: 'CSV', onSelect: () => exportMonthlyCSV(report, clients, sel.key) },
            ]}
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-px bg-slate-100 sm:grid-cols-5 dark:bg-slate-800">
        {[
          ['Submitted', t.submitted, 'ticket'],
          ['Closed', t.closed, 'check'],
          ['Pending', t.pending, 'clock'],
          ['Awaiting approval', t.awaitingApproval, 'approval'],
          ['Avg rating', t.avgRating ? `${t.avgRating} ★` : '—', 'star'],
        ].map(([label, value, icon]) => (
          <div key={label} className="bg-white p-4 dark:bg-slate-900">
            <p className="flex items-center gap-1.5 text-xs text-slate-500"><Icon name={icon} className="h-3.5 w-3.5" />{label}</p>
            <p className="mt-1 text-2xl font-semibold text-slate-900 dark:text-white">{value}</p>
          </div>
        ))}
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead className="table-head">
            <tr>
              <th className="px-5 py-3">Company</th>
              <th className="px-5 py-3 text-right">Submitted</th>
              <th className="px-5 py-3 text-right">Closed</th>
              <th className="px-5 py-3 text-right">Pending</th>
              <th className="px-5 py-3 text-right">Awaiting approval</th>
              <th className="px-5 py-3 text-right">Avg rating</th>
              <th className="px-5 py-3 text-right">Avg resolution</th>
            </tr>
          </thead>
          <tbody>
            {report.rows.map((r) => (
              <tr key={r.clientId} className="table-row">
                <td className="px-5 py-3 font-medium text-slate-900 dark:text-white">{r.client}</td>
                <td className="px-5 py-3 text-right tabular-nums">{r.submitted}</td>
                <td className="px-5 py-3 text-right text-emerald-700 tabular-nums dark:text-emerald-300">{r.closed}</td>
                <td className={`px-5 py-3 text-right tabular-nums ${r.pending ? 'font-semibold text-amber-700 dark:text-amber-300' : ''}`}>{r.pending}</td>
                <td className="px-5 py-3 text-right tabular-nums">{r.awaitingApproval}</td>
                <td className="px-5 py-3 text-right tabular-nums">{r.avgRating ? `${r.avgRating} ★` : '—'}</td>
                <td className="px-5 py-3 text-right text-slate-500 tabular-nums">{r.avgResolutionHours !== null ? `${r.avgResolutionHours} h` : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {closeRate !== null && (
        <p className="border-t border-slate-100 px-5 py-3 text-xs text-slate-500 dark:border-slate-800">
          {closeRate}% of tickets submitted in {sel.label} have been closed.
        </p>
      )}
    </section>
  );
}
