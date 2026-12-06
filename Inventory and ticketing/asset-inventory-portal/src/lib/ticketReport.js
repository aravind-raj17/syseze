import * as XLSX from 'xlsx';
import autoTable from 'jspdf-autotable';
import { toCSV, downloadBlob, sanitizeForSpreadsheet } from './csv';
import { createBrandedDoc, addBrandedFooter, BRAND_TABLE_HEAD_STYLE } from './pdfBranding';
import { statusLabel, ticketRef } from '../ticketConstants';

// Per-company monthly ticket report (the same numbers the server emails to
// the admin on the 1st of each month):
//   submitted — created during the month
//   closed    — resolved or closed during the month
//   pending   — still open at the end of the month (or right now, for the
//               current month)
//   awaitingApproval — currently waiting on a client approval
//   avgRating — average star rating given during the month

const ms = (ts) => (ts?.toMillis ? ts.toMillis() : null);

export function monthRange(year, monthIndex) {
  const start = new Date(year, monthIndex, 1).getTime();
  const end = new Date(year, monthIndex + 1, 1).getTime();
  return { start, end };
}

function doneAt(t) {
  return ms(t.closedAt) ?? ms(t.solvedAt);
}

export function buildMonthlyTicketReport(tickets, clients, year, monthIndex) {
  const { start, end } = monthRange(year, monthIndex);
  const cutoff = Math.min(end, Date.now());
  const byClient = new Map();
  const row = (clientId) => {
    if (!byClient.has(clientId)) {
      const c = clients.find((x) => x.id === clientId);
      byClient.set(clientId, { clientId, client: c?.name || 'Unknown company', submitted: 0, closed: 0, pending: 0, awaitingApproval: 0, ratingSum: 0, ratingCount: 0, resolutionHours: [] });
    }
    return byClient.get(clientId);
  };
  clients.filter((c) => c.active !== false).forEach((c) => row(c.id));

  const monthTickets = [];
  for (const t of tickets) {
    const created = ms(t.createdAt) ?? Date.now();
    const done = doneAt(t);
    const r = row(t.clientId);
    if (created >= start && created < end) {
      r.submitted++;
      monthTickets.push(t);
    }
    if (done && done >= start && done < end) {
      r.closed++;
      r.resolutionHours.push((done - created) / 3600000);
    }
    if (created < cutoff && (!done || done >= cutoff)) r.pending++;
    if (t.status === 'Awaiting Approval') r.awaitingApproval++;
    const rated = ms(t.feedbackAt);
    if (t.rating && rated && rated >= start && rated < end) {
      r.ratingSum += t.rating;
      r.ratingCount++;
    }
  }

  const rows = [...byClient.values()].map((r) => ({
    ...r,
    avgRating: r.ratingCount ? +(r.ratingSum / r.ratingCount).toFixed(2) : null,
    avgResolutionHours: r.resolutionHours.length ? +(r.resolutionHours.reduce((a, b) => a + b, 0) / r.resolutionHours.length).toFixed(1) : null,
  }));
  rows.sort((a, b) => b.submitted - a.submitted || a.client.localeCompare(b.client));

  const totals = rows.reduce(
    (acc, r) => ({
      submitted: acc.submitted + r.submitted,
      closed: acc.closed + r.closed,
      pending: acc.pending + r.pending,
      awaitingApproval: acc.awaitingApproval + r.awaitingApproval,
      ratingSum: acc.ratingSum + r.ratingSum,
      ratingCount: acc.ratingCount + r.ratingCount,
    }),
    { submitted: 0, closed: 0, pending: 0, awaitingApproval: 0, ratingSum: 0, ratingCount: 0 },
  );
  totals.avgRating = totals.ratingCount ? +(totals.ratingSum / totals.ratingCount).toFixed(2) : null;

  monthTickets.sort((a, b) => (ms(a.createdAt) ?? 0) - (ms(b.createdAt) ?? 0));
  return { rows, totals, monthTickets };
}

const SUMMARY_COLS = [
  ['client', 'Company'],
  ['submitted', 'Submitted'],
  ['closed', 'Closed'],
  ['pending', 'Pending'],
  ['awaitingApproval', 'Awaiting approval'],
  ['avgRating', 'Avg rating'],
  ['avgResolutionHours', 'Avg resolution (h)'],
];

const DETAIL_COLS = [
  ['ref', 'Ref'],
  ['client', 'Company'],
  ['title', 'Title'],
  ['requester', 'Requester'],
  ['status', 'Status'],
  ['assignedTo', 'Assigned to'],
  ['created', 'Created'],
  ['resolved', 'Resolved'],
  ['rating', 'Rating'],
];

function detailRows(monthTickets, clients) {
  const fmt = (ts) => (ts?.toDate ? ts.toDate().toLocaleDateString() : '');
  return monthTickets.map((t) => ({
    ref: ticketRef(t),
    client: clients.find((c) => c.id === t.clientId)?.name || '',
    title: t.title,
    requester: t.requesterName || t.requester || '',
    status: statusLabel(t.status),
    assignedTo: t.assignedToName || t.assignedTo || '',
    created: fmt(t.createdAt),
    resolved: fmt(t.closedAt || t.solvedAt),
    rating: t.rating || '',
  }));
}

const cell = (v) => (v === null || v === undefined ? '' : v);

export function exportMonthlyCSV(report, clients, label) {
  const csv = toCSV(SUMMARY_COLS.map(([, l]) => l), report.rows.map((r) => Object.fromEntries(SUMMARY_COLS.map(([k, l]) => [l, cell(r[k])]))));
  downloadBlob(csv, `ticket-report-${label}.csv`, 'text/csv;charset=utf-8;');
}

export function exportMonthlyXLSX(report, clients, label) {
  const wb = XLSX.utils.book_new();
  const summary = report.rows.map((r) => Object.fromEntries(SUMMARY_COLS.map(([k, l]) => [l, sanitizeForSpreadsheet(cell(r[k]))])));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(summary, { header: SUMMARY_COLS.map(([, l]) => l) }), 'Summary');
  const detail = detailRows(report.monthTickets, clients).map((r) => Object.fromEntries(DETAIL_COLS.map(([k, l]) => [l, sanitizeForSpreadsheet(cell(r[k]))])));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(detail, { header: DETAIL_COLS.map(([, l]) => l) }), 'Tickets');
  XLSX.writeFile(wb, `ticket-report-${label}.xlsx`);
}

export async function exportMonthlyPDF(report, clients, label, monthLabel) {
  const { doc, contentStartY } = await createBrandedDoc({
    title: `Monthly Ticket Report — ${monthLabel}`,
    subtitle: `${report.totals.submitted} submitted · ${report.totals.closed} closed · ${report.totals.pending} pending`,
  });
  autoTable(doc, {
    startY: contentStartY,
    head: [SUMMARY_COLS.map(([, l]) => l)],
    body: report.rows.map((r) => SUMMARY_COLS.map(([k]) => cell(r[k]))),
    styles: { fontSize: 9 },
    headStyles: BRAND_TABLE_HEAD_STYLE,
  });
  if (report.monthTickets.length) {
    autoTable(doc, {
      startY: doc.lastAutoTable.finalY + 10,
      head: [DETAIL_COLS.map(([, l]) => l)],
      body: detailRows(report.monthTickets, clients).map((r) => DETAIL_COLS.map(([k]) => cell(r[k]))),
      styles: { fontSize: 7 },
      headStyles: BRAND_TABLE_HEAD_STYLE,
    });
  }
  addBrandedFooter(doc);
  doc.save(`ticket-report-${label}.pdf`);
}
